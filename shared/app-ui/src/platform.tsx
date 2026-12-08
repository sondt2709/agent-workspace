// The platform of the app (openspec spike-capacitor-mobile): each difference between the desktop
// and the phone is one field. The entry of each app builds it from its host, not from the user
// agent. A screen hides an action that the platform does not have.
import { createContext, useContext, type ReactNode } from "react";

/** The height of the title row: the traffic lights of macOS sit in it, and it moves the window. */
export const TITLE_ROW = 44;

/** The width that the traffic lights need at the left of the title row (macOS 26: x 16 to 76). */
export const TRAFFIC_LIGHTS_WIDTH = 80;

export interface Platform {
  /** The window has the macOS title row with the traffic lights (docs/design.md 8.1). */
  titleRow: boolean;
  /** The modifier key of the shortcuts: ⌘ on macOS, Ctrl on the other systems. */
  shortcutMod: "meta" | "ctrl";
  /** The app can open a terminal on this device ("Open the terminal", "Sign in"). */
  terminal: boolean;
  /** The app has a native folder picker. */
  folderPicker: boolean;
  /** The app can open a file or a folder of the workspace in another app of the device. */
  openFile: boolean;
  /** The app has a login item ("Open at login"). */
  loginItem: boolean;
  /** The app can save the recovery phrase to a file. */
  phraseFile: boolean;
  /**
   * The system Back (Android back gesture): registers a handler and returns its remove function.
   * The handler returns true when it used the Back. Null on a platform with no system Back.
   */
  onBack: ((handler: () => boolean) => () => void) | null;
  /** The shell pads its edges with the safe-area insets (`env(safe-area-inset-*)`). */
  safeArea: boolean;
}

/** The desktop app on a computer that is not a Mac. */
export const DESKTOP_PLATFORM: Platform = {
  titleRow: false,
  shortcutMod: "ctrl",
  terminal: true,
  folderPicker: true,
  openFile: true,
  loginItem: true,
  phraseFile: true,
  onBack: null,
  safeArea: false,
};

/** The desktop app on a Mac. */
export const MAC_PLATFORM: Platform = { ...DESKTOP_PLATFORM, titleRow: true, shortcutMod: "meta" };

/** The desktop platform of an operating system name (`process.platform` of the host). */
export function desktopPlatform(os: string): Platform {
  return os === "darwin" ? MAC_PLATFORM : DESKTOP_PLATFORM;
}

const PlatformContext = createContext<Platform>(DESKTOP_PLATFORM);

export function PlatformProvider(props: { platform: Platform; children: ReactNode }) {
  return <PlatformContext value={props.platform}>{props.children}</PlatformContext>;
}

export function usePlatform(): Platform {
  return useContext(PlatformContext);
}
