"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const S = {
    data: null, view: null, lane: null, detail: null, talk: {}, offline: false,
    doneOpen: {}, earlier: {}, req: {}, lastNeeds: null, lastNeedsView: null,
    hover: null, order: {}, deferred: false, opener: null, hash: null, locked: false,
    page: "focus", sel: {}, setup: {}, pending: null,
  };
  // The page key arrives once in the address Foreman reports; this origin's storage keeps it.
  const pageKey = (() => {
    const p = new URLSearchParams(location.hash.slice(1));
    const given = p.get("key");
    if (given) {
      try { localStorage.setItem("foreman-page-key", given); } catch {}
      p.delete("key");
      history.replaceState(null, "", p.toString() ? `#${p}` : location.pathname);
      return given;
    }
    try { return localStorage.getItem("foreman-page-key") || ""; } catch { return ""; }
  })();
  const api = (path) => fetch(path, { cache: "no-store", headers: { "x-foreman-key": pageKey } });
  const DAY = 86400000;
  const KINDS = {
    "blocked": ["Blocked", 0], "lane-failed": ["Lane failed", 0], "ci-failing": ["CI failing", 1],
    "service-down": ["Service down", 1], "decision": ["Decision", 2], "re-review": ["Re-review", 3],
  };
  const RED = new Set(["blocked", "lane-failed", "ci-failing"]);
  const STATES = {
    waiting: ["Waiting on you", 0], blocked: ["Blocked", 1], failed: ["Failed", 2],
    running: ["Running", 3], prepared: ["Prepared", 4], done: ["Done", 5],
  };
  const LANE_KINDS = { implementation: "Implementation", review: "Review", "review-stack": "Review stack", "domain-lead": "Domain lead", verify: "Verify", fix: "Fix", other: "Other" };
  const leadOf = (file, lane) => (lane.lead ? arr(file.lanes).find((l) => str(l.id) === str(lane.lead)) || null : null);
  const leadName = (file, lane) => { const l = leadOf(file, lane); return l ? str(l.title) || str(l.id) : str(lane.lead); };
  const ROLE_NAMES = {
    "code-host": "Code host", tracker: "Tracker", deployments: "Deployments", identity: "Identity",
    git: "Git", sessions: "Lane sessions", memory: "Checkpoints", health: "Health checks",
  };
  const SETUP_ROLES = ["code-host", "tracker", "deployments", "identity"];
  const SOURCE_STATES = {
    available: ["available", "\u2713"], "not-configured": ["not configured", "\u2013"], unsupported: ["unsupported", "\u00d7"],
    "auth-expired": ["sign-in expired", "!"], "rate-limited": ["rate limited", "!"], failed: ["failed", "!"],
  };
  const VIEWS = [
    ["focus", "Focus"], ["lanes", "Lanes"], ["crs", "Change requests"], ["items", "Work items"], ["deploys", "Deploys"],
    ["team", "Team"], ["nudges", "Nudges"], ["update", "Daily update"], ["setup", "Setup"], ["activity", "Activity"],
  ];
  const PAGES = new Set(VIEWS.map((v) => v[0]));
  const COLUMNS = [["todo", "To do"], ["doing", "Doing"], ["testing", "Testing"], ["accepting", "Accepting"], ["done", "Done"], ["blocked", "Blocked"]];
  const PREVIEW_STATES = {
    ready: "Ready", "not-configured": "Not configured", "lane-busy": "Lane busy", "start-failed": "Start failed",
    "not-ready": "Not ready", "no-browser": "No headless browser",
  };
  const MAX_TARGETS = 5;
  // What each request writes and what it never does, shown in the confirmation before anything is sent.
  const VERBS = {
    review: { label: "Review with Foreman", writes: "Starts a read-only Foreman lane that reads the change and runs its tests.", never: "Posts no review, comment or approval." },
    fix: { label: "Fix with Foreman", writes: "Starts a Foreman lane that may commit to your own change request and reply on threads it handled.", never: "Never approves, merges or pushes to someone else's branch." },
    "merge-when-ready": { label: "Merge when ready", writes: "Turns on the platform's auto-merge, so it merges once its required checks and approvals pass.", never: "Never bypasses required checks or approvals." },
    "move-to-accepting": { label: "Move to Accepting", writes: "Changes this work item's state to Accepting. Offered only after Verify passes.", never: "Changes no other field and adds no comment." },
    verify: { label: "Verify on the environment", writes: "Starts a lane that checks the item on the test environment, creating test data and removing it afterwards.", never: "Never deploys, and never moves the item without a separate confirmation." },
    "daily-update": { label: "Write my update", writes: "Writes a draft of your daily update to your private Foreman storage.", never: "Posts nothing and sends nothing to anyone." },
    setup: { label: "Save setup", writes: "Saves this repository's local Foreman profile and poll interval.", never: "Stores no credentials. Nothing is read for a role until it is saved." },
    refresh: { label: "Refresh now", writes: "Asks Foreman to run one poll now.", never: "Changes nothing in any source." },
    "refresh-lane": { label: "Refresh lane", writes: "Asks Foreman to read this lane again now.", never: "Changes nothing in the lane." },
    "recover-lane": { label: "Recover lane", writes: "Asks Foreman to recover this lane's session, or to report why it cannot.", never: "A restart or other destructive step comes back to you as a decision." },
    "launch-lane": { label: "Launch lane", writes: "Asks Foreman to start this prepared lane with its recorded agent and inputs.", never: "Assigns Foreman to no work lane." },
    "review-new-head": { label: "Review new head", writes: "Asks Foreman to start a new review pass for the current head and retire the superseded one.", never: "Posts no review, comment or approval." },
    "recheck-environment": { label: "Recheck", writes: "Asks Foreman to run the readiness checks again.", never: "A needed restart is still your decision." },
    "remove-worktree": { label: "Remove worktree", writes: "Asks Foreman to remove this one worktree after checking it is inside the review folder and unused.", never: "Removes nothing else." },
  };
  const TRIGGERS = { briefing: "briefing", poll: "poll", request: "your request", oversight: "lane state change" };
  const REMOVABLE = new Set(["superseded head", "PR merged, removable", "PR closed, removable"]);
  const CHECKPOINT_SECTIONS = [["next", "Next action"], ["blockers", "Blockers"], ["remaining", "Remaining work"], ["decisions", "Decisions"], ["verification", "Verification"]];

  // Building blocks. Every value from a status file goes in as text.
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === "class") el.className = v;
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
        else if (k === "hidden" || k === "disabled") el[k] = true;
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid === null || kid === undefined || kid === false || kid === "") continue;
      el.append(kid instanceof Node ? kid : String(kid));
    }
    return el;
  }
  const str = (v) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const human = (v) => str(v).toLowerCase().replace(/[_-]+/g, " ");
  const shortSha = (v) => str(v).slice(0, 7);
  const shaEq = (a, b) => { const x = str(a).toLowerCase(), y = str(b).toLowerCase(); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
  function safeUrl(url) {
    if (typeof url !== "string") return null;
    try { const u = new URL(url); return u.protocol === "http:" || u.protocol === "https:" ? u.href : null; } catch { return null; }
  }
  function link(url, text, attrs) {
    const u = safeUrl(url);
    return u ? h("a", { href: u, target: "_blank", rel: "noopener noreferrer", ...attrs }, text) : h("span", attrs ? { class: attrs.class } : null, text);
  }
  function linkify(text) {
    return str(text).split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => {
      if (i % 2 === 0) return part;
      const m = part.match(/^(.*?)([.,;:!?)\]]*)$/);
      return [link(m[1], m[1]), m[2]];
    });
  }

  // Times.
  const parse = (v) => { const t = typeof v === "string" ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };
  const pad = (n) => String(n).padStart(2, "0");
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function when(v) {
    const t = typeof v === "number" ? v : parse(v);
    if (t === null) return "";
    const d = new Date(t), now = new Date();
    if (d.toDateString() === now.toDateString()) return hm(d);
    if (now - d < 6 * DAY && now - d > 0) return `${d.toLocaleDateString(undefined, { weekday: "short" })} ${hm(d)}`;
    const opts = { day: "numeric", month: "short" };
    if (d.getFullYear() !== now.getFullYear()) opts.year = "numeric";
    return d.toLocaleDateString(undefined, opts);
  }
  function whenExact(v) {
    const t = parse(v);
    if (t === null) return "an unknown time";
    const d = new Date(t);
    const time = `${hm(d)}:${pad(d.getSeconds())}`;
    return d.toDateString() === new Date().toDateString() ? time : `${when(v)} ${time}`;
  }
  function duration(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return `${m} min`;
    return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
  }
  const isToday = (v) => { const t = parse(v); return t !== null && new Date(t).toDateString() === new Date().toDateString(); };

  // Repositories.
  const entries = () => (S.data && Array.isArray(S.data.repos) ? S.data.repos : []);
  const entry = (key) => entries().find((e) => e.key === key) || null;
  const fileOf = (key) => { const e = entry(key); return e && e.status === "ok" ? e.file : null; };
  const nameOf = (e) => (e && e.file && obj(e.file.repo) && str(e.file.repo.name)) || (e ? e.key : "");
  const briefAt = (e) => (e && e.file && obj(e.file.briefing) ? parse(e.file.briefing.at) : null);
  function sortedEntries() {
    const weekAgo = Date.now() - 7 * DAY;
    return [...entries()].sort((a, b) => {
      const ta = briefAt(a), tb = briefAt(b);
      const oa = ta === null || ta < weekAgo, ob = tb === null || tb < weekAgo;
      if (oa !== ob) return oa ? 1 : -1;
      return (tb ?? 0) - (ta ?? 0) || a.key.localeCompare(b.key);
    });
  }
  const isOld = (e) => { if (!e || e.status !== "ok") return false; const t = briefAt(e); return t === null || t < Date.now() - 7 * DAY; };
  function laneById(file, id) { return arr(file && file.lanes).find((l) => l.id === id) || null; }
  function hostPhrase(host) {
    const s = str(host);
    if (!s) return "";
    return /\bapp$/i.test(s) ? ` in the ${s}` : ` in ${s}`;
  }

  // Sources and markers. Schema 2 lists sources by role; schema 1 keyed them by name.
  const srcKey = (s) => str(s).toLowerCase().replace(/[^a-z]/g, "");
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : []);
  const isV2 = (file) => !!file && Array.isArray(file.sources);
  const OLDER = "Written by an older Foreman";
  const roleName = (role) => ROLE_NAMES[role] || human(role) || "Source";
  function sourceState(file, source) {
    const k = srcKey(source);
    if (!k) return null;
    if (isV2(file)) {
      return arr(file.sources).find((s) => srcKey(s.id) === k) || arr(file.sources).find((s) => srcKey(s.role) === k)
        || arr(file.sources).find((s) => srcKey(s.tool) === k) || null;
    }
    const sources = obj(file && file.sources) || {};
    for (const [name, v] of Object.entries(sources)) if (srcKey(name) === k) return obj(v) ? { ...v, tool: name, legacy: true } : null;
    return null;
  }
  const unavailable = (file, source) => {
    const s = sourceState(file, source);
    if (!s) return false;
    return s.legacy ? s.state === "unavailable" : s.state !== "available";
  };
  const sourceLabel = (s, fallback) => {
    if (!s) return str(fallback) || "Source";
    if (s.legacy) return str(s.tool);
    return `${roleName(s.role)}${str(s.tool) ? ` through ${str(s.tool)}` : ""}`;
  };
  // The reason a cockpit role cannot be read, or null when it can.
  function roleOff(file, role) {
    if (!file) return "No status file";
    if (!isV2(file)) return OLDER;
    const s = arr(file.sources).find((x) => x.role === role);
    if (!s) return `No ${roleName(role).toLowerCase()} is set up. Choose one in Setup.`;
    if (s.state === "available") return null;
    const st = (SOURCE_STATES[s.state] || [human(s.state)])[0];
    return `${sourceLabel(s)} is ${st}${str(s.reason) ? `: ${str(s.reason)}` : ""}`;
  }
  function marker(file, source, at, tip) {
    const k = srcKey(source);
    let kind, text, label;
    if (!k || k === "recorded") {
      kind = "mk-rec"; text = "recorded"; label = "Recorded";
      tip = tip || `Recorded by Foreman at ${when(at) || "an unknown time"}${hostPhrase(file && obj(file.briefing) && file.briefing.host)}`;
    } else if (unavailable(file, source)) {
      const s = sourceState(file, source);
      kind = "mk-un"; text = "unavailable"; label = "Unavailable";
      tip = `${sourceLabel(s, source)} was unavailable at Foreman's last refresh: ${str(s.reason) || "no reason given"}.${at ? ` Last read at ${when(at)}.` : ""}`;
    } else {
      kind = "mk-chk"; text = "checked"; label = "Checked";
      tip = tip || `${sourceLabel(sourceState(file, source), roleName(source))}, read by Foreman at ${whenExact(at)}`;
    }
    // The marker's shape carries the provenance and its text the time; the tooltip and label carry both in words.
    return h("span", { class: `mk ${kind} ms-1`, tabindex: "0", "data-bs-toggle": "tooltip", "data-bs-title": tip, "aria-label": `${label}. ${tip}` }, when(at) || text);
  }
  const BUILT_IN = new Set(["git", "sessions", "memory", "health"]);
  // The source a change request was read from. Older files named it per record, or kept one non-built-in source.
  function crSource(file, cr) {
    if (str(cr.source)) return str(cr.source);
    if (isV2(file)) return "code-host";
    return Object.keys(obj(file && file.sources) || {}).find((k) => !BUILT_IN.has(srcKey(k))) || "";
  }

  // Observation by Foreman's background observers, kept beside the lane's note and checkpoint.
  const OBS_STATES = { current: ["current", "\u2713"], running: ["observing", "\u25cb"], stale: ["stale", "!"], failed: ["failed", "\u00d7"] };
  const previewLabel = (pv) => {
    const p = obj(pv);
    if (!p) return "";
    const icon = p.state === "ready" ? "\u2713" : p.state === "not-configured" ? "\u2013" : "!";
    return `${icon} ${PREVIEW_STATES[p.state] || human(p.state) || "Unknown"}`;
  };
  const shotUrl = (repo, id) => `/api/screenshot?repo=${encodeURIComponent(repo)}&id=${encodeURIComponent(str(id))}&key=${encodeURIComponent(pageKey)}`;
  function observationParts(repo, file, lane) {
    const ob = obj(lane.observation);
    if (!ob) return [h("p", { class: "text-secondary mb-0" }, "No observation yet. Foreman's observers read active lanes in the background while Foreman polls.")];
    const st = OBS_STATES[ob.state] || [human(ob.state) || "unknown", "?"];
    const out = [];
    out.push(h("p", { class: "small text-secondary mb-2" }, "Written by a background observer. It sits beside the note and checkpoint and never marks a lane done."));
    out.push(kv([
      ["State", h("span", { class: ob.state === "stale" || ob.state === "failed" ? "is-stale" : null },
        `${st[1]} ${st[0]}`, ob.state === "stale" && ob.failedStep ? `, failed at ${str(ob.failedStep)}` : "",
        ob.state === "failed" && ob.failedStep ? `, at ${str(ob.failedStep)}` : "")],
      ["Revision", ob.revision ? mono(shortSha(ob.revision)) : null],
      ["Finished", ob.finishedAt ? whenExact(ob.finishedAt) : ob.startedAt ? `started ${whenExact(ob.startedAt)}` : null],
      ["What changed", str(ob.changed)],
      ["Next", str(ob.next)],
      ["Blocker", str(ob.blocker) ? h("span", { class: "text-warning" }, "! ", str(ob.blocker)) : null],
    ]));
    const ev = arr(ob.evidence);
    if (ev.length) {
      out.push(h("h4", null, "Evidence"), plainList(ev.map((x) => plainRow(
        h("span", { class: `badge flex-none ${x.ran === false ? "bg-yellow-lt" : "bg-secondary-lt"}` }, x.ran === false ? "! did not run" : "\u2713 ran"),
        h("span", { class: "flex-fill" }, str(x.text)), str(x.result) ? h("span", { class: "text-secondary small" }, str(x.result)) : null))));
    }
    const pv = obj(ob.preview);
    out.push(h("h4", null, "Preview"));
    if (!pv) out.push(empty("No preview recorded."));
    else {
      out.push(kv([
        ["State", previewLabel(pv)],
        ["Revision", pv.revision ? [mono(shortSha(pv.revision)), ob.revision && pv.revision && !shaEq(pv.revision, ob.revision) ? note("older than the observation", "bg-yellow-lt") : null] : null],
        ["Taken", pv.at ? `${when(pv.at)} (${duration(Date.now() - (parse(pv.at) ?? Date.now()))} ago)` : null],
        ["Address", pv.url ? link(pv.url, str(pv.url)) : null],
        ["Reason", str(pv.reason)],
        ["Files changed by the preview", num(pv.gitChanges) ? `${plural(pv.gitChanges, "path")}, kept for you to review` : null],
      ]));
      const shots = arr(pv.screenshots).filter((s) => /^[A-Za-z0-9._-]{1,120}$/.test(str(s.id)));
      if (shots.length) {
        out.push(h("div", { class: "row g-2" }, shots.map((s) => h("div", { class: "col-sm-6" },
          h("figure", { class: "shot mb-0" },
            h("img", { src: shotUrl(repo, s.id), alt: `Preview of ${str(s.page) || "a page"}${s.at ? ` at ${when(s.at)}` : ""}`, loading: "lazy" }),
            h("figcaption", { class: "small text-secondary" }, mono(str(s.page) || "/"), s.at ? ` ${when(s.at)}` : ""))))));
      } else if (pv.state === "ready") out.push(h("div", { class: "shot-empty small text-secondary" }, "No screenshots were taken."));
    }
    return out;
  }

  // Needs you.
  const kindOf = (item) => KINDS[item.kind] || [human(item.kind) || "Item", 4];
  const needs = (file) => arr(file && file.attention);
  function sortNeeds(list) {
    return [...list].sort((a, b) => kindOf(a.item)[1] - kindOf(b.item)[1]
      || (parse(a.item.since || a.item.at) ?? Infinity) - (parse(b.item.since || b.item.at) ?? Infinity));
  }
  const needKey = (repo, item) => `${repo}|${str(item.kind)}|${str(item.lane)}|${str(item.title)}`;
  function needsCount(view) {
    if (view === "all") return entries().reduce((n, e) => n + (e.status === "ok" ? needs(e.file).length : 0), 0);
    return needs(fileOf(view)).length;
  }

  // Staleness and polling.
  function pollingText(p, short) {
    const state = obj(p) ? p.state : null;
    if (state === "polling") return `${short ? "polls" : "Foreman polls"} every ${num(p.everyMin) ?? "?"} min`;
    if (state === "viewing") return `${short ? "polls" : "Foreman polls"} every ${num(p.everyMin) ?? "?"} min while you view`;
    if (state === "host-cannot-schedule") return "not polling on this host";
    if (state === "no-active-lanes") return "not polling: no active lanes";
    if (state === "existing-schedule") return "not polling: this session already has a schedule";
    return "polling state not recorded";
  }
  function staleness(file) {
    const refresh = obj(file.refresh) || {};
    const at = parse(refresh.at) ?? parse(obj(file.briefing) && file.briefing.at);
    if (at === null) return null;
    const p = obj(refresh.polling);
    const every = p && (p.state === "polling" || p.state === "viewing") ? num(p.everyMin) : null;
    const limit = every && every > 0 ? 3 * every * 60000 : 2 * 3600000;
    const age = Date.now() - at;
    return age > limit ? { at, age } : null;
  }

  // Ordering that holds still under the pointer.
  function ordered(panel, items, keyOf) {
    const previous = S.order[panel];
    let out = items;
    if (S.hover === panel && previous) {
      const index = new Map(previous.map((k, i) => [k, i]));
      out = items.map((item, i) => [item, index.has(keyOf(item)) ? index.get(keyOf(item)) : 1e9 + i])
        .sort((a, b) => a[1] - b[1]).map((x) => x[0]);
      if (out.some((item, i) => item !== items[i])) S.deferred = true;
    }
    S.order[panel] = out.map(keyOf);
    return out;
  }

  // Requests to Foreman, through the bridge in its session.
  const talkOn = (repo) => !!(S.talk[repo] && S.talk[repo].connected);
  const NOT_RUNNING = "Foreman is not running for this repository, so requests cannot be sent. Start Foreman in a session for this repository.";
  const reqKey = (body) => [body.request, body.repo, body.lane || "", body.path || "", (body.targets || []).join(","), body.target || ""].join("|");
  function reqState(body) {
    const st = S.req[reqKey(body)];
    if (!st) return null;
    if (st.until && st.until <= Date.now()) { delete S.req[reqKey(body)]; return null; }
    return st;
  }
  // Why a request cannot be sent now, or null. Checked in order: bridge, source role, unsupported request, eligibility.
  function offReason(body, role, notEligible) {
    if (!talkOn(body.repo)) return NOT_RUNNING;
    const file = fileOf(body.repo);
    if (role) {
      const r = roleOff(file, role);
      if (r) return r;
      const s = arr(file.sources).find((x) => x.role === role);
      const u = s && obj(s.unsupported) && str(s.unsupported[body.request]);
      if (u) return `${sourceLabel(s)} cannot do this: ${u}`;
    }
    return notEligible || null;
  }
  // A request button. Every request opens a confirmation first; a disabled one shows why.
  function reqButton(label, body, opts) {
    const o = opts || {};
    if (!S.talk[body.repo] && !o.role && !o.always) return null;
    const off = o.off !== undefined ? o.off : offReason(body, o.role, o.notEligible);
    const st = reqState(body);
    const busy = st && st.until;
    const why = off === NOT_RUNNING ? "Foreman is not running" : off;
    return h("span", { class: `d-inline-flex flex-wrap align-items-center gap-2${o.wrapClass ? ` ${o.wrapClass}` : ""}` },
      h("button", {
        type: "button", class: `btn btn-sm${o.primary ? " btn-primary" : ""}`, "data-key": `req:${reqKey(body)}`, disabled: !!busy || !!off,
        title: off || null,
        onclick: (e) => { e.stopPropagation(); const b = o.build ? o.build() : body; if (b) confirmAct(label, b, o.items); },
      }, busy ? st.text : label),
      off && !busy ? h("span", { class: "small text-secondary act-why" }, why) : null,
      st && st.kind === "error" ? h("span", { class: "small text-danger", role: "status" }, st.text) : null);
  }
  function confirmAct(label, body, items) {
    const v = VERBS[body.request] || { writes: "Sends this request to Foreman.", never: "Changes nothing without Foreman checking it first." };
    const n = (body.targets || []).length;
    S.pending = { body, label };
    $("confirm-title").textContent = `${label}${n > 1 && !/ for \d+$/.test(label) ? ` for ${n}` : ""}?`;
    const names = (items || []).filter(Boolean);
    $("confirm-body").replaceChildren(
      names.length ? h("ul", { class: "mb-3" }, names.map((t) => h("li", null, t))) : null,
      h("p", { class: "mb-2" }, h("strong", null, "Writes: "), v.writes),
      h("p", { class: "mb-0" }, h("strong", null, "Never: "), v.never));
    $("confirm-go").textContent = label;
    S.confirmFrom = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key || null : null;
    if (window.tabler && window.tabler.Modal) window.tabler.Modal.getOrCreateInstance($("confirm")).show();
    else if (window.confirm(`${label}?\nWrites: ${v.writes}\nNever: ${v.never}`)) { S.pending = null; send(body); }
  }
  function toast(text, kind) {
    const box = $("toasts");
    if (!box) return;
    const badge = kind === "error" ? ["bg-red-lt", "Not sent"] : kind === "copied" ? ["bg-blue-lt", "Copied"] : ["bg-green-lt", "Sent"];
    const t = h("div", { class: "toast show", role: "status" },
      h("div", { class: "toast-body d-flex align-items-start gap-2" },
        h("span", { class: `badge ${badge[0]} flex-none` }, badge[1]), h("span", { class: "flex-fill" }, text),
        h("button", { type: "button", class: "btn-close", "aria-label": "Dismiss", onclick: () => t.remove() })));
    box.append(t);
    $("live").textContent = text;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => t.remove(), reduced ? 8000 : 5000);
  }
  function copyBtn(text, label) {
    return h("button", {
      type: "button", class: "btn btn-sm",
      onclick: async (e) => {
        e.stopPropagation();
        try { await navigator.clipboard.writeText(text); toast("Copied to your clipboard. Nothing was sent.", "copied"); }
        catch { toast("Could not copy. Select the text and copy it yourself.", "error"); }
      },
    }, label || "Copy");
  }
  async function send(body) {
    const talk = S.talk[body.repo];
    const key = reqKey(body);
    if (!talk || !talk.connected || reqState(body)?.until) return false;
    // Setup is not held after it is sent, so a corrected Setup can be saved straight away.
    const hold = body.request === "refresh" ? 20000 : body.request === "setup" ? 0 : 15000;
    S.req[key] = { kind: "sending", text: "Sending to Foreman", until: Date.now() + (hold || 15000) };
    render();
    let response = null, json = {};
    try {
      response = await fetch(`http://127.0.0.1:${talk.port}/request`, {
        method: "POST", cache: "no-store",
        headers: { "content-type": "application/json", "x-foreman-token": talk.token },
        body: JSON.stringify(body),
      });
      try { json = await response.json(); } catch {}
    } catch {
      response = null;
    }
    let ok = false;
    if (!response) {
      S.req[key] = { kind: "error", text: "Could not reach the Foreman session" };
      loadTalk(body.repo);
    } else if (response.status === 200) {
      const at = parse(json.at) ?? Date.now();
      S.req[key] = { kind: "sent", text: `Sent to Foreman ${hm(new Date(at))}`, until: hold ? Date.now() + hold : 0 };
      ok = true;
    } else if (response.status === 202) {
      S.req[key] = { kind: "waiting", text: "Waiting for Foreman to finish its current step", until: hold ? Date.now() + hold : 0 };
      ok = true;
    } else if (response.status === 409) {
      S.req[key] = { kind: "error", text: "The Foreman session for this repository is no longer running Foreman" };
      loadTalk(body.repo);
    } else if (response.status === 429) {
      const until = Math.max(parse(json.retryAt) ?? 0, Date.now() + 1000);
      S.req[key] = { kind: "held", text: `Refreshed moments ago. Try again at ${hm(new Date(until))}`, until };
    } else {
      S.req[key] = { kind: "error", text: str(json.error) || `The Foreman session refused the request (HTTP ${response.status})` };
    }
    if (ok && (body.targets || body.target)) S.sel = {};
    if (body.request !== "ask") toast(ok ? `${(VERBS[body.request] || {}).label || "Request"}: ${S.req[key].text}.` : S.req[key].text, ok ? "ok" : "error");
    if (S.req[key].until) setTimeout(render, S.req[key].until - Date.now() + 50);
    render();
    return ok;
  }

  // Tabler building blocks.
  const STATE_COLORS = { waiting: "yellow", blocked: "red", failed: "red", running: "green", prepared: "blue", done: "secondary" };
  const TAG_COLORS = { "blocked": "red", "lane-failed": "red", "ci-failing": "red", "service-down": "orange", "decision": "blue", "re-review": "purple" };
  function stateBadge(state) {
    const label = (STATES[state] || [human(state) || "Unknown"])[0];
    return h("span", { class: `status status-${STATE_COLORS[state] || "secondary"}` },
      h("span", { class: `status-dot${state === "running" ? " status-dot-animated" : ""}`, "aria-hidden": "true" }), label);
  }
  const list = (items, cls) => h("ul", { class: `list-group list-group-flush${cls ? ` ${cls}` : ""}` }, items);
  const row = (...kids) => h("li", { class: "list-group-item d-flex flex-wrap align-items-start gap-2" }, ...kids);
  const empty = (...text) => h("p", { class: "text-secondary mb-0" }, ...text);
  const mono = (text) => h("span", { class: "font-monospace text-break-all" }, text);
  const note = (text, cls) => h("span", { class: `badge ${cls || "bg-secondary-lt"} ms-1` }, text);
  const flushKid = (k) => k instanceof Element && /\b(list-group|table-responsive|card-footer)\b/.test(k.className);

  // Header, sidebar and summary.
  const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? "Good morning" : hr < 18 ? "Good afternoon" : "Good evening"; };
  const repoView = () => !S.locked && !!S.view && S.view !== "all" && !!fileOf(S.view);
  function talkReason(repo) {
    return [`Requests need Foreman running for ${nameOf(entry(repo))} in the Copilot app, or in Copilot CLI with `, h("code", null, "--experimental"), "."];
  }
  function connLines() {
    if (S.locked || !S.data) return [];
    const out = [h("div", null, h("span", { class: `dot ${S.offline ? "off" : "on"}`, "aria-hidden": "true" }), S.offline ? "Dashboard server offline" : "Live")];
    if (repoView()) {
      const on = talkOn(S.view);
      out.push(h("div", null, h("span", { class: `dot${on ? " on" : ""}`, "aria-hidden": "true" }), on ? "Foreman session connected" : "No Foreman session found"));
    }
    return out;
  }
  function renderHeader() {
    const tabs = $("tabs");
    const entriesList = sortedEntries();
    tabs.replaceChildren();
    if (entriesList.length && !S.locked) {
      const all = [{ key: "all", label: "All repositories" }, ...entriesList.map((e) => ({ key: e.key, label: nameOf(e), e }))];
      for (const t of all) {
        const selected = S.view === t.key;
        let extra = null;
        if (t.e && t.e.status !== "ok") extra = h("span", { class: "badge bg-orange text-orange-fg", title: t.e.status === "newer" ? "Needs a newer dashboard" : "Could not be read" }, "!");
        else {
          const items = t.e ? needs(t.e.file) : entries().flatMap((e) => (e.status === "ok" ? needs(e.file) : []));
          if (items.length) extra = h("span", { class: `badge ${items.some((i) => RED.has(i.kind)) ? "bg-red text-red-fg" : "bg-blue text-blue-fg"}`, "aria-label": `${items.length} need you` }, String(items.length));
        }
        tabs.append(h("button", {
          type: "button", role: "tab", id: `tab-${t.key}`, "aria-selected": selected ? "true" : "false", "aria-controls": "main",
          tabindex: selected ? "0" : "-1", "data-key": `tab:${t.key}`,
          class: `nav-link${selected ? " active" : ""}${t.e && isOld(t.e) ? " old" : ""}`,
          title: t.e && isOld(t.e) ? "No briefing in the last 7 days" : null,
          onclick: () => selectView(t.key),
        }, h("span", { class: "tab-name" }, t.label), extra));
      }
      $("main").setAttribute("role", "tabpanel");
      $("main").removeAttribute("aria-label");
      if (S.view) $("main").setAttribute("aria-labelledby", `tab-${S.view}`);
    } else {
      // With no tabs on the page, a tab panel would name a tab that does not exist.
      $("main").removeAttribute("role");
      $("main").removeAttribute("aria-labelledby");
      $("main").setAttribute("aria-label", "Foreman");
    }
    $("conn").replaceChildren(...connLines());
    $("conn-mobile").replaceChildren(...connLines().slice(0, 1));
    document.querySelector(".side-label").hidden = !tabs.children.length;

    const pre = $("pretitle"), head = $("headline");
    const e = S.view && S.view !== "all" ? entry(S.view) : null;
    if (S.locked || !S.data) { pre.textContent = ""; head.textContent = "Foreman"; }
    else if (!entries().length) { pre.textContent = greeting(); head.textContent = "No Foreman briefings yet"; }
    else if (e && e.status !== "ok") { pre.textContent = `${greeting()} \u00b7 ${nameOf(e)}`; head.textContent = e.status === "newer" ? "Needs a newer dashboard" : "Status file could not be read"; }
    else {
      const count = needsCount(S.view);
      pre.textContent = `${greeting()} \u00b7 ${S.view === "all" ? "All repositories" : nameOf(e)}`;
      head.textContent = count ? `${plural(count, "thing needs", "things need")} you` : "Nothing needs you";
    }
    document.title = S.data && !S.locked && S.view && needsCount(S.view) ? `(${needsCount(S.view)}) Foreman` : "Foreman";

    const fresh = $("freshness");
    fresh.replaceChildren();
    const file = repoView() ? fileOf(S.view) : null;
    if (file) {
      const b = obj(file.briefing) || {};
      const r = obj(file.refresh) || {};
      fresh.append(h("div", null, "Briefing ", h("b", null, when(b.at) || "unknown"), hostPhrase(b.host)));
      const stale = staleness(file);
      fresh.append(h("div", { class: stale ? "c-yellow" : null },
        "Last refresh ", h("b", null, when(r.at) || "unknown"), r.trigger ? ` (${TRIGGERS[r.trigger] || human(r.trigger)})` : "",
        `, ${pollingText(r.polling, true)}`));
    } else if (S.view === "all" && !S.locked) {
      const weekAgo = Date.now() - 7 * DAY;
      const recent = entries().filter((x) => x.status === "ok" && (briefAt(x) ?? 0) >= weekAgo);
      const oldest = recent.sort((a, b) => briefAt(a) - briefAt(b))[0];
      if (oldest) {
        fresh.append(h("div", null, "Oldest briefing this week: ", h("b", null, when(oldest.file.briefing.at)),
          hostPhrase(oldest.file.briefing.host), ` (${nameOf(oldest)})`));
      }
    }

    // The ask box and Refresh now stay in place in every repository view; without a Foreman session they are disabled and say why.
    const on = file ? talkOn(S.view) : false;
    const rb = $("refresh-all");
    rb.hidden = !file;
    const refresh = { request: "refresh", repo: S.view };
    const rs = file ? reqState(refresh) : null;
    rb.disabled = !on || !!(rs && rs.until);
    rb.title = file && !on ? NOT_RUNNING : "";
    rb.textContent = rs && rs.until ? rs.text : "Refresh now";
    setStatus($("refresh-status"), "small text-danger text-md-end mt-1", rs && rs.kind === "error" ? [rs.text] : []);

    $("askcard").hidden = !file;
    if (file) {
      const as = reqState(askBody(""));
      const sb = $("ask-send");
      sb.disabled = !on || !!(as && as.until);
      sb.textContent = as && as.until ? as.text : "Send";
      const status = $("ask-status");
      if (!on) setStatus(status, "small mt-1 text-secondary", talkReason(S.view));
      else if (as && as.kind === "error") setStatus(status, "small mt-1 text-danger", [str(as.text).replace(/\.?$/, "."), " Your text is kept, so you can send it again."]);
      else setStatus(status, "small mt-1", []);
    }
  }
  // Status lines are live regions, so they change only when their text does; replacing identical text can be read out again.
  function setStatus(el, cls, parts) {
    const next = h("span", null, parts);
    if (el.className === cls && el.textContent === next.textContent) return;
    el.className = cls;
    el.replaceChildren(...next.childNodes);
  }
  const askBody = (text) => ({ request: "ask", repo: S.view, text });
  const laneAskBody = (text) => ({ request: "ask", repo: S.view, lane: S.lane, text });

  function renderKpis() {
    const box = $("kpis");
    const files = S.locked || !S.data ? []
      : S.view === "all" ? entries().filter((e) => e.status === "ok").map((e) => e.file)
      : fileOf(S.view) ? [fileOf(S.view)] : [];
    box.hidden = !files.length;
    if (!files.length) { box.replaceChildren(); return; }
    let need = 0, red = false, waiting = 0, blocked = 0, running = 0, failing = 0, down = 0;
    for (const f of files) {
      for (const i of needs(f)) { need++; if (RED.has(i.kind)) red = true; }
      for (const l of arr(f.lanes)) {
        if (l.state === "waiting") waiting++;
        else if (l.state === "blocked" || l.state === "failed") blocked++;
        else if (l.state === "running") running++;
        failing += arr(l.prs).filter((p) => num(obj(p.checks)?.failed)).length;
      }
      down += arr(f.environment).filter((x) => x.state === "down").length;
    }
    const tile = (label, n, color) => h("div", { class: "col" }, h("div", { class: "card kpi h-100" }, h("div", { class: "card-body" },
      h("div", { class: "kpi-label" }, label), h("div", { class: `kpi-value ${n ? `c-${color}` : "zero"}` }, String(n)))));
    box.replaceChildren(
      tile("Needs you", need, red ? "red" : "blue"), tile("Waiting on you", waiting, "yellow"), tile("Blocked or failed", blocked, "red"),
      tile("Running", running, "green"), tile("Failing changes", failing, "red"), tile("Services down", down, "red"));
  }
  // Banners.
  function renderBanners() {
    const out = [];
    const banner = (danger, ...text) => h("div", { class: `alert ${danger ? "alert-danger" : "alert-warning"} mb-3`, role: "status" }, ...text);
    if (S.offline && !S.locked) out.push(banner(true, "The dashboard server stopped responding. This page reconnects on its own, and Foreman starts the server again at its next briefing."));
    const e = S.view && S.view !== "all" ? entry(S.view) : null;
    if (e && e.status === "error") {
      const msg = str(e.error).replace(/\.?$/, ".");
      out.push(banner(true, `The status file for ${e.key} could not be read: ${msg} Foreman rewrites it at its next briefing.`));
    } else if (e && e.status === "newer") {
      out.push(banner(false, "This status file was written by a newer Foreman. Update Promptlings to read it."));
    } else if (e && e.status === "ok") {
      const file = e.file;
      const stale = staleness(file);
      if (stale) {
        const p = obj(obj(file.refresh) && file.refresh.polling);
        const reason = !p ? "" : p.state === "no-active-lanes" ? " Polling stopped: no active lanes."
          : p.state === "host-cannot-schedule" ? " This host cannot schedule polls."
          : p.state === "existing-schedule" ? " Polling is off: this session already has a schedule." : "";
        const action = talkOn(e.key) ? " Press Refresh now." : " Ask Foreman to refresh, or select Foreman again.";
        out.push(banner(false, `Foreman last refreshed ${nameOf(e)} at ${when(stale.at)}, ${duration(stale.age)} ago.${reason}${action}`));
      }
      const down = [], fine = [];
      if (isV2(file)) {
        for (const s of arr(file.sources)) {
          if (s.state === "available") fine.push(sourceLabel(s));
          else if (s.state !== "not-configured") down.push({ label: sourceLabel(s), state: (SOURCE_STATES[s.state] || [human(s.state)])[0], reason: str(s.reason), at: s.at });
        }
      } else {
        for (const [name, s] of Object.entries(obj(file.sources) || {})) {
          const st = obj(s);
          if (!st) continue;
          if (st.state === "unavailable") down.push({ label: name, state: "unavailable", reason: str(st.reason), at: st.at });
          else if (st.state === "ok") fine.push(name);
        }
      }
      if (down.length) {
        const parts = down.map((d) => `${d.label} was ${d.state} in Foreman's last refresh${d.at ? ` (last read ${when(d.at)})` : ""}: ${(d.reason || "no reason was given").replace(/\.+$/, "")}.`);
        out.push(banner(false, parts.join(" "), fine.length ? ` Read as usual: ${fine.join(", ")}.` : ""));
      }
      if (S.talk[e.key] && !talkOn(e.key)) {
        const at = parse(obj(file.refresh)?.at) ?? briefAt(e);
        out.push(banner(false, h("strong", null, "Foreman is not running. "),
          `This is the last data Foreman wrote${at !== null ? `, at ${when(at)} (${duration(Date.now() - at)} ago)` : ""}. Actions are turned off until Foreman runs again for ${nameOf(e)}.`));
      }
      const cap = obj(file.capabilities);
      if (cap && (cap.schedule === false || cap.subagents === false)) {
        const missing = [cap.schedule === false ? "scheduled polling" : null, cap.subagents === false ? "background observers" : null].filter(Boolean).join(" and ");
        out.push(banner(false, `This host cannot run ${missing}. ${str(cap.reason)}`.trim()));
      }
    }
    $("banners").replaceChildren(...out);
  }

  // Panels. Each panel is a Tabler card; lists and tables sit flush, other content goes in a card body.
  function section(panel, title, count, action, ...body) {
    const kids = [];
    let pending = [];
    const flush = () => { if (pending.length) { kids.push(h("div", { class: "card-body" }, pending)); pending = []; } };
    for (const k of body.flat(Infinity)) {
      if (k === null || k === undefined || k === false || k === "") continue;
      if (flushKid(k)) { flush(); kids.push(k); } else pending.push(k);
    }
    flush();
    return h("div", { class: "card", "data-panel": panel, role: "region", "aria-label": title },
      h("div", { class: "card-header" },
        h("h2", { class: "card-title" }, title, count !== null && count !== undefined ? h("span", { class: "badge bg-secondary-lt ms-2" }, String(count)) : null),
        action ? h("div", { class: "card-actions" }, action) : null),
      ...kids);
  }
  function laneButton(repo, id, text, key) {
    return h("button", { type: "button", class: "linkish", "data-key": key, onclick: (e) => { e.stopPropagation(); openLane(repo, id, key); } }, text);
  }

  function needItem(repo, file, item, all) {
    const [label] = kindOf(item);
    const lane = item.lane ? laneById(file, item.lane) : null;
    const key = needKey(repo, item);
    let action = null;
    if (!all && lane && !lane.lead) {
      if (item.kind === "decision" && lane.state === "prepared") action = reqButton("Launch this lane", { request: "launch-lane", repo, lane: lane.id });
      else if (item.kind === "re-review") action = reqButton("Review the new head", { request: "review-new-head", repo, lane: lane.id });
      else if (item.kind === "lane-failed") action = reqButton("Recover this lane", { request: "recover-lane", repo, lane: lane.id });
    }
    return h("li", { class: "list-group-item" },
      h("div", { class: "d-flex align-items-start gap-3" },
        h("span", { class: `badge bg-${TAG_COLORS[item.kind] || "secondary"}-lt flex-none mt-1` }, label),
        h("div", { class: "flex-fill min-w-0" },
          h("div", { class: "d-flex align-items-baseline gap-2" },
            h("span", { class: "row-title flex-fill min-w-0" }, all ? h("span", { class: "text-secondary fw-normal" }, `${nameOf(entry(repo))}: `) : null, str(item.title)),
            marker(file, item.source, item.since || item.at)),
          item.detail ? h("div", { class: "row-meta" }, linkify(item.detail)) : null,
          item.lane || action ? h("div", { class: "d-flex flex-wrap align-items-center gap-2 mt-1 small" },
            item.lane ? [h("span", { class: "text-secondary" }, "Lane"), lane ? laneButton(repo, lane.id, str(lane.title) || lane.id, `need:${key}`) : str(item.lane)] : null,
            action ? h("span", { class: "ms-auto" }, action) : null) : null)));
  }
  function needsSection(repo, file) {
    const items = ordered(`needs:${repo}`, sortNeeds(needs(file).map((item) => ({ repo, item }))), (x) => needKey(x.repo, x.item));
    const r = obj(file.refresh) || {};
    return section(`needs:${repo}`, "Needs you", items.length || null, null,
      items.length ? list(items.map((x) => needItem(repo, file, x.item, false)))
        : empty(`Nothing needs you. Lanes report in their own sessions. Last refresh ${when(r.at) || "unknown"}.`));
  }

  function activityText(activity) {
    const a = obj(activity);
    if (!a) return "";
    const since = parse(a.since);
    const s = str(a.state).toLowerCase();
    if (["busy", "working", "running"].includes(s)) return since ? `Working for ${duration(Date.now() - since)}` : "Working";
    if (["waiting", "awaiting-input", "input", "needs-input"].includes(s)) return `Idle, waiting for your input${since ? ` since ${when(since)}` : ""}`;
    if (s === "idle") return `Idle${since ? ` since ${when(since)}` : ""}`;
    if (["ended", "stopped", "closed", "archived"].includes(s)) return `Ended${since ? ` ${when(since)}` : ""}`;
    return human(s);
  }
  function headMoved(lane, pr) {
    return /review/.test(str(lane.kind)) && !!pr.reviewedHead && !!pr.head && !shaEq(pr.head, pr.reviewedHead);
  }
  function prLine(pr) {
    const c = obj(pr.checks);
    const t = obj(pr.threads);
    const bits = [pr.draft ? "draft" : human(pr.state) || "state unknown"];
    if (c) bits.push(`checks ${num(c.passed) ?? 0} passed, ${num(c.failed) ?? 0} failed, ${num(c.pending) ?? 0} pending`);
    if (pr.reviewDecision) bits.push(human(pr.reviewDecision));
    if (t && num(t.unresolved) !== null) bits.push(plural(t.unresolved, "unresolved thread"));
    return [link(pr.url, `#${str(pr.number) || "?"}`), ` ${bits.join(", ")}`];
  }
  const kvRows = (pairs) => h("dl", { class: "row mb-0" }, pairs.map(([k, v]) => [
    h("dt", { class: "col-sm-3 text-secondary fw-normal" }, k), h("dd", { class: "col-sm-9 mb-1" }, v)]));
  function laneCard(repo, file, lane, extraClass) {
    const session = obj(lane.session) || {};
    const wi = obj(lane.workItem);
    const wiItem = wi ? arr(file.workItems).find((w) => str(w.id) === str(wi.id)) : null;
    const meta = [LANE_KINDS[lane.kind] || human(lane.kind) || "Lane", str(lane.domain), lane.lead ? `under ${leadName(file, lane)}` : null, str(lane.agent),
      session.name || session.url ? link(session.url, str(session.name) || "session") : null,
      wi ? (wiItem && wiItem.url ? link(wiItem.url, str(wi.id)) : str(wi.id)) : null,
      lane.launchedAt ? `launched ${when(lane.launchedAt)}` : null].filter(Boolean);
    const facts = [];
    const fact = (label, value, mk) => {
      const v = h("span", { class: "v" }, value);
      if (v.textContent) v.title = v.textContent;
      facts.push(h("span", { class: "fact" }, h("span", null, label), v, mk));
    };
    if (obj(session.activity)) fact("Session", activityText(session.activity), marker(file, "sessions", session.activity.at));
    const cp = obj(lane.checkpoint);
    if (cp && !unavailable(file, "memory")) {
      const newer = parse(cp.at) !== null && parse(lane.at) !== null && parse(cp.at) > parse(lane.at);
      const text = str(cp.next) || str(cp.title);
      fact("Checkpoint", text,
        [newer ? h("span", { class: "badge bg-blue-lt flex-none" }, "newer than note") : null,
          marker(file, "memory", cp.read, `Checkpoint saved ${when(cp.at)}, read by Foreman at ${whenExact(cp.read)}`)]);
    }
    const git = obj(lane.git);
    if (lane.branch) {
      const bits = [];
      if (git) {
        if (num(git.ahead) !== null) bits.push(`${git.ahead} ahead`);
        if (num(git.behind) !== null) bits.push(`${git.behind} behind`);
        if (num(git.uncommitted) !== null && git.uncommitted) bits.push(`${git.uncommitted} uncommitted`);
      }
      fact("Branch", [mono(str(lane.branch)), bits.length ? ` ${bits.join(", ")}` : ""], marker(file, "git", git && git.read));
    }
    for (const pr of arr(lane.prs)) fact("Change", prLine(pr),
      [headMoved(lane, pr) ? h("span", { class: "badge bg-yellow-lt flex-none" }, "head moved") : null, marker(file, crSource(file, pr), pr.read)]);
    const ob = obj(lane.observation);
    if (ob) {
      const st = OBS_STATES[ob.state] || [human(ob.state) || "unknown", "?"];
      fact("Observed", [h("span", { class: ob.state === "stale" || ob.state === "failed" ? "is-stale" : null }, `${st[1]} ${st[0]}`),
        ob.revision ? [" at ", mono(shortSha(ob.revision))] : null, ob.finishedAt ? `, ${when(ob.finishedAt)}` : "",
        ob.state === "stale" && ob.failedStep ? `, failed at ${str(ob.failedStep)}` : "", str(ob.changed) ? `: ${str(ob.changed)}` : ""], null);
      if (str(ob.blocker)) fact("Blocker", str(ob.blocker), null);
      const pv = obj(ob.preview);
      if (pv) fact("Preview", [previewLabel(pv), pv.revision ? [" at ", mono(shortSha(pv.revision))] : null, pv.at ? `, ${when(pv.at)}` : "",
        arr(pv.screenshots).length ? `, ${plural(arr(pv.screenshots).length, "screenshot")}` : ""], null);
    }
    const id = lane.id;
    const signal = laneSignal(lane);
    return h("li", {
      class: `list-group-item list-group-item-action lane-row${extraClass ? ` ${extraClass}` : ""}`,
      onclick: (e) => { if (!e.target.closest("a,button,.mk")) openLane(repo, id, `lane:${repo}|${id}`); },
    },
      h("div", { class: "d-flex align-items-center gap-2" },
        h("span", { class: "flex-none" }, stateBadge(lane.state)),
        h("button", { type: "button", class: "linkish plain row-title trunc", title: str(lane.title) || id, "data-key": `lane:${repo}|${id}`, "aria-haspopup": "dialog", onclick: (e) => { e.stopPropagation(); openLane(repo, id, `lane:${repo}|${id}`); } }, str(lane.title) || id),
        h("span", { class: "ms-auto d-flex align-items-center gap-2 small flex-none" }, signal || null, marker(file, "recorded", lane.at))),
      lane.note ? h("div", { class: "row-meta trunc mt-1", title: str(lane.note) }, str(lane.note)) : null,
      h("div", { class: "row-meta dotted mt-1" }, meta.map((m) => h("span", null, m))),
      facts.length ? h("div", { class: "facts" }, facts) : null);
  }
  const laneSort = (a, b) => (STATES[a.state] || ["", 3.5])[1] - (STATES[b.state] || ["", 3.5])[1] || (parse(a.launchedAt) ?? 0) - (parse(b.launchedAt) ?? 0);
  function lanesSection(repo, file) {
    const lanes = arr(file.lanes).filter((l) => typeof l.id === "string");
    const active = ordered(`lanes:${repo}`, lanes.filter((l) => l.state !== "done").sort(laneSort), (l) => l.id);
    const done = lanes.filter((l) => l.state === "done").sort(laneSort);
    const open = !!S.doneOpen[repo];
    if (!lanes.length) return section(`lanes:${repo}`, "Lanes", null, null, empty("Foreman launched or recovered no lanes in its last briefing."));
    return section(`lanes:${repo}`, "Lanes", lanes.length, null, list([
      active.map((l) => laneCard(repo, file, l)),
      done.length ? h("li", { class: "list-group-item py-2" },
        h("button", { type: "button", class: "linkish text-secondary", "aria-expanded": open ? "true" : "false", "data-key": `done:${repo}`, onclick: () => { S.doneOpen[repo] = !open; render(); } },
          `${open ? "Hide" : "Show"} done lanes (${done.length})`)) : null,
      done.map((l) => { const li = laneCard(repo, file, l, "done-lane"); li.hidden = !open; return li; }),
    ]));
  }

  function environmentSection(repo, file) {
    const rank = (e) => ({ down: 0, healthy: 2 }[e.state] ?? 1);
    const items = ordered(`env:${repo}`, arr(file.environment).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i), (x) => str(x.e.name));
    return section(`env:${repo}`, "Environment", null, reqButton("Recheck environment", { request: "recheck-environment", repo }),
      items.length ? list(items.map(({ e }) => {
        const checked = !!e.health && e.source !== "recorded";
        const state = e.state === "healthy" ? "healthy" : e.state === "down" ? "down" : "not checked";
        const color = state === "healthy" ? "green" : state === "down" ? "red" : "secondary";
        return row(
          h("div", { class: "flex-fill" }, h("div", { class: "fw-medium" }, str(e.name)),
            e.address ? h("div", { class: "small" }, mono(str(e.address))) : null,
            e.detail ? h("div", { class: "small text-secondary" }, linkify(e.detail)) : null),
          h("div", { class: "d-flex align-items-center gap-1" },
            h("span", { class: `status status-${color}` }, h("span", { class: "status-dot", "aria-hidden": "true" }), state),
            checked ? marker(file, "health", e.read) : marker(file, "recorded", e.read || obj(file.refresh)?.at, "Recorded by Foreman, no health URL")));
      })) : empty("Foreman recorded no services for this repository."));
  }

  function relPath(file, path) {
    const p = str(path).replace(/\\/g, "/");
    const main = str(obj(file.repo) && file.repo.mainCheckout).replace(/\\/g, "/").replace(/\/+$/, "");
    const base = main.includes("/") ? main.slice(0, main.lastIndexOf("/")) : "";
    if (base && p.toLowerCase().startsWith(`${base.toLowerCase()}/`)) return p.slice(base.length + 1);
    return p;
  }
  function worktreesSection(repo, file) {
    const lanes = arr(file.lanes);
    const laneIndex = (id) => { const i = lanes.findIndex((l) => l.id === id); return i < 0 ? 999 : i; };
    const rank = (w) => ({ main: 0, lane: 1, review: 2 }[w.kind] ?? 3);
    const items = ordered(`wt:${repo}`, arr(file.worktrees).map((w, i) => ({ w, i }))
      .sort((a, b) => rank(a.w) - rank(b.w) || (a.w.kind === "lane" ? laneIndex(a.w.lane) - laneIndex(b.w.lane) : 0) || a.i - b.i), (x) => str(x.w.path));
    return section(`wt:${repo}`, "Worktrees", items.length || null, null,
      items.length ? list(items.map(({ w }) => {
        const lane = w.lane ? laneById(file, w.lane) : null;
        const purpose = w.kind === "main" ? "main checkout"
          : lane ? laneButton(repo, lane.id, str(lane.title) || lane.id, `wt:${repo}|${str(w.path)}`)
          : str(w.purpose) || "not from Foreman";
        const where = w.branch ? str(w.branch) : w.head ? `detached ${shortSha(w.head)}` : "";
        const cond = [num(w.uncommitted) ? plural(w.uncommitted, "uncommitted file") : null, str(w.condition) || null].filter(Boolean).join(", ");
        const remove = REMOVABLE.has(str(w.condition)) ? reqButton("Remove worktree", { request: "remove-worktree", repo, path: str(w.path) }) : null;
        return row(
          h("div", { class: "flex-fill" }, mono(relPath(file, w.path)),
            h("div", { class: "small text-secondary" }, where ? mono(where) : null, where ? ", " : "", purpose)),
          h("div", { class: "d-flex flex-wrap align-items-center gap-1 small" },
            cond ? h("span", { class: /removable|superseded/.test(cond) ? "text-warning" : "text-secondary" }, cond) : null,
            marker(file, "git", sourceState(file, "git")?.at)),
          remove ? h("div", { class: "w-100" }, remove) : null);
      })) : empty("Foreman recorded no worktrees for this repository."));
  }

  function workItemsSection(repo, file) {
    const items = arr(file.workItems);
    return section(`wi:${repo}`, "Work items", items.length || null, null,
      items.length ? list(items.map((w) => {
        const lane = w.lane ? laneById(file, w.lane) : null;
        return row(
          link(w.url, str(w.id), { class: "font-monospace" }),
          h("div", { class: "flex-fill" }, str(w.title), h("div", { class: "small text-secondary" },
            [str(w.state), w.assignee ? `assigned to ${str(w.assignee)}` : null].filter(Boolean).join(", "),
            lane ? [", lane ", laneButton(repo, lane.id, str(lane.title) || lane.id, `wi:${repo}|${str(w.id)}`)] : null)),
          marker(file, str(w.source) || str(w.tracker) || "tracker", w.read));
      })) : empty("Foreman matched no work items to today's lanes."));
  }

  function eventRow(repo, file, ev, i) {
    const lane = ev.lane ? laneById(file, ev.lane) : null;
    return row(
      h("span", { class: "small text-secondary" }, when(ev.at)),
      marker(file, ev.source, ev.at),
      h("div", { class: "flex-fill small" }, linkify(ev.text),
        lane ? [" ", laneButton(repo, lane.id, str(lane.title) || lane.id, `ev:${repo}|${i}`)] : null));
  }
  function activitySection(repo, file) {
    const events = arr(file.events).sort((a, b) => (parse(b.at) ?? 0) - (parse(a.at) ?? 0));
    const showAll = !!S.earlier[repo];
    const today = events.filter((e) => isToday(e.at));
    const shown = (showAll ? events : today).slice(0, 100);
    const hasEarlier = !showAll && events.length > today.length;
    return section(`act:${repo}`, "Activity", null, null,
      shown.length ? list(shown.map((ev, i) => eventRow(repo, file, ev, i))) : empty("No activity recorded today."),
      hasEarlier ? h("div", { class: "card-footer" }, h("button", { type: "button", class: "linkish", "data-key": `earlier:${repo}`, onclick: () => { S.earlier[repo] = true; render(); } }, "Show earlier")) : null);
  }

  // All repositories.
  function laneSignal(lane) {
    for (const pr of arr(lane.prs)) {
      const failed = num(obj(pr.checks)?.failed);
      if (failed) return h("span", { class: "text-danger" }, `CI failing: ${plural(failed, "check")}`);
    }
    for (const pr of arr(lane.prs)) if (headMoved(lane, pr)) return h("span", { class: "text-warning" }, "head moved");
    const act = obj(obj(lane.session)?.activity);
    if (act && /wait|input/.test(str(act.state))) return activityText(act);
    for (const pr of arr(lane.prs)) {
      const unresolved = num(obj(pr.threads)?.unresolved);
      if (unresolved) return plural(unresolved, "unresolved thread");
    }
    for (const pr of arr(lane.prs)) {
      const pending = num(obj(pr.checks)?.pending);
      if (pending) return `${plural(pending, "check")} pending`;
    }
    return "";
  }
  function renderAllView(main) {
    const repos = sortedEntries();
    const col = (card) => h("div", { class: "col-12" }, card);
    const rows = ordered("all:repos", repos, (e) => e.key).map((e) => {
      const f = e.status === "ok" ? e.file : null;
      const lanes = f ? arr(f.lanes) : [];
      const counts = {};
      for (const l of lanes) counts[l.state] = (counts[l.state] || 0) + 1;
      const laneText = Object.keys(STATES).filter((s) => counts[s]).map((s) => `${counts[s]} ${STATES[s][0].toLowerCase()}`).join(", ") || "none";
      const failingPrs = lanes.reduce((n, l) => n + arr(l.prs).filter((p) => num(obj(p.checks)?.failed)).length, 0);
      const down = f ? arr(f.environment).filter((x) => x.state === "down").length : 0;
      const r = f ? obj(f.refresh) || {} : {};
      const stale = f ? staleness(f) : null;
      return h("tr", { class: `cursor-pointer${isOld(e) ? " old" : ""}`, onclick: (ev) => { if (!ev.target.closest("button")) selectView(e.key); } },
        h("td", null, h("button", { type: "button", class: "linkish fw-medium", "data-key": `allrepo:${e.key}`, onclick: () => selectView(e.key) }, nameOf(e))),
        f ? [
          h("td", null, `${when(obj(f.briefing)?.at)}${hostPhrase(obj(f.briefing)?.host)}`),
          h("td", null, String(needs(f).length)),
          h("td", null, laneText),
          h("td", { class: failingPrs ? "text-danger" : null }, String(failingPrs)),
          h("td", { class: down ? "text-danger" : null }, String(down)),
          h("td", { class: stale ? "text-warning" : null }, `${when(r.at)}, ${pollingText(r.polling, true)}`),
        ] : h("td", { colspan: "6", class: "text-warning" }, e.status === "newer" ? "Written by a newer Foreman. Update Promptlings to read it." : `Could not be read: ${str(e.error)}`));
    });
    main.append(col(section("all:repos", "Repositories", repos.length, null,
      h("div", { class: "table-responsive" }, h("table", { class: "table card-table table-vcenter table-hover" },
        h("thead", null, h("tr", null, ["Repository", "Briefing", "Needs you", "Lanes", "Failing changes", "Services down", "Last refresh"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, rows))))));

    const merged = [];
    for (const e of repos) if (e.status === "ok") for (const item of needs(e.file)) merged.push({ repo: e.key, item });
    const items = ordered("all:needs", sortNeeds(merged), (x) => needKey(x.repo, x.item));
    main.append(col(section("all:needs", "Needs you", items.length || null, null,
      items.length ? list(items.map((x) => needItem(x.repo, fileOf(x.repo), x.item, true)))
        : empty("Nothing needs you. Lanes report in their own sessions."))));

    const lanes = [];
    for (const e of repos) if (e.status === "ok") for (const l of arr(e.file.lanes)) if (typeof l.id === "string") lanes.push({ repo: e.key, l });
    const sortedLanes = ordered("all:lanes", lanes.sort((a, b) => laneSort(a.l, b.l)), (x) => `${x.repo}|${x.l.id}`);
    main.append(col(section("all:lanes", "Lanes", lanes.length || null, null,
      lanes.length ? list(sortedLanes.map(({ repo, l }) => row(
        h("span", { class: "small text-secondary" }, nameOf(entry(repo))),
        stateBadge(l.state),
        h("div", { class: "flex-fill" }, laneButton(repo, l.id, str(l.title) || l.id, `alllane:${repo}|${l.id}`)),
        h("span", { class: "small" }, laneSignal(l)))))
        : empty("No lanes in any repository."))));
  }

  // Cockpit records. Schema 1 files have none, so their cockpit groups read as unavailable.
  const crsOf = (file) => (isV2(file) ? arr(file.changeRequests).filter((c) => str(c.id)) : []);
  const itemsOf = (file) => (isV2(file) ? arr(file.workItems).filter((w) => str(w.id)) : []);
  // An optional field shows only when its source supplied it; an unsupplied value is never shown as zero.
  const has = (rec, field) => (Array.isArray(rec.supplied) ? rec.supplied.includes(field) : rec[field] !== undefined && rec[field] !== null);
  const isOpen = (c) => !str(c.state) || c.state === "open";
  const crFailed = (c) => has(c, "checks") && (num(obj(c.checks)?.failed) ?? 0) > 0;
  const crConflicts = (c) => has(c, "conflicts") && c.conflicts === true;
  const crChanges = (c) => has(c, "changesRequested") && c.changesRequested === true;
  const crAuto = (c) => has(c, "autoMerge") && c.autoMerge === true;
  const approvalsOf = (c) => {
    const a = has(c, "approvals") ? obj(c.approvals) : null;
    return a && num(a.have) !== null && num(a.need) !== null ? { have: a.have, need: a.need } : null;
  };
  const crApproved = (c) => { const a = approvalsOf(c); return !!a && a.have >= a.need; };
  const crRef = (c) => str(c.ref) || `#${str(c.id)}`;
  const crName = (c) => `${crRef(c)} ${str(c.title)}`.trim();
  const itemName = (w) => `${str(w.id)} ${str(w.title)}`.trim();
  const byRank = (a, b) => (num(a.rank) ?? Infinity) - (num(b.rank) ?? Infinity) || str(a.id).localeCompare(str(b.id));
  const offNote = (off, hasRows) => h("p", { class: "text-warning small mb-2" }, h("span", { "aria-hidden": "true" }, "! "), `Unavailable: ${off.replace(/\.?$/, ".")}`,
    hasRows ? " Rows below are from the last read." : "");
  function crFacts(c) {
    const out = [];
    if (c.draft === true) out.push("draft");
    const ch = has(c, "checks") ? obj(c.checks) : null;
    if (ch) {
      const parts = [["passed", "passed"], ["failed", "failed"], ["pending", "pending"]].filter(([k]) => num(ch[k]) !== null).map(([k, t]) => `${ch[k]} ${t}`);
      if (parts.length) out.push(`checks ${parts.join(", ")}`);
    }
    const a = approvalsOf(c);
    if (a) out.push(`${a.have} of ${a.need} approvals`);
    if (crChanges(c)) out.push("changes requested");
    const t = has(c, "threads") ? num(obj(c.threads)?.unresolved) : null;
    if (t !== null) out.push(plural(t, "unresolved thread"));
    if (has(c, "conflicts") && typeof c.conflicts === "boolean") out.push(c.conflicts ? "has conflicts" : "no conflicts");
    if (crAuto(c)) out.push("merge when ready is on");
    if (has(c, "lastPushAt") && parse(c.lastPushAt) !== null) out.push(`pushed ${when(c.lastPushAt)}`);
    if (has(c, "lastCommentAt") && parse(c.lastCommentAt) !== null) out.push(`last comment ${when(c.lastCommentAt)}`);
    return out;
  }
  function iterationLine(file) {
    const it = isV2(file) ? obj(file.iteration) : null;
    if (!it) return null;
    const s = parse(it.start), e = parse(it.end);
    const all = itemsOf(file);
    const inIt = str(it.id) && all.some((w) => str(w.iteration)) ? all.filter((w) => str(w.iteration) === str(it.id)) : all;
    const done = inIt.filter((w) => w.column === "done").length;
    const bits = [str(it.name) || "Current iteration"];
    if (s !== null && e !== null && e >= s) {
      const days = Math.max(1, Math.ceil((e - s + 1) / DAY));
      const day = Math.min(days, Math.max(1, Math.floor((Date.now() - s) / DAY) + 1));
      bits.push(`day ${day} of ${days}`);
    }
    const out = [h("div", { class: "small text-secondary mb-1" }, `${bits.join(", ")}.`, inIt.length ? ` ${done} of ${plural(inIt.length, "work item")} done.` : "")];
    if (inIt.length) {
      const bar = h("div", { class: "progress-bar", role: "progressbar", "aria-label": "Iteration progress", "aria-valuemin": "0", "aria-valuemax": String(inIt.length), "aria-valuenow": String(done) });
      bar.style.width = `${Math.round((done / inIt.length) * 100)}%`;
      out.push(h("div", { class: "progress progress-sm mb-2" }, bar));
    }
    return out;
  }

  // Focus: what needs you now, in fixed groups. A group whose source cannot be read says so instead of looking empty.
  function focusGroups(repo, file) {
    const cs = crsOf(file).filter(isOpen);
    const its = itemsOf(file);
    const crRow = (c, verb, why, notEligible) => ({ id: str(c.id), name: crName(c), url: c.url, why, verb, notEligible: notEligible || null,
      tag: c.mine === true ? "yours" : "review", mk: () => marker(file, crSource(file, c), c.read) });
    const itemRow = (w, verb, why, notEligible) => ({ id: str(w.id), name: itemName(w), url: w.url, why, verb, notEligible: notEligible || null,
      tag: verb === "verify" ? "verify" : "move", mk: () => marker(file, str(w.source) || "tracker", w.read) });
    const reviews = cs.filter((c) => c.reviewRequested === true && c.mine !== true)
      .map((c) => crRow(c, "review", [str(c.author) ? `by ${str(c.author)}` : null, ...crFacts(c)].filter(Boolean).join(", ")));
    const mine = cs.filter((c) => c.mine === true && (crFailed(c) || crChanges(c) || crConflicts(c) || (crApproved(c) && !crAuto(c))))
      .map((c) => (crApproved(c) && !crFailed(c) && !crConflicts(c) && !crChanges(c)
        ? crRow(c, "merge-when-ready", crFacts(c).join(", "), c.draft === true ? "A draft cannot merge. Mark it ready first." : null)
        : crRow(c, "fix", crFacts(c).join(", "))));
    const env = (v) => (str(v.environment) ? ` on ${str(v.environment)}` : "");
    const moves = its.filter((w) => w.column === "testing" && obj(w.verify) && w.verify.passed === true)
      .map((w) => itemRow(w, "move-to-accepting", `Verify passed${env(w.verify)}${w.verify.at ? ` ${when(w.verify.at)}` : ""}. Each move is confirmed on its own.`));
    const verify = its.filter((w) => w.column === "testing" && obj(w.verify) && w.verify.passed !== true)
      .map((w) => {
        const v = w.verify;
        const why = [`In Testing${str(w.state) ? ` (${str(w.state)})` : ""}.`,
          v.deployedHead ? `Deployed${env(v)} at ${shortSha(v.deployedHead)}.` : str(v.environment) ? `Target ${str(v.environment)}.` : null,
          v.passed === false ? "The last verify did not pass." : null, v.lane ? `Verify lane ${str(v.lane)}.` : null].filter(Boolean).join(" ");
        return itemRow(w, "verify", why, str(v.off) || null);
      });
    return [
      { key: "reviews", title: "Waiting for your review", role: "code-host", rows: reviews },
      { key: "mine", title: "Your changes needing action", role: "code-host", rows: mine },
      { key: "lanes", title: "Lanes needing you", role: null, rows: sortNeeds(needs(file).map((item) => ({ repo, item }))) },
      { key: "moves", title: "Work items to move", role: "tracker", rows: moves, single: true },
      { key: "verify", title: "Ready to verify", role: "tracker", rows: verify },
    ];
  }
  const focusCount = (repo, file) => focusGroups(repo, file).reduce((n, g) => n + g.rows.length, 0);
  const targetBody = (request, repo, ids) => (request === "move-to-accepting" ? { request, repo, target: ids[0] } : { request, repo, targets: ids });
  function focusGroup(repo, file, g) {
    const panel = `focus:${repo}|${g.key}`;
    if (g.key === "lanes") {
      const items = ordered(panel, g.rows, (x) => needKey(x.repo, x.item));
      return section(panel, g.title, items.length, null, list(items.map((x) => needItem(repo, file, x.item, false))));
    }
    const off = roleOff(file, g.role);
    const selKey = `${repo}|${g.key}`;
    const rows = ordered(panel, g.rows, (r) => r.id);
    const eligible = rows.filter((r) => !r.notEligible).map((r) => r.id);
    const chosen = (S.sel[selKey] || []).filter((id) => eligible.includes(id));
    const canSelect = !g.single && !off && talkOn(repo) && eligible.length > 1;
    const bulk = [];
    if (!g.single) {
      for (const verb of [...new Set(rows.map((r) => r.verb))]) {
        const ids = rows.filter((r) => r.verb === verb && !r.notEligible).map((r) => r.id);
        const targets = chosen.length ? ids.filter((id) => chosen.includes(id)) : ids;
        if (targets.length < 2) continue;
        const body = targetBody(verb, repo, targets);
        const over = targets.length > MAX_TARGETS ? "At most five per request. Select up to five rows." : null;
        bulk.push(reqButton(`${VERBS[verb].label} for ${targets.length}`, body, {
          role: g.role, off: offReason(body, g.role) || over,
          items: rows.filter((r) => targets.includes(r.id)).map((r) => r.name),
        }));
      }
    }
    const toggle = (id, on) => {
      const cur = new Set(S.sel[selKey] || []);
      if (on) cur.add(id); else cur.delete(id);
      S.sel[selKey] = [...cur];
      render();
    };
    const bar = chosen.length ? h("div", { class: "alert alert-info d-flex flex-wrap align-items-center gap-2 mb-0 sel-bar", role: "status" },
      h("span", null, `${chosen.length} of ${MAX_TARGETS} selected. Group actions now apply only to selected rows.`),
      h("button", { type: "button", class: "btn btn-sm ms-auto", "data-key": `selclear:${selKey}`, onclick: () => { delete S.sel[selKey]; render(); } }, "Clear selection")) : null;
    const items = rows.map((r) => {
      const label = VERBS[r.verb].label;
      const body = targetBody(r.verb, repo, [r.id]);
      const pick = canSelect && !r.notEligible
        ? h("input", { type: "checkbox", class: "form-check-input mt-1 flex-none", "data-key": `sel:${selKey}|${r.id}`, "aria-label": `Select ${r.name}`,
          checked: chosen.includes(r.id), onchange: (e) => toggle(r.id, e.target.checked) })
        : canSelect ? h("span", { class: "sel-space flex-none", "aria-hidden": "true" }) : null;
      return h("li", { class: "list-group-item" },
        h("div", { class: "d-flex flex-wrap align-items-start gap-3" },
          pick,
          h("span", { class: "badge bg-secondary-lt flex-none mt-1" }, r.tag),
          h("div", { class: "flex-fill min-w-0" },
            h("div", { class: "d-flex align-items-baseline gap-2" }, h("span", { class: "row-title flex-fill min-w-0" }, link(r.url, r.name)), r.mk()),
            r.why ? h("div", { class: "row-meta" }, r.why) : null),
          h("div", { class: "ms-auto flex-none act-cell" }, reqButton(label, body, { role: g.role, notEligible: r.notEligible, items: [r.name], wrapClass: "justify-content-end" }))));
    });
    return section(panel, g.title, rows.length || null, bulk.length ? bulk : null,
      off ? offNote(off, rows.length > 0) : null, bar, rows.length ? list(items) : null);
  }
  function viewFocus(repo, file) {
    const groups = focusGroups(repo, file);
    const total = groups.reduce((n, g) => n + g.rows.length, 0);
    const out = [];
    if (!total) {
      out.push(section(`focus:${repo}`, "Focus", null, null,
        h("p", { class: "mb-2" }, "Nothing needs you. Lanes keep working in their own sessions."), iterationLine(file)));
    }
    for (const g of groups) if (g.rows.length || (g.role && roleOff(file, g.role))) out.push(focusGroup(repo, file, g));
    return out;
  }

  function viewLanes(repo, file) {
    return h("div", { class: "row g-3" },
      h("div", { class: "col-lg-8 d-flex flex-column gap-3" }, lanesSection(repo, file)),
      h("div", { class: "col-lg-4 d-flex flex-column gap-3" }, environmentSection(repo, file), worktreesSection(repo, file)));
  }

  function viewCrs(repo, file) {
    const off = roleOff(file, "code-host");
    const rank = (c) => (c.reviewRequested === true && c.mine !== true ? 0 : c.mine === true ? 1 : 2);
    const cs = crsOf(file).slice().sort((a, b) => rank(a) - rank(b) || crRef(a).localeCompare(crRef(b), undefined, { numeric: true }));
    const mineN = cs.filter((c) => c.mine === true).length, revN = cs.filter((c) => c.reviewRequested === true && c.mine !== true).length;
    const rows = cs.map((c) => {
      const lane = c.lane ? laneById(file, c.lane) : null;
      const meta = [
        h("span", null, "change request", str(c.nativeTerm) ? h("span", { class: "text-secondary" }, ` (${str(c.nativeTerm)})`) : null),
        str(c.author) ? h("span", null, str(c.author)) : null,
        h("span", null, c.mine === true ? "yours" : c.reviewRequested === true ? "waiting for your review" : "in scope"),
        h("span", null, human(c.state) || "open"),
        ...crFacts(c).map((t) => h("span", null, t)),
        str(c.head) ? h("span", null, mono(shortSha(c.head))) : null,
        str(c.base) ? h("span", null, "into ", mono(str(c.base))) : null,
        lane ? h("span", null, "lane ", laneButton(repo, lane.id, str(lane.title) || lane.id, `cr:${repo}|${str(c.id)}`)) : null,
      ];
      return h("li", { class: "list-group-item" },
        h("div", { class: "d-flex flex-wrap align-items-baseline gap-2" },
          h("span", { class: "row-title flex-fill min-w-0" }, link(c.url, crName(c))),
          crFailed(c) ? h("span", { class: "badge bg-red-lt" }, "\u00d7 checks failing") : null,
          crConflicts(c) ? h("span", { class: "badge bg-yellow-lt" }, "! conflicts") : null,
          marker(file, crSource(file, c), c.read)),
        h("div", { class: "row-meta dotted mt-1" }, meta));
    });
    return section(`crs:${repo}`, "Change requests", cs.length || null,
      cs.length ? h("span", { class: "small text-secondary" }, `${mineN} yours, ${revN} waiting for your review`) : null,
      off ? offNote(off, cs.length > 0) : null,
      cs.length ? list(rows) : off ? null : empty("No open change requests in scope."));
  }

  function verifyText(v) {
    const env = str(v.environment) ? ` on ${str(v.environment)}` : "";
    if (v.passed === true) return `\u2713 Verified${env}${v.at ? ` ${when(v.at)}` : ""}`;
    if (v.passed === false) return `\u00d7 Verify did not pass${env}${v.at ? ` ${when(v.at)}` : ""}`;
    return `Verify${env}${v.deployedHead ? `, deployed at ${shortSha(v.deployedHead)}` : ""}`;
  }
  function boardCard(repo, file, w) {
    const v = obj(w.verify);
    const lane = w.lane ? laneById(file, w.lane) : null;
    let act = null;
    if (w.column === "testing" && v && v.passed === true) {
      act = reqButton(VERBS["move-to-accepting"].label, { request: "move-to-accepting", repo, target: str(w.id) }, { role: "tracker", items: [itemName(w)] });
    } else if (w.column === "testing" && v) {
      act = reqButton(VERBS.verify.label, { request: "verify", repo, targets: [str(w.id)] }, { role: "tracker", notEligible: str(v.off) || null, items: [itemName(w)] });
    }
    return h("div", { class: "board-card" },
      h("div", { class: "d-flex gap-1 align-items-baseline" }, h("strong", { class: "flex-fill" }, link(w.url, str(w.id))), marker(file, str(w.source) || "tracker", w.read)),
      h("div", null, str(w.title)),
      h("div", { class: "small text-secondary" }, [str(w.type), str(w.state), str(w.assignee)].filter(Boolean).join(", ")),
      lane ? h("div", { class: "small" }, "Lane ", laneButton(repo, lane.id, str(lane.title) || lane.id, `item:${repo}|${str(w.id)}`)) : null,
      v ? h("div", { class: "small mt-1" }, verifyText(v)) : null,
      act ? h("div", { class: "mt-2" }, act) : null);
  }
  function viewItems(repo, file) {
    if (!isV2(file)) {
      return [section(`items:${repo}`, "Work items", null, null, offNote(OLDER, false)), workItemsSection(repo, file)];
    }
    const off = roleOff(file, "tracker");
    const its = itemsOf(file).slice().sort(byRank);
    const used = new Set(Object.values(obj(obj(entry(repo)?.profile)?.columns) || {}));
    const known = new Set(COLUMNS.map((c) => c[0]));
    const cols = COLUMNS.filter(([k]) => (k !== "testing" && k !== "accepting") || used.has(k) || its.some((w) => w.column === k));
    const col = (label, cards) => h("div", { class: "board-col", role: "group", "aria-label": `${label}, ${cards.length}` },
      h("h3", null, h("span", null, label), h("span", { class: "text-secondary" }, String(cards.length))), cards.map((w) => boardCard(repo, file, w)));
    const board = cols.map(([k, label]) => col(label, its.filter((w) => w.column === k)));
    const unmapped = its.filter((w) => !known.has(str(w.column)));
    if (unmapped.length) board.push(col("Not mapped", unmapped));
    return section(`items:${repo}`, "Work items", its.length || null, null,
      off ? offNote(off, its.length > 0) : null,
      iterationLine(file),
      its.length ? [h("p", { class: "small text-secondary mb-2" }, "Columns map tracker states chosen in Setup. Each column keeps the tracker's order."),
        unmapped.length ? h("p", { class: "small text-secondary mb-2" }, "Not mapped holds items whose tracker state has no column yet. Map it in Setup.") : null,
        h("div", { class: "board" }, board)] : off ? null : empty("No work items in scope."));
  }

  function viewDeploys(repo, file) {
    const off = roleOff(file, "deployments");
    const ds = (isV2(file) ? arr(file.deployments) : []).slice()
      .sort((a, b) => str(a.environment).localeCompare(str(b.environment)) || (parse(b.at) ?? 0) - (parse(a.at) ?? 0));
    return section(`deploys:${repo}`, "Deploys", ds.length || null, null,
      off ? offNote(off, ds.length > 0) : null,
      ds.length ? list(ds.map((d) => row(
        h("div", { class: "flex-fill min-w-0" },
          h("div", { class: "fw-medium" }, link(d.url, str(d.environment) || "environment")),
          h("div", { class: "row-meta dotted" },
            str(d.head) ? h("span", null, mono(shortSha(d.head))) : null,
            str(d.state) ? h("span", null, human(d.state)) : null,
            d.at ? h("span", null, `deployed ${when(d.at)}`) : null)),
        marker(file, str(d.source) || "deployments", d.read)))) : off ? null : empty("No deployments recorded."));
  }

  function viewTeam(repo, file) {
    const off = roleOff(file, "identity");
    const team = isV2(file) ? arr(file.team) : [];
    const cs = crsOf(file).filter(isOpen);
    const its = itemsOf(file);
    const lower = (s) => str(s).toLowerCase();
    const matched = new Set();
    const memberRow = (name, mine, doing, note) => row(
      h("div", { class: "flex-fill min-w-0" },
        h("div", { class: "fw-medium" }, name, note ? h("span", { class: "text-secondary fw-normal small" }, ` ${note}`) : null),
        h("div", { class: "small text-secondary" }, mine.length ? ["open ", mine.map((c, i) => [i ? ", " : "", link(c.url, crRef(c))])] : "no open change requests"),
        doing.length ? h("div", { class: "small text-secondary" }, `in progress: ${doing.map((w) => str(w.id)).join(", ")}`) : null),
      h("span", { class: "badge bg-secondary-lt flex-none" }, plural(mine.length, "change request")));
    const rows = team.map((m) => {
      const keys = new Set([str(m.name), str(m.id), ...arr(m.identities).map((i) => str(i.id))].filter(Boolean).map(lower));
      const mine = cs.filter((c) => keys.has(lower(c.author)));
      mine.forEach((c) => matched.add(c));
      const doing = its.filter((w) => w.column === "doing" && keys.has(lower(w.assignee)));
      const ids = arr(m.identities).length;
      return memberRow(str(m.name) || str(m.id), mine, doing, ids ? `(${plural(ids, "linked identity", "linked identities")})` : null);
    });
    const others = new Map();
    for (const c of cs) if (!matched.has(c) && str(c.author)) others.set(str(c.author), [...(others.get(str(c.author)) || []), c]);
    for (const [name, list2] of others) rows.push(memberRow(name, list2, [], "(not in the team list)"));
    return section(`team:${repo}`, "Team", team.length || null, h("span", { class: "small text-secondary" }, "Open change requests are counted by author"),
      off ? offNote(off, rows.length > 0) : null,
      rows.length ? list(rows) : off ? null : empty("No team recorded."));
  }

  // Nudges are drafted here from the last read. Nothing is stored and nothing is sent.
  function nudgesOf(file) {
    const out = [];
    for (const c of crsOf(file).filter(isOpen)) {
      const ref = crRef(c), title = str(c.title), url = safeUrl(c.url);
      const a = approvalsOf(c);
      if (c.mine === true && c.draft !== true && !crFailed(c) && !crConflicts(c) && a && a.have < a.need) {
        const left = a.need - a.have;
        out.push({ key: `rev:${str(c.id)}`, c, to: "reviewers",
          why: `${ref} waits on ${plural(left, "approval")}${has(c, "checks") ? ", with no failing checks" : ""}${has(c, "conflicts") ? " and no conflicts" : ""}.`,
          text: `Hi, could you take a look at ${ref} "${title}" when you have a moment? It needs ${plural(left, "more approval")}${has(c, "checks") ? " and no checks are failing" : ""}.${url ? ` ${url}` : ""}` });
      }
      const push = has(c, "lastPushAt") ? parse(c.lastPushAt) : null;
      const comment = has(c, "lastCommentAt") ? parse(c.lastCommentAt) : null;
      if (push !== null && comment !== null && comment > push) {
        const t = has(c, "threads") ? num(obj(c.threads)?.unresolved) : null;
        const tt = t ? `, ${plural(t, "unresolved thread")}` : "";
        if (c.mine === true) {
          out.push({ key: `you:${str(c.id)}`, c, to: "you", why: `Comments on ${ref} since your last push at ${when(push)}${tt}.`,
            text: `Reminder: ${ref} "${title}" has comments since my last push${tt}. Reply to them or push an update.${url ? ` ${url}` : ""}` });
        } else {
          const who = str(c.author);
          out.push({ key: `author:${str(c.id)}`, c, to: who || "the author", why: `Comments on ${ref} since the author's last push at ${when(push)}${tt}.`,
            text: `Hi${who ? ` ${who}` : ""}, there are comments on ${ref} "${title}" since the last push${tt}. Are you planning an update?${url ? ` ${url}` : ""}` });
        }
      }
    }
    return out;
  }
  function viewNudges(repo, file) {
    const off = roleOff(file, "code-host");
    const ns = nudgesOf(file);
    return section(`nudges:${repo}`, "Nudges", ns.length || null, h("span", { class: "small text-secondary" }, "Foreman drafts them. You send them."),
      off ? offNote(off, ns.length > 0) : null,
      ns.length ? list(ns.map((n) => h("li", { class: "list-group-item" },
        h("div", { class: "d-flex align-items-baseline gap-2" }, h("strong", { class: "flex-fill" }, `To ${n.to}`), marker(file, crSource(file, n.c), n.c.read)),
        h("div", { class: "row-meta" }, n.why),
        h("div", { class: "copy-text border rounded p-2 my-2 small" }, n.text),
        copyBtn(n.text, "Copy")))) : off ? null : empty("No nudges. Nothing is waiting on someone else."));
  }

  function viewUpdate(repo, file) {
    const u = isV2(file) ? obj(file.dailyUpdate) : null;
    const body = [];
    if (!isV2(file)) body.push(offNote(OLDER, false));
    if (!u) body.push(empty("No update written yet. Write my update drafts one from Foreman's records and the last refresh."));
    else {
      body.push(kv([["Reviews", str(u.reviews)], ["Written", u.at ? whenExact(u.at) : null], ["Run", str(u.runId) ? mono(str(u.runId)) : null]]));
      const plan = strs(u.plan).slice(0, 4);
      if (plan.length) body.push(h("h3", null, "Plan"), h("ul", null, plan.map((p) => h("li", null, p))));
      const un = strs(u.unavailable);
      if (un.length) body.push(h("p", { class: "text-warning small" }, h("span", { "aria-hidden": "true" }, "! "), `Not included because they could not be read: ${un.map(roleName).join(", ")}.`));
      if (str(u.text)) body.push(h("div", { class: "copy-text border rounded p-3 mb-3" }, str(u.text)));
    }
    body.push(h("div", { class: "d-flex flex-wrap gap-2 align-items-center mt-2" },
      u && str(u.text) ? copyBtn(str(u.text), "Copy") : null,
      reqButton(VERBS["daily-update"].label, { request: "daily-update", repo }, { always: true, primary: true }),
      h("span", { class: "small text-secondary" }, "Writes to your private Foreman storage. Posts nothing.")));
    return section(`update:${repo}`, "Daily update", null, h("span", { class: "small text-secondary" }, "Draft from Foreman's records and the last refresh"), body);
  }

  // Setup. Form values live in S.setup until saved, so a re-render keeps what was typed.
  const PREVIEW_FIELDS = [["install", "Install command"], ["start", "Start command"], ["cwd", "Working folder"], ["portVar", "Port variable"],
    ["ready", "Ready when this path answers"], ["timeoutSec", "Timeout (seconds)"]];
  function setupState(repo, file) {
    if (S.setup[repo]) return S.setup[repo];
    const p = obj(entry(repo)?.profile) || {};
    const roles = obj(p.roles) || {};
    const pv = obj(p.preview) || {};
    const columns = {};
    for (const [k, v] of Object.entries(obj(p.columns) || {})) if (typeof v === "string") columns[k] = v;
    // The status file reports the interval only while polling, so an unknown interval stays empty and is not sent unless edited.
    const every = num(obj(obj(file.refresh)?.polling)?.everyMin);
    const poll = every !== null ? String(every) : "";
    const f = { roles: {}, columns, preview: {}, autoOpen: p.autoOpen === true, poll, pollFrom: poll };
    for (const r of SETUP_ROLES) {
      const x = obj(roles[r]) || {};
      f.roles[r] = { tool: str(x.tool), scope: str(x.scope), everyMin: num(x.everyMin) !== null ? String(x.everyMin) : "" };
    }
    for (const [k] of PREVIEW_FIELDS) f.preview[k] = k === "timeoutSec" ? (num(pv.timeoutSec) !== null ? String(pv.timeoutSec) : "") : str(pv[k]);
    f.preview.pages = strs(pv.pages).join("\n");
    S.setup[repo] = f;
    return f;
  }
  function setupBody(repo, f) {
    const errs = [];
    const int = (v, lo, hi, label) => {
      const s = String(v).trim();
      if (!s) return undefined;
      const n = Number(s);
      if (!Number.isInteger(n) || n < lo || n > hi) { errs.push(`${label} must be a whole number from ${lo} to ${hi}.`); return undefined; }
      return n;
    };
    const roles = {};
    for (const r of SETUP_ROLES) {
      const x = f.roles[r];
      const o = { tool: x.tool };
      if (x.scope.trim()) o.scope = x.scope.trim();
      const e = int(x.everyMin, 1, 120, `${roleName(r)} read interval`);
      if (e !== undefined) o.everyMin = e;
      roles[r] = o;
    }
    const columns = {};
    for (const [k, v] of Object.entries(f.columns)) if (v) columns[k] = v;
    const preview = {};
    for (const [k, label] of PREVIEW_FIELDS) {
      if (k === "timeoutSec") { const t = int(f.preview.timeoutSec, 5, 600, label); if (t !== undefined) preview.timeoutSec = t; }
      else if (f.preview[k].trim()) preview[k] = f.preview[k].trim();
    }
    const pages = f.preview.pages.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    if (pages.length > 10) errs.push("List at most 10 preview pages.");
    if (pages.some((s) => s.length > 200)) errs.push("Each preview page is at most 200 characters.");
    if (pages.length) preview.pages = pages.slice(0, 10);
    const profile = { roles };
    if (Object.keys(columns).length) profile.columns = columns;
    if (Object.keys(preview).length) profile.preview = preview;
    profile.autoOpen = !!f.autoOpen;
    const body = { request: "setup", repo, profile };
    const poll = String(f.poll).trim() !== f.pollFrom ? int(f.poll, 1, 120, "Poll every") : undefined;
    if (poll !== undefined) body.pollMinutes = poll;
    if (JSON.stringify(body).length > 4000) errs.push("This setup is too long to send. Shorten the commands or scopes.");
    return { body, errs };
  }
  function viewSetup(repo, file) {
    const f = setupState(repo, file);
    const tools = isV2(file) ? arr(obj(file.setup)?.tools) : [];
    const id = (s) => `set-${repo.replace(/[^A-Za-z0-9_-]/g, "_")}-${s}`;
    const field = (key, label, input) => [h("label", { class: "form-label small mb-1 mt-2", for: id(key) }, label), input];
    const text = (key, value, set, attrs) => h("input", { class: "form-control form-control-sm", id: id(key), "data-key": id(key), value, maxlength: "500", oninput: (e) => set(e.target.value), ...attrs });
    const roleCols = SETUP_ROLES.map((r) => {
      const x = f.roles[r];
      const offered = tools.filter((t) => str(t.id) && strs(t.roles).includes(r));
      const known = !x.tool || offered.some((t) => str(t.id) === x.tool);
      const sel = h("select", { class: "form-select form-select-sm", id: id(`${r}-tool`), "data-key": id(`${r}-tool`), onchange: (e) => { x.tool = e.target.value; } },
        h("option", { value: "" }, "Not configured"),
        offered.map((t) => h("option", { value: str(t.id) }, str(t.name) || str(t.id))),
        known ? null : h("option", { value: x.tool }, `${x.tool} (not offered by Foreman now)`));
      sel.value = x.tool;
      const src = isV2(file) ? arr(file.sources).find((s) => s.role === r) : null;
      const st = src ? SOURCE_STATES[src.state] || [human(src.state) || "unknown", "?"] : null;
      return h("div", { class: "col-12 col-md-6 col-xl-3" },
        h("label", { class: "form-label mb-1", for: id(`${r}-tool`) }, roleName(r)), sel,
        field(`${r}-scope`, "Scope", text(`${r}-scope`, x.scope, (v) => { x.scope = v; }, { placeholder: "for example a project or board" })),
        field(`${r}-every`, "Read every (minutes)", text(`${r}-every`, x.everyMin, (v) => { x.everyMin = v; }, { type: "number", min: "1", max: "120", maxlength: null })),
        st ? h("div", { class: "small text-secondary mt-1" }, h("span", { "aria-hidden": "true" }, `${st[1]} `), `Now ${st[0]}`) : null,
        offered.length ? null : h("div", { class: "small text-secondary mt-1" }, "No connected tool offers this role."));
    });
    const states = [...new Set([...itemsOf(file).map((w) => str(w.state)).filter(Boolean), ...Object.keys(f.columns)])].sort();
    const colInputs = states.map((st, i) => {
      const s = h("select", { class: "form-select form-select-sm", id: id(`col-${i}`), "data-key": id(`col-${i}`), onchange: (e) => { f.columns[st] = e.target.value; } },
        h("option", { value: "" }, "Not mapped"), COLUMNS.map(([k, l]) => h("option", { value: k }, l)));
      s.value = f.columns[st] || "";
      return h("div", { class: "col-6 col-md-4 col-xl-3" }, h("label", { class: "form-label small mb-1", for: id(`col-${i}`) }, st), s);
    });
    const pvInputs = PREVIEW_FIELDS.map(([k, label]) => h("div", { class: "col-6 col-md-4" },
      field(`pv-${k}`, label, text(`pv-${k}`, f.preview[k], (v) => { f.preview[k] = v; },
        k === "timeoutSec" ? { type: "number", min: "5", max: "600", maxlength: null } : { class: "form-control form-control-sm font-monospace" }))));
    const errBox = h("div", { class: "small text-danger mt-2", role: "status" });
    const saved = parse(obj(entry(repo)?.profile)?.savedAt);
    const save = reqButton(VERBS.setup.label, { request: "setup", repo }, {
      always: true, primary: true,
      build: () => {
        const { body, errs } = setupBody(repo, f);
        errBox.textContent = errs.join(" ");
        return errs.length ? null : body;
      },
    });
    return section(`setup:${repo}`, "Setup", null, h("span", { class: "small text-secondary" }, saved !== null ? `Saved ${whenExact(obj(entry(repo).profile).savedAt)}` : "Not saved yet"),
      h("form", { onsubmit: (e) => e.preventDefault(), "aria-label": `Setup for ${nameOf(entry(repo))}` },
        h("p", { class: "small text-secondary" }, "Nothing is read for a role until it is saved. No credentials are stored. Tools appear here once Foreman finds them connected in its session."),
        isV2(file) ? null : offNote(`${OLDER}, so it lists no connected tools`, false),
        h("h3", { class: "mb-1" }, "Sources"),
        h("div", { class: "row g-3 mb-3" }, roleCols),
        h("h3", { class: "mb-1" }, "Tracker states to columns"),
        states.length ? h("div", { class: "row g-2 mb-3" }, colInputs)
          : h("p", { class: "small text-secondary" }, "No tracker states read yet. They appear here after the tracker is saved and read."),
        h("h3", { class: "mb-1" }, "Local preview"),
        h("p", { class: "small text-secondary mb-1" }, "Observers start the lane's app with these commands, wait for the ready path, then capture each page. Leave Start empty to turn previews off."),
        h("div", { class: "row g-2" }, pvInputs),
        field("pv-pages", "Pages to capture, one path per line (at most 10)",
          h("textarea", { class: "form-control form-control-sm font-monospace", id: id("pv-pages"), "data-key": id("pv-pages"), rows: "3", oninput: (e) => { f.preview.pages = e.target.value; } }, f.preview.pages)),
        h("h3", { class: "mb-1 mt-3" }, "Polling"),
        h("div", { class: "setup-narrow" }, field("poll", "Poll every (minutes)", text("poll", f.poll, (v) => { f.poll = v; }, { type: "number", min: "1", max: "120", maxlength: null, placeholder: f.pollFrom ? null : "Unchanged" }))),
        h("label", { class: "form-check mt-2" },
          h("input", { type: "checkbox", class: "form-check-input", "data-key": id("auto"), checked: f.autoOpen, onchange: (e) => { f.autoOpen = e.target.checked; } }),
          h("span", { class: "form-check-label" }, "Open this page on the first Foreman session of the day")),
        h("div", { class: "d-flex flex-wrap gap-2 align-items-center mt-3" }, save,
          h("button", { type: "button", class: "btn btn-sm", "data-key": id("reset"), onclick: () => { delete S.setup[repo]; render(); } }, "Discard changes")),
        errBox));
  }

  function viewActivity(repo, file) { return activitySection(repo, file); }

  const VIEW_FN = { focus: viewFocus, lanes: viewLanes, crs: viewCrs, items: viewItems, deploys: viewDeploys, team: viewTeam, nudges: viewNudges, update: viewUpdate, setup: viewSetup, activity: viewActivity };
  function selectPage(k) {
    if (S.page === k) return;
    S.page = k;
    writeHash();
    render();
  }
  function renderViews() {
    const ul = $("views");
    const show = repoView();
    ul.parentElement.hidden = !show;
    if (!show) { ul.replaceChildren(); return; }
    const n = focusCount(S.view, fileOf(S.view));
    ul.replaceChildren(...VIEWS.map(([k, label]) => h("li", { class: "nav-item" },
      h("button", { type: "button", class: `nav-link${S.page === k ? " active" : ""}`, "data-key": `page:${k}`, "aria-current": S.page === k ? "page" : null, onclick: () => selectPage(k) },
        label, k === "focus" && n ? h("span", { class: "badge bg-blue text-blue-fg ms-2" }, h("span", { class: "visually-hidden" }, ", waiting: "), String(n)) : null))));
  }
  function renderSources() {
    const box = $("sources");
    const file = repoView() ? fileOf(S.view) : null;
    box.hidden = !file;
    if (!file) { box.replaceChildren(); return; }
    const ago = (at) => { const t = parse(at); return t !== null ? `read ${duration(Date.now() - t)} ago` : "not read yet"; };
    let rows;
    if (isV2(file)) {
      rows = arr(file.sources).map((s) => {
        const st = SOURCE_STATES[s.state] || [human(s.state) || "unknown", "?"];
        return h("div", { class: "src-row" },
          h("span", { class: "src-role" }, roleName(s.role)),
          h("span", { class: "src-tool" }, str(s.tool) || "built in"),
          h("span", { class: s.state === "available" ? "src-state" : "src-state is-off" }, h("span", { "aria-hidden": "true" }, `${st[1]} `), st[0]),
          h("span", { class: "text-secondary" }, ago(s.at), num(s.everyMin) ? `, every ${s.everyMin} min` : ""),
          s.state !== "available" && str(s.reason) ? h("span", { class: "src-reason small text-secondary" }, str(s.reason)) : null);
      });
    } else {
      rows = Object.entries(obj(file.sources) || {}).filter(([, s]) => obj(s)).map(([name, s]) => h("div", { class: "src-row" },
        h("span", { class: "src-tool" }, name),
        h("span", { class: s.state === "unavailable" ? "src-state is-off" : "src-state" }, h("span", { "aria-hidden": "true" }, s.state === "unavailable" ? "! " : "\u2713 "), human(s.state) || "unknown"),
        h("span", { class: "text-secondary" }, ago(s.at)),
        s.state === "unavailable" && str(s.reason) ? h("span", { class: "src-reason small text-secondary" }, str(s.reason)) : null));
      rows.unshift(h("p", { class: "small text-secondary mb-2" }, `${OLDER}. Change requests, work items, deploys and the team are not read until Foreman is updated.`));
    }
    box.replaceChildren(
      h("div", { class: "card-header" }, h("h2", { class: "card-title" }, "Sources"),
        h("div", { class: "card-actions small text-secondary" }, "Readers run each poll for sources that are due")),
      h("div", { class: "card-body" }, rows.length ? h("div", { class: "src-list" }, rows) : empty("No sources recorded.")));
  }

  function renderMain() {
    const main = $("main");
    main.replaceChildren();
    if (S.locked) {
      main.append(h("div", { class: "col-12" }, h("div", { class: "card" }, h("div", { class: "card-body" },
        h("h2", { class: "card-title" }, "Open the dashboard from Foreman's address."),
        h("p", null, "This page shows your Foreman status only to you. Open the address from Foreman's latest briefing; this browser remembers it until the dashboard restarts.")))));
      return;
    }
    if (!S.data) return;
    if (!entries().length) {
      const s = obj(S.data.server) || {};
      main.append(h("div", { class: "col-12" }, h("div", { class: "card" }, h("div", { class: "card-body" },
        h("h2", { class: "card-title" }, "Start your first briefing"),
        h("p", null, "Select Foreman in your agent host, for example ", h("code", null, "copilot --agent foreman"), ". This page updates on its own when the first briefing is written."),
        kvRows([["Address", mono(str(s.url))], ["Version", str(s.version)], ["Status directory", mono(str(s.statusDir))]])))));
      return;
    }
    if (S.view === "all") { renderAllView(main); return; }
    const file = fileOf(S.view);
    if (!file) return;
    const out = (VIEW_FN[S.page] || VIEW_FN.focus)(S.view, file);
    main.append(h("div", { class: "col-12 d-flex flex-column gap-3" }, out));
  }

  function renderLegend() {
    const legend = $("legend");
    legend.hidden = !entries().length;
    const file = S.view && S.view !== "all" ? fileOf(S.view) : null;
    const key = (cls, word, text) => h("span", null, h("span", { class: `mk legend ${cls} me-1` }, word), text);
    legend.replaceChildren(
      key("mk-rec", "recorded", "Foreman's own record"),
      key("mk-chk", "checked", "read from its source at Foreman's last refresh"),
      key("mk-un", "unavailable", "Foreman could not read the source, so the last value read is shown"),
      h("span", null, "Each marker shows its time; hover or focus it for the source."),
      ...(file ? [h("span", null, `Polling: ${pollingText(obj(file.refresh)?.polling)}`)] : []));
  }

  // Lane detail, shown in a Tabler offcanvas.
  function part(title, mk, ...body) { return h("section", { class: "mb-4" }, h("h3", { class: "d-flex align-items-center gap-2 mb-2" }, title, mk), ...body); }
  const kv = (pairs) => h("dl", { class: "row mb-2" }, pairs.filter((p) => p && p[1] !== null && p[1] !== undefined && p[1] !== "").map(([k, v]) => [
    h("dt", { class: "col-sm-4 text-secondary fw-normal" }, k), h("dd", { class: "col-sm-8 mb-1" }, v)]));
  const cut = (text) => { const s = str(text); return s.length > 600 ? [s.slice(0, 600), h("span", { class: "text-secondary" }, " ... more in the note")] : s; };
  const plainList = (items) => h("ul", { class: "list-unstyled mb-2" }, items);
  const plainRow = (...kids) => h("li", { class: "d-flex flex-wrap align-items-start gap-2 py-1 border-bottom" }, ...kids);
  const unavailNote = (text) => h("p", { class: "text-warning small" }, text);
  function checkDuration(v) {
    if (typeof v === "string") return v;
    const s = num(v);
    if (s === null) return "";
    return s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`;
  }
  function detailBody(repo, file, d) {
    const lane = d.lane;
    const session = obj(lane.session) || {};
    const wi = obj(lane.workItem);
    const wiItem = wi ? arr(file.workItems).find((w) => str(w.id) === str(wi.id)) : null;
    const prs = arr(lane.prs);
    const moved = prs.some((pr) => headMoved(lane, pr));
    const acts = [reqButton("Refresh this lane", { request: "refresh-lane", repo, lane: lane.id })];
    // A lead's lanes are steered from the lead's session, so only refresh is offered here.
    if (!lane.lead) {
      if (lane.state === "failed" || lane.state === "blocked") acts.push(reqButton("Recover this lane", { request: "recover-lane", repo, lane: lane.id }));
      if (lane.state === "prepared") acts.push(reqButton("Launch this lane", { request: "launch-lane", repo, lane: lane.id }));
      if (moved) acts.push(reqButton("Review the new head", { request: "review-new-head", repo, lane: lane.id }));
    }
    const lead = leadOf(file, lane);
    const leadSession = lead ? obj(lead.session) || {} : {};

    const out = [];
    out.push(part("Summary", marker(file, "recorded", lane.at),
      kv([
        ["Recorded", [str(lane.note), lane.at ? h("span", { class: "text-secondary" }, ` ${when(lane.at)}`) : null]],
        ["Agent", str(lane.agent)],
        ["Domain", str(lane.domain)],
        ["Lead", lane.lead ? (leadSession.url ? link(leadSession.url, leadName(file, lane)) : leadName(file, lane)) : null],
        ["Session", session.name || session.url ? [link(session.url, str(session.name) || "session"), obj(session.activity) ? h("span", { class: "text-secondary" }, `, ${activityText(session.activity)}`) : null] : null],
        ["Work item", wi ? [wiItem && wiItem.url ? link(wiItem.url, str(wi.id)) : str(wi.id), wiItem && wiItem.title ? ` ${str(wiItem.title)}` : ""] : null],
        ["Launched", lane.launchedAt ? `${when(lane.launchedAt)}${hostPhrase(obj(file.briefing)?.host)}` : null],
        ["Worktree", lane.worktree ? mono(str(lane.worktree)) : null],
      ]),
      h("div", { class: "d-flex flex-wrap gap-2" }, acts)));

    out.push(part("Observation", lane.observation ? h("span", { class: "badge bg-secondary-lt" }, "observer") : null, ...observationParts(repo, file, lane)));

    const cp = obj(lane.checkpoint);
    if (unavailable(file, "memory")) {
      out.push(part("Latest checkpoint", marker(file, "memory", cp && cp.read),
        unavailNote(`Checkpoints were unavailable at Foreman's last refresh: ${str(sourceState(file, "memory")?.reason) || "no reason given"}.`)));
    } else if (!cp) {
      out.push(part("Latest checkpoint", null, empty("No checkpoint saved for this lane yet. Lanes save one at decisions, verified outcomes and handoffs.")));
    } else {
      const sections = obj(cp.sections) || {};
      const before = cp.match === "branch" && parse(cp.at) !== null && parse(lane.launchedAt) !== null && parse(cp.at) < parse(lane.launchedAt);
      out.push(part("Latest checkpoint", marker(file, "memory", cp.read, `Checkpoint saved ${when(cp.at)}, read by Foreman at ${whenExact(cp.read)}`),
        h("h4", null, str(cp.title) || "Untitled checkpoint"),
        kv([
          ["Saved", [when(cp.at), before ? note("saved before this lane launched", "bg-yellow-lt") : null]],
          ["Matched", cp.match ? `matched by ${str(cp.match)}` : null],
          ["Status", str(cp.status)],
        ]),
        CHECKPOINT_SECTIONS.filter(([k]) => str(sections[k])).map(([k, label]) => h("div", { class: "mb-2" }, h("div", { class: "fw-medium" }, label), cut(sections[k]))),
        cp.permalink ? h("div", { class: "mb-2" }, h("div", { class: "fw-medium" }, "Permalink"), mono(str(cp.permalink))) : null));
    }

    const git = obj(lane.git);
    if (lane.branch || git) {
      const commits = arr(git && git.commits).slice(0, 20);
      const paths = (git && Array.isArray(git.paths) ? git.paths.filter((p) => typeof p === "string") : []).slice(0, 20);
      const total = num(git && git.uncommitted) ?? paths.length;
      out.push(part("Branch", marker(file, "git", git && git.read),
        unavailable(file, "git") ? unavailNote(`git was unavailable at Foreman's last refresh: ${str(sourceState(file, "git")?.reason)}. Values below are from the last read.`) : null,
        kv([
          ["Branch", lane.branch ? [mono(str(lane.branch)), lane.base ? [" from ", mono(str(lane.base))] : null] : null],
          ["Ahead, behind", git && (num(git.ahead) !== null || num(git.behind) !== null) ? `${num(git.ahead) ?? "?"} ahead, ${num(git.behind) ?? "?"} behind` : null],
          ["Last commit", git && git.lastCommitAt ? when(git.lastCommitAt) : null],
          ["Uncommitted", git && num(git.uncommitted) !== null ? plural(git.uncommitted, "file") : null],
        ]),
        commits.length ? [h("h4", null, "Commits since base"), plainList(commits.map((c) => plainRow(
          mono(shortSha(c.sha)),
          h("span", { class: "flex-fill" }, str(c.subject)), h("span", { class: "text-secondary small" }, when(c.at)))))] : null,
        paths.length ? [h("h4", null, "Uncommitted files"), plainList([paths.map((p) => plainRow(mono(p))),
          total > paths.length ? plainRow(h("span", { class: "text-secondary" }, `and ${total - paths.length} more`)) : null])] : null));
    }

    if (prs.length) {
      out.push(part("Change requests", null, prs.map((pr) => prDetail(file, lane, pr))));
    } else {
      out.push(part("Change requests", null, empty("No change request for this lane yet.")));
    }

    const timeline = arr(d.events).map((e) => ({ at: e.at, source: e.source, text: e.text }));
    if (cp && cp.at && !unavailable(file, "memory")) timeline.push({ at: cp.at, source: "memory", text: `Checkpoint saved: ${str(cp.title)}` });
    for (const c of arr(git && git.commits)) timeline.push({ at: c.at, source: "git", text: `Commit ${shortSha(c.sha)} ${str(c.subject)}` });
    timeline.sort((a, b) => (parse(b.at) ?? 0) - (parse(a.at) ?? 0));
    out.push(part("Timeline", null, timeline.length
      ? plainList(timeline.slice(0, 50).map((e) => plainRow(h("span", { class: "text-secondary small" }, when(e.at)), marker(file, e.source, e.at), h("span", { class: "flex-fill small" }, linkify(e.text)))))
      : empty("No events recorded for this lane.")));

    return { lane, body: out };
  }
  function prDetail(file, lane, pr) {
    const source = crSource(file, pr);
    const c = obj(pr.checks) || {};
    const t = obj(pr.threads);
    const failing = arr(c.failing);
    const passing = Array.isArray(c.passing) ? c.passing : [];
    const reviews = arr(pr.reviews);
    return h("div", { class: "mb-3" },
      h("h4", { class: "d-flex flex-wrap align-items-center gap-1" }, link(pr.url, `#${str(pr.number) || "?"} ${str(pr.title)}`), marker(file, source, pr.read)),
      unavailable(file, source) ? unavailNote(`Change request details were unavailable at Foreman's last refresh: ${str(sourceState(file, source)?.reason)}. Values below are from the last read.`) : null,
      kv([
        ["State", [pr.draft ? "draft, " : "", human(pr.state)].join("")],
        ["Branches", pr.headRef || pr.base ? [mono(str(pr.headRef) || "?"), " into ", mono(str(pr.base) || "?")] : null],
        ["Diff", num(pr.additions) !== null ? `+${pr.additions} / -${num(pr.deletions) ?? 0} in ${plural(num(pr.files) ?? 0, "file")}` : null],
        ["Review", pr.reviewDecision ? human(pr.reviewDecision) : null],
        ["Reviews", reviews.length ? reviews.map((r, i) => [i ? ", " : "", `${str(r.author || r.reviewer) || "someone"}: ${human(r.state)}`]) : null],
        ["Threads", t ? `${num(t.unresolved) ?? 0} unresolved, ${num(t.outdated) ?? 0} outdated` : null],
        ["Merge", pr.mergeable || pr.mergeState ? [human(pr.mergeable), pr.mergeState ? `, ${human(pr.mergeState)}` : ""].join("") : null],
        ["Reviewed head", pr.reviewedHead ? [mono(shortSha(pr.reviewedHead)), ", current ", mono(shortSha(pr.head)),
          headMoved(lane, pr) ? note("head moved", "bg-yellow-lt") : h("span", { class: "text-success" }, ", matches")] : null],
        ["Checks", `${num(c.passed) ?? 0} passed, ${num(c.failed) ?? 0} failed, ${num(c.pending) ?? 0} pending`],
      ]),
      failing.map((f) => h("div", { class: "border rounded p-2 mb-2" },
        h("div", { class: "d-flex flex-wrap align-items-center gap-2" },
          h("span", { class: "fw-medium" }, str(f.name)), f.workflow ? h("span", { class: "text-secondary" }, str(f.workflow)) : null,
          h("span", { class: "text-danger" }, human(f.conclusion) || "failed"), f.duration !== undefined ? h("span", { class: "text-secondary" }, checkDuration(f.duration)) : null,
          f.url ? h("span", { class: "ms-auto" }, link(f.url, "log")) : null),
        arr(f.annotations).slice(0, 5).map((a) => h("div", { class: "small mt-1" },
          link(a.url, `${str(a.path)}${a.line ? `:${str(a.line)}` : ""}`, { class: "font-monospace" }), " ", str(a.message))))),
      passing.length ? h("details", null, h("summary", null, plural(passing.length, "passing check")),
        plainList(passing.map((p) => plainRow(typeof p === "string" ? p : [str(p.name), p.url ? [" ", link(p.url, "log")] : null])))) : null);
  }

  const offcanvas = () => window.tabler.Offcanvas.getOrCreateInstance($("detail"));
  function renderDetail() {
    const box = $("detail");
    if (!S.lane || !S.view || S.view === "all") {
      if (S.detailShown) { S.detailShown = false; offcanvas().hide(); }
      $("lane-askbox").hidden = true;
      return;
    }
    const file = fileOf(S.view);
    const body = $("detail-body");
    const scroll = body.scrollTop;
    if (!file || !S.detail || S.detail.lane?.id !== S.lane) {
      $("detail-kind").textContent = "";
      $("dtitle").textContent = "Loading lane detail";
      $("detail-state").replaceChildren();
      body.replaceChildren();
    } else {
      const { lane, body: parts } = detailBody(S.view, file, S.detail);
      $("detail-kind").textContent = LANE_KINDS[lane.kind] || human(lane.kind) || "Lane";
      $("dtitle").textContent = str(lane.title) || lane.id;
      $("detail-state").replaceChildren(stateBadge(lane.state));
      body.replaceChildren(...parts);
    }
    body.scrollTop = scroll;
    renderLaneAsk();
    if (!S.detailShown) { S.detailShown = true; offcanvas().show(); }
    box.setAttribute("aria-busy", S.detail ? "false" : "true");
  }
  // The lane ask form is static markup outside the re-rendered detail body, so a render never detaches it.
  function renderLaneAsk() {
    const on = talkOn(S.view);
    $("lane-askbox").hidden = false;
    const forLane = `${S.view}|${S.lane}`;
    if (S.laneAskFor !== forLane) { S.laneAskFor = forLane; $("lane-ask-text").value = ""; }
    $("lane-ask-text").placeholder = `Ask Foreman about ${S.detail?.lane?.title ? str(S.detail.lane.title) : "this lane"}`;
    const st = reqState(laneAskBody(""));
    const sb = $("lane-ask-send");
    sb.disabled = !on || !!(st && st.until);
    sb.textContent = st && st.until ? st.text : "Send";
    const status = $("lane-ask-status");
    if (!on) setStatus(status, "small mt-1 text-secondary", talkReason(S.view));
    else if (st && st.kind === "error") setStatus(status, "small mt-1 text-danger", [str(st.text).replace(/\.?$/, "."), " Your text is kept, so you can send it again."]);
    else setStatus(status, "small mt-1", []);
  }

  // Navigation.
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    return { view: p.get("view") === "all" ? "all" : p.get("repo"), lane: p.get("lane"), page: p.get("page") };
  }
  function writeHash() {
    const p = new URLSearchParams();
    if (S.view === "all") p.set("view", "all");
    else if (S.view) p.set("repo", S.view);
    if (S.view && S.view !== "all" && S.page !== "focus") p.set("page", S.page);
    if (S.lane) p.set("lane", S.lane);
    const hash = p.toString() ? `#${p}` : "";
    S.hash = hash;
    if (location.hash !== hash) history.replaceState(null, "", hash || location.pathname);
  }
  function defaultView() {
    const ok = sortedEntries().filter((e) => e.status === "ok");
    if (!entries().length) return null;
    let best = null;
    for (const e of ok) if (needs(e.file).length && (!best || needs(e.file).length > needs(best.file).length)) best = e;
    return (best || ok[0] || sortedEntries()[0]).key;
  }
  function resolveView() {
    if (!entries().length) { S.view = null; S.lane = null; return; }
    if (S.view !== "all" && !entry(S.view)) { S.view = defaultView(); S.lane = null; }
    if (S.lane && !laneById(fileOf(S.view), S.lane)) { S.lane = null; S.detail = null; }
  }
  function selectView(key) {
    if (S.view !== key) { S.lastNeeds = null; S.order = {}; }
    S.view = key;
    S.lane = null;
    S.detail = null;
    writeHash();
    render();
    loadTalk(key);
    const menu = $("side-menu");
    if (menu.classList.contains("show")) window.tabler.Collapse?.getInstance?.(menu)?.hide();
  }
  async function openLane(repo, id, opener) {
    if (S.view !== repo) { S.view = repo; S.lastNeeds = null; S.order = {}; loadTalk(repo); }
    S.lane = id;
    S.detail = null;
    S.opener = opener || null;
    writeHash();
    render();
    await loadDetail();
    render();
  }
  function closeLane() {
    const opener = S.opener;
    S.lane = null;
    S.detail = null;
    S.opener = null;
    writeHash();
    render();
    const target = opener && document.querySelector(`[data-key="${CSS.escape(opener)}"]`);
    if (target) target.focus();
  }

  // Data.
  async function loadState() {
    try {
      const response = await api("/api/state");
      if (response.status === 401) { lock(); return; }
      if (!response.ok) return;
      S.data = await response.json();
    } catch { return; }
    if (S.view === null) {
      const hash = readHash();
      S.view = hash.view === "all" || (hash.view && entry(hash.view)) ? hash.view : defaultView();
      S.lane = hash.lane && S.view !== "all" && laneById(fileOf(S.view), hash.lane) ? hash.lane : null;
      if (PAGES.has(hash.page)) S.page = hash.page;
      writeHash();
      loadTalk(S.view);
    }
    resolveView();
    if (S.lane) await loadDetail();
    render();
  }
  async function loadDetail() {
    if (!S.lane || !S.view) return;
    try {
      const response = await api(`/api/lane?repo=${encodeURIComponent(S.view)}&lane=${encodeURIComponent(S.lane)}`);
      if (response.status === 404) { S.lane = null; S.detail = null; writeHash(); return; }
      if (response.ok) S.detail = await response.json();
    } catch {}
  }
  async function loadTalk(repo) {
    if (!repo || repo === "all") return;
    let talk = { connected: false };
    try {
      const response = await api(`/api/talk?repo=${encodeURIComponent(repo)}`);
      if (response.ok) { const json = await response.json(); if (json && json.connected) talk = json; }
    } catch { return; }
    const before = JSON.stringify(S.talk[repo] || null);
    S.talk[repo] = talk;
    if (JSON.stringify(talk) !== before) render();
  }
  let events = null;
  function lock() {
    S.locked = true;
    // Data from the previous server instance can no longer be verified, so the locked page shows none of it.
    S.data = null;
    S.detail = null;
    S.lane = null;
    S.lastNeeds = null;
    if (events) { events.close(); events = null; }
    render();
  }
  function connect() {
    if (S.locked) return;
    events = new EventSource(`/events?key=${encodeURIComponent(pageKey)}`);
    events.addEventListener("hello", () => { setOffline(false); loadState(); loadTalk(S.view); });
    events.addEventListener("state", () => loadState());
    events.addEventListener("talk", () => loadTalk(S.view));
    events.onerror = () => {
      if (!events) return;
      setOffline(true);
      // A refused key also closes the stream; asking for the state tells the two apart.
      if (events.readyState === EventSource.CLOSED) { events.close(); events = null; loadState(); setTimeout(connect, 5000); }
    };
  }
  function setOffline(value) {
    if (S.offline === value) return;
    S.offline = value;
    document.body.classList.toggle("offline", value);
    render();
  }

  function announce() {
    if (!S.view) return;
    const count = needsCount(S.view);
    if (S.lastNeedsView === S.view && S.lastNeeds !== null && count !== S.lastNeeds) {
      $("live").textContent = `Needs you: ${count}, ${count > S.lastNeeds ? "up" : "down"} from ${S.lastNeeds}`;
    }
    S.lastNeeds = count;
    S.lastNeedsView = S.view;
  }

  // Tooltips are delegated from the body; instances on elements about to be replaced are disposed first.
  function disposeTips() {
    for (const el of document.querySelectorAll('[data-bs-toggle="tooltip"]')) window.tabler.Tooltip.getInstance(el)?.dispose();
  }

  function render() {
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.key : null;
    let selection = null;
    try { if (active && typeof active.selectionStart === "number") selection = [active.selectionStart, active.selectionEnd]; } catch {}
    const y = window.scrollY;
    S.deferred = false;
    disposeTips();
    renderHeader();
    renderBanners();
    renderViews();
    renderSources();
    renderKpis();
    renderMain();
    renderLegend();
    renderDetail();
    announce();
    if (focusKey && document.activeElement !== active) {
      const el = document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        if (selection && el.setSelectionRange) { try { el.setSelectionRange(selection[0], selection[1]); } catch {} }
      }
    }
    window.scrollTo(0, y);
  }

  // Events.
  new window.tabler.Tooltip(document.body, { selector: '[data-bs-toggle="tooltip"]' });
  document.addEventListener("pointerover", (e) => {
    const panel = e.target.closest ? e.target.closest("[data-panel]") : null;
    const next = panel ? panel.dataset.panel : null;
    if (next === S.hover) return;
    const pending = S.deferred;
    S.hover = next;
    if (pending) render();
  });
  document.documentElement.addEventListener("pointerleave", () => {
    const pending = S.deferred;
    S.hover = null;
    if (pending) render();
  });
  $("tabs").addEventListener("keydown", (e) => {
    const tabs = [...$("tabs").querySelectorAll("[role=tab]")];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") j = (i + 1) % tabs.length;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") j = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = tabs.length - 1;
    if (j !== null) { e.preventDefault(); tabs[j].focus(); }
  });
  $("home").addEventListener("click", (e) => {
    e.preventDefault();
    if (S.data) selectView(defaultView());
  });
  $("refresh-all").addEventListener("click", () => confirmAct("Refresh now", { request: "refresh", repo: S.view }));
  $("confirm-go").addEventListener("click", () => {
    const p = S.pending;
    S.pending = null;
    if (window.tabler && window.tabler.Modal) window.tabler.Modal.getOrCreateInstance($("confirm")).hide();
    if (p) send(p.body);
  });
  $("confirm").addEventListener("hidden.bs.modal", () => {
    S.pending = null;
    const back = S.confirmFrom && document.querySelector(`[data-key="${CSS.escape(S.confirmFrom)}"]`);
    if (back && !back.disabled) back.focus();
    else $("main").focus({ preventScroll: true });
  });
  $("ask").addEventListener("submit", async (e) => {
    e.preventDefault();
    const box = $("ask-text");
    const text = box.value.trim();
    if (!text || !S.view || S.view === "all") return;
    if (await send(askBody(text))) box.value = "";
  });
  $("ask-text").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("ask").requestSubmit(); }
  });
  $("lane-ask").addEventListener("submit", async (e) => {
    e.preventDefault();
    const box = $("lane-ask-text");
    const text = box.value.trim();
    if (!text || !S.lane || !S.view || S.view === "all") return;
    if (await send(laneAskBody(text))) box.value = "";
  });
  $("lane-ask-text").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("lane-ask").requestSubmit(); }
  });
  $("detail-close").addEventListener("click", () => closeLane());
  // Escape, the backdrop and the close button all end here; the offcanvas owns the focus trap.
  $("detail").addEventListener("hidden.bs.offcanvas", () => { S.detailShown = false; if (S.lane) closeLane(); });
  $("detail").addEventListener("shown.bs.offcanvas", () => $("dtitle").focus());
  window.addEventListener("hashchange", () => {
    if (location.hash === S.hash) return;
    if (new URLSearchParams(location.hash.slice(1)).has("key")) { location.reload(); return; }
    const hash = readHash();
    const view = hash.view === "all" || (hash.view && entry(hash.view)) ? hash.view : defaultView();
    const page = PAGES.has(hash.page) ? hash.page : "focus";
    if (view !== S.view) { S.page = page; selectView(view); }
    else if (page !== S.page) { S.page = page; writeHash(); render(); }
    if (hash.lane && view !== "all" && laneById(fileOf(view), hash.lane)) openLane(view, hash.lane, null);
    else if (S.lane) closeLane();
  });
  // Print on paper in Tabler's stock light theme; the dark overrides are scoped to data-bs-theme=dark.
  window.addEventListener("beforeprint", () => document.documentElement.setAttribute("data-bs-theme", "light"));
  window.addEventListener("afterprint", () => document.documentElement.setAttribute("data-bs-theme", "dark"));
  setInterval(() => { if (!S.locked) { loadTalk(S.view); render(); } }, 30000);

  if (!pageKey) lock();
  else { loadState(); connect(); }
})();
