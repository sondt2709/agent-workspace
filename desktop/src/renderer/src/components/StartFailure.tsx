// The failed start of a task in the task header (openspec restart-agent, agent-session-link): the
// cause with "Start session…", or "Starting again on <device>…" after a newer person start.
// "Start session…" opens the Start session dialog, which writes a person `task.assigned`
// (docs/phase-1.md 9.7.4).
import ErrorOutline from "@mui/icons-material/ErrorOutlineOutlined";
import Schedule from "@mui/icons-material/ScheduleOutlined";
import { Button, Chip } from "@mui/material";
import type { Task } from "../../../shared/channels.ts";
import { startFailureOf, startFailureText } from "../start-failure-model.ts";
import { useDialogs } from "./dialogs.tsx";

/** "Did not start on <device>: <cause>" with "Start session…", or "Starting again on <device>…". */
export function StartFailureNotice({ task }: { ws: string; task: Task }) {
  const dialogs = useDialogs();
  const failure = startFailureOf(task);
  if (!failure) return null;
  const text = startFailureText(failure);
  if (failure.retrying) {
    return <Chip icon={<Schedule />} label={text} variant="outlined" />;
  }
  return (
    <>
      <Chip
        icon={<ErrorOutline />}
        label={text}
        color="error"
        variant="outlined"
        sx={{ maxWidth: "100%", height: "auto", "& .MuiChip-label": { whiteSpace: "normal" } }}
      />
      {task.stage !== "done" && !task.archived && (
        <Button size="small" variant="outlined" onClick={() => dialogs.startSession(task)}>
          Start session…
        </Button>
      )}
    </>
  );
}
