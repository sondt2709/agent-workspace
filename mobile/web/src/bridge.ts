// The `window.aw` bridge of the phone (openspec spike-capacitor-mobile): each call goes on the
// Capacitor-NodeJS channel to the Node host, which runs the call routing of `@aw/app-ui/calls`.
import type { AwBridge, CallResult, ConnectionState, StreamMessage } from "@aw/app-ui/channels";
import { NodeJS } from "capacitor-nodejs";
import {
  CALL,
  CONNECTION,
  decode,
  DIAG,
  DIAG_RESULT,
  encode,
  EVENT,
  READY,
  RESULT,
  RESYNC,
  type ResultMessage,
} from "../../node/src/protocol.ts";

type Listener<T> = (value: T) => void;

function listeners<T>() {
  const set = new Set<Listener<T>>();
  return {
    emit: (value: T) => set.forEach((l) => l(value)),
    add: (l: Listener<T>) => {
      set.add(l);
      return () => {
        set.delete(l);
      };
    },
  };
}

export interface PhoneBridge extends AwBridge {
  /** The diagnostics of the Node host (spike evidence). */
  diagnostics(): Promise<unknown>;
  /** The time from the start of the page to the first answer of awd, in ms. */
  readonly readyMs: Promise<number>;
}

export function createPhoneBridge(openUrl: (url: string) => void): PhoneBridge {
  const pending = new Map<number, (result: CallResult<unknown>) => void>();
  const events = listeners<StreamMessage>();
  const connection = listeners<ConnectionState>();
  const resync = listeners<undefined>();
  let next = 1;
  let markReady: (ms: number) => void = () => undefined;
  const readyMs = new Promise<number>((resolve) => (markReady = resolve));
  // Calls wait until awd listens: Node sends READY after the start of awd.
  const ready = readyMs.then(() => undefined);

  void NodeJS.addListener(RESULT, ({ args }) => {
    const message = args[0] as ResultMessage;
    pending.get(message.id)?.(decode(message.result) as CallResult<unknown>);
    pending.delete(message.id);
  });
  void NodeJS.addListener(EVENT, ({ args }) => events.emit(args[0] as StreamMessage));
  void NodeJS.addListener(CONNECTION, ({ args }) => connection.emit(args[0] as ConnectionState));
  void NodeJS.addListener(RESYNC, () => resync.emit(undefined));
  void NodeJS.addListener(READY, () => markReady(performance.now()));
  void NodeJS.addListener("aw:fatal", ({ args }) => {
    console.error("The Node host failed", args[0]);
  });

  async function send(eventName: string, payload: unknown) {
    await ready;
    await NodeJS.send({ eventName, args: [payload] });
  }

  return {
    os: "android",
    readyMs,
    call(method, args) {
      // Node has no browser: the WebView opens a link in the system browser.
      if (method === "openExternal") {
        openUrl((args as { url: string }).url);
        return Promise.resolve({ ok: true, value: { opened: true } }) as never;
      }
      const id = next++;
      return new Promise((resolve) => {
        pending.set(id, resolve as (result: CallResult<unknown>) => void);
        void send(CALL, { id, method, args: encode(args) });
      });
    },
    onEvent: events.add,
    onConnection: connection.add,
    onResync: (l) => resync.add(() => l()),
    // The phone has no app menu and no Tray: no command.
    onCommand: () => () => undefined,
    diagnostics() {
      const id = next++;
      return new Promise((resolve) => {
        void NodeJS.addListener(DIAG_RESULT, ({ args }) => {
          const reply = args[0] as { id: number };
          if (reply.id === id) resolve(reply);
        });
        void send(DIAG, { id });
      });
    },
  };
}
