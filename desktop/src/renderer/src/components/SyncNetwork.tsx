// The Relay and Discovery choices of this device for the current workspace (openspec
// sync-relay-discovery): the 2 rows of the Devices page and their dialogs, with the steps to run an
// own relay or discovery server with Docker. The token of an own relay stays in the Token field and
// in the command example. It is never logged and never in a URL.
import ContentCopy from "@mui/icons-material/ContentCopyOutlined";
import ExpandLess from "@mui/icons-material/ExpandLessOutlined";
import ExpandMore from "@mui/icons-material/ExpandMoreOutlined";
import {
  Alert,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import type { NetworkChoice, SyncNetworkInput, SyncNetworkView } from "../../../shared/channels.ts";
import { errorText } from "../bridge.ts";
import { useSetSyncNetwork, useSyncNetwork } from "../setup-queries.ts";
import { PropertyRow, Section } from "./common.tsx";

export const RELAY_TEXT: Record<NetworkChoice, string> = {
  none: "None",
  syncthing: "Syncthing relays",
  own: "Own relay",
};

export const DISCOVERY_TEXT: Record<NetworkChoice, string> = {
  none: "None",
  syncthing: "Syncthing discovery",
  own: "Own discovery server",
};

const SAME_NETWORK = "Only devices on the same network sync.";

const PRIVACY_TEXT =
  "Your devices encrypt all traffic end to end and check each other's device id. A relay or a discovery server never sees file contents. It sees device ids, IP addresses and the traffic volume.";

const SERVER_STEP =
  "Use any server with a public IP address or DNS name, for example 203.0.113.10 or relay.example.com.";

/** A new relay token: 32 random bytes, base64url with no padding (43 characters). */
export function newRelayToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let text = "";
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** The `docker run` command of the own relay, with the token of the Token field. */
export function relayCommand(token: string): string {
  return [
    "docker run -d --name aw-relay --restart unless-stopped \\",
    "  -p 22067:22067 -v aw-relay:/var/strelaysrv \\",
    '  syncthing/relaysrv:2.1.7 -pools="" \\',
    `  -token=${token || "<your token>"}`,
  ].join("\n");
}

export const DISCOVERY_COMMAND = [
  "docker run -d --name aw-discovery --restart unless-stopped \\",
  "  -p 8443:8443 -v aw-discovery:/var/stdiscosrv \\",
  "  syncthing/discosrv:2.1.7",
].join("\n");

const mono = { fontFamily: "var(--aw-font-mono)", wordBreak: "break-all" } as const;

function Code({ children }: { children: ReactNode }) {
  return (
    <Box
      component="code"
      sx={{ fontFamily: "var(--aw-font-mono)", fontSize: "0.92em", overflowWrap: "anywhere" }}
    >
      {children}
    </Box>
  );
}

/** The value of a row: the choice, the address of an own server in mono, and "Change". */
function ChoiceValue(props: { text: string; address: string | null; onChange: () => void }) {
  return (
    <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        {props.text}
        {props.address && (
          <>
            {" · "}
            <Box component="span" sx={mono}>
              {props.address}
            </Box>
          </>
        )}
      </Box>
      {/* -4 px above and below: the row stays near the 36 px of a list row (docs/design.md 3). */}
      <Button variant="outlined" onClick={props.onChange} sx={{ my: -1, flexShrink: 0 }}>
        Change
      </Button>
    </Box>
  );
}

/** The Relay and Discovery rows of this device for the workspace `ws`. */
export function NetworkRows({ ws }: { ws: string }) {
  const network = useSyncNetwork(ws);
  const [open, setOpen] = useState<"relay" | "discovery" | null>(null);
  const [applied, setApplied] = useState<SyncNetworkView["applied"]>(undefined);
  const data = network.data;
  const saved = (reply: SyncNetworkView) => {
    setApplied(reply.applied);
    setOpen(null);
  };
  return (
    <Section title="Network of this device">
      {/* The Change button stays near the choice on a wide window. */}
      <Box sx={{ maxWidth: 720 }}>
        {network.isError && <Alert severity="error">{errorText(network.error)}</Alert>}
        {data && (
          <>
            <PropertyRow label="Relay">
              <ChoiceValue
                text={RELAY_TEXT[data.relay.choice]}
                address={data.relay.choice === "own" ? data.relay.address : null}
                onChange={() => setOpen("relay")}
              />
            </PropertyRow>
            {data.relay.choice !== "none" && (
              // The relay routes of this engine now (routes.yaml), with no token.
              <PropertyRow label="Relay state">
                {data.routes.length === 0 ? (
                  "Not listening yet"
                ) : (
                  <Stack spacing={0.5}>
                    {data.routes.map((r) => (
                      <span key={r.address}>
                        Listening:{" "}
                        <Box component="span" sx={mono}>
                          {r.address}
                        </Box>
                      </span>
                    ))}
                  </Stack>
                )}
              </PropertyRow>
            )}
            <PropertyRow label="Discovery">
              <ChoiceValue
                text={DISCOVERY_TEXT[data.discovery.choice]}
                address={data.discovery.choice === "own" ? data.discovery.address : null}
                onChange={() => setOpen("discovery")}
              />
            </PropertyRow>
            <Stack spacing={2} sx={{ mt: 1 }}>
              {data.relay.choice === "none" && data.discovery.choice === "none" && (
                <Typography variant="body2" color="text.secondary">
                  {SAME_NETWORK}
                </Typography>
              )}
              {data.env_override && (
                <Alert severity="info">
                  AW_SYNC_COMMUNITY=off: this device uses no Syncthing server.
                </Alert>
              )}
              {applied === "next_start" && (
                <Alert severity="info">The sync engine gets the change at its next start.</Alert>
              )}
            </Stack>
          </>
        )}
      </Box>
      {data && open === "relay" && (
        <RelayDialog ws={ws} view={data} onClose={() => setOpen(null)} onSaved={saved} />
      )}
      {data && open === "discovery" && (
        <DiscoveryDialog ws={ws} view={data} onClose={() => setOpen(null)} onSaved={saved} />
      )}
    </Section>
  );
}

type Option = { value: NetworkChoice; label: string; text: string };

/** The parts that both dialogs have: the 3 choices, the privacy text, the steps and Save. */
function NetworkDialog(props: {
  title: string;
  options: Option[];
  choice: NetworkChoice;
  onChoice: (choice: NetworkChoice) => void;
  /** The fields of the own server. */
  fields: ReactNode;
  stepsTitle: string;
  steps: ReactNode[];
  error: unknown;
  canSave: boolean;
  pending: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  const [steps, setSteps] = useState(false);
  const id = `network-${props.title.toLowerCase()}`;
  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" aria-labelledby={`${id}-title`}>
      <DialogTitle id={`${id}-title`}>{props.title}</DialogTitle>
      <DialogContent>
        <Stack spacing={3}>
          <RadioGroup
            aria-labelledby={`${id}-title`}
            value={props.choice}
            onChange={(e) => props.onChoice(e.target.value as NetworkChoice)}
          >
            {props.options.map((o) => (
              <FormControlLabel
                key={o.value}
                value={o.value}
                control={<Radio />}
                disabled={props.pending}
                sx={{ alignItems: "flex-start", "& .MuiRadio-root": { mt: -0.5 } }}
                label={
                  <Box sx={{ py: 0.5 }}>
                    <Typography variant="body1">{o.label}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {o.text}
                    </Typography>
                  </Box>
                }
              />
            ))}
          </RadioGroup>
          {props.choice === "own" && props.fields}
          {props.error !== null && <Alert severity="error">{errorText(props.error)}</Alert>}
          <Typography variant="body2" color="text.secondary">
            {PRIVACY_TEXT}
          </Typography>
          <Box>
            <Button
              aria-expanded={steps}
              onClick={() => setSteps((v) => !v)}
              startIcon={steps ? <ExpandLess /> : <ExpandMore />}
            >
              {props.stepsTitle}
            </Button>
            <Collapse in={steps} unmountOnExit>
              <Box
                component="ol"
                aria-label={props.stepsTitle}
                sx={{ m: 0, mt: 2, pl: 5, "& > li": { mb: 2, typography: "body2" } }}
              >
                {props.steps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </Box>
            </Collapse>
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancel</Button>
        <Button
          variant="contained"
          disabled={!props.canSave || props.pending}
          onClick={props.onSave}
        >
          Save
        </Button>
      </DialogActions>
    </Dialog>
  );
}

/** A command in a code block with a copy button. */
function Command({ text, label }: { text: string; label: string }) {
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: "flex-start", mt: 1 }}>
      {/* One line of the command stays one line: a narrow dialog scrolls it. */}
      <Typography
        component="pre"
        variant="body2"
        aria-label={label}
        sx={{
          flex: 1,
          minWidth: 0,
          m: 0,
          p: 2,
          fontFamily: "var(--aw-font-mono)",
          bgcolor: "aw.raised",
          border: 1,
          borderColor: "divider",
          borderRadius: 1,
          overflowX: "auto",
          whiteSpace: "pre",
        }}
      >
        {text}
      </Typography>
      <Tooltip title="Copy the command">
        <IconButton
          aria-label="Copy the command"
          onClick={() => void navigator.clipboard?.writeText(text)}
        >
          <ContentCopy fontSize="small" />
        </IconButton>
      </Tooltip>
    </Stack>
  );
}

