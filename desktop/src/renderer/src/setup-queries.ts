// TanStack Query hooks of the setup screens (openspec gap-setup): workspaces, project settings, the
// bindings of this device and the Relay and Discovery choices (openspec sync-relay-discovery).
import { useQuery } from "@tanstack/react-query";
import type {
  EditBindingsInput,
  EditProjectInput,
  EditWorkspaceInput,
  SyncNetworkInput,
} from "../../shared/channels.ts";
import { call } from "./bridge.ts";
import { keys, useWrite } from "./queries.ts";

export const setupKeys = {
  bindings: (ws: string) => ["aw", "ws", ws, "bindings"] as const,
  syncNetwork: (ws: string) => ["aw", "ws", ws, "sync-network"] as const,
  instructions: (ws: string, project: string) =>
    ["aw", "ws", ws, "kb", "instructions", project] as const,
};

export const useBindings = (ws: string | undefined) =>
  useQuery({
    queryKey: setupKeys.bindings(ws ?? ""),
    queryFn: () => call("bindings", { ws: ws! }),
    enabled: !!ws,
  });

/** The Relay and Discovery choices of this device for the workspace. */
export const useSyncNetwork = (ws: string | undefined) =>
  useQuery({
    queryKey: setupKeys.syncNetwork(ws ?? ""),
    queryFn: () => call("syncNetwork", { workspace: ws! }),
    enabled: !!ws,
  });

export const useInitWorkspace = () =>
  useWrite(
    (args: { name?: string; path?: string; parent?: string }) => call("initWorkspace", args),
    () => [keys.workspaces(), keys.status(), keys.identity()],
  );

export const useRenameWorkspace = () =>
  useWrite(
    (args: { ws: string; name: string }) => call("renameWorkspace", args),
    () => [keys.workspaces(), keys.status()],
  );

/** Changes `tasks/workspace.yaml`: the permission mode of new projects (openspec permissions-default). */
export const useEditWorkspace = () =>
  useWrite(
    (args: { ws: string; body: EditWorkspaceInput }) => call("editWorkspace", args),
    () => [keys.workspaces(), keys.status()],
  );

export const useRemoveWorkspace = () =>
  useWrite(
    (ws: string) => call("removeWorkspace", { ws }),
    () => [keys.workspaces(), keys.status()],
  );

/** "Change folder" (openspec workspace-move): the folder where the files are now. */
export const useSetWorkspaceFolder = () =>
  useWrite(
    (args: { ws: string; path: string }) => call("setWorkspaceFolder", args),
    () => [keys.workspaces(), keys.status()],
  );

/** "Move folder" (openspec workspace-move): AW moves the files into the location. */
export const useMoveWorkspace = () =>
  useWrite(
    (args: { ws: string; parent: string; stop_sessions?: boolean }) => call("moveWorkspace", args),
    () => [keys.workspaces(), keys.status()],
  );

export const useAddProject = (ws: string) =>
  useWrite(
    (body: { slug: string; name?: string }) => call("addProject", { ws, body }),
    () => [keys.projects(ws), keys.workspaces()],
  );

export const useEditProject = (ws: string, project: string) =>
  useWrite(
    (body: EditProjectInput) => call("editProject", { ws, project, body }),
    () => [keys.projects(ws), keys.workspaces()],
  );

/** The instructions file of a project, or null (openspec project-instructions). */
export const useProjectInstructions = (ws: string, project: string) =>
  useQuery({
    queryKey: setupKeys.instructions(ws, project),
    queryFn: () => call("projectInstructions", { ws, project }),
  });

/** Writes the instructions with the hash that the form loaded (null: no file yet). */
export const useWriteProjectInstructions = (ws: string, project: string) =>
  useWrite(
    (args: { content: string; base: string | null }) =>
      call("writeProjectInstructions", { ws, project, ...args }),
    () => [keys.kb(ws)],
  );

/** What a remove of the project stops (openspec project-remove); read when the dialog opens. */
export const useProjectRemoval = (ws: string, project: string, enabled: boolean) =>
  useQuery({
    queryKey: ["aw", "ws", ws, "projects", project, "removal"] as const,
    queryFn: () => call("projectRemoval", { ws, project }),
    enabled,
  });

export const useRemoveProject = (ws: string) =>
  useWrite(
    (project: string) => call("removeProject", { ws, project }),
    // Each view of the workspace changes: the projects, the tasks, the Inbox and the bindings.
    () => [["aw", "ws", ws] as const, keys.workspaces()],
  );

export const useEditBindings = (ws: string) =>
  useWrite(
    (body: EditBindingsInput) => call("editBindings", { ws, body }),
    () => [setupKeys.bindings(ws), keys.sessionHosts(ws)],
  );

export const useSetSyncNetwork = (ws: string) =>
  useWrite(
    (body: SyncNetworkInput) => call("setSyncNetwork", { workspace: ws, body }),
    () => [setupKeys.syncNetwork(ws), keys.sync()],
  );
