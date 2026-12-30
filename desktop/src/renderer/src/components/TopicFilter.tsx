// The topic filter of the Inbox (openspec inbox-topic-agent, spec inbox-cards "Topic of a card"): a
// chip that opens a list with one check row for each topic and its number of unread open cards. The
// selection is the search param `topics` (`none` is "No topic").
import { NO_PROJECT, topicUnread, type CardRowInput } from "@aw/client/inbox";
import { inboxPlan } from "@aw/client/inbox-plan";
import Check from "@mui/icons-material/CheckOutlined";
import Close from "@mui/icons-material/CloseOutlined";
import Tag from "@mui/icons-material/LabelOutlined";
import {
  Chip,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useSearchParams } from "react-router";
import type { InboxSource } from "../../../shared/channels.ts";

/** The topics of the sources: the id and the name. */
export function topicsOf(sources: readonly InboxSource[]): { id: string; name: string }[] {
  return sources
    .filter((s) => !s.removed)
    .flatMap((s) => inboxPlan(s as Parameters<typeof inboxPlan>[0]).topics)
    .map((t) => ({ id: t.id, name: t.name }));
}

/** The name of a topic; its id when the topic is deleted; null for a card with no topic. */
export function topicName(
  topics: readonly { id: string; name: string }[],
  id: string | null | undefined,
): string | null {
  return id == null ? null : (topics.find((t) => t.id === id)?.name ?? id);
}

/** The selected topics of the route. A deleted topic can stay selected: its cards stay. */
export function parseTopics(value: string | null): string[] {
  return [...new Set((value ?? "").split(",").filter((t) => t !== ""))];
}

export function TopicFilter(props: {
  topics: { id: string; name: string }[];
  cards: readonly CardRowInput[];
}) {
  const [params, setParams] = useSearchParams();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const selected = parseTopics(params.get("topics"));
  const unread = topicUnread(props.cards);
  const known = new Set(props.topics.map((t) => t.id));
  // A deleted topic has a row while it has cards.
  const deleted = [...new Set(props.cards.map((c) => c.topic))]
    .filter((t): t is string => typeof t === "string" && !known.has(t))
    .sort();
  const rows = [
    ...props.topics,
    ...deleted.map((id) => ({ id, name: id })),
    ...(props.cards.some((c) => c.topic == null) ? [{ id: NO_PROJECT, name: "No topic" }] : []),
  ];
  if (rows.length === 0) return null;
  const set = (next: string[]) => {
    const copy = new URLSearchParams(params);
    if (next.length === 0) copy.delete("topics");
    else copy.set("topics", next.join(","));
    setParams(copy);
  };
  const names = selected.map((id) => rows.find((r) => r.id === id)?.name ?? id);
  const label =
    names.length === 0 ? "Topic" : names.length <= 2 ? names.join(", ") : `${names.length} topics`;
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <Chip
        icon={<Tag sx={{ fontSize: 16 }} />}
        label={label}
        variant={selected.length > 0 ? "filled" : "outlined"}
        onClick={(event) => setAnchor(event.currentTarget)}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        size="small"
      />
      {selected.length > 0 && (
        <Tooltip title="Clear the topic filter">
          <IconButton size="small" aria-label="Clear the topic filter" onClick={() => set([])}>
            <Close sx={{ fontSize: 16 }} />
          </IconButton>
        </Tooltip>
      )}
      <Menu
        anchorEl={anchor}
        open={anchor !== null}
        onClose={() => setAnchor(null)}
        slotProps={{ list: { "aria-label": "Topics", dense: true } }}
      >
        {rows.map((row) => {
          const on = selected.includes(row.id);
          const count = unread[row.id] ?? 0;
          return (
            <MenuItem
              key={row.id}
              role="menuitemcheckbox"
              aria-checked={on}
              onClick={() => set(on ? selected.filter((t) => t !== row.id) : [...selected, row.id])}
            >
              <ListItemIcon>{on ? <Check fontSize="small" /> : null}</ListItemIcon>
              <ListItemText>{row.name}</ListItemText>
              {count > 0 && (
                <Typography
                  variant="caption"
                  color="text.secondary"
                  aria-label={`${count} unread`}
                  sx={{ ml: 3 }}
                >
                  {count}
                </Typography>
              )}
            </MenuItem>
          );
        })}
      </Menu>
    </Stack>
  );
}
