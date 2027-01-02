// The check of a selected Orca (openspec orca-always-in-runs-in, spec desktop-app "Check of a
// selected Orca"): "Runs in" always shows Orca, so the app reads the session-hosts route again when
// a person selects it. The task form and the topic dialog use the same check.
import { useRef, useState } from "react";
import { orcaProblem } from "./agent-session-model.ts";
import { errorText } from "./bridge.ts";
import { useSessionHosts } from "./queries.ts";

/**
 * The check of one form. `scope` is the project of the form: the state of another project does not
 * show. A newer `check()` or `clear()` cancels the result of an older check.
 */
export function useOrcaCheck(ws: string, scope: string | null = null) {
  const hosts = useSessionHosts(ws);
  const newest = useRef(0);
  const [state, setState] = useState<{
    scope: string | null;
    checking: boolean;
    passed: boolean;
    problem: string | null;
  }>({ scope, checking: false, passed: false, problem: null });
  const current = state.scope === scope;
  return {
    checking: current && state.checking,
    /** The last check found Orca: a later update of the health does not change the selection. */
    passed: current && state.passed,
    /** The cause of the last check that failed, or null. */
    problem: current ? state.problem : null,
    clear: () => {
      newest.current += 1;
      setState({ scope, checking: false, passed: false, problem: null });
    },
    /** Checks Orca on `device`, and calls `onMissing` when a new session cannot run in it. */
    check: async (device: string, projectDevices: readonly string[], onMissing: () => void) => {
      const id = ++newest.current;
      setState({ scope, checking: true, passed: false, problem: null });
      const reply = await hosts.refetch();
      if (id !== newest.current) return;
      const problem =
        reply.isError || !reply.data
          ? `Orca is not available on ${device}: ${errorText(reply.error)}`
          : orcaProblem(reply.data, device, projectDevices);
      if (problem !== null) onMissing();
      setState({ scope, checking: false, passed: problem === null, problem });
    },
  };
}

export type OrcaCheck = ReturnType<typeof useOrcaCheck>;
