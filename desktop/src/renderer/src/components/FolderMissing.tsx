// The page of a workspace whose folder is not valid on this device (openspec workspace-move):
// the person moved or removed the folder, or its disk is not mounted. awd writes nothing in it.
// "Change folder…" registers the folder where the files are now; "Remove from this device…"
// unregisters the workspace.
import FolderOff from "@mui/icons-material/FolderOffOutlined";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography,
} from "@mui/material";
import { useState } from "react";
import type { WorkspaceSummary } from "../../../shared/channels.ts";
import { errorText } from "../bridge.ts";
import { BAD_LOCATION } from "../create-model.ts";
import { workspaceName } from "../nav-model.ts";
import { useSetWorkspaceFolder } from "../setup-queries.ts";
import { useDialogs } from "./dialogs.tsx";
import { FolderField } from "./ProjectCreate.tsx";

/** The help text of the folder field of "Change folder". */
export const CHANGE_FOLDER_HELP =
  "The folder that has the files of this workspace now: its tasks folder has workspace.yaml. AW moves no file.";

export function ChangeFolderDialog({ ws, onClose }: { ws: WorkspaceSummary; onClose: () => void }) {
  const change = useSetWorkspaceFolder();
  const [path, setPath] = useState("");
  const clean = path.trim();
  const bad = clean.length > 0 && !clean.startsWith("/");
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="ws-folder-title">
      <DialogTitle id="ws-folder-title">Change the folder of {workspaceName(ws)}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <FolderField
            label="Folder"
            purpose="workspace"
            value={path}
            onChange={setPath}
            onPick={(folder) => setPath(folder.path)}
            error={bad}
            helperText={bad ? BAD_LOCATION : CHANGE_FOLDER_HELP}
            autoFocus
          />
          {change.isError && <Alert severity="error">{errorText(change.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={clean.length === 0 || bad || change.isPending}
          onClick={() => change.mutate({ ws: ws.id, path: clean }, { onSuccess: onClose })}
        >
          Use this folder
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function FolderMissingPage({ ws }: { ws: WorkspaceSummary }) {
  const dialogs = useDialogs();
  const [changing, setChanging] = useState(false);
  const problem = ws.folder_problem!;
  return (
    <Box sx={{ p: { xs: 3, sm: 6 }, maxWidth: 720 }}>
      <Stack spacing={3}>
        <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
          <FolderOff color="warning" />
          <Typography variant="h5" component="h1">
            The folder of {workspaceName(ws)} is missing
          </Typography>
        </Stack>
        <Typography variant="body2">
          AW does not open this workspace on this device, and writes no file for it. The sessions of
          the workspace continue. Your other devices keep the workspace.
        </Typography>
        <Box>
          <Typography variant="caption" color="text.secondary">
            Folder
          </Typography>
          <Typography
            variant="body2"
            sx={{ fontFamily: "var(--aw-font-mono)", wordBreak: "break-all" }}
          >
            {ws.path}
          </Typography>
        </Box>
        <Alert severity="warning">{problem.message}</Alert>
        <Typography variant="body2" color="text.secondary">
          Did you move the folder? Select "Change folder…" and choose its new place. Did you remove
          it? Remove the workspace from this device. A disk that is not mounted: mount it, and AW
          opens the workspace again.
        </Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="contained" onClick={() => setChanging(true)}>
            Change folder…
          </Button>
          <Button color="error" onClick={() => dialogs.workspace("remove", ws)}>
            Remove from this device…
          </Button>
        </Stack>
      </Stack>
      {changing && <ChangeFolderDialog ws={ws} onClose={() => setChanging(false)} />}
    </Box>
  );
}
