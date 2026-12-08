// The app choices of the phone (Appearance, proposal text size, the recovery phrase flags) in one
// JSON file of the private folder. The desktop keeps the same choices in `aw-desktop.json`.
import type { AppSettings, Appearance } from "@aw/app-ui/channels";
import { readFile, rename, writeFile } from "node:fs/promises";

interface PrefsFile {
  appearance: Appearance;
  proposal_text_px: number;
  flags: Record<string, true>;
}

const DEFAULTS: PrefsFile = { appearance: "system", proposal_text_px: 16, flags: {} };

export class PhonePrefs {
  readonly #path: string;
  #cache: PrefsFile | null = null;

  constructor(path: string) {
    this.#path = path;
  }

  async #read(): Promise<PrefsFile> {
    if (this.#cache) return this.#cache;
    try {
      this.#cache = { ...DEFAULTS, ...(JSON.parse(await readFile(this.#path, "utf8")) as object) };
    } catch {
      this.#cache = { ...DEFAULTS };
    }
    return this.#cache;
  }

  async #write(next: PrefsFile): Promise<void> {
    this.#cache = next;
    await writeFile(`${this.#path}.new`, JSON.stringify(next), { mode: 0o600 });
    await rename(`${this.#path}.new`, this.#path);
  }

  #view(prefs: PrefsFile): AppSettings {
    return {
      appearance: prefs.appearance,
      proposal_text_px: prefs.proposal_text_px,
      login: { supported: false, open: false, status: null },
      notifications: false,
      notification_error: null,
    };
  }

  async settings(): Promise<AppSettings> {
    return this.#view(await this.#read());
  }

  async set(change: Partial<Omit<PrefsFile, "flags">>): Promise<AppSettings> {
    const next = { ...(await this.#read()), ...change };
    await this.#write(next);
    return this.#view(next);
  }

  async flag(name: string): Promise<boolean> {
    return (await this.#read()).flags[name] === true;
  }

  async setFlag(name: string): Promise<void> {
    const prefs = await this.#read();
    await this.#write({ ...prefs, flags: { ...prefs.flags, [name]: true } });
  }
}
