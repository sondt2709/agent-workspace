// The Inbox (openspec inbox-mattermost, spec inbox-cards "Desktop Inbox"): one list of the cards of
// the incoming messages with the filter bar; a card opens in a dialog (CardDialog). The filter and
// the open card are in the route: `?cat=`, `?projects=`, `?topics=`, `?unread=1`, `?done=1`,
// `?invalid=1`, `?sort=newest`, `?card=<id>`.
import {
  cardCounts,
  cardRows,
  cardTime,
  DEFAULT_CARD_FILTER,
  fullTime,
  isInvalid,
  plainText,
  type CardCategory,
  type CardFilter,
} from "@aw/client/inbox";
import HelpOutline from "@mui/icons-material/HelpOutlineOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import PlayArrow from "@mui/icons-material/PlayArrowOutlined";
import Sync from "@mui/icons-material/SyncOutlined";
import TaskAlt from "@mui/icons-material/TaskAltOutlined";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Checkbox,
  Chip,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useEffect } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import type { InboxCard } from "../../../shared/channels.ts";
import { call, errorText } from "../bridge.ts";
import { useNow } from "../clock.ts";
import {
  useInboxCards,
  useInboxWrite,
  useInvalidCards,
  useProjects,
  useSources,
  useSourceStatus,
} from "../queries.ts";
import { CardDialog } from "./CardDialog.tsx";
import { Empty, LoadingRows } from "./common.tsx";
import { SelectAll, SelectionBar, useInboxSelection, useMarkRead } from "./InboxSelection.tsx";
import { ProjectFilter, useProjectFilter } from "./ProjectFilter.tsx";
import { parseTopics, TopicFilter, topicName, topicsOf } from "./TopicFilter.tsx";

const CATEGORY = {
  action: { label: "Action", icon: TaskAlt, color: "aw.run" },
  question: { label: "Question", icon: HelpOutline, color: "warning.main" },
  info: { label: "Info", icon: InfoOutlined, color: "text.secondary" },
} as const;

/** The category icon in a fixed 24 × 24 px box: each title starts at the same place. */
export function CategoryIcon({ category }: { category: CardCategory }) {
  const c = CATEGORY[category];
  const Icon = c.icon;
  return (
    <Box
      role="img"
      aria-label={c.label}
      title={c.label}
      sx={{
        width: 24,
        height: 24,
        flex: "none",
        borderRadius: 1.5,
        display: "grid",
        placeItems: "center",
        color: c.color,
        bgcolor: "aw.selected",
      }}
    >
      <Icon sx={{ fontSize: 15 }} />
    </Box>
  );
}

export function categoryLabel(category: CardCategory): string {
  return CATEGORY[category].label;
}

/** The urgency as 3 bars: high red, normal 2 bars, low 1 bar. */
export function UrgencyBars({ urgency }: { urgency: InboxCard["urgency"] }) {
  const lit = urgency === "high" ? 3 : urgency === "normal" ? 2 : 1;
  const color = urgency === "high" ? "error.main" : "text.secondary";
  return (
    <Stack
      direction="row"
      spacing="2px"
      role="img"
      aria-label={`${urgency} urgency`}
      title={`${urgency} urgency`}
      sx={{ flex: "none" }}
    >
      {[0, 1, 2].map((i) => (
        <Box
          key={i}
          sx={{ width: 4, height: 12, borderRadius: "1px", bgcolor: i < lit ? color : "divider" }}
        />
      ))}
    </Stack>
  );
}

/** The date and the time of a card on one line; the pointer over it shows the full time. */
export function CardTime({ iso, now }: { iso: string; now: number }) {
  return (
    <Tooltip title={fullTime(iso)} describeChild>
      <Typography
        component="span"
        variant="caption"
        color="text.secondary"
        sx={{ whiteSpace: "nowrap" }}
      >
        {cardTime(iso, now)}
      </Typography>
    </Tooltip>
  );
}

