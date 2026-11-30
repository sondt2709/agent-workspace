// Field schemas that the documents and the events share (docs/phase-1.md 3.2, 3.3 and 3.6).
import { z } from "zod";

/** A UUIDv7 (RFC 9562): the id of a task, an event, a session or a gate. */
export const uuidv7 = z.uuid({ version: "v7" });

/** A device slug, for example `ubuntu-01`. It is fixed at pairing and unique in the device list. */
export const deviceSlug = z
  .string()
  .max(63)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, digits and single hyphens");

/** A project slug, for example `billing-api`. */
export const projectSlug = deviceSlug;

/** The pattern of an HLC text: `<UTC time, ISO 8601 with ms>#<4-digit counter>`. */
export const HLC_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z#\d{4}$/;

/** The time in ms of an HLC text, or undefined when the text is not an HLC or its date is not real. */
export function hlcTimeOf(text: string): number | undefined {
  if (!HLC_PATTERN.test(text)) return undefined;
  const iso = text.slice(0, text.indexOf("#"));
  const time = Date.parse(iso);
  // Date.parse accepts some invalid dates (for example 2026-02-30). The round trip rejects them.
  if (Number.isNaN(time) || new Date(time).toISOString() !== iso) return undefined;
  return time;
}

/**
 * The annotation of a check that a JSON Schema pattern cannot express. `z.toJSONSchema()` drops a
 * refine, so the generated JSON Schema names the check, and the Kotlin classes run it.
 */
export const AW_CHECK = "x-aw-check";

/**
 * A hybrid logical clock value. It sorts as text. The refine rejects a date that does not exist
 * (`2026-13-45T25:00:00.000Z`). The generated JSON Schema has the pattern and `"x-aw-check": "hlc"`.
 */
export const hlcText = z
  .string()
  .regex(HLC_PATTERN, "Use <UTC time with ms>#<4-digit counter>")
  .refine((text) => hlcTimeOf(text) !== undefined, "Use a real UTC date and time")
  .meta({ [AW_CHECK]: "hlc" });

