// The linked folders of the Knowledge page (openspec knowledge-linked-folders): the dialog
// "Add folder" with the preview, and the view of a folder with its state on each computer.
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import type { LinkedFolder, LinkedFolderPreview } from "../../../shared/channels.ts";
import { errorText } from "../bridge.ts";
import { computersWithCopies, filesText, FOLDER_STATE, sizeText } from "../kb-model.ts";
import {
  useCleanFolder,
  useLinkFolder,
  usePreviewFolder,
  useProjects,
  useSetFolderPath,
  useUnlinkFolder,
} from "../queries.ts";
import { InfoLabel, LoadingRows, PropertyRow } from "./common.tsx";
import { FolderField } from "./ProjectCreate.tsx";

const ALL = "";
const MONO = { fontFamily: "var(--aw-font-mono)", overflowWrap: "anywhere" } as const;

/** A list of paths, one on each line. */
function Paths({ paths, more = 0 }: { paths: string[]; more?: number }) {
  return (
    <Box sx={{ maxHeight: 160, overflowY: "auto" }}>
      {paths.map((path) => (
        <Typography key={path} variant="body2" sx={MONO}>
          {path}
        </Typography>
      ))}
      {more > 0 && <Typography variant="body2">and {more} more</Typography>}
    </Box>
  );
}

function RulesAlert({ rules }: { rules: LinkedFolder["rules"] }) {
  if (rules.length === 0) return null;
  return (
    <Alert severity="warning">
      AW does not use these ignore rules as written:
      {rules.map((rule) => (
        <Typography key={`${rule.file}:${rule.line}`} variant="body2">
          <Box component="span" sx={MONO}>
            {rule.file}:{rule.line} {rule.rule}
          </Box>{" "}
          {rule.reason}
        </Typography>
      ))}
    </Alert>
  );
}

function PreviewText({ preview }: { preview: LinkedFolderPreview }) {
  const keys = preview.key_files;
  return (
    <Box role="group" aria-label="Preview">
      <PropertyRow label="Files">
        {filesText(preview.files)} · {sizeText(preview.bytes)}
      </PropertyRow>
      {preview.folders.length > 0 && (
        <PropertyRow label="Largest folders">
          {preview.folders.map((folder) => (
            <Typography key={folder.path} variant="body2">
              <Box component="span" sx={MONO}>
                {folder.path}
              </Box>{" "}
              · {filesText(folder.files)} · {sizeText(folder.bytes)}
            </Typography>
          ))}
        </PropertyRow>
      )}
      {keys.count > 0 && (
        <PropertyRow label="Key files">
          <Typography variant="body2">{filesText(keys.count)} · not synced</Typography>
          <Paths paths={keys.paths} more={keys.count - keys.paths.length} />
        </PropertyRow>
      )}
      <PropertyRow label="Synced to">
        {preview.computers.join(", ") || "No other computer yet"}
      </PropertyRow>
    </Box>
  );
}

