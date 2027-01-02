## Context

The engine (Syncthing v2.1.7) has one reconnect interval for direct connections (`reconnectionIntervalS`) and one for relays (`relayReconnectIntervalM`, in minutes). AW sets only the first one.

A dial through a relay fails in these cases:

1. The relay does not run at the time of the dial, for example during its restart. The engine dials at once after a lost connection, so this dial fails. After 3 such dials in 2 minutes, it makes none.
2. The relay refuses a session with "already connected". `session.AddConnection` of the relay server sends the second connection to a channel with no buffer and does not wait. When the 2 devices join at almost the same time, the relay can refuse the second one. This is an error in the relay server.

After the failed dial, the engine does not dial this address again before the interval ends.

## Goals / Non-Goals

**Goals:**
- A failed dial through a relay causes a gap of about 1 to 2 minutes, not 10.
- The same behavior on computers and on the phone.

**Non-Goals:**
- A correction of the relay server.
- A different interval for an own relay and for the Syncthing relays.

## Decisions

1. **The value is 1 minute, at all times.** It is the smallest value above 0 of this option, and it is equal to the normal interval of direct connections on computers (60 s). The value 0 makes the engine dial every 5 s without end.
   - Alternative: 1 minute for the first 10 minutes, then 10 minutes. The option is global for all devices, so AW must change it at each connect and disconnect. This adds code and saves only small requests.
   - Alternative: 1 minute only for an own relay. The gap stays for people who use the Syncthing relays.
2. **AW sets the option in the config step after each engine start,** with `reconnectionIntervalS`. An installed device gets it at the next start. No migration is necessary.
3. **The e2e test keeps the relay stopped for 20 s.** The engine makes at most 3 forced dials to a device in 2 minutes. So after the lost connection, a computer makes a dial that fails, or no dial. In both cases the next dial comes after the interval.

## Risks / Trade-offs

- [More requests to the Syncthing relays] → Each request is small, and the engine stops when the device is connected.
- [A new dial can get the refusal again] → The next dial comes after 1 minute.
