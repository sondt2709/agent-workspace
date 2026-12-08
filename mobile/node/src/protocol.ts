// The messages between the WebView and Node on the Capacitor-NodeJS channel (openspec
// spike-capacitor-mobile). The channel sends JSON, so a `Uint8Array` (an image upload) goes as
// `{ $bytes: <base64> }`.

/** WebView to Node: one bridge call. */
export const CALL = "aw:call";
/** Node to WebView: the result of one call. */
export const RESULT = "aw:result";
/** Node to WebView: the bridge events (`AwBridge.onEvent`, `onConnection`, `onResync`). */
export const EVENT = "aw:event";
export const CONNECTION = "aw:connection";
export const RESYNC = "aw:resync";
/** WebView to Node: the diagnostics of the spike (Node version, SQLite, index count, latency). */
export const DIAG = "aw:diag";
export const DIAG_RESULT = "aw:diag-result";
/** Node to WebView: awd is listening and the host takes calls. */
export const READY = "aw:ready";

export interface CallMessage {
  id: number;
  method: string;
  args: unknown;
}

export interface ResultMessage {
  id: number;
  result: unknown;
}

const BYTES = "$bytes";

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

function fromBase64(text: string): Uint8Array {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Replaces each `Uint8Array` in a value with `{ $bytes: base64 }`. */
export function encode(value: unknown): unknown {
  if (value instanceof Uint8Array) return { [BYTES]: toBase64(value) };
  if (Array.isArray(value)) return value.map(encode);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]));
  }
  return value;
}

/** The reverse of `encode`. */
export function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (keys.length === 1 && keys[0] === BYTES && typeof record[BYTES] === "string") {
      return fromBase64(record[BYTES]);
    }
    return Object.fromEntries(keys.map((k) => [k, decode(record[k])]));
  }
  return value;
}