const RELAY_OPTIONS: Option[] = [
  { value: "none", label: RELAY_TEXT.none, text: SAME_NETWORK },
  {
    value: "syncthing",
    label: RELAY_TEXT.syncthing,
    text: "Public relays of the Syncthing project.",
  },
  { value: "own", label: RELAY_TEXT.own, text: "A relay server that you run." },
];

export function RelayDialog(props: {
  ws: string;
  view: SyncNetworkView;
  onClose: () => void;
  onSaved: (reply: SyncNetworkView) => void;
}) {
  const stored = props.view.relay.token_set;
  const [choice, setChoice] = useState<NetworkChoice>(props.view.relay.choice);
  const [address, setAddress] = useState(props.view.relay.address ?? "");
  // A stored token stays when the field stays empty; else the dialog makes a new token.
  const [token, setToken] = useState(() => (stored ? "" : newRelayToken()));
  const set = useSetSyncNetwork(props.ws);
  const own = choice === "own";
  const save = () => {
    const relay: NonNullable<SyncNetworkInput["relay"]> = own
      ? { choice, address: address.trim(), ...(token ? { token } : {}) }
      : { choice };
    set.mutate({ relay }, { onSuccess: props.onSaved });
  };
  return (
    <NetworkDialog
      title="Relay"
      options={RELAY_OPTIONS}
      choice={choice}
      onChoice={setChoice}
      fields={
        <Stack spacing={3}>
          <TextField
            label="Address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="relay://203.0.113.10:22067/?id=…"
            spellCheck={false}
            autoComplete="off"
            slotProps={{ htmlInput: { sx: mono } }}
          />
          <TextField
            label="Token"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            spellCheck={false}
            autoComplete="off"
            slotProps={{
              htmlInput: { sx: mono },
              input: {
                endAdornment: (
                  <InputAdornment position="end">
                    <Button onClick={() => setToken(newRelayToken())} sx={{ flexShrink: 0 }}>
                      New token
                    </Button>
                  </InputAdornment>
                ),
              },
            }}
            {...(stored && !token
              ? { helperText: "A token is stored. Type a new token to replace it." }
              : {})}
          />
        </Stack>
      }
      stepsTitle="Run your own relay"
      steps={[
        `${SERVER_STEP} It can also run the discovery server.`,
        "Open TCP port 22067 on the server.",
        <>
          Run this command on the server:
          <Command text={relayCommand(token)} label="Relay command" />
        </>,
        <>
          Run <Code>docker logs aw-relay</Code>. Copy the relay id from the line{" "}
          <Code>URI: relay://0.0.0.0:22067/?id=…</Code>.
        </>,
        <>
          Type <Code>relay://&lt;server address&gt;:22067/?id=&lt;relay id&gt;</Code> as the Address
          and the same token as the Token, on each computer.
        </>,
      ]}
      error={set.isError ? set.error : null}
      canSave={!own || (address.trim() !== "" && (token !== "" || stored))}
      pending={set.isPending}
      onSave={save}
      onClose={props.onClose}
    />
  );
}

