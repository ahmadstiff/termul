import { useEffect, useState } from "react";

import { errorMessage } from "@/chain";

type LoadState<T> = { data?: T; loaded: boolean; loading: boolean; error?: string };

/** Run `load` when `deps` change or on reload(); keeps the last data while reloading. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<LoadState<T>>({ loaded: false, loading: true });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    // Through a promise, so a synchronous throw (no provider key) becomes an error state too.
    Promise.resolve()
      .then(load)
      .then(
        (data) => live && setState({ data, loaded: true, loading: false }),
        (e) => live && setState((s) => ({ ...s, loading: false, error: errorMessage(e) })),
      );
    return () => {
      live = false;
    };
  }, [...deps, nonce]);

  return { ...state, reload: () => setNonce((n) => n + 1) };
}
