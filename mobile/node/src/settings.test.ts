import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appEngineBinary, loadHostSettings } from "./settings.ts";

// The lines of /proc/self/maps of the app on an emulator (paths shortened, 2026-12-08).
const MAPS = [
  "7a1c000000-7a1c200000 r--p 00000000 fe:2d 123 /apex/com.android.runtime/lib64/bionic/libc.so",
  "7a2e400000-7a2f000000 r-xp 00000000 fe:2d 456 /data/app/~~x/com.agentworkspace.android.spike-y/lib/x86_64/libnode.so",
  "7a2f800000-7a2f900000 rw-p 00000000 00:00 0 [anon:scudo]",
].join("\n");

describe("appEngineBinary", () => {
  it("finds libawsync.so next to the mapped libnode.so", async () => {
    const file = join(await mkdtemp(join(tmpdir(), "aw-maps-")), "maps");
    await writeFile(file, `${MAPS}\n`);
    expect(appEngineBinary(file)).toBe(
      "/data/app/~~x/com.agentworkspace.android.spike-y/lib/x86_64/libawsync.so",
    );
  });

  it("gives no binary without libnode.so or a maps file", async () => {
    const file = join(await mkdtemp(join(tmpdir(), "aw-maps-")), "maps");
    await writeFile(file, "7a1c000000-7a1c200000 r--p 00000000 fe:2d 123 /system/lib64/libc.so\n");
    expect(appEngineBinary(file)).toBeUndefined();
    expect(appEngineBinary(join(file, "missing"))).toBeUndefined();
  });
});

describe("loadHostSettings", () => {
  it("keeps the engine of AW_SYNC_ENGINE and no community servers", () => {
    const settings = loadHostSettings({
      DATADIR: "/data/files/nodejs/data",
      AW_SYNC_ENGINE: "/x/engine",
    });
    expect(settings.awdEnv).toMatchObject({
      AW_HOME: "/data/files/nodejs/data/state",
      AW_SYNC_ENGINE: "/x/engine",
      AW_SYNC_COMMUNITY: "off",
      AW_MCP_PORT: "off",
    });
  });
});