/** `project`: the project of the page, the first value of "Used by"; null: all projects. */
export function AddFolderDialog(props: {
  ws: string;
  project: string | null;
  onClose: () => void;
  onAdded: (folder: LinkedFolder) => void;
}) {
  const { ws } = props;
  const projects = useProjects(ws);
  const preview = usePreviewFolder(ws);
  const link = useLinkFolder(ws);
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [start, setStart] = useState("");
  const [project, setProject] = useState(props.project ?? ALL);
  const ready = preview.data !== undefined && name.trim() !== "";
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" aria-labelledby="add-folder-title">
      <DialogTitle id="add-folder-title">Add folder</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <FolderField
            label="Folder"
            info="AW syncs the folder both ways. The rules of .gitignore and .awignore in the folder say which files stay out."
            purpose="knowledge"
            value={path}
            onPick={(folder) => {
              setPath(folder.path);
              link.reset();
              preview.mutate(folder.path, { onSuccess: (data) => setName(data.name) });
            }}
            autoFocus
          />
          {preview.isPending && <LoadingRows rows={3} label="Reading the folder" />}
          {preview.isError && <Alert severity="error">{errorText(preview.error)}</Alert>}
          {preview.data && (
            <>
              <PreviewText preview={preview.data} />
              <RulesAlert rules={preview.data.rules} />
              <TextField
                label="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                slotProps={{ htmlInput: { maxLength: 100 } }}
              />
              <TextField
                label={
                  <InfoLabel
                    label="Description"
                    info="An agent reads this line to decide if it opens the folder."
                  />
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                slotProps={{
                  input: { label: "Description" },
                  htmlInput: { "aria-label": "Description", maxLength: 500 },
                }}
              />
              <TextField
                label={
                  <InfoLabel
                    label="Start file"
                    info="The file that an agent reads first, for example README.md."
                  />
                }
                value={start}
                onChange={(e) => setStart(e.target.value)}
                slotProps={{
                  input: { label: "Start file", sx: MONO },
                  htmlInput: { "aria-label": "Start file", spellCheck: false, maxLength: 500 },
                }}
              />
              <TextField
                select
                label="Used by"
                value={project}
                onChange={(e) => setProject(e.target.value)}
                slotProps={{
                  inputLabel: { shrink: true },
                  select: { displayEmpty: true, notched: true },
                }}
              >
                <MenuItem value={ALL}>All projects</MenuItem>
                {(projects.data ?? []).map((p) => (
                  <MenuItem key={p.slug} value={p.slug}>
                    {p.name}
                  </MenuItem>
                ))}
              </TextField>
            </>
          )}
          {link.isError && <Alert severity="error">{errorText(link.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!ready || link.isPending}
          onClick={() =>
            link.mutate(
              {
                path,
                name: name.trim(),
                description: description.trim(),
                start: start.trim() || null,
                project: project || null,
              },
              { onSuccess: props.onAdded },
            )
          }
        >
          Add
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function ChangePathDialog(props: { ws: string; folder: LinkedFolder; onClose: () => void }) {
  const change = useSetFolderPath(props.ws);
  const [path, setPath] = useState(props.folder.folder ?? "");
  return (
    <Dialog
      open
      onClose={props.onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="folder-path-title"
    >
      <DialogTitle id="folder-path-title">Change path</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <FolderField
            label="Folder"
            info="The folder on this computer. AW moves no file: move the files first, or choose an empty folder to get them from the other computers."
            purpose="knowledge"
            value={path}
            onPick={(picked) => setPath(picked.path)}
            autoFocus
          />
          {change.isError && <Alert severity="error">{errorText(change.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={path === "" || change.isPending}
          onClick={() =>
            change.mutate({ folder: props.folder.id, path }, { onSuccess: props.onClose })
          }
        >
          Use this folder
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** A dialog that names the effect of an action before the person confirms it. */
function ConfirmDialog(props: {
  title: string;
  children: ReactNode;
  action: string;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      open
      onClose={props.onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="folder-confirm-title"
    >
      <DialogTitle id="folder-confirm-title">{props.title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {props.children}
          {props.error !== null && <Alert severity="error">{errorText(props.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button color="error" variant="outlined" disabled={props.pending} onClick={props.onConfirm}>
          {props.action}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const stateColor = (state: LinkedFolder["state"] | null) =>
  state === "synced"
    ? "success"
    : state === "missing" || state === "error"
      ? "error"
      : state === "paused" || state === "off"
        ? "warning"
        : "default";

function StateRow({ device, state }: { device: string; state: LinkedFolder["state"] | null }) {
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: "center", py: 1 }}>
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
        {device}
      </Typography>
      <Chip
        size="small"
        label={state === null ? "No state yet" : FOLDER_STATE[state]}
        color={stateColor(state)}
      />
    </Stack>
  );
}

/** The view of a linked folder in place of the text of its card. */
export function FolderView(props: { ws: string; folder: LinkedFolder; onUnlinked: () => void }) {
  const { ws, folder } = props;
  const projects = useProjects(ws);
  const clean = useCleanFolder(ws);
  const unlink = useUnlinkFolder(ws, props.onUnlinked);
  const [dialog, setDialog] = useState<"path" | "clean" | "unlink" | null>(null);
  const close = () => {
    setDialog(null);
    clean.reset();
    unlink.reset();
  };
  const copies = [
    ...(folder.ignored_copies > 0
      ? [{ device: "This computer", count: folder.ignored_copies, paths: folder.ignored_paths }]
      : []),
    ...computersWithCopies(folder),
  ];
  const project = (projects.data ?? []).find((p) => p.slug === folder.project);
  return (
    <Stack spacing={4} sx={{ p: { xs: 4, sm: 6 } }}>
      <Typography variant="h6" component="h2" sx={{ overflowWrap: "anywhere" }}>
        {folder.name}
      </Typography>
      {folder.description && <Typography variant="body1">{folder.description}</Typography>}
      <Box>
        <PropertyRow label="Used by">
          {folder.project === null ? "All projects" : (project?.name ?? folder.project)}
        </PropertyRow>
        {folder.start && (
          <PropertyRow label="Start file">
            <Box component="span" sx={MONO}>
              {folder.start}
            </Box>
          </PropertyRow>
        )}
        <PropertyRow label="Folder">
          <Box component="span" sx={MONO}>
            {folder.folder ?? "No folder on this computer"}
          </Box>
        </PropertyRow>
      </Box>
      {folder.error !== null && <Alert severity="error">{folder.error}</Alert>}
      <Box role="group" aria-label="Computers">
        <Typography variant="subtitle2" component="div">
          <InfoLabel
            label="Computers"
            info="AW syncs each edit and each delete, so the sync is not a backup. The other computers keep 10 old versions of a file."
          />
        </Typography>
        <StateRow device="This computer" state={folder.state} />
        {folder.need_items > 0 && (
          <Typography variant="caption" color="text.secondary">
            {folder.need_items} {folder.need_items === 1 ? "item" : "items"} ·{" "}
            {sizeText(folder.need_bytes)} to get
          </Typography>
        )}
        {folder.computers.map((c) => (
          <StateRow key={c.device} device={c.device} state={c.state} />
        ))}
      </Box>
      <RulesAlert rules={folder.rules} />
      {copies.length > 0 && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" size="small" onClick={() => setDialog("clean")}>
              Delete copies
            </Button>
          }
        >
          Copies of ignored files, from before the rule:
          {copies.map((c) => (
            <Box key={c.device} sx={{ mt: 1 }}>
              <Typography variant="body2">
                {c.device} · {filesText(c.count)}
              </Typography>
              <Paths paths={c.paths} more={c.count - c.paths.length} />
            </Box>
          ))}
        </Alert>
      )}
      <Stack direction="row" spacing={2}>
        <Button variant="outlined" onClick={() => setDialog("path")}>
          Change path
        </Button>
        <Button variant="outlined" color="error" onClick={() => setDialog("unlink")}>
          Unlink
        </Button>
      </Stack>
      {dialog === "path" && <ChangePathDialog ws={ws} folder={folder} onClose={close} />}
      {dialog === "clean" && (
        <ConfirmDialog
          title="Delete copies?"
          action="Delete copies"
          pending={clean.isPending}
          error={clean.error}
          onConfirm={() => clean.mutate(folder.id, { onSuccess: close })}
          onClose={close}
        >
          <DialogContentText>
            Each computer deletes its copies of the ignored files. The computer that linked the
            folder keeps its files.
          </DialogContentText>
          {copies.map((c) => (
            <Typography key={c.device} variant="body2">
              {c.device} · {filesText(c.count)}
            </Typography>
          ))}
        </ConfirmDialog>
      )}
      {dialog === "unlink" && (
        <ConfirmDialog
          title="Unlink the folder?"
          action="Unlink"
          pending={unlink.isPending}
          error={unlink.error}
          onConfirm={() => unlink.mutate(folder.id)}
          onClose={close}
        >
          <DialogContentText>
            The sync stops, and the agents do not get the folder. Each computer keeps its files.
          </DialogContentText>
        </ConfirmDialog>
      )}
    </Stack>
  );
}
