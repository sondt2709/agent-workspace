// Sources (openspec inbox-mattermost and inbox-topics, spec inbox-sources "Sources page"): the
// Mattermost connection and the collecting device, then one block for each topic with its
// projects, its session and its channels as a vertical list. Each change writes the whole
// configuration (`source.configured`) with the topics.
import {
  DEFAULT_BATCH_LIMIT_MIN,
  inboxPlan,
  sessionOf,
  topicAccessOf,
  topicDevice,
  topicHasItems,
  topicId,
  topicProblem,
  type InboxPlan,
  type TopicInbox,
  type TopicSession,
} from "@aw/client/inbox-plan";
import Add from "@mui/icons-material/AddOutlined";
import AlternateEmail from "@mui/icons-material/AlternateEmailOutlined";
import Close from "@mui/icons-material/CloseOutlined";
import Folder from "@mui/icons-material/FolderOutlined";
import PlayArrow from "@mui/icons-material/PlayArrowOutlined";
import Search from "@mui/icons-material/SearchOutlined";
import Settings from "@mui/icons-material/SettingsOutlined";
import Stop from "@mui/icons-material/StopOutlined";
import Sync from "@mui/icons-material/SyncOutlined";
import Tag from "@mui/icons-material/TagOutlined";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import type { InboxSource, InboxSourceStatus, SourceInput } from "../../../shared/channels.ts";
import { call, errorText } from "../bridge.ts";
import { useNow } from "../clock.ts";
import {
  useCredentials,
  useDevices,
  useInboxWrite,
  useProjects,
  useSourceConversations,
  useSources,
  useSourceSave,
  useSourceStatus,
} from "../queries.ts";
import { LoadingRows } from "./common.tsx";
import { ago } from "./Inbox.tsx";
import { FormSection } from "./SessionFields.tsx";
import { cleanSession, TopicSessionFields } from "./TopicSession.tsx";

const SOURCE = "mattermost";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_EVERY_MIN = 1440;
/** The channels of "Suggested" when no channel name matches the topic. */
const RECENT = 20;

type Level = "all" | "tagged";
type Conversation = { id: string; name: string; kind: string; last_message_at: string | null };
type Project = { slug: string; name: string };
type SessionHealth = NonNullable<NonNullable<InboxSourceStatus["health"]>["sessions"]>[number];
type Input = SourceInput & { topics: TopicInbox[] };

/** Minutes from a text like `15`, `15m`, `2h` or `1h30m`; null when the text is not valid. */
export function parseEvery(text: string): number | null {
  const match = /^\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*(?:m|min)?)?\s*$/i.exec(text);
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;
  const minutes = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
  return minutes >= 1 && minutes <= MAX_EVERY_MIN ? minutes : null;
}

/** The text of an interval: `15m`, `2h`, `1h30m`. */
export function everyText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h${m}m`;
}

/** The topics of the source view (an older form changed, design 2). */
function planOf(source: InboxSource): InboxPlan {
  return inboxPlan(source as Parameters<typeof inboxPlan>[0]);
}

/** The name of a channel with no `~` prefix: the row shows a `#` icon. */
const bare = (name: string) => name.replace(/^~/, "");

/**
 * The save of the plan: the change runs on the newest configuration, so 2 quick changes both
 * stay. Each save writes the topics.
 */
function usePlanSave(ws: string, source: InboxSource) {
  const save = useSourceSave(ws, source.source);
  return {
    save,
    change: (fn: (input: Input) => void) =>
      save.mutate((current) => {
        const input = structuredClone(current!) as Input;
        fn(input);
        return input;
      }),
  };
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack
      spacing={2}
      sx={{ p: 3, border: 1, borderColor: "divider", borderRadius: 2, bgcolor: "aw.raised" }}
    >
      <Typography variant="overline" color="text.secondary" component="h2">
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center", minHeight: 32 }}>
      <Typography variant="body2" color="text.secondary" sx={{ width: 120, flex: "none" }}>
        {label}
      </Typography>
      <Box sx={{ minWidth: 0, flex: 1 }}>{children}</Box>
    </Stack>
  );
}

