// The Relay and Discovery choices of a device and the routes file (openspec sync-relay-discovery).
// The choices stay on the device: `config.yaml` on a computer, a private file on the phone. The
// routes file `tasks/devices/<device>/routes.yaml` syncs: each computer signs it with its device key.
import { z } from "zod";
import { deviceSlug, isoTime } from "./common.ts";

/** A choice: no server, the Syncthing servers (hard-coded), or an own server. */
export const networkChoice = z.enum(["none", "syncthing", "own"]);
export type NetworkChoiceValue = z.infer<typeof networkChoice>;

/** A Syncthing device id: 8 groups of 7 base32 characters. */
const syncId = "[A-Z2-7]{7}(?:-[A-Z2-7]{7}){7}";
/** A host name, an IPv4 address or an IPv6 address in brackets. */
const host = "(?:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?|\\[[0-9A-Fa-f:.]{2,45}\\])";
const port = "(?:[1-9][0-9]{0,4})";

/** The address of an own relay with no token: `relay://host:port/?id=<relay id>`. */
export const relayAddress = z
  .string()
  .regex(new RegExp(`^relay://${host}:${port}/\\?id=${syncId}$`), {
    message: "Type the relay address as relay://<host>:<port>/?id=<relay id>",
  });

/** The address of an own discovery server: `https://host:port/`, with an optional `?id=<server id>`. */
export const discoveryAddress = z
  .string()
  .regex(new RegExp(`^https://${host}:${port}/(?:\\?id=${syncId})?$`), {
    message: "Type the discovery address as https://<host>:<port>/?id=<server id>",
  });

/** The token of an own relay: the value of `-token` of the relay server. */
export const relayToken = z.string().regex(/^[A-Za-z0-9._~-]{8,256}$/, {
  message: "The token has 8 to 256 characters: letters, digits and . _ ~ -",
});

/** A relay route of a computer: where its engine listens now, with no token. */
export const relayRouteV1 = z.looseObject({
  kind: z.enum(["syncthing", "own"]),
  address: relayAddress,
});

/** `tasks/devices/<device>/routes.yaml`: the relay routes of a computer, signed with its device key. */
export const deviceRoutesV1 = z.looseObject({
  kind: z.literal("device-routes"),
  schema: z.literal(1),
  slug: deviceSlug,
  /** A reader accepts only the highest sequence number with a valid signature. */
  seq: z.int().min(1),
  relays: z.array(relayRouteV1).max(16),
  updated_at: isoTime,
  /** The device-key signature (Ed25519, base64) over the file as written (`@aw/identity`). */
  signature: z.base64(),
});
export type DeviceRoutesDocument = z.infer<typeof deviceRoutesV1>;
