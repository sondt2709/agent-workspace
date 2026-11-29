// The images of a message (openspec image-attachments, design D7). `AttachmentBox` wraps the text
// field of a box: a drop of image files, a paste of image data, and the chips of the chosen images.
// `AttachButton` is the icon button "Attach". `AttachmentThumbs` shows the images of a sent message,
// and `ImageViewer` shows one image large.
import { ATTACHMENT_TYPES, type AttachmentRecord } from "@aw/client/attachments";
import AttachFile from "@mui/icons-material/AttachFileOutlined";
import Close from "@mui/icons-material/CloseOutlined";
import {
  Alert,
  Box,
  ButtonBase,
  Dialog,
  IconButton,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import type { Attachments } from "../attachments.ts";
import { errorText } from "../bridge.ts";
import { useTaskImage } from "../queries.ts";

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");

/** The text field of a box with the drop zone, the paste of images and the chips. */
export function AttachmentBox(props: {
  attachments: Attachments;
  disabled?: boolean;
  /** The text field of the box. */
  children: ReactNode;
  /** Shows "Attach" before the chips; else the box places `AttachButton` itself. */
  attachButton?: boolean;
}) {
  const { attachments, disabled = false } = props;
  const [over, setOver] = useState(false);
  // dragenter and dragleave come for each child element: count them.
  const depth = useRef(0);
  const onDragEnter = (e: DragEvent) => {
    if (disabled || !hasFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    setOver(true);
  };
  const onDragLeave = () => {
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setOver(false);
  };
  const onDragOver = (e: DragEvent) => {
    if (disabled || !hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDrop = (e: DragEvent) => {
    depth.current = 0;
    setOver(false);
    if (disabled || !hasFiles(e)) return;
    e.preventDefault();
    attachments.add(Array.from(e.dataTransfer.files));
  };
  const onPaste = (e: ClipboardEvent) => {
    if (disabled) return;
    const files = Array.from(e.clipboardData?.items ?? [])
      .filter((item) => item.kind === "file")
      .map((item) => item.getAsFile())
      .filter((file): file is File => file !== null);
    // A paste of text stays a paste of text.
    if (files.length === 0) return;
    e.preventDefault();
    attachments.add(files);
  };
  const showRow = props.attachButton === true || attachments.items.length > 0;
  return (
    <Stack spacing={1}>
      <Box
        data-testid="attachment-box"
        data-drag-over={over ? "true" : undefined}
        onDragEnter={onDragEnter}
        onDragLeave={onDragLeave}
        onDragOver={onDragOver}
        onDrop={onDrop}
        onPaste={onPaste}
        sx={{
          borderRadius: 1,
          outline: over ? 2 : 0,
          outlineStyle: "solid",
          outlineColor: "primary.main",
          outlineOffset: 2,
        }}
      >
        {props.children}
      </Box>
      {showRow && (
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          sx={{ flexWrap: "wrap", alignItems: "center" }}
        >
          {props.attachButton && <AttachButton attachments={attachments} disabled={disabled} />}
          {attachments.items.map((item) => (
            <Box
              key={item.id}
              role="group"
              aria-label={item.name}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.5,
                height: 36,
                pl: 0.5,
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
            >
              {item.preview ? (
                <Box
                  component="img"
                  src={item.preview}
                  alt={item.name}
                  sx={{ width: 28, height: 28, objectFit: "cover", borderRadius: 0.5 }}
                />
              ) : (
                <Box sx={{ width: 28, height: 28, bgcolor: "action.hover", borderRadius: 0.5 }} />
              )}
              <Typography variant="caption" noWrap sx={{ maxWidth: 120 }}>
                {item.name}
              </Typography>
              <IconButton
                size="small"
                aria-label="Remove image"
                disabled={disabled}
                onClick={() => attachments.remove(item.id)}
              >
                <Close sx={{ fontSize: 16 }} />
              </IconButton>
            </Box>
          ))}
        </Stack>
      )}
      {attachments.error && <Alert severity="error">{attachments.error}</Alert>}
    </Stack>
  );
}

/** The icon button "Attach": it opens the file dialog for images. */
export function AttachButton(props: {
  attachments: Attachments;
  disabled?: boolean;
  size?: "small" | "medium";
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Tooltip title="Attach">
        <span>
          <IconButton
            aria-label="Attach"
            size={props.size ?? "medium"}
            disabled={props.disabled}
            onClick={() => input.current?.click()}
          >
            <AttachFile fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={ATTACHMENT_TYPES.join(",")}
        data-testid="attach-input"
        onChange={(e) => {
          props.attachments.add(Array.from(e.target.files ?? []));
          // The same file can be chosen again after a remove.
          e.target.value = "";
        }}
      />
    </>
  );
}

const fileName = (path: string) => path.split("/").at(-1) ?? path;

/** One image of a message: at most 160 × 120 px; a click or Enter opens it large. */
function Thumb(props: { ws: string; owner: string; image: AttachmentRecord }) {
  const image = useTaskImage(props.ws, props.owner, props.image.path);
  const [open, setOpen] = useState(false);
  const name = fileName(props.image.path);
  const box = {
    width: 160,
    height: 120,
    borderRadius: 1,
    border: 1,
    borderColor: "divider",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  } as const;
  if (image.isError) {
    return (
      <Box sx={{ ...box, p: 1 }}>
        <Typography variant="caption" color="error">
          {errorText(image.error)}
        </Typography>
      </Box>
    );
  }
  if (!image.data) {
    return (
      <Box sx={{ ...box, p: 1, bgcolor: "action.hover" }} role="img" aria-label={name}>
        <Typography variant="caption" color="text.secondary" sx={{ textAlign: "center" }}>
          {image.isPending ? name : "Waiting for the image"}
        </Typography>
      </Box>
    );
  }
  return (
    <>
      <ButtonBase
        focusRipple
        aria-label={`Open ${name}`}
        onClick={() => setOpen(true)}
        sx={{ ...box, maxWidth: 160, maxHeight: 120, width: "auto", height: "auto" }}
      >
        <Box
          component="img"
          src={image.data}
          alt={name}
          sx={{ display: "block", maxWidth: 160, maxHeight: 120, objectFit: "contain" }}
        />
      </ButtonBase>
      {open && <ImageViewer src={image.data} name={name} onClose={() => setOpen(false)} />}
    </>
  );
}

/**
 * The images of a message. `owner` is the task id, or `inbox` for an Inbox ask: the folder of the
 * paths.
 */
export function AttachmentThumbs(props: {
  ws: string;
  owner: string;
  attachments: readonly AttachmentRecord[];
}) {
  if (props.attachments.length === 0) return null;
  return (
    <Stack
      direction="row"
      spacing={1}
      useFlexGap
      sx={{ flexWrap: "wrap", mt: 1 }}
      aria-label="Images"
      role="list"
    >
      {props.attachments.map((image) => (
        <Box key={image.path} role="listitem">
          <Thumb ws={props.ws} owner={props.owner} image={image} />
        </Box>
      ))}
    </Stack>
  );
}

/** One image large: at most 90 % of the window width and 85 % of its height. Esc closes it. */
export function ImageViewer(props: { src: string; name: string; onClose: () => void }) {
  return (
    <Dialog
      open
      onClose={props.onClose}
      maxWidth={false}
      slotProps={{
        paper: {
          "aria-label": props.name,
          sx: { m: 0, maxWidth: "90vw", maxHeight: "85vh", bgcolor: "transparent" },
        },
      }}
    >
      <Box
        component="img"
        src={props.src}
        alt={props.name}
        sx={{ display: "block", maxWidth: "90vw", maxHeight: "85vh", objectFit: "contain" }}
      />
    </Dialog>
  );
}
