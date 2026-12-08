// Opens the page of an AW renderer for Playwright.
// - `http://localhost:9333`: the CDP port of the Electron app (connectOverCDP).
// - `android:<serial>:<adb port>`: the WebView of the spike app. connectOverCDP fails with the
//   WebView ("Browser context management is not supported"), so Playwright's Android API attaches
//   through the adb server.
import { _android as android, chromium, type Page } from "playwright-core";

const PACKAGE = "com.agentworkspace.android.spike";

export async function openPage(target: string): Promise<Page> {
  if (target.startsWith("android:")) {
    const [, serial, port] = target.split(":");
    const devices = await android.devices({ port: Number(port), omitDriverInstall: true });
    const device = devices.find((d) => d.serial() === serial);
    if (!device) throw new Error(`No adb device ${serial}`);
    const webView = await device.webView({ pkg: PACKAGE });
    return webView.page();
  }
  const browser = await chromium.connectOverCDP(target);
  for (const context of browser.contexts()) {
    for (const page of context.pages()) {
      if (await page.evaluate(() => "aw" in window).catch(() => false)) return page;
    }
  }
  throw new Error("No page has window.aw");
}
