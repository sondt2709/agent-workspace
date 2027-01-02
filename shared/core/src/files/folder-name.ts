/**
 * A safe folder name from a free text (a workspace name, the name of a linked folder): no path
 * separator, no dot segment, no control character. It falls back to `fallback`.
 */
export function folderName(name: string, fallback: string): string {
  const clean = [...name]
    .map((ch) => (ch.charCodeAt(0) < 0x20 || '/\\:*?"<>|'.includes(ch) ? "-" : ch))
    .join("")
    .replace(/^[.\s-]+/, "")
    .replace(/[.\s]+$/, "")
    .slice(0, 100);
  return clean.length > 0 ? clean : fallback;
}
