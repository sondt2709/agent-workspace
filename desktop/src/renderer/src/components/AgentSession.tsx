// The section "Agent session" (openspec agent-session-link): the fields of New task, the Inbox card
// "Create task" and Start session (Agent, Device, Runs in, Work in, Permissions and the options of
// the agent plugin), the Start session dialog, the Activity card of a task with no or a stopped
// session, and the group "Agent session" of the task Properties. The agents, the hosts and the
// options come from the health of the selected device; the values start from the last choices of
// the project.
import PlayArrow from "@mui/icons-material/PlayArrowOutlined";
import Replay from "@mui/icons-material/ReplayOutlined";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import type { Task } from "../../../shared/channels.ts";
import {
  DEFAULT_CHOICES,
  deviceOffer,
  formFromChoices,
  linkRows,
  resolveForm,
  sessionAgent,
  sessionCard,
  sessionProblem,
  startBody,
  stopCause,
  type AgentSessionForm,
  type PluginOption,
} from "../agent-session-model.ts";
import { errorText } from "../bridge.ts";
import { sessionFolder } from "../create-model.ts";
import { clockTime } from "../devices-model.ts";
import { details, pauseLabel, taskLabel } from "../model.ts";
import {
  useProjects,
  useResumeSession,
  useSessionChoices,
  useSessionHosts,
  useStartSession,
} from "../queries.ts";
import {
  CHECKOUT_WARNING,
  KEEP_BRANCH_WARNING,
  MODE_LABEL,
  NO_COMMIT_HINT,
  projectMode,
  SKIP_WARNING,
  WORK_IN_LABEL,
  worktreeBlocked,
  type PermissionMode,
  type WorkIn,
} from "../session-options-model.ts";
import { useBindings } from "../setup-queries.ts";
import { useDialogs } from "./dialogs.tsx";
import { CardFrame } from "./GateCard.tsx";
import { FolderField } from "./ProjectCreate.tsx";
import { WorksInRow } from "./SessionOptions.tsx";
import { StopSessionDialog } from "./TaskActions.tsx";
import { OpenTerminalButton } from "./TerminalView.tsx";

export const MODES: PermissionMode[] = ["default", "accept_edits", "skip"];
const WORK_IN: WorkIn[] = ["worktree", "checkout", "folder"];

/**
 * The state of the section: the last choices of the project, the changes of the person, and the
 * values that the project and the selected device allow. Another project starts again.
 */
export function useAgentSession(ws: string, project: string | null) {
  const projects = useProjects(ws);
  const hosts = useSessionHosts(ws);
  const choices = useSessionChoices(ws, project);
  const current = projects.data?.find((p) => p.slug === project);
  const [changes, setChanges] = useState<{
    project: string | null;
    form: Partial<AgentSessionForm>;
  }>({ project, form: {} });
  const own = changes.project === project ? changes.form : {};
  const base = formFromChoices(choices.data ?? DEFAULT_CHOICES);
  const blocked = (device: string) => worktreeBlocked(hosts.data, device, project);
  const resolved = resolveForm(
    { ...base, ...own },
    {
      hosts: hosts.data,
      devices: current?.devices ?? [],
      defaultAgent: current?.default_agent ?? "claude",
      worktreeBlocked: blocked,
    },
  );
  const set = (patch: Partial<AgentSessionForm>) =>
    setChanges((prev) => ({
      project,
      form: { ...(prev.project === project ? prev.form : {}), ...patch },
    }));
  return {
    ...resolved,
    set,
    /** The project, or undefined while it loads. */
    project: current,
    /** The last choices, or null while they load or with an older awd. */
    choices: choices.data ?? null,
    /** The choices and the hosts load: the buttons wait. */
    loading: (choices.isPending && choices.fetchStatus !== "idle") || hosts.isPending,
    hostKnown: hosts.isSuccess,
    blocked: blocked(resolved.form.device),
    problem: sessionProblem(resolved.form),
    body: () => startBody(resolved.form, hosts.isSuccess),
  };
}

export type AgentSession = ReturnType<typeof useAgentSession>;

/** The title of a section of a dialog: "Task", "Agent session". */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Typography variant="overline" color="text.secondary" component="h3">
      {children}
    </Typography>
  );
}

export function OptionField(props: {
  option: PluginOption;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
  disabled?: boolean;
}) {
  const { option } = props;
  if (option.kind === "boolean") {
    return (
      <FormControlLabel
        control={
          <Switch
            checked={props.value === true}
            disabled={props.disabled}
            onChange={(e) => props.onChange(e.target.checked)}
          />
        }
        label={option.label}
      />
    );
  }
  return (
    <TextField
      select
      label={option.label}
      value={typeof props.value === "string" ? props.value : String(option.default)}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value)}
    >
      {(option.choices ?? []).map((c) => (
        <MenuItem key={c.value} value={c.value}>
          {c.label}
        </MenuItem>
      ))}
    </TextField>
  );
}

