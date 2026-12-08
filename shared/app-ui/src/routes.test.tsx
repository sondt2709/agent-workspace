// The root error screen replaces the whole shell. On macOS it keeps a 44 px drag row, so the window
// still moves and the error does not sit under the traffic lights (docs/design.md 8.1).
import { createAppTheme } from "@aw/ui";
import { ThemeProvider } from "@mui/material";
import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DESKTOP_PLATFORM,
  MAC_PLATFORM,
  PlatformProvider,
  TITLE_ROW,
  type Platform,
} from "./platform.tsx";
import { RootError } from "./routes.tsx";

function Broken(): never {
  throw new Error("The screen failed.");
}

function renderError(platform: Platform) {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const router = createMemoryRouter([
    { path: "/", element: <Broken />, errorElement: <RootError /> },
  ]);
  return render(
    <ThemeProvider theme={createAppTheme()}>
      <PlatformProvider platform={platform}>
        <RouterProvider router={router} />
      </PlatformProvider>
    </ThemeProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("RootError", () => {
  it("on macOS shows the error below a 44 px drag row", () => {
    const { container } = renderError(MAC_PLATFORM);
    expect(screen.getByText("The screen failed.")).toBeTruthy();
    const row = container.querySelector<HTMLElement>(".aw-drag");
    expect(row).not.toBeNull();
    expect(getComputedStyle(row as HTMLElement).height).toBe(`${TITLE_ROW}px`);
  });

  it("on another platform shows the error with no drag row", () => {
    const { container } = renderError(DESKTOP_PLATFORM);
    expect(screen.getByText("The screen failed.")).toBeTruthy();
    expect(container.querySelector(".aw-drag")).toBeNull();
  });
});
