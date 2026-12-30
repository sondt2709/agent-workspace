// The fields of an agent session that each form shares: New task, the Inbox card, Start session
// (AgentSession.tsx) and the topic dialog of Sources (TopicSession.tsx). The values come from
// `resolveForm` (agent-session-model.ts).
import {
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Stack,
  Switch,
  TextField,
  Typography,
} from "@mui/material";
import { useId, type ReactNode } from "react";
import type { PluginOption, ResolvedSession } from "../agent-session-model.ts";
import { MODE_LABEL, type PermissionMode } from "../session-options-model.ts";

const MODES: PermissionMode[] = ["default", "accept_edits", "skip"];

/** A section of a dialog with its title: "Task", "Topic", "Agent session". */
export function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack spacing={2} component="section" aria-label={title}>
      <Typography variant="overline" color="text.secondary" component="h3">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

/** "Agent" and "Device" on one line, and the note of a device with no recent health. */
export function AgentDeviceFields(props: {
  session: Pick<ResolvedSession, "form" | "offer">;
  devices: readonly string[];
  onAgent: (agent: string) => void;
  onDevice: (device: string) => void;
  disabled?: boolean | undefined;
}) {
  const { form, offer } = props.session;
  return (
    <>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          label="Agent"
          fullWidth
          value={form.agent}
          disabled={props.disabled}
          onChange={(e) => props.onAgent(e.target.value)}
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
          value={props.devices.includes(form.device) ? form.device : ""}
          disabled={props.disabled}
          onChange={(e) => props.onDevice(e.target.value)}
        >
          {props.devices.map((d) => (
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
    </>
  );
}

/** A choice with one radio button for each value: "Runs in", "Work in", "Agent access". */
export function RadioField<T extends string>(props: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  onChange: (value: T) => void;
  disabled?: boolean | undefined;
  /** The parts below the buttons that belong to the choice. */
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <Stack spacing={0.5}>
      <Typography variant="subtitle2" id={id}>
        {props.label}
      </Typography>
      <RadioGroup
        row
        aria-labelledby={id}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as T)}
      >
        {props.options.map((o) => (
          <FormControlLabel
            key={o.value}
            value={o.value}
            control={<Radio />}
            disabled={props.disabled === true || o.disabled === true}
            label={o.label}
          />
        ))}
      </RadioGroup>
      {props.children}
    </Stack>
  );
}

/** "Permissions". With `projectDefault`, the first choice is the mode of the project. */
export function PermissionsField<T extends PermissionMode | "project">(props: {
  value: T;
  projectDefault?: PermissionMode;
  onChange: (mode: T) => void;
  helperText?: string | undefined;
  disabled?: boolean | undefined;
}) {
  return (
    <TextField
      select
      label="Permissions"
      value={props.value}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value as T)}
      helperText={props.helperText}
    >
      {props.projectDefault && (
        <MenuItem value="project">Project default · {MODE_LABEL[props.projectDefault]}</MenuItem>
      )}
      {MODES.map((m) => (
        <MenuItem key={m} value={m}>
          {MODE_LABEL[m]}
        </MenuItem>
      ))}
    </TextField>
  );
}

function OptionField(props: {
  option: PluginOption;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
  disabled?: boolean | undefined;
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

/** One field for each option that the plugin of the agent describes, for example "Model". */
export function AgentOptionFields(props: {
  session: Pick<ResolvedSession, "form" | "agent">;
  onChange: (option: PluginOption, value: string | boolean) => void;
  disabled?: boolean | undefined;
}) {
  const { form, agent } = props.session;
  return agent.options.map((option) => (
    <OptionField
      key={option.key}
      option={option}
      value={form.agentOptions[option.key]}
      disabled={props.disabled}
      onChange={(value) => props.onChange(option, value)}
    />
  ));
}
