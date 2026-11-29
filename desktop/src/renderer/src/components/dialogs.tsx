// The New task, Start session and Add a project dialogs, and the context that opens them (a button,
// the app menu, CmdOrCtrl+N, an empty screen).
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Alert,
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
} from "@mui/material";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { z } from "zod";
import type { Project, Task, WorkspaceSummary } from "../../../shared/channels.ts";
import { useAttachments } from "../attachments.ts";
import { errorText } from "../bridge.ts";
import { taskLabel, titleFromFirstMessage } from "../model.ts";
import { useCreateTask, useCredentials, useProjects, useTasks } from "../queries.ts";
import {
  AgentSessionSection,
  SectionTitle,
  StartSessionDialog,
  useAgentSession,
} from "./AgentSession.tsx";
import { AttachmentBox } from "./Attachments.tsx";
import { PairDialog } from "./Pairing.tsx";
import { AddProjectDialog } from "./ProjectCreate.tsx";
import { SyncDialog } from "./SyncDialog.tsx";
import { CreateWorkspaceDialog, RemoveDialog, RenameDialog } from "./WorkspaceMenu.tsx";

/** What the app opens after "Add a project": the Board, or New task with the project. */
export type AfterProject = "board" | "task";

interface Dialogs {
  newTask(project?: string | null): void;
  /** Start session: "Start session…" and "Start new session…" of a task (agent-session-link). */
  startSession(task: Task): void;
  /** Add a project to `ws` (default: the current workspace) (openspec create-flows). */
  addProject(ws?: string | null, then?: AfterProject): void;
  /** The Sync dialog (add-desktop-devices-knowledge). */
  sync(): void;
  /** Pair a device. */
  pair(): void;
  /**
   * A workspace dialog (npc-11). It lives in the provider, not in the navigation: a window narrower
   * than 600 px hides the navigation, and the dialog must stay open.
   */
  workspace(action: WorkspaceAction, target?: WorkspaceSummary): void;
  /** True while a dialog of the provider is open (fc1-d3). */
  isOpen(): boolean;
}

const DialogsContext = createContext<Dialogs>({
  isOpen: () => false,
  newTask: () => undefined,
  startSession: () => undefined,
  workspace: () => undefined,
  addProject: () => undefined,
  sync: () => undefined,
  pair: () => undefined,
});

export function useDialogs(): Dialogs {
  return useContext(DialogsContext);
}

/**
 * The open dialog. A dialog of a workspace keeps the workspace of the moment it opened: a
 * navigation to another workspace (a notification click) must not move its writes (fc1-d1).
 */
type Open =
  | { kind: "task"; ws: string; project: string | null }
  | { kind: "session"; ws: string; task: Task }
  | { kind: "project"; ws: string; then: AfterProject }
  | { kind: "sync" }
  | { kind: "pair"; ws: string }
  | { kind: "workspace"; action: WorkspaceAction; target: WorkspaceSummary | null }
  | null;

/** The workspace dialogs: Add a workspace, Rename, Remove from this device. */
export type WorkspaceAction = "add" | "rename" | "remove";

