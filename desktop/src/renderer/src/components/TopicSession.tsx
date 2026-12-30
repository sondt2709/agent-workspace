// The section "Agent session" of the topic dialog (openspec inbox-topic-agent, spec inbox-sources
// "Sources page"). It has the fields of the task form (SessionFields.tsx) and "Agent access". The app
// names no model: a value that is the default of the plugin is not stored.
import { DEFAULT_BATCH_LIMIT_MIN, topicAccessOf, type TopicSession } from "@aw/client/inbox-plan";
import { Alert, Stack } from "@mui/material";
import type { SessionHostName } from "../agent-session-model.ts";
import { DEFAULT_CHOICES, formFromChoices, resolveForm } from "../agent-session-model.ts";
import { useDevices, useSessionHosts } from "../queries.ts";
import { FolderField } from "./ProjectCreate.tsx";
import {
  AgentDeviceFields,
  AgentOptionFields,
  FormSection,
  PermissionsField,
  RadioField,
} from "./SessionFields.tsx";

const ACCESS = [
  { value: "sort", label: "Sort only" },
  { value: "full", label: "Full access" },
] as const;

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
  const hosts = useSessionHosts(props.ws).data;
  const device = session.device ?? collector ?? "";
  const computers = (useDevices(props.ws).data ?? [])
    .filter((d) => d.state === "valid" && d.role !== "mobile")
    .map((d) => d.slug);
  // The device of the topic, also when this device has no record of it.
  const devices = device === "" || computers.includes(device) ? computers : [...computers, device];
  const resolved = resolveForm(
    {
      ...formFromChoices(DEFAULT_CHOICES),
      agent: session.agent ?? "claude",
      device,
      agentOptions: { ...session.agent_options },
    },
    { hosts, devices, defaultAgent: "claude", worktreeBlocked: () => false },
  );
  // With no collecting device, the field stays empty: the topic has no device.
  const view = { ...resolved, form: { ...resolved.form, device } };
  const access = topicAccessOf({ session });
  const mode = session.permission_mode ?? "default";
  const host = session.host ?? "tmux";
  // The saved host, also when the device does not report it now.
  const offered = view.offer.hosts;
  const hostList = offered.some((h) => h.name === host)
    ? offered
    : [...offered, { name: host, label: host }];
  const set = (patch: Partial<TopicSession>) => props.onChange({ ...session, ...patch });
  const without = (key: "device" | "agent_options", patch: Partial<TopicSession> = {}) => {
    const next = { ...session, ...patch };
    delete next[key];
    props.onChange(next);
  };
  const { waiting } = props;
  const moved = waiting !== null && waiting.count > 0 && waiting.device !== device;
  return (
    <FormSection title="Agent session">
      <AgentDeviceFields
        session={view}
        devices={devices}
        // The options belong to one agent.
        onAgent={(agent) => without("agent_options", { agent })}
        // A topic with no device follows the collecting device.
        onDevice={(value) => (value === collector ? without("device") : set({ device: value }))}
      />
      {moved && (
        <Alert severity="warning">
          {waiting.count} {waiting.count === 1 ? "message waits" : "messages wait"} on{" "}
          {waiting.device}. {device} reads only the messages of the last day.
        </Alert>
      )}
      <RadioField
        label="Agent access"
        value={access}
        options={ACCESS}
        onChange={(value) => set({ access: value })}
      />
      {access === "full" && (
        <Stack spacing={2}>
          <RadioField
            label="Runs in"
            value={host}
            options={hostList.map((h) => ({ value: h.name as SessionHostName, label: h.label }))}
            onChange={(value) => set({ host: value })}
          />
          <FolderField
            label={`Folder on ${device}`}
            purpose="session"
            value={session.folder ?? ""}
            onPick={(picked) => set({ folder: picked.path })}
            onChange={(folder) => set({ folder })}
            placeholder="/work/reviews"
          />
          <PermissionsField
            value={mode}
            onChange={(value) => set({ permission_mode: value })}
            helperText={
              mode === "skip" ? undefined : "AW refuses each command that needs your approval."
            }
          />
          <Alert severity={mode === "skip" ? "error" : "warning"}>
            Other people write these messages. With full access, the agent can run commands and use
            your accounts on {device}
            {mode === "skip" ? ", with no gate." : "."}
          </Alert>
        </Stack>
      )}
      <AgentOptionFields
        session={view}
        onChange={(option, value) => {
          const options = { ...session.agent_options };
          if (value === option.default) delete options[option.key];
          else options[option.key] = value;
          set({ agent_options: options });
        }}
      />
    </FormSection>
  );
}
