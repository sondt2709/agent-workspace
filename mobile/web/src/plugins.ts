// The Kotlin Capacitor plugins of the app (mobile/android/app/src/main/java/.../Aw*Plugin.kt).
import { registerPlugin } from "@capacitor/core";

export interface EngineStatus {
  state: string;
  workspaces: string[];
  peers: number;
  binary: string;
  binaryInstalled: boolean;
  binaryBytes: number;
}

export const AwEngine = registerPlugin<{ status(): Promise<EngineStatus> }>("AwEngine");
export const AwKeystore = registerPlugin<{
  seal(input: { text: string }): Promise<{ sealed: string }>;
  open(input: { sealed: string }): Promise<{ text: string }>;
}>("AwKeystore");
export const AwService = registerPlugin<{
  start(): Promise<{ running: boolean }>;
  stop(): Promise<{ running: boolean }>;
}>("AwService");
export const AwQr = registerPlugin<{ scan(): Promise<{ text: string | null }> }>("AwQr");
export const AwFiles = registerPlugin<{
  open(input: { path: string }): Promise<{ opened: boolean }>;
}>("AwFiles");
