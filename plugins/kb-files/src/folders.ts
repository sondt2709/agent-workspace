// The cards of the linked folders (openspec knowledge-linked-folders, design decision 1): a
// knowledge file with `type: folder` in its front matter. A card never has a path of a computer.
import { folderName, ignoreMatcher, readIgnores, walkFolder } from "@aw/core";
import type { FolderCard, FolderCardProblem, LinkedFolderView, SearchHit } from "@aw/plugin-api";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readFrontMatter, renderFile } from "./front-matter.ts";
import type { PathParts } from "./paths.ts";
import { searchTexts, sortHits } from "./search.ts";

/** UUIDv7, as `health.yaml` needs it. */
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** The largest text file that the search reads. */
const MAX_TEXT_BYTES = 1024 * 1024;

const textField = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** A relative path in the folder, or null: a card can come from another computer. */
export function startPath(value: unknown): string | null {
  const text = textField(value)?.replace(/^(?:\.\/)+/, "") ?? null;
  if (text === null || text.startsWith("/") || text.includes("\\") || text.includes("\n"))
    return null;
  return text.split("/").some((part) => part === ".." || part === "") ? null : text;
}

/** True when a knowledge file says that it is the card of a linked folder. */
export function isFolderCard(content: string): boolean {
  return readFrontMatter(content, { rule: false, markdown: true }).data.type === "folder";
}

/** The valid cards, and each card that AW does not use with the reason. */
export function readFolderCards(files: { parts: PathParts; text: string }[]): {
  cards: FolderCard[];
  problems: FolderCardProblem[];
} {
  const cards: FolderCard[] = [];
  const problems: FolderCardProblem[] = [];
  for (const { parts, text } of files) {
    const { data } = readFrontMatter(text, { rule: false, markdown: true });
    if (data.type !== "folder") continue;
    const refuse = (message: string) => problems.push({ path: parts.path, message });
    const id = textField(data.id);
    const given = textField(data.name);
    const name = given === null ? "" : folderName(given, "");
    if (id === null || !ID.test(id)) refuse("The card of the linked folder has no valid id");
    else if (name === "") refuse("The card of the linked folder has no valid name");
    else if (cards.some((c) => c.id === id))
      refuse(
        `The linked folder has 2 cards with one id. AW uses ${cards.find((c) => c.id === id)!.path}`,
      );
    else {
      cards.push({
        path: parts.path,
        scope: parts.scope,
        project: parts.project,
        id,
        name,
        description: textField(data.description),
        start: startPath(data.start),
        clean: textField(data.clean),
      });
    }
  }
  return { cards, problems };
}

/** The text of a new card. */
export function renderFolderCard(card: {
  id: string;
  name: string;
  description: string;
  start: string | null;
}): string {
  return renderFile(
    {
      type: "folder",
      id: card.id,
      name: card.name,
      description: card.description,
      ...(card.start === null ? {} : { start: card.start }),
    },
    `\n# ${card.name}\n\nA linked folder. AW syncs its files to each computer of the workspace.\n`,
  );
}

/** The card with the request "Delete copies". The other fields and the text stay. */
export function withClean(content: string, at: string): string {
  const { data, body } = readFrontMatter(content, { rule: false, markdown: true });
  return renderFile({ ...data, clean: at }, body);
}

/** The fields of a card that a person edits. A field that is not there does not change. */
export interface FolderDetails {
  name?: string | undefined;
  description?: string | undefined;
  /** Null removes the start file. */
  start?: string | null | undefined;
}

/** The card with other details. The id, the other fields and the text stay. */
export function withDetails(content: string, details: FolderDetails): string {
  const { data, body } = readFrontMatter(content, { rule: false, markdown: true });
  const next: Record<string, unknown> = { ...data };
  for (const [key, value] of Object.entries(details)) {
    if (value === null) delete next[key];
    else if (value !== undefined) next[key] = value;
  }
  // The title that AW wrote follows the name. A title of the person stays.
  const title = /^(\s*# )(.*)/.exec(body);
  const text =
    title && details.name !== undefined && title[2]!.trim() === data.name
      ? `${title[1]}${details.name}${body.slice(title[0].length)}`
      : body;
  return renderFile(next, text);
}

/**
 * True when 2 versions of a card differ only in the text that describes the folder. The id, the
 * name and `clean` start an action on each computer.
 */
export function sameFolder(before: string | null, after: string | null): boolean {
  const parts = (content: string | null) => {
    if (content === null) return null;
    const { data } = readFrontMatter(content, { rule: false, markdown: true });
    return data.type === "folder" ? [data.id, data.name, data.clean ?? null] : null;
  };
  return JSON.stringify(parts(before)) === JSON.stringify(parts(after));
}

/**
 * Searches the text files of the linked folders that are on this computer. It uses the ignore rules
 * of each folder, so it finds what syncs. A folder that AW cannot read gives no result.
 */
export async function searchFolders(
  folders: LinkedFolderView[],
  query: string,
  limit: number,
): Promise<SearchHit[]> {
  const hits: SearchHit[] = [];
  for (const { card, folder } of folders) {
    if (folder === null) continue;
    const rules = await readIgnores(folder).catch((): null => null);
    if (!rules) continue;
    await walkFolder(folder, ignoreMatcher(rules.entries), {
      onFile: async (file) => {
        if (file.size > MAX_TEXT_BYTES) return;
        const absolute = join(folder, ...file.path.split("/"));
        const text = await readFile(absolute, "utf8").catch((): null => null);
        // A binary file has a NUL character.
        if (text === null || text.includes("\0")) return;
        // One file at a time: the texts of a large folder do not stay in memory.
        const [hit] = searchTexts([{ path: `${card.name}/${file.path}`, text }], query, 1);
        if (hit) hits.push({ ...hit, absolute_path: absolute });
      },
    }).catch(() => undefined);
  }
  return sortHits(hits, limit);
}