/** The connection form: the server, the credential and the collecting device. */
function Connection({ ws, source }: { ws: string; source: InboxSource | undefined }) {
  const navigate = useNavigate();
  const credentials = useCredentials(ws).data ?? [];
  const computers = (useDevices(ws).data ?? []).filter(
    (d) => d.state === "valid" && d.role !== "mobile",
  );
  const status = useSourceStatus(ws, source?.source).data;
  const now = useNow(30_000);
  const run = useInboxWrite(ws, () => call("inboxRun", { ws }));
  const [form, setForm] = useState({
    server_url: source?.server_url ?? "https://",
    credential: source?.credential ?? "",
    // null: not chosen yet, so the default below applies when the devices have loaded.
    collector: source ? (source.collector ?? "") : (null as string | null),
  });
  const collector = form.collector ?? computers.find((d) => d.this_device)?.slug ?? "";
  const save = useSourceSave(ws, SOURCE);
  const [removing, setRemoving] = useState(false);
  const write = () =>
    save.mutate((input) => ({
      ...(input ?? { name: "Mattermost" }),
      server_url: form.server_url,
      credential: form.credential,
      collector: collector === "" ? null : collector,
    }));
  const changed =
    !source ||
    source.server_url !== form.server_url ||
    source.credential !== form.credential ||
    (source.collector ?? "") !== collector;
  const health = status?.health ?? null;
  return (
    <Panel title="Mattermost">
      <TextField
        size="small"
        label="Server"
        value={form.server_url}
        onChange={(e) => setForm({ ...form, server_url: e.target.value })}
        placeholder="https://chat.example.com"
      />
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <TextField
          select
          size="small"
          label="Token (credential)"
          value={form.credential}
          onChange={(e) => setForm({ ...form, credential: e.target.value })}
          sx={{ flex: 1 }}
        >
          {credentials.map((c) => (
            <MenuItem key={c.name} value={c.name}>
              {c.name}
            </MenuItem>
          ))}
          <MenuItem value="" onClick={() => void navigate(`/w/${ws}/credentials`)}>
            Add a credential…
          </MenuItem>
        </TextField>
        <TextField
          select
          size="small"
          label="Collects on"
          value={collector}
          onChange={(e) => setForm({ ...form, collector: e.target.value })}
          sx={{ flex: 1 }}
        >
          {computers.map((d) => (
            <MenuItem key={d.slug} value={d.slug}>
              {d.name}
            </MenuItem>
          ))}
          {/* The collecting device of the configuration, also when this device has no record of it. */}
          {collector !== "" && !computers.some((d) => d.slug === collector) && (
            <MenuItem value={collector}>{collector}</MenuItem>
          )}
        </TextField>
      </Stack>
      {source && (
        <>
          <Row label="Connection">
            <Typography variant="body2">
              {status?.user
                ? `Connected as @${status.user.username}`
                : ((status as { error?: string } | undefined)?.error ?? "Checking…")}
            </Typography>
          </Row>
          <Row label="Last read">
            <Typography variant="body2">
              {ago(health?.last_read_at ?? null, now)}
              {health && health.waiting > 0 ? ` · ${health.waiting} messages wait` : ""}
            </Typography>
          </Row>
          {health?.error && <Alert severity="error">{health.error}</Alert>}
        </>
      )}
      {save.isError && <Alert severity="error">{errorText(save.error)}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button
          variant="contained"
          disabled={!changed || form.credential === "" || collector === "" || save.isPending}
          onClick={write}
        >
          {source ? "Save" : "Connect"}
        </Button>
        {source && (
          <Button
            variant="outlined"
            startIcon={<Sync />}
            disabled={run.isPending}
            onClick={() => run.mutate(undefined)}
          >
            Run now
          </Button>
        )}
        <Box sx={{ flex: 1 }} />
        {source && (
          <Button color="error" onClick={() => setRemoving(true)}>
            Remove source
          </Button>
        )}
      </Stack>
      {removing && source && (
        <Dialog
          open
          onClose={() => setRemoving(false)}
          fullWidth
          maxWidth="sm"
          aria-labelledby="remove-source-title"
        >
          <DialogTitle id="remove-source-title">Remove {source.name}?</DialogTitle>
          <DialogContent>
            <Typography variant="body2">
              AW stops reading it and stops all topic sessions. Your cards and the credential stay.
            </Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setRemoving(false)}>Cancel</Button>
            <Button
              color="error"
              variant="contained"
              disabled={save.isPending}
              onClick={() => {
                // spec inbox-sources "Remove a source": one `source.configured` with `removed`.
                save.mutate((input) => ({ ...input!, removed: true }));
                setRemoving(false);
              }}
            >
              Remove
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </Panel>
  );
}

type SessionState = "running" | "stopped" | "crashed" | "none";

const STATE: Record<
  SessionState,
  { label: string; color: "info" | "warning" | "error" | "default" }
> = {
  running: { label: "Running", color: "info" },
  stopped: { label: "Stopped", color: "warning" },
  crashed: { label: "Stopped", color: "error" },
  none: { label: "No session", color: "default" },
};

const listSx = {
  border: 1,
  borderColor: "divider",
  borderRadius: 1.5,
  bgcolor: "background.paper",
  overflow: "hidden",
} as const;
const rowSx = {
  display: "flex",
  alignItems: "center",
  gap: 1.5,
  minHeight: 44,
  px: 1.5,
  borderTop: 1,
  borderColor: "divider",
  "&:first-of-type": { borderTop: 0 },
} as const;

const ITEMS = {
  direct: "Direct messages and groups",
  mentions: "Mentions in other channels",
} as const;

function TopicBlock(props: {
  topic: TopicInbox;
  plan: InboxPlan;
  names: (slug: string) => string;
  /** The device of the topic, or null with no collecting device. */
  device: string | null;
  /** The session in the health of the device of the topic, or null. */
  health: SessionHealth | null;
  onChange: (fn: (t: TopicInbox) => void) => void;
  onResume: () => void;
  resuming: boolean;
  onAdd: () => void;
  onSettings: () => void;
}) {
  const { topic, plan, names, onChange, health } = props;
  const now = useNow(30_000);
  const state: SessionState = !topicHasItems(topic)
    ? "none"
    : topic.session.paused
      ? "stopped"
      : health?.state === "crashed"
        ? "crashed"
        : "running";
  const working =
    state === "running" && health?.working_since
      ? Math.floor((now - Date.parse(health.working_since)) / 60_000)
      : null;
  // The cause of a wait, or why the session runs in another way than the topic asks.
  const notice = state === "running" ? (health?.cause ?? health?.notice ?? null) : null;
  const item = (key: keyof typeof ITEMS) => (
    <Box key={key} role="listitem" sx={rowSx}>
      <AlternateEmail fontSize="small" sx={{ color: "text.secondary" }} />
      <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
        {ITEMS[key]}
      </Typography>
      <IconButton
        size="small"
        aria-label={`Remove ${ITEMS[key]} from ${topic.name}`}
        onClick={() =>
          onChange((t) => {
            t[key] = false;
          })
        }
      >
        <Close fontSize="small" />
      </IconButton>
    </Box>
  );
  return (
    <Stack spacing={1.5} sx={{ py: 2 }} component="section" aria-label={topic.name}>
      <Stack
        direction="row"
        spacing={1.5}
        useFlexGap
        sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}
      >
        <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600 }}>
          {topic.name}
        </Typography>
        <Chip size="small" color={STATE[state].color} label={STATE[state].label} />
        {state !== "none" && (
          <Typography variant="body2" color="text.secondary">
            every {everyText(topic.session.every_min)}
            {props.device ? ` · ${props.device}` : ""}
          </Typography>
        )}
        {topicAccessOf(topic) === "full" && (
          <Chip size="small" variant="outlined" color="warning" label="Full access" />
        )}
        {working !== null && (
          <Typography variant="body2" color="text.secondary">
            {working < 1 ? "Working" : `Working ${everyText(working)}`}
          </Typography>
        )}
        <Stack direction="row" spacing={1.5} sx={{ ml: "auto", alignItems: "center" }}>
          {state === "crashed" && (
            <Button
              size="small"
              variant="contained"
              startIcon={<PlayArrow />}
              disabled={props.resuming}
              onClick={props.onResume}
            >
              Resume session
            </Button>
          )}
          {state === "running" || state === "crashed" ? (
            <Button
              size="small"
              variant="outlined"
              startIcon={<Stop />}
              onClick={() =>
                onChange((t) => {
                  t.session.paused = true;
                })
              }
            >
              Stop
            </Button>
          ) : (
            <Button
              size="small"
              variant="contained"
              startIcon={<PlayArrow />}
              disabled={state === "none"}
              onClick={() =>
                onChange((t) => {
                  t.session.paused = false;
                })
              }
            >
              Start
            </Button>
          )}
          <IconButton
            size="small"
            aria-label={`Settings of ${topic.name}`}
            onClick={props.onSettings}
          >
            <Settings fontSize="small" />
          </IconButton>
        </Stack>
      </Stack>
      {state === "crashed" && (
        <Typography variant="body2" color="error">
          Session stopped: {health?.cause ?? "The session stopped"}
        </Typography>
      )}
      {notice && (
        <Typography variant="body2" color="text.secondary">
          {notice}
        </Typography>
      )}
      <Stack direction="row" spacing={0.75} sx={{ flexWrap: "wrap", rowGap: 0.75 }}>
        {topic.projects.length === 0 ? (
          <Chip size="small" variant="outlined" label="No project" />
        ) : (
          topic.projects.map((p) => (
            <Chip key={p} size="small" icon={<Folder fontSize="small" />} label={names(p)} />
          ))
        )}
      </Stack>
      <Box sx={listSx} role="list" aria-label={`Channels of ${topic.name}`}>
        {topic.direct && item("direct")}
        {topic.mentions && item("mentions")}
        {topic.channels.map((c) => {
          const also = plan.topics
            .filter((t) => t.id !== topic.id && t.channels.some((x) => x.id === c.id))
            .map((t) => t.name);
          return (
            <Box key={c.id} role="listitem" sx={rowSx}>
              {c.kind === "channel" ? (
                <Tag fontSize="small" sx={{ color: "text.secondary" }} />
              ) : (
                <AlternateEmail fontSize="small" sx={{ color: "text.secondary" }} />
              )}
              <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                {c.kind === "channel" ? bare(c.name) : c.name}
              </Typography>
              {also.length > 0 && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  noWrap
                  sx={{ maxWidth: 200, display: { xs: "none", sm: "block" } }}
                >
                  Also in {also.join(", ")}
                </Typography>
              )}
              <ToggleButtonGroup
                size="small"
                exclusive
                value={c.read}
                onChange={(_e, value: Level | null) => {
                  if (value)
                    onChange((t) => {
                      const row = t.channels.find((x) => x.id === c.id);
                      if (row) row.read = value;
                    });
                }}
                aria-label={`Read level of ${c.name}`}
              >
                <ToggleButton value="all">All</ToggleButton>
                <ToggleButton value="tagged">Tagged</ToggleButton>
              </ToggleButtonGroup>
              <IconButton
                size="small"
                aria-label={`Remove ${c.name} from ${topic.name}`}
                onClick={() =>
                  onChange((t) => {
                    t.channels = t.channels.filter((x) => x.id !== c.id);
                  })
                }
              >
                <Close fontSize="small" />
              </IconButton>
            </Box>
          );
        })}
        <Box sx={rowSx}>
          <Button size="small" startIcon={<Add />} onClick={props.onAdd} sx={{ ml: -0.5 }}>
            Add channels
          </Button>
        </Box>
      </Box>
    </Stack>
  );
}

