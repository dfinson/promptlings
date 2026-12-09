import * as React from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, Loader2, Pencil, Search, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Empty, Input, Textarea } from "@/components/ui/misc";
import { Sheet, SheetContent } from "@/components/ui/sheet";

const STAGES = ["story", "visual", "evidence", "motion", "audio", "delivery"] as const;
type Stage = (typeof STAGES)[number];
const FIELD_STAGES: Stage[] = ["audio", "delivery"];
const STEPS = [...STAGES, "summary"] as const;
const MAX_CHOICES = 8;

const LABEL: Record<Stage, string> = { story: "Story", visual: "Visual direction", evidence: "Evidence", motion: "Motion", audio: "Audio", delivery: "Delivery" };
const QUESTION: Record<Stage, string> = {
  story: "How should the story unfold?",
  visual: "How should the film look?",
  evidence: "How should the evidence be shown?",
  motion: "How should it move?",
  audio: "How should it sound?",
  delivery: "How will people watch it?",
};
const LIBRARY_NOUN: Record<Stage, string> = { story: "story", visual: "visual", evidence: "evidence", motion: "motion", audio: "audio", delivery: "delivery" };
const KIND_WORDS: Record<string, string> = {
  template: "Template", skill: "Creative skill", brandkit: "Brand kit", "design-system": "Design system",
  component: "Component", technique: "Technique",
};
const SOURCE_WORDS: Record<string, string> = {
  user: "You chose", delegated: "Left to the agent", remembered: "Remembered from your preferences",
  request: "From your request", subject: "Found in the subject",
};

type Example =
  | { type: "demo"; path: string; still?: string | null }
  | { type: "still"; path: string }
  | { type: "palette"; style: Record<string, string>; palette: string[] }
  | { type: "swatches"; swatches: string[] }
  | { type: "script"; text: string };
type Item = {
  id: string; kind: string; source?: string; name: string; description?: string; category?: string; tags?: string[]; stages?: string[];
  field?: string; needsText?: boolean; needsTrack?: boolean; license?: string; use?: string; version?: string; example?: Example | null;
  format?: string; conflicts?: { rule: string; side: number }[];
};
type Option = { id: string; reason?: string; recommended?: boolean; item: Item | null };
type Measured = { path?: string; seconds?: number; lufs?: number; truePeak?: number };
type FieldValue = { source: string; id?: string; value?: string; measured?: Measured };
type StageState = { settled?: boolean; source?: string; value?: string; choices?: string[]; custom?: string; fields?: Record<string, FieldValue>; unavailable?: string[] };
type WizardState = { version: 1; launch: string; step: number; stages: Record<Stage, StageState> };
type Preference = { stage: string; field?: string; value?: string; source: string; from?: string };
type Session = {
  film: { title?: string } & Record<string, unknown>;
  context: { intent?: string; audience?: string; preferences: Preference[] } & Record<string, unknown>;
  stages: Record<Stage, { status: string; value: string | null; source: string | null; options: Option[] }>;
  fields: Record<"audio" | "delivery", { name: string; label: string; options: Item[] }[]>;
  conflicts: { name: string; reason: string }[];
  state: WizardState;
  revision: number;
  assets: string;
  library: { commit: string; catalogVersion?: string };
};

async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((data as { error?: string }).error ?? `Request failed (${res.status})`), { status: res.status });
  return data as T;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Plays a demo page by posting its timeline position while the frame is on screen, looping 0 to 8 seconds.