/** "1 min ago", "3 h ago". */
export function ago(iso: string | null, now: number): string {
  if (iso === null) return "not read yet";
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

/** The filter of the route. */
export function useCardFilter(): {
  filter: CardFilter;
  set: (key: string, value: string | null) => void;
} {
  const [params, setParams] = useSearchParams();
  const projects = useProjectFilter(true).selected;
  const cat = params.get("cat");
  const filter: CardFilter = {
    ...DEFAULT_CARD_FILTER,
    category: cat === "action" || cat === "question" || cat === "info" ? cat : "all",
    projects,
    topics: parseTopics(params.get("topics")),
    unread: params.get("unread") === "1",
    done: params.get("done") === "1",
    invalid: params.get("invalid") === "1",
    sort: params.get("sort") === "newest" ? "newest" : "urgency",
  };
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next);
  };
  return { filter, set };
}

function SourceLine({ ws }: { ws: string }) {
  const sources = useSources(ws).data ?? [];
  const source = sources.find((s) => !s.removed);
  const status = useSourceStatus(ws, source?.source).data;
  const now = useNow(30_000);
  const run = useInboxWrite(ws, () => call("inboxRun", { ws }));
  if (!source) return null;
  const error = status?.health?.error ?? null;
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "center", minWidth: 0 }}>
      <Box
        sx={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          flex: "none",
          bgcolor: error ? "error.main" : source.collector ? "success.main" : "text.disabled",
        }}
      />
      <Typography variant="caption" color="text.secondary" noWrap title={error ?? undefined}>
        {source.name} · {error ? "error" : ago(status?.health?.last_read_at ?? null, now)}
      </Typography>
      <Tooltip title="Run now (⇧⌘R)">
        <span>
          <IconButton
            size="small"
            aria-label="Run now"
            disabled={run.isPending || source.collector === null}
            onClick={() => run.mutate(undefined)}
          >
            <Sync sx={{ fontSize: 18 }} />
          </IconButton>
        </span>
      </Tooltip>
    </Stack>
  );
}

/** One row for each topic whose session stopped by itself (openspec inbox-topic-agent). */
function StoppedSessions({
  ws,
  source,
  topics,
}: {
  ws: string;
  source: string | undefined;
  topics: { id: string; name: string }[];
}) {
  const sessions = useSourceStatus(ws, source).data?.health?.sessions ?? [];
  const resume = useInboxWrite(ws, (topic: string) =>
    call("inboxResumeTopic", { ws, source: source!, topic }),
  );
  return sessions
    .filter((s) => s.state === "crashed")
    .map((s) => (
      <Alert
        key={s.topic}
        severity="error"
        sx={{ borderRadius: 0, alignItems: "center", "& .MuiAlert-action": { pt: 0 } }}
        action={
          <Button
            color="inherit"
            size="small"
            startIcon={<PlayArrow />}
            disabled={resume.isPending}
            sx={{ whiteSpace: "nowrap" }}
            onClick={() => resume.mutate(s.topic)}
          >
            Resume session
          </Button>
        }
      >
        Session stopped: {topicName(topics, s.topic)}: {s.cause ?? "The session stopped"}
      </Alert>
    ));
}

