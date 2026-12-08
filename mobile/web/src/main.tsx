// The entry of the phone app: the mobile `window.aw` bridge, the phone platform and the app root of
// `@aw/app-ui` (openspec spike-capacitor-mobile).
import { createAppRoot, DESKTOP_PLATFORM, type Platform } from "@aw/app-ui";
import { App } from "@capacitor/app";
import { createRoot } from "react-dom/client";
import { createPhoneBridge } from "./bridge.ts";
import { AwEngine, AwFiles, AwKeystore, AwQr, AwService } from "./plugins.ts";

const bridge = createPhoneBridge((url) => {
  if (url.startsWith("https://")) window.open(url, "_blank", "noopener");
});
window.aw = bridge;
// The spike evidence reads the diagnostics, the start time and the plugins over CDP (Playwright).
(window as unknown as { awSpike: unknown }).awSpike = {
  bridge,
  engine: AwEngine,
  keystore: AwKeystore,
  service: AwService,
  qr: AwQr,
  files: AwFiles,
};
// The foreground service keeps the process, so awd keeps running with the screen off.
void bridge.readyMs.then(() => AwService.start());

/** The handlers of the system Back; the newest handler runs first. */
const backHandlers: (() => boolean)[] = [];
void App.addListener("backButton", ({ canGoBack }) => {
  if (backHandlers.toReversed().some((handler) => handler())) return;
  if (canGoBack) window.history.back();
  else void App.minimizeApp();
});

const PHONE_PLATFORM: Platform = {
  ...DESKTOP_PLATFORM,
  terminal: false,
  folderPicker: false,
  openFile: false,
  loginItem: false,
  phraseFile: false,
  safeArea: true,
  onBack: (handler) => {
    backHandlers.push(handler);
    return () => {
      const i = backHandlers.indexOf(handler);
      if (i >= 0) backHandlers.splice(i, 1);
    };
  },
};

createRoot(document.getElementById("root")!).render(createAppRoot({ platform: PHONE_PLATFORM }));
