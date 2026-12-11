import { useMemo, useSyncExternalStore } from "react";

// Views live in the URL hash: #/, #/grant/<id>, #/create.

export type Route = { view: "list" } | { view: "grant"; id: string } | { view: "create" };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "");
  const grant = /^\/grant\/([0-9a-fA-F]+)$/.exec(path);
  if (grant) return { view: "grant", id: grant[1]!.toLowerCase() };
  if (path === "/create") return { view: "create" };
  return { view: "list" };
}

export const routes = {
  list: "#/",
  create: "#/create",
  grant: (id: string) => `#/grant/${id}`,
};

export const go = (href: string) => {
  window.location.hash = href;
};

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return useMemo(() => parseRoute(hash), [hash]);
}
