// Signed device records (docs/architecture.md 4.1.3; openspec add-identity-and-pairing, design
// decision 6). The signature covers the record as written in the YAML file, without `signature`.
import { ed25519 } from "@noble/curves/ed25519.js";
import { canonicalJson, concatBytes, fromBase64, toBase64, utf8 } from "./encoding.ts";

/** The domain prefix of a record signature. */
export const RECORD_DOMAIN = "aw-device-record-v1\n";

/** The domain prefix of a routes file signature (openspec sync-relay-discovery). */
export const ROUTES_DOMAIN = "aw-device-routes-v1\n";

function signedBytes(record: Record<string, unknown>, domain = RECORD_DOMAIN): Uint8Array {
  const rest = Object.fromEntries(Object.entries(record).filter(([key]) => key !== "signature"));
  return concatBytes(utf8(domain), utf8(canonicalJson(rest)));
}

/**
 * Signs a device record with the master secret. Give each field explicitly: the signature covers
 * the fields as written. Returns the record with its `signature`.
 */
export function signRecord<T extends Record<string, unknown>>(
  record: T,
  masterSecret: Uint8Array,
): T & { signature: string } {
  const signature = toBase64(ed25519.sign(signedBytes(record), masterSecret));
  return { ...record, signature };
}

/**
 * True when a raw record (the parsed YAML value, not the schema value) has a valid master-key
 * signature.
 */
export function verifyRecord(raw: unknown, masterPublic: Uint8Array): boolean {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
  const record = raw as Record<string, unknown>;
  if (typeof record.signature !== "string") return false;
  try {
    return ed25519.verify(fromBase64(record.signature), signedBytes(record), masterPublic);
  } catch {
    return false;
  }
}

/**
 * Signs a routes file (`tasks/devices/<device>/routes.yaml`) with the Ed25519 secret of the device
 * key. Give each field explicitly: the signature covers the fields as written.
 */
export function signRoutes<T extends Record<string, unknown>>(
  routes: T,
  deviceSecret: Uint8Array,
): T & { signature: string } {
  const signature = toBase64(ed25519.sign(signedBytes(routes, ROUTES_DOMAIN), deviceSecret));
  return { ...routes, signature };
}

/**
 * True when a raw routes file (the parsed YAML value) has a valid signature of the device key, the
 * ed25519 key of the device record.
 */
export function verifyRoutes(raw: unknown, devicePublic: Uint8Array): boolean {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return false;
  const routes = raw as Record<string, unknown>;
  if (typeof routes.signature !== "string") return false;
  try {
    return ed25519.verify(
      fromBase64(routes.signature),
      signedBytes(routes, ROUTES_DOMAIN),
      devicePublic,
    );
  } catch {
    return false;
  }
}
