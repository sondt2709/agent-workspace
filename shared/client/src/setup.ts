// The setup routes (openspec gap-setup): rename and remove a workspace, edit a project, the bindings
// of this device and the community switch. awd checks each request with these schemas and
// generates contracts/openapi.yaml from them. The reply types are in views.ts.
import {
  deviceSlug,
  entryName,
  networkChoice,
  permissionMode,
  projectSlug,
  sessionHost,
} from "@aw/schema";
import { z } from "zod";
import type { AwClient } from "./index.ts";
import { projectView, workspaceSummary } from "./schemas.ts";
import type { AddProjectInput, InitWorkspaceInput, Project, WorkspaceSummary } from "./types.ts";
import type {
  BindingsView,
  EditBindingsInput,
  EditProjectInput,
  EditWorkspaceInput,
  MoveWorkspaceInput,
  SetWorkspaceFolderInput,
  SyncNetworkInput,
  SyncNetworkView,
  WorkspaceFolderReply,
  WorkspaceRemoveReply,
} from "./views.ts";

const selector = z.string().min(1).max(128);

// ---- Inputs -------------------------------------------------------------------------------

export const setupWsParams = z.object({
  ws: selector.describe("The workspace id or name. `-` selects the only workspace."),
});
export const projectParams = setupWsParams.extend({
  project: projectSlug.describe("The project slug"),
});

/** The fields of `tasks/workspace.yaml` that a person changes (openspec permissions-default). */
export const editWorkspaceBody = z
  .object({
    name: z.string().trim().min(1).max(200).optional().describe("The name in tasks/workspace.yaml"),
    new_project_permission_mode: permissionMode
      .optional()
      .describe("The permission mode of new projects; skip counts only for tasks of a person"),
  })
  .meta({ id: "EditWorkspaceInput" });

const link = z.string().min(1).max(2000);

export const editProjectBody = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    devices: z
      .array(deviceSlug)
      .max(100)
      .optional()
      .describe("The implementing devices in priority order"),
    default_agent: z
      .string()
      .regex(/^[a-z][a-z0-9-]*$/)
      .optional(),
    links: z.array(link).max(100).optional(),
    main_repo: link
      .nullable()
      .optional()
      .describe("The main repository. awd adds it to the front of `links` when it is missing."),
    test_servers: z.array(entryName).max(100).optional(),
    archived: z.boolean().optional().describe("An archived project gets no new tasks"),
    permission_mode: permissionMode
      .optional()
      .describe("The permission mode of new sessions; skip counts only for tasks of a person"),
  })
  .meta({ id: "EditProjectInput" });

export const editBindingsBody = z
  .object({
    use_orca: z.boolean().optional().describe("Use Orca by default on this device"),
    resources: z
      .record(entryName, z.int().min(1).max(1000))
      .optional()
      .describe("The full map of the test slot resources and their capacity"),
    checkouts: z
      .array(
        z.object({
          project: projectSlug,
          path: z
            .string()
            .min(1)
            .max(4096)
            .nullable()
            .describe("The absolute folder of the checkout; null removes the checkout"),
          session_host: sessionHost
            .nullable()
            .optional()
            .describe("Not set: keep the host of the old entry; null: the default host"),
        }),
      )
      .max(200)
      .optional(),
  })
  .meta({ id: "EditBindingsInput" });

/** The Relay and Discovery choices of this device for a workspace (openspec sync-relay-discovery). */
export const syncNetworkBody = z
  .object({
    relay: z
      .object({
        choice: networkChoice,
        address: z
          .string()
          .optional()
          .describe("Relay own: relay://<host>:<port>/?id=<relay id>, with no token"),
        token: z
          .string()
          .optional()
          .describe("Relay own: the token of the relay. Not set: keep the stored token"),
      })
      .optional(),
    discovery: z
      .object({
        choice: networkChoice,
        address: z
          .string()
          .optional()
          .describe("Discovery own: https://<host>:<port>/?id=<server id>"),
      })
      .optional(),
  })
  .meta({ id: "SyncNetworkChoices" });

