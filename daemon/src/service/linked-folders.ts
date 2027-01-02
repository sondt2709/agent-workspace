// The linked folders of this device (openspec knowledge-linked-folders). A card in the knowledge
// folder names the folder for all computers. This service gives it a path on this computer, gives
// the engine its ignore rules, and tells its state. The local API and the CLI call only these
// methods.
import type {
  FolderEditInput,
  FolderIgnoreInput,
  LinkedFolder,
  LinkedFolderComputer,
  LinkedFolderList,
  LinkedFolderPreview,
} from "@aw/client/knowledge";
import {
  engineLines,
  folderName,
  folderRule,
  ignoreMatcher,
  KEY_FILE_PATTERNS,
  readIgnores,
  readIgnoreText,
  walkFolder,
  writeFileAtomic,
  type Clock,
  type CompiledIgnores,
} from "@aw/core";
import {
  renderFolderCard,
  sha256Of,
  slugOf,
  startPath,
  withClean,
  withDetails,
  type FolderDetails,
} from "@aw/kb-files";
import type {
  FolderCard,
  FolderCardProblem,
  LinkedFolderStatus,
  LinkedFolderView,
} from "@aw/plugin-api";
import { newId, type HealthLinkedFolder } from "@aw/schema";
import { lstat, rm } from "node:fs/promises";
import { basename, join, matchesGlob } from "node:path";
import PQueue from "p-queue";
import type { Logger } from "../log.ts";
import type { AwdConfig, LinkedFolderEntry } from "../state.ts";
import { invalid, notFound, ServiceError } from "./errors.ts";
import { checkLinkedFolder, checkStartFile, makeDefaultFolder } from "./linked-folder-checks.ts";
import type { SyncService } from "./sync.ts";
import type { WorkspaceService } from "./workspace.ts";

/** The most paths of ignored files in the state of a folder. */
const MAX_PATHS = 20;
const MAX_SUBFOLDERS = 5;

const OFF: LinkedFolderStatus = { state: "off", needItems: 0, needBytes: 0, error: null };

export interface LinkedFolderServiceOptions {
  log: Logger;
  clock: Clock;
  home: string;
  userHome: string;
  config: () => AwdConfig;
  saveConfig: (config: AwdConfig) => Promise<void>;
  sync: () => SyncService;
  /** The registered workspace folders and the folders of open joins. */
  workspaceFolders: () => string[];
}

/** One linked folder of an open workspace on this device. */
interface Folder {
  card: FolderCard;
  path: string;
  origin: boolean;
  /** The rules that the engine has, or null when AW cannot read them: the folder is then paused. */
  rules: CompiledIgnores | null;
  /** Why AW cannot make the folder or read its rules. */
  problem: string | null;
  status: LinkedFolderStatus;
  copies: string[];
  /** The rules and the request that `copies` belongs to. */
  copiesFor: string | null;
}

interface Workspace {
  service: WorkspaceService;
  folders: Map<string, Folder>;
  problems: FolderCardProblem[];
}

const AWIGNORE = ".awignore";

/** The path of a card in `knowledge/`. Its folder selects the projects that use it. */
const cardPath = (project: string | null, file: string) =>
  project === null ? `shared/${file}` : `projects/${project}/${file}`;

/** The computer that linked the folder has each file, also with no sync. */
const isComplete = ({ origin, status: { state } }: Folder) =>
  origin || state === "synced" || state === "paused";

const linesOf = (rules: CompiledIgnores | null) => (rules ? engineLines(rules.entries) : []);

export class LinkedFolderService {
  readonly #o: LinkedFolderServiceOptions;
  readonly #workspaces = new Map<string, Workspace>();
  /** Each change of the folders runs alone. */
  readonly #queue = new PQueue({ concurrency: 1 });
  /** The search for copies scans a folder, so it does not hold the other changes. */
  readonly #copyQueue = new PQueue({ concurrency: 1 });
  readonly #waiting = new Set<string>();

  constructor(options: LinkedFolderServiceOptions) {
    this.#o = options;
  }

  // ---- The workspaces ---------------------------------------------------------------------------