const DISCOVERY_OPTIONS: Option[] = [
  {
    value: "none",
    label: DISCOVERY_TEXT.none,
    text: "Devices find each other only on the same network.",
  },
  {
    value: "syncthing",
    label: DISCOVERY_TEXT.syncthing,
    text: "Public discovery servers of the Syncthing project.",
  },
  { value: "own", label: DISCOVERY_TEXT.own, text: "A discovery server that you run." },
];

export function DiscoveryDialog(props: {
  ws: string;
  view: SyncNetworkView;
  onClose: () => void;
  onSaved: (reply: SyncNetworkView) => void;
}) {
  const [choice, setChoice] = useState<NetworkChoice>(props.view.discovery.choice);
  const [address, setAddress] = useState(props.view.discovery.address ?? "");
  const set = useSetSyncNetwork(props.ws);
  const own = choice === "own";
  const save = () => {
    const discovery: NonNullable<SyncNetworkInput["discovery"]> = own
      ? { choice, address: address.trim() }
      : { choice };
    set.mutate({ discovery }, { onSuccess: props.onSaved });
  };
  return (
    <NetworkDialog
      title="Discovery"
      options={DISCOVERY_OPTIONS}
      choice={choice}
      onChoice={setChoice}
      fields={
        <TextField
          label="Address"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="https://203.0.113.10:8443/?id=…"
          spellCheck={false}
          autoComplete="off"
          slotProps={{ htmlInput: { sx: mono } }}
        />
      }
      stepsTitle="Run your own discovery server"
      steps={[
        `${SERVER_STEP} It can also run the relay.`,
        "Open TCP port 8443 on the server.",
        <>
          Run this command on the server:
          <Command text={DISCOVERY_COMMAND} label="Discovery command" />
        </>,
        <>
          Run <Code>docker logs aw-discovery</Code>. Copy the device id from the line{" "}
          <Code>Loaded certificate keypair deviceId=…</Code>.
        </>,
        <>
          Type <Code>https://&lt;server address&gt;:8443/?id=&lt;device id&gt;</Code> as the Address
          on each device.
        </>,
      ]}
      error={set.isError ? set.error : null}
      canSave={!own || address.trim() !== ""}
      pending={set.isPending}
      onSave={save}
      onClose={props.onClose}
    />
  );
}
