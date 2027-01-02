// The section "Agent session" of the topic dialog (openspec inbox-topic-agent, spec inbox-sources
// "Sources page"). It has the fields of the task form (SessionFields.tsx): a topic
// runs a normal agent session. A value that is a default is not stored.
import {
  DEFAULT_BATCH_LIMIT_MIN,
  DEFAULT_TOPIC_PERMISSIONS,
  topicProblem,
  type TopicSession,
} from "@aw/client/inbox-plan";
import { Alert } from "@mui/material";
import type { Dispatch, SetStateAction } from "react";
import { DEFAULT_CHOICES, formFromChoices, resolveForm, RUNS_IN } from "../agent-session-model.ts";
import type { OrcaCheck } from "../orca-check.ts";
import { useDevices, useSessionHosts } from "../queries.ts";
import { FolderField } from "./ProjectCreate.tsx";
import {
  AgentDeviceFields,
  AgentOptionFields,
  FormSection,
  PermissionsField,
  RadioField,
} from "./SessionFields.tsx";

/** The warning of "Skip permissions" for a topic: the text of the messages comes from other people. */
const TOPIC_SKIP_WARNING =
  "The agent runs each command as you, with no gate. Other people write the messages that it reads.";

/** The session to save: no value that is a default. */
export function cleanSession(session: TopicSession): TopicSession {
  const next = { ...session };
  if (!next.folder) delete next.folder;
  if (next.batch_limit_min === DEFAULT_BATCH_LIMIT_MIN) delete next.batch_limit_min;
  if (next.agent_options && Object.keys(next.agent_options).length === 0) delete next.agent_options;
  return next;
}

export function TopicSessionFields(props: {
  ws: string;
  /** The collecting device of the source: the device of a topic that names none. */
  collector: string | null;
  session: TopicSession;
  onChange: Dispatch<SetStateAction<TopicSession>>;
  /** The check of a selected Orca: the dialog waits for it. */
  orca: OrcaCheck;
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
  const mode = session.permission_mode ?? DEFAULT_TOPIC_PERMISSIONS;
  const host = session.host ?? "tmux";
  const set = (patch: Partial<TopicSession>) => props.onChange({ ...session, ...patch });
  const without = (key: "device" | "agent_options", patch: Partial<TopicSession> = {}) => {
    const next = { ...session, ...patch };
    delete next[key];
    props.onChange(next);
  };
  const { waiting, orca } = props;
  const checkOrca = (target: string) =>
    void orca.check(target, devices, () => props.onChange((old) => ({ ...old, host: "tmux" })));
  const moved = waiting !== null && waiting.count > 0 && waiting.device !== device;
  return (
    <FormSection title="Agent session">
      <AgentDeviceFields
        session={view}
        devices={devices}
        // The options belong to one agent.
        onAgent={(agent) => without("agent_options", { agent })}
        // A topic with no device follows the collecting device.
        onDevice={(value) => {
          if (value === collector) without("device");
          else set({ device: value });
          if (host === "orca") checkOrca(value);
          else orca.clear();
        }}
      />
      {moved && (
        <Alert severity="warning">
          {waiting.count} {waiting.count === 1 ? "message waits" : "messages wait"} on{" "}
          {waiting.device}. {device} reads only the messages of the last day.
        </Alert>
      )}
      <RadioField
        label="Runs in"
        value={host}
        options={RUNS_IN}
        onChange={(value) => {
          set({ host: value });
          if (value === "orca") checkOrca(device);
          else orca.clear();
        }}
      >
        {orca.problem && <Alert severity="warning">{orca.problem}</Alert>}
      </RadioField>
      <FolderField
        label="Folder"
        info="The folder on the selected device where the agent works. With no folder, AW keeps one for this topic."
        purpose="session"
        value={session.folder ?? ""}
        onPick={(picked) => set({ folder: picked.path })}
        onChange={(folder) => set({ folder })}
        error={topicProblem(session) !== null}
        helperText={topicProblem(session)}
        placeholder="/work/reviews"
      />
      <PermissionsField value={mode} onChange={(value) => set({ permission_mode: value })} />
      {mode === "skip" && <Alert severity="error">{TOPIC_SKIP_WARNING}</Alert>}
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