/** "Suggested": the channels with a word of the topic or its projects, else the newest ones. */
export function suggested(
  channels: readonly Conversation[],
  topic: { name: string; projects: readonly string[] },
  names: (slug: string) => string = (slug) => slug,
): Conversation[] {
  const words = [topic.name, ...topic.projects, ...topic.projects.map(names)]
    .join(" ")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && w !== "app" && w !== "api");
  const matched = channels.filter((c) => words.some((w) => c.name.toLowerCase().includes(w)));
  if (matched.length > 0) return matched;
  return channels
    .toSorted((a, b) => (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""))
    .slice(0, RECENT);
}

function AddChannels(props: {
  ws: string;
  source: InboxSource;
  topic: TopicInbox;
  plan: InboxPlan;
  names: (slug: string) => string;
  onClose: () => void;
  onAdd: (channels: Conversation[], read: Level) => void;
}) {
  const { topic, plan } = props;
  const list = useSourceConversations(props.ws, props.source.source);
  const now = useNow(60_000);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"suggested" | "all" | "selected">("suggested");
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [read, setRead] = useState<Level>("all");
  const inTopic = new Set(topic.channels.map((c) => c.id));
  const channels = useMemo(
    () => (list.data ?? []).filter((c) => c.kind === "channel") as Conversation[],
    [list.data],
  );
  const words = query.trim().toLowerCase();
  const rows = (() => {
    if (words !== "") return channels.filter((c) => c.name.toLowerCase().includes(words));
    if (tab === "selected") return channels.filter((c) => picked.has(c.id));
    if (tab === "suggested") return suggested(channels, topic, props.names);
    return channels;
  })().sort((a, b) => (b.last_message_at ?? "").localeCompare(a.last_message_at ?? ""));
  const free = rows.filter((c) => !inTopic.has(c.id));
  const shownPicked = free.filter((c) => picked.has(c.id)).length;
  const toggle = (ids: string[], on: boolean) =>
    setPicked((old) => {
      const next = new Set(old);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const tabChip = (key: typeof tab, label: string) => (
    <Chip
      label={label}
      variant={tab === key && words === "" ? "filled" : "outlined"}
      aria-pressed={tab === key && words === ""}
      onClick={() => {
        setTab(key);
        setQuery("");
      }}
    />
  );
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="md" aria-labelledby="add-title">
      <DialogTitle id="add-title">Add channels · {topic.name}</DialogTitle>
      <DialogContent sx={{ display: "flex", flexDirection: "column", gap: 2, minHeight: 420 }}>
        <Stack
          direction="row"
          spacing={1}
          sx={{ alignItems: "center", flexWrap: "wrap", rowGap: 1 }}
        >
          <TextField
            size="small"
            autoFocus
            placeholder={`Search ${channels.length} channels`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            sx={{ flex: "1 1 240px" }}
            slotProps={{
              htmlInput: { "aria-label": "Search the channels" },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
          />
          {tabChip("suggested", "Suggested")}
          {tabChip("all", `All ${channels.length}`)}
          {tabChip("selected", `Selected ${picked.size}`)}
        </Stack>
        {list.isPending ? (
          <LoadingRows rows={4} label="Loading the channels" />
        ) : list.isError ? (
          <Alert severity="error">{errorText(list.error)}</Alert>
        ) : rows.length === 0 && words !== "" ? (
          <Stack spacing={1} sx={{ alignItems: "flex-start", py: 3 }}>
            <Typography variant="body2">No channel matches “{query.trim()}”.</Typography>
            <Button size="small" variant="outlined" onClick={() => setQuery("")}>
              Clear the search
            </Button>
          </Stack>
        ) : (
          <Box sx={{ ...listSx, overflowY: "auto", flex: 1 }} role="list" aria-label="Channels">
            <Box
              sx={{
                ...rowSx,
                color: "text.secondary",
                position: "sticky",
                top: 0,
                bgcolor: "background.paper",
                zIndex: 1,
              }}
            >
              <Checkbox
                size="small"
                sx={{ ml: -1 }}
                checked={free.length > 0 && shownPicked === free.length}
                indeterminate={shownPicked > 0 && shownPicked < free.length}
                disabled={free.length === 0}
                onChange={(e) =>
                  toggle(
                    free.map((c) => c.id),
                    e.target.checked,
                  )
                }
                slotProps={{ input: { "aria-label": "Select the shown channels" } }}
              />
              <Typography variant="body2" sx={{ flex: 1 }}>
                {free.length} channels
              </Typography>
              <Typography variant="body2" sx={{ width: 90 }}>
                Last
              </Typography>
              <Typography variant="body2" sx={{ width: 160, display: { xs: "none", sm: "block" } }}>
                In topics
              </Typography>
            </Box>
            {rows.map((c) => {
              const there = inTopic.has(c.id);
              const others = plan.topics
                .filter((t) => t.channels.some((x) => x.id === c.id))
                .map((t) => t.name);
              return (
                <Box
                  key={c.id}
                  role="listitem"
                  component="label"
                  sx={{ ...rowSx, cursor: there ? "default" : "pointer" }}
                >
                  <Checkbox
                    size="small"
                    sx={{ ml: -1 }}
                    checked={there || picked.has(c.id)}
                    disabled={there}
                    onChange={(e) => toggle([c.id], e.target.checked)}
                    slotProps={{ input: { "aria-label": `Select ${c.name}` } }}
                  />
                  <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                    {bare(c.name)}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ width: 90 }}>
                    {c.last_message_at ? ago(c.last_message_at, now) : "—"}
                  </Typography>
                  <Typography
                    variant="body2"
                    color="text.secondary"
                    noWrap
                    sx={{ width: 160, display: { xs: "none", sm: "block" } }}
                  >
                    {others.join(", ")}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2, gap: 1 }}>
        <Typography variant="body2" color="text.secondary">
          Read
        </Typography>
        <ToggleButtonGroup
          size="small"
          exclusive
          value={read}
          onChange={(_e, value: Level | null) => value && setRead(value)}
          aria-label="Read level of the new channels"
        >
          <ToggleButton value="all">All</ToggleButton>
          <ToggleButton value="tagged">Tagged</ToggleButton>
        </ToggleButtonGroup>
        <Box sx={{ flex: 1 }} />
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={picked.size === 0}
          onClick={() =>
            props.onAdd(
              channels.filter((c) => picked.has(c.id)),
              read,
            )
          }
        >
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** The fields of the topic dialog. */
interface TopicFields {
  name: string;
  projects: string[];
  direct: boolean;
  mentions: boolean;
  session: TopicSession;
}

/** The dialog of a new topic, or of the settings of a topic. */
function TopicDialog(props: {
  ws: string;
  collector: string | null;
  /** The messages that wait for the topic. */
  waiting: number;
  topic: TopicInbox | null;
  projects: Project[];
  newSession: TopicSession;
  onClose: () => void;
  onSave: (fields: TopicFields) => void;
  onDelete: () => void;
}) {
  const start = props.topic;
  const [name, setName] = useState(start?.name ?? "");
  const [projects, setProjects] = useState<string[]>(start?.projects ?? []);
  const [items, setItems] = useState({
    direct: start?.direct ?? false,
    mentions: start?.mentions ?? false,
  });
  const [s, setS] = useState<TopicSession>(start?.session ?? props.newSession);
  const [every, setEvery] = useState(everyText(s.every_min));
  const [limit, setLimit] = useState(everyText(s.batch_limit_min ?? DEFAULT_BATCH_LIMIT_MIN));
  const valid =
    parseEvery(every) !== null &&
    parseEvery(limit) !== null &&
    name.trim() !== "" &&
    topicProblem(s) === null;
  const check = (label: string, checked: boolean, onChange: (on: boolean) => void) => (
    <Box
      component="label"
      key={label}
      sx={{ display: "flex", alignItems: "center", minHeight: 36 }}
    >
      <Checkbox size="small" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <Typography variant="body2">{label}</Typography>
    </Box>
  );
  const grid = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } } as const;
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" aria-labelledby="topic-title">
      <DialogTitle id="topic-title">{start ? `Topic · ${start.name}` : "New topic"}</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <FormSection title="Topic">
            <TextField
              label="Name"
              autoFocus={!start}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Box role="group" aria-label="Projects">
              <Typography variant="body2" color="text.secondary">
                Projects
              </Typography>
              <Box sx={grid}>
                {props.projects.map((p) =>
                  check(p.name, projects.includes(p.slug), (on) =>
                    setProjects((old) =>
                      on ? [...old, p.slug] : old.filter((slug) => slug !== p.slug),
                    ),
                  ),
                )}
              </Box>
            </Box>
            <Box role="group" aria-label="Also read">
              <Typography variant="body2" color="text.secondary">
                Also read
              </Typography>
              <Box sx={grid}>
                {(Object.keys(ITEMS) as (keyof typeof ITEMS)[]).map((key) =>
                  check(ITEMS[key], items[key], (on) => setItems((old) => ({ ...old, [key]: on }))),
                )}
              </Box>
            </Box>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <TextField
                label="Every"
                value={every}
                onChange={(e) => {
                  setEvery(e.target.value);
                  const minutes = parseEvery(e.target.value);
                  if (minutes !== null) setS({ ...s, every_min: minutes });
                }}
                error={parseEvery(every) === null}
                helperText={
                  parseEvery(every) === null ? "1m to 24h, for example 15m or 1h30m" : undefined
                }
                sx={{ flex: 1 }}
              />
              <TextField
                type="time"
                label="From"
                value={s.from ?? ""}
                onChange={(e) => setS({ ...s, from: e.target.value || null })}
                sx={{ flex: 1 }}
              />
              <TextField
                type="time"
                label="To"
                value={s.to ?? ""}
                onChange={(e) => setS({ ...s, to: e.target.value || null })}
                sx={{ flex: 1 }}
              />
            </Stack>
            <ToggleButtonGroup
              size="small"
              value={s.days}
              onChange={(_e, days: number[]) =>
                setS({ ...s, days: days.toSorted((x, y) => x - y) })
              }
              aria-label="Days"
            >
              {DAYS.map((d, i) => (
                <ToggleButton key={d} value={i + 1}>
                  {d}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <TextField
              label="Instruction"
              multiline
              minRows={3}
              value={s.instruction}
              onChange={(e) => setS({ ...s, instruction: e.target.value })}
            />
            <TextField
              label="Time limit of a batch"
              value={limit}
              onChange={(e) => {
                setLimit(e.target.value);
                const minutes = parseEvery(e.target.value);
                if (minutes !== null) setS({ ...s, batch_limit_min: minutes });
              }}
              error={parseEvery(limit) === null}
              helperText={
                parseEvery(limit) === null
                  ? "1m to 24h, for example 15m or 1h30m"
                  : "AW sends the messages again when the agent does nothing for this time."
              }
            />
          </FormSection>
          <TopicSessionFields
            ws={props.ws}
            collector={props.collector}
            session={s}
            onChange={setS}
            waiting={
              start && {
                device: topicDevice({ collector: props.collector }, start),
                count: props.waiting,
              }
            }
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        {start && (
          <Button color="error" onClick={props.onDelete}>
            Delete topic
          </Button>
        )}
        <Box sx={{ flex: 1 }} />
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!valid}
          onClick={() =>
            props.onSave({ name: name.trim(), projects, ...items, session: cleanSession(s) })
          }
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type Open = { kind: "add"; topic: string } | { kind: "topic"; topic: string | null } | null;

function Topics({ ws, source }: { ws: string; source: InboxSource }) {
  const projects = (useProjects(ws).data ?? []) as Project[];
  const { save, change } = usePlanSave(ws, source);
  const [open, setOpen] = useState<Open>(null);
  const plan = planOf(source);
  const names = (slug: string) => projects.find((p) => p.slug === slug)?.name ?? slug;
  const edit = (id: string, fn: (t: TopicInbox) => void) =>
    change((input) => {
      const t = input.topics.find((x) => x.id === id);
      if (t) fn(t);
    });
  const topicOf = (id: string) => plan.topics.find((t) => t.id === id) ?? null;
  const status = useSourceStatus(ws, source.source).data;
  const healthOf = (topic: string) =>
    status?.health?.sessions?.find((x) => x.topic === topic) ?? null;
  const resume = useInboxWrite(ws, (topic: string) =>
    call("inboxResumeTopic", { ws, source: source.source, topic }),
  );
  return (
    <Stack spacing={0}>
      <Stack direction="row" sx={{ alignItems: "center" }}>
        <Typography variant="overline" color="text.secondary" component="h2" sx={{ flex: 1 }}>
          Topics
        </Typography>
        <Button
          size="small"
          startIcon={<Add />}
          onClick={() => setOpen({ kind: "topic", topic: null })}
        >
          New topic
        </Button>
      </Stack>
      {save.isError && <Alert severity="error">{errorText(save.error)}</Alert>}
      <Box sx={{ "& > section + section": { borderTop: 1, borderColor: "divider" } }}>
        {plan.topics.map((t) => (
          <TopicBlock
            key={t.id}
            topic={t}
            plan={plan}
            names={names}
            device={topicDevice(source, t)}
            health={healthOf(t.id)}
            resuming={resume.isPending}
            onResume={() => resume.mutate(t.id)}
            onChange={(fn) => edit(t.id, fn)}
            onAdd={() => setOpen({ kind: "add", topic: t.id })}
            onSettings={() => setOpen({ kind: "topic", topic: t.id })}
          />
        ))}
      </Box>
      {open?.kind === "add" && topicOf(open.topic) && (
        <AddChannels
          ws={ws}
          source={source}
          topic={topicOf(open.topic)!}
          plan={plan}
          names={names}
          onClose={() => setOpen(null)}
          onAdd={(added, read) => {
            edit(open.topic, (t) => {
              for (const c of added) {
                if (t.channels.some((x) => x.id === c.id)) continue;
                t.channels.push({
                  id: c.id,
                  name: c.name,
                  kind: c.kind as "direct" | "group" | "channel",
                  read,
                });
              }
            });
            setOpen(null);
          }}
        />
      )}
      {open?.kind === "topic" && (
        <TopicDialog
          ws={ws}
          collector={source.collector}
          waiting={open.topic === null ? 0 : (healthOf(open.topic)?.waiting ?? 0)}
          topic={open.topic === null ? null : topicOf(open.topic)}
          projects={projects}
          newSession={sessionOf(source.triage, true)}
          onClose={() => setOpen(null)}
          onSave={(fields) => {
            if (open.topic === null) {
              // A new topic waits for Start.
              change((input) => {
                const id = topicId(fields.name, new Set(input.topics.map((t) => t.id)));
                input.topics.push({ ...fields, id, channels: [] });
              });
            } else {
              edit(open.topic, (t) => {
                // The settings do not start or stop the session.
                t.name = fields.name;
                t.projects = fields.projects;
                t.direct = fields.direct;
                t.mentions = fields.mentions;
                t.session = { ...fields.session, paused: t.session.paused };
              });
            }
            setOpen(null);
          }}
          onDelete={() => {
            change((input) => {
              input.topics = input.topics.filter((t) => t.id !== open.topic);
            });
            setOpen(null);
          }}
        />
      )}
    </Stack>
  );
}

export function SourcesPage() {
  const { ws = "" } = useParams();
  const sources = useSources(ws);
  if (sources.isPending) return <LoadingRows rows={4} label="Loading the sources" />;
  if (sources.isError) {
    return (
      <Alert severity="error" sx={{ m: 4 }}>
        {errorText(sources.error)}
      </Alert>
    );
  }
  const source = sources.data.find((s) => s.source === SOURCE && !s.removed);
  return (
    <Box sx={{ overflowY: "auto", height: "100%" }}>
      <Stack spacing={3} sx={{ p: { xs: 4, sm: 6 }, maxWidth: 1000 }}>
        <Typography variant="h1" component="h1">
          Sources
        </Typography>
        {/* Each box has its own key: one key for 2 siblings showed a box twice after a save. */}
        <Connection
          key={`connection-${source?.configured.event ?? "new"}`}
          ws={ws}
          source={source}
        />
        {source && <Topics ws={ws} source={source} />}
      </Stack>
    </Box>
  );
}
