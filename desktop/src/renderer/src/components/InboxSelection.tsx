// The selection of the Inbox list (openspec inbox-mark-read): "Select all" of the filter bar, the bar
// that replaces the filter bar while a card is selected, and the notice with "Undo".
import Close from "@mui/icons-material/CloseOutlined";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  IconButton,
  Snackbar,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import type { InboxCard } from "../../../shared/channels.ts";
import { call, errorText } from "../bridge.ts";
import { useInboxWrite } from "../queries.ts";

const NOTICE_MS = 10_000;

export interface InboxSelection {
  /** The selected cards of the list, in the order of the list. */
  cards: InboxCard[];
  has: (card: string) => boolean;
  toggle: (card: string) => void;
  setAll: (on: boolean) => void;
}

/** The selected cards. A card that leaves the list leaves the selection. */
export function useInboxSelection(rows: readonly InboxCard[]): InboxSelection {
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const cards = rows.filter((c) => ids.has(c.card));
  const shown = new Set(cards.map((c) => c.card));
  // Forget a card that left the list: it must not be selected when it comes back.
  if (shown.size !== ids.size) setIds(shown);
  return {
    cards,
    has: (card) => shown.has(card),
    toggle: (card) => {
      const next = new Set(shown);
      if (!next.delete(card)) next.add(card);
      setIds(next);
    },
    setAll: (on) => setIds(new Set(on ? rows.map((c) => c.card) : [])),
  };
}

export function SelectAll({ selection, total }: { selection: InboxSelection; total: number }) {
  const count = selection.cards.length;
  return (
    <Checkbox
      size="small"
      sx={{ p: 0 }}
      checked={count > 0 && count === total}
      indeterminate={count > 0 && count < total}
      disabled={total === 0}
      onChange={() => selection.setAll(count < total)}
      slotProps={{ input: { "aria-label": "Select all" } }}
    />
  );
}

/** The number of selected cards, "Mark read" and "Clear selection", over the filter bar. */
export function SelectionBar(props: {
  selection: InboxSelection;
  pending: boolean;
  onRead: () => void;
}) {
  const { selection } = props;
  return (
    <Stack
      direction="row"
      spacing={2.5}
      role="toolbar"
      aria-label="Selected cards"
      sx={{ position: "absolute", inset: 0, alignItems: "center" }}
    >
      <Typography variant="body2" noWrap role="status">
        {selection.cards.length} selected
      </Typography>
      <Button
        size="small"
        variant="outlined"
        disabled={props.pending || selection.cards.every((c) => c.read)}
        onClick={props.onRead}
        // The height of the icon button in this row.
        sx={{ whiteSpace: "nowrap", height: 28 }}
      >
        Mark read
      </Button>
      <Box sx={{ flex: 1 }} />
      <Tooltip title="Clear selection">
        <IconButton
          size="small"
          aria-label="Clear selection"
          onClick={() => selection.setAll(false)}
        >
          <Close sx={{ fontSize: 18 }} />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

const cardsText = (n: number) => `${n} ${n === 1 ? "card" : "cards"}`;

/** "Mark read" of the selected cards, and its notice: "Undo" changes back only the changed cards. */
export function useMarkRead(ws: string, selection: InboxSelection) {
  const [changed, setChanged] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const write = useInboxWrite(ws, (args: { cards: string[]; read: boolean }) =>
    call("setCardsRead", { ws, ...args }),
  );
  const run = () =>
    write.mutate(
      { cards: selection.cards.map((c) => c.card), read: true },
      {
        onSuccess: (reply) => {
          selection.setAll(false);
          setChanged(reply.changed);
        },
        onSettled: () => setOpen(true),
      },
    );
  const undo = () =>
    write.mutate(
      { cards: changed, read: false },
      { onSuccess: () => setOpen(false), onError: () => setOpen(true) },
    );
  const notice = (
    <Snackbar
      open={open}
      autoHideDuration={NOTICE_MS}
      anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      // The surface of a menu (docs/design.md 5): the default is an inverted color, where "Undo" is not readable.
      slotProps={{
        content: {
          sx: { bgcolor: "aw.overlay", color: "text.primary", border: 1, borderColor: "divider" },
        },
      }}
      onClose={(_, reason) => reason !== "clickaway" && setOpen(false)}
      {...(write.isError ? {} : { message: `${cardsText(changed.length)} marked read` })}
      action={
        <Button size="small" disabled={write.isPending} onClick={undo}>
          Undo
        </Button>
      }
    >
      {write.isError ? (
        <Alert severity="error" onClose={() => setOpen(false)}>
          {errorText(write.error)}
        </Alert>
      ) : undefined}
    </Snackbar>
  );
  return { run, pending: write.isPending, notice };
}
