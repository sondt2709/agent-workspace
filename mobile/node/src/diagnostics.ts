// The measured facts of the spike (openspec spike-capacitor-mobile, task 5.2): the Node version, a
// `node:sqlite` query on the index of awd, and the index task count against the task files.
import type { Daemon, Settings } from "@aw/daemon";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export interface Diagnostics {
  node: string;
  platform: string;
  arch: string;
  sqlite: { file: string; version: string; tables: string[]; taskRows: number | null } | null;
  workspaces: { id: string; name: string | null; indexTasks: number; taskFiles: number }[];
  rssMb: number;
  uptimeS: number;
}

async function files(dir: string, suffix: string[]): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { recursive: true }).catch(() => [] as string[])) {
    if (suffix.some((s) => entry.endsWith(s))) found.push(join(dir, entry));
  }
  return found;
}

/** Counts the folders `tasks/<id>/` that have a `task.yaml`. */
async function taskFileCount(workspace: string): Promise<number> {
  let count = 0;
  for (const name of await readdir(join(workspace, "tasks")).catch(() => [] as string[])) {
    const ok = await stat(join(workspace, "tasks", name, "task.yaml")).then(
      () => true,
      () => false,
    );
    if (ok) count++;
  }
  return count;
}

export async function diagnostics(daemon: Daemon, settings: Settings): Promise<Diagnostics> {
  const dbFiles = await files(join(settings.home, "index"), [".db", ".sqlite", ".sqlite3"]);
  let sqlite: Diagnostics["sqlite"] = null;
  if (dbFiles[0]) {
    const db = new DatabaseSync(dbFiles[0], { readOnly: true });
    try {
      const version = db.prepare("SELECT sqlite_version() AS v").get() as { v: string };
      const tables = (
        db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
          name: string;
        }[]
      ).map((t) => t.name);
      const taskTable = tables.find((t) => t === "tasks" || t === "task");
      const taskRows = taskTable
        ? (db.prepare(`SELECT count(*) AS n FROM "${taskTable}"`).get() as { n: number }).n
        : null;
      sqlite = { file: dbFiles[0], version: version.v, tables, taskRows };
    } finally {
      db.close();
    }
  }
  const workspaces: Diagnostics["workspaces"] = [];
  for (const entry of daemon.config.workspaces) {
    const service = daemon.workspace(entry.id);
    workspaces.push({
      id: entry.id,
      name: service.name,
      indexTasks: service.listTasks({}).length,
      taskFiles: await taskFileCount(entry.path),
    });
  }
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    sqlite,
    workspaces,
    rssMb: Math.round(process.memoryUsage().rss / 1048576),
    uptimeS: Math.round(process.uptime()),
  };
}