/** An actor on a device: `human@pixel-9`, `claude@ubuntu-01`, `aw@macbook-pro`. */
export const actorRef = z
  .string()
  .max(127)
  .regex(/^[a-z][a-z0-9-]*@[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use <name>@<device>");

/** An assignee: an agent on a device, for example `claude@ubuntu-01`. */
export const agentRef = actorRef;

/** A task key, for example `AW-7`. A display alias only (docs/architecture.md 4.3.3). */
export const taskKey = z.string().regex(/^[A-Z][A-Z0-9]{0,9}-[1-9]\d*$/, "Use <PREFIX>-<number>");

/** The key prefix of a workspace, for example `AW`. */
export const keyPrefix = z.string().regex(/^[A-Z][A-Z0-9]{0,9}$/);

/** The name of a credential or a test server: a name only, never a value. */
export const entryName = z
  .string()
  .max(63)
  .regex(/^[a-z0-9]+(?:[-_.][a-z0-9]+)*$/, "Use lower-case letters, digits, '-', '_' or '.'");

/** A UTC time in ISO 8601, for example `2026-11-22T14:20:01.123Z`. */
export const isoTime = z.iso.datetime();

/** A sha256 hash in lower-case hex. */
export const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * A path relative to a folder of the workspace, with `/` separators and no `..` part. The generated
 * JSON Schema has `"x-aw-check": "relative-path"` for the refine.
 */
export const relativePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (p) =>
      !p.startsWith("/") &&
      !p.includes("\\") &&
      p.split("/").every((s) => s !== ".." && s !== "" && s !== "."),
    "Use a relative path with no '..', '.' or empty part",
  )
  .meta({ [AW_CHECK]: "relative-path" });

/** A count that is 0 or more. */
export const count = z.int().min(0);

/** The 3 device roles (docs/decisions/2026-11-22-device-sync.md). */
export const deviceRole = z.enum(["local", "remote", "mobile"]);
export type DeviceRole = z.infer<typeof deviceRole>;

/** The board stages (docs/workflow.md 3). "Needs you" is a lane, not a stage. */
export const stage = z.enum(["backlog", "discuss", "ready", "implement", "review", "done"]);
export type Stage = z.infer<typeof stage>;

/** The session hosts that a person can pick for a new session (prd.md AGT-19). */
export const sessionHost = z.enum(["tmux", "orca"]);
export type SessionHostName = z.infer<typeof sessionHost>;

/**
 * The permission mode of a session (openspec session-options). AW names: the agent adapter maps them
 * to its own flags. `skip` runs each command with no gate; only a person sets it.
 */
export const permissionMode = z.enum(["default", "accept_edits", "skip"]);
export type PermissionMode = z.infer<typeof permissionMode>;

/** Where a session works: a git worktree of AW, the project checkout, or another folder. */
export const workIn = z.enum(["worktree", "checkout", "folder"]);
export type WorkIn = z.infer<typeof workIn>;

/** An absolute path on one device, for example `/work/billing-api`. */
export const absolutePath = z.string().max(4096).regex(/^\//, "Use an absolute path");

/**
 * The session options that a person sets on a task (`task.created`, `task.assigned`). Null mode:
 * the project default. `folder` is the absolute folder of `work_in: folder`, else null.
 */
/** The key of an agent option or a link field: lower case, digits and `_`. */
const optionKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
const agentOptionValue = z.union([z.string().max(200), z.boolean()]);

export const sessionOptions = z.looseObject({
  permission_mode: permissionMode.nullable().default(null),
  agent_teams: z.boolean().default(false),
  work_in: workIn.default("worktree"),
  folder: absolutePath.nullable().default(null),
  /**
   * `work_in: checkout` only: true checks out `aw/<key>` in the checkout; false keeps the branch
   * of the checkout, as `folder` does (openspec project-checkout-no-worktree).
   */
  switch_branch: z.boolean().default(true),
  /**
   * The options of the agent plugin, by the keys of its `describe().options` (openspec
   * agent-session-link), for example `{model: "sonnet", agent_teams: true}`.
   */
  agent_options: z.record(optionKey, agentOptionValue).default({}),
});
export type SessionOptions = z.infer<typeof sessionOptions>;

/**
 * The agent options of a session: `agent_options`, with the older field `agent_teams` as
 * `agent_options.agent_teams` when `agent_options` has no `agent_teams` (openspec agent-session-link).
 */
export function effectiveAgentOptions(
  options: Pick<SessionOptions, "agent_teams" | "agent_options"> | undefined,
): Record<string, string | boolean> {
  if (!options) return {};
  const merged: Record<string, string | boolean> = { ...options.agent_options };
  if (merged.agent_teams === undefined && options.agent_teams) merged.agent_teams = true;
  return merged;
}

/** A link of a session: the values of the `describe().link` keys of one plugin. */
export const linkRef = z.record(optionKey, z.string().min(1).max(500));
export type LinkRef = z.infer<typeof linkRef>;

/** One option of a plugin description: a switch or a choice. */
export const pluginOption = z.looseObject({
  key: optionKey,
  label: z.string().min(1).max(100),
  kind: z.enum(["boolean", "choice"]),
  choices: z
    .array(z.looseObject({ value: z.string().min(1).max(200), label: z.string().min(1).max(100) }))
    .max(50)
    .optional(),
  default: agentOptionValue,
});
/** One field of the session link of a plugin, with its label. */
export const pluginLinkField = z.looseObject({ key: optionKey, label: z.string().min(1).max(100) });
/** The description of an agent plugin in device health. */
export const agentDescription = z.looseObject({
  name: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(63),
  label: z.string().min(1).max(100),
  options: z.array(pluginOption).max(50).default([]),
  link: z.array(pluginLinkField).max(20).default([]),
});
/** The description of a session host plugin in device health. */
export const hostDescription = z.looseObject({
  name: z
    .string()
    .regex(/^[a-z][a-z0-9-]*$/)
    .max(63),
  label: z.string().min(1).max(100),
  link: z.array(pluginLinkField).max(20).default([]),
});
export type PluginOption = z.infer<typeof pluginOption>;
export type PluginLinkField = z.infer<typeof pluginLinkField>;
export type AgentDescription = z.infer<typeof agentDescription>;
export type HostDescription = z.infer<typeof hostDescription>;

/** The pause causes (docs/architecture.md 4.6.5). */
export const pauseCause = z.enum([
  "usage_limit",
  "usage_limit_weekly",
  "continue_cap",
  "device_offline",
  "device_restart",
  "device_revoked",
  "network_lost",
  "waiting_for_sync",
  "task_moving",
  "agent_error",
  "login_expired",
]);
export type PauseCause = z.infer<typeof pauseCause>;

/** The gate kinds (docs/workflow.md 3, the canonical gate table). */
export const gateKind = z.enum([
  "question",
  "reply",
  "approve_proposal",
  "assign",
  "approve_command",
  "approve_result",
  "approve_knowledge",
  "approve_device",
  "continue_after_limit",
  "take_over_terminal",
  "fix_file",
  "custom",
]);
export type GateKind = z.infer<typeof gateKind>;

/** The largest image of a message, in bytes: 2.5 MiB (openspec image-attachments). */
export const MAX_ATTACHMENT_BYTES = 2_621_440;
/** The most images of one message. */
export const MAX_ATTACHMENTS = 5;
/** The image types of an attachment. */
export const attachmentType = z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export type AttachmentType = z.infer<typeof attachmentType>;
/**
 * One image of a message: the path in the owner folder (the task folder, or `tasks/inbox/` for an
 * Inbox ask), the size and the sha256 of the written bytes, and the type.
 */
export const attachment = z.looseObject({
  path: z
    .string()
    .max(1024)
    .regex(/^artifacts\/[a-z0-9]+(?:-[a-z0-9]+)*\/[A-Za-z0-9_-][A-Za-z0-9._-]*$/),
  size: z.int().min(1).max(MAX_ATTACHMENT_BYTES),
  sha256,
  type: attachmentType,
});
export type Attachment = z.infer<typeof attachment>;
/** The images of a message: at most 5. */
export const attachments = z.array(attachment).max(MAX_ATTACHMENTS);