export function DialogsProvider({ ws, children }: { ws: string | undefined; children: ReactNode }) {
  const [open, setOpenState] = useState<Open>(null);
  // The open dialog at once, also before the next render (isOpen).
  const shown = useRef<Open>(null);
  const setOpen = useCallback((next: Open) => {
    shown.current = next;
    setOpenState(next);
  }, []);
  const navigate = useNavigate();
  // The current workspace when a dialog opens. A ref keeps the functions of the context stable.
  const current = useRef(ws);
  useEffect(() => {
    current.current = ws;
  }, [ws]);
  const value = useMemo<Dialogs>(() => {
    /** Opens a dialog of the current workspace; with no workspace, it opens nothing. */
    const inWorkspace = (make: (ws: string) => Open, target?: string | null) => {
      const at = target ?? current.current;
      if (at) setOpen(make(at));
    };
    return {
      newTask: (project) =>
        inWorkspace((at) => ({ kind: "task", ws: at, project: project ?? null })),
      startSession: (task) => inWorkspace((at) => ({ kind: "session", ws: at, task })),
      workspace: (action, target) => setOpen({ kind: "workspace", action, target: target ?? null }),
      addProject: (target, then = "board") =>
        inWorkspace((at) => ({ kind: "project", ws: at, then }), target),
      sync: () => setOpen({ kind: "sync" }),
      pair: () => inWorkspace((at) => ({ kind: "pair", ws: at })),
      isOpen: () => shown.current !== null,
    };
  }, [setOpen]);
  const close = () => setOpen(null);
  // The dialog lives here, not in the navigation: a narrow window hides the navigation, and the
  // dialog must stay open (openspec create-flows).
  const added = (target: string, then: AfterProject) => (project: Project) => {
    if (then === "task" && target === ws)
      setOpen({ kind: "task", ws: target, project: project.slug });
    else void navigate(`/w/${target}/p/${project.slug}/board`);
  };
  return (
    <DialogsContext.Provider value={value}>
      {children}
      {open?.kind === "task" && (
        <NewTaskDialog ws={open.ws} project={open.project} onClose={close} />
      )}
      {open?.kind === "session" && (
        <StartSessionDialog ws={open.ws} task={open.task} onClose={close} />
      )}
      {open?.kind === "project" && (
        <AddProjectDialog ws={open.ws} onClose={close} onAdded={added(open.ws, open.then)} />
      )}
      {open?.kind === "sync" && <SyncDialog onClose={close} />}
      {open?.kind === "pair" && <PairDialog ws={open.ws} onClose={close} />}
      {open?.kind === "workspace" && open.action === "add" && (
        <CreateWorkspaceDialog onClose={close} />
      )}
      {open?.kind === "workspace" && open.action === "rename" && open.target && (
        <RenameDialog ws={open.target} onClose={close} />
      )}
      {open?.kind === "workspace" && open.action === "remove" && open.target && (
        <RemoveDialog ws={open.target} onClose={close} />
      )}
    </DialogsContext.Provider>
  );
}

const newTaskForm = z.object({
  // Principle 8: the first message goes as written; the check ignores the outer spaces.
  first_message: z
    .string()
    .refine((t) => t.trim().length >= 3, "Write a first message of 3 or more characters."),
  project: z.string().min(1, "Select a project."),
  title: z.string().trim().max(500),
  test_server: z.string(),
  credentials: z.array(z.string()),
  parent: z.string(),
});
type NewTaskForm = z.infer<typeof newTaskForm>;

/** The task part of the body of `createTask` from the form: empty fields are left out. */
export function createTaskBody(form: NewTaskForm) {
  const credentials = [...new Set(form.credentials.map((c) => c.trim()).filter(Boolean))];
  return {
    project: form.project,
    title: form.title.trim() || titleFromFirstMessage(form.first_message),
    first_message: form.first_message,
    ...(form.test_server ? { test_server: form.test_server } : {}),
    ...(credentials.length > 0 ? { credentials } : {}),
    ...(form.parent ? { parent: form.parent } : {}),
  };
}

/** A select that shows its empty value ("None") under the label (dsc-11). */
const SHOW_EMPTY = { select: { displayEmpty: true } } as const;

/** New task in a workspace with no open project: the next step is a project (review 5.3). */
function NoProject({ ws, onClose }: { ws: string; onClose: () => void }) {
  const dialogs = useDialogs();
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="new-task-title">
      <DialogTitle id="new-task-title">Add a project first</DialogTitle>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => dialogs.addProject(ws, "task")}>
          Add a project
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/**
 * New task: the section "Task" and the section "Agent session" with the last choices of the
 * project (openspec agent-session-link). The button is always "Create task"; the start fields go
 * with the task only for "Start a session now".
 */
