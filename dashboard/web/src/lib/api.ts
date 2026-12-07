// The page key arrives once in the address (#key=...), is kept in this browser and stripped from the address.
const KEY_STORE = "foreman-page-key";

export function captureKey(): string {
  const hash = new URLSearchParams(location.hash.slice(1));
  const fromHash = hash.get("key");
  if (fromHash) {
    try { localStorage.setItem(KEY_STORE, fromHash); } catch {}
    hash.delete("key");
    const rest = hash.toString();
    history.replaceState(null, "", `${location.pathname}${location.search}${rest ? `#${rest}` : ""}`);
    return fromHash;
  }
  try { return localStorage.getItem(KEY_STORE) ?? ""; } catch { return ""; }
}

let pageKey = "";
let onLocked: () => void = () => {};
export function setKey(key: string) { pageKey = key; }
export function getKey() { return pageKey; }
export function onUnauthorized(fn: () => void) { onLocked = fn; }

export async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(path, { cache: "no-store", ...init, headers: { "x-foreman-key": pageKey, ...(init.headers ?? {}) } });
  if (response.status === 401) onLocked();
  return response;
}

export async function getJson<T = any>(path: string): Promise<{ status: number; json: T | null }> {
  try {
    const response = await api(path);
    const json = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch {
    return { status: 0, json: null };
  }
}

export async function postJson<T = any>(path: string, body: unknown): Promise<{ status: number; json: T & Record<string, any> }> {
  try {
    const response = await api(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const json = await response.json().catch(() => ({}));
    return { status: response.status, json };
  } catch {
    return { status: 0, json: {} as any };
  }
}