function DemoFrame({ src, title }: { src: string; title: string }) {
  const box = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = React.useState(0.25);
  const [visible, setVisible] = React.useState(false);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const resize = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / 1280));
    const seen = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.2 });
    resize.observe(el);
    seen.observe(el);
    return () => { resize.disconnect(); seen.disconnect(); };
  }, []);
  React.useEffect(() => {
    if (!visible) return;
    const post = (time: number) => frame.current?.contentWindow?.postMessage({ type: "motion-demo:seek", time }, "*");
    if (reducedMotion()) {
      const hold = window.setInterval(() => post(4), 1000);
      return () => window.clearInterval(hold);
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      post(((now - start) / 1000) % 8);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [visible]);
  return (
    <div ref={box} className="relative aspect-video w-full overflow-hidden bg-black">
      <iframe
        ref={frame}
        src={src}
        title={`${title} example`}
        sandbox="allow-scripts"
        loading="lazy"
        tabIndex={-1}
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 origin-top-left border-0"
        style={{ width: 1280, height: 720, transform: `scale(${scale})` }}
      />
    </div>
  );
}

function ExampleView({ item, stage, assets }: { item: Item; stage: Stage; assets: string }) {
  const ex = item.example;
  if (!ex) {
    return (
      <div className="flex aspect-video w-full items-center justify-center bg-secondary/60 px-4 text-center text-sm text-muted-foreground">
        {item.category ?? item.kind}
      </div>
    );
  }
  if (ex.type === "demo") {
    const stillFirst = (stage === "visual" || stage === "story") && ex.still;
    if (stillFirst) return <img src={`${assets}lib/${ex.still}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
    const src = item.kind === "technique" ? `${assets}${ex.path}` : `${assets}lib/${ex.path}`;
    return <DemoFrame src={src} title={item.name} />;
  }
  if (ex.type === "still") return <img src={`${assets}lib/${ex.path}`} alt="" loading="lazy" className="aspect-video w-full bg-black object-cover" />;
  if (ex.type === "palette") {
    const s = ex.style ?? {};
    return (
      <div className="flex aspect-video w-full flex-col justify-between p-4" style={{ background: s.gradient || s.background, color: s.foreground }}>
        <div>
          <p className="text-lg font-semibold leading-tight" style={{ fontFamily: s.headingFont }}>Headline in this kit</p>
          <p className="mt-1 text-sm opacity-80" style={{ fontFamily: s.bodyFont }}>Body text and captions</p>
        </div>
        <div className="flex items-end justify-between gap-2">
          <span className="rounded px-2 py-1 text-xs font-medium" style={{ background: s.primary, color: s.onPrimary, borderRadius: s.radius }}>Action</span>
          <span className="flex gap-1">{(ex.palette ?? []).slice(0, 6).map((c) => <span key={c} className="size-4 rounded-sm border border-black/20" style={{ background: c }} />)}</span>
        </div>
      </div>
    );
  }
  if (ex.type === "swatches") {
    return (
      <div className="grid aspect-video w-full" style={{ gridTemplateColumns: `repeat(${Math.max(1, Math.min(ex.swatches.length, 8))}, 1fr)` }}>
        {ex.swatches.slice(0, 8).map((c, i) => <span key={`${c}-${i}`} style={{ background: c }} />)}
      </div>
    );
  }
  if (ex.type === "script") {
    return (
      <ol className="flex aspect-video w-full flex-col justify-center gap-1.5 bg-secondary/60 px-4 text-sm">
        {ex.text.split("|").map((beat, i) => (
          <li key={i} className="flex gap-2"><span className="tabular-nums text-muted-foreground">{i + 1}</span><span>{beat.trim()}</span></li>
        ))}
      </ol>
    );
  }
  return null;
}

function conflictReason(a: Item | undefined, b: Item | undefined, rules: Session["conflicts"]): string | null {
  if (!a || !b || a.id === b.id) return null;
  for (const x of a.conflicts ?? []) {
    if ((b.conflicts ?? []).some((y) => y.rule === x.rule && y.side !== x.side)) return rules.find((r) => r.name === x.rule)?.reason ?? x.rule;
  }
  return null;
}

function chosenIds(state: WizardState): string[] {
  const out: string[] = [];
  for (const stage of STAGES) {
    const s = state.stages[stage];
    if (!s || s.settled || s.source === "delegated") continue;
    out.push(...(s.choices ?? []));
    for (const f of Object.values(s.fields ?? {})) if (f.id && f.source !== "delegated") out.push(f.id);
  }
  return out;
}

function undecided(stage: Stage, s: StageState): boolean {
  if (!s || s.settled || s.source === "delegated" || s.custom) return false;
  if (stage === "audio") return false;
  if (stage === "delivery") return !Object.values(s.fields ?? {}).some((f) => f.source !== "delegated" && (f.id || f.value));
  return !(s.choices?.length);
}

function describe(stage: Stage, s: StageState, names: (id: string) => string, fields: Session["fields"]): string {
  if (s.settled) return s.value ?? "";
  if (s.source === "delegated") return "The agent decides";
  if (FIELD_STAGES.includes(stage)) {
    const parts = (fields[stage as "audio" | "delivery"] ?? []).map((f) => {
      const v = s.fields?.[f.name];
      if (!v) return stage === "audio" ? `${f.label}: left to the agent` : null;
      if (v.source === "delegated") return `${f.label}: left to the agent`;
      const label = v.id ? names(v.id) : null;
      return `${f.label}: ${label && v.value ? `${label}, ${v.value}` : v.value ?? label}`;
    }).filter(Boolean);
    return [s.custom, parts.join("; ")].filter(Boolean).join(". ");
  }
  return [(s.choices ?? []).map(names).join(" with "), s.custom].filter(Boolean).join(". ");
}

function sourceLine(stage: Stage, s: StageState, fields: Session["fields"]): string {
  if (s.settled || s.source === "delegated" || !FIELD_STAGES.includes(stage)) {
    const base = SOURCE_WORDS[s.source ?? (s.choices?.length || s.custom ? "user" : "")] ?? "";
    return s.custom && !s.settled && s.source !== "delegated" && s.choices?.length ? `${base}, with your words` : base;
  }
  const bySource = new Map<string, string[]>();
  for (const f of fields[stage as "audio" | "delivery"] ?? []) {
    const src = s.fields?.[f.name]?.source ?? "delegated";
    bySource.set(src, [...(bySource.get(src) ?? []), f.label.toLowerCase()]);
  }
  return [...bySource].map(([src, keys]) => `${keys.join(", ")}: ${(SOURCE_WORDS[src] ?? src).toLowerCase()}`).join("; ");
}

function formatSeconds(seconds?: number) {
  if (seconds === undefined) return "unknown length";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function App() {
  const [session, setSession] = React.useState<Session | null>(null);
  const [state, setState] = React.useState<WizardState | null>(null);
  const [known, setKnown] = React.useState<Record<string, Item>>({});
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [done, setDone] = React.useState<{ summary: { stage: string; text: string; source: string }[] } | null>(null);
  const [completeError, setCompleteError] = React.useState<string | null>(null);
  const [completing, setCompleting] = React.useState(false);
  const saveTimer = React.useRef<number | undefined>(undefined);
  const latest = React.useRef<WizardState | null>(null);

  const remember = React.useCallback((items: (Item | null | undefined)[]) => {
    setKnown((prev) => {
      const next = { ...prev };
      for (const item of items) if (item) next[item.id] = item;
      return next;
    });
  }, []);

  React.useEffect(() => {
    api<Session>("/api/session")
      .then((s) => {
        setSession(s);
        setState(s.state);
        latest.current = s.state;
        const items: Item[] = [];
        for (const stage of STAGES) for (const o of s.stages[stage].options) if (o.item) items.push(o.item);
        for (const stage of FIELD_STAGES) for (const f of s.fields[stage as "audio" | "delivery"] ?? []) items.push(...f.options);
        remember(items);
        const have = new Set(items.map((i) => i.id));
        const missing = chosenIds(s.state).filter((id) => !have.has(id));
        Promise.all(missing.map((id) => api<Item>(`/api/item?id=${encodeURIComponent(id)}`).catch(() => null))).then(remember);
        if (window.location.search.includes("token=")) window.history.replaceState(null, "", window.location.pathname);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [remember]);

  // A change counts as saved only once the server has it: "Saving" shows from the change, saves are sent in order,
  // and a change still waiting when the page is hidden or closed is sent with keepalive.
  const saveTicket = React.useRef(0);
  const saveChain = React.useRef<Promise<unknown>>(Promise.resolve());
  const save = React.useCallback((next: WizardState) => {
    window.clearTimeout(saveTimer.current);
    const ticket = ++saveTicket.current;
    setSaving(true);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined;
      saveChain.current = saveChain.current
        .then(() => api<{ saved: boolean }>("/api/state", { method: "PUT", body: next }))
        .then(() => { if (ticket === saveTicket.current) setSaveError(null); })
        .catch((e: Error) => setSaveError(e.message))
        .finally(() => { if (ticket === saveTicket.current) setSaving(false); });
    }, 250);
  }, []);

  React.useEffect(() => {
    const flush = () => {
      if (saveTimer.current === undefined || !latest.current) return;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = undefined;
      const ticket = saveTicket.current;
      void fetch("/api/state", { method: "PUT", keepalive: true, credentials: "same-origin",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(latest.current) })
        .then((res) => { if (ticket === saveTicket.current) { setSaveError(res.ok ? null : `Request failed (${res.status})`); setSaving(false); } })
        .catch(() => {});
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onVisibility); };
  }, []);

  const update = React.useCallback((fn: (draft: WizardState) => WizardState) => {
    setState((prev) => {
      if (!prev) return prev;
      const next = fn(prev);
      latest.current = next;
      save(next);
      return next;
    });
  }, [save]);

  const setStage = (stage: Stage, value: StageState) => update((prev) => ({ ...prev, stages: { ...prev.stages, [stage]: value } }));

  if (loadError) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <h1 className="text-xl font-semibold">The creative wizard could not open</h1>
        <p className="mt-3 text-muted-foreground">{loadError}</p>
      </main>
    );
  }
  if (!session || !state) {
    return <main className="flex min-h-screen items-center justify-center text-muted-foreground"><Loader2 className="mr-2 size-5 animate-spin" />Opening the creative wizard</main>;
  }

  const names = (id: string) => known[id]?.name ?? id;
  const stepName = STEPS[Math.min(state.step, STEPS.length - 1)];
  const goto = (step: number) => update((prev) => ({ ...prev, step: Math.max(0, Math.min(step, STEPS.length - 1)) }));
  const isSkipped = (stage: Stage) => Boolean(state.stages[stage]?.settled);
  const nextStep = (from: number) => {
    for (let i = from + 1; i < STEPS.length; i++) if (STEPS[i] === "summary" || !isSkipped(STEPS[i] as Stage)) return i;
    return STEPS.length - 1;
  };
  const prevStep = (from: number) => {
    for (let i = from - 1; i >= 0; i--) if (!isSkipped(STEPS[i] as Stage)) return i;
    return from;
  };
  const chosenItems = chosenIds(state).map((id) => known[id]).filter(Boolean) as Item[];
  const blockedBy = (item: Item) => {
    for (const other of chosenItems) {
      const reason = conflictReason(item, other, session.conflicts);
      if (reason) return `Cannot combine with ${other.name}: ${reason}`;
    }
    return null;
  };

  if (done) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-12">
        <div className="flex items-center gap-3"><Check className="size-6 text-emerald-400" /><h1 className="text-2xl font-semibold">Sent to Technical Demo</h1></div>
        <p className="mt-2 text-muted-foreground">The agent now writes the script for this direction. You can close this page.</p>
        <SummaryList rows={done.summary.map((row) => ({ stage: row.stage as Stage, text: row.text, source: row.source }))} />
      </main>
    );
  }

  const complete = () => {
    setCompleting(true);
    setCompleteError(null);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = undefined;
    api<{ completed: boolean; summary: { stage: string; text: string; source: string }[] }>("/api/complete", { method: "POST", body: { state: latest.current } })
      .then((r) => setDone({ summary: r.summary }))
      .catch((e: Error & { status?: number }) => setCompleteError(e.status === 409 ? "This direction was already sent to Technical Demo." : e.message))
      .finally(() => setCompleting(false));
  };

  const open = STAGES.filter((s) => undecided(s, state.stages[s]));

  return (
    <div className="mx-auto grid min-h-screen max-w-6xl gap-6 px-4 py-6 md:grid-cols-[15rem_1fr] md:px-6">
      <aside className="space-y-4">
        <div>
          <p className="text-sm text-muted-foreground">Creative direction</p>
          <h1 className="text-lg font-semibold leading-snug">{session.film.title ?? "Your film"}</h1>
        </div>
        <nav aria-label="Wizard stages">
          <ol className="space-y-1">
            {STEPS.map((step, index) => {
              const current = index === state.step;
              const s = step === "summary" ? null : state.stages[step];
              const status = step === "summary" ? "Review and send"
                : current ? "Choosing now"
                : s && !undecided(step, s) ? `${describe(step, s, names, session.fields)}`
                : "Not chosen yet";
              return (
                <li key={step}>
                  <button
                    type="button"
                    onClick={() => goto(index)}
                    aria-current={current ? "step" : undefined}
                    className={cn("tap w-full rounded-md border px-3 py-2 text-left transition-colors", current ? "border-primary bg-primary/10" : "border-transparent hover:bg-accent")}
                  >
                    <span className="block font-medium">{step === "summary" ? "Summary" : LABEL[step]}</span>
                    <span className="line-clamp-2 block text-sm text-muted-foreground">{status}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {saving ? "Saving" : saveError ? "" : "Every change is saved"}
        </p>
      </aside>

      <main className="min-w-0 space-y-6 pb-24">
        {saveError ? (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300"><CircleAlert className="mt-0.5 size-4 shrink-0" />Not saved: {saveError}</p>
        ) : null}

        {stepName === "summary" ? (
          <section className="space-y-4">
            <h2 className="text-2xl font-semibold">Your creative direction</h2>
            <SummaryList
              rows={STAGES.map((stage) => ({ stage, text: undecided(stage, state.stages[stage]) ? "Not decided yet" : describe(stage, state.stages[stage], names, session.fields), source: undecided(stage, state.stages[stage]) ? "" : sourceLine(stage, state.stages[stage], session.fields), open: undecided(stage, state.stages[stage]) }))}
              onEdit={(stage) => {
                const s = state.stages[stage];
                if (s.settled) setStage(stage, FIELD_STAGES.includes(stage) ? { fields: {} } : { choices: [] });
                goto(STEPS.indexOf(stage));
              }}
            />
            {completeError ? <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-red-300">{completeError}</p> : null}
            <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => goto(prevStep(state.step))}><ArrowLeft />Back</Button>
              <Button
                size="lg"
                onClick={complete}
                reason={open.length ? `Still undecided: ${open.map((s) => LABEL[s]).join(", ")}. Choose, write your own or leave it to the agent.` : completing ? "Sending" : null}
              >
                {completing ? <Loader2 className="animate-spin" /> : <Check />}Complete and send to Technical Demo
              </Button>
            </div>
          </section>
        ) : (
          <StageView
            key={stepName}
            stage={stepName}
            session={session}
            value={state.stages[stepName]}
            onChange={(v) => setStage(stepName, v)}
            names={names}
            known={known}
            remember={remember}
            blockedBy={blockedBy}
            chosenCount={chosenIds(state).length}
            footer={
              <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
                <Button variant="outline" onClick={() => goto(prevStep(state.step))} reason={prevStep(state.step) === state.step ? "This is the first stage" : null}><ArrowLeft />Back</Button>
                <Button onClick={() => goto(nextStep(state.step))}>
                  Next: {STEPS[nextStep(state.step)] === "summary" ? "Summary" : LABEL[STEPS[nextStep(state.step)] as Stage]}<ArrowRight />
                </Button>
              </div>
            }
          />
        )}
      </main>
    </div>
  );
}

function SummaryList({ rows, onEdit }: { rows: { stage: Stage; text: string; source: string; open?: boolean }[]; onEdit?: (stage: Stage) => void }) {
  return (
    <ul className="divide-y rounded-lg border bg-card">
      {rows.map((row) => (
        <li key={row.stage} className="grid gap-2 px-4 py-3 sm:grid-cols-[10rem_1fr_auto] sm:items-start">
          <span className="font-medium">{LABEL[row.stage] ?? row.stage}</span>
          <span className="min-w-0">
            <span className={cn("block break-words", row.open && "text-amber-300")}>{row.text}</span>
            {row.source ? <span className="block text-sm text-muted-foreground">{row.source}</span> : null}
          </span>
          {onEdit ? <Button variant="outline" size="sm" onClick={() => onEdit(row.stage)}><Pencil />Edit</Button> : null}
        </li>
      ))}
    </ul>
  );
}

type StageProps = {
  stage: Stage;
  session: Session;
  value: StageState;
  onChange: (v: StageState) => void;
  names: (id: string) => string;
  known: Record<string, Item>;
  remember: (items: Item[]) => void;
  blockedBy: (item: Item) => string | null;
  chosenCount: number;
  footer: React.ReactNode;
};

function StageView(props: StageProps) {
  const { stage, session, value, onChange, footer } = props;
  const launch = session.stages[stage];
  const unavailable = (value.unavailable ?? []).length > 0;
  if (value.settled) {
    return (
      <section className="space-y-5">
        <h2 className="text-2xl font-semibold">{QUESTION[stage]}</h2>
        <div className="rounded-lg border bg-card px-4 py-4">
          <p><span className="text-muted-foreground">{SOURCE_WORDS[value.source ?? "request"] ?? value.source}: </span>{value.value}</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => onChange(FIELD_STAGES.includes(stage) ? { fields: {} } : { choices: [] })}><Pencil />Edit</Button>
        </div>
        {footer}
      </section>
    );
  }
  const delegated = value.source === "delegated";
  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold">{QUESTION[stage]}</h2>
        {launch.status === "open" && launch.options.length && !FIELD_STAGES.includes(stage) ? (
          <p className="text-muted-foreground">{launch.options.length === 1 ? "One option" : `${launch.options.length} options`} picked for this film.</p>
        ) : null}
        {unavailable && !FIELD_STAGES.includes(stage) ? <UnavailableNote /> : null}
      </div>
      {delegated ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-3">
          <span className="flex items-center gap-2"><Sparkles className="size-4 text-blue-300" />Left to the agent. It decides this stage from your other choices.</span>
          <Button variant="outline" size="sm" onClick={() => onChange(FIELD_STAGES.includes(stage) ? { fields: {}, unavailable: value.unavailable } : { choices: [], unavailable: value.unavailable })}>Choose myself</Button>
        </div>
      ) : FIELD_STAGES.includes(stage) ? <FieldStage {...props} /> : <ChoiceStage {...props} />}
      {!delegated ? (
        <CustomAndDelegate stage={stage} value={value} onChange={onChange} />
      ) : null}
      {footer}
    </section>
  );
}

function UnavailableNote() {
  return (
    <Badge tone="amber" tip="Your remembered preferences could not be read, so nothing was filled in here. Choose for this film.">
      <CircleAlert />Preference unavailable
    </Badge>
  );
}

function CustomAndDelegate({ stage, value, onChange }: { stage: Stage; value: StageState; onChange: (v: StageState) => void }) {
  const [writing, setWriting] = React.useState(Boolean(value.custom));
  return (
    <div className="space-y-3">
      {writing ? (
        <div className="space-y-2">
          <label className="block font-medium" htmlFor={`custom-${stage}`}>Your own direction for {LABEL[stage].toLowerCase()}</label>
          <Textarea
            id={`custom-${stage}`}
            value={value.custom ?? ""}
            maxLength={2000}
            placeholder="Describe it in your own words. This overrides the list."
            onChange={(e) => onChange({ ...value, custom: e.target.value, source: e.target.value ? "user" : value.source })}
          />
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {!writing ? <Button variant="secondary" onClick={() => setWriting(true)}><Pencil />Write my own</Button> : (
          <Button variant="ghost" onClick={() => { setWriting(false); const { custom: _c, ...rest } = value; onChange(rest); }}><X />Remove my words</Button>
        )}
        <Button variant="secondary" onClick={() => onChange({ source: "delegated", unavailable: value.unavailable, ...(FIELD_STAGES.includes(stage) ? { fields: {} } : { choices: [] }) })}>
          <Sparkles />Let the agent decide
        </Button>
      </div>
    </div>
  );
}

function OptionCard({ item, stage, assets, picked, recommended, reason, blocked, onToggle }: {
  item: Item; stage: Stage; assets: string; picked: boolean; recommended?: boolean; reason?: string; blocked: string | null; onToggle: () => void;
}) {
  return (
    <li className={cn("overflow-hidden rounded-lg border bg-card transition-colors", picked ? "border-primary ring-1 ring-primary" : "", blocked && !picked ? "opacity-60" : "")}>
      <ExampleView item={item} stage={stage} assets={assets} />
      <div className="space-y-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{item.name}</span>
          {KIND_WORDS[item.kind] ? <Badge>{KIND_WORDS[item.kind]}</Badge> : null}
          {recommended ? <Badge tone="emerald" tip="The agent's recommendation for this film">Recommended</Badge> : null}
        </div>
        {reason ? <p className="text-sm">{reason}</p> : null}
        {item.description ? <p className="line-clamp-3 text-sm text-muted-foreground">{item.description}</p> : null}
        <Button
          variant={picked ? "default" : "outline"}
          size="sm"
          aria-pressed={picked}
          onClick={onToggle}
          reason={!picked ? blocked : null}
        >
          {picked ? <><Check />Chosen</> : "Choose"}
        </Button>
      </div>
    </li>
  );
}

function ChoiceStage({ stage, session, value, onChange, known, remember, blockedBy, chosenCount }: StageProps) {
  const [browsing, setBrowsing] = React.useState(false);
  const options = session.stages[stage].options;
  const choices = value.choices ?? [];
  const extra = choices.filter((id) => !options.some((o) => o.id === id)).map((id) => known[id]).filter(Boolean) as Item[];
  const toggle = (id: string) => {
    const next = choices.includes(id) ? choices.filter((c) => c !== id) : [...choices, id];
    onChange({ ...value, choices: next, source: next.length || value.custom ? "user" : undefined });
  };
  const full = chosenCount >= MAX_CHOICES ? `Up to ${MAX_CHOICES} choices in all` : null;
  const block = (item: Item) => blockedBy(item) ?? full;
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {options.map((o) => o.item ? (
          <OptionCard key={o.id} item={o.item} stage={stage} assets={session.assets} picked={choices.includes(o.id)} recommended={o.recommended} reason={o.reason} blocked={block(o.item)} onToggle={() => toggle(o.id)} />
        ) : null)}
        {extra.map((item) => (
          <OptionCard key={item.id} item={item} stage={stage} assets={session.assets} picked reason="From the library" blocked={null} onToggle={() => toggle(item.id)} />
        ))}
      </ul>
      {!options.length && !extra.length ? <Empty>No options were picked for this stage. Search the library, write your own or leave it to the agent.</Empty> : null}
      <Button variant="outline" onClick={() => setBrowsing(true)}><Search />Search the whole {LIBRARY_NOUN[stage]} library</Button>
      <LibrarySheet open={browsing} onOpenChange={setBrowsing} stage={stage} session={session} choices={choices} onToggle={toggle} remember={remember} block={block} />
    </>
  );
}

function LibrarySheet({ open, onOpenChange, stage, session, choices, onToggle, remember, block }: {
  open: boolean; onOpenChange: (v: boolean) => void; stage: Stage; session: Session; choices: string[];
  onToggle: (id: string) => void; remember: (items: Item[]) => void; block: (item: Item) => string | null;
}) {
  const [query, setQuery] = React.useState("");
  const [results, setResults] = React.useState<{ total: number; items: Item[] } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const searchTicket = React.useRef(0);
  // Only the newest search may update the results, so a slow earlier query never overwrites a later one.
  const run = React.useCallback((q: string, offset: number) => {
    const ticket = ++searchTicket.current;
    setLoading(true);
    api<{ total: number; items: Item[] }>(`/api/search?stage=${stage}&q=${encodeURIComponent(q)}&limit=24&offset=${offset}`)
      .then((r) => {
        if (ticket !== searchTicket.current) return;
        remember(r.items);
        setResults((prev) => (offset && prev ? { total: r.total, items: [...prev.items, ...r.items] } : r));
        setError(null);
      })
      .catch((e: Error) => { if (ticket === searchTicket.current) setError(e.message); })
      .finally(() => { if (ticket === searchTicket.current) setLoading(false); });
  }, [stage, remember]);
  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = window.setTimeout(() => run(query, 0), 200);
    return () => window.clearTimeout(t);
  }, [open, query, run]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title={`The whole ${LIBRARY_NOUN[stage]} library`} description="Search names, descriptions and tags. Choose as many as combine well." className="sm:max-w-3xl">
        <div className="space-y-4">
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search, for example: kinetic type" aria-label="Search the library" maxLength={200} />
          {error ? <p role="alert" className="text-red-300">{error}</p> : null}
          <p className="text-sm text-muted-foreground" aria-live="polite">{loading ? "Searching" : results ? `${results.total} item${results.total === 1 ? "" : "s"}` : ""}</p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {(results?.items ?? []).map((item) => (
              <li key={item.id} className={cn("overflow-hidden rounded-lg border bg-background", choices.includes(item.id) && "border-primary ring-1 ring-primary")}>
                <ExampleView item={item} stage={stage} assets={session.assets} />
                <div className="space-y-2 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{item.name}</span>
                    {KIND_WORDS[item.kind] ? <Badge>{KIND_WORDS[item.kind]}</Badge> : null}
                    {item.category ? <Badge>{item.category}</Badge> : null}
                  </div>
                  {item.description ? <p className="line-clamp-3 text-sm text-muted-foreground">{item.description}</p> : null}
                  <Button size="sm" variant={choices.includes(item.id) ? "default" : "outline"} aria-pressed={choices.includes(item.id)} onClick={() => onToggle(item.id)} reason={!choices.includes(item.id) ? block(item) : null}>
                    {choices.includes(item.id) ? <><Check />Chosen</> : "Choose"}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {results && !loading && !results.items.length ? <Empty>Nothing matches. Try fewer words.</Empty> : null}
          {results && results.items.length < results.total ? (
            <Button variant="outline" onClick={() => run(query, results.items.length)} reason={loading ? "Loading" : null}>Show more</Button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function FieldStage({ stage, session, value, onChange, blockedBy }: StageProps) {
  const fields = session.fields[stage as "audio" | "delivery"] ?? [];
  const prefs = session.context.preferences ?? [];
  const setField = (name: string, entry: FieldValue | null) => {
    const next = { ...(value.fields ?? {}) };
    if (entry) next[name] = entry; else delete next[name];
    onChange({ ...value, fields: next, source: value.source === "delegated" ? undefined : value.source });
  };
  return (
    <div className="space-y-5">
      {stage === "delivery" && session.context.audience ? (
        <p className="text-muted-foreground">Audience: <span className="text-foreground">{session.context.audience}</span></p>
      ) : null}
      {fields.map((field) => {
        const current = value.fields?.[field.name];
        const pref = prefs.find((p) => p.stage === stage && p.field === field.name);
        const isUnavailable = (value.unavailable ?? []).includes(field.name);
        return (
          <fieldset key={field.name} className="space-y-2 rounded-lg border bg-card px-4 py-3">
            <legend className="sr-only">{field.label}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{field.label}</span>
              {current ? (
                <span className="text-sm text-muted-foreground">
                  {current.source === "remembered" && pref?.from ? `Remembered from ${pref.from}` : SOURCE_WORDS[current.source] ?? current.source}
                </span>
              ) : isUnavailable ? null : <span className="text-sm text-muted-foreground">{stage === "audio" ? "Left to the agent unless you choose" : "Not chosen yet"}</span>}
              {isUnavailable ? <UnavailableNote /> : null}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={field.label}>
              {current && !current.id && current.value && current.source !== "delegated" ? (
                <Button size="sm" aria-pressed variant="default"><Check />{current.value}</Button>
              ) : null}
              {field.options.map((item) => {
                const on = current?.id === item.id;
                return (
                  <Button
                    key={item.id}
                    size="sm"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    tip={item.description}
                    reason={!on ? blockedBy(item) : null}
                    onClick={() => setField(field.name, on ? null : { source: "user", id: item.id })}
                  >
                    {on ? <Check /> : null}{item.name}
                  </Button>
                );
              })}
              <Button
                size="sm"
                variant={current?.source === "delegated" ? "default" : "ghost"}
                aria-pressed={current?.source === "delegated"}
                onClick={() => setField(field.name, current?.source === "delegated" ? null : { source: "delegated" })}
              >
                <Sparkles />Leave to the agent
              </Button>
            </div>
            {field.options.filter((item) => item.example?.type === "script" && current?.id === item.id).map((item) => (
              <div key={item.id} className="overflow-hidden rounded-md border"><ExampleView item={item} stage={stage} assets={session.assets} /></div>
            ))}
            {current?.id && field.options.find((i) => i.id === current.id)?.needsText ? (
              <Input
                aria-label={`${field.label} details`}
                value={current.value ?? ""}
                maxLength={2000}
                placeholder={field.name === "voice" ? "Which voice, by name" : "Describe it"}
                onChange={(e) => setField(field.name, { ...current, value: e.target.value })}
              />
            ) : null}
            {current?.id && field.options.find((i) => i.id === current.id)?.needsTrack ? (
              <TrackInput value={current} onChange={(v) => setField(field.name, v)} />
            ) : null}
          </fieldset>
        );
      })}
    </div>
  );
}

function TrackInput({ value, onChange }: { value: FieldValue; onChange: (v: FieldValue) => void }) {
  const [path, setPath] = React.useState(value.value ?? "");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const measure = () => {
    setBusy(true);
    setError(null);
    api<Measured>("/api/measure", { method: "POST", body: { path } })
      .then((m) => onChange({ ...value, value: path, measured: m }))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const m = value.measured;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Input className="min-w-0 flex-1" aria-label="Full path to the music file" placeholder="Full path to the music file" value={path} maxLength={1000}
          onChange={(e) => { setPath(e.target.value); onChange({ ...value, value: e.target.value, measured: undefined }); }} />
        <Button variant="secondary" onClick={measure} reason={!path ? "Enter the file's full path first" : busy ? "Measuring" : null}>
          {busy ? <Loader2 className="animate-spin" /> : null}Measure
        </Button>
      </div>
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      {m ? (
        <p className="text-sm">
          Length {formatSeconds(m.seconds)}, loudness {m.lufs !== undefined ? `${m.lufs.toFixed(1)} LUFS` : "unknown"}, true peak {m.truePeak !== undefined ? `${m.truePeak.toFixed(1)} dBTP` : "unknown"}
        </p>
      ) : null}
    </div>
  );
}