export function NewTaskDialog(props: { ws: string; project: string | null; onClose: () => void }) {
  const projects = useProjects(props.ws);
  const tasks = useTasks(props.ws);
  const credentials = useCredentials(props.ws);
  const create = useCreateTask(props.ws);
  const images = useAttachments();
  const navigate = useNavigate();
  // An archived project gets no new tasks (gap-setup M3).
  const list = (projects.data ?? []).filter((p) => p.archived !== true);
  const archived = new Set(
    (projects.data ?? []).filter((p) => p.archived === true).map((p) => p.slug),
  );
  const { control, handleSubmit, watch, formState, getValues, setValue } = useForm<NewTaskForm>({
    resolver: zodResolver(newTaskForm),
    defaultValues: {
      first_message: "",
      project:
        props.project !== null && !archived.has(props.project)
          ? props.project
          : (list[0]?.slug ?? ""),
      title: "",
      test_server: "",
      credentials: [],
      parent: "",
    },
  });
  // The default value is read once: select the first project when the list loads later (review 11).
  const firstSlug = list[0]?.slug ?? "";
  useEffect(() => {
    if (firstSlug && !getValues("project")) setValue("project", firstSlug);
  }, [firstSlug, getValues, setValue]);
  const project = watch("project");
  const firstMessage = watch("first_message");
  const current = list.find((p) => p.slug === project);
  const session = useAgentSession(props.ws, project || null);
  // The test server and the credentials start with the last choices of the project, until the
  // person changes them.
  const { dirtyFields } = formState;
  const chosen = session.choices;
  const servers = current?.test_servers ?? [];
  useEffect(() => {
    if (!chosen) return;
    if (!dirtyFields.test_server) {
      const server = chosen.test_server ?? "";
      setValue("test_server", servers.includes(server) ? server : "");
    }
    if (!dirtyFields.credentials) setValue("credentials", [...chosen.credentials]);
    // Only a new answer of awd changes the values.
  }, [chosen]);
  const parents = (tasks.data ?? []).filter(
    (t) => t.project === project && t.stage !== "done" && !t.archived,
  );
  const names = (credentials.data ?? []).map((c) => c.name);
  if (projects.isSuccess && list.length === 0)
    return <NoProject ws={props.ws} onClose={props.onClose} />;
  const start = session.form.start;
  const blocked = start && (session.loading || session.problem !== null);
  const submit = handleSubmit((form) => {
    if (blocked) return;
    create.mutate(
      {
        body: { ...createTaskBody(form), ...(start ? session.body() : {}) },
        images: images.items,
      },
      {
        onSuccess: (reply) => {
          props.onClose();
          void navigate(`/w/${props.ws}/tasks/${(reply as { task: { id: string } }).task.id}`);
        },
      },
    );
  });
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" aria-labelledby="new-task-title">
      <DialogTitle id="new-task-title">New task</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <Stack spacing={2} component="section" aria-label="Task">
            <SectionTitle>Task</SectionTitle>
            <AttachmentBox attachments={images} attachButton disabled={create.isPending}>
              <Controller
                name="first_message"
                control={control}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    label="First message"
                    multiline
                    fullWidth
                    minRows={5}
                    autoFocus
                    placeholder="/my-team:implement Add a CSV export to the reports page."
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  />
                )}
              />
            </AttachmentBox>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Controller
                name="title"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Title"
                    fullWidth
                    placeholder={
                      titleFromFirstMessage(firstMessage) || "Made from the first message"
                    }
                  />
                )}
              />
              <Controller
                name="project"
                control={control}
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    select
                    label="Project"
                    fullWidth
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  >
                    {list.map((p) => (
                      <MenuItem key={p.slug} value={p.slug}>
                        {p.name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Stack>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Controller
                name="parent"
                control={control}
                render={({ field }) => (
                  <TextField {...field} select label="Parent task" fullWidth slotProps={SHOW_EMPTY}>
                    <MenuItem value="">None</MenuItem>
                    {parents.map((t) => (
                      <MenuItem key={t.id} value={t.id}>
                        {taskLabel(t)} · {t.title}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
              <Controller
                name="test_server"
                control={control}
                render={({ field }) => (
                  <TextField {...field} select label="Test server" fullWidth slotProps={SHOW_EMPTY}>
                    <MenuItem value="">None</MenuItem>
                    {servers.map((name) => (
                      <MenuItem key={name} value={name}>
                        {name}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Stack>
            <Controller
              name="credentials"
              control={control}
              render={({ field }) => (
                <Autocomplete
                  multiple
                  options={names}
                  value={field.value}
                  onChange={(_e, value) => field.onChange(value)}
                  noOptionsText="No credentials yet. Add one in Credentials."
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Credentials"
                      placeholder={field.value.length === 0 ? "None" : undefined}
                    />
                  )}
                />
              )}
            />
          </Stack>
          <AgentSessionSection ws={props.ws} session={session} />
          {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={() => void submit()}
          disabled={create.isPending || formState.isSubmitting || blocked}
        >
          Create task
        </Button>
      </DialogActions>
    </Dialog>
  );
}