// ---- Replies ------------------------------------------------------------------------------

/** "Change folder" (openspec workspace-move): the folder where the files are now. */
export const setWorkspaceFolderBody = z
  .object({
    path: z
      .string()
      .min(1)
      .describe(
        "The absolute folder that has the files of this workspace (its tasks/workspace.yaml)",
      ),
  })
  .meta({ id: "SetWorkspaceFolder" });

/** "Move folder" (openspec workspace-move): the new folder, or a location that holds it. */
export const moveWorkspaceBody = z
  .object({
    path: z
      .string()
      .min(1)
      .optional()
      .describe("The new workspace folder itself: missing or empty"),
    parent: z
      .string()
      .min(1)
      .optional()
      .describe(
        "The location that holds the new folder: <parent>/<name>, or <name>-aw1 when that name is in use",
      ),
    stop_sessions: z
      .boolean()
      .optional()
      .describe(
        "Stop the running sessions of the workspace on this device first. Without it, a running session gives 409 with details.sessions",
      ),
  })
  .meta({ id: "MoveWorkspace" });

export const workspaceFolderReply = z
  .looseObject({
    workspace: workspaceSummary,
    /** One sentence with the new folder. */
    message: z.string(),
    /** One sentence when the folder rule skipped a taken name, else null. */
    folder_note: z.string().nullable().default(null),
  })
  .meta({ id: "WorkspaceFolder" });

export const workspaceRemoveReply = z
  .looseObject({
    id: z.string(),
    name: z.string().nullable(),
    path: z.string(),
    files_kept: z.boolean(),
    /** The keys of the open tasks that stay assigned to an agent of this device. */
    tasks: z.array(z.string()).default([]),
    message: z.string(),
  })
  .meta({ id: "WorkspaceRemove" });

const removalTask = z.looseObject({
  id: z.string(),
  key: z.string().nullable(),
  title: z.string().nullable(),
  stage: z.string(),
});
const removalSession = z.looseObject({
  task: z.string(),
  key: z.string().nullable(),
  session: z.string(),
  device: z.string(),
});

/** What a remove of the project stops (openspec project-remove). */
export const projectRemovalView = z
  .looseObject({
    project: z.looseObject({ slug: z.string(), name: z.string() }),
    tasks: z.array(removalTask).describe("The tasks that are not done and not archived"),
    sessions: z.array(removalSession).describe("The running sessions, on each device"),
  })
  .meta({ id: "ProjectRemoval" });
export type ProjectRemovalView = z.infer<typeof projectRemovalView>;

export const cleanupItem = z.looseObject({
  task: z.string(),
  key: z.string().nullable(),
  path: z.string().nullable(),
  branch: z.string().nullable(),
  result: z.enum(["removed", "kept"]),
  reason: z.string().nullable(),
});

export const removeProjectReply = projectRemovalView
  .extend({
    removed: z.looseObject({ event: z.string(), hlc: z.string() }),
    cleanup: z
      .array(cleanupItem)
      .describe(
        "The worktrees and branches of this device. Each other device cleans its own when it syncs.",
      ),
  })
  .meta({ id: "ProjectRemove" });
export type RemoveProjectReply = z.infer<typeof removeProjectReply>;

export const bindingsView = z
  .looseObject({
    device: z.string(),
    may_run: z.boolean(),
    use_orca: z.boolean(),
    checkouts: z.array(
      z.looseObject({
        project: z.string(),
        path: z.string(),
        session_host: z.enum(["tmux", "orca"]).optional(),
        bound_at: z.string().optional(),
      }),
    ),
    resources: z.record(z.string(), z.int()),
  })
  .meta({ id: "Bindings" });

