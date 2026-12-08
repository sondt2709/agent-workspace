// The app root of the desktop and the phone: the bundled fonts (docs/design.md 3), the Emotion cache
// with the CSP nonce, the MUI theme of shared/ui, the platform, the query client, the bridge events
// and the router. Each app entry sets `window.aw` and renders `AppRoot`.
import { createAppTheme } from "@aw/ui";
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import "@fontsource-variable/geist-mono";
import "@fontsource-variable/inter";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, type ReactNode } from "react";
import { RouterProvider } from "react-router";
import { useBridgeEvents } from "./events.ts";
import "./fonts/fonts.css";
import { PlatformProvider, type Platform } from "./platform.tsx";
import { createQueryClient } from "./queries.ts";
import { createAppRouter } from "./routes.tsx";

export {
  DESKTOP_PLATFORM,
  desktopPlatform,
  MAC_PLATFORM,
  usePlatform,
  type Platform,
} from "./platform.tsx";

/** The nonce of this page load, from the meta tag that main fills (null in a dev build). */
export function cspNonce(doc: Document): string | undefined {
  const value = doc.querySelector('meta[name="csp-nonce"]')?.getAttribute("content") ?? "";
  return /^[A-Za-z0-9+/=]{16,}$/.test(value) ? value : undefined;
}

function Events({ children }: { children: ReactNode }) {
  useBridgeEvents();
  return children;
}

/** Creates the root element of the app for a platform; `nonce` is the CSP nonce of the page. */
export function createAppRoot(options: { platform: Platform; nonce?: string | undefined }) {
  const cache = createCache({ key: "aw", nonce: options.nonce, prepend: true });
  const theme = createAppTheme();
  const queryClient = createQueryClient();
  const router = createAppRouter();
  return (
    <StrictMode>
      <CacheProvider value={cache}>
        <ThemeProvider theme={theme}>
          <CssBaseline enableColorScheme />
          <PlatformProvider platform={options.platform}>
            <QueryClientProvider client={queryClient}>
              <Events>
                <RouterProvider router={router} />
              </Events>
            </QueryClientProvider>
          </PlatformProvider>
        </ThemeProvider>
      </CacheProvider>
    </StrictMode>
  );
}
