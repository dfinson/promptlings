import * as React from "react";
import { getJson, postJson } from "./api";
import { hm, parse, untilText } from "./format";
import { str } from "./utils";
import type { State } from "./model";

export type Panel =
  | { kind: "lane"; id: string }
  | { kind: "need"; lane: string }
  | { kind: "file"; key: string }
  | { kind: "cr"; repo: string; num: string }
  | null;

export type Toast = { id: number; text: string; tone: "ok" | "error" };

type Ctx = {
  s: State | null;
  offline: boolean;
  spend: any;
  reload: () => void;
  toast: (text: string, tone?: "ok" | "error") => void;
  send: (body: Record<string, unknown>) => Promise<boolean>;
  chat: (body: { text: string; lane?: string; repo?: string }) => Promise<boolean>;
  // True when recorded, "changed" when the question moved on before the answer arrived, false otherwise.
  decide: (item: any, kind: string, revision: unknown, attempt: unknown, answer: string, note: string | null, escalation?: number) => Promise<boolean | "changed">;
  defer: (item: any, minutes: number) => Promise<boolean>;
  panel: Panel;
  open: (p: Panel) => void;
  go: (route: string) => void;
};

export const AppCtx = React.createContext<Ctx>(null as any);
export const useApp = () => React.useContext(AppCtx);

export function remembered<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    return v && allowed.includes(v) ? v : fallback;
  } catch {
    return fallback;
  }
}
export function remember(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch {}
}

// The words a request's answer earns, shared by every button that sends one.
export function requestToast(status: number, json: any): [string, "ok" | "error"] {
  if (status === 200) {
    if (json?.repeated) return ["Already queued", "ok"];
    if (json?.foreman === false || json?.foreman?.online === false) return ["Queued; Foreman takes it when its session runs again", "ok"];
    return ["Queued for Foreman", "ok"];
  }
  if (status === 429) {
    const at = parse(json?.retryAt);
    return [`Sent moments ago. Try again at ${at ? hm(new Date(at)) : "a moment"}`, "error"];
  }
  if (status === 0) return ["Could not reach the dashboard", "error"];
  return [str(json?.error) || "The dashboard refused the request.", "error"];
}

export function useProvider(go: (r: string) => void, panel: Panel, setPanel: (p: Panel) => void) {
  const [s, setS] = React.useState<State | null>(null);
  const [offline, setOffline] = React.useState(false);
  const [spend, setSpend] = React.useState<any>(null);
  const [toasts, setToasts] = React.useState<Toast[]>([]);
  const seq = React.useRef(0);

  const toast = React.useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const reload = React.useCallback(async () => {
    const r = await getJson<State>("/api/state");
    if (r.status === 200 && r.json) {
      setS(r.json);
      setOffline(false);
    } else if (r.status === 0) setOffline(true);
    const sp = await getJson("/api/spend");
    if (sp.status === 200) setSpend(sp.json);
  }, []);

  const send = React.useCallback(async (body: Record<string, unknown>) => {
    const { status, json } = await postJson("/api/request", body);
    const [text, tone] = requestToast(status, json);
    toast(text, tone);
    if (status === 200) reload();
    return status === 200;
  }, [toast, reload]);

  // The message itself appears in the thread, so only a failure earns a toast.
  const chat = React.useCallback(async (body: { text: string; lane?: string; repo?: string }) => {
    const { status, json } = await postJson("/api/chat", body);
    if (status === 200) { reload(); return true; }
    if (status !== 401) toast(status === 0 ? "Could not reach the dashboard" : str(json?.error) || "The dashboard refused the message.", "error");
    return false;
  }, [toast, reload]);

  const decide = React.useCallback(async (item: any, kind: string, revision: unknown, attempt: unknown, answer: string, note: string | null, escalation?: number) => {
    const { status, json } = await postJson("/api/decide", { lane: item.lane, kind, revision, attempt, escalation, answer, note });
    if (status === 200) {
      toast(json?.repeat ? "Already recorded" : `Recorded: ${answer}`);
      reload();
      return true;
    }
    reload();
    if (status === 409) return "changed" as const;
    if (status === 0) toast("Could not reach the dashboard", "error");
    else if (status !== 401) toast(str(json?.error) || "The dashboard refused the answer.", "error");
    return false;
  }, [toast, reload]);

  const defer = React.useCallback(async (item: any, minutes: number) => {
    const { status, json } = await postJson("/api/defer", item.needKey ? { need: item.needKey, minutes } : { lane: item.lane, minutes });
    if (status === 200) {
      toast(minutes ? `Deferred until ${untilText(new Date(Date.now() + minutes * 60000).toISOString())}. Nothing was sent.` : "Back in the Inbox.");
      reload();
      return true;
    }
    toast(status === 0 ? "Could not reach the dashboard" : str(json?.error) || "The dashboard refused the defer.", "error");
    return false;
  }, [toast, reload]);

  const value: Ctx = { s, offline, spend, reload, toast, send, chat, decide, defer, panel, open: setPanel, go };
  return { value, toasts, setOffline, reload };
}