export const syncNetworkView = z
  .looseObject({
    workspace: z.string(),
    relay: z.looseObject({
      choice: networkChoice,
      address: z.string().nullable(),
      /** True when the keystore has the token of the own relay. The token is never in a reply. */
      token_set: z.boolean(),
    }),
    discovery: z.looseObject({ choice: networkChoice, address: z.string().nullable() }),
    /** AW_SYNC_COMMUNITY=off: this device uses no Syncthing server. */
    env_override: z.boolean(),
    /** The relay routes of this engine now for this workspace (routes.yaml), with no token. */
    routes: z.array(z.looseObject({ kind: z.enum(["syncthing", "own"]), address: z.string() })),
    applied: z.enum(["now", "next_start"]).optional(),
  })
  .meta({ id: "SyncNetwork" });

// ---- Client -------------------------------------------------------------------------------

const encode = encodeURIComponent;

export class SetupClient {
  readonly #client: AwClient;

  constructor(client: AwClient) {
    this.#client = client;
  }

  /** Creates or registers a workspace; no path gives `~/AW/<name>` ("Personal" by default). */
  initWorkspace = (body: InitWorkspaceInput) => this.#client.initWorkspace(body);
  addProject = (ws: string, body: AddProjectInput) => this.#client.addProject(ws, body);
  renameWorkspace = (ws: string, name: string) =>
    this.#client.request<WorkspaceSummary>(
      "PATCH",
      `/v1/workspaces/${encode(ws)}`,
      workspaceSummary,
      { body: { name } },
    );
  editWorkspace = (ws: string, body: EditWorkspaceInput) =>
    this.#client.request<WorkspaceSummary>(
      "PATCH",
      `/v1/workspaces/${encode(ws)}`,
      workspaceSummary,
      { body },
    );
  /** "Change folder" (openspec workspace-move). */
  setWorkspaceFolder = (ws: string, body: SetWorkspaceFolderInput) =>
    this.#client.request<WorkspaceFolderReply>(
      "PUT",
      `/v1/workspaces/${encode(ws)}/folder`,
      workspaceFolderReply,
      { body },
    );
  /** "Move folder" (openspec workspace-move). */
  moveWorkspace = (ws: string, body: MoveWorkspaceInput) =>
    this.#client.request<WorkspaceFolderReply>(
      "POST",
      `/v1/workspaces/${encode(ws)}/move`,
      workspaceFolderReply,
      { body },
    );
  removeWorkspace = (ws: string) =>
    this.#client.request<WorkspaceRemoveReply>(
      "DELETE",
      `/v1/workspaces/${encode(ws)}`,
      workspaceRemoveReply,
    );
  editProject = (ws: string, project: string, body: EditProjectInput) =>
    this.#client.request<Project>(
      "PATCH",
      `/v1/workspaces/${encode(ws)}/projects/${encode(project)}`,
      projectView,
      { body },
    );
  projectRemoval = (ws: string, project: string) =>
    this.#client.request<ProjectRemovalView>(
      "GET",
      `/v1/workspaces/${encode(ws)}/projects/${encode(project)}/removal`,
      projectRemovalView,
    );
  removeProject = (ws: string, project: string) =>
    this.#client.request<RemoveProjectReply>(
      "POST",
      `/v1/workspaces/${encode(ws)}/projects/${encode(project)}/remove`,
      removeProjectReply,
      { body: {} },
    );
  bindings = (ws: string) =>
    this.#client.request<BindingsView>(
      "GET",
      `/v1/workspaces/${encode(ws)}/bindings`,
      bindingsView,
    );
  editBindings = (ws: string, body: EditBindingsInput) =>
    this.#client.request<BindingsView>(
      "PATCH",
      `/v1/workspaces/${encode(ws)}/bindings`,
      bindingsView,
      { body },
    );
  syncNetwork = (ws: string) =>
    this.#client.request<SyncNetworkView>(
      "GET",
      `/v1/workspaces/${encode(ws)}/sync/network`,
      syncNetworkView,
    );
  setSyncNetwork = (ws: string, body: SyncNetworkInput) =>
    this.#client.request<SyncNetworkView>(
      "PUT",
      `/v1/workspaces/${encode(ws)}/sync/network`,
      syncNetworkView,
      { body },
    );
}