  /** An open workspace: reads its cards and gives the folders to the sync engine. */
  async attach(service: WorkspaceService): Promise<void> {
    if (service.device.role === "mobile") return;
    this.#workspaces.set(service.id, { service, folders: new Map(), problems: [] });
    service.knowledge.connectLinked({
      changed: () => this.changed(service.id),
      views: () => this.#views(service.id),
      paths: (project) => this.#paths(service.id, project),
    });
    await this.#queue.add(() => this.#reconcile(service.id));
  }

  /** The workspace closed: its linked folders are paused or removed with its engine folders. */
  detach(workspace: string): void {
    this.#workspaces.delete(workspace);
  }

  /** The cards or an ignore file changed. Several changes at the same time give one run. */
  changed(workspace: string): void {
    if (this.#waiting.has(workspace) || !this.#workspaces.has(workspace)) return;
    this.#waiting.add(workspace);
    void this.#queue
      .add(async () => {
        this.#waiting.delete(workspace);
        await this.#reconcile(workspace);
      })
      .catch((error: unknown) => {
        this.#o.log.error({ err: error, workspace }, "The linked folders were not updated");
      });
  }

  /** Waits for the changes that run now. */
  async idle(): Promise<void> {
    await this.#queue.onIdle();
    await this.#copyQueue.onIdle();
  }

  /**
   * The check of each heartbeat: the state for health.yaml, a folder that went away or came back,
   * and an ignore file that changed with no event of the engine.
   */
  async tick(workspace: string): Promise<void> {
    const open = this.#workspaces.get(workspace);
    if (!open) return;
    let changed = false;
    for (const folder of open.folders.values()) {
      const before = folder.status.state;
      await this.#refresh(workspace, folder);
      const rules = await readIgnores(folder.path).catch((): null => null);
      changed ||=
        before !== folder.status.state ||
        folder.status.state === "missing" ||
        JSON.stringify(linesOf(rules)) !== JSON.stringify(linesOf(folder.rules));
      // The person can delete a copy too.
      const here = await Promise.all(
        folder.copies.map((path) => lstat(join(folder.path, path)).catch(() => null)),
      );
      folder.copies = folder.copies.filter((_path, i) => here[i] !== null);
      if (folder.copiesFor === null) this.#checkCopies(workspace, folder);
    }
    if (changed) this.changed(workspace);
  }

  #checkCopies(workspace: string, folder: Folder): void {
    void this.#copyQueue
      .add(() => this.#copies(workspace, folder))
      .catch((error: unknown) => {
        this.#o.log.warn({ err: error, card: folder.card.path }, "The copies were not checked");
      });
  }

  #entries(workspace: string): Record<string, LinkedFolderEntry> {
    return this.#o.config().linked_folders?.[workspace] ?? {};
  }

