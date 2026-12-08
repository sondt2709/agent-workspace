// The renderer entry of the desktop: the app root of `@aw/app-ui` with the desktop platform of the
// operating system that the preload reports.
import { createAppRoot, cspNonce, desktopPlatform } from "@aw/app-ui";
import { createRoot } from "react-dom/client";

createRoot(document.getElementById("root")!).render(
  createAppRoot({ platform: desktopPlatform(window.aw.os), nonce: cspNonce(document) }),
);