function CardRow(props: {
  card: InboxCard;
  topic: string | null;
  project: string | null;
  now: number;
  selected: boolean;
  onSelect: () => void;
  onOpen: () => void;
}) {
  const { card } = props;
  const where = [props.topic, props.project, card.conversation.name].filter(Boolean).join(" · ");
  const title = plainText(card.title);
  // Below `md` the time is on a second line under the title: the title keeps its width.
  const bothLines = { gridRow: { xs: "1 / span 2", md: "auto" } };
  return (
    <Stack
      direction="row"
      spacing={2.5}
      sx={{
        alignItems: "center",
        px: 4,
        borderBottom: 1,
        borderColor: "divider",
        bgcolor: props.selected ? "aw.selected" : undefined,
        "&:hover": { bgcolor: props.selected ? "aw.selected" : "aw.hover" },
        "&:has(> [data-row]:focus-visible)": { bgcolor: "aw.selected" },
      }}
    >
      <Checkbox
        size="small"
        sx={{ p: 0 }}
        checked={props.selected}
        onChange={props.onSelect}
        slotProps={{ input: { "aria-label": `Select ${title}` } }}
      />
      <ButtonBase
        data-row
        onClick={props.onOpen}
        aria-label={`${categoryLabel(card.category)}: ${title}${card.read ? "" : ", unread"}${isInvalid(card) ? ", invalid" : ""}`}
        sx={{
          display: "grid",
          gridTemplateColumns: {
            xs: "8px 24px minmax(0,1fr)",
            md: "8px 24px minmax(0,1fr) auto 24px 112px",
          },
          columnGap: 2.5,
          alignItems: "center",
          minHeight: 44,
          py: { xs: 1, md: 0 },
          flex: 1,
          minWidth: 0,
          textAlign: "left",
          opacity: card.done || isInvalid(card) ? 0.55 : 1,
        }}
      >
        <Box
          sx={{
            ...bothLines,
            width: 7,
            height: 7,
            borderRadius: "50%",
            bgcolor: card.read ? "transparent" : "primary.main",
          }}
        />
        <Box sx={bothLines}>
          <CategoryIcon category={card.category} />
        </Box>
        <Typography
          noWrap
          sx={{
            fontWeight: card.read ? "fontWeightRegular" : "fontWeightBold",
            color: card.read ? "aw.text2" : "text.primary",
            textDecoration: isInvalid(card) ? "line-through" : undefined,
          }}
        >
          {title}
        </Typography>
        <Typography
          variant="caption"
          color="text.secondary"
          noWrap
          sx={{ display: { xs: "none", md: "block" }, maxWidth: 320 }}
        >
          {where}
        </Typography>
        <Box sx={{ display: { xs: "none", md: "flex" }, justifyContent: "flex-end" }}>
          <UrgencyBars urgency={card.urgency} />
        </Box>
        <Box
          sx={{
            gridColumn: { xs: 3, md: "auto" },
            justifySelf: { xs: "start", md: "end" },
            display: "flex",
          }}
        >
          <CardTime iso={card.last_message_at} now={props.now} />
        </Box>
      </ButtonBase>
    </Stack>
  );
}