/**
 * Agent, Device, Runs in, Work in, Permissions and the options of the agent plugin. Only complex
 * items have a text: the skip warning, the checkout warning, a checkout with no commit, a device
 * with no checkout, and a device with no recent health.
 */
export function AgentSessionFields(props: {
  ws: string;
  session: AgentSession;
  /** The key of the task, for the folder check; null for a new task. */
  taskKey?: string | null;
  disabled?: boolean;
}) {
  const { session, disabled } = props;
  const { form, offer, agent } = session;
  const set = session.set;
  const hosts = useSessionHosts(props.ws);
  const bindings = useBindings(props.ws);
  const devices = session.project?.devices ?? [];
  const projectDefault = projectMode(session.project);
  const mode = form.mode === "project" ? projectDefault : form.mode;
  const folder = sessionFolder(
    { self: bindings.data, devices: hosts.data?.devices },
    form.device,
    session.project?.slug ?? null,
    props.taskKey ?? null,
    form,
  );
  if (session.project && devices.length === 0) {
    return (
      <Alert severity="info">The project has no device. Add one in the project settings.</Alert>
    );
  }
  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          label="Agent"
          fullWidth
          value={form.agent}
          disabled={disabled}
          onChange={(e) => set({ agent: e.target.value })}
        >
          {offer.agents.map((a) => (
            <MenuItem key={a.name} value={a.name}>
              {a.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          label="Device"
          fullWidth
          value={devices.includes(form.device) ? form.device : ""}
          disabled={disabled}
          onChange={(e) => set({ device: e.target.value })}
        >
          {devices.map((d) => (
            <MenuItem key={d} value={d}>
              {d}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {offer.stale && (
        <Typography variant="caption" color="text.secondary">
          No recent update from {form.device}
        </Typography>
      )}
      <Stack spacing={0.5}>
        <Typography variant="subtitle2" id="runs-in-label">
          Runs in
        </Typography>
        <RadioGroup
          row
          aria-labelledby="runs-in-label"
          value={form.host}
          onChange={(e) => set({ host: e.target.value })}
        >
          {offer.hosts.map((h) => (
            <FormControlLabel
              key={h.name}
              value={h.name}
              control={<Radio />}
              disabled={disabled}
              label={h.label}
            />
          ))}
        </RadioGroup>
      </Stack>
      <Stack spacing={0.5}>
        <Typography variant="subtitle2" id="work-in-label">
          Work in
        </Typography>
        <RadioGroup
          row
          aria-labelledby="work-in-label"
          value={form.workIn}
          onChange={(e) => set({ workIn: e.target.value as WorkIn })}
        >
          {WORK_IN.map((w) => (
            <FormControlLabel
              key={w}
              value={w}
              control={<Radio />}
              disabled={disabled || (w === "worktree" && session.blocked)}
              label={WORK_IN_LABEL[w]}
            />
          ))}
        </RadioGroup>
        {session.blocked && (
          <Typography variant="caption" color="text.secondary">
            {NO_COMMIT_HINT}
          </Typography>
        )}
        {form.workIn === "checkout" && (
          <>
            <FormControlLabel
              control={
                <Switch
                  checked={form.switchBranch}
                  disabled={disabled}
                  onChange={(e) => set({ switchBranch: e.target.checked })}
                />
              }
              label="Switch to the task branch"
            />
            <Alert severity="warning">
              {form.switchBranch ? CHECKOUT_WARNING : KEEP_BRANCH_WARNING}
            </Alert>
          </>
        )}
        {form.workIn === "folder" && (
          <FolderField
            label={`Folder on ${form.device}`}
            purpose="session"
            value={form.folder}
            onPick={(picked) => set({ folder: picked.path })}
            onChange={(value) => set({ folder: value })}
            placeholder="/work/billing-api/services/api"
            disabled={disabled}
          />
        )}
        {folder?.missing && <Alert severity="warning">{folder.text}</Alert>}
      </Stack>
      <TextField
        select
        label="Permissions"
        value={form.mode}
        disabled={disabled}
        onChange={(e) => set({ mode: e.target.value as AgentSessionForm["mode"] })}
      >
        <MenuItem value="project">Project default · {MODE_LABEL[projectDefault]}</MenuItem>
        {MODES.map((m) => (
          <MenuItem key={m} value={m}>
            {MODE_LABEL[m]}
          </MenuItem>
        ))}
      </TextField>
      {mode === "skip" && <Alert severity="error">{SKIP_WARNING}</Alert>}
      {agent.options.map((option) => (
        <OptionField
          key={option.key}
          option={option}
          value={form.agentOptions[option.key]}
          disabled={disabled}
          onChange={(value) => set({ agentOptions: { ...form.agentOptions, [option.key]: value } })}
        />
      ))}
    </Stack>
  );
}

/**
 * The section of New task and the Inbox card: the title, the choice "Start a session now" or "Do
 * not start a session", and the fields with "Start a session now".
 */
export function AgentSessionSection(props: {
  ws: string;
  session: AgentSession;
  disabled?: boolean;
}) {
  const { session } = props;
  return (
    <Stack spacing={2} component="section" aria-label="Agent session">
      <SectionTitle>Agent session</SectionTitle>
      <RadioGroup
        aria-label="Start"
        value={session.form.start ? "start" : "none"}
        onChange={(e) => session.set({ start: e.target.value === "start" })}
      >
        <FormControlLabel
          value="start"
          control={<Radio />}
          disabled={props.disabled}
          label="Start a session now"
        />
        <FormControlLabel
          value="none"
          control={<Radio />}
          disabled={props.disabled}
          label="Do not start a session"
        />
      </RadioGroup>
      {session.form.start && (
        <AgentSessionFields ws={props.ws} session={session} disabled={props.disabled} />
      )}
    </Stack>
  );
}

/** Start session: also "Start session…" and "Start new session…" of the task page. */
export function StartSessionDialog(props: { ws: string; task: Task; onClose: () => void }) {
  const session = useAgentSession(props.ws, props.task.project);
  const start = useStartSession(props.ws);
  return (
    <Dialog
      open
      onClose={props.onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="start-session-title"
    >
      <DialogTitle id="start-session-title">
        Start session
        <Typography variant="caption" color="text.secondary" component="div">
          {taskLabel(props.task)} · {props.task.title ?? "(no title)"}
        </Typography>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={3} sx={{ pt: 1 }}>
          <AgentSessionFields ws={props.ws} session={session} taskKey={props.task.key} />
          {start.isError && <Alert severity="error">{errorText(start.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={session.loading || session.problem !== null || start.isPending}
          onClick={() =>
            start.mutate({ task: props.task.id, ...session.body() }, { onSuccess: props.onClose })
          }
        >
          Start session
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** "Resume session" of the current session of a task. */
function ResumeButton(props: {
  ws: string;
  task: Task;
  session: string | null;
  variant?: "contained" | "outlined";
}) {
  const resume = useResumeSession(props.ws);
  return (
    <>
      <Button
        variant={props.variant ?? "contained"}
        startIcon={<Replay />}
        disabled={props.session === null || resume.isPending}
        onClick={() => resume.mutate({ task: props.task.id, session: props.session! })}
      >
        Resume session
      </Button>
      {resume.isError && <Alert severity="error">{errorText(resume.error)}</Alert>}
    </>
  );
}

/**
 * The first card of Activity: "No agent session" with "Start session…", or "Session stopped on
 * <device>: <cause>" with "Resume session" and "Start new session…". Null when the session runs.
 */
export function AgentSessionCard({ ws, task }: { ws: string; task: Task }) {
  const dialogs = useDialogs();
  const card = sessionCard(task);
  if (!card) return null;
  if (card.kind === "none") {
    return (
      <CardFrame icon={<PlayArrow fontSize="small" />} title="No agent session">
        <Stack direction="row">
          <Button variant="contained" onClick={() => dialogs.startSession(task)}>
            Start session…
          </Button>
        </Stack>
      </CardFrame>
    );
  }
  return (
    <CardFrame
      icon={<Replay fontSize="small" />}
      title={`Session stopped on ${card.device || "its device"}: ${card.cause}`}
    >
      {card.resetsAt && (
        <Typography variant="body2">
          The limit resets at {clockTime(Date.parse(card.resetsAt))}.
        </Typography>
      )}
      {card.signIn && <OpenTerminalButton ws={ws} task={task.id} action="sign_in" />}
      <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
        {card.resumable && <ResumeButton ws={ws} task={task} session={card.session} />}
        <Button
          variant={card.resumable ? "outlined" : "contained"}
          onClick={() => dialogs.startSession(task)}
        >
          Start new session…
        </Button>
      </Stack>
    </CardFrame>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack spacing={0.5}>
      <Typography variant="subtitle2" color="text.secondary">
        {label}
      </Typography>
      {children}
    </Stack>
  );
}

/** The value of an option as the task Properties show it. */
function optionText(option: PluginOption, value: string | boolean | undefined): string {
  const v = value ?? option.default;
  if (option.kind === "boolean") return v === true ? "On" : "Off";
  return option.choices?.find((c) => c.value === v)?.label ?? String(v);
}

/** The agent options of a task: `agent_options`, with an older `agent_teams` as a fallback. */
function agentOptionsOf(task: Task): Record<string, string | boolean> {
  const options = (
    task as Task & {
      session_options?: {
        agent_options?: Record<string, string | boolean>;
        agent_teams?: boolean;
      } | null;
    }
  ).session_options;
  const own = { ...(options?.agent_options ?? {}) };
  if (own.agent_teams === undefined && typeof options?.agent_teams === "boolean") {
    own.agent_teams = options.agent_teams;
  }
  return own;
}

/**
 * The first group of the task Properties: "No session" with "Start session…", or the state, the
 * agent, the device, the host, the link rows, the folder, the options and the actions.
 */
export function AgentSessionGroup({ ws, task }: { ws: string; task: Task }) {
  const dialogs = useDialogs();
  const projects = useProjects(ws);
  const hosts = useSessionHosts(ws);
  const [stopping, setStopping] = useState(false);
  const project = projects.data?.find((p) => p.slug === task.project);
  const d = details(task);
  const session = d.session;
  const open = task.stage !== "done" && !task.archived;
  const title = (
    <Typography variant="overline" color="text.secondary" component="h3">
      Agent session
    </Typography>
  );
  if (!session) {
    return (
      <Stack spacing={1} component="section" aria-label="Agent session">
        {title}
        <Typography variant="body2">No session</Typography>
        {open && (
          <Stack direction="row">
            <Button variant="outlined" onClick={() => dialogs.startSession(task)}>
              Start session…
            </Button>
          </Stack>
        )}
      </Stack>
    );
  }
  const offer = deviceOffer(
    hosts.data,
    session.device,
    project?.devices ?? [],
    project?.default_agent ?? "claude",
  );
  const agentName = sessionAgent(task, project?.default_agent ?? "claude");
  const agent = offer.agents.find((a) => a.name === agentName);
  const host = offer.hosts.find((h) => h.name === session.host);
  const card = sessionCard(task);
  const running = session.state === "running";
  const options = agentOptionsOf(task);
  const mode = (
    task as Task & { session_options?: { permission_mode?: PermissionMode | null } | null }
  ).session_options?.permission_mode;
  return (
    <Stack spacing={2} component="section" aria-label="Agent session">
      {title}
      <Row label="State">
        <Typography variant="body2">
          {running
            ? d.paused
              ? `Paused · ${pauseLabel(d.paused)}`
              : "Running"
            : `Stopped · ${stopCause(session.reason)}`}
        </Typography>
      </Row>
      <Row label="Agent">
        <Typography variant="body2">{agent?.label ?? agentName}</Typography>
      </Row>
      <Row label="Device">
        <Typography variant="body2">{session.device}</Typography>
      </Row>
      <Row label="Runs in">
        <Typography variant="body2">{host?.label ?? session.host}</Typography>
      </Row>
      {linkRows(session, agent, host).map((row) => (
        <Row key={row.key} label={row.label}>
          <Typography
            variant="body2"
            sx={{ fontFamily: "var(--aw-font-mono)", overflowWrap: "anywhere" }}
          >
            {row.value}
          </Typography>
        </Row>
      ))}
      <WorksInRow ws={ws} task={task} />
      <Row label="Options">
        <Typography variant="body2">
          Permissions:{" "}
          {
            MODE_LABEL[
              running ? (session.permission_mode ?? "default") : (mode ?? projectMode(project))
            ]
          }
        </Typography>
        {(agent?.options ?? []).map((o) => (
          <Typography key={o.key} variant="body2">
            {o.label}: {optionText(o, options[o.key])}
          </Typography>
        ))}
      </Row>
      {open && (
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
          {running && <OpenTerminalButton ws={ws} task={task.id} action="attach" />}
          {card?.kind === "stopped" && card.resumable && (
            <ResumeButton ws={ws} task={task} session={card.session} variant="outlined" />
          )}
          {running ? (
            <Button variant="outlined" color="error" onClick={() => setStopping(true)}>
              Stop session
            </Button>
          ) : (
            <Button variant="outlined" onClick={() => dialogs.startSession(task)}>
              Start new session…
            </Button>
          )}
        </Stack>
      )}
      {stopping && (
        <StopSessionDialog
          ws={ws}
          task={task}
          device={session.device}
          onClose={() => setStopping(false)}
        />
      )}
    </Stack>
  );
}
