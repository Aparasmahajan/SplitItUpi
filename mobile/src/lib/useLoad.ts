import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { api, messageOf } from "./api";

/** Loads `path` and refreshes it each time the screen comes back into view. */
export function useLoad<T>(path: string | null) {
  const [state, setState] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path: null, data: null, error: null,
  });
  const latest = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const request = ++latest.current;
    try {
      const data = await api<T>("GET", path);
      if (request === latest.current) setState({ path, data, error: null });
    } catch (e) {
      if (request === latest.current) {
        setState((s) => ({ path, data: s.path === path ? s.data : null, error: messageOf(e) }));
      }
    }
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        latest.current++;
      };
    }, [reload]),
  );

  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}
