// The Sync dialog (the "Sync" button, the menu item "Sync now" on CmdOrCtrl+R, the Tray): it only
// syncs and shows the result; it suggests no move (docs/decisions/2026-11-23-manual-move.md). A
// move is a person start of a new session on another device ("Start new session…").
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  List,
  ListItem,
  ListItemText,
  Stack,
  Typography,
} from "@mui/material";
import { useEffect, useRef } from "react";
import { errorText } from "../bridge.ts";
import { clockTime, syncResultLines } from "../devices-model.ts";
import { useSyncNow } from "../queries.ts";

export function SyncDialog({ onClose }: { onClose: () => void }) {
  const sync = useSyncNow();
  const started = useRef(false);
  const { mutate } = sync;
  useEffect(() => {
    // One run per open, also with the double effect of StrictMode.
    if (started.current) return;
    started.current = true;
    mutate(undefined);
  }, [mutate]);
  const reply = sync.data;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="sync-title">
      <DialogTitle id="sync-title">Sync</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {sync.isPending && (
            <Typography>Syncing with your devices… This stops after 20 s.</Typography>
          )}
          {sync.isError && <Alert severity="error">{errorText(sync.error)}</Alert>}
          {reply && (
            <>
              <Alert severity={reply.pending.length === 0 ? "success" : "warning"}>
                {syncResultLines(reply).map((line) => (
                  <div key={line}>{line}</div>
                ))}
              </Alert>
              {reply.status.peers.length > 0 && (
                <List dense aria-label="Sync state of each device">
                  {reply.status.peers.map((peer) => (
                    <ListItem key={peer.device} disableGutters>
                      <ListItemText primary={peer.device} secondary={peer.text} />
                    </ListItem>
                  ))}
                </List>
              )}
              <Typography variant="caption" color="text.secondary">
                Synced at {clockTime(Date.parse(reply.at))}.
              </Typography>
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={() => sync.mutate(undefined)} disabled={sync.isPending}>
          Sync again
        </Button>
        <Button variant="contained" onClick={onClose}>
          Close
        </Button>
      </DialogActions>
    </Dialog>
  );
}