export function Inbox() {
  const { ws = "" } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const cards = useInboxCards(ws);
  const invalid = useInvalidCards(ws).data ?? [];
  const sources = useSources(ws);
  const projects = useProjects(ws).data ?? [];
  const now = useNow(60_000);
  const { filter, set } = useCardFilter();
  const run = useInboxWrite(ws, () => call("inboxRun", { ws }));
  const all = [...(cards.data ?? []), ...invalid];
  const rows = cardRows(all, filter);
  const selection = useInboxSelection(rows);
  const markRead = useMarkRead(ws, selection);
  const selecting = selection.cards.length > 0;
  const collecting = (sources.data ?? []).some((s) => !s.removed && s.collector !== null);
  // ⇧⌘R (Shift+Ctrl+R): Run now (spec inbox-cards "Desktop Inbox"). ⌘R stays "Sync now" of the
  // app menu. Only when a device collects and no card or other dialog is open.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey) return;
      if (event.key.toLowerCase() !== "r" || event.defaultPrevented) return;
      if (!collecting || document.querySelector("[role='dialog']")) return;
      event.preventDefault();
      run.mutate(undefined);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [run, collecting]);
  if (cards.isPending || sources.isPending)
    return <LoadingRows rows={6} label="Loading the Inbox" />;
  if (cards.isError) {
    return (
      <Alert severity="error" sx={{ m: 4 }}>
        {errorText(cards.error)}
      </Alert>
    );
  }
  const live = (sources.data ?? []).filter((s) => !s.removed);
  const topics = topicsOf(live);
  const counts = cardCounts(cards.data);
  const open = params.get("card");
  const name = (slug: string | null) =>
    slug === null ? null : (projects.find((p) => p.slug === slug)?.name ?? slug);
  const select = (card: string | null) => {
    const next = new URLSearchParams(params);
    if (card === null) next.delete("card");
    else next.set("card", card);
    setParams(next);
  };
  const chip = (value: CardFilter["category"], label: string, count?: number) => (
    <Chip
      key={value}
      size="small"
      label={count === undefined ? label : `${label} ${count}`}
      variant={filter.category === value ? "filled" : "outlined"}
      onClick={() => set("cat", value === "all" ? null : value)}
      aria-pressed={filter.category === value}
    />
  );
  return (
    <Box sx={{ height: "100%", minHeight: 0, display: "flex", flexDirection: "column" }}>
      <Stack
        direction="row"
        spacing={2.5}
        sx={{ flex: "none", px: 4, alignItems: "center", borderBottom: 1, borderColor: "divider" }}
      >
        <SelectAll selection={selection} total={rows.length} />
        {/* The selection bar lies over the filter bar, which keeps its space: no row moves. */}
        <Box sx={{ position: "relative", flex: 1, minWidth: 0 }}>
          <Stack
            direction="row"
            spacing={1}
            useFlexGap
            sx={{
              py: 1.5,
              alignItems: "center",
              flexWrap: "wrap",
              visibility: selecting ? "hidden" : undefined,
            }}
          >
            {chip("all", "All")}
            {chip("action", "Action", counts.action)}
            {chip("question", "Question", counts.question)}
            {chip("info", "Info", counts.info)}
            <Box sx={{ flex: 1 }} />
            <TopicFilter topics={topics} cards={all} />
            <ProjectFilter allowNone />
            <Chip
              size="small"
              label={counts.unread > 0 ? `Unread ${counts.unread}` : "Unread"}
              variant={filter.unread ? "filled" : "outlined"}
              onClick={() => set("unread", filter.unread ? null : "1")}
              aria-pressed={filter.unread}
            />
            <Chip
              size="small"
              label="Done"
              variant={filter.done ? "filled" : "outlined"}
              onClick={() => set("done", filter.done ? null : "1")}
              aria-pressed={filter.done}
            />
            <Chip
              size="small"
              label="Invalid"
              variant={filter.invalid ? "filled" : "outlined"}
              onClick={() => set("invalid", filter.invalid ? null : "1")}
              aria-pressed={filter.invalid}
            />
            <Chip
              size="small"
              label={filter.sort === "urgency" ? "Urgency ↓" : "Newest ↓"}
              variant="outlined"
              onClick={() => set("sort", filter.sort === "urgency" ? "newest" : null)}
            />
            <SourceLine ws={ws} />
          </Stack>
          {selecting && (
            <SelectionBar selection={selection} pending={markRead.pending} onRead={markRead.run} />
          )}
        </Box>
      </Stack>
      <StoppedSessions ws={ws} source={live[0]?.source} topics={topics} />
      <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
        {live.length === 0 && cards.data.length === 0 ? (
          <Empty
            title="No source yet"
            action={
              <Button variant="contained" onClick={() => void navigate(`/w/${ws}/sources`)}>
                Add a source
              </Button>
            }
          >
            Connect Mattermost. An agent sorts the new messages into cards here.
          </Empty>
        ) : rows.length === 0 ? (
          <Empty title="No cards">New messages show here after the next batch.</Empty>
        ) : (
          rows.map((card) => (
            <CardRow
              key={card.card}
              card={card}
              topic={topicName(topics, card.topic)}
              project={name(card.project)}
              now={now}
              selected={selection.has(card.card)}
              onSelect={() => selection.toggle(card.card)}
              onOpen={() => select(card.card)}
            />
          ))
        )}
      </Box>
      {/* The notice would cover the buttons of an open card. */}
      {!open && markRead.notice}
      {open && (
        <CardDialog
          ws={ws}
          cardId={open}
          rows={rows}
          onSelect={select}
          onClose={() => select(null)}
        />
      )}
    </Box>
  );
}
