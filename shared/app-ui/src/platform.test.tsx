// A screen hides an action that the platform does not have (openspec spike-capacitor-mobile).
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FixFileCards } from "./components/Files.tsx";
import { OpenTerminalButton } from "./components/TerminalView.tsx";
import { DESKTOP_PLATFORM, type Platform } from "./platform.tsx";
import { installBridge, renderApp } from "./testing.tsx";

afterEach(cleanup);

/** A platform with none of the computer actions, as the phone app has. */
const NO_COMPUTER: Platform = {
  ...DESKTOP_PLATFORM,
  terminal: false,
  folderPicker: false,
  openFile: false,
  loginItem: false,
  phraseFile: false,
};

const ISSUE = {
  code: "bad_document",
  path: "tasks/projects/demo-api/project.yaml",
  line: 3,
  event: null,
  task: null,
  reason: "schema_error",
  message: "slug: Expected a string",
};

describe("Platform actions", () => {
  it("shows Open the terminal only on a platform with a terminal", async () => {
    installBridge({});
    renderApp(<OpenTerminalButton ws="ws-1" task="t" action="attach" />);
    expect(await screen.findByRole("button", { name: /terminal/i })).toBeTruthy();
    cleanup();
    renderApp(<OpenTerminalButton ws="ws-1" task="t" action="attach" />, { platform: NO_COMPUTER });
    expect(screen.queryByRole("button", { name: /terminal/i })).toBeNull();
  });

  it("shows Open file only on a platform that opens files", async () => {
    installBridge({ issues: () => [ISSUE] });
    renderApp(<FixFileCards ws="ws-1" />, { platform: NO_COMPUTER });
    expect(await screen.findByText(`${ISSUE.path}:3`)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open file" })).toBeNull();
    expect(screen.getByRole("button", { name: "Restore last valid version" })).toBeTruthy();
  });
});