  async #saveEntry(
    workspace: string,
    id: string,
    entry: LinkedFolderEntry | undefined,
  ): Promise<void> {
    const config = this.#o.config();
    const entries = { ...this.#entries(workspace) };
    if (entry) entries[id] = entry;
    else delete entries[id];
    config.linked_folders = { ...config.linked_folders, [workspace]: entries };
    await this.#o.saveConfig(config);
  }

  async #reconcile(workspace: string): Promise<void> {
    const open = this.#workspaces.get(workspace);
    if (!open?.service.ready) return;
    const { service } = open;
    // Each unlink starts with a card that is gone: a knowledge folder that is gone is no unlink.
    if (!(await lstat(service.knowledge.store.folder).catch(() => null))?.isDirectory()) return;
    const { cards, problems } = await service.knowledge.store.folderCards();
    const next = new Map<string, Folder>();
    for (const card of cards) {
      const known = open.folders.get(card.id);
      try {
        next.set(card.id, await this.#folder(service, card, known));
      } catch (error) {
        const message = (error as Error).message;
        problems.push({ path: card.path, message });
        this.#o.log.warn({ err: error, card: card.path }, "A linked folder has no path");
      }
    }
    // The workspace closed while this run read its cards.
    if (this.#workspaces.get(workspace) !== open) return;
    open.folders = next;
    open.problems = problems;
    await this.#o.sync().setLinkedFolders(
      workspace,
      [...next.values()].map((folder) => ({
        id: folder.card.id,
        path: folder.path,
        origin: folder.origin,
        ignore: linesOf(folder.rules),
        ...ignoreMatcher(folder.rules?.entries ?? []),
        ...(folder.rules === null ? { paused: true } : {}),
      })),
    );
    for (const folder of next.values()) {
      await this.#refresh(workspace, folder);
      this.#checkCopies(workspace, folder);
    }
  }

  /** The folder of a card on this computer. A card of another computer gets its default folder. */
  async #folder(
    service: WorkspaceService,
    card: FolderCard,
    known: Folder | undefined,
  ): Promise<Folder> {
    let entry = this.#entries(service.id)[card.id];
    if (!entry) {
      const used = Object.values(this.#o.config().linked_folders ?? {}).flatMap((folders) =>
        Object.values(folders).map((f) => f.path),
      );
      const path = await makeDefaultFolder(service.root, card.name, used);
      // This computer has no copy yet, so an old request is done.
      entry = { path, origin: false, cleaned: card.clean };
      await this.#saveEntry(service.id, card.id, entry);
      this.#o.log.info({ card: card.path, path }, "Made the folder of a linked folder");
    }
    const base = { card, path: entry.path, origin: entry.origin };
    const old = {
      status: known?.status ?? OFF,
      copies: known?.copies ?? [],
      copiesFor: known?.copiesFor ?? null,
    };
    try {
      return { ...base, ...old, rules: await readIgnores(entry.path), problem: null };
    } catch (error) {
      // Without its rules a folder must not sync: a new file could be one that a rule ignores.
      return { ...base, ...old, rules: null, problem: (error as Error).message };
    }
  }

  async #refresh(workspace: string, folder: Folder): Promise<void> {
    const status = await this.#o.sync().linkedStatus(workspace, folder.card.id);
    folder.status =
      folder.problem === null ? status : { ...status, state: "error", error: folder.problem };
  }

  /** Does a new "Delete copies" request, and finds the copies of ignored files after a new rule. */
  async #copies(workspace: string, folder: Folder): Promise<void> {
    const { card } = folder;
    const current = () => this.#workspaces.get(workspace)?.folders.get(card.id) === folder;
    if (!current()) return;
    const entry = this.#entries(workspace)[card.id];
    const request = card.clean !== null && entry?.cleaned !== card.clean ? card.clean : null;
    if (folder.origin) {
      if (entry && request !== null)
        await this.#saveEntry(workspace, card.id, { ...entry, cleaned: request });
      return;
    }
    // A folder that does not run now does the request later.
    if (!["synced", "syncing"].includes(folder.status.state)) return;
    const wanted = JSON.stringify([linesOf(folder.rules), card.clean]);
    if (folder.copiesFor === wanted && request === null) return;
    if (request !== null && entry) {
      const deleted = await this.#o.sync().deleteLinkedCopies(workspace, card.id);
      await this.#saveEntry(workspace, card.id, { ...entry, cleaned: request });
      this.#o.log.info({ card: card.path, files: deleted.length }, "Deleted the copies");
    }
    const { paths, waits } = await this.#o.sync().linkedCopies(workspace, card.id);
    folder.copies = paths;
    // A copy that no other computer confirms yet: the next heartbeat looks again.
    folder.copiesFor = waits ? null : wanted;
  }

  // ---- The state --------------------------------------------------------------------------------

  /** The `linked_folders` of health.yaml: no absolute path. */
  health(workspace: string): HealthLinkedFolder[] {
    return [...(this.#workspaces.get(workspace)?.folders.values() ?? [])].map((folder) => ({
      id: folder.card.id,
      name: folder.card.name,
      state: folder.status.state,
      ignored_copies: folder.copies.length,
      ignored_paths: folder.copies.slice(0, MAX_PATHS),
    }));
  }

  /** The paths that a session can read: of all projects and of its project (all with no project). */
  #paths(workspace: string, project?: string | null): string[] {
    return [...(this.#workspaces.get(workspace)?.folders.values() ?? [])]
      .filter(
        ({ card }) => project === undefined || card.scope === "shared" || card.project === project,
      )
      .filter((folder) => folder.status.state !== "missing")
      .map((folder) => folder.path);
  }

  async #views(workspace: string): Promise<LinkedFolderView[]> {
    const views: LinkedFolderView[] = [];
    for (const folder of this.#workspaces.get(workspace)?.folders.values() ?? []) {
      await this.#refresh(workspace, folder);
      const { state } = folder.status;
      views.push({
        card: folder.card,
        folder: folder.path,
        state: state === "missing" ? "missing" : isComplete(folder) ? "ready" : "syncing",
      });
    }
    return views;
  }

  /** The state of each folder on the other computers, from their health.yaml. */
  async #computers(
    service: WorkspaceService,
  ): Promise<{ device: string; folders: HealthLinkedFolder[] }[]> {
    const devices = service.view.devices.filter(
      (d) => !d.revoked && d.role !== "mobile" && d.slug !== service.device.slug,
    );
    return Promise.all(
      devices.map(async ({ slug }) => {
        const doc = await service.files
          .readDocument<"health">(`tasks/devices/${slug}/health.yaml`)
          .catch((): null => null);
        return { device: slug, folders: doc?.value.linked_folders ?? [] };
      }),
    );
  }

  #view(
    folder: Folder,
    computers: { device: string; folders: HealthLinkedFolder[] }[],
  ): LinkedFolder {
    const { card, status } = folder;
    return {
      id: card.id,
      card: card.path,
      scope: card.scope,
      project: card.project,
      name: card.name,
      description: card.description,
      start: card.start,
      folder: folder.path,
      origin: folder.origin,
      state: status.state,
      error: status.error,
      need_items: status.needItems,
      need_bytes: status.needBytes,
      ignored_copies: folder.copies.length,
      ignored_paths: folder.copies.slice(0, MAX_PATHS),
      rules: (folder.rules?.warnings ?? []).map((warning) => ({ ...warning })),
      computers: computers.map(({ device, folders }): LinkedFolderComputer => {
        const at = folders.find((f) => f.id === card.id);
        return {
          device,
          state: at?.state ?? null,
          ignored_copies: at?.ignored_copies ?? 0,
          ignored_paths: at?.ignored_paths ?? [],
        };
      }),
    };
  }

  #open(service: WorkspaceService): Workspace {
    const open = this.#workspaces.get(service.id);
    if (!open)
      throw new ServiceError("not_ready", "The linked folders of the workspace are not ready");
    return open;
  }

  async list(service: WorkspaceService): Promise<LinkedFolderList> {
    await this.#queue.onIdle();
    const open = this.#open(service);
    const computers = await this.#computers(service);
    const folders = [...open.folders.values()];
    for (const folder of folders) await this.#refresh(service.id, folder);
    return {
      folders: folders
        .map((folder) => this.#view(folder, computers))
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)),
      problems: open.problems.map((problem) => ({ ...problem })),
    };
  }

  /** Selects a folder by the id, the path of the card or the name. */
  #find(service: WorkspaceService, ref: string): Folder {
    const folders = [...this.#open(service).folders.values()];
    const exact = folders.find((f) => f.card.id === ref || f.card.path === ref);
    if (exact) return exact;
    const named = folders.filter((f) => f.card.name === ref);
    if (named.length > 1) {
      throw new ServiceError("ambiguous", `${named.length} linked folders have the name ${ref}`, {
        cards: named.map((f) => f.card.path),
      });
    }
    if (!named[0]) throw notFound(`Linked folder ${ref}`);
    return named[0];
  }

  async #one(service: WorkspaceService, id: string): Promise<LinkedFolder> {
    const folder = this.#find(service, id);
    await this.#refresh(service.id, folder);
    return this.#view(folder, await this.#computers(service));
  }

  // ---- The actions of a person ------------------------------------------------------------------

  /**
   * The paths of the linked folders of the registered workspaces, without the folder `own`. The
   * entry of an unlinked folder stays for an Undo, but its path is free.
   */
  inUse(own: string | null = null): string[] {
    const config = this.#o.config();
    return config.workspaces.flatMap(({ id: workspace }) => {
      const open = this.#workspaces.get(workspace);
      return Object.entries(this.#entries(workspace))
        .filter(([id]) => id !== own && (!open || open.folders.has(id)))
        .map(([, entry]) => entry.path);
    });
  }

  /** The checks of a new folder, or of a new path of the folder `own`. */
  #check(path: string, own: string | null): Promise<string> {
    return checkLinkedFolder(path, {
      home: this.#o.home,
      userHome: this.#o.userHome,
      workspaces: this.#o.workspaceFolders(),
      linked: this.inUse(own),
    });
  }

  /**
   * What syncs when the person links this folder. It changes nothing. `ignore` is a text in place
   * of the text of `.awignore`.
   */
  async preview(
    service: WorkspaceService,
    given: string,
    ignore?: string,
  ): Promise<LinkedFolderPreview> {
    return this.#preview(service, await this.#check(given, null), ignore);
  }

  /** What syncs of a linked folder of this computer, also with other rules or a new path. */
  async previewLinked(
    service: WorkspaceService,
    ref: string,
    { path, ignore }: { path?: string | undefined; ignore?: string | undefined },
  ): Promise<LinkedFolderPreview> {
    const folder = this.#find(service, ref);
    const at =
      path === undefined
        ? await this.#present(service, folder)
        : await this.#check(path, folder.card.id);
    return this.#preview(service, at, ignore);
  }

  /** The path of a linked folder that is on this computer now. */
  async #present(service: WorkspaceService, folder: Folder): Promise<string> {
    await this.#refresh(service.id, folder);
    const info = await lstat(folder.path).catch(() => null);
    if (folder.status.state === "missing" || !info?.isDirectory()) {
      throw new ServiceError(
        "conflict",
        `${folder.path} does not exist: give the folder a new path`,
      );
    }
    return folder.path;
  }

  /** The rules of a folder, with the text of the person in place of `.awignore`. */
  #rules(path: string, ignore?: string): Promise<CompiledIgnores> {
    return readIgnores(path, ignore).catch((error: Error) => {
      throw invalid(error.message);
    });
  }

  /**
   * Writes `.awignore`, unless it changed after the person got its text. Returns a function that
   * puts the old file back.
   */
  async #writeIgnore(path: string, input: FolderIgnoreInput): Promise<() => Promise<void>> {
    await this.#rules(path, input.text);
    const file = join(path, AWIGNORE);
    const info = await lstat(file).catch(() => null);
    if (info && !info.isFile()) {
      throw new ServiceError("conflict", `${file} is not a file: AW does not replace it`);
    }
    const old = await readIgnoreText(path, AWIGNORE);
    if ((old === null ? null : sha256Of(old)) !== input.base) {
      throw new ServiceError(
        "conflict",
        `${AWIGNORE} changed after you opened it: cancel, then open it again`,
      );
    }
    if (input.text === (old ?? "")) return () => Promise.resolve();
    const mode = info ? { mode: info.mode & 0o777 } : {};
    await writeFileAtomic(file, input.text, mode);
    return () => (old === null ? rm(file, { force: true }) : writeFileAtomic(file, old, mode));
  }

  async #preview(
    service: WorkspaceService,
    path: string,
    ignore?: string,
  ): Promise<LinkedFolderPreview> {
    const text = await readIgnoreText(path, AWIGNORE).catch((error: Error) => {
      throw invalid(error.message);
    });
    const rules = await this.#rules(path, ignore ?? text ?? undefined);
    let files = 0;
    let bytes = 0;
    const folders = new Map<string, { files: number; bytes: number }>();
    const keys: string[] = [];
    await walkFolder(path, ignoreMatcher(rules.entries), {
      onFile: (file) => {
        files += 1;
        bytes += file.size;
        const slash = file.path.indexOf("/");
        if (slash < 0) return;
        const top = file.path.slice(0, slash);
        const sum = folders.get(top) ?? { files: 0, bytes: 0 };
        folders.set(top, { files: sum.files + 1, bytes: sum.bytes + file.size });
      },
      onIgnored: (file) => {
        const name = basename(file).toLowerCase();
        if (KEY_FILE_PATTERNS.some((pattern) => matchesGlob(name, pattern))) keys.push(file);
      },
    });
    return {
      path,
      name: folderName(basename(path), "folder"),
      files,
      bytes,
      folders: [...folders]
        .map(([name, sum]) => ({ path: name, ...sum, rule: folderRule(name) }))
        .sort((a, b) => b.bytes - a.bytes || (a.path < b.path ? -1 : 1))
        .slice(0, MAX_SUBFOLDERS),
      key_files: { count: keys.length, paths: keys.sort().slice(0, MAX_PATHS) },
      rules: rules.warnings.map((warning) => ({ ...warning })),
      ignore: { text: text ?? "", hash: text === null ? null : sha256Of(text) },
      computers: (await this.#computers(service)).map((c) => c.device),
    };
  }

  /** The valid name of a folder. Two linked folders of a workspace never have one name. */
  #name(open: Workspace, given: string, own: string | null): string {
    const name = folderName(given, "");
    if (name === "") throw invalid(`${given} is not a valid name`, [{ path: "name" }]);
    const same = [...open.folders.values()].find(
      (f) => f.card.id !== own && f.card.name.toLowerCase() === name.toLowerCase(),
    );
    if (same) {
      throw new ServiceError(
        "conflict",
        `${same.card.path} has the name ${name} already: give another name`,
        { path: same.card.path },
      );
    }
    return name;
  }

  #start(given: string | null | undefined): string | null {
    const start = given ? startPath(given) : null;
    if (given && start === null) {
      throw invalid(`The start file ${given} is not a path in the folder`, [{ path: "start" }]);
    }
    return start;
  }

  #checkProject(service: WorkspaceService, project: string | null): void {
    if (project !== null && !service.view.projects.some((p) => p.slug === project)) {
      throw notFound(`Project ${project}`);
    }
  }

  link(
    service: WorkspaceService,
    input: {
      path: string;
      name: string;
      description: string;
      start?: string | null | undefined;
      project?: string | null | undefined;
      ignore?: FolderIgnoreInput | undefined;
    },
  ): Promise<LinkedFolder> {
    return this.#queue.add(async () => {
      const open = this.#open(service);
      const path = await this.#check(input.path, null);
      const rules = await this.#rules(path, input.ignore?.text);
      const name = this.#name(open, input.name, null);
      const start = this.#start(input.start);
      if (start !== null) await checkStartFile(path, start, ignoreMatcher(rules.entries));
      const project = input.project ?? null;
      this.#checkProject(service, project);
      const id = newId(this.#o.clock);
      const card = cardPath(project, `${slugOf(name)}.md`);
      // The rules before the card: the first scan must not see a file that they ignore.
      const restore = input.ignore ? await this.#writeIgnore(path, input.ignore) : null;
      try {
        // The path before the card: else this computer gives the card a default folder.
        await this.#saveEntry(service.id, id, { path, origin: true, cleaned: null });
        await service.knowledge.write({
          path: card,
          content: renderFolderCard({ id, name, description: input.description, start }),
          base: null,
        });
      } catch (error) {
        await restore?.();
        await this.#saveEntry(service.id, id, undefined);
        if (error instanceof ServiceError && error.code === "conflict") {
          throw new ServiceError("conflict", `${card} exists already: give another name`, {
            path: card,
          });
        }
        throw error;
      }
      await this.#reconcile(service.id);
      this.#o.log.info({ card, path }, "Folder linked");
      return this.#one(service, id);
    });
  }

  /**
   * Changes the given fields: the card for all computers, and the path and `.awignore` of this
   * computer. The id stays, so no computer moves or copies a file.
   */
  edit(service: WorkspaceService, ref: string, input: FolderEditInput): Promise<LinkedFolder> {
    return this.#queue.add(async () => {
      const open = this.#open(service);
      const folder = this.#find(service, ref);
      const { card } = folder;
      const name = input.name === undefined ? card.name : this.#name(open, input.name, card.id);
      const description = input.description ?? card.description ?? "";
      const start = input.start === undefined ? card.start : this.#start(input.start);
      const project = input.project === undefined ? card.project : input.project;
      this.#checkProject(service, project);
      const path = input.path === undefined ? folder.path : await this.#check(input.path, card.id);
      if (input.ignore && input.path === undefined) await this.#present(service, folder);
      const rules = input.ignore ? await this.#rules(path, input.ignore.text) : folder.rules;
      if (start !== null && (start !== card.start || input.ignore)) {
        await this.#refresh(service.id, folder);
        // Without all files, a name that is not there can still arrive.
        const { state } = folder.status;
        if (path === folder.path && state !== "missing" && isComplete(folder)) {
          await checkStartFile(path, start, ignoreMatcher(rules?.entries ?? []));
        }
      }
      const restore = input.ignore ? await this.#writeIgnore(path, input.ignore) : null;
      try {
        await this.#writeCard(service, card, project, {
          ...(name === card.name ? {} : { name }),
          ...(description === (card.description ?? "") ? {} : { description }),
          ...(start === card.start ? {} : { start }),
        });
        // Also for the same path: it starts a folder again that stopped with an error.
        if (input.path !== undefined) await this.#setPath(service, card, path);
      } catch (error) {
        await restore?.();
        throw error;
      }
      await this.#reconcile(service.id);
      this.#o.log.info({ card: card.path, fields: Object.keys(input) }, "Changed a linked folder");
      return this.#one(service, card.id);
    });
  }

  async #setPath(service: WorkspaceService, card: FolderCard, path: string): Promise<void> {
    const entry = this.#entries(service.id)[card.id];
    // An empty index for the new path: a file that is not there comes from the other computers.
    await this.#o.sync().forgetLinkedFolder(service.id, card.id);
    await this.#saveEntry(service.id, card.id, {
      origin: false,
      cleaned: card.clean,
      ...entry,
      path,
    });
  }

  async #writeCard(
    service: WorkspaceService,
    card: FolderCard,
    project: string | null,
    details: FolderDetails,
  ): Promise<void> {
    const path = cardPath(project, basename(card.path));
    const file = await service.knowledge.read(card.path);
    const content = withDetails(file.content, details);
    if (path !== card.path) await this.#moveCard(service, card.path, path, content);
    else if (Object.keys(details).length > 0) {
      await service.knowledge.write({ path, content, base: file.hash });
    }
  }

  /** The new card first: a card that is gone is an unlink. */
  async #moveCard(
    service: WorkspaceService,
    from: string,
    to: string,
    content: string,
  ): Promise<void> {
    try {
      await service.knowledge.write({ path: to, content, base: null });
    } catch (error) {
      if (error instanceof ServiceError && error.code === "conflict") {
        throw new ServiceError("conflict", `${to} exists already: rename or delete that file`, {
          path: to,
        });
      }
      throw error;
    }
    try {
      await service.knowledge.remove(from);
    } catch (error) {
      await service.knowledge.remove(to);
      throw error;
    }
  }

  /** Asks each computer that did not link the folder to delete its copies of ignored files. */
  clean(service: WorkspaceService, ref: string): Promise<LinkedFolder> {
    return this.#queue.add(async () => {
      const { card } = this.#find(service, ref);
      const file = await service.knowledge.read(card.path);
      await service.knowledge.write({
        path: card.path,
        content: withClean(file.content, new Date(this.#o.clock.now()).toISOString()),
        base: file.hash,
      });
      await this.#reconcile(service.id);
      return this.#one(service, card.id);
    });
  }

  /** Deletes the card. The sync stops on each computer, and each computer keeps its files. */
  unlink(service: WorkspaceService, ref: string): Promise<LinkedFolder> {
    return this.#queue.add(async () => {
      const view = await this.#one(service, ref);
      await service.knowledge.remove(view.card);
      await this.#reconcile(service.id);
      this.#o.log.info({ card: view.card }, "Folder unlinked");
      return { ...view, state: "off" };
    });
  }
}
