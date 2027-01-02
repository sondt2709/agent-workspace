// Generated ignore rules and a file tree for the comparison with git and with the sync engine.

/** A random generator with a fixed seed (mulberry32), so a failure repeats. */
export function random(seed: number): (max: number) => number {
  let state = seed >>> 0;
  return (max) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
}

const FOLDERS = ["a", "src", "secrets", "conf.d"];
const NAMES = ["a.md", "keep.log", "x.log", ".env", "b"];

/** Each name at the top, in each folder, and in each folder of a folder. */
export const TREE: string[] = [
  ...NAMES,
  ...FOLDERS.flatMap((d) => NAMES.map((n) => `${d}/${n}`)),
  ...FOLDERS.flatMap((d) => FOLDERS.flatMap((e) => NAMES.map((n) => `${d}/${e}/${n}`))),
];

/** 1 to 6 rules. Two of five start with `!`. */
export function generateRules(next: (max: number) => number): string[] {
  const pick = <T>(list: readonly T[]): T => list[next(list.length)]!;
  const folder = () => pick(FOLDERS);
  const name = () => pick(NAMES);
  const pattern = () =>
    pick([
      folder,
      () => `${folder()}/`,
      () => `/${folder()}`,
      () => `/${folder()}/`,
      () => pick(["*.log", "*.md", ".env*", "*.d", "[ab]", "?.log", "s*"]),
      name,
      () => "*",
      () => "/*",
      () => "*/",
      () => `${folder()}/*`,
      () => `${folder()}/**`,
      () => `${folder()}/${pick([...FOLDERS, ...NAMES])}`,
      () => `/${folder()}/${name()}`,
      () => `**/${folder()}`,
      () => `${folder()}/**/${name()}`,
      () => `${folder()}/*.md`,
      () => `/*/${name()}`,
      () => `/*/${folder()}`,
    ])();
  return Array.from({ length: 1 + next(6) }, () => (next(5) < 2 ? "!" : "") + pattern());
}
