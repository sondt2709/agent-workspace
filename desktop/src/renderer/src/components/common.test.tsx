// The loading rows of docs/design.md 8.13.2 (openspec screens-align), and the info icon of a label.
import { createAppTheme } from "@aw/ui";
import { TextField, ThemeProvider } from "@mui/material";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InfoLabel, LOADING_DELAY_MS, LoadingRows } from "./common.tsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("LoadingRows", () => {
  it("shows nothing for 300 ms, then skeleton rows and no Loading text", () => {
    vi.useFakeTimers();
    render(<LoadingRows rows={3} label="Loading the devices" />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(LOADING_DELAY_MS - 1);
    });
    expect(screen.queryByRole("status")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    const status = screen.getByRole("status", { name: "Loading the devices" });
    expect(status.querySelectorAll(".MuiSkeleton-root")).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/Loading/);
  });
});

describe("InfoLabel", () => {
  it("shows the explanation after a click, and the click does not move the focus to the field", async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider theme={createAppTheme()}>
        <TextField id="field" label={<InfoLabel label="Start file" info="An agent reads it." />} />
      </ThemeProvider>,
    );
    const icon = screen.getByRole("img", { name: "An agent reads it." });
    await user.click(icon);
    expect(screen.getByRole("tooltip")).toBeTruthy();
    // Longer than the fade of a tooltip that closes.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(screen.getByRole("tooltip").textContent).toBe("An agent reads it.");
    expect(document.activeElement).not.toBe(screen.getByRole("textbox"));
    await user.click(document.body);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });
});
