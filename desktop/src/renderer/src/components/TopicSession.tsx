// The section "Agent session" of the topic dialog (openspec inbox-topic-agent, spec inbox-sources
// "Sources page"): the computer, the agent with the options that its plugin describes, and what the
// agent can use. The app names no model: a value that is the default of the plugin is not stored.
import { DEFAULT_BATCH_LIMIT_MIN, topicAccessOf, type TopicSession } from "@aw/client/inbox-plan";
import {
  Alert,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { deviceOffer, type SessionHostName } from "../agent-session-model.ts";
import { useDevices, useSessionHosts } from "../queries.ts";
import { MODE_LABEL, type PermissionMode } from "../session-options-model.ts";
import { MODES, OptionField, SectionTitle } from "./AgentSession.tsx";
import { FolderField } from "./ProjectCreate.tsx";

const ACCESS = { sort: "Sort only", full: "Full access" } as const;
type Access = keyof typeof ACCESS;

/** The session to save: with Sort only, no choice of Full access; no value that is a default. */
export function cleanSession(session: TopicSession): TopicSession {
  const next = { ...session };
  if (topicAccessOf({ session }) === "sort") {
    delete next.access;
    delete next.host;
    delete next.folder;
    delete next.permission_mode;
  }
  if (next.batch_limit_min === DEFAULT_BATCH_LIMIT_MIN) delete next.batch_limit_min;
  if (next.agent_options && Object.keys(next.agent_options).length === 0) delete next.agent_options;
  return next;
}

export function TopicSessionFields(props: {
  ws: string;
  /** The collecting device of the source: the device of a topic that names none. */
  collector: string | null;
  session: TopicSession;
  onChange: (session: TopicSession) => void;
  /** The messages that wait on the device of the saved topic, or null for a new topic. */
  waiting: { device: string | null; count: number } | null;
}) {
  const { session, collector } = props;
  const computers = (useDevices(props.ws).data ?? []).filter(
    (d) => d.state === "valid" && d.role !== "mobile",
  );
  const hosts = useSessionHosts(props.ws).data;
  const nameOf = (slug: string) => computers.find((d) => d.slug === slug)?.name ?? slug;
  const device = session.device ?? collector ?? "";
  const offer = deviceOffer(
    hosts,
    device,
    computers.map((d) => d.slug),
    session.agent ?? "claude",
  );
  const agent =
    offer.agents.find((a) => a.name === (session.agent ?? "claude")) ?? offer.agents[0]!;
  const access = topicAccessOf({ session });
  const mode = session.permission_mode ?? "default";
  const host = session.host ?? "tmux";
  const set = (patch: Partial<TopicSession>) => props.onChange({ ...session, ...patch });
  const setDevice = (value: string) => {
    const next = { ...session };
    if (value === "") delete next.device;
    else next.device = value;
    props.onChange(next);
  };
  const setOption = (key: string, value: string | boolean, isDefault: boolean) => {
    const options = { ...session.agent_options };
    if (isDefault) delete options[key];
    else options[key] = value;
    set({ agent_options: options });
  };
  const waiting = props.waiting;
  const moved = waiting !== null && waiting.count > 0 && waiting.device !== device;
  return (
    <Stack spacing={2} component="section" aria-label="Agent session">
      <SectionTitle>Agent session</SectionTitle>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          size="small"
          label="Runs on"
          value={session.device ?? ""}
          onChange={(e) => setDevice(e.target.value)}
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
          sx={{ flex: 1 }}
        >
          <MenuItem value="">
            Collecting device{collector ? ` · ${nameOf(collector)}` : ""}
          </MenuItem>
          {computers.map((d) => (
            <MenuItem key={d.slug} value={d.slug}>
              {d.name}
            </MenuItem>
          ))}
          {/* The device of the topic, also when this device has no record of it. */}
          {session.device && !computers.some((d) => d.slug === session.device) && (
            <MenuItem value={session.device}>{session.device}</MenuItem>
          )}
        </TextField>
        <TextField
          select
          size="small"
          label="Agent"
          value={agent.name}
          onChange={(e) => {
            // The options belong to one agent.
            const next = { ...session, agent: e.target.value };
            delete next.agent_options;
            props.onChange(next);
          }}
          sx={{ flex: 1 }}
        >
          {offer.agents.map((a) => (
            <MenuItem key={a.name} value={a.name}>
              {a.label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {offer.stale && (
        <Typography variant="caption" color="text.secondary">
          No recent update from {nameOf(device)}
        </Typography>
      )}
      {moved && (
        <Alert severity="warning">
          {waiting.count} {waiting.count === 1 ? "message waits" : "messages wait"} on{" "}
          {nameOf(waiting.device ?? "")}. {nameOf(device)} reads only the messages of the last day.
        </Alert>
      )}
      {agent.options.map((option) => (
        <OptionField
          key={option.key}
          option={option}
          value={session.agent_options?.[option.key] ?? option.default}
          onChange={(value) => setOption(option.key, value, value === option.default)}
        />
      ))}
      <Stack spacing={0.5}>
        <Typography variant="subtitle2" id="agent-access-label">
          Agent access
        </Typography>
        <RadioGroup
          row
          aria-labelledby="agent-access-label"
          value={access}
          onChange={(e) => set({ access: e.target.value as Access })}
        >
          {(Object.keys(ACCESS) as Access[]).map((a) => (
            <FormControlLabel key={a} value={a} control={<Radio />} label={ACCESS[a]} />
          ))}
        </RadioGroup>
      </Stack>
      {access === "full" && (
        <>
          <Alert severity={mode === "skip" ? "error" : "warning"}>
            Other people write these messages. With full access, the agent can run commands and use
            your accounts on {nameOf(device)}
            {mode === "skip" ? ", with no gate." : "."}
          </Alert>
          <Stack spacing={0.5}>
            <Typography variant="subtitle2" id="topic-host-label">
              Runs in
            </Typography>
            <RadioGroup
              row
              aria-labelledby="topic-host-label"
              value={host}
              onChange={(e) => set({ host: e.target.value as SessionHostName })}
            >
              {offer.hosts.map((h) => (
                <FormControlLabel key={h.name} value={h.name} control={<Radio />} label={h.label} />
              ))}
              {/* The saved host, also when the device does not report it now. */}
              {!offer.hosts.some((h) => h.name === host) && (
                <FormControlLabel value={host} control={<Radio />} label={host} />
              )}
            </RadioGroup>
          </Stack>
          <FolderField
            label="Folder"
            purpose="session"
            value={session.folder ?? ""}
            onPick={(picked) => set({ folder: picked.path })}
            onChange={(folder) => set({ folder })}
            placeholder="/work/reviews"
          />
          <TextField
            select
            size="small"
            label="Permissions"
            value={mode}
            onChange={(e) => set({ permission_mode: e.target.value as PermissionMode })}
            helperText={
              mode === "skip" ? undefined : "AW refuses each command that needs your approval."
            }
          >
            {MODES.map((m) => (
              <MenuItem key={m} value={m}>
                {MODE_LABEL[m]}
              </MenuItem>
            ))}
          </TextField>
        </>
      )}
    </Stack>
  );
}
