// The session options of a task (openspec session-options, agent-session-link): the chips of the
// task header and the row "Works in" of the group "Agent session" of the task Properties. The
// fields of the dialogs are in AgentSession.tsx.
import ContentCopy from "@mui/icons-material/ContentCopyOutlined";
import FolderOpen from "@mui/icons-material/FolderOpenOutlined";
import GppMaybe from "@mui/icons-material/GppMaybeOutlined";
import Groups from "@mui/icons-material/GroupsOutlined";
import { Alert, Button, Chip, Stack, Tooltip, Typography } from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { call, errorText } from "../bridge.ts";
import type { Task } from "../bridge/channels.ts";
import { usePlatform } from "../platform.tsx";
import { useProjects, useStatus } from "../queries.ts";
import {
  projectMode,
  shownOptions,
  worksInText,
  type PermissionMode,
} from "../session-options-model.ts";

/** The default mode of the project of a task. */
function useProjectMode(ws: string, task: Task): PermissionMode {
  const projects = useProjects(ws);
  return projectMode(projects.data?.find((p) => p.slug === task.project));
}

/** The chips of the task header: "Skips permissions" in `err`, and "Agent teams". */
export function SessionOptionChips({ ws, task }: { ws: string; task: Task }) {
  const shown = shownOptions(task, useProjectMode(ws, task));
  return (
    <>
      {shown.mode === "skip" && (
        <Tooltip
          title={
            shown.running
              ? "The session runs each command with no gate."
              : "The next session runs each command with no gate."
          }
        >
          <Chip icon={<GppMaybe />} label="Skips permissions" color="error" />
        </Tooltip>
      )}
      {shown.teams && <Chip icon={<Groups />} label="Agent teams" variant="outlined" />}
    </>
  );
}

/** The row "Works in" of the task Properties, with Copy, and Open on this device. */
export function WorksInRow({ ws, task }: { ws: string; task: Task }) {
  const shown = shownOptions(task, useProjectMode(ws, task));
  const status = useStatus();
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const open = useMutation({ mutationFn: () => call("openSessionFolder", { ws, task: task.id }) });
  const { openFile } = usePlatform();
  const here = shown.device !== null && shown.device === status.data?.device.slug;
  return (
    <Row label="Works in">
      <Typography
        variant="body2"
        sx={{
          fontFamily: shown.path ? "var(--aw-font-mono)" : undefined,
          overflowWrap: "anywhere",
        }}
      >
        {worksInText(shown, task.key)}
      </Typography>
      {shown.path && (
        <Stack direction="row" spacing={1}>
          <Button
            size="small"
            startIcon={<ContentCopy />}
            onClick={() => {
              navigator.clipboard.writeText(shown.path!).then(
                () => setCopied("yes"),
                () => setCopied("failed"),
              );
            }}
          >
            Copy
          </Button>
          {here && openFile && (
            <Button
              size="small"
              startIcon={<FolderOpen />}
              disabled={open.isPending}
              onClick={() => open.mutate()}
            >
              Open
            </Button>
          )}
        </Stack>
      )}
      {copied === "failed" && (
        <Alert severity="error">The copy failed. Select the folder text and copy it.</Alert>
      )}
      {open.isError && <Alert severity="error">{errorText(open.error)}</Alert>}
    </Row>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack spacing={0.5}>
      <Typography variant="subtitle2" color="text.secondary">
        {label}
      </Typography>
      {children}
    </Stack>
  );
}
