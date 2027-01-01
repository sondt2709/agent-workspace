// The linked folders of the Knowledge page (openspec knowledge-linked-folders): the dialog
// "Add folder" with the preview and the ignore rules, and the view of a folder with its state on
// each computer.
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
import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  FolderEditInput,
  LinkedFolder,
  LinkedFolderPreview,
} from "../../../shared/channels.ts";
import { errorText } from "../bridge.ts";
import { computersWithCopies, filesText, FOLDER_STATE, sizeText } from "../kb-model.ts";
import {
  useCleanFolder,
  useEditFolder,
  useLinkFolder,
  usePreviewFolder,
  useProjects,
  useSetFolderIgnore,
  useSetFolderPath,
  useUnlinkFolder,
  type PreviewTarget,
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

/** The time without a key press before the preview follows the text. */
const TYPING_MS = 500;

/**
 * The ignore rules in a dialog and the preview for them. The folder does not change: the caller
 * writes `change` when the person confirms.
 */
function useFolderRules(ws: string) {
  const request = usePreviewFolder(ws);
  const [preview, setPreview] = useState<LinkedFolderPreview | null>(null);
  const [text, setText] = useState("");
  /** The text that `preview` belongs to. */
  const [shown, setShown] = useState("");
  /** `.awignore` at the time the person opened the folder. */
  const [file, setFile] = useState<LinkedFolderPreview["ignore"]>({ text: "", hash: null });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const target = useRef<PreviewTarget | null>(null);

  // Only the callback of the last `mutate` runs, so an old reply never replaces a newer one.
  const ask = (ignore: string) => {
    if (!target.current) return;
    request.mutate(
      { target: target.current, ignore },
      {
        onSuccess: (data) => {
          setPreview(data);
          setShown(ignore);
        },
      },
    );
  };
  return {
    preview,
    text,
    /** The preview belongs to the text. */
    current: preview !== null && shown === text,
    loading: request.isPending && preview === null,
    error: request.error,
    change: text === file.text ? undefined : { text, base: file.hash },
    open: (next: PreviewTarget, onOpen?: (data: LinkedFolderPreview) => void) => {
      clearTimeout(timer.current);
      target.current = next;
      setPreview(null);
      request.mutate(
        { target: next },
        {
          onSuccess: (data) => {
            setPreview(data);
            setFile(data.ignore);
            setText(data.ignore.text);
            setShown(data.ignore.text);
            onOpen?.(data);
          },
        },
      );
    },
    edit: (next: string) => {
      setText(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => ask(next), TYPING_MS);
    },
    add: (rule: string) => {
      const next = `${text}${text === "" || text.endsWith("\n") ? "" : "\n"}${rule}\n`;
      clearTimeout(timer.current);
      setText(next);
      ask(next);
    },
  };
}

type FolderRules = ReturnType<typeof useFolderRules>;

/** The preview, the field "Ignored files" and the rules that AW does not use as written. */
function RulesFields({ rules, info }: { rules: FolderRules; info: string }) {
  return (
    <>
      {rules.loading && <LoadingRows rows={3} label="Reading the folder" />}
      {rules.preview && (
        <>
          <PreviewText preview={rules.preview} current={rules.current} onIgnore={rules.add} />
          <TextField
            label={<InfoLabel label="Ignored files" info={info} />}
            multiline
            minRows={2}
            maxRows={8}
            value={rules.text}
            onChange={(e) => rules.edit(e.target.value)}
            slotProps={{
              input: { label: "Ignored files", sx: MONO },
              htmlInput: { "aria-label": "Ignored files", spellCheck: false },
            }}
          />
          <RulesAlert rules={rules.preview.rules} />
        </>
      )}
      {rules.error !== null && <Alert severity="error">{errorText(rules.error)}</Alert>}
    </>
  );
}

function PreviewText(props: {
  preview: LinkedFolderPreview;
  /** False while AW reads the folder again for a new rule. */
  current: boolean;
  onIgnore: (rule: string) => void;
}) {
  const { preview, current } = props;
  const keys = preview.key_files;
  return (
    <Box role="group" aria-label="Preview" aria-busy={!current} sx={{ opacity: current ? 1 : 0.6 }}>
      <PropertyRow label="Files">
        {filesText(preview.files)} · {sizeText(preview.bytes)}
      </PropertyRow>
      {preview.folders.length > 0 && (
        <PropertyRow label="Largest folders">
          {preview.folders.map(({ path, files, bytes, rule }) => (
            <Stack key={path} direction="row" spacing={2} sx={{ alignItems: "center" }}>
              <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }}>
                <Box component="span" sx={MONO}>
                  {path}
                </Box>{" "}
                · {filesText(files)} · {sizeText(bytes)}
              </Typography>
              {rule !== null && (
                <Button
                  size="small"
                  aria-label={`Ignore ${path}`}
                  disabled={!current}
                  onClick={() => props.onIgnore(rule)}
                >
                  Ignore
                </Button>
              )}
            </Stack>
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

/** The fields of the card in the dialogs. `project` is ALL or a slug. */
interface Details {
  name: string;
  description: string;
  start: string;
  project: string;
}

const detailsOf = (folder: LinkedFolder): Details => ({
  name: folder.name,
  description: folder.description ?? "",
  start: folder.start ?? "",
  project: folder.project ?? ALL,
});

const bodyOf = (details: Details) => ({
  name: details.name.trim(),
  description: details.description.trim(),
  start: details.start.trim() || null,
  project: details.project || null,
});

/** Only the fields that the person changed. */
function changeOf(first: Details, now: Details): FolderEditInput {
  const old = bodyOf(first);
  const next = bodyOf(now);
  return {
    ...(next.name === old.name ? {} : { name: next.name }),
    ...(next.description === old.description ? {} : { description: next.description }),
    ...(next.start === old.start ? {} : { start: next.start }),
    ...(next.project === old.project ? {} : { project: next.project }),
  };
}

function DetailsFields(props: { ws: string; value: Details; onChange: (value: Details) => void }) {
  const { value } = props;
  const projects = useProjects(props.ws);
  const set = (change: Partial<Details>) => props.onChange({ ...value, ...change });
  return (
    <>
      <TextField
        label="Name"
        value={value.name}
        onChange={(e) => set({ name: e.target.value })}
        slotProps={{ htmlInput: { maxLength: 100 } }}
      />
      <TextField
        label={
          <InfoLabel
            label="Description"
            info="An agent reads this line to decide if it opens the folder."
          />
        }
        value={value.description}
        onChange={(e) => set({ description: e.target.value })}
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
        value={value.start}
        onChange={(e) => set({ start: e.target.value })}
        slotProps={{
          input: { label: "Start file", sx: MONO },
          htmlInput: { "aria-label": "Start file", spellCheck: false, maxLength: 500 },
        }}
      />
      <TextField
        select
        label="Used by"
        value={value.project}
        onChange={(e) => set({ project: e.target.value })}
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
  const rules = useFolderRules(ws);
  const link = useLinkFolder(ws);
  const [path, setPath] = useState("");
  const [details, setDetails] = useState<Details>({
    name: "",
    description: "",
    start: "",
    project: props.project ?? ALL,
  });
  const ready = rules.current && details.name.trim() !== "";
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" aria-labelledby="add-folder-title">
      <DialogTitle id="add-folder-title">Add folder</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <FolderField
            label="Folder"
            info="AW syncs the folder both ways. The preview shows what syncs."
            purpose="knowledge"
            value={path}
            onPick={(folder) => {
              setPath(folder.path);
              link.reset();
              rules.open({ path: folder.path }, (data) =>
                setDetails((old) => ({ ...old, name: data.name })),
              );
            }}
            autoFocus
          />
          <RulesFields
            rules={rules}
            info="One rule on each line, for example *.mp4 or /archive/. AW saves them in the file .awignore in the folder. The rules of .gitignore apply too."
          />
          {rules.preview && <DetailsFields ws={ws} value={details} onChange={setDetails} />}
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
                ...bodyOf(details),
                ...(rules.change ? { ignore: rules.change } : {}),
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

function EditDialog(props: {
  ws: string;
  folder: LinkedFolder;
  onSaved: (folder: LinkedFolder) => void;
  onClose: () => void;
}) {
  const edit = useEditFolder(props.ws, props.onSaved);
  // The values at the open: another computer can change the card while the person types.
  const [first] = useState(() => detailsOf(props.folder));
  const [details, setDetails] = useState(first);
  const body = changeOf(first, details);
  return (
    <Dialog
      open
      onClose={props.onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="folder-edit-title"
    >
      <DialogTitle id="folder-edit-title">Edit</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <DetailsFields ws={props.ws} value={details} onChange={setDetails} />
          {edit.isError && <Alert severity="error">{errorText(edit.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={Object.keys(body).length === 0 || details.name.trim() === "" || edit.isPending}
          onClick={() => edit.mutate({ folder: props.folder.id, body })}
        >
          Save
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

function IgnoreDialog(props: { ws: string; folder: LinkedFolder; onClose: () => void }) {
  const save = useSetFolderIgnore(props.ws);
  const rules = useFolderRules(props.ws);
  const { id } = props.folder;
  const { open } = rules;
  const opened = useRef<string>(undefined);
  useEffect(() => {
    if (opened.current === id) return;
    opened.current = id;
    open({ folder: id });
  }, [id, open]);
  return (
    <Dialog
      open
      onClose={props.onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="folder-ignore-title"
    >
      <DialogTitle id="folder-ignore-title">Change ignored files</DialogTitle>
      <DialogContent>
        <Stack spacing={4} sx={{ pt: 1 }}>
          <RulesFields
            rules={rules}
            info="One rule on each line, for example *.mp4 or /archive/. AW saves them in the file .awignore in the folder. A file that synced before stays on the other computers until you delete the copies."
          />
          {save.isError && <Alert severity="error">{errorText(save.error)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!rules.current || !rules.change || save.isPending}
          onClick={() =>
            rules.change &&
            save.mutate({ folder: id, body: rules.change }, { onSuccess: props.onClose })
          }
        >
          Save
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
export function FolderView(props: {
  ws: string;
  folder: LinkedFolder;
  /** The card has a new path after a change of "Used by". */
  onMoved: (card: string) => void;
  onUnlinked: () => void;
}) {
  const { ws, folder } = props;
  const projects = useProjects(ws);
  const clean = useCleanFolder(ws);
  const unlink = useUnlinkFolder(ws, props.onUnlinked);
  const [dialog, setDialog] = useState<"edit" | "path" | "ignore" | "clean" | "unlink" | null>(
    null,
  );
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
      <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
        <Button variant="outlined" onClick={() => setDialog("edit")}>
          Edit
        </Button>
        <Button variant="outlined" onClick={() => setDialog("path")}>
          Change path
        </Button>
        <Button
          variant="outlined"
          disabled={folder.folder === null || folder.state === "missing"}
          onClick={() => setDialog("ignore")}
        >
          Change ignored files
        </Button>
        <Button variant="outlined" color="error" onClick={() => setDialog("unlink")}>
          Unlink
        </Button>
      </Stack>
      {dialog === "edit" && (
        <EditDialog
          ws={ws}
          folder={folder}
          onSaved={(next) => {
            close();
            if (next.card !== folder.card) props.onMoved(next.card);
          }}
          onClose={close}
        />
      )}
      {dialog === "path" && <ChangePathDialog ws={ws} folder={folder} onClose={close} />}
      {dialog === "ignore" && <IgnoreDialog ws={ws} folder={folder} onClose={close} />}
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
