"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const S = {
    data: null, view: null, lane: null, detail: null, offline: false,
    doneOpen: {}, earlier: {}, req: {}, dref: {}, lastNeeds: null, lastNeedsView: null,
    hover: null, order: {}, deferred: false, opener: null, hash: null, locked: false,
    page: "board", sel: {}, pending: null, sort: {}, filter: {}, more: {}, announced: null, drawer: null, specOpen: false, drafts: {}, reader: null, readerOpener: null,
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
  // Roles the collector reads. Provider names never appear in code, only as data from the view.
  const ROLES = { lanes: "Lane sessions", codeHost: "Code host", merged: "Merged changes", deploys: "Deploys", tracker: "Tracker" };
  const FILE_ROLES = {
    "code-host": "Code host", tracker: "Tracker", deployments: "Deployments", identity: "Identity",
    git: "Git", sessions: "Lane sessions", memory: "Checkpoints", health: "Health checks",
  };
  const roleName = (role) => ROLES[role] || FILE_ROLES[role] || human(role) || "Source";
  // [words, icon, tone]. The icon and the words carry the state; color only repeats it.
  const SRC_STATES = {
    ok: ["read", "\u2713", "ok"], waiting: ["waiting for the first read", "\u25cb", "wait"], cached: ["showing the last saved read", "\u25cb", "wait"],
    "auth-expired": ["sign-in expired", "!", "bad"], "rate-limited": ["rate limited", "!", "bad"], "not-configured": ["not configured", "\u2013", "off"],
    error: ["read failed", "\u00d7", "bad"], failed: ["read failed", "\u00d7", "bad"], unsupported: ["unsupported", "\u2013", "off"],
    "status-file": ["from Foreman's status file", "\u2261", "ok"], off: ["turned off", "\u2013", "off"],
  };
  const STAGES = {
    ready: ["ready to merge", "\u2713", "ok"], review: ["in review", "\u25cb", "wait"], changes: ["changes asked", "\u00d7", "bad"],
    blocked: ["blocked", "!", "bad"], draft: ["draft", "\u2013", "off"], merged: ["merged", "\u2713", "ok"], closed: ["closed", "\u2013", "off"],
  };
  const STAGE_ORDER = { ready: 0, blocked: 1, changes: 2, review: 3, draft: 4, merged: 5, closed: 6 };
  const CI = { failing: ["CI failing", "\u00d7", "bad"], running: ["CI running", "\u25cb", "wait"], passing: ["CI passing", "\u2713", "ok"], none: ["no CI", "\u2013", "off"] };
  const CI_ORDER = { failing: 0, running: 1, none: 2, passing: 3 };
  const ACTIVITY = {
    busy: ["working", "\u25cf", "wait"], waiting: ["waiting for input", "!", "bad"], idle: ["idle", "\u25cb", "off"],
    stopped: ["stopped", "\u2013", "off"], ended: ["ended", "\u2013", "off"],
  };
  // The sidebar's four groups. Every view is reached from here.
  const NAV = [
    ["Lanes", [["board", "Board"], ["inbox", "Inbox"], ["focus", "Focus"], ["reviews", "Reviews"]]],
    ["Delivery", [["crs", "Change requests"], ["deploys", "Deploys"], ["spend", "Spend"]]],
    ["Team", [["team", "Team"], ["nudges", "Nudges"], ["update", "Daily update"]]],
    ["Setup", [["connections", "Connections"], ["activity", "Activity"], ["phone", "Phone access"]]],
  ];
  const VIEWS = NAV.flatMap((g) => g[1]);
  const PAGES = new Set(VIEWS.map((v) => v[0]));
  // Addresses saved before the Board name the Lanes and Work items tabs, which the Board replaces.
  const LEGACY_PAGES = { lanes: "board", items: "board" };
  const pageOf = (k) => (PAGES.has(k) ? k : LEGACY_PAGES[k] || "board");
  // Pages read from the lane store, which need no status file.
  const STORE_PAGES = new Set(["board", "inbox", "spend", "phone", "reviews"]);
  const PHASES = ["Specify", "Review spec", "Implement", "Spar", "PR open", "Done"];
  // [symbol, tone] for each attention category. The word comes with the lane, so no state is colour alone.
  const ATTENTION = {
    authorization: ["!", "bad"], judgment: ["?", "bad"], outside: ["!", "bad"], recovering: ["\u21bb", "wait"],
    dependency: ["\u2026", "off"], moving: ["\u25b6", "ok"], done: ["\u2713", "ok"],
  };
  const NEEDS_YOU = new Set(["authorization", "judgment", "outside"]);
  const HOSTS = { "copilot-app": "Copilot app", "copilot-cli": "Copilot CLI", "claude-code": "Claude Code", unknown: "Unknown host" };
  const hostName = (k) => HOSTS[k] || human(k) || "Unknown host";
  const GROUP_BY = [["none", "None"], ["repo", "Repository"], ["project", "Tracker project"], ["parent", "Parent work item"]];
  const INBOX_GROUPS = [["authorization", "Needs your authorization"], ["judgment", "Needs your judgment"], ["outside", "Needs action outside the session"]];
  const COLUMNS = [["todo", "To do"], ["doing", "Doing"], ["testing", "Testing"], ["accepting", "Accepting"], ["blocked", "Blocked"], ["done", "Done"]];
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
    connect: { label: "Set up connections", writes: "Asks Foreman to set up or repair this repository's connections (code host, tracker, deploys and team). Foreman writes the settings to its own profile for this repository.", never: "Stores no credentials, and this page posts no settings." },
    refresh: { label: "Ask Foreman to refresh lanes", writes: "Asks Foreman to refresh now, reading its lanes, checkpoints and observers.", never: "Changes nothing in any source." },
    "refresh-lane": { label: "Refresh lane", writes: "Asks Foreman to read this lane again now.", never: "Changes nothing in the lane." },
    "recover-lane": { label: "Recover lane", writes: "Asks Foreman to recover this lane's session, or to report why it cannot.", never: "A restart or other destructive step comes back to you as a decision." },
    "launch-lane": { label: "Launch lane", writes: "Asks Foreman to start this prepared lane with its recorded agent and inputs.", never: "Assigns Foreman to no work lane." },
    "review-new-head": { label: "Review new head", writes: "Asks Foreman to start a new review pass for the current head and retire the superseded one.", never: "Posts no review, comment or approval." },
    "recheck-environment": { label: "Recheck", writes: "Asks Foreman to run the readiness checks again.", never: "A needed restart is still your decision." },
    "remove-worktree": { label: "Remove worktree", writes: "Asks Foreman to remove this one worktree after checking it is inside the review folder and unused.", never: "Removes nothing else." },
    ask: { label: "Ask Foreman", writes: "Sends these words to Foreman, which starts the lane through Factory.", never: "Merges nothing; the lane's specification still waits for your approval." },
    "resume-lane": { label: "Open in session", writes: "Asks Foreman to bring this lane's session to the front, or to resume it in the same session if it has ended.", never: "Starts no second session for the lane and sends nothing to it." },
  };
  const TRIGGERS = { briefing: "briefing", wait: "lane tools", request: "your request", oversight: "lane state change" };
  const REMOVABLE = new Set(["superseded head", "PR merged, removable", "PR closed, removable"]);
  const CHECKPOINT_SECTIONS = [["next", "Next action"], ["blockers", "Blockers"], ["remaining", "Remaining work"], ["decisions", "Decisions"], ["verification", "Verification"]];

  // Building blocks. Every value from a status file or the collector goes in as text.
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
  // replaceChildren and append stringify anything that is not a Node, so lists built with conditional parts go through this, as h()'s kids do.
  const nodes = (...xs) => xs.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false && x !== "");
  const str = (v) => (typeof v === "string" ? v : typeof v === "number" && Number.isFinite(v) ? String(v) : "");
  const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const arr = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  const ids = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
  const strs = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : []);
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
  const human = (v) => str(v).toLowerCase().replace(/[_-]+/g, " ");
  const low = (v) => str(v).toLowerCase();
  const shortSha = (v) => str(v).slice(0, 7);
  const shaEq = (a, b) => { const x = low(a), y = low(b); return !!x && !!y && (x.startsWith(y) || y.startsWith(x)); };
  const clip = (s, n) => { const t = str(s); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}\u2026` : t; };
  const isJson = (x) => { try { JSON.parse(x); return true; } catch { return false; } };
  // A lane's own words as plain text: Markdown emphasis and code marks dropped, and a message made only of raw tool replies summarized.
  function plain(s) {
    const t = str(s).trim();
    const lines = t.split(/\r?\n/).map((x) => x.trim().replace(/^(?:\d+[.)]|[-*])\s+/, "").replace(/^`+|`+$/g, "").trim()).filter(Boolean);
    if (lines.length && lines.every((x) => /^[[{]/.test(x) && isJson(x))) return `Ended with ${plural(lines.length, "raw tool reply", "raw tool replies")} and no message`;
    return t.replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, "$2").replace(/`([^`\n]*)`/g, "$1");
  }
  function safeUrl(url) {
    if (typeof url !== "string") return null;
    try { const u = new URL(url); return u.protocol === "http:" || u.protocol === "https:" ? u.href : null; } catch { return null; }
  }
  // A link to a record the dashboard can read opens in the drawer; Ctrl, Shift or the middle button still opens its source.
  function link(url, text, attrs) {
    const u = safeUrl(url);
    if (!u) return h("span", attrs ? { class: attrs.class, title: attrs.title } : null, text);
    const { external, ...rest } = attrs || {};
    const r = external ? null : readerOf(u);
    if (!r) return h("a", { href: u, target: "_blank", rel: "noopener noreferrer", ...rest }, text);
    return h("a", { href: u, target: "_blank", rel: "noopener noreferrer", ...rest, "data-reader": r.kind,
      onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); openReader({ ...r, url: u }, e.currentTarget); } }, text);
  }
  const same = (a, b) => str(a).toLowerCase() === str(b).toLowerCase();
  // Which repository's readers can show this address, and as what.
  function readerOf(u) {
    let x;
    try { x = new URL(u); } catch { return null; }
    const local = localUrl(u);
    if (local) {
      if (/^\/api\/screenshot$/.test(x.pathname)) return { kind: "shot", src: local };
      return ["localhost", "127.0.0.1"].includes(location.hostname) ? { kind: "page", src: local } : null;
    }
    const seg = x.pathname.split("/").filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
    // Azure DevOps addresses come as dev.azure.com/org/project/... or org.visualstudio.com/project/...
    const host = x.hostname.toLowerCase();
    const adoOrg = host === "dev.azure.com" ? seg[0] : host.endsWith(".visualstudio.com") ? host.split(".")[0] : null;
    const adoRest = host === "dev.azure.com" ? seg.slice(1) : seg;
    const orgName = (o) => { const t = str(o).replace(/\/+$/, ""); try { const u = new URL(t); return u.hostname.endsWith(".visualstudio.com") ? u.hostname.split(".")[0] : u.pathname.split("/").filter(Boolean)[0]; } catch { return t; } };
    for (const e of entries()) {
      const cfg = obj(V(e.key).config) || {};
      const ch = obj(cfg.codeHost), tr = obj(cfg.tracker);
      if (ch && str(ch.provider) === "azure-devops") {
        if (adoOrg && same(adoOrg, orgName(ch.org)) && same(adoRest[0], ch.project)) {
          const [a, b, c, d] = adoRest.slice(1);
          const q = x.searchParams;
          if (a === "_git" && same(b, ch.name) && same(c, "pullrequest") && /^\d{1,12}$/.test(str(d))) return { repo: e.key, kind: "pr", id: d };
          if (a === "_git" && same(b, ch.name) && !c && q.get("path")) {
            const path = str(q.get("path")).replace(/^\/+/, "");
            const version = str(q.get("version")) || (ch.main ? `GB${ch.main}` : "");
            if (path && version && /^[\w.\/-]{1,200}$/.test(version)) return { repo: e.key, kind: "file", id: version, path, line: q.get("line") || undefined };
          }
          if (a === "_build" && b === "results" && /^\d{1,12}$/.test(str(q.get("buildId")))) return { repo: e.key, kind: "run", id: q.get("buildId") };
        }
      } else if (ch && same(ch.host || "github.com", x.hostname) && same(seg[0], ch.owner) && same(seg[1], ch.name)) {
        const [a, b, c, d, f] = seg.slice(2);
        const n = (v) => (/^\d{1,12}$/.test(str(v)) ? v : null);
        if (a === "pull" && n(b)) return { repo: e.key, kind: "pr", id: b };
        if (a === "issues" && n(b)) return { repo: e.key, kind: "issue", id: b };
        if (a === "actions" && b === "runs" && n(c) && /^jobs?$/.test(str(d)) && n(f)) return { repo: e.key, kind: "job", id: f };
        if (a === "actions" && b === "runs" && n(c)) return { repo: e.key, kind: "run", id: c };
        if (a === "runs" && n(b)) return { repo: e.key, kind: "job", id: b };
        if (a === "blob" && b && seg.length > 4) return { repo: e.key, kind: "file", id: b, path: seg.slice(4).join("/"), line: (x.hash.match(/^#L(\d+)/) || [])[1] };
      }
      if (tr && str(tr.provider) === "azure-devops") {
        const at = adoRest.indexOf("_workitems");
        if (adoOrg && same(adoOrg, orgName(tr.org)) && same(adoRest[0], tr.project) && at >= 0 && adoRest[at + 1] === "edit" && /^\d{1,12}$/.test(str(adoRest[at + 2]))) return { repo: e.key, kind: "work", id: adoRest[at + 2] };
      }
      if (tr && str(tr.provider) === "jira" && tr.site) {
        let site = null;
        try { site = new URL(str(tr.site)).hostname; } catch {}
        const key = seg[0] === "browse" ? seg[1] : x.searchParams.get("selectedIssue");
        if (site && same(site, host) && /^[A-Z][A-Z0-9_]{0,30}-\d{1,9}$/.test(str(key))) return { repo: e.key, kind: "jira", id: key };
      }
    }
    return null;
  }
  function linkify(text) {
    return str(text).split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => {
      if (i % 2 === 0) return part;
      const m = part.match(/^(.*?)([.,;:!?)\]]*)$/);
      return [link(m[1], m[1]), m[2]];
    });
  }

  // Times.
  const parse = (v) => { const t = typeof v === "string" ? Date.parse(v) : typeof v === "number" ? v : NaN; return Number.isFinite(t) ? t : null; };
  const pad = (n) => String(n).padStart(2, "0");
  const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  function when(v) {
    const t = parse(v);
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
    const d = new Date(t), now = new Date();
    const time = `${hm(d)}:${pad(d.getSeconds())}`;
    if (d.toDateString() === now.toDateString()) return time;
    if (now - d < 6 * DAY && now - d > 0) return `${d.toLocaleDateString(undefined, { weekday: "short" })} ${time}`;
    return `${when(t)} ${time}`;
  }
  function duration(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return `${m} min`;
    if (m < 48 * 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`;
    return `${Math.round(m / 1440)} days`;
  }
  const ago = (v) => { const t = parse(v); if (t === null) return ""; const ms = Date.now() - t; return ms < 45000 ? "just now" : `${duration(ms)} ago`; };
  // Compact age for dense tables: 5m, 3h, 12d.
  const age = (v) => {
    const t = parse(v);
    if (t === null) return "";
    const m = Math.max(0, Math.round((Date.now() - t) / 60000));
    return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
  };
  const isToday = (v) => { const t = parse(v); return t !== null && new Date(t).toDateString() === new Date().toDateString(); };

  // Repositories.
  const entries = () => (S.data && Array.isArray(S.data.repos) ? S.data.repos : []);
  const entry = (key) => entries().find((e) => e.key === key) || null;
  const fileOf = (key) => { const e = entry(key); return e && e.status === "ok" ? e.file : null; };
  const viewOf = (key) => { const e = entry(key); return e ? obj(e.view) : null; };
  const V = (key) => viewOf(key) || {};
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

  // Sources, as the collector reports them in view.sources.
  const srcList = (repo) => arr(V(repo).sources);
  const srcOf = (repo, role) => srcList(repo).find((s) => s.role === role) || null;
  const srcDef = (s) => SRC_STATES[str(s && s.state)] || [human(s && s.state) || "unknown", "?", "bad"];
  function srcFacts(s) {
    const [label, icon, tone] = srcDef(s);
    const bits = [];
    const at = parse(s.at);
    if (s.state === "ok") bits.push(at !== null ? `read ${ago(at)}` : "read");
    else if (s.state === "status-file" || s.state === "off") bits.push(label);
    else {
      bits.push(label);
      bits.push(at !== null ? `last read ${when(at)}` : "never read");
      if (parse(s.retryAt) !== null && parse(s.retryAt) > Date.now()) bits.push(`retry ${when(s.retryAt)}`);
    }
    const reason = s.state === "ok" || s.state === "status-file" ? "" : str(s.reason);
    return { icon, tone, label, text: bits.join(", "), reason, never: at === null };
  }
  // One compact line per section: which sources fed it, how fresh, and why one cannot be read.
  // Only the Sources strip passes full: every other line states the source's state and leaves the reason to that strip.
  function srcLine(repo, roles, full) {
    const v = viewOf(repo);
    if (!v) {
      return h("div", { class: "card-src" }, h("span", { class: "src-chip tone-wait" }, h("span", { class: "src-icon", "aria-hidden": "true" }, "\u25cb"),
        " The dashboard's collector has not read this repository yet. It reads while this page is open."));
    }
    const list = roles.map((r) => srcOf(repo, r)).filter(Boolean);
    if (!list.length) return null;
    return h("div", { class: "card-src" }, list.map((s) => {
      const f = srcFacts(s);
      return h("span", { class: `src-chip tone-${f.tone}` },
        h("span", { class: "src-icon", "aria-hidden": "true" }, f.icon), " ",
        h("span", { class: "fw-medium" }, roleName(s.role)), str(s.provider) ? h("span", { class: "text-secondary" }, ` (${str(s.provider)})`) : null,
        `: ${f.text}`, f.reason && full ? h("span", { class: "src-reason" }, `. ${f.reason.replace(/\.?$/, ".")}`) : null);
    }));
  }
  // A Foreman status file may also list its own sources (git, memory, health); those notes stay in the lane detail.
  function fileSrc(file, id) {
    const k = low(id).replace(/[^a-z]/g, "");
    return arr(file && file.sources).find((s) => low(s.id).replace(/[^a-z]/g, "") === k || low(s.role).replace(/[^a-z]/g, "") === k) || null;
  }
  const fileSrcOff = (file, id) => { const s = fileSrc(file, id); return s && s.state && s.state !== "available" ? s : null; };
  // A small time stamp with the provenance in its tooltip.
  function stamp(at, tip) {
    const t = when(at);
    if (!t) return null;
    const words = tip || `Recorded ${whenExact(at)}`;
    return h("span", { class: "mk ms-1", tabindex: "0", "data-bs-toggle": "tooltip", "data-bs-title": words, "aria-label": words }, t);
  }

  // Records from the collector's view.
  const indexCache = new WeakMap();
  function index(repo) {
    const v = viewOf(repo);
    if (!v) return { prs: new Map(), items: new Map() };
    let ix = indexCache.get(v);
    if (ix) return ix;
    const prs = new Map();
    for (const c of [...arr(v.linked), ...arr(v.merged), ...arr(v.changeRequests)]) prs.set(crNum(c), c);
    const items = new Map(arr(v.workItems).map((w) => [str(w.id), w]));
    ix = { prs, items };
    indexCache.set(v, ix);
    return ix;
  }
  const crNum = (c) => str(c.number) || str(c.id);
  const crRef = (c) => str(c.ref) || `#${crNum(c)}`;
  const crName = (c) => `${crRef(c)} ${str(c.title)}`.trim();
  const isOpen = (c) => !str(c.state) || c.state === "open";
  const openCrs = (repo) => arr(V(repo).changeRequests).filter(isOpen);
  const itemRef = (w) => str(w.ref) || str(w.id);
  const itemName = (w) => `${str(w.id)} ${str(w.title)}`.trim();
  const approvalsOf = (c) => {
    const a = obj(c.approvals);
    return a && num(a.have) !== null && num(a.need) !== null ? { have: a.have, need: a.need } : null;
  };
  function ciOf(c) {
    const ch = obj(c.checks);
    if (!ch) return null;
    if (CI[ch.state]) return ch.state;
    if (num(ch.failed)) return "failing";
    if (num(ch.pending)) return "running";
    if (num(ch.passed)) return "passing";
    return "none";
  }
  const threadsOf = (c) => num(obj(c.threads)?.unresolved);
  function stageOf(c) {
    if (STAGES[c.stage]) return c.stage;
    if (c.state === "merged" || c.state === "closed") return c.state;
    if (c.draft === true) return "draft";
    if (c.changesRequested === true) return "changes";
    const a = approvalsOf(c);
    if (a && a.have < a.need) return "review";
    if (ciOf(c) === "failing" || c.conflicts === true) return "blocked";
    return "ready";
  }
  const isMe = (repo, login) => !!login && low(login) === low(V(repo).me);
  function members(repo) { return arr(obj(obj(V(repo).config)?.team)?.members); }
  function personName(repo, login) {
    if (!str(login)) return "someone";
    const m = members(repo).find((x) => low(x.login) === low(login));
    if (m && str(m.name)) return str(m.name);
    return str(login).replace(/_[a-z0-9]+$/i, "").replace(/\[bot\]$/, "");
  }
  const assigneeName = (w) => (typeof w.assignee === "string" ? w.assignee : str(obj(w.assignee)?.name));
  // Lanes that name a change request or work item, from the collector's lane links.
  function lanesFor(repo, kind, id) {
    const out = [];
    for (const [laneId, l] of Object.entries(obj(V(repo).lanes) || {})) if (ids(obj(l)?.[kind]).includes(String(id))) out.push(laneId);
    return out;
  }

  // Chips: an icon and words for every state, color only repeats them.
  function chip(def, text, attrs) {
    return h("span", { class: `chip tone-${def[2]}`, ...attrs }, h("span", { class: "chip-icon", "aria-hidden": "true" }, def[1]), ` ${text ?? def[0]}`);
  }
  const stageDef = (s) => STAGES[s] || [human(s) || "unknown", "?", "off"];
  const stageChip = (c) => chip(stageDef(stageOf(c)));
  function ciChip(c) {
    const s = ciOf(c);
    if (!s) return null;
    const ch = obj(c.checks) || {};
    const extra = s === "failing" && num(ch.failed) ? ` (${ch.failed})` : s === "running" && num(ch.pending) ? ` (${ch.pending})` : "";
    const failing = arr(ch.failing).map((f) => str(f.name)).filter(Boolean);
    return chip(CI[s], `${CI[s][0]}${extra}`, failing.length ? { title: `Failing: ${failing.join(", ")}` } : null);
  }
  function apprChip(c) {
    const a = approvalsOf(c);
    if (!a) return null;
    return chip(a.have >= a.need ? ["", "\u2713", "ok"] : ["", "\u25cb", "wait"], `${a.have}/${a.need} approvals`);
  }
  function threadChip(c) {
    const t = threadsOf(c);
    return t ? chip(["", "\u2026", "wait"], plural(t, "thread")) : null;
  }
  function prChip(repo, number, opts) {
    const o = opts || {};
    const pr = index(repo).prs.get(String(number));
    if (!pr) return h("span", { class: "chip tone-off", title: "Not in the collector's records" }, `#${number}`);
    const s = stageOf(pr);
    const def = stageDef(s);
    const words = `${crRef(pr)} ${str(pr.title)}, ${def[0]}${pr.state === "merged" && obj(pr.deploy) ? `, ${deployWords(pr.deploy.stage)}` : ""}`;
    return link(pr.url, [h("span", { class: "chip-icon", "aria-hidden": "true" }, def[1]), ` ${crRef(pr)}`, o.title ? h("span", { class: "chip-title" }, ` ${clip(pr.title, o.title)}`) : null],
      { class: `chip tone-${def[2]}`, title: words, "aria-label": words });
  }
  function itemChip(repo, id) {
    const w = index(repo).items.get(String(id));
    if (!w) return h("span", { class: "chip tone-off" }, str(id));
    const col = COLUMNS.find((c) => c[0] === w.column);
    const words = `${itemRef(w)} ${str(w.title)}${col ? `, ${col[1]}` : ""}`;
    return link(w.url, [h("span", { class: "chip-icon", "aria-hidden": "true" }, w.column === "done" ? "\u2713" : w.column === "blocked" ? "!" : "\u25a1"), ` ${str(w.id)}`],
      { class: `chip tone-${w.column === "done" ? "ok" : w.column === "blocked" ? "bad" : "off"}`, title: words, "aria-label": words });
  }
  function deployWords(stage) {
    const s = str(stage);
    const [kind, env] = s.includes(":") ? s.split(":") : [s, ""];
    if (kind === "on") return `on ${env}`;
    if (kind === "deploying") return `deploying to ${env}`;
    if (kind === "awaiting") return `waiting for ${env}`;
    return human(s) || "merged";
  }


  // Observation by Foreman's background observers, kept beside the lane's note and checkpoint.
  const OBS_STATES = { current: ["current", "\u2713", "ok"], running: ["observing", "\u25cb", "wait"], stale: ["stale", "!", "bad"], failed: ["failed", "\u00d7", "bad"] };
  const previewDef = (pv) => {
    const p = obj(pv);
    if (!p) return null;
    return [PREVIEW_STATES[p.state] || human(p.state) || "Unknown", p.state === "ready" ? "\u2713" : p.state === "not-configured" ? "\u2013" : "!", p.state === "ready" ? "ok" : p.state === "not-configured" ? "off" : "bad"];
  };
  const shotUrl = (repo, id) => `/api/screenshot?repo=${encodeURIComponent(repo)}&id=${encodeURIComponent(str(id))}&key=${encodeURIComponent(pageKey)}`;
  const shotsOf = (lane) => arr(obj(obj(lane.observation)?.preview)?.screenshots).filter((s) => /^[A-Za-z0-9._-]{1,120}$/.test(str(s.id)));
  function observationParts(repo, lane) {
    const ob = obj(lane.observation);
    if (!ob) return [empty("No observation yet. Foreman's observers read active lanes in the background while Foreman runs.")];
    const st = OBS_STATES[ob.state] || [human(ob.state) || "unknown", "?", "off"];
    const out = [];
    out.push(h("p", { class: "small text-secondary mb-2" }, "Written by a background observer. It sits beside the note and checkpoint and never marks a lane done."));
    out.push(kv([
      ["State", [chip(st), ob.failedStep ? ` at ${str(ob.failedStep)}` : ""]],
      ["Revision", ob.revision ? mono(shortSha(ob.revision)) : null],
      ["Finished", ob.finishedAt ? whenExact(ob.finishedAt) : ob.startedAt ? `started ${whenExact(ob.startedAt)}` : null],
      ["What changed", str(ob.changed)],
      ["Next", str(ob.next)],
      ["Blocker", str(ob.blocker) ? chip(["", "!", "bad"], str(ob.blocker)) : null],
    ]));
    const ev = arr(ob.evidence);
    if (ev.length) {
      out.push(h("h4", null, "Evidence"), plainList(ev.map((x) => plainRow(
        chip(x.ran === false ? ["", "!", "wait"] : ["", "\u2713", "ok"], x.ran === false ? "cited, not run" : "ran"),
        h("span", { class: "flex-fill" }, str(x.text)), str(x.result) ? h("span", { class: "text-secondary small" }, str(x.result)) : null))));
    }
    const pv = obj(ob.preview);
    out.push(h("h4", null, "Preview"));
    if (!pv) out.push(empty("No preview recorded."));
    else {
      out.push(kv([
        ["State", chip(previewDef(pv))],
        ["Revision", pv.revision ? [mono(shortSha(pv.revision)), ob.revision && !shaEq(pv.revision, ob.revision) ? note("older than the observation", "bg-yellow-lt") : null] : null],
        ["Taken", pv.at ? `${when(pv.at)} (${ago(pv.at)})` : null],
        ["Address", pv.url ? link(pv.url, str(pv.url)) : null],
        ["Reason", str(pv.reason)],
        ["Files changed by the preview", num(pv.gitChanges) ? `${plural(pv.gitChanges, "path")}, kept for you to review` : null],
      ]));
      const shots = shotsOf(lane);
      if (shots.length) {
        out.push(h("div", { class: "row g-2" }, shots.map((s) => h("div", { class: "col-sm-6" },
          h("figure", { class: "shot mb-0" },
            h("a", { href: shotUrl(repo, s.id), target: "_blank", rel: "noopener noreferrer",
              onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return; e.preventDefault(); openReader({ kind: "shot", src: shotUrl(repo, s.id), title: `Screenshot of ${str(s.page) || "/"}${s.at ? `, ${when(s.at)}` : ""}` }, e.currentTarget); } },
              h("img", { src: shotUrl(repo, s.id), alt: `Preview of ${str(s.page) || "a page"}${s.at ? ` at ${when(s.at)}` : ""}`, loading: "lazy" })),
            h("figcaption", null, mono(str(s.page) || "/"), s.at ? ` ${when(s.at)}` : ""))))));
      } else if (pv.state === "ready") out.push(h("div", { class: "shot-empty small text-secondary" }, "No screenshots were taken."));
    }
    return out;
  }

  // Needs you, from Foreman's attention list.
  const kindOf = (item) => KINDS[item.kind] || [human(item.kind) || "Item", 4];
  const needs = (file) => arr(file && file.attention);
  function sortNeeds(list) {
    return [...list].sort((a, b) => kindOf(a.item)[1] - kindOf(b.item)[1]
      || (parse(a.item.since || a.item.at) ?? Infinity) - (parse(b.item.since || b.item.at) ?? Infinity));
  }
  const needKey = (repo, item) => `${repo}|${str(item.kind)}|${str(item.lane)}|${str(item.title)}`;

  // Staleness of Foreman's own refresh (lanes, observers); the collector keeps its own times per source.
  function staleness(file) {
    const refresh = obj(file.refresh) || {};
    const at = parse(refresh.at) ?? parse(obj(file.briefing) && file.briefing.at);
    if (at === null) return null;
    const limit = 2 * 3600000;
    const span = Date.now() - at;
    return span > limit ? { at, age: span } : null;
  }

  // Ordering that holds still under the pointer.
  function ordered(panel, items, keyOf) {
    const previous = S.order[panel];
    let out = items;
    if (S.hover === panel && previous) {
      const at = new Map(previous.map((k, i) => [k, i]));
      out = items.map((item, i) => [item, at.has(keyOf(item)) ? at.get(keyOf(item)) : 1e9 + i])
        .sort((a, b) => a[1] - b[1]).map((x) => x[0]);
      if (out.some((item, i) => item !== items[i])) S.deferred = true;
    }
    S.order[panel] = out.map(keyOf);
    return out;
  }

  // Requests to Foreman go into the dashboard's queue; Foreman takes them from its wait on the lane tools.
  const foremanOn = () => !!obj(obj(S.data && S.data.footer) && S.data.footer.foreman) && !!S.data.footer.foreman.online;
  const OFFLINE = "The dashboard is offline, so nothing can be queued.";
  const reqKey = (body) => [body.request, body.repo, body.lane || "", body.path || "", (body.targets || []).join(","), body.target || ""].join("|");
  function reqState(body) {
    const st = S.req[reqKey(body)];
    if (!st) return null;
    if (st.until && st.until <= Date.now()) { delete S.req[reqKey(body)]; return null; }
    return st;
  }
  // Why a request cannot be sent now, or null: the dashboard first, then the record's own eligibility.
  function offReason(body, notEligible) {
    if (S.offline) return OFFLINE;
    return notEligible || null;
  }
  // A request button. Every request opens a confirmation first; a disabled one shows why.
  function reqButton(label, body, opts) {
    const o = opts || {};
    const off = o.off !== undefined ? o.off : offReason(body, o.notEligible);
    const st = reqState(body);
    const busy = st && st.until;
    const why = off === OFFLINE ? "The dashboard is offline" : off;
    return h("span", { class: `d-inline-flex flex-wrap align-items-center gap-2${o.wrapClass ? ` ${o.wrapClass}` : ""}` },
      h("button", {
        type: "button", class: `btn btn-sm${o.primary ? " btn-primary" : ""}`, "data-key": `req:${reqKey(body)}`, disabled: !!busy || !!off,
        title: off || null,
        onclick: (e) => { e.stopPropagation(); const b = o.build ? o.build() : body; if (b) confirmAct(label, b, o.items); },
      }, busy ? st.text : label),
      off && !busy && !o.quiet ? h("span", { class: "small text-secondary act-why" }, why) : null,
      st && st.kind === "error" ? h("span", { class: "small text-danger", role: "status" }, "\u00d7 ", st.text) : null);
  }
  function confirmAct(label, body, items) {
    const v = VERBS[body.request] || { writes: "Sends this request to Foreman.", never: "Changes nothing without Foreman checking it first." };
    const n = (body.targets || []).length;
    S.pending = { body, label };
    $("confirm-title").textContent = `${label}${n > 1 && !/ for \d+$/.test(label) ? ` for ${n}` : ""}?`;
    const names = (items || []).filter(Boolean);
    $("confirm-body").replaceChildren(...nodes(
      names.length ? h("ul", { class: "mb-3" }, names.map((t) => h("li", null, t))) : null,
      body.text && body.request !== "ask" ? h("p", { class: "mb-2" }, h("strong", null, "Your note: "), body.text) : null,
      h("p", { class: "mb-2" }, h("strong", null, "Writes: "), v.writes),
      h("p", { class: "mb-0" }, h("strong", null, "Never: "), v.never)));
    $("confirm-go").textContent = label;
    S.confirmFrom = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key || null : null;
    if (window.tabler && window.tabler.Modal) window.tabler.Modal.getOrCreateInstance($("confirm")).show();
    else if (window.confirm(`${label}?\nWrites: ${v.writes}\nNever: ${v.never}`)) { S.pending = null; send(body); }
  }
  function toast(text, kind) {
    const box = $("toasts");
    if (!box) return;
    const badge = kind === "error" ? ["bg-red-lt", "\u00d7 Not sent"] : kind === "copied" ? ["bg-blue-lt", "\u2713 Copied"] : kind === "read" ? ["bg-blue-lt", "\u21bb Reading"] : ["bg-green-lt", "\u2713 Sent"];
    const t = h("div", { class: "toast show", role: "status" },
      h("div", { class: "toast-body d-flex align-items-start gap-2" },
        h("span", { class: `badge ${badge[0]} flex-none` }, badge[1]), h("span", { class: "flex-fill" }, text),
        h("button", { type: "button", class: "btn-close", "aria-label": "Dismiss", onclick: () => t.remove() })));
    box.append(t);
    $("live").textContent = text;
    const reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => t.remove(), reduced ? 8000 : 5000);
  }
  // The clipboard API needs a secure context; 127.0.0.1 is one, but a fallback keeps Copy working elsewhere.
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
    const ta = h("textarea", { class: "copy-buffer", readonly: true, "aria-hidden": "true", tabindex: "-1" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch {}
    ta.remove();
    return ok;
  }
  function copyBtn(text, label, key) {
    return h("button", {
      type: "button", class: "btn btn-sm", "data-key": key || null,
      onclick: async (e) => {
        e.stopPropagation();
        if (await copyText(text)) toast("Copied to your clipboard. Nothing was sent.", "copied");
        else toast("Could not copy. Select the text and copy it yourself.", "error");
      },
    }, h("span", { "aria-hidden": "true" }, "\u2398 "), label || "Copy");
  }
  async function send(body) {
    const key = reqKey(body);
    if (S.offline || reqState(body)?.until) return false;
    const hold = body.request === "refresh" ? 20000 : 15000;
    S.req[key] = { kind: "sending", text: "Queuing for Foreman", until: Date.now() + hold };
    render();
    let response = null, json = {};
    try {
      response = await fetch("/api/request", {
        method: "POST", cache: "no-store",
        headers: { "content-type": "application/json", "x-foreman-key": pageKey },
        body: JSON.stringify(body),
      });
      try { json = await response.json(); } catch {}
    } catch {
      response = null;
    }
    let ok = false;
    if (!response) {
      S.req[key] = { kind: "error", text: "Could not reach the dashboard" };
    } else if (response.status === 200) {
      const at = parse(json.at) ?? Date.now();
      const words = json.repeated ? "Already queued" : json.foreman ? "Queued for Foreman" : "Queued; Foreman is offline and takes it when it next checks in,";
      S.req[key] = { kind: "sent", text: `${words} ${hm(new Date(at))}`, until: Date.now() + hold };
      ok = true;
    } else if (response.status === 401) {
      lock();
      S.req[key] = { kind: "error", text: "Open the dashboard from the address Foreman gave you" };
    } else if (response.status === 429) {
      const until = Math.max(parse(json.retryAt) ?? 0, Date.now() + 1000);
      S.req[key] = { kind: "held", text: `Sent moments ago. Try again at ${hm(new Date(until))}`, until };
    } else {
      S.req[key] = { kind: "error", text: str(json.error) || `The dashboard refused the request (HTTP ${response.status})` };
    }
    if (ok && (body.targets || body.target)) S.sel = {};
    toast(ok ? `${(VERBS[body.request] || {}).label || "Request"}: ${S.req[key].text}.` : S.req[key].text, ok ? "ok" : "error");
    if (S.req[key].until) setTimeout(render, S.req[key].until - Date.now() + 50);
    render();
    return ok;
  }

  // Reading the sources again now. This goes to the dashboard server, not to Foreman, and writes nothing anywhere.
  function drefState(repo) {
    const st = S.dref[repo];
    if (!st) return null;
    if (st.until && st.until <= Date.now()) { delete S.dref[repo]; return null; }
    return st;
  }
  async function refreshData(repo) {
    if (!repo || repo === "all" || drefState(repo)?.until) return;
    S.dref[repo] = { kind: "sending", text: "Reading sources", until: Date.now() + 10000 };
    render();
    let response = null, json = {};
    try {
      response = await api(`/api/refresh?repo=${encodeURIComponent(repo)}`);
      try { json = await response.json(); } catch {}
    } catch { response = null; }
    if (!response) S.dref[repo] = { kind: "error", text: "Could not reach the dashboard server" };
    else if (response.status === 200) S.dref[repo] = { kind: "ok", text: `Reading every source now (asked ${hm(new Date())})`, until: Date.now() + 4000 };
    else if (response.status === 429) {
      const until = Math.max(parse(json.retryAt) ?? 0, Date.now() + 1000);
      S.dref[repo] = { kind: "held", text: `Read moments ago. Next read allowed at ${hm(new Date(until))}${str(json.reason) ? `: ${str(json.reason)}` : ""}`, until };
    } else if (response.status === 404) S.dref[repo] = { kind: "error", text: "The dashboard has no readable status file for this repository" };
    else if (response.status === 401) { lock(); return; }
    else S.dref[repo] = { kind: "error", text: str(json.reason) || str(json.error) || `The dashboard refused the refresh (HTTP ${response.status})` };
    $("live").textContent = S.dref[repo].text;
    if (S.dref[repo].until) setTimeout(render, S.dref[repo].until - Date.now() + 50);
    render();
  }
  function readButton(repo, label, key) {
    const st = drefState(repo);
    return h("button", { type: "button", class: "btn btn-sm", "data-key": key, disabled: !!(st && st.until),
      title: "Reads the code host, tracker, deploys and lane sessions again now. Changes nothing.",
      onclick: (e) => { e.stopPropagation(); refreshData(repo); } },
    h("span", { "aria-hidden": "true" }, "\u21bb "), st && st.until ? st.text : label || "Read now");
  }

  // Tabler building blocks.
  const LANE_TONES = { waiting: ["!", "bad"], blocked: ["!", "bad"], failed: ["\u00d7", "bad"], running: ["\u25cf", "ok"], prepared: ["\u25cb", "wait"], done: ["\u2713", "off"] };
  function stateBadge(state) {
    const label = (STATES[state] || [human(state) || "Unknown"])[0];
    const [icon, tone] = LANE_TONES[state] || ["?", "off"];
    return chip([label, icon, tone], label);
  }
  const list = (items, cls) => h("ul", { class: `list-group list-group-flush${cls ? ` ${cls}` : ""}` }, items);
  const row = (...kids) => h("li", { class: "list-group-item d-flex flex-wrap align-items-start gap-2" }, ...kids);
  const empty = (...text) => h("p", { class: "text-secondary mb-0 small" }, ...text);
  const mono = (text) => h("span", { class: "font-monospace text-break-all" }, text);
  const note = (text, cls) => h("span", { class: `badge ${cls || "bg-secondary-lt"} ms-1` }, text);
  const flushKid = (k) => k instanceof Element && /\b(list-group|table-responsive|card-footer|card-src|sel-bar|card-strip)\b/.test(k.className);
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
        action ? h("div", { class: "card-actions d-flex flex-wrap align-items-center gap-2" }, action) : null),
      ...kids);
  }
  function laneButton(repo, id, text, key) {
    return h("button", { type: "button", class: "linkish", "data-key": key, onclick: (e) => { e.stopPropagation(); openLane(repo, id, key); } }, text);
  }
  function laneLinks(repo, laneIds, key) {
    const file = fileOf(repo);
    return ids(laneIds).map((id) => {
      const l = laneById(file, id);
      return h("span", { class: "lane-link" }, h("span", { "aria-hidden": "true" }, "\u2192 "), l ? laneButton(repo, id, clip(str(l.title) || id, 40), `${key}|${id}`) : id);
    });
  }


  // The lane store: lanes and Inbox items in the current scope. Lanes with no repository show in every scope.
  const inScope = (repo, scope) => !scope || scope === "all" || !repo || repo === scope;
  const storeLanes = (scope = S.view) => arr(S.data?.lanes).filter((l) => inScope(l.repo, scope));
  const deferredUntil = (i) => parse(i.deferredUntil);
  const isDeferred = (i) => (deferredUntil(i) ?? 0) > Date.now();
  const inboxItems = (scope = S.view, deferred = false) => arr(S.data?.inbox).filter((i) => inScope(i.repo, scope) && isDeferred(i) === deferred);
  // The scope picker counts what needs you by the same rule as the headline and the Inbox; code-host work has its own tiles.
  const scopeNeeds = (scope) => laneCounts(reposFor(scope), scope).need;

  // Header, sidebar and summary.
  const repoView = () => !S.locked && !!S.view && S.view !== "all" && !!fileOf(S.view);
  // One connection state: the worse of the page's stream and Foreman's own state.
  function connState() {
    const fm = obj(S.data?.footer?.foreman) || {};
    if (S.offline) return ["off", "Offline: the dashboard server is not answering"];
    if (S.reconnecting) return ["warn", "Reconnecting"];
    if (S.data && !fm.online) return ["warn", `Foreman offline${fm.lastChecked ? `, last checked in ${when(fm.lastChecked)}` : ""}`];
    return ["on", "Live"];
  }
  function connLines() {
    if (S.locked || !S.data) return [];
    const [tone, text] = connState();
    return [h("div", { class: "conn-pill" }, h("span", { class: `dot ${tone}`, "aria-hidden": "true" }), text)];
  }
  // How many things need you in a repository: Foreman's attention list plus the collector's focus groups.
  function needsCount(view) {
    if (view === "all") return entries().reduce((n, e) => n + (e.status === "ok" ? needsCount(e.key) : 0), 0);
    const file = fileOf(view);
    if (!file) return 0;
    return focusGroups(view, file).filter((g) => g.count).reduce((n, g) => n + g.rows.length, 0);
  }
  function renderHeader() {
    // The repository scope sits at the top of the sidebar with how many need you in it.
    const entriesList = sortedEntries();
    const showScope = !S.locked && !!S.data && entriesList.length > 0;
    $("scope-box").hidden = !showScope;
    if (showScope) {
      const scope = $("scope");
      const opts = [["all", "All repositories"], ...entriesList.map((e) => [e.key, nameOf(e) + (e.status !== "ok" ? " (cannot be read)" : "")])];
      scope.replaceChildren(...opts.map(([k, label]) => {
        const n = scopeNeeds(k);
        return h("option", { value: k }, n ? `${label}, ${n} need${n === 1 ? "s" : ""} you` : label);
      }));
      scope.value = S.view || "all";
    }
    const inboxN = scopeNeeds("all");
    $("menu-count").textContent = inboxN ? (inboxN > 99 ? "99+" : String(inboxN)) : "";
    $("menu-count").hidden = !inboxN;
    $("menu-toggle").setAttribute("aria-label", inboxN ? `Menu, ${inboxN} need${inboxN === 1 ? "s" : ""} you` : "Menu");
    const conn = $("conn-mobile"), connNext = h("div", null, ...connLines());
    if (conn.textContent !== connNext.textContent || !conn.childNodes.length) conn.replaceChildren(...connNext.childNodes);

    const pre = $("pretitle"), head = $("headline");
    const e = S.view && S.view !== "all" ? entry(S.view) : null;
    const laneRepos = [...new Set(storeLanes().map((l) => str(l.repo)).filter(Boolean))];
    const scopeName = !S.view || S.view === "all" ? (entriesList.length <= 1 && laneRepos.length === 1 ? laneRepos[0] : entriesList.length === 1 && !laneRepos.length ? nameOf(entriesList[0]) : "All repositories") : e ? nameOf(e) : S.view;
    if (S.locked || !S.data) { pre.textContent = ""; head.textContent = "Cohortex"; }
    else if (!entries().length && !storeLanes().length) { pre.textContent = ""; head.textContent = "No Foreman briefings yet"; }
    else if (e && e.status !== "ok" && !STORE_PAGES.has(S.page)) { pre.textContent = scopeName; head.textContent = e.status === "newer" ? "Needs a newer dashboard" : "Status file could not be read"; }
    else {
      const { need: decisions, moving } = laneCounts();
      pre.textContent = scopeName;
      head.textContent = `${decisions ? `${plural(decisions, "decision needs", "decisions need")} you` : "No decisions need you"} \u00b7 ${plural(moving, "lane", "lanes")} moving on their own`;
    }
    const total = S.data && !S.locked ? laneCounts().need : 0;
    document.title = total ? `(${total}) Cohortex` : "Cohortex";
    setFavicon(total > 0);

    const fresh = $("freshness");
    fresh.replaceChildren();
    if (S.data && !S.locked) {
      const reported = storeLanes().map((l) => parse(l.lastEventAt)).filter((t) => t !== null);
      const fm = obj(S.data.footer?.foreman) || {};
      fresh.append(h("div", null, reported.length ? `Lanes reported ${ago(Math.max(...reported))}` : "No lane has reported yet"));
      if (fm.lastChecked) fresh.append(h("div", null, `Foreman checked in ${ago(fm.lastChecked)}`));
      else fresh.append(h("div", null, fm.online ? "Foreman online" : "Foreman offline"));
    }
    const file = repoView() ? fileOf(S.view) : null;

    // Refresh reads every source again through the dashboard's collector; it needs no Foreman session. Without a status file it reloads the page's state.
    const rb = $("refresh-all");
    rb.hidden = S.locked || !S.data;
    const ds = file ? drefState(S.view) : null;
    rb.disabled = !!(ds && ds.until);
    rb.textContent = ds && ds.until ? ds.text : "Refresh";
    rb.title = file ? "Reads the code host, tracker, deploys and lane sessions again now. Changes nothing." : "Reads the lanes again now. Changes nothing.";
    setStatus($("refresh-status"), `small text-md-end mt-1 ${ds && ds.kind === "error" ? "text-danger" : "text-secondary"}`,
      ds && (ds.kind === "error" || ds.kind === "held") ? [ds.kind === "error" ? "\u00d7 " : "\u25cb ", ds.text] : []);

    renderTheme();
  }
  // Status lines are live regions, so they change only when their text does; replacing identical text can be read out again.
  function setStatus(el, cls, parts) {
    const next = h("span", null, parts);
    if (el.className === cls && el.textContent === next.textContent) return;
    el.className = cls;
    el.replaceChildren(...next.childNodes);
  }

  // The tab icon gains a red dot while anything needs you, so a background tab shows it too.
  let faviconDot = null;
  function setFavicon(dot) {
    if (faviconDot === dot) return;
    faviconDot = dot;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="2" y="2" width="28" height="28" rx="7" fill="#206bc4"/><text x="16" y="22" font-family="Arial,sans-serif" font-size="17" font-weight="700" fill="#fff" text-anchor="middle">C</text>${dot ? '<circle cx="25" cy="7" r="6.5" fill="#d63939" stroke="#fff" stroke-width="2"/>' : ""}</svg>`;
    let el = document.querySelector('link[rel="icon"]');
    if (!el) { el = document.createElement("link"); el.rel = "icon"; document.head.append(el); }
    el.type = "image/svg+xml";
    el.href = `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  // Theme. It follows the system until you pick one, which this browser keeps; printing always uses the light palette.
  const systemTheme = () => (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark");
  const savedTheme = () => { try { const t = localStorage.getItem("foreman-theme"); return t === "light" || t === "dark" ? t : systemTheme(); } catch { return systemTheme(); } };
  const applyTheme = (t) => {
    document.documentElement.setAttribute("data-bs-theme", t);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t === "light" ? "#f6f8fb" : "#151f2c");
  };
  function renderTheme() {
    const b = $("theme");
    if (!b) return;
    const t = savedTheme();
    const next = t === "dark" ? "light" : "dark";
    b.textContent = `${next === "light" ? "Light" : "Dark"} theme`;
    b.setAttribute("aria-label", `Switch to the ${next} theme`);
  }

  const reposFor = (scope) => S.locked || !S.data ? [] : scope === "all" || !scope ? entries().filter((e) => e.status === "ok").map((e) => e.key) : fileOf(scope) ? [scope] : [];
  const fileRepos = () => reposFor(S.view);
  // Status-file needs for lanes the store does not hold; the Inbox lists them and every count includes them.
  function fileNeeds(repos) {
    const held = new Set(arr(S.data?.lanes).map((l) => l.id));
    const out = [];
    for (const repo of repos) for (const item of needs(fileOf(repo))) if (!held.has(item.lane)) out.push({ repo, item });
    return out;
  }
  // Decisions that need you and lanes moving, counted once for the scope picker, the headline, the badges and the Inbox alike.
  // Needs include the status-file items the Inbox lists for lanes the store does not hold; moving counts the Board's store lanes.
  function laneCounts(repos = fileRepos(), scope = S.view) {
    const items = inboxItems(scope);
    const own = fileNeeds(repos);
    return {
      need: items.length + own.length,
      moving: storeLanes(scope).filter((l) => l.attention?.category === "moving").length,
      red: items.some((i) => i.escalated) || own.some((x) => RED.has(x.item.kind)),
    };
  }
  function renderBanners() {
    const out = [];
    const banner = (danger, ...text) => h("div", { class: `alert ${danger ? "alert-danger" : "alert-warning"} mb-3`, role: "status" },
      h("span", { "aria-hidden": "true" }, danger ? "\u00d7 " : "! "), ...text);
    if (S.offline && !S.locked) out.push(banner(true, "The dashboard server stopped responding. This page reconnects on its own, and Foreman starts the server again at its next briefing."));
    const fm = obj(S.data?.footer?.foreman);
    if (!S.offline && !S.locked && fm && !fm.online) {
      out.push(banner(false, h("strong", null, "Foreman is offline. "), "Lanes keep reporting here and your decisions still reach them. Tracker moves and lane starts wait until Foreman runs again",
        fm.lastChecked ? `; it last checked in ${when(fm.lastChecked)}.` : "."));
    }
    const e = S.view && S.view !== "all" ? entry(S.view) : null;
    if (e && e.status === "error") {
      out.push(banner(true, `The status file for ${e.key} could not be read: ${str(e.error).replace(/\.?$/, ".")} Foreman rewrites it at its next briefing.`));
    } else if (e && e.status === "newer") {
      out.push(banner(false, "This status file was written by a newer Foreman. Update Cohortex to read it."));
    } else if (e && e.status === "ok") {
      const file = e.file;
      const stale = staleness(file);
      if (stale) out.push(banner(false, `Foreman last refreshed its lanes for ${nameOf(e)} at ${when(stale.at)}, ${duration(stale.age)} ago.`));
      const cap = obj(file.capabilities);
      if (cap && cap.subagents === false) out.push(banner(false, `This host cannot run background observers. ${str(cap.reason)}`.trim()));
    }
    $("banners").replaceChildren(...out);
  }
  // A one-line strip of every source above the views that read them, the only place a source's reason appears besides Connections.
  // The lane store's pages (Board, Inbox, Spend, Phone access) and Connections itself carry no strip, as the approved screens show.
  function renderSources() {
    const box = $("sources");
    const file = repoView() && S.page !== "connections" && !STORE_PAGES.has(S.page) ? fileOf(S.view) : null;
    box.hidden = !file;
    if (!file) { box.replaceChildren(); return; }
    const line = srcLine(S.view, Object.keys(ROLES), true);
    box.replaceChildren(h("div", { class: "card-strip d-flex flex-wrap align-items-center gap-2" },
      h("span", { class: "small fw-medium text-secondary" }, "Sources"), line ? [...line.childNodes] : null,
      h("span", { class: "ms-auto d-flex gap-2" },
        h("button", { type: "button", class: "btn btn-sm btn-ghost-secondary", "data-key": "sources:details", onclick: () => selectPage("connections") }, "Details"))));
  }

  // Focus: what needs you now, composed from every source. Each group says which source fed it.
  const targetBody = (request, repo, list) => (request === "move-to-accepting" ? { request, repo, target: list[0] } : { request, repo, targets: list });
  function verifyText(v) {
    const env = str(v.environment) ? ` on ${str(v.environment)}` : "";
    if (v.passed === true) return chip(["", "\u2713", "ok"], `Verified${env}${v.at ? ` ${when(v.at)}` : ""}`);
    if (v.passed === false) return chip(["", "\u00d7", "bad"], `Verify did not pass${env}${v.at ? ` ${when(v.at)}` : ""}`);
    return chip(["", "\u25cb", "wait"], `Verify${env}${v.deployedHead ? `, deployed at ${shortSha(v.deployedHead)}` : ""}`);
  }
  function crWhy(repo, c) {
    return [
      !c.mine && str(c.author) ? h("span", { class: "text-secondary" }, `by ${personName(repo, c.author)}`) : null,
      stageChip(c), ciChip(c), apprChip(c), threadChip(c),
      c.conflicts === true ? chip(["", "!", "bad"], "conflicts") : null,
      c.changesRequested === true ? chip(["", "\u00d7", "bad"], `changes asked by ${strs(c.changers).map((l) => personName(repo, l)).join(", ") || "a reviewer"}`) : null,
      ids(c.recheckBy).some((l) => isMe(repo, l)) ? chip(["", "\u21bb", "wait"], "re-review asked") : null,
      c.autoMerge === true ? chip(["", "\u2713", "ok"], "merge when ready is on") : null,
      parse(c.updatedAt) !== null ? h("span", { class: "text-secondary" }, `updated ${age(c.updatedAt)} ago`) : null,
    ];
  }
  const focusCache = new WeakMap();
  function focusGroups(repo, file) {
    const v = viewOf(repo);
    const cacheKey = v || file;
    const hit = cacheKey && focusCache.get(cacheKey);
    if (hit && hit.file === file) return hit.groups;
    const open = openCrs(repo);
    const items = arr(V(repo).workItems);
    const crRow = (c, verb, notEligible) => ({ id: crNum(c), name: crName(c), url: c.url, verb, notEligible: notEligible || null,
      tag: c.mine ? "yours" : "review", why: () => crWhy(repo, c), lanes: ids(c.lanes) });
    const itemRow = (w, verb, why, notEligible) => ({ id: str(w.id), name: itemName(w), url: w.url, verb, notEligible: notEligible || null,
      tag: verb === "verify" ? "verify" : verb === "move-to-accepting" ? "move" : COLUMNS.find((c) => c[0] === w.column)?.[1] || "item", why, lanes: lanesFor(repo, "workItems", w.id) });
    const reviews = open.filter((c) => c.waitingOnMe === true).sort((a, b) => (parse(a.createdAt) ?? 0) - (parse(b.createdAt) ?? 0)).map((c) => crRow(c, "review"));
    const mine = open.filter((c) => c.mine === true);
    const blocked = mine.filter((c) => !c.draft && (ciOf(c) === "failing" || c.conflicts === true || c.changesRequested === true)).map((c) => crRow(c, "fix"));
    const ready = mine.filter((c) => stageOf(c) === "ready" && c.autoMerge !== true)
      .map((c) => crRow(c, "merge-when-ready", c.draft === true ? "A draft cannot merge. Mark it ready first." : null));
    const testing = items.filter((w) => w.column === "testing" && obj(w.verify));
    const moves = testing.filter((w) => w.verify.passed === true)
      .map((w) => itemRow(w, "move-to-accepting", () => [verifyText(w.verify), h("span", { class: "text-secondary" }, "Each move is confirmed on its own.")]));
    const verify = testing.filter((w) => w.verify.passed !== true)
      .map((w) => itemRow(w, "verify", () => [verifyText(w.verify), w.verify.lane ? h("span", { class: "text-secondary" }, `verify lane ${str(w.verify.lane)}`) : null], str(w.verify.off) || null));
    const taken = new Set([...moves, ...verify].map((r) => r.id));
    const acts = items.filter((w) => w.mine === true && obj(w.hint) && (w.hint.act === true || w.hint.bad === true) && !taken.has(str(w.id)) && w.inSprint !== false)
      .sort((a, b) => (b.hint.bad === true) - (a.hint.bad === true) || (num(a.rank) ?? Infinity) - (num(b.rank) ?? Infinity))
      .map((w) => itemRow(w, null, () => [hintChip(w), assigneeName(w) ? h("span", { class: "text-secondary" }, assigneeName(w)) : null,
        ids(w.changeRequests).slice(0, 3).map((n) => prChip(repo, n))]));
    const vl = obj(V(repo).lanes) || {};
    const busy = arr(file && file.lanes).filter((l) => l.state !== "done" && low(activityOf(repo, l)?.state) === "busy");
    const groups = [
      { key: "reviews", title: "Waiting on your review", roles: ["codeHost"], rows: reviews, count: true },
      { key: "blocked", title: "Your changes blocked", roles: ["codeHost"], rows: blocked, count: true },
      { key: "ready", title: "Yours ready to merge", roles: ["codeHost"], rows: ready, count: true },
      { key: "lanes", title: "Lanes need you", roles: ["lanes"], rows: sortNeeds(needs(file).map((item) => ({ repo, item }))), count: true },
      { key: "moves", title: "Work items to move to Accepting", roles: ["tracker"], rows: moves, single: true, count: true },
      { key: "verify", title: "Ready to verify", roles: ["tracker", "deploys"], rows: verify, count: true },
      { key: "items", title: "Your work items to move along", roles: ["tracker"], rows: acts, count: true },
      { key: "busy", title: "Lanes working now", roles: ["lanes"], rows: busy, info: true, vl },
    ];
    if (cacheKey) focusCache.set(cacheKey, { file, groups });
    return groups;
  }
  function hintChip(w) {
    const hint = obj(w.hint);
    if (!hint || !str(hint.text)) return null;
    return chip(hint.bad ? ["", "!", "bad"] : hint.act ? ["", "\u2192", "act"] : ["", "\u00b7", "off"], str(hint.text), hint.act ? { "aria-label": `To do: ${str(hint.text)}` } : null);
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
    const tone = RED.has(item.kind) ? "bad" : item.kind === "decision" ? "act" : "wait";
    return h("li", { class: "list-group-item dense-row" },
      chip(["", RED.has(item.kind) ? "!" : "\u25cb", tone], label),
      h("div", { class: "flex-fill min-w-0" },
        h("div", { class: "d-flex align-items-baseline gap-2" },
          h("span", { class: "row-title flex-fill min-w-0" }, all ? h("span", { class: "text-secondary fw-normal" }, `${nameOf(entry(repo))}: `) : null, linkify(item.title)),
          stamp(item.since || item.at, `${item.since ? "Since" : "Recorded"} ${whenExact(item.since || item.at)}, from ${str(item.source) || "Foreman's record"}`)),
        item.detail ? h("div", { class: "row-meta" }, linkify(item.detail)) : null,
        item.lane ? h("div", { class: "row-meta" }, "Lane ", lane ? laneButton(repo, lane.id, str(lane.title) || lane.id, `need:${key}`) : str(item.lane)) : null),
      action ? h("div", { class: "act-cell" }, action) : null);
  }
  function focusGroup(repo, file, g) {
    const panel = `focus:${repo}|${g.key}`;
    const src = srcLine(repo, g.roles);
    if (g.key === "lanes") {
      const rows = ordered(panel, g.rows, (x) => needKey(x.repo, x.item));
      return section(panel, g.title, rows.length, null, list(rows.map((x) => needItem(repo, file, x.item, false))));
    }
    if (g.key === "busy") {
      return section(panel, g.title, g.rows.length, null, list(g.rows.map((l) => {
        const a = activityOf(repo, l);
        return h("li", { class: "list-group-item dense-row" }, activityChip(a),
          h("div", { class: "flex-fill min-w-0" }, laneButton(repo, l.id, str(l.title) || l.id, `busy:${repo}|${l.id}`),
            h("div", { class: "row-meta trunc" }, activityWords(a) || str(l.note))),
          stamp(obj(a)?.at, "Session activity read by the dashboard"));
      })));
    }
    const selKey = `${repo}|${g.key}`;
    const rows = ordered(panel, g.rows, (r) => r.id);
    const eligible = rows.filter((r) => r.verb && !r.notEligible).map((r) => r.id);
    const chosen = (S.sel[selKey] || []).filter((id) => eligible.includes(id));
    const canSelect = !g.single && !S.offline && eligible.length > 1;
    const bulk = [];
    if (!g.single) {
      for (const verb of [...new Set(rows.map((r) => r.verb).filter(Boolean))]) {
        const list2 = rows.filter((r) => r.verb === verb && !r.notEligible).map((r) => r.id);
        const targets = chosen.length ? list2.filter((id) => chosen.includes(id)) : list2;
        if (targets.length < 2) continue;
        const body = targetBody(verb, repo, targets);
        const over = targets.length > MAX_TARGETS ? "At most five per request. Select up to five rows." : null;
        bulk.push(reqButton(`${VERBS[verb].label} for ${targets.length}`, body, {
          off: offReason(body) || over, quiet: true, items: rows.filter((r) => targets.includes(r.id)).map((r) => r.name),
        }));
      }
    }
    const toggle = (id, on) => {
      const cur = new Set(S.sel[selKey] || []);
      if (on) cur.add(id); else cur.delete(id);
      S.sel[selKey] = [...cur];
      render();
    };
    const bar = chosen.length ? h("div", { class: "sel-bar alert-info", role: "status" },
      h("span", null, `${chosen.length} of ${MAX_TARGETS} selected. Group actions now apply only to selected rows.`),
      h("button", { type: "button", class: "btn btn-sm ms-auto", "data-key": `selclear:${selKey}`, onclick: () => { delete S.sel[selKey]; render(); } }, "Clear selection")) : null;
    const lim = S.more[panel] ? rows.length : 12;
    const items = rows.slice(0, lim).map((r) => {
      const pick = canSelect && r.verb && !r.notEligible
        ? h("input", { type: "checkbox", class: "form-check-input flex-none", "data-key": `sel:${selKey}|${r.id}`, "aria-label": `Select ${r.name}`,
          checked: chosen.includes(r.id), onchange: (e) => toggle(r.id, e.target.checked) })
        : canSelect ? h("span", { class: "sel-space flex-none", "aria-hidden": "true" }) : null;
      return h("li", { class: "list-group-item dense-row" },
        pick,
        h("span", { class: "tag flex-none" }, r.tag),
        h("div", { class: "flex-fill min-w-0" },
          h("div", { class: "row-title trunc" }, link(r.url, r.name)),
          h("div", { class: "chips" }, r.why(), laneLinks(repo, r.lanes, `focuslane:${selKey}|${r.id}`))),
        r.verb ? h("div", { class: "act-cell" }, reqButton(VERBS[r.verb].label, targetBody(r.verb, repo, [r.id]), { notEligible: r.notEligible, items: [r.name], quiet: true })) : null);
    });
    const moreBtn = rows.length > lim || S.more[panel] && rows.length > 12 ? h("div", { class: "card-footer py-2" },
      h("button", { type: "button", class: "linkish", "data-key": `more:${panel}`, "aria-expanded": S.more[panel] ? "true" : "false",
        onclick: () => { S.more[panel] = !S.more[panel]; render(); } }, S.more[panel] ? "Show fewer" : `Show all ${rows.length}`)) : null;
    return section(panel, g.title, rows.length, bulk.length ? bulk : null, src, bar, list(items), moreBtn);
  }
  function viewFocus(repo, file) {
    const groups = focusGroups(repo, file);
    const shown = groups.filter((g) => g.rows.length);
    const out = [];
    if (!shown.some((g) => !g.info)) {
      out.push(section(`focus:${repo}`, "Focus", null, null, null,
        h("p", { class: "mb-0" }, "\u2713 Nothing needs you. Lanes keep working in their own sessions, and this page reads every source while it is open.")));
    }
    // Two columns: change requests on the left, lanes and work items on the right.
    const left = shown.filter((g) => ["reviews", "blocked", "ready"].includes(g.key)).map((g) => focusGroup(repo, file, g));
    const right = shown.filter((g) => !["reviews", "blocked", "ready"].includes(g.key)).map((g) => focusGroup(repo, file, g));
    // Source reasons, including a source never read, show once in the Sources strip above this page.
    out.push(h("div", { class: "row g-3" },
      h("div", { class: "col-xl-7 d-flex flex-column gap-3" }, left.length ? left : section(`focus:${repo}|crs`, "Change requests", null, null, srcLine(repo, ["codeHost"]), empty("\u2713 None of your change requests need you, and no one is waiting on your review."))),
      h("div", { class: "col-xl-5 d-flex flex-column gap-3" }, right)));
    return out;
  }

  // Lane session activity, from the collector's lane reader, falling back to Foreman's record.
  const activityOf = (repo, lane) => obj(obj(obj(V(repo).lanes)?.[lane.id])?.activity) || obj(obj(lane.session)?.activity);
  function activityChip(a) {
    const s = low(obj(a)?.state);
    const key = ["busy", "working", "running"].includes(s) ? "busy" : ["waiting", "awaiting-input", "input", "needs-input"].includes(s) ? "waiting"
      : s === "idle" ? "idle" : ["ended", "stopped", "closed", "archived"].includes(s) ? "stopped" : null;
    if (!key) return chip(["no session read", "?", "off"]);
    const since = parse(a.since);
    const def = ACTIVITY[key];
    return chip(def, `${def[0]}${since !== null && key !== "stopped" ? ` ${age(since)}` : ""}`, { title: since !== null ? `Since ${whenExact(since)}` : null });
  }
  function activityWords(a) {
    const o = obj(a);
    if (!o) return "";
    const tool = obj(o.tool), intent = obj(o.intent), msg = obj(o.message);
    if (low(o.state) === "busy" && tool && str(tool.title || tool.name)) return plain(`${str(intent?.text) ? `${str(intent.text)}: ` : ""}${str(tool.title) || str(tool.name)}`);
    if (str(intent?.text)) return plain(intent.text);
    return str(msg?.text) ? plain(msg.text) : "";
  }
  function activityText(activity) {
    const a = obj(activity);
    if (!a) return "";
    const since = parse(a.since);
    const s = low(a.state);
    if (["busy", "working", "running"].includes(s)) return since ? `Working for ${duration(Date.now() - since)}` : "Working";
    if (["waiting", "awaiting-input", "input", "needs-input"].includes(s)) return `Idle, waiting for your input${since ? ` since ${when(since)}` : ""}`;
    if (s === "idle") return `Idle${since ? ` since ${when(since)}` : ""}`;
    if (["ended", "stopped", "closed", "archived"].includes(s)) return `Ended${since ? ` ${when(since)}` : ""}`;
    return human(s);
  }
  function headMoved(lane, pr) {
    return /review/.test(str(lane.kind)) && !!pr.reviewedHead && !!pr.head && !shaEq(pr.head, pr.reviewedHead);
  }
  // Every change request and work item a lane names: the collector's links, Foreman's links and the lane's own records.
  function laneCrs(repo, lane) {
    const vl = obj(obj(V(repo).lanes)?.[lane.id]) || {};
    const links = obj(lane.links) || {};
    return [...new Set([...ids(vl.changeRequests), ...ids(links.changeRequests), ...arr(lane.prs).map((p) => str(p.number)).filter(Boolean)])];
  }
  function laneItems(repo, lane) {
    const vl = obj(obj(V(repo).lanes)?.[lane.id]) || {};
    const links = obj(lane.links) || {};
    return [...new Set([...ids(vl.workItems), ...ids(links.workItems), str(obj(lane.workItem)?.id)].filter(Boolean))];
  }
  const laneSummary = (lane) => plain(str(lane.summary) || str(obj(lane.summary)?.text) || str(obj(lane.observation)?.changed));
  function laneSignal(repo, lane) {
    for (const n of laneCrs(repo, lane)) {
      const pr = index(repo).prs.get(n) || arr(lane.prs).find((p) => str(p.number) === n);
      if (pr && ciOf(pr) === "failing") return chip(CI.failing, `${crRef(pr)} CI failing`);
    }
    for (const pr of arr(lane.prs)) if (headMoved(lane, pr)) return chip(["", "!", "wait"], "head moved");
    const a = activityOf(repo, lane);
    if (a && /wait|input/.test(low(a.state))) return chip(ACTIVITY.waiting);
    return null;
  }
  const laneSort = (a, b) => (STATES[a.state] || ["", 3.5])[1] - (STATES[b.state] || ["", 3.5])[1] || (parse(b.at) ?? 0) - (parse(a.at) ?? 0);
  function environmentSection(repo, file) {
    const rank = (e) => ({ down: 0, healthy: 2 }[e.state] ?? 1);
    const items = arr(file.environment).map((e, i) => ({ e, i })).sort((a, b) => rank(a.e) - rank(b.e) || a.i - b.i);
    return section(`env:${repo}`, "Local environment", items.length || null, reqButton("Recheck", { request: "recheck-environment", repo }, { quiet: true }),
      items.length ? list(items.map(({ e }) => {
        const def = e.state === "healthy" ? ["healthy", "\u2713", "ok"] : e.state === "down" ? ["down", "\u00d7", "bad"] : ["not checked", "\u2013", "off"];
        return h("li", { class: "list-group-item dense-row" },
          chip(def),
          h("div", { class: "flex-fill min-w-0" }, h("div", { class: "fw-medium" }, str(e.name)),
            e.address ? h("div", { class: "small" }, mono(str(e.address))) : null,
            e.detail ? h("div", { class: "row-meta" }, linkify(e.detail)) : null),
          stamp(e.read, e.health && e.source !== "recorded" ? `Health checked ${whenExact(e.read)}` : "Recorded by Foreman, no health URL"));
      })) : empty("Foreman recorded no local services for this repository."));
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
    const items = arr(file.worktrees).map((w, i) => ({ w, i }))
      .sort((a, b) => rank(a.w) - rank(b.w) || (a.w.kind === "lane" ? laneIndex(a.w.lane) - laneIndex(b.w.lane) : 0) || a.i - b.i);
    return section(`wt:${repo}`, "Worktrees", items.length || null, null,
      items.length ? list(items.map(({ w }) => {
        const lane = w.lane ? laneById(file, w.lane) : null;
        const purpose = w.kind === "main" ? "main checkout"
          : lane ? laneButton(repo, lane.id, str(lane.title) || lane.id, `wt:${repo}|${str(w.path)}`)
          : str(w.purpose) || "not from Foreman";
        const where = w.branch ? str(w.branch) : w.head ? `detached ${shortSha(w.head)}` : "";
        const cond = [num(w.uncommitted) ? plural(w.uncommitted, "uncommitted file") : null, str(w.condition) || null].filter(Boolean).join(", ");
        const remove = REMOVABLE.has(str(w.condition)) ? reqButton("Remove worktree", { request: "remove-worktree", repo, path: str(w.path) }, { quiet: true }) : null;
        return h("li", { class: "list-group-item dense-row" },
          h("div", { class: "flex-fill min-w-0" }, mono(relPath(file, w.path)),
            h("div", { class: "row-meta" }, where ? mono(where) : null, where ? ", " : "", purpose)),
          cond ? chip(/removable|superseded/.test(cond) ? ["", "!", "wait"] : ["", "\u00b7", "off"], cond) : null,
          remove);
      })) : empty("Foreman recorded no worktrees for this repository."));
  }
  // Sortable dense tables. Headers are buttons, and aria-sort tells assistive technology the order.
  function cmp(a, b, dir) {
    const na = a === null || a === undefined || a === "", nb = b === null || b === undefined || b === "";
    if (na || nb) return na && nb ? 0 : na ? 1 : -1;
    const r = typeof a === "string" || typeof b === "string" ? String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }) : a < b ? -1 : a > b ? 1 : 0;
    return r * dir;
  }
  function sortHead(panel, cols, def) {
    const st = S.sort[panel] || def;
    return h("thead", null, h("tr", null, cols.map((c) => {
      if (!c.sort) return h("th", { scope: "col", class: c.cls || null }, c.label);
      const on = st.k === c.k;
      const next = on ? -st.dir : c.dir || 1;
      return h("th", { scope: "col", class: c.cls || null, "aria-sort": on ? (st.dir > 0 ? "ascending" : "descending") : "none" },
        h("button", {
          type: "button", class: `sort-btn${on ? " on" : ""}`, "data-key": `sort:${panel}|${c.k}`,
          "aria-label": `${c.label}, sort ${next > 0 ? "ascending" : "descending"}`,
          onclick: () => { S.sort[panel] = { k: c.k, dir: next }; render(); },
        }, c.label, h("span", { class: "sort-icon", "aria-hidden": "true" }, on ? (st.dir > 0 ? "\u25b2" : "\u25bc") : "\u21c5")));
    })));
  }
  function sortRows(panel, cols, rows, def) {
    const st = S.sort[panel] || def;
    const c = cols.find((x) => x.k === st.k && x.sort);
    const fn = c ? c.sort : def.fn;
    return rows.map((r, i) => [r, fn(r), i]).sort((a, b) => cmp(a[1], b[1], st.dir) || a[2] - b[2]).map((x) => x[0]);
  }
  const tsOf = (...vals) => { const ts = vals.map(parse).filter((t) => t !== null); return ts.length ? Math.max(...ts) : null; };
  const lastActivity = (c) => tsOf(c.updatedAt, c.lastPushAt, c.lastCommentAt);
  const crItems = (c) => (Array.isArray(c.workItems) ? c.workItems.map((x) => (obj(x) ? str(x.id) : str(x))).filter(Boolean) : []);
  const crLanes = (repo, c) => [...new Set([...ids(c.lanes), ...lanesFor(repo, "changeRequests", crNum(c))])];
  const isTeam = (repo, login) => members(repo).some((m) => low(m.login) === low(login));
  function crRank(c) {
    if (c.waitingOnMe === true) return 0;
    if (c.mine === true && !c.draft && (ciOf(c) === "failing" || c.conflicts === true || c.changesRequested === true)) return 1;
    if (c.mine === true && stageOf(c) === "ready") return 2;
    return 3 + (STAGE_ORDER[stageOf(c)] ?? 9);
  }
  const FILTERS = [
    ["all", "All", () => true],
    ["me", "Waiting on me", (repo, c) => c.waitingOnMe === true],
    ["mine", "Mine", (repo, c) => c.mine === true],
    ["team", "Team", (repo, c) => c.mine !== true && isTeam(repo, c.author)],
    ["stacks", "Stacks", (repo, c, all) => !!c.stackParent || all.some((x) => str(x.stackParent) === crNum(c))],
  ];
  function filterChips(repo, panel, counts) {
    const cur = S.filter[panel] || "all";
    return h("div", { class: "fchips", role: "group", "aria-label": "Filter change requests" }, FILTERS.map(([k, label]) =>
      h("button", { type: "button", class: "fchip", "aria-pressed": cur === k ? "true" : "false", "data-key": `filter:${panel}|${k}`,
        onclick: () => { S.filter[panel] = k; render(); } }, label, h("span", { class: "fchip-n" }, String(counts[k] ?? 0)))));
  }
  const CR_COLS = (repo) => [
    { k: "num", label: "#", sort: (c) => Number(crNum(c)) || crNum(c), cls: "w-num" },
    { k: "title", label: "Title, linked items and lanes", sort: (c) => low(c.title), cls: "w-title" },
    { k: "author", label: "Author", sort: (c) => low(personName(repo, c.author)) },
    { k: "stage", label: "Stage", sort: (c) => STAGE_ORDER[stageOf(c)] ?? 9 },
    { k: "ci", label: "CI", sort: (c) => CI_ORDER[ciOf(c)] ?? 9 },
    { k: "appr", label: "Approvals", sort: (c) => { const a = approvalsOf(c); return a ? a.have - a.need : null; } },
    { k: "review", label: "Open issues", sort: (c) => (c.changesRequested === true ? 1000 : 0) + (c.conflicts === true ? 500 : 0) + (threadsOf(c) ?? 0), dir: -1 },
    { k: "age", label: "Age", sort: (c) => parse(c.createdAt), dir: 1 },
    { k: "activity", label: "Active", sort: (c) => lastActivity(c), dir: -1 },
  ];
  function crTableRow(repo, c, all) {
    const n = crNum(c);
    const parent = str(c.stackParent);
    const children = all.filter((x) => str(x.stackParent) === n).map(crNum);
    const lanes = crLanes(repo, c);
    const items = crItems(c);
    const last = lastActivity(c);
    const changers = strs(c.changers).map((l) => personName(repo, l));
    return h("tr", { class: c.waitingOnMe === true ? "row-me" : null },
      h("td", { class: "font-monospace" }, link(c.url, crRef(c))),
      h("td", { class: "w-title" },
        h("div", { class: "trunc", title: str(c.title) }, str(c.title)),
        h("div", { class: "chips" },
          c.waitingOnMe === true ? chip(["", "\u2192", "act"], "waiting on your review") : null,
          ids(c.recheckBy).some((l) => isMe(repo, l)) ? chip(["", "\u21bb", "wait"], "re-review asked") : null,
          c.mine === true ? chip(["", "\u2022", "off"], "yours") : null,
          parent ? chip(["", "\u2191", "off"], `stacked on #${parent}`) : null,
          children.length ? chip(["", "\u2193", "off"], `base of ${children.map((x) => `#${x}`).join(", ")}`) : null,
          c.autoMerge === true ? chip(["", "\u2713", "ok"], "auto-merge on") : null,
          strs(c.blockers).filter((b) => !/thread|conflict|approv|check|change/i.test(b)).slice(0, 2).map((b) => chip(["", "!", "wait"], b)),
          items.slice(0, 3).map((id) => itemChip(repo, id)), items.length > 3 ? h("span", { class: "small text-secondary" }, `+${items.length - 3}`) : null,
          laneLinks(repo, lanes, `crlane:${repo}|${n}`))),
      h("td", null, h("span", { class: "trunc w-person", title: personName(repo, c.author) }, personName(repo, c.author))),
      h("td", null, stageChip(c)),
      h("td", null, ciChip(c) || h("span", { class: "text-secondary" }, "\u2013")),
      h("td", null, apprChip(c) || h("span", { class: "text-secondary" }, "\u2013")),
      h("td", null, (c.changesRequested === true || threadsOf(c) || c.conflicts === true)
        ? h("div", { class: "chips" },
          c.changesRequested === true ? chip(["", "\u00d7", "bad"], "changes asked", { title: `Changes asked by ${changers.join(", ") || "a reviewer"}` }) : null,
          threadChip(c),
          c.conflicts === true ? chip(["", "!", "bad"], "conflicts") : null)
        : h("span", { class: "text-secondary small" }, "none")),
      h("td", { class: "text-nowrap" }, h("span", { title: c.createdAt ? `Opened ${whenExact(c.createdAt)}` : null }, age(c.createdAt))),
      h("td", { class: "text-nowrap" }, last !== null ? h("span", { title: whenExact(last) }, `${age(last)} ago`) : ""));
  }
  function crTable(repo, panel, rows, cols, def, rowFn) {
    if (!rows.length) return null;
    const sorted = sortRows(panel, cols, rows, def);
    const lim = S.more[panel] ? sorted.length : 40;
    return [h("div", { class: "table-responsive" }, h("table", { class: "table card-table table-vcenter dense-table" },
      sortHead(panel, cols, def), h("tbody", null, sorted.slice(0, lim).map(rowFn)))),
    sorted.length > 40 ? h("div", { class: "card-footer py-2" }, h("button", { type: "button", class: "linkish", "data-key": `more:${panel}`,
      "aria-expanded": S.more[panel] ? "true" : "false", onclick: () => { S.more[panel] = !S.more[panel]; render(); } },
    S.more[panel] ? "Show fewer" : `Show all ${sorted.length}`)) : null];
  }
  function deployCells(repo, c) {
    const d = obj(c.deploy) || {};
    const envs = arr(obj(obj(V(repo).config)?.deploys)?.environments).map((e) => str(e.name)).filter(Boolean);
    const names = envs.length ? envs : [...new Set([...strs(d.on), ...strs(d.deploying), ...strs(d.missing)])];
    if (!names.length) return h("span", { class: "text-secondary small" }, deployWords(d.stage));
    return h("div", { class: "chips" }, names.map((env) => strs(d.on).includes(env) ? chip(["", "\u2713", "ok"], `on ${env}`)
      : strs(d.deploying).includes(env) ? chip(["", "\u25cb", "wait"], `deploying to ${env}`)
      : strs(d.missing).includes(env) ? chip(["", "\u2013", "off"], `not on ${env} yet`) : chip(["", "?", "off"], `${env} unknown`)));
  }
  function viewCrs(repo) {
    const v = V(repo);
    const all = openCrs(repo);
    const panel = `crs:${repo}`;
    const counts = Object.fromEntries(FILTERS.map(([k, , f]) => [k, all.filter((c) => f(repo, c, all)).length]));
    const cur = S.filter[panel] || "all";
    const f = (FILTERS.find((x) => x[0] === cur) || FILTERS[0])[2];
    const rows = all.filter((c) => f(repo, c, all));
    const cols = CR_COLS(repo);
    const mine = all.filter((c) => c.mine === true).length, me = counts.me;
    const out = [section(panel, "Open change requests", all.length,
      h("span", { class: "small text-secondary" }, `${me} waiting on you, ${mine} yours`),
      srcLine(repo, ["codeHost"]),
      h("div", { class: "card-strip" }, filterChips(repo, panel, counts)),
      crTable(repo, `${panel}|${cur}`, rows, cols, { k: "rank", dir: 1, fn: crRank }, (c) => crTableRow(repo, c, all))
        || empty(all.length ? "No change requests match this filter." : srcOf(repo, "codeHost")?.state === "ok" ? "No open change requests." : "No change requests read yet."))];
    const merged = arr(v.merged);
    const mcols = [
      { k: "num", label: "#", sort: (c) => Number(crNum(c)) || crNum(c), cls: "w-num" },
      { k: "title", label: "Title", sort: (c) => low(c.title), cls: "w-title" },
      { k: "author", label: "Author", sort: (c) => low(personName(repo, c.author)) },
      { k: "merged", label: "Merged", sort: (c) => parse(c.mergedAt), dir: -1 },
      { k: "deploy", label: "Deploy", sort: (c) => str(obj(c.deploy)?.stage) },
      { k: "linked", label: "Linked" },
    ];
    out.push(section(`merged:${repo}`, "Merged", merged.length || null, h("span", { class: "small text-secondary" }, "Where each merged change is deployed"),
      srcLine(repo, ["merged", "deploys"]),
      crTable(repo, `merged:${repo}`, merged, mcols, { k: "merged", dir: -1 }, (c) => h("tr", null,
        h("td", { class: "font-monospace" }, link(c.url, crRef(c))),
        h("td", { class: "w-title" }, h("div", { class: "trunc", title: str(c.title) }, str(c.title)), c.offMain === true ? chip(["", "!", "wait"], "not on the main branch") : null),
        h("td", { class: "text-nowrap" }, personName(repo, c.author)),
        h("td", { class: "text-nowrap" }, h("span", { title: whenExact(c.mergedAt) }, when(c.mergedAt))),
        h("td", null, deployCells(repo, c)),
        h("td", null, h("div", { class: "chips" }, crItems(c).slice(0, 3).map((id) => itemChip(repo, id)), laneLinks(repo, crLanes(repo, c), `mlane:${repo}|${crNum(c)}`)))))
        || empty("No merged change requests read yet.")));
    return out;
  }

  // Work items: the sprint board by column, in the tracker's order.
  function iterationLine(repo) {
    const v = V(repo);
    const it = obj(v.iteration);
    const links = obj(v.trackerLinks) || {};
    const bits = [];
    if (it) {
      const s = parse(it.start), e = parse(it.end);
      let span = "";
      if (s !== null && e !== null) {
        const total = Math.max(1, Math.round((e - s) / DAY));
        const day = Math.min(total, Math.max(1, Math.ceil((Date.now() - s) / DAY)));
        span = `, day ${day} of ${total}, ends ${new Date(e).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
      }
      bits.push(h("span", null, h("strong", null, str(it.name) || "Current iteration"), span));
    }
    const nx = obj(v.nextIteration);
    if (nx && str(nx.name)) bits.push(h("span", { class: "text-secondary" }, `next: ${str(nx.name)}`));
    const ls = [["board", "Board"], ["backlog", "Backlog"], ["sprint", "Sprint"]].filter(([k]) => safeUrl(links[k])).map(([k, t]) => link(links[k], t));
    if (ls.length) bits.push(h("span", { class: "d-inline-flex gap-2" }, ls));
    return bits.length ? h("div", { class: "d-flex flex-wrap gap-3 align-items-baseline small mb-2" }, bits) : null;
  }
  // Deploys: each environment, what is on it, and what is waiting for it.
  function viewDeploys(repo) {
    const ds = arr(V(repo).deployments);
    const envCfg = arr(obj(obj(V(repo).config)?.deploys)?.environments);
    const cards = ds.map((d) => {
      const name = str(d.name) || str(d.environment) || str(d.id) || "environment";
      const latest = obj(d.latest) || {};
      const state = low(d.state || latest.state);
      const def = /succe|success|complete/.test(state) ? ["", "\u2713", "ok"] : /fail|error/.test(state) ? ["", "\u00d7", "bad"] : /progress|running|queued|pending/.test(state) ? ["", "\u25cb", "wait"] : ["", "?", "off"];
      const run = obj(d.running);
      const waiting = ids(d.waiting), deploying = ids(d.deploying);
      const cfg = envCfg.find((e) => low(e.name) === low(name)) || {};
      return section(`deploy:${repo}|${name}`, name, null,
        [safeUrl(d.site) ? link(d.site, "Open site") : null, safeUrl(d.url) ? link(d.url, "Run") : null],
        kv([
          ["Last deploy", [chip(def, human(state) || "unknown"), d.at ? ` ${when(d.at)} (${ago(d.at)})` : ""]],
          ["Head", str(d.head) ? [link(d.url, shortSha(d.head), { class: "font-monospace" }), str(d.from) ? [" from ", mono(str(d.from))] : null] : null],
          ["Latest run", latest.sha && !shaEq(latest.sha, d.head) ? [chip(def, human(latest.state) || "unknown"), " ", link(latest.url, shortSha(latest.sha), { class: "font-monospace" }), latest.at ? ` ${when(latest.at)}` : ""] : null],
          ["Behind", num(d.behind) !== null ? `${plural(d.behind, "commit")} behind ${str(d.from) || "the branch"}` : null],
          ["Running now", run ? [chip(["", "\u25cb", "wait"], human(run.state) || "running"), run.sha ? [" ", mono(shortSha(run.sha))] : null, run.at ? ` since ${when(run.at)}` : "", safeUrl(run.url) ? [" ", link(run.url, "log")] : null] : null],
          ["Workflows", strs(cfg.workflows).length ? strs(cfg.workflows).join(", ") : null],
        ]),
        h("h4", null, `Deploying (${deploying.length})`),
        deploying.length ? h("div", { class: "chip-col" }, deploying.map((n) => prChip(repo, n, { title: 60 }))) : empty("Nothing deploying."),
        h("h4", { class: "mt-2" }, `Waiting for the next deploy (${waiting.length || num(d.pendingCount) || 0})`),
        waiting.length ? h("div", { class: "chip-col" }, waiting.map((n) => prChip(repo, n, { title: 60 }))) : empty("Every merged change is on it."));
    });
    return [section(`deploys:${repo}`, "Deploys", ds.length || null, null, srcLine(repo, ["deploys", "merged"]),
      ds.length ? null : empty(envCfg.length ? "No deploys read yet." : "No deploy environments are configured. Ask Foreman to set up connections.")),
    ds.length ? h("div", { class: "row g-3" }, cards.map((c) => h("div", { class: `${ds.length === 1 ? "col-12" : "col-lg-6"} d-flex flex-column` }, c))) : null];
  }

  // Team: each person's open changes, reviews asked of them and work items.
  function viewTeam(repo) {
    const team = arr(V(repo).team);
    const panel = `team:${repo}`;
    const rows = team.map((m) => {
      const crs = ids(m.changeRequests), rev = ids(m.reviewing), its = ids(m.workItems);
      const active = its.filter((id) => ["doing", "testing"].includes(index(repo).items.get(id)?.column));
      const key = `${panel}|${str(m.login)}`;
      const lim = S.more[key] ? its.length : 6;
      return h("tr", { class: isMe(repo, m.login) ? "row-me" : null },
        h("td", null, h("div", { class: "fw-medium" }, str(m.name) || str(m.login), isMe(repo, m.login) ? h("span", { class: "text-secondary fw-normal" }, " (you)") : null),
          h("div", { class: "small text-secondary font-monospace" }, str(m.login))),
        h("td", null, crs.length ? h("div", { class: "chip-col" }, crs.map((n) => prChip(repo, n, { title: 40 }))) : h("span", { class: "text-secondary small" }, "none")),
        h("td", null, rev.length ? h("div", { class: "chip-col" }, rev.map((n) => prChip(repo, n, { title: 40 }))) : h("span", { class: "text-secondary small" }, "none")),
        h("td", null, its.length ? h("div", { class: "chips" }, its.slice(0, lim).map((id) => itemChip(repo, id)),
          its.length > 6 ? h("button", { type: "button", class: "linkish small", "data-key": `more:${key}`, "aria-expanded": S.more[key] ? "true" : "false",
            onclick: () => { S.more[key] = !S.more[key]; render(); } }, S.more[key] ? "fewer" : `+${its.length - 6} more`) : null,
          active.length ? h("div", { class: "small text-secondary w-100" }, `${active.length} in progress`) : null) : h("span", { class: "text-secondary small" }, "none")));
    });
    const cols = [{ k: "name", label: "Person" }, { k: "crs", label: "Open change requests" }, { k: "rev", label: "Reviews asked of them" }, { k: "items", label: "Work items this sprint" }];
    return section(panel, "Team", team.length || null, h("span", { class: "small text-secondary" }, str(obj(obj(V(repo).config)?.team)?.name)),
      srcLine(repo, ["codeHost", "tracker"]),
      rows.length ? h("div", { class: "table-responsive" }, h("table", { class: "table card-table table-vcenter dense-table" },
        h("thead", null, h("tr", null, cols.map((c) => h("th", { scope: "col" }, c.label)))), h("tbody", null, rows)))
        : empty("No team is configured. Ask Foreman to set up connections."));
  }

  // Nudges: text ready to paste. Nothing here is sent; Copy only fills your clipboard.
  function copyBlock(text, key) {
    return [h("div", { class: "copy-text border rounded p-2 small" }, text), h("div", { class: "mt-2" }, copyBtn(text, "Copy", key))];
  }
  function numList(repo, nums, none) {
    const ns = ids(nums);
    return ns.length ? h("div", { class: "chip-col" }, ns.map((n) => prChip(repo, n, { title: 60 }))) : empty(none);
  }
  function viewNudges(repo) {
    const v = V(repo);
    const n = obj(v.nudges) || {};
    const acc = obj(v.acceptance) || {};
    const chase = arr(n.chase);
    const left = [
      section(`nudges:${repo}|all`, "Review nudges", null, h("span", { class: "small text-secondary" }, "Foreman drafts. You send."),
        srcLine(repo, ["codeHost"]),
        str(n.all) ? copyBlock(str(n.all), `copy:${repo}|nudges`) : empty("Nothing to nudge. None of your changes is waiting on someone else.")),
      section(`nudges:${repo}|acc`, "Ready for acceptance", num(acc.count), str(acc.environment) ? h("span", { class: "small text-secondary" }, `On ${str(acc.environment)}`) : null,
        srcLine(repo, ["tracker", "deploys"]),
        str(acc.text) ? copyBlock(str(acc.text), `copy:${repo}|acceptance`) : empty("No items are deployed and ready for acceptance.")),
    ];
    const right = [
      section(`nudges:${repo}|chase`, "Waiting on others", chase.length || null, null,
        chase.length ? list(chase.map((c) => h("li", { class: "list-group-item dense-row" },
          h("div", { class: "flex-fill min-w-0" }, h("div", { class: "fw-medium" }, str(c.name) || personName(repo, c.author)),
            h("div", { class: "chip-col" }, ids(c.changeRequests).map((x) => prChip(repo, x, { title: 50 }))))))) : empty("No one has a change waiting on you to chase.")),
      section(`nudges:${repo}|myturn`, "Your turn to answer", ids(n.myTurn).length || null, null, numList(repo, n.myTurn, "No reviewer is waiting on your reply.")),
      section(`nudges:${repo}|notready`, "Not ready to ask for review", ids(n.notReady).length || null, h("span", { class: "small text-secondary" }, "failing CI or conflicts"),
        numList(repo, n.notReady, "None of your changes is held back.")),
      section(`nudges:${repo}|askable`, "Ready to ask for review", ids(n.askable).length || null, null, numList(repo, n.askable, "None.")),
    ];
    return h("div", { class: "row g-3" }, h("div", { class: "col-xl-7 d-flex flex-column gap-3" }, left), h("div", { class: "col-xl-5 d-flex flex-column gap-3" }, right));
  }

  // The daily update: your template filled from what lanes reported. Copying is the only way out of the page.
  function viewUpdate(repo, file) {
    const out = [];
    const up = obj(S.data?.update);
    if (up) {
      const k = "update|template";
      if (S.drafts[k] === undefined) S.drafts[k] = str(up.template);
      const ta = h("textarea", { class: "form-control font-monospace", rows: "8", maxlength: "4000", "data-key": k, id: "update-template", "aria-describedby": "update-template-help",
        oninput: (e) => { S.drafts[k] = e.target.value; } });
      ta.value = S.drafts[k];
      const save = async (template) => {
        const { status, json } = await postJson("/api/update-template", { template });
        if (status === 200) { S.drafts[k] = str(obj(json.update)?.template); toast(template === null ? "Back to the default template." : "Template saved.", "ok"); loadState(); }
        else if (status !== 401) toast(str(json.error) || `The dashboard refused the template (HTTP ${status || "unreachable"}).`, "error");
      };
      out.push(section("update:today", "Daily update", null, h("span", { class: "small text-secondary" }, "From what your lanes reported today"),
        h("div", { class: "copy-text border rounded p-3 mb-2" }, str(up.text)),
        h("div", { class: "d-flex flex-wrap gap-2 align-items-center" }, copyBtn(str(up.text), "Copy update", "copy:update"),
          h("span", { class: "small text-secondary" }, "Copying never sends anything.")),
        h("label", { class: "form-label mt-3", for: "update-template" }, "Your template"),
        ta,
        h("div", { class: "small text-secondary mt-1", id: "update-template-help" }, "Fields: {date}, {name}, {done}, {planned} and {waiting}."),
        h("div", { class: "d-flex flex-wrap gap-2 mt-2" },
          btn("Save template", "update|save", () => save(str(S.drafts[k])), true),
          up.saved ? btn("Use the default", "update|reset", () => save(null)) : null)));
    }
    if (!file) return out.length ? out : empty("No update yet.");
    const u = obj(file.dailyUpdate);
    const body = [];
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
      u && str(u.text) ? copyBtn(str(u.text), "Copy", `copy:${repo}|update`) : null,
      reqButton(VERBS["daily-update"].label, { request: "daily-update", repo }, { always: true, primary: true }),
      h("span", { class: "small text-secondary" }, "Writes to your private Foreman storage. Posts nothing.")));
    out.push(section(`update:${repo}`, "Foreman's update draft", null, h("span", { class: "small text-secondary" }, "Draft from Foreman's records and the last refresh"), body));
    return out;
  }

  // Connections: read-only. Foreman sets them up; this page shows what was resolved and how each source reads.
  function viewConnections(repo) {
    const v = viewOf(repo);
    const cfg = obj(v?.config) || {};
    const ch = obj(cfg.codeHost), tr = obj(cfg.tracker), team = obj(cfg.team), origin = obj(cfg.origin) || {};
    const envs = arr(obj(cfg.deploys)?.environments);
    const from = (k) => (str(origin[k]) ? h("span", { class: "text-secondary small" }, ` (from ${str(origin[k])})`) : null);
    const noteBox = h("input", { type: "text", class: "form-control form-control-sm", id: "connect-note", "data-key": `connect-note:${repo}`,
      placeholder: "Optional note for Foreman, for example the tracker team to use", "aria-label": "Optional note for Foreman", maxlength: "500",
      value: S.connectNote?.[repo] || "", oninput: (e) => { S.connectNote = { ...(S.connectNote || {}), [repo]: e.target.value }; } });
    const connect = reqButton(VERBS.connect.label, { request: "connect", repo }, {
      primary: true, always: true,
      build: () => { const t = str(S.connectNote?.[repo]).trim(); return t ? { request: "connect", repo, text: t } : { request: "connect", repo }; },
    });
    const sources = srcList(repo);
    const srcRows = sources.map((s) => {
      const f = srcFacts(s);
      return h("tr", null,
        h("td", { class: "fw-medium" }, roleName(s.role)),
        h("td", null, str(s.provider) || h("span", { class: "text-secondary" }, "none")),
        h("td", null, chip([f.label, f.icon, f.tone])),
        h("td", { class: "text-nowrap" }, parse(s.at) !== null ? h("span", { title: whenExact(s.at) }, ago(s.at)) : h("span", { class: "text-secondary" }, "never")),
        h("td", { class: "text-nowrap" }, parse(s.attemptAt) !== null ? h("span", { title: whenExact(s.attemptAt) }, ago(s.attemptAt)) : ""),
        h("td", { class: "text-nowrap" }, num(s.everyMin) !== null ? `every ${s.everyMin < 1 ? `${Math.round(s.everyMin * 60)} s` : `${s.everyMin} min`}` : ""),
        h("td", { class: "text-nowrap" }, parse(s.retryAt) !== null && parse(s.retryAt) > Date.now() ? when(s.retryAt) : ""),
        h("td", { class: "src-reason-cell" }, s.state === "ok" ? "" : linkify(str(s.reason))));
    });
    const out = [];
    out.push(section(`conn:${repo}|sources`, "Sources", sources.length || null, readButton(repo, "Read all now", `read:${repo}|conn`),
      h("p", { class: "small text-secondary mb-0" }, "This dashboard reads each source on its own schedule while a page is open. Read all now asks for an immediate read of every source; a source still waiting for its retry time is skipped."),
      sources.length ? h("div", { class: "table-responsive" }, h("table", { class: "table card-table table-vcenter dense-table" },
        h("thead", null, h("tr", null, ["Role", "Provider", "State", "Last read", "Last attempt", "Schedule", "Next retry", "Reason"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, srcRows))) : srcLine(repo, [])));
    const cfgRows = [];
    if (ch) cfgRows.push(["Code host", [h("strong", null, str(ch.provider) || "unknown"), " ", mono([str(ch.host), str(ch.owner) && str(ch.name) ? `/${str(ch.owner)}/${str(ch.name)}` : ""].join("")),
      str(ch.main) ? [", main branch ", mono(str(ch.main))] : null, num(ch.requiredApprovals) !== null ? `, ${plural(ch.requiredApprovals, "required approval")}` : null, from("codeHost")]]);
    else cfgRows.push(["Code host", h("span", { class: "text-secondary" }, "not configured")]);
    if (tr) cfgRows.push(["Tracker", [h("strong", null, str(tr.provider) || "unknown"), " ", [str(tr.org), str(tr.project), str(tr.team)].filter(Boolean).join(" / "),
      str(tr.areaPath) ? [", area ", mono(str(tr.areaPath))] : null, from("tracker")]]);
    else cfgRows.push(["Tracker", h("span", { class: "text-secondary" }, cfg.trackerOff === true
      ? "turned off in Foreman's profile, so the dashboard shows no work items"
      : "no built-in reader, so work items come from Foreman's status file when it writes them")]);
    cfgRows.push(["Deploy environments", envs.length ? h("div", { class: "chip-col" }, envs.map((e) => h("div", null, h("strong", null, str(e.name)),
      strs(e.workflows).length ? h("span", { class: "text-secondary" }, ` via ${strs(e.workflows).join(", ")}${str(e.job) ? `, job ${str(e.job)}` : ""}`) : null,
      safeUrl(e.url) ? [" ", link(e.url, "site")] : null))) : h("span", { class: "text-secondary" }, "none configured")]);
    cfgRows.push(["Team", team ? [str(team.name) ? h("strong", null, str(team.name)) : null, ` ${plural(arr(team.members).length, "member")}: `,
      arr(team.members).map((m, i) => [i ? ", " : "", str(m.name) || str(m.login)])] : h("span", { class: "text-secondary" }, "none configured")]);
    cfgRows.push(["You", str(v?.me) ? mono(str(v.me)) : null]);
    cfgRows.push(["Settings file", origin.profile === true ? "Foreman's profile for this repository" : origin.profile === false ? "No Foreman profile yet, so values are detected from the checkout" : null]);
    const otherOrigins = Object.entries(origin).filter(([k, val]) => !["codeHost", "tracker", "profile"].includes(k) && str(val));
    if (otherOrigins.length) cfgRows.push(["Also read from", h("div", { class: "chip-col" }, otherOrigins.map(([k, val]) => h("div", null, h("span", { class: "text-secondary" }, `${human(k)}: `), mono(str(val)))))]);
    out.push(section(`conn:${repo}|config`, "Resolved settings", null, null,
      v ? kv(cfgRows) : empty("The dashboard's collector has not read this repository yet. It reads while this page is open.")));
    out.push(section(`conn:${repo}|connect`, "Set up connections", null, null,
      h("p", { class: "mb-2" }, "Foreman sets up connections: it finds the code host, tracker, deploy workflows and team for this repository, and writes them to its own profile. This page never posts settings and stores no credentials."),
      h("p", { class: "small text-secondary mb-2" }, "Ask when a source shows sign-in expired, not configured or the wrong team. Sign-in itself stays in your terminal; the reason above names the command."),
      h("div", { class: "d-flex flex-wrap gap-2 align-items-center" }, h("div", { class: "flex-fill connect-note" }, noteBox), connect)));
    return h("div", { class: "row g-3" },
      h("div", { class: "col-12" }, out[0]),
      h("div", { class: "col-lg-7 d-flex flex-column" }, out[1]),
      h("div", { class: "col-lg-5 d-flex flex-column" }, out[2]),
      h("div", { class: "col-12" }, repoExtras(repo)));
  }

  // Activity: Foreman's events, with repeated health ticks folded into one row.
  const tickPattern = (text) => str(text).replace(/https?:\/\/\S+/g, "").replace(/[0-9][0-9.,:%]*\s*(?:[kmgt]i?b|ms|s|min|h|%)?/gi, "#").replace(/\s+/g, " ").trim().toLowerCase();
  function foldEvents(events) {
    const out = [];
    for (const ev of events) {
      const last = out[out.length - 1];
      const pat = tickPattern(ev.text);
      if (last && last.pat === pat && str(last.ev.lane) === str(ev.lane) && str(last.ev.source) === str(ev.source)) { last.count++; last.first = ev; continue; }
      out.push({ ev, pat, count: 1, first: ev });
    }
    return out;
  }
  function eventRow(repo, file, g, i) {
    const ev = g.ev;
    const lane = ev.lane ? laneById(file, ev.lane) : null;
    return h("li", { class: "list-group-item dense-row" },
      h("span", { class: "small text-secondary text-nowrap ev-time" }, when(ev.at)),
      str(ev.source) ? h("span", { class: "tag flex-none" }, str(ev.source)) : null,
      h("div", { class: "flex-fill small min-w-0" }, linkify(ev.text),
        lane ? [" ", laneButton(repo, lane.id, str(lane.title) || lane.id, `ev:${repo}|${i}`)] : null),
      g.count > 1 ? h("span", { class: "chip tone-off flex-none", title: `${g.count} similar events from ${when(g.first.at)} to ${when(ev.at)}` },
        `\u00d7${g.count}`, h("span", { class: "visually-hidden" }, ` similar events since ${when(g.first.at)}`)) : null);
  }
  function activitySection(repo, file) {
    const events = arr(file.events).sort((a, b) => (parse(b.at) ?? 0) - (parse(a.at) ?? 0));
    const showAll = !!S.earlier[repo];
    const today = events.filter((e) => isToday(e.at));
    const shown = foldEvents(showAll ? events : today).slice(0, 150);
    const hasEarlier = !showAll && events.length > today.length;
    return section(`act:${repo}`, "Activity", events.length || null, h("span", { class: "small text-secondary" }, "Repeated events are folded into one row"),
      shown.length ? list(shown.map((g, i) => eventRow(repo, file, g, i))) : empty("No activity recorded today."),
      hasEarlier ? h("div", { class: "card-footer py-2" }, h("button", { type: "button", class: "linkish", "data-key": `earlier:${repo}`, onclick: () => { S.earlier[repo] = true; render(); } }, "Show earlier")) : null);
  }
  function viewActivity(repo, file) { return activitySection(repo, file); }

  // All repositories.
  function renderAllView(main) {
    const repos = sortedEntries();
    const col = (card) => h("div", { class: "col-12" }, card);
    const rows = ordered("all:repos", repos, (e) => e.key).map((e) => {
      const f = e.status === "ok" ? e.file : null;
      const lanes = f ? arr(f.lanes) : [];
      const counts = {};
      for (const l of lanes) counts[l.state] = (counts[l.state] || 0) + 1;
      const laneText = Object.keys(STATES).filter((s) => counts[s]).map((s) => `${counts[s]} ${STATES[s][0].toLowerCase()}`).join(", ") || "none";
      const g = f ? Object.fromEntries(focusGroups(e.key, f).map((x) => [x.key, x.rows.length])) : {};
      const r = f ? obj(f.refresh) || {} : {};
      const stale = f ? staleness(f) : null;
      return h("tr", { class: `cursor-pointer${isOld(e) ? " old" : ""}`, onclick: (ev) => { if (!ev.target.closest("button,a")) selectView(e.key); } },
        h("td", null, h("button", { type: "button", class: "linkish fw-medium", "data-key": `allrepo:${e.key}`, onclick: () => selectView(e.key) }, nameOf(e))),
        f ? [
          h("td", null, `${when(obj(f.briefing)?.at)}${hostPhrase(obj(f.briefing)?.host)}`),
          h("td", null, String(needsCount(e.key))),
          h("td", null, String(g.reviews || 0)),
          h("td", null, g.blocked ? chip(["", "\u00d7", "bad"], String(g.blocked)) : "0"),
          h("td", null, laneText),
          h("td", null, h("span", { class: stale ? "c-yellow" : null }, stale ? "! " : "", when(r.at))),
        ] : h("td", { colspan: "6", class: "text-warning" }, e.status === "newer" ? "Written by a newer Foreman. Update Cohortex to read it." : `Could not be read: ${str(e.error)}`));
    });
    main.append(col(section("all:repos", "Repositories", repos.length, null,
      h("div", { class: "table-responsive" }, h("table", { class: "table card-table table-vcenter table-hover dense-table" },
        h("thead", null, h("tr", null, ["Repository", "Briefing", "Needs you", "Your reviews", "Yours blocked", "Lanes", "Lanes refreshed"].map((t) => h("th", { scope: "col" }, t)))),
        h("tbody", null, rows))))));
    const merged = [];
    for (const e of repos) if (e.status === "ok") for (const item of needs(e.file)) merged.push({ repo: e.key, item });
    const items = ordered("all:needs", sortNeeds(merged), (x) => needKey(x.repo, x.item));
    main.append(col(section("all:needs", "Lanes need you", items.length || null, null,
      items.length ? list(items.map((x) => needItem(x.repo, fileOf(x.repo), x.item, true))) : empty("No lane needs you. Lanes report in their own sessions."))));
    const lanes = [];
    for (const e of repos) if (e.status === "ok") for (const l of arr(e.file.lanes)) if (typeof l.id === "string" && l.state !== "done") lanes.push({ repo: e.key, l });
    const sorted = ordered("all:lanes", lanes.sort((a, b) => laneSort(a.l, b.l)), (x) => `${x.repo}|${x.l.id}`);
    main.append(col(section("all:lanes", "Active lanes", lanes.length || null, null,
      lanes.length ? list(sorted.map(({ repo, l }) => {
        const a = activityOf(repo, l);
        return h("li", { class: "list-group-item dense-row" },
          h("span", { class: "small text-secondary flex-none" }, nameOf(entry(repo))), stateBadge(l.state), activityChip(a),
          h("div", { class: "flex-fill min-w-0" }, laneButton(repo, l.id, str(l.title) || l.id, `alllane:${repo}|${l.id}`),
            activityWords(a) ? h("div", { class: "row-meta trunc" }, activityWords(a)) : null),
          laneSignal(repo, l));
      })) : empty("No active lanes in any repository."))));
  }


  // The lane store's pages: the Board, the Inbox, Spend and Phone access. Every value from a lane goes in as text.
  const attnDef = (a) => { const d = ATTENTION[obj(a)?.category] || ["?", "off"]; return [str(obj(a)?.word) || "Unknown", d[0], d[1]]; };
  const attnChip = (a) => chip(attnDef(a));
  const idOf = (x) => (typeof x === "string" || typeof x === "number" ? String(x) : str(obj(x)?.id));
  const itemsOf = (l) => (Array.isArray(l.workItems) ? l.workItems : []).map((x) => (obj(x) ? x : { id: String(x) })).filter((x) => idOf(x));
  const storeLane = (id) => arr(S.data?.lanes).find((l) => l.id === id) || null;
  const needsYou = (l) => NEEDS_YOU.has(obj(l.attention)?.category);
  const laneMark = (l) => (l.verified ? "verified" : l.lastEventAt ? "reported" : "observed");
  const startOrder = (a, b) => (parse(a.startedAt) ?? 0) - (parse(b.startedAt) ?? 0) || str(a.id).localeCompare(str(b.id));
  const phaseIndex = (p) => { const i = PHASES.indexOf(str(p)); return i < 0 ? 0 : i; };
  const columnOf = (l) => (PHASES.includes(str(l.phase)) ? str(l.phase) : obj(l.attention)?.category === "done" ? "Done" : "Specify");
  const TRACKERS = { github: "GitHub", "github-issues": "GitHub issues", "github-projects": "GitHub project", "azure-devops": "Azure DevOps", ado: "Azure DevOps", jira: "Jira" };
  function trackerName(repo) {
    const t = obj(V(repo).config?.tracker) || {};
    const project = str(t.title) || str(t.project);
    const kind = TRACKERS[str(t.provider) || str(t.kind)] || "";
    if (!project) return kind || "No project";
    return kind ? `${kind}, ${project}` : project;
  }
  function laneGroup(l, by) {
    if (by === "repo") return l.repo ? (entry(l.repo) ? nameOf(entry(l.repo)) : l.repo) : "No repository";
    const items = itemsOf(l);
    if (by === "parent") {
      // The tracker's own parent wins; a lane's reported parent covers trackers the dashboard cannot read.
      for (const it of items) {
        const w = l.repo ? index(l.repo).items.get(idOf(it)) : null;
        const p = str(w?.parent) || str(it.parent);
        if (p) { const t = str(w?.parentTitle) || str(it.parentTitle); return t ? `${p} ${t}` : p; }
      }
      const reported = str(obj(l.data)?.parent).replace(/^#/, "");
      if (reported) {
        const w = l.repo ? index(l.repo).items.get(reported) : null;
        return w && str(w.title) ? `${reported} ${str(w.title)}` : reported;
      }
      return items.length ? "No parent work item" : "No work item";
    }
    if (!items.length) return "No work item";
    if (by === "project") return l.repo ? trackerName(l.repo) : "No project";
    return "";
  }
  // Where a lane went back: each phase report that lands before the phase it came from.
  function returnsOf(l) {
    const out = [];
    const ph = arr(l.phases);
    for (let i = 1; i < ph.length; i++) {
      if (phaseIndex(ph[i].phase) < phaseIndex(ph[i - 1].phase)) out.push({ from: str(ph[i - 1].phase), to: str(ph[i].phase), attempt: num(ph[i].attempt), by: str(ph[i].by), at: ph[i].at, seq: ph[i].seq });
    }
    return out;
  }
  function attemptLine(l) {
    if (!(num(l.attempt) > 1)) return null;
    const back = returnsOf(l).pop();
    const ev = back ? arr(l.recentEvents).find((e) => e.seq === back.seq) : null;
    const f = ev ? obj(ev.report)?.findings : null;
    const findings = Array.isArray(f) ? f.length : num(f);
    const who = back && back.by ? `: ${back.by} sent it back${findings ? ` with ${plural(findings, "finding")}` : ""}` : "";
    return `Attempt ${l.attempt}${who}`;
  }
  function itemLine(l) {
    const items = itemsOf(l);
    if (!items.length) return h("div", { class: "lane-items text-secondary" }, "No work item");
    return h("div", { class: "lane-items" }, items.map((it) => {
      const id = idOf(it);
      const w = l.repo ? index(l.repo).items.get(id) : null;
      return itemEntry(w ? itemRef(w) : id, w ? w.url : it.url, str(w?.title) || str(it.title), w ? (COLUMNS.find((c) => c[0] === w.column) || [])[1] : str(it.state));
    }));
  }
  // One work item as the cards and the No lane yet strip show it: "#219 Measure lane outcomes · To do".
  function itemEntry(ref, url, title, state) {
    const r = /^\d+$/.test(ref) ? `#${ref}` : ref;
    return h("div", { class: "item-entry" }, safeUrl(url) ? link(url, r, { class: "item-ref" }) : h("span", { class: "item-ref" }, r),
      title ? ` ${title}` : null, state ? h("span", { class: "text-secondary" }, ` \u00b7 ${state}`) : null);
  }
  const fromWords = (from) => (!str(from) || /^(unassigned|none|null|no status)$/i.test(str(from)) ? "no status" : str(from));
  const waitsOnWords = (l) => arr(l.dependsOn).filter((d) => !d.merged).map((d) => str(d.title) || d.id).join(", ");
  function moveLines(l) {
    const done = arr(l.moves).map((m) => h("div", { class: "small text-secondary" },
      `${str(m.item)} moved${m.from !== undefined ? ` from ${fromWords(m.from)}` : ""} to ${str(m.to)} by ${str(m.by) || "Foreman"} ${when(m.at)}`));
    // A queued lane's move waits on its dependency as well as on Foreman.
    const waits = waitsOnWords(l);
    const waiting = arr(S.data?.moves).filter((m) => ids(m.lanes).includes(l.id)).map((m) => h("div", { class: "small text-secondary move-waiting" },
      `${str(m.item)} moves to ${str(m.to)} ${waits ? `once ${waits} merges and Foreman next checks` : foremanOn() ? "at Foreman's next check" : "when Foreman is back online"}`));
    return [...done, ...waiting];
  }

  // Decisions go straight to the dashboard server, which records them before handing them to the lane.
  async function postJson(path, body) {
    let response = null, json = {};
    try {
      response = await fetch(path, { method: "POST", cache: "no-store", headers: { "content-type": "application/json", "x-foreman-key": pageKey }, body: JSON.stringify(body) });
      try { json = await response.json(); } catch {}
    } catch { response = null; }
    if (response && response.status === 401) lock();
    return { status: response ? response.status : 0, json };
  }
  async function decideNow(item, kind, revision, attempt, answer, note, escalation) {
    if (S.offline) { toast("The dashboard is offline, so nothing was sent.", "error"); return false; }
    const body = { lane: item.lane, kind, revision, attempt, answer, note: note || null };
    if (escalation != null) body.escalation = escalation;
    const { status, json } = await postJson("/api/decide", body);
    if (status === 200) {
      const d = obj(json.delivery) || {};
      toast(`${json.repeat ? "Already recorded" : "Recorded"}: ${str(d.word) || "Authorized"}${d.reason ? `, ${str(d.reason)}` : ""}.`, "ok");
      loadState();
      return true;
    }
    if (status === 409) toast("Rejected: stale. Not sent.", "error");
    else if (status !== 401) toast(str(json.message) || str(json.error) || `The dashboard refused the decision (HTTP ${status || "unreachable"}).`, "error");
    loadState();
    return false;
  }
  async function deferItem(item, minutes) {
    const { status, json } = await postJson("/api/defer", { lane: item.lane, minutes });
    if (status === 200) { toast(minutes ? `Deferred until ${when(json.deferredUntil)}. Nothing was sent.` : "Back in the Inbox.", "ok"); loadState(); }
    else if (status !== 401) toast(str(json.error) || `The dashboard refused the defer (HTTP ${status || "unreachable"}).`, "error");
  }
  const sessionWords = (item) => `${str(item.title) || item.lane}, ${hostName(item.harness)}${item.tab ? `, tab ${str(item.tab)}` : item.sessionId ? `, session ${str(item.sessionId)}` : ""}`;
  const openInSession = (item, primary) => reqButton(VERBS["resume-lane"].label, { request: "resume-lane", repo: str(item.repo), lane: item.lane },
    { items: [sessionWords(item)], primary, quiet: true });
  // Lane sentences already end in a period, so text that is joined to more text drops it.
  const endless = (v) => str(v).trim().replace(/[.\s]+$/, "");
  const deliveryWord = (d) => str(obj(d.delivery)?.word) || str(d.state);
  // What a retry binds to, matching the server: the lane's revision, the recovery attempt it follows and the escalation it answers.
  const retryBind = (lane, rec) => ({ kind: "retry", revision: str(lane?.revision) || "none", attempt: num(obj(rec)?.attempts) ?? 0, escalation: num(obj(rec)?.escalation) ?? 0 });
  // The decision already recorded for exactly this request. A second answer would only repeat it, so the controls step aside.
  const answeredFor = (laneId, items, bind) => (bind ? arr(storeLane(laneId)?.decisions || items).filter((d) =>
    str(d.kind) === str(bind.kind) && str(d.revision) === str(bind.revision) && num(d.attempt) === num(bind.attempt)
    && (bind.escalation == null || (num(d.escalation) ?? 0) === bind.escalation)).slice(-1)[0] || null : null);
  const answeredNote = (d) => h("div", { class: "small w-100", role: "status" }, d.state === "uncertain"
    ? `Answered already (${str(d.answer)}). It is uncertain whether the lane got it, so nothing more is sent from here. Open its session to check.`
    : `Answered already: ${str(d.answer)}, ${deliveryWord(d)}. Nothing more to send.`);
  const btn = (label, key, onclick, primary) => h("button", { type: "button", class: `btn btn-sm${primary ? " btn-primary" : ""}`, "data-key": key, disabled: S.offline,
    onclick: (e) => {
      e.stopPropagation();
      const b = e.currentTarget;
      const card = b.closest(".ib-card");
      const out = onclick();
      if (!out || typeof out.then !== "function") return;
      // While the decision travels, the pressed button says so and its siblings wait, so nothing is sent twice.
      const group = [...(b.closest(".ib-actions,.lane-act")?.querySelectorAll("button") || [b])];
      group.forEach((x) => { x.disabled = true; });
      b.textContent = "Sending\u2026";
      const restore = () => { if (!b.isConnected) return; b.textContent = label; group.forEach((x) => { x.disabled = S.offline; }); };
      out.then((ok) => {
        if (ok !== true) { restore(); return; }
        if (!card) return;
        // After a decision lands, focus moves to the next card so a run of decisions needs no pointer.
        const cards = [...document.querySelectorAll(".ib-card")];
        const at = cards.indexOf(card);
        S.focusNext = at >= 0 ? at : null;
      }, restore);
    } }, label);
  // A typed answer or revision request. The text is kept while the page re-renders.
  function answerBox(item, b, label, answer) {
    const k = `${item.lane}|${label}`;
    if (S.drafts[k] === undefined) return btn(label, `act:${k}`, () => { S.drafts[k] = ""; render(); });
    const ta = h("textarea", { class: "form-control form-control-sm", rows: "2", maxlength: "1000", "data-key": `draft:${k}`, "aria-label": label,
      oninput: (e) => { S.drafts[k] = e.target.value; } });
    ta.value = S.drafts[k];
    return h("div", { class: "answer-box w-100" }, ta, h("div", { class: "d-flex gap-2 mt-1" },
      btn("Send", `act:${k}|send`, async () => {
        const text = str(S.drafts[k]).trim();
        if (!text) return;
        if (await decideNow(item, b.kind, b.revision, b.attempt, answer || text, answer ? text : null)) { delete S.drafts[k]; render(); }
      }, true),
      btn("Cancel", `act:${k}|cancel`, () => { delete S.drafts[k]; render(); })));
  }
  // The actions an Inbox item offers. The lane drawer offers the same set.
  function decisionActions(item, inspect) {
    const key = `act:${item.lane}`;
    const r = obj(item.request) || {};
    const b = obj(r.binds);
    const out = [];
    const rec = obj(item.recovery);
    const lane = storeLane(item.lane) || {};
    const answered = answeredFor(item.lane, item.decisions, b || (rec ? retryBind(lane, rec) : null));
    if (item.notReporting || (item.stoppedWithoutReason && !b)) {
      out.push(openInSession(item, true));
    } else if (answered) {
      out.push(answeredNote(answered), openInSession(item, true));
    } else if (rec && !b) {
      const bind = retryBind(lane, rec);
      // After three tries the lane stopped on a judgment call, so looking at the session comes first and retrying is the alternative.
      const sessionFirst = item.escalated && rec.needs !== "outside";
      const retry = btn("I fixed it, retry", `${key}|retry`, () => decideNow(item, "retry", bind.revision, bind.attempt, "retry", null, bind.escalation), !sessionFirst);
      out.push(...(sessionFirst ? [openInSession(item, true), retry] : [retry, openInSession(item)]));
    } else if (b && item.category === "authorization") {
      out.push(btn(str(b.revision) && str(b.revision) !== "none" ? `Approve revision ${str(b.revision)}` : "Approve", `${key}|approve`, () => decideNow(item, b.kind, b.revision, b.attempt, "approve", null), true));
      out.push(answerBox(item, b, "Request revision", "revise"));
      out.push(btn("Reject", `${key}|reject`, () => decideNow(item, b.kind, b.revision, b.attempt, "reject", null)));
      out.push(openInSession(item));
    } else if (b) {
      if (str(r.recommendation)) out.push(btn("Use recommended", `${key}|rec`, () => decideNow(item, b.kind, b.revision, b.attempt, str(r.recommendation), null), true));
      const alts = arr(r.alternatives).filter((a) => str(obj(a)?.option));
      if (alts.length) {
        const sel = h("select", { class: "form-select form-select-sm w-auto", "data-key": `${key}|alt`, "aria-label": "Other answer" }, alts.map((a) => h("option", { value: str(a.option) }, str(a.option))));
        out.push(h("span", { class: "d-inline-flex gap-1" }, sel, btn("Use other", `${key}|other`, () => decideNow(item, b.kind, b.revision, b.attempt, sel.value, null))));
      }
      out.push(answerBox(item, b, "Answer in my words", null));
      out.push(openInSession(item));
    } else out.push(openInSession(item));
    if (inspect) out.push(inspect);
    if (!item.notReporting) out.push(btn(isDeferred(item) ? "Bring back now" : "Defer 1 hour", `${key}|defer`, () => deferItem(item, isDeferred(item) ? 0 : 60)));
    return h("div", { class: "ib-actions d-flex flex-wrap align-items-start gap-2 mt-2" }, out);
  }
  // What an Inbox item says: the question, why, the recommendation and its reasoning, the alternatives, links and what an answer binds to.
  function itemBody(item) {
    const r = obj(item.request) || {};
    const b = obj(r.binds);
    const rec = obj(item.recovery);
    const deps = arr(item.dependsOn);
    const links = Array.isArray(r.links) ? r.links : [];
    const body = [];
    const lane = storeLane(item.lane) || {};
    const phase = str(lane.phase) || str(item.phase);
    body.push(h("div", { class: "ib-lane" }, [str(item.title) || item.lane, phase].filter(Boolean).join(" \u00b7 ")));
    const question = item.notReporting ? `Not reporting: ${str(item.cause) || "no connection and no turn within 2 minutes of starting"}` : item.stoppedWithoutReason ? "Stopped without saying why"
      : plain(r.question) || (rec ? `${endless(rec.what) || "A recovery the lane could not finish"}.` : str(item.word));
    body.push(h("div", { class: "ib-question" }, question));
    if (item.notReporting) body.push(h("div", { class: "ib-reason" }, `Where: ${hostName(item.harness)}${item.where ? `, ${str(item.where)}` : ""}`));
    if (item.stoppedWithoutReason && item.lastMessage) body.push(h("div", { class: "ib-reason copy-text" }, `Last message: ${clip(plain(item.lastMessage), 400)}`));
    if (str(r.why)) body.push(h("div", { class: "ib-reason" }, plain(r.why)));
    if (rec) {
      body.push(h("div", { class: "ib-reason" }, `Retried ${plural(num(rec.attempts) ?? 0, "time")}`, item.escalated ? ", three tries without a fix." : "."));
      if (endless(rec.fix) && !str(r.recommendation)) body.push(h("div", { class: "ib-rec" }, h("span", { class: "c-green" }, "Recommended: "), `${endless(rec.fix)}, then retry.`));
      // Every attempt the lane made, oldest first, so an escalated recovery shows what was already tried.
      const tries = [...arr(rec.history), rec].filter((x) => num(obj(x)?.attempts));
      if (tries.length > 1 || item.escalated) body.push(h("ol", { class: "small mb-1 recovery-attempts", "aria-label": "Recovery attempts" }, tries.map((x) =>
        h("li", null, `Attempt ${num(x.attempts)}: ${endless(x.what) || "no description"}${endless(x.fix) ? `. Needs: ${endless(x.fix)}` : ""}${x.at ? `, ${when(x.at)}` : ""}.`))));
    }
    // The recommendation and its reasoning join with exactly one period, whatever punctuation the lane sent.
    if (str(r.recommendation)) body.push(h("div", { class: "ib-rec" }, h("span", { class: "c-green" }, "Recommended: "), `${endless(plain(r.recommendation))}.`, str(r.reasoning) ? h("span", { class: "text-secondary" }, ` ${plain(r.reasoning)}`) : null));
    const alts = arr(r.alternatives).filter((a) => str(obj(a)?.option));
    if (alts.length) body.push(h("div", { class: "ib-reason" }, "Other options: ", alts.map((a, i) => [i ? (i === alts.length - 1 ? ", or " : ", ") : null,
      plain(a.option), str(a.consequence) ? h("span", { class: "text-secondary" }, ` (${plain(a.consequence)})`) : null])));
    if (links.length) body.push(h("div", { class: "d-flex flex-wrap gap-2 small" }, links.map((x) => (typeof x === "string" ? link(x, x) : link(obj(x)?.url, str(obj(x)?.label) || str(obj(x)?.title) || str(obj(x)?.url))))));
    if (deps.length) body.push(h("div", { class: "ib-reason" }, `Depends on ${deps.map((d) => str(d.title) || d.id).join(", ")}`));
    // A recovery counts its own attempts; the lane's phase attempt would contradict it.
    const bindBits = b ? [str(b.kind).replace(/-/g, " "), str(b.revision) && str(b.revision) !== "none" ? `revision ${str(b.revision)}` : null, `lane attempt ${str(b.attempt)}`]
      : rec ? ["retry", `attempt ${num(rec.attempts) ?? 0}`] : [];
    if (bindBits.length) body.push(h("div", { class: "binds" }, `Binds to: ${bindBits.filter(Boolean).join(" \u00b7 ")}`));
    const last = arr(item.decisions).slice(-1)[0];
    if (last) body.push(h("div", { class: "small" }, `Your last answer: ${str(last.answer)}, ${str(last.delivery?.word) || str(last.state)}${last.delivery?.reason ? ` (${str(last.delivery.reason)})` : ""}`));
    if (isDeferred(item)) body.push(h("div", { class: "small text-secondary" }, `Deferred until ${when(item.deferredUntil)}`));
    return body;
  }
  // One Inbox item: a card with its group's colored left edge, the item lines, then the actions with Inspect among them.
  function inboxCard(item) {
    const cat = ["authorization", "judgment", "outside"].includes(item.category) ? item.category : "outside";
    return h("article", { class: `ib-card ib-${cat}`, "data-lane": item.lane },
      h("span", { class: "ib-when small text-secondary" }, ago(item.at)),
      itemBody(item), decisionActions(item, h("button", { type: "button", class: "btn btn-sm", "data-key": `inbox:${item.lane}`,
        onclick: (e) => { e.stopPropagation(); openLane(str(item.repo), item.lane, `inbox:${item.lane}`); } }, "Inspect")));
  }
  function inboxGroup(key, title, n, ...body) {
    return h("section", { class: "inbox-group", "data-panel": key, "aria-label": `${title}, ${n}` },
      h("h3", { class: "inbox-head" }, title, h("span", { class: "inbox-n" }, String(n))), ...body);
  }
  function viewInbox() {
    const test = boardStateTest();
    const shown = (i) => boardState() === "all" || test(storeLane(i.lane) || {});
    const items = inboxItems().filter(shown);
    const deferred = inboxItems(S.view, true).filter(shown);
    // Lanes only Foreman's status file knows about count toward "need you", so the Inbox lists them in the group they belong to.
    const own = ["all", "needs"].includes(boardState()) ? sortNeeds(fileNeeds(fileRepos())) : [];
    const ownGroup = (x) => (RED.has(x.item.kind) ? "outside" : "judgment");
    const ownCard = (x) => h("div", { class: "ib-card ib-file", "data-lane": str(x.item.lane) || null }, list([needItem(x.repo, fileOf(x.repo), x.item, S.view === "all" || !S.view)]));
    const out = INBOX_GROUPS.map(([k, title]) => {
      const rows = items.filter((i) => i.category === k).sort((a, b) => (parse(a.at) ?? 0) - (parse(b.at) ?? 0));
      const mine = own.filter((x) => ownGroup(x) === k);
      const n = rows.length + mine.length;
      return inboxGroup(`inbox:${k}`, title, n, n ? h("div", { class: "ib-stack" }, rows.map(inboxCard), mine.map(ownCard)) : empty("Nothing here."));
    });
    if (deferred.length) out.push(inboxGroup("inbox:deferred", "Deferred", deferred.length, h("div", { class: "ib-stack" }, deferred.map(inboxCard))));
    if (!items.length && !own.length) out.unshift(h("p", { class: "text-secondary mb-0" }, boardState() === "all" ? "Nothing needs you. Lanes keep moving on their own and reach you here only for a judgment call, an authorization or something outside their session." : "Nothing here matches this filter."));
    out.unshift(h("div", { class: "board-controls" }, boardStateChips(storeLanes())));
    return out;
  }

  // One lane card, top down in a fixed order.
  function laneCard(l) {
    const a = obj(l.attention) || {};
    const key = `card:${l.id}`;
    const deps = arr(l.dependsOn).filter((d) => !d.merged);
    const blocks = arr(l.blocks);
    let act = null;
    if (needsYou(l)) {
      const item = [...inboxItems("all"), ...inboxItems("all", true)].find((i) => i.lane === l.id) || { lane: l.id, repo: l.repo, title: l.title, harness: l.harness, tab: l.tab, sessionId: l.sessionId };
      if (a.notReporting || a.stoppedWithoutReason) act = openInSession(item, true);
      else if (a.recovery && !l.openRequest) {
        const rb = retryBind(l, a.recovery);
        const done = answeredFor(l.id, l.decisions, rb);
        act = done ? h("span", { class: "small", role: "status" }, `Retry ${low(deliveryWord(done))}`)
          : a.escalated && obj(a.recovery)?.needs !== "outside" ? openInSession(item, true)
          : btn("I fixed it, retry", `${key}|retry`, () => decideNow(item, "retry", rb.revision, rb.attempt, "retry", null, rb.escalation), true);
      }
      else act = btn(a.category === "authorization" ? "Review and approve" : "Answer", `${key}|open`, () => openLane(str(l.repo), l.id, `${key}|open`), true);
    } else if (l.reviewRequest && str(l.reviewRequest.text)) act = copyBtn(str(l.reviewRequest.text), "Copy review request", `${key}|copy`);
    const queued = a.category === "dependency";
    const doing = plain(l.doing) || plain(l.lastMessage) || (queued ? (deps.length ? "Foreman starts it when its dependency merges." : "Queued by Foreman, not started yet.") : l.phase ? `In ${str(l.phase)}` : "Starting");
    const acts = arr(l.activity);
    const tries = attemptLine(l);
    const [tone, sym, word] = cardState(l);
    const names = (xs) => xs.map((d) => str(d.title) || d.id).join(", ");
    const mark = queued && laneMark(l) !== "verified" ? "queued by Foreman" : laneMark(l);
    return h("article", { class: `lane-card st-${tone}${a.notReporting ? " not-reporting" : ""}`, "data-lane": l.id, "aria-label": `${str(l.title) || l.id}, ${word}` },
      h("div", { class: "lane-state" }, h("span", { class: "lane-word" }, h("span", { class: "lane-sym", "aria-hidden": "true" }, sym), ` ${word}`),
        h("span", { class: "lane-when", title: l.lastEventAt ? `Reported ${whenExact(l.lastEventAt)}` : "Not reported yet" }, queued ? "not started" : l.lastEventAt ? ago(l.lastEventAt) : "not yet")),
      h("div", { class: "lane-title" }, laneButton(str(l.repo), l.id, str(l.title) || l.id, `${key}|title`)),
      itemLine(l),
      arr(l.moves).map((m) => h("div", { class: "lane-note c-green" }, `\u2192 moved to ${str(m.to)} by ${str(m.by) || "Foreman"} ${when(m.at)}`)),
      h("div", { class: "lane-doing" }, clip(doing, 160)),
      blocks.length ? h("div", { class: "lane-note text-secondary" }, `\u2192 Blocks ${names(blocks)}.`) : null,
      deps.length ? h("div", { class: "lane-note text-secondary" }, `\u231b Waits on ${names(deps)}.`) : null,
      tries ? h("div", { class: "lane-note c-yellow" }, `\u21a9 ${tries}.`) : null,
      moveLines(l).filter((x) => x.classList.contains("move-waiting")),
      act ? h("div", { class: "lane-act" }, act) : null,
      h("div", { class: "lane-foot" }, h("span", { class: "dotted" }, h("span", null, hostName(l.harness)), cardCost(l)),
        h("span", { class: `lane-mark mark-${laneMark(l)}` }, mark)),
      h("details", { class: "lane-activity" }, h("summary", null, `Activity (${acts.length})`),
        acts.length ? h("ul", { class: "list-unstyled mb-0" }, acts.map((x) => h("li", null, h("span", { class: "text-secondary" }, `${when(x.at)} `), h("strong", null, str(x.who) || "Lane"), ` ${str(x.what)}`))) : h("div", { class: "text-secondary" }, "Nothing yet.")));
  }
  // Every card state's tone, symbol and default word, in one place.
  const CARD_STATES = {
    notrep: ["notrep", "\u25cb", "Not reporting"], authorization: ["approval", "!", "Needs approval"], judgment: ["judgment", "?", "Needs judgment"],
    outside: ["outside", "!", "Needs outside action"], stalled: ["stalled", "\u23f8", "Stalled"], recovering: ["recovering", "\u21bb", "Recovering"],
    dependency: ["queued", "\u2026", "Queued"], done: ["done", "\u2713", "Done"], moving: ["moving", "\u25cf", "Moving"], unknown: ["queued", "?", "Unknown"],
  };
  // A card's tone, symbol and state word, from the lane's attention. Lanes that need you keep the word they reported.
  function cardState(l) {
    const a = obj(l.attention) || {};
    const k = a.notReporting ? "notrep" : a.category === "recovering" && (a.stalled || a.word === "Stalled") ? "stalled" : CARD_STATES[a.category] ? a.category : "unknown";
    const [tone, sym, word] = CARD_STATES[k];
    if (k === "done") return [tone, sym, l.verified ? "Done, verified" : word];
    return [tone, sym, ["authorization", "judgment", "outside", "recovering", "unknown"].includes(k) ? str(a.word) || word : word];
  }
  // One lane in the Lifecycle layout: a bar through the phases and every return written out.
  function lifecycleRow(l) {
    const a = obj(l.attention) || {};
    const now = phaseIndex(columnOf(l));
    const back = returnsOf(l);
    const wentBack = new Set(back.map((x) => phaseIndex(x.from)));
    const nowTone = a.category === "done" ? "finished" : needsYou(l) ? "needs" : a.stalled || a.word === "Stalled" ? "stalled" : a.category === "recovering" ? "recovering" : "progress";
    const WORDS = { finished: "finished", progress: "in progress", recovering: "recovering", stalled: "stalled", needs: "needs you", back: "went back from here", todo: "not reached" };
    return h("li", { class: "list-group-item life-row", "data-lane": l.id },
      h("div", { class: "d-flex flex-wrap align-items-center gap-2" }, attnChip(a), laneButton(str(l.repo), l.id, str(l.title) || l.id, `life:${l.id}`)),
      h("ol", { class: "life-bar", "aria-label": `Phases of ${str(l.title) || l.id}` }, PHASES.map((p, i) => {
        const tone = i < now ? "finished" : i === now ? nowTone : wentBack.has(i) ? "back" : "todo";
        return h("li", { class: `seg seg-${tone}` }, h("span", null, p), h("span", { class: "visually-hidden" }, `, ${WORDS[tone]}`));
      })),
      h("div", { class: "small" }, h("strong", null, "Now: "), `${columnOf(l)}, ${low(a.word)}${l.doing || l.lastMessage ? `: ${clip(plain(l.doing) || plain(l.lastMessage), 120)}` : ""}`),
      back.map((x) => h("div", { class: "small c-yellow" }, `From ${x.from}: back to ${x.to}${x.attempt ? `, attempt ${x.attempt}` : ""}${x.by ? ` (${x.by})` : ""}`)),
      moveLines(l));
  }
  // The sprint line above the No lane yet strip: "Sprint 14 · ends Friday · board on GitHub".
  function sprintLine(repo) {
    if (!repo) return null;
    const v = V(repo);
    const it = obj(v.iteration);
    const links = obj(v.trackerLinks) || {};
    const t = obj(v.config?.tracker) || {};
    const kind = TRACKERS[str(t.provider) || str(t.kind)] || "";
    const bits = [];
    if (it) {
      bits.push(h("strong", null, str(it.name) || "Current sprint"));
      const e = parse(it.end);
      if (e !== null) {
        const days = (e - Date.now()) / DAY;
        bits.push(` \u00b7 ends ${days >= 0 && days < 7 ? new Date(e).toLocaleDateString(undefined, { weekday: "long" }) : new Date(e).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`);
      }
    }
    const boardUrl = ["board", "sprint", "backlog"].map((k) => links[k]).find(safeUrl);
    if (boardUrl) bits.push(bits.length ? " \u00b7 " : null, link(boardUrl, kind ? `board on ${kind}` : "board", { external: true }));
    return bits.length ? h("span", { class: "sprint-name" }, bits) : null;
  }
  // Open work items no lane has picked up yet, with the sprint and its toggles.
  function noLaneStrip(scope) {
    const repos = !scope || scope === "all" ? entries().filter((e) => e.status === "ok").map((e) => e.key) : [scope];
    const taken = new Set(arr(S.data?.lanes).flatMap((l) => itemsOf(l).map((it) => `${str(l.repo)}|${idOf(it)}`)));
    const mineOnly = S.filter["board|who"] === "mine";
    const outside = S.filter["board|sprint"] === "all";
    const items = [];
    for (const repo of repos) {
      for (const w of arr(V(repo).workItems)) {
        if (!str(w.id) || w.column === "done" || taken.has(`${repo}|${str(w.id)}`)) continue;
        if (!outside && w.inSprint === false) continue;
        if (mineOnly && w.mine !== true) continue;
        items.push([repo, w]);
      }
    }
    const toggle = (k, val, label, on) => h("div", { class: "form-check form-switch mb-0" },
      h("input", { class: "form-check-input", type: "checkbox", role: "switch", id: `sw-${val}`, checked: on, "data-key": `filter:${k}|${val}`,
        onchange: () => { S.filter[k] = on ? null : val; render(); } }),
      h("label", { class: "form-check-label", for: `sw-${val}` }, label));
    const sprintRepo = repos.length === 1 ? repos[0] : null;
    const SHOWN = S.more.nolane ? Infinity : 8;
    const colWord = (w) => (COLUMNS.find((c) => c[0] === w.column) || [])[1] || str(w.state);
    return [
      h("div", { class: "sprint-row" }, sprintRepo ? sprintLine(sprintRepo) : null,
        toggle("board|who", "mine", "Only mine", mineOnly), toggle("board|sprint", "all", "Include items outside the sprint", outside)),
      h("div", { class: "no-lane", role: "group", "aria-label": `No lane yet, ${plural(items.length, "work item")}` },
        h("span", { class: "no-lane-head" }, "No lane yet", h("span", { class: "no-lane-n" }, String(items.length))),
        items.length ? items.slice(0, SHOWN).map(([repo, w]) => itemEntry(itemRef(w), w.url, str(w.title), colWord(w)))
          : h("span", { class: "text-secondary" }, repos.some((r) => arr(V(r).workItems).length) ? "Every open item has a lane." : "No open work items read yet."),
        items.length > 8 ? h("button", { type: "button", class: "linkish small", "data-key": "more:nolane", "aria-expanded": S.more.nolane ? "true" : "false",
          onclick: () => { S.more.nolane = !S.more.nolane; render(); } }, S.more.nolane ? "Show fewer" : `and ${items.length - 8} more`) : null),
    ];
  }
  const remembered = (k, d, ok) => { try { const v = localStorage.getItem(k); return ok.includes(v) ? v : d; } catch { return d; } };
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  // The Board's state filters. Recovering includes stalled lanes; Queued is a lane waiting on another.
  const BOARD_STATES = [
    ["all", "All", () => true], ["needs", "Needs me", needsYou],
    ["recovering", "Recovering", (l) => obj(l.attention)?.category === "recovering"],
    ["moving", "Moving", (l) => obj(l.attention)?.category === "moving"],
    ["queued", "Queued", (l) => obj(l.attention)?.category === "dependency"],
  ];
  const boardState = () => (BOARD_STATES.some((s) => s[0] === S.filter["board|state"]) ? S.filter["board|state"] : "all");
  const boardStateTest = () => BOARD_STATES.find((s) => s[0] === boardState())[2];
  // The Board and the Inbox share one set of state filters, so a filter picked on one holds on the other.
  function boardStateChips(all) {
    const stateK = boardState();
    // "Needs me" shows the same number as the Inbox, the sidebar and the tab title.
    const count = (k, f) => (k === "needs" ? laneCounts().need : all.filter(f).length);
    return h("div", { class: "fchips", role: "group", "aria-label": "Show lanes" }, BOARD_STATES.map(([k, label, f]) => {
      const n = count(k, f);
      return h("button", { type: "button", class: "fchip", "aria-pressed": stateK === k ? "true" : "false", "data-key": `filter:board|state|${k}`, "aria-label": `${label}, ${n}`,
        onclick: () => { S.filter["board|state"] = k; remember("foreman-board-state", k); writeHash(); render(); } }, label, h("span", { class: "fchip-n", "aria-hidden": "true" }, String(n)));
    }));
  }
  function viewBoard() {
    const all = storeLanes().slice().sort(startOrder);
    const lanes = all.filter(boardStateTest());
    const layout = remembered("foreman-layout", "phases", ["phases", "lifecycle"]);
    const by = remembered("foreman-group-by", "none", GROUP_BY.map((g) => g[0]));
    const need = (ls) => ls.filter(needsYou).length;
    const needWords = (n) => `${n} need${n === 1 ? "s" : ""} you`;
    const counts = (ls) => `${plural(ls.length, "lane")}${need(ls) ? `, ${needWords(need(ls))}` : ""}`;
    const groups = [];
    if (by === "none") groups.push(["", lanes]);
    else {
      const m = new Map();
      for (const l of lanes) { const g = laneGroup(l, by); if (!m.has(g)) m.set(g, []); m.get(g).push(l); }
      groups.push(...[...m.entries()].sort((a, b) => /^No /.test(a[0]) - /^No /.test(b[0]) || a[0].localeCompare(b[0])));
      if (!groups.length) groups.push(["", lanes]);
    }
    const layoutBtn = (k, label) => h("button", { type: "button", class: `btn btn-sm${layout === k ? " active" : ""}`, "aria-pressed": layout === k ? "true" : "false", "data-key": `layout:${k}`,
      onclick: () => { remember("foreman-layout", k); render(); } }, label);
    const stateChips = boardStateChips(all);
    const groupSel = h("select", { id: "group-by", class: "form-select form-select-sm w-auto", "data-key": "group-by",
      onchange: (e) => { remember("foreman-group-by", e.target.value); render(); } }, GROUP_BY.map(([k, label]) => h("option", { value: k, selected: k === by }, label)));
    const bar = h("div", { class: "board-controls" },
      h("div", { class: "btn-group layout-switch", role: "group", "aria-label": "Layout" }, layoutBtn("phases", "Phases"), layoutBtn("lifecycle", "Lifecycle")),
      stateChips,
      h("span", { class: "d-inline-flex align-items-center gap-2" }, h("label", { class: "small text-secondary", for: "group-by" }, "Group by"), groupSel),
      h("span", { class: "board-note small text-secondary" }, "Same lanes, filters and selection in both layouts"));
    // At phone width one phase shows at a time. The default is the phase of the lane that has waited on you longest, else the first phase holding a lane.
    const waitedOn = lanes.filter(needsYou).sort((a, b) => (parse(a.openRequest?.at ?? a.lastEventAt) ?? Infinity) - (parse(b.openRequest?.at ?? b.lastEventAt) ?? Infinity))[0];
    const picked = PHASES.includes(S.filter["board|phase"]) ? S.filter["board|phase"]
      : waitedOn ? columnOf(waitedOn) : PHASES.find((p) => lanes.some((l) => columnOf(l) === p)) || PHASES[0];
    const phaseChips = layout === "phases" ? h("div", { class: "fchips phase-chips", role: "group", "aria-label": "Phase" }, PHASES.map((p) =>
      h("button", { type: "button", class: "fchip", "aria-pressed": picked === p ? "true" : "false", "data-key": `filter:board|phase|${p}`,
        onclick: () => { S.filter["board|phase"] = p; render(); } }, p, h("span", { class: "fchip-n" }, String(lanes.filter((l) => columnOf(l) === p).length))))) : null;
    const DONE_SHOWN = 5;
    const band = ([name, ls]) => {
      const head = name ? h("h3", { class: "band-head" }, `${name}, ${counts(ls)}`) : null;
      if (layout === "lifecycle") return h("div", { class: "band" }, head, ls.length ? list(ls.map(lifecycleRow)) : h("p", { class: "text-secondary small mb-0" }, "No lanes here."));
      return h("div", { class: "band" }, head, h("div", { class: "phase-board" }, PHASES.map((p) => {
        let col = ls.filter((l) => columnOf(l) === p);
        const n = need(col);
        const total = col.length;
        // Done keeps its latest few in view; the rest are one click away.
        const moreKey = `done|${name}`;
        if (p === "Done" && total > DONE_SHOWN && !S.more[moreKey]) col = col.slice().sort((a, b) => (parse(b.lastEventAt) ?? 0) - (parse(a.lastEventAt) ?? 0)).slice(0, DONE_SHOWN);
        return h("div", { class: `phase-col${picked === p ? " is-picked" : ""}${total ? "" : " is-empty"}`, role: "group", "aria-label": `${p}, ${counts(ls.filter((l) => columnOf(l) === p))}` },
          h("h4", { class: "phase-head" }, h("span", { class: "phase-name" }, p), h("span", { class: "phase-n" }, String(total))),
          n ? h("div", { class: "phase-sub c-red" }, needWords(n)) : total ? null : h("div", { class: "phase-sub text-secondary" }, PHASE_EMPTY[p] || "No lanes here"),
          col.map(laneCard),
          p === "Done" && total > DONE_SHOWN ? h("button", { type: "button", class: "linkish small", "data-key": `more:${moreKey}`, "aria-expanded": S.more[moreKey] ? "true" : "false",
            onclick: () => { S.more[moreKey] = !S.more[moreKey]; render(); } }, S.more[moreKey] ? "Show the latest 5" : `and ${total - DONE_SHOWN} more`) : null);
      })));
    };
    // With no lanes at all, the board says how one starts instead of showing six empty columns.
    if (!all.length) return [bar, needsStrip(), noLaneStrip(S.view), h("div", { class: "board-idle" },
      h("h3", { class: "h4" }, "No lanes yet"),
      h("p", { class: "mb-0 text-secondary" }, "Open a work item under No lane yet and choose Ask Foreman to start a lane, or ask Foreman in its session, for example \u201cstart a lane for #219\u201d. Each lane reports here as it moves through Specify, Review spec, Implement, Spar and PR open."))];
    return [bar, needsStrip(), noLaneStrip(S.view), phaseChips, groups.map(band)];
  }
  // What an empty phase column is waiting for.
  const PHASE_EMPTY = {
    "Specify": "Lanes start here when Foreman delegates work.",
    "Review spec": "Specifications wait here for your review.",
    "Implement": "Approved specifications are built here.",
    "Spar": "Changes are reviewed here until green.",
    "PR open": "Pull requests wait here for merge.",
    "Done": "Merged and verified lanes land here.",
  };
  // The few things waiting on you, above the Board: escalated first, then the longest waiting. Each opens its lane.
  function needsStrip() {
    const items = inboxItems().slice().sort((a, b) => Number(Boolean(b.escalated)) - Number(Boolean(a.escalated)) || (parse(a.at) ?? Infinity) - (parse(b.at) ?? Infinity));
    // Status-file needs count toward the same total as the Inbox, so the strip lists them after the store's items.
    const own = sortNeeds(fileNeeds(fileRepos()));
    const total = items.length + own.length;
    if (!total) return null;
    const SHOWN = 3;
    const storeRows = items.slice(0, SHOWN).map((i) => h("span", { class: `needs-strip-item${i.escalated ? " is-escalated" : ""}` },
      laneButton(str(i.repo), i.lane, str(i.title) || i.lane, `strip:${i.lane}`),
      h("span", { class: "text-secondary" }, ` \u00b7 ${str(i.request?.question) ? clip(plain(i.request.question), 60) : str(i.word)}`)));
    const ownRows = own.slice(0, Math.max(0, SHOWN - storeRows.length)).map((x) => {
      const lane = x.item.lane ? laneById(fileOf(x.repo), x.item.lane) : null;
      return h("span", { class: `needs-strip-item${RED.has(x.item.kind) ? " is-escalated" : ""}` },
        lane ? laneButton(x.repo, lane.id, str(lane.title) || lane.id, `strip:${needKey(x.repo, x.item)}`) : h("button", { type: "button", class: "linkish", "data-key": `strip:${needKey(x.repo, x.item)}`, onclick: () => selectPage("inbox") }, clip(plain(x.item.title) || kindOf(x.item)[0], 60)),
        h("span", { class: "text-secondary" }, ` \u00b7 ${lane ? clip(plain(x.item.title), 60) : kindOf(x.item)[0]}`));
    });
    return h("div", { class: "needs-strip", role: "group", "aria-label": `Needs you, ${total}` },
      h("span", { class: "needs-strip-head" }, "Needs you", h("span", { class: "no-lane-n" }, String(total))),
      storeRows, ownRows,
      total > SHOWN ? h("button", { type: "button", class: "linkish small", "data-key": "strip:more", onclick: () => selectPage("inbox") }, `and ${total - SHOWN} more in the Inbox`) : null);
  }
  // The local environment and worktrees Foreman records for one repository, shown on Connections.
  function repoExtras(repo) {
    const file = repo && repo !== "all" ? fileOf(repo) : null;
    if (!file) return null;
    return h("div", { class: "row g-3" },
      h("div", { class: "col-lg-6 d-flex flex-column gap-3" }, environmentSection(repo, file)),
      h("div", { class: "col-lg-6 d-flex flex-column gap-3" }, worktreesSection(repo, file)));
  }
  // Spend. The dashboard server runs CodeBurn's export when Spend opens or on its Refresh, never Foreman.
  // The card, drawer and footer show the last read. Credits and money are never added together.
  const SPEND = { data: null, error: null, open: false, openedAt: 0, peeked: false, timer: null };
  const SPEND_PERIODS = [["today", "Today"], ["7d", "7 days"], ["30d", "30 days"]];
  const SPEND_BY = [["lane", "Lane"], ["item", "Work item"], ["host", "Host"], ["model", "Model"], ["phase", "Phase"]];
  async function loadSpend(read) {
    clearTimeout(SPEND.timer);
    try {
      const response = await api(`/api/spend${read ? "?read=1" : ""}`);
      if (response.status === 401) { lock(); return; }
      if (response.ok) { SPEND.data = await response.json(); SPEND.error = null; }
      else SPEND.error = `The dashboard could not read spend (HTTP ${response.status}).`;
    } catch { SPEND.error = "The dashboard could not reach its server to read spend."; }
    // A read takes minutes, so the page asks again until it finishes.
    if (SPEND.data?.status === "reading") SPEND.timer = setTimeout(() => loadSpend(false), 3000);
    render();
  }
  // The card, drawer and footer ask once for the last read; they never start one.
  function spendPeek() { if (!SPEND.data && !SPEND.peeked && !S.locked) { SPEND.peeked = true; loadSpend(false); } }
  const credits = (n) => { const v = num(n) || 0; return v > 0 && v < 10 ? v.toFixed(1).replace(/\.0$/, "") : Math.round(v).toLocaleString(); };
  const money = (n) => `${str(obj(SPEND.data?.currency)?.symbol) || "$"}${(num(n) || 0).toFixed(2)}`;
  const moneyName = () => str(SPEND.data?.moneyLabel) || "Claude Code";
  const andList = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}` : xs[0] || "");
  // The one estimate wording: "52 credits estimated", or "about 52 credits" where the amount leads a sentence.
  const marked = (text, est, lead) => (!est ? text : lead ? `about ${text}` : `${text} estimated`);
  // One amount in each currency it has, side by side, each marked where CodeBurn estimated it.
  function spendAmount(t) {
    const out = [];
    if (num(t.credits) || !num(t.money)) out.push(marked(`${credits(t.credits)} credits`, t.creditsEstimated));
    if (num(t.money)) out.push(marked(money(t.money), t.moneyEstimated));
    return out.join(", ");
  }
  const perDelivery = (t, n) => (n ? spendAmount({ ...t, credits: (num(t.credits) || 0) / n, money: (num(t.money) || 0) / n }) : "not yet");
  const spendLane = (id) => (SPEND.data?.status === "ready" || SPEND.data?.periods ? obj(obj(SPEND.data.lanes)?.[id]) : null);
  // A lane's amounts, named by its registered harness: Copilot in credits, Claude Code in money; any other harness names no product.
  function laneParts(c, card) {
    const cr = marked(`${credits(c.credits)} credits`, c.creditsEstimated), mo = marked(money(c.money), c.moneyEstimated);
    const crPart = card ? `Copilot, ${cr}` : `${credits(c.credits)} Copilot credits`;
    const moPart = (name) => (card ? `${name}, ${mo}` : `${money(c.money)} on ${name}`);
    if (c.unit === "credits") return [crPart, ...(num(c.money) ? [moPart(moneyName())] : [])];
    if (c.unit === "money") return [moPart("Claude Code"), ...(num(c.credits) ? [crPart] : [])];
    return [...(num(c.credits) ? [card ? cr : `${credits(c.credits)} credits`] : []), ...(num(c.money) ? [card ? mo : money(c.money)] : [])];
  }
  // The cost line on a lane card: "Copilot, 46 credits", marked estimated where CodeBurn marked it.
  function cardCost(l) {
    spendPeek();
    const d = SPEND.data;
    if (d?.status === "missing") return h("span", { class: "cost-slot", "data-lane": l.id }, "CodeBurn not installed");
    const c = spendLane(l.id);
    if (!c || !c.matched) return h("span", { class: "cost-slot", "data-lane": l.id, hidden: true });
    const parts = laneParts(c, true);
    return h("span", { class: "cost-slot", "data-lane": l.id, title: "Cost so far, from CodeBurn" }, parts.length ? parts.join("; ") : "No cost recorded");
  }
  // The drawer's Cost line.
  function drawerCost(l) {
    spendPeek();
    const d = SPEND.data;
    const slot = (text) => h("span", { class: "cost-slot", "data-lane": l.id }, text);
    if (d?.status === "missing") return slot("CodeBurn not installed");
    const c = spendLane(l.id);
    if (!c) return slot(d?.status === "reading" ? "Reading CodeBurn now" : "Not read yet. Open Spend to read CodeBurn.");
    if (!c.matched) return slot("No session recorded for this lane, so CodeBurn's calls cannot be matched to it");
    const parts = laneParts(c, false);
    const est = (num(c.credits) && c.creditsEstimated) || (num(c.money) && c.moneyEstimated);
    return slot(`${parts.length ? parts.join(" and ") : "No cost recorded"} so far${c.partial ? " in the last 30 days" : ""}, from CodeBurn${est ? ", marked estimated" : ""}`);
  }
  // The sidebar footer's today's cost, which opens Spend.
  function footerCost(f) {
    if (S.page !== "spend") SPEND.open = false;
    spendPeek();
    const d = SPEND.data;
    let text = str(obj(f.cost)?.text);
    if (!text && d?.status === "missing") text = "Today's cost: CodeBurn not installed";
    else if (!text && obj(d?.periods)?.today) {
      const t = d.periods.today.all;
      text = `Today ${marked(`${credits(t.credits)} Copilot credits`, t.creditsEstimated, true)}${num(t.money) ? ` and ${marked(money(t.money), t.moneyEstimated, true)} on ${moneyName()}` : ""}`;
    } else if (!text) text = "Today's cost: not read yet";
    return h("div", null, h("button", { type: "button", class: "linkish cost-slot", "data-key": "foot:cost", onclick: () => selectPage("spend") }, text));
  }
  function spendChart(title, days, key, fmt) {
    const vals = days.map((d) => num(d[key]) || 0);
    const max = Math.max(0, ...vals);
    const many = days.length > 7;
    const dayName = (day) => { const t = new Date(`${day}T12:00:00`); return many ? String(t.getDate()) : t.toLocaleDateString(undefined, { weekday: "short" }); };
    const said = days.map((d, i) => `${d.day} ${fmt(vals[i])}${d[`${key}Estimated`] ? " estimated" : ""}`).join(", ");
    return h("figure", { class: "spend-chart-wrap mb-0" },
      h("figcaption", { class: "small text-secondary mb-1" }, title),
      h("div", { class: "spend-chart", role: "img", "aria-label": `${title}: ${said}` }, days.map((d, i) => {
        const est = Boolean(d[`${key}Estimated`]);
        const bar = h("span", { class: `spend-bar${est ? " est" : ""}` });
        bar.style.height = `${max ? Math.max(vals[i] ? 2 : 0, (vals[i] / max) * 100) : 0}%`;
        return h("div", { class: "spend-col", title: `${d.day}: ${fmt(vals[i])}${est ? " estimated" : ""}` },
          h("div", { class: "spend-track" }, bar),
          h("span", { class: "spend-day", "aria-hidden": "true" }, !many || i % 5 === 0 || i === days.length - 1 ? dayName(d.day) : ""));
      })));
  }
  function spendTable(p, by) {
    const rows = arr(p.by?.[by]);
    if (!rows.length) return empty("CodeBurn recorded no calls in this period.");
    const head = (SPEND_BY.find((b) => b[0] === by) || ["", "Lane"])[1];
    const laneOf = (r) => (r.lane ? storeLanes("all").find((l) => l.id === r.lane) : null);
    const name = (r) => { const l = laneOf(r); return l ? laneButton(str(l.repo), l.id, str(r.label) || l.id, `spend:lane|${l.id}`) : str(r.label); };
    const isLane = by === "lane";
    const table = h("div", { class: "table-responsive d-none d-md-block" }, h("table", { class: "table card-table table-vcenter dense-table" },
      h("thead", null, h("tr", null, h("th", null, head),
        isLane ? [h("th", null, "Work items"), h("th", null, "Host")] : null,
        h("th", { class: "w-num" }, "Calls"), h("th", null, "Spend"),
        isLane ? [h("th", { class: "w-num" }, "Accepted deliveries"), h("th", null, "Per delivery")] : null)),
      h("tbody", null, rows.map((r) => h("tr", null, h("td", { class: "row-title" }, name(r)),
        isLane ? [h("td", null, r.lane ? andList(strs(r.workItems)) || "No work item" : ""), h("td", null, str(r.host))] : null,
        h("td", { class: "w-num" }, String(num(r.calls) || 0)), h("td", null, spendAmount(r)),
        isLane ? [h("td", { class: "w-num" }, r.lane ? String(num(r.deliveries) || 0) : ""), h("td", null, r.lane ? perDelivery(r, num(r.deliveries)) : "")] : null)))));
    // Narrow screens get one sentence per row instead of the table.
    const phone = list(rows.map((r) => h("li", { class: "list-group-item small" }, name(r),
      [isLane && r.lane ? andList(strs(r.workItems)) || "No work item" : "", isLane && r.lane ? str(r.host) : "", spendAmount(r),
        isLane && r.lane ? `per delivery ${perDelivery(r, num(r.deliveries))}` : ""].filter(Boolean).map((x) => `, ${x}`).join(""))), "d-md-none");
    const shared = by === "item" ? h("p", { class: "small text-secondary mb-0" }, "A lane with several work items counts in full under each of them, so these rows can add up to more than the total.") : null;
    return [table, phone, shared];
  }
  function viewSpend() {
    if (!SPEND.open) {
      SPEND.open = true;
      const recent = Date.now() - SPEND.openedAt < 45000;
      SPEND.openedAt = Date.now();
      loadSpend(!recent);
    }
    const d = SPEND.data;
    const period = remembered("foreman-spend-period", "7d", SPEND_PERIODS.map((x) => x[0]));
    const by = remembered("foreman-spend-by", "lane", SPEND_BY.map((x) => x[0]));
    const reading = d?.status === "reading";
    const refresh = h("button", { type: "button", class: "btn btn-sm", "data-key": "spend:refresh", disabled: reading || d?.status === "missing" ? true : null, onclick: () => loadSpend(true) }, reading ? "Reading\u2026" : "Refresh");
    const src = d?.readAt ? `From CodeBurn on this PC, read ${ago(d.readAt)}` : reading ? "Reading CodeBurn on this PC" : "From CodeBurn on this PC";
    const tab = (k, label) => h("button", { type: "button", class: "fchip", "aria-pressed": period === k ? "true" : "false", "data-key": `spend:period|${k}`,
      onclick: () => { remember("foreman-spend-period", k); render(); } }, label);
    const bySel = h("select", { id: "spend-by", class: "form-select form-select-sm w-auto", "data-key": "spend:by",
      onchange: (e) => { remember("foreman-spend-by", e.target.value); render(); } }, SPEND_BY.map(([k, label]) => h("option", { value: k, selected: k === by }, label)));
    const bar = h("div", { class: "card-strip d-flex flex-wrap align-items-center gap-2" },
      h("div", { class: "fchips", role: "group", "aria-label": "Period" }, SPEND_PERIODS.map(([k, label]) => tab(k, label))),
      h("label", { class: "small text-secondary", for: "spend-by" }, "Break down by"), bySel,
      h("span", { class: "small text-secondary ms-auto" }, src));
    if (!d) return section("spend", "Spend", null, refresh, empty(SPEND.error || "Reading spend\u2026"));
    if (d.status === "missing") return section("spend", "Spend", null, refresh, h("p", { class: "mb-1 fw-medium" }, "CodeBurn not installed"),
      empty("Spend reads CodeBurn's export on this PC. Run npx cohortex to install CodeBurn with Foreman, then open Spend again. The first read can take a couple of minutes."));
    const p = obj(obj(d.periods)?.[period]);
    const notes = [
      SPEND.error ? h("p", { class: "small c-red mb-2" }, SPEND.error) : null,
      d.status === "failed" ? h("p", { class: "small c-red mb-2" }, `The last CodeBurn read failed: ${str(d.error)}`) : null,
      reading && p ? h("p", { class: "small text-secondary mb-2" }, `Reading CodeBurn again since ${when(d.readingSince)}; these figures are from the previous read.`) : null,
    ];
    if (!p) return section("spend", "Spend", null, refresh, bar, notes,
      empty(reading ? `Reading CodeBurn on this PC since ${when(d.readingSince)}. A 30-day read can take a few minutes.` : "Not read yet. Refresh reads CodeBurn on this PC."));
    const plabel = (SPEND_PERIODS.find((x) => x[0] === period) || ["", ""])[1];
    const all = obj(p.all) || {}, lanesT = obj(p.lanes) || {}, fm = obj(p.foreman) || {}, other = obj(p.other) || {};
    const dl = obj(p.deliveries) || {}, dc = obj(p.deliveryCost) || {};
    const est = (t, k) => (t[`${k}Estimated`] ? note("estimated") : null);
    const fig = (label, value, sub, mark) => h("div", { class: "spend-fig" }, h("div", { class: "small text-secondary" }, label), h("div", { class: "spend-val" }, value, mark), h("div", { class: "small" }, sub));
    const share = num(all.credits) ? Math.round(((num(fm.credits) || 0) / all.credits) * 100) : 0;
    const figs = h("div", { class: "spend-figs" },
      fig(`Copilot, ${plabel}`, `${all.creditsEstimated ? "about " : ""}${credits(all.credits)} credits`,
        `${credits(lanesT.credits)} on lanes, ${credits(fm.credits)} on Foreman, ${credits(other.credits)} in other sessions`, est(all, "credits")),
      fig(`${moneyName()}, ${plabel}`, money(all.money),
        [`${money(lanesT.money)} on lanes`, num(fm.money) ? `${money(fm.money)} on Foreman` : "", `${money(other.money)} in other sessions`].filter(Boolean).join(", "), est(all, "money")),
      fig("Per accepted delivery", dl.credits ? `${credits((num(dc.credits) || 0) / dl.credits)} credits` : "not yet",
        [dl.credits ? `${credits(dc.credits)} Copilot lane credits over ${plural(dl.credits, "accepted delivery", "accepted deliveries")}` : "no Copilot lane delivered yet",
          dl.money ? `${marked(money((num(dc.money) || 0) / dl.money), dc.moneyEstimated)} per ${moneyName()} delivery` : `no ${moneyName()} lane delivered yet`].join(", "),
        dl.credits ? est(dc, "credits") : null),
      fig("Foreman itself", d.foremanKnown ? spendAmount(fm) : "not known yet",
        d.foremanKnown ? `${share}% of Copilot spend, ${plural(num(fm.calls) || 0, "model call")}` : "Foreman has not reported its own session yet, so its calls count as other sessions"));
    const unit = str(obj(d.currency)?.code) === "USD" || !str(obj(d.currency)?.code) ? "dollars" : str(d.currency.code);
    const days = arr(p.daily);
    const charts = h("div", { class: "spend-charts" },
      spendChart("Copilot credits per day, estimated where Copilot did not record exact credits", days, "credits", (v) => `${credits(v)} credits`),
      spendChart(`${moneyName()} ${unit} per day, counted apart from Copilot credits and never added to them`, days, "money", money));
    return section("spend", "Spend", null, refresh, bar, notes, figs, charts,
      num(all.unpriced) ? h("p", { class: "small text-secondary mb-0" }, `CodeBurn could not price ${plural(all.unpriced, "call")} in this period; they count as zero.`) : null,
      spendTable(p, by),
      h("p", { class: "small text-secondary mb-0" }, "Spend only reads CodeBurn. It sets no budget, raises no alert and never stops or holds a lane."));
  }
  // Phone access: started, extended and stopped, and phones paired and unpaired, from this PC only.
  const PHONE = { status: null, code: null, error: null, busy: false, loading: false };
  async function loadPhone() {
    if (PHONE.loading || S.locked) return;
    PHONE.loading = true;
    try {
      const response = await api("/api/phone");
      const json = await response.json().catch(() => ({}));
      PHONE.status = response.ok ? json : null;
      if (!response.ok) PHONE.error = str(json.message) || "Phone access is not running in this dashboard.";
      else if (PHONE.error && !PHONE.busy && !json.signInNeeded) PHONE.error = null;
      if (!json.code || !json.on) PHONE.code = null;
    } catch {
      PHONE.status = null;
    } finally {
      PHONE.loading = false;
    }
    if (S.page === "phone") render();
  }
  async function phoneAction(action, body) {
    if (PHONE.busy) return;
    PHONE.busy = action;
    PHONE.error = null;
    render();
    try {
      const response = await fetch(`/api/phone/${action}`, {
        method: "POST", cache: "no-store",
        headers: { "x-foreman-key": pageKey, "content-type": "application/json" },
        body: JSON.stringify(body || {}),
      });
      const json = await response.json().catch(() => ({}));
      if (action === "code" && response.ok) PHONE.code = json;
      else if (json && typeof json.on === "boolean") PHONE.status = json;
      if (!response.ok) PHONE.error = str(json.message) || `The action failed with status ${response.status}.`;
      if (action === "stop" && response.ok) PHONE.code = null;
    } catch {
      PHONE.error = "The dashboard did not answer.";
    } finally {
      PHONE.busy = false;
    }
    if (action === "code") await loadPhone(); else render();
  }
  setInterval(() => { if (S.page === "phone" && !document.hidden) loadPhone(); }, 10000);
  function untilText(v) {
    const t = parse(v);
    if (t === null) return "";
    const d = new Date(t), now = new Date();
    if (d.toDateString() === now.toDateString()) return hm(d);
    if (d.toDateString() === new Date(now.getTime() + DAY).toDateString()) return `${hm(d)} tomorrow`;
    return `${hm(d)} on ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}`;
  }
  function viewPhone() {
    // The server's change push updates footer.phone; reload so pairing, unpairing and expiry show at once.
    const footerSig = JSON.stringify(S.data?.footer?.phone ?? null);
    if (PHONE.footerSig !== undefined && PHONE.footerSig !== footerSig) loadPhone();
    PHONE.footerSig = footerSig;
    if (!PHONE.status && !PHONE.loading && !PHONE.error) loadPhone();
    const st = PHONE.status;
    const busy = (action) => PHONE.busy === action;
    const button = (action, label, cls, body, extra) => h("button", {
      type: "button", class: `btn ${cls}`, "data-key": `phone:${action}${body?.id ? `|${body.id}` : ""}`,
      disabled: Boolean(PHONE.busy) || extra?.disabled, onclick: () => phoneAction(action, body),
    }, busy(action) ? `${label}...` : label);
    const notice = PHONE.error ? h("div", { class: "alert alert-warning mb-3", role: "alert" }, PHONE.error) : null;
    if (!st) {
      return section("phone:access", "Phone access", null, null, notice,
        PHONE.error ? null : empty("Reading phone access..."));
    }
    const signIn = st.signInNeeded ? h("div", { class: "alert alert-warning mb-3", role: "alert" },
      "The PC's tunnel sign-in has lapsed. Run ", h("code", null, "devtunnel user login"),
      " with the Microsoft account that owns this PC's tunnel, then start phone access again.") : null;
    const out = [];
    if (!st.on) {
      const ended = st.endedAt ? h("p", { class: "text-secondary" },
        `Phone access ended at ${untilText(st.endedAt)}${st.endReason === "expired" ? ", when its time ran out" : st.endReason === "stopped" ? ", when you stopped it" : ""}. Its tunnel was deleted.`) : null;
      out.push(section("phone:access", "Phone access", null, null, notice, signIn,
        h("p", null, "Phone access is off. Starting it opens a second port on this PC and a Microsoft dev tunnel to that port alone, restricted to your Microsoft account. It lasts 24 hours, can be extended to 7 days, and never longer than 30."),
        ended,
        st.portError ? h("p", { class: "text-warning" }, `The phone port could not listen: ${st.portError}`) : null,
        h("div", { class: "d-flex flex-wrap gap-2" }, button("start", "Start phone access", "btn-primary", null, { disabled: Boolean(st.portError) }))));
    } else {
      const atLongest = parse(st.until) !== null && parse(st.longest) !== null && parse(st.until) >= parse(st.longest);
      const code = PHONE.code && parse(PHONE.code.expires) > Date.now() ? PHONE.code : null;
      out.push(section("phone:pair", "Pair a phone", null, null,
        code ? h("div", { class: "d-flex flex-wrap gap-3 align-items-start" },
          h("img", { class: "phone-qr", src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(code.qr)}`, alt: `QR code for the phone access address with pairing code ${code.code}` }),
          h("div", { class: "flex-fill" },
            h("p", { class: "fw-medium mb-1" }, "Code valid for 5 minutes, works once."),
            h("p", { class: "mb-2" }, "Scan with your phone's camera and sign in with the Microsoft account that owns this PC's tunnel."),
            h("p", { class: "mb-2" }, "Or type this code on the phone: ", h("span", { class: "font-monospace fs-3 phone-code" }, code.code)),
            h("p", { class: "small text-secondary mb-2" }, `Expires at ${whenExact(code.expires)}.`),
            button("code", "New code", "btn-outline-secondary")))
          : [h("p", null, "Show a QR code to scan with your phone, or a code to type on it. A code works once within 5 minutes."),
            button("code", "Show pairing code", "btn-primary")]));
      out.push(section("phone:access", "Phone access", null, null, notice, signIn,
        h("p", { class: "fw-medium" }, `Phone access is on until ${untilText(st.until)}: the tunnel lets only your Microsoft account in.`),
        h("p", null, "Your phone can see the Board, Inbox and lane details, approve, answer, retry and defer, and copy ready messages. Only this PC can open a lane's session, read the full specification, pair or unpair devices and start or stop phone access, and reach the lane tools and Foreman's files."),
        st.url ? h("p", { class: "small text-secondary" }, "Tunnel address: ", mono(st.url)) : null,
        h("div", { class: "d-flex flex-wrap gap-2" },
          button("stop", "Stop phone access", "btn-outline-danger"),
          button("extend", "Extend to 7 days", "btn-outline-secondary", null, { disabled: atLongest })),
        atLongest ? h("p", { class: "small text-secondary mt-2 mb-0" }, "Phone access has reached its longest span of 30 days.") : null));
    }
    const pairings = arr(st.pairings);
    out.push(section("phone:devices", "Paired devices", pairings.length || null, null,
      pairings.length ? list(pairings.map((p) => row(
        h("div", { class: "flex-fill" }, h("div", { class: "fw-medium" }, str(p.name) || "Phone"),
          h("div", { class: "small text-secondary" }, `Last seen ${ago(p.lastSeen)}, expires in ${duration(Math.max(0, (parse(p.expires) ?? 0) - Date.now()))} unless used`)),
        button("unpair", "Unpair", "btn-outline-secondary btn-sm", { id: str(p.id) }))))
        : empty("No phone is paired. A pairing lasts until you unpair it or it goes 30 days unused.")));
    return out;
  }

  // Review addresses identify sites; only private launch links open the owner's copy.
  const SITE_COLUMNS = {
    spec: [["open", "Open"], ["approved", "Approved"]],
    "code-review": [["reviewing", "Reviewing"], ["written-up", "Written up"], ["posting", "Posting"], ["posted", "Posted"], ["stale", "Stale findings"]],
  };
  const SITE_KIND_WORD = { spec: "Specification", "code-review": "Code review" };
  const SITES = { health: {}, loading: false, at: 0 };
  const loopbackHttp = (v) => {
    try { const u = new URL(str(v)); return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost") ? u.href : null; } catch { return null; }
  };
  const ownerLaunch = (v) => {
    const address = loopbackHttp(v);
    if (!address) return null;
    const u = new URL(address);
    return u.pathname === "/_review/owner" && u.searchParams.get("token") ? address : null;
  };
  // Cross-site frames cannot establish the owner's SameSite cookie.
  const inlineOwner = (v) => ownerLaunch(v) && new URL(v).hostname === location.hostname ? ownerLaunch(v) : null;
  function reviewSites() {
    return storeLanes().filter((l) => !l.endedAt).flatMap((l) => arr(obj(l.data)?.sites)
      .filter((s) => obj(s) && SITE_COLUMNS[s.kind] && loopbackHttp(s.address))
      .map((s) => ({ ...s, lane: l })));
  }
  // An unknown state goes in its kind's first column, so a site is never dropped.
  const siteColumn = (s) => (SITE_COLUMNS[s.kind].some(([k]) => k === str(s.state)) ? str(s.state) : SITE_COLUMNS[s.kind][0][0]);
  const siteCount = (s, k) => { const n = obj(s.counts)?.[k]; return Number.isInteger(n) && n > 0 ? n : 0; };
  const siteWaitsOnYou = (s) => (s.kind === "code-review" ? str(s.state) === "posting" && siteCount(s, "included") > 0 : siteColumn(s) === "open" && siteCount(s, "waiting") > 0);
  function siteCountWords(s) {
    const words = [];
    if (siteCount(s, "waiting")) words.push(`${plural(siteCount(s, "waiting"), "comment")} waiting`);
    if (siteCount(s, "included")) words.push(`${siteCount(s, "included")} included`);
    if (siteCount(s, "posted")) words.push(`${siteCount(s, "posted")} posted`);
    if (siteCount(s, "stale")) words.push(`${siteCount(s, "stale")} stale`);
    return words.length ? words.join(", ") : s.kind === "spec" ? "No comments waiting" : "No findings yet";
  }
  async function loadSitesHealth() {
    if (SITES.loading || S.locked) return;
    SITES.loading = true;
    const answering = (health) => JSON.stringify(Object.entries(health).map(([k, v]) => [k, obj(v)?.answering]).sort());
    const before = answering(SITES.health);
    try {
      const response = await api("/api/sites/health");
      if (response.ok) { SITES.health = obj(await response.json()) || {}; SITES.at = Date.now(); }
    } catch {}
    finally { SITES.loading = false; }
    // Re-render only on a change, so an open site is not reloaded by every check.
    if (S.page === "reviews" && answering(SITES.health) !== before) render();
  }
  setInterval(() => { if (S.page === "reviews" && !document.hidden) loadSitesHealth(); }, 10000);
  function siteCard(s) {
    const address = loopbackHttp(s.address);
    const owner = ownerLaunch(s.ownerAddress);
    const here = inlineOwner(owner);
    const laneName = str(s.lane.title) || s.lane.id;
    const title = str(s.title) || SITE_KIND_WORD[s.kind];
    const down = obj(SITES.health[address])?.answering === false;
    const open = S.reviewOpen === address;
    const key = `site:${s.lane.id}|${address}`;
    const revision = str(s.revision);
    return h("article", { class: `lane-card review-card${down ? " not-reporting" : ""}`, "data-site": address, "aria-label": `${title}, ${SITE_KIND_WORD[s.kind]}${down ? ", not answering" : ""}` },
      h("div", { class: "lane-state" }, h("span", { class: "lane-word" }, SITE_KIND_WORD[s.kind]),
        revision ? h("span", { class: "lane-when" }, /^\d+$/.test(revision) ? `${s.kind === "spec" ? "Revision" : "Review round"} ${revision}` : revision) : null),
      h("div", { class: "lane-title" }, title),
      h("div", { class: "small text-secondary" }, `Lane: ${laneName}`),
      h("div", { class: "lane-doing" }, siteCountWords(s)),
      down ? h("div", { class: "lane-note c-yellow", role: "status" }, "\u25cb Not answering") : null,
      !owner ? h("div", { class: "lane-note", role: "status" }, "Owner link missing. The lane must report its private launch link.") :
        !here ? h("div", { class: "lane-note", role: "status" }, "Open in a new tab to establish the private owner session.") : null,
      h("div", { class: "review-acts" },
        h("button", { type: "button", class: "btn btn-sm", disabled: !here, "data-key": `${key}|here`, "aria-expanded": open ? "true" : "false",
          onclick: () => { S.reviewOpen = open ? null : address; render(); if (!open) $("review-open")?.scrollIntoView({ block: "start" }); } }, open ? "Close" : "Open here"),
        owner ? link(owner, "Open in new tab", { class: "btn btn-sm", external: true, "data-key": `${key}|tab` }) : null,
        link(address, "Reviewer copy", { class: "btn btn-sm", external: true, "data-key": `${key}|reviewer` })));
  }
  function viewReviews() {
    if (!SITES.loading && Date.now() - SITES.at > 5000) loadSitesHealth();
    const sites = reviewSites();
    const out = [];
    const shown = sites.find((s) => loopbackHttp(s.address) === S.reviewOpen && inlineOwner(s.ownerAddress));
    if (S.reviewOpen && !shown) S.reviewOpen = null;
    if (shown) {
      const title = str(shown.title) || SITE_KIND_WORD[shown.kind];
      out.push(h("section", { class: "card review-open", id: "review-open" }, h("div", { class: "card-body" },
        h("div", { class: "d-flex flex-wrap align-items-center gap-2" },
          h("h3", { class: "h4 mb-0 flex-fill" }, title),
          link(ownerLaunch(shown.ownerAddress), "Open in new tab", { class: "btn btn-sm", external: true }),
          h("button", { type: "button", class: "btn btn-sm", "data-key": "review-open|close", onclick: () => { S.reviewOpen = null; render(); } }, "Close")),
        h("iframe", { class: "review-frame", src: inlineOwner(shown.ownerAddress), referrerpolicy: "no-referrer", title: `${title}, ${SITE_KIND_WORD[shown.kind]}`, sandbox: "allow-scripts allow-same-origin allow-forms allow-popups" }))));
    }
    if (!sites.length) {
      out.push(section("reviews:none", "Reviews", null, null, empty("No lane is serving a review site. A specification or code review appears here when its lane reports it, and leaves when the lane ends.")));
      return out;
    }
    for (const kind of ["code-review", "spec"]) {
      const mine = sites.filter((s) => s.kind === kind);
      if (!mine.length) continue;
      const cols = SITE_COLUMNS[kind];
      const fkey = `reviews|${kind}`;
      const picked = cols.some(([k]) => k === S.filter[fkey]) ? S.filter[fkey] : (cols.find(([k]) => mine.some((s) => siteColumn(s) === k)) || cols[0])[0];
      const chips = h("div", { class: "fchips phase-chips", role: "group", "aria-label": `${SITE_KIND_WORD[kind]} stage` }, cols.map(([k, label]) =>
        h("button", { type: "button", class: "fchip", "aria-pressed": picked === k ? "true" : "false", "data-key": `filter:${fkey}|${k}`,
          onclick: () => { S.filter[fkey] = k; render(); } }, label, h("span", { class: "fchip-n" }, String(mine.filter((s) => siteColumn(s) === k).length)))));
      const board = h("div", { class: `phase-board review-board review-board-${kind}` }, cols.map(([k, label]) => {
        const col = mine.filter((s) => siteColumn(s) === k);
        return h("div", { class: `phase-col${picked === k ? " is-picked" : ""}${col.length ? "" : " is-empty"}`, role: "group", "aria-label": `${label}, ${plural(col.length, "site")}` },
          h("h4", { class: "phase-head" }, h("span", { class: "phase-name" }, label), h("span", { class: "phase-n" }, String(col.length))),
          col.length ? null : h("div", { class: "phase-sub text-secondary" }, "No sites here"),
          col.map(siteCard));
      }));
      out.push(h("div", { class: "band" }, h("h3", { class: "band-head" }, `${kind === "spec" ? "Specifications" : "Code reviews"}, ${plural(mine.length, "site")}`), chips, board));
    }
    return out;
  }

  const VIEW_FN = { board: viewBoard, inbox: viewInbox, focus: viewFocus, reviews: viewReviews, crs: viewCrs, deploys: viewDeploys, spend: viewSpend, team: viewTeam, nudges: viewNudges, update: viewUpdate, connections: viewConnections, activity: viewActivity, phone: viewPhone };
  function selectPage(k) {
    const next = pageOf(k);
    const menu = $("side-menu");
    if (menu && menu.classList.contains("show") && window.tabler?.Collapse) window.tabler.Collapse.getOrCreateInstance(menu).hide();
    if (S.page === next) return;
    S.page = next;
    writeHash();
    render();
    window.scrollTo(0, 0);
    $("main").focus({ preventScroll: true });
  }
  // Live counts beside each view in the sidebar, so each says whether it holds something for you.
  // Only the Inbox count is a red badge; every other count is a plain number, and Daily update and Phone access say a word.
  function pageBadge(k) {
    const repo = S.view;
    if (k === "board") { const n = storeLanes().length; return n ? [String(n), "lanes"] : null; }
    if (k === "inbox") { const n = laneCounts().need; return n ? [String(n), "need you", true] : null; }
    if (k === "focus") { const n = laneCounts().need; return n ? [String(n), "need you"] : null; }
    if (k === "reviews") { const n = reviewSites().filter(siteWaitsOnYou).length; return n ? [String(n), "waiting on you"] : null; }
    if (k === "update") return obj(S.data?.update) && str(S.data.update.text) ? ["ready", ""] : null;
    if (k === "phone") { const p = obj(S.data?.footer?.phone); return [p && p.on ? "on" : "off", ""]; }
    if (!repo || repo === "all" || !fileOf(repo)) return null;
    const v = V(repo);
    if (k === "crs") { const n = openCrs(repo).filter((c) => c.waitingOnMe === true).length; return n ? [String(n), "waiting on you"] : null; }
    if (k === "deploys") { const n = arr(v.deployments).length; return n ? [String(n), "environments"] : null; }
    if (k === "team") { const n = arr(v.team).length; return n ? [String(n), "people"] : null; }
    if (k === "nudges") { const n = arr(obj(v.nudges)?.chase).length; return n ? [String(n), "people to chase"] : null; }
    if (k === "connections") {
      const all = srcList(repo);
      const bad = all.filter((s) => srcDef(s)[2] === "bad").length;
      return all.length ? bad ? [`! ${bad}`, `of ${all.length} sources need attention`] : [String(all.length), "sources"] : null;
    }
    return null;
  }
  // A sidebar footer line: a coloured dot and its words, so no state is colour alone.
  const footLine = (tone, ...kids) => h("div", { class: "foot-line" }, h("span", { class: `dot ${tone}`, "aria-hidden": "true" }), h("span", null, ...kids));
  function renderNav() {
    const nav = $("nav");
    const foot = $("side-foot");
    if (S.locked || !S.data) { nav.replaceChildren(); foot.replaceChildren(...connLines()); return; }
    nav.replaceChildren(...NAV.map(([group, pages]) => h("div", { class: "side-group" },
      h("h2", { class: "side-label" }, group),
      h("ul", { class: "list-unstyled mb-0" }, pages.map(([k, label]) => {
        const b = pageBadge(k);
        return h("li", null, h("button", { type: "button", class: `side-link${S.page === k ? " active" : ""}`, "data-key": `page:${k}`, "aria-current": S.page === k ? "page" : null,
          "aria-label": b ? `${label}, ${b[0].replace(/^! /, "")} ${b[1]}`.trim() : null, onclick: () => selectPage(k) },
          h("span", null, label), b ? h("span", { class: `ms-auto ${b[2] ? "badge bg-red text-red-fg side-badge" : "side-count"}${k === "connections" && b[0].startsWith("!") ? " c-yellow" : ""}`, "aria-hidden": "true" }, b[0]) : null));
      })))));
    const f = obj(S.data.footer) || {};
    const hosts = Object.entries(obj(f.hosts) || {}).filter(([, n]) => num(n));
    const p = obj(f.phone);
    const cost = footerCost(f);
    foot.replaceChildren(
      footLine(hosts.length ? "on" : "idle", "Lanes reporting: ", hosts.length ? hosts.map(([k, n]) => `${n} ${hostName(k)}`).join(", ") : "none"),
      ...connLines(),
      cost.hidden ? cost : h("div", { class: "foot-line foot-cost" }, cost),
      footLine(p && p.on ? "on" : "idle", h("button", { type: "button", class: "linkish", "data-key": "foot:phone", onclick: () => selectPage("phone") },
        p && p.on ? `Phone access on${p.until ? ` until ${when(p.until)}` : ""}${p.paired ? ", paired" : ""}` : "Phone access off")));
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
    const wrap = (out) => main.append(h("div", { class: "col-12 d-flex flex-column gap-3" }, out));
    const firstRun = !entries().length && !arr(S.data.lanes).length;
    if (STORE_PAGES.has(S.page) && !(firstRun && (S.page === "board" || S.page === "inbox"))) { wrap(VIEW_FN[S.page](S.view, null)); return; }
    if (!entries().length) {
      if (!firstRun) { wrap(viewBoard()); return; }
      const s = obj(S.data.server) || {};
      main.append(h("div", { class: "col-12" }, h("div", { class: "card" }, h("div", { class: "card-body" },
        h("h2", { class: "card-title" }, "Start your first briefing"),
        h("p", null, "Select Foreman in your agent host, for example ", h("code", null, "copilot --agent foreman"), ". This page updates on its own when the first briefing is written."),
        kv([["Address", mono(str(s.url))], ["Version", str(s.version)], ["Status directory", mono(str(s.statusDir))]])))));
      return;
    }
    if (!S.view || S.view === "all") { renderAllView(main); return; }
    const file = fileOf(S.view);
    if (!file) { wrap(viewBoard()); return; }
    wrap(VIEW_FN[S.page](S.view, file));
  }

  // Lane detail, shown in a Tabler offcanvas.
  function part(title, mk, ...body) { return h("section", { class: "mb-4" }, h("h3", { class: "d-flex align-items-center gap-2 mb-2" }, title, mk), ...body); }
  const kv = (pairs) => h("dl", { class: "kv mb-2" }, pairs.filter((p) => p && p[1] !== null && p[1] !== undefined && p[1] !== "" && !(Array.isArray(p[1]) && !p[1].flat(Infinity).some((x) => x !== null && x !== undefined && x !== ""))).map(([k, v]) => [
    h("dt", { class: "text-secondary fw-normal" }, k), h("dd", null, v)]));
  // Where it stands: each value carries how the dashboard knows it.
  const stands = (rows) => h("dl", { class: "kv kv-marked mb-2" }, rows.filter((p) => p && p[1] !== null && p[1] !== undefined && p[1] !== "").map(([k, v, m]) => [
    h("dt", { class: "text-secondary fw-normal" }, k), h("dd", null, v), h("dd", { class: "kv-mark" }, m ? h("span", { class: `lane-mark mark-${m}` }, m) : null)]));
  const cut = (text) => { const s = str(text); return s.length > 600 ? [s.slice(0, 600), h("span", { class: "text-secondary" }, " ... more in the note")] : s; };
  const plainList = (items) => h("ul", { class: "list-unstyled mb-2" }, items);
  const plainRow = (...kids) => h("li", { class: "d-flex flex-wrap align-items-start gap-2 py-1 border-bottom" }, ...kids);
  const unavailNote = (s, what) => h("p", { class: "text-warning small" }, h("span", { "aria-hidden": "true" }, "! "),
    `${what} could not be read at Foreman's last refresh${str(s.reason) ? `: ${str(s.reason).replace(/\.?$/, ".")}` : "."} Values below are from the last read.`);
  function checkDuration(v) {
    if (typeof v === "string") return v;
    const s = num(v);
    if (s === null) return "";
    return s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} s`;
  }
  function detailBody(repo, file, d) {
    const lane = d.lane;
    const session = obj(lane.session) || {};
    const vl = obj(obj(V(repo).lanes)?.[lane.id]) || {};
    const vs = obj(vl.session) || {};
    const a = activityOf(repo, lane);
    const prs = arr(lane.prs);
    const moved = prs.some((pr) => headMoved(lane, pr));
    const acts = [reqButton(VERBS["refresh-lane"].label, { request: "refresh-lane", repo, lane: lane.id })];
    // A lead's lanes are steered from the lead's session, so only refresh is offered here.
    if (!lane.lead) {
      if (lane.state === "failed" || lane.state === "blocked") acts.push(reqButton(VERBS["recover-lane"].label, { request: "recover-lane", repo, lane: lane.id }));
      if (lane.state === "prepared") acts.push(reqButton(VERBS["launch-lane"].label, { request: "launch-lane", repo, lane: lane.id }));
      if (moved) acts.push(reqButton(VERBS["review-new-head"].label, { request: "review-new-head", repo, lane: lane.id }));
    }
    const lead = leadOf(file, lane);
    const leadSession = lead ? obj(lead.session) || {} : {};
    const branch = str(vl.branch) || str(lane.branch) || str(vs.branch);

    const out = [];
    out.push(part("Summary", stamp(lane.at, `Foreman's note recorded ${whenExact(lane.at)}`),
      kv([
        ["Recorded", [str(lane.note), lane.at ? h("span", { class: "text-secondary" }, ` ${when(lane.at)}`) : null]],
        ["Summary", laneSummary(lane) || null],
        ["Agent", str(lane.agent)],
        ["Domain", str(lane.domain)],
        ["Lead", lane.lead ? (lead && obj(lead.session)?.id ? h("button", { type: "button", class: "btn btn-link p-0 align-baseline", onclick: (e) => openReader({ repo, kind: "session", id: str(lead.id), title: `Lead: ${leadName(file, lane)}` }, e.currentTarget) }, leadName(file, lane))
          : leadSession.url ? link(leadSession.url, leadName(file, lane)) : leadName(file, lane)) : null],
        ["Session", session.name || session.url || vs.name ? [session.id ? h("button", { type: "button", class: "btn btn-link p-0 align-baseline", onclick: (e) => openReader({ repo, kind: "session", id: lane.id, title: `Session: ${str(lane.title) || lane.id}` }, e.currentTarget) }, str(session.name) || str(vs.name) || "Read session")
          : str(session.name) || str(vs.name) || "session", session.url ? [" ", link(session.url, "open", { external: true, class: "small" })] : null] : null],
        ["Launched", lane.launchedAt ? `${when(lane.launchedAt)}${hostPhrase(obj(file.briefing)?.host)}` : null],
        ["Worktree", lane.worktree || vs.cwd ? mono(str(lane.worktree) || str(vs.cwd)) : null],
      ]),
      h("div", { class: "d-flex flex-wrap gap-2" }, acts)));

    const tool = obj(a?.tool), intent = obj(a?.intent), msg = obj(a?.message);
    out.push(part("Session activity", a?.read ? stamp(a.read, `Read from the lane session ${whenExact(a.read)}`) : null,
      a ? kv([
        ["State", [activityChip(a), " ", h("span", { class: "text-secondary" }, activityText(a))]],
        ["Intent", str(intent?.text) ? [str(intent.text), h("span", { class: "text-secondary" }, ` ${when(intent.at)}`)] : null],
        ["Tool", tool && str(tool.title || tool.name) ? [str(tool.title) || str(tool.name), str(tool.name) && str(tool.title) ? h("span", { class: "text-secondary" }, ` (${str(tool.name)})`) : null, h("span", { class: "text-secondary" }, ` ${when(tool.at)}`)] : null],
        ["Last message", str(msg?.text) ? [h("span", { class: "msg-text" }, str(msg.text)), h("span", { class: "text-secondary" }, ` ${when(msg.at)}`)] : null],
        ["Branch", branch ? mono(branch) : null],
      ]) : empty("The dashboard has not read this lane's session yet.")));

    const crs = laneCrs(repo, lane), its = laneItems(repo, lane);
    out.push(part("Linked records", null,
      crs.length || its.length ? kv([
        ["Change requests", crs.length ? crs.map((n) => {
          const pr = index(repo).prs.get(n);
          return h("div", { class: "chips mb-1" }, prChip(repo, n, { title: 50 }), pr && isOpen(pr) ? [ciChip(pr), apprChip(pr), threadChip(pr), pr.conflicts === true ? chip(["", "!", "bad"], "conflicts") : null] : null);
        }) : null],
        ["Work items", its.length ? its.map((id) => {
          const w = index(repo).items.get(id);
          return h("div", { class: "chips mb-1" }, itemChip(repo, id), w ? h("span", { class: "small" }, clip(str(w.title), 60)) : null, w && hintChip(w) ? hintChip(w) : null);
        }) : null],
      ]) : empty("No change request or work item linked to this lane yet.")));

    out.push(part("Observation", lane.observation ? h("span", { class: "badge bg-secondary-lt" }, "observer") : null, ...observationParts(repo, lane)));

    const cp = obj(lane.checkpoint);
    const memOff = fileSrcOff(file, "memory");
    if (!cp && memOff) {
      out.push(part("Latest checkpoint", null, unavailNote(memOff, "Checkpoints")));
    } else if (!cp) {
      out.push(part("Latest checkpoint", null, empty("No checkpoint saved for this lane yet. Lanes save one at decisions, verified outcomes and handoffs.")));
    } else {
      const sections = obj(cp.sections) || {};
      const before = cp.match === "branch" && parse(cp.at) !== null && parse(lane.launchedAt) !== null && parse(cp.at) < parse(lane.launchedAt);
      out.push(part("Latest checkpoint", stamp(cp.read || cp.at, `Checkpoint saved ${when(cp.at)}${cp.read ? `, read by Foreman at ${whenExact(cp.read)}` : ""}`),
        memOff ? unavailNote(memOff, "Checkpoints") : null,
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
    if (git) {
      const gitOff = fileSrcOff(file, "git");
      const commits = arr(git.commits).slice(0, 20);
      const paths = (Array.isArray(git.paths) ? git.paths.filter((p) => typeof p === "string") : []).slice(0, 20);
      const total = num(git.uncommitted) ?? paths.length;
      out.push(part("Branch", stamp(git.read, git.read ? `Read by Foreman ${whenExact(git.read)}` : null),
        gitOff ? unavailNote(gitOff, "git") : null,
        kv([
          ["Branch", branch ? [mono(branch), lane.base ? [" from ", mono(str(lane.base))] : null] : null],
          ["Ahead, behind", num(git.ahead) !== null || num(git.behind) !== null ? `${num(git.ahead) ?? "?"} ahead, ${num(git.behind) ?? "?"} behind` : null],
          ["Last commit", git.lastCommitAt ? when(git.lastCommitAt) : null],
          ["Uncommitted", num(git.uncommitted) !== null ? plural(git.uncommitted, "file") : null],
        ]),
        commits.length ? [h("h4", null, "Commits since base"), plainList(commits.map((c) => plainRow(
          mono(shortSha(c.sha)), h("span", { class: "flex-fill" }, str(c.subject)), h("span", { class: "text-secondary small" }, when(c.at)))))] : null,
        paths.length ? [h("h4", null, "Uncommitted files"), plainList([paths.map((p) => plainRow(mono(p))),
          total > paths.length ? plainRow(h("span", { class: "text-secondary" }, `and ${total - paths.length} more`)) : null])] : null));
    }

    if (prs.length) out.push(part("Change request details from Foreman", null, prs.map((pr) => prDetail(file, lane, pr))));

    const timeline = arr(d.events).map((e) => ({ at: e.at, source: e.source, text: e.text }));
    if (cp && cp.at) timeline.push({ at: cp.at, source: "memory", text: `Checkpoint saved: ${str(cp.title)}` });
    for (const c of arr(git && git.commits)) timeline.push({ at: c.at, source: "git", text: `Commit ${shortSha(c.sha)} ${str(c.subject)}` });
    timeline.sort((x, y) => (parse(y.at) ?? 0) - (parse(x.at) ?? 0));
    out.push(part("Timeline", null, timeline.length
      ? plainList(foldEvents(timeline).slice(0, 50).map((g) => plainRow(h("span", { class: "text-secondary small" }, when(g.ev.at)),
        str(g.ev.source) ? h("span", { class: "tag" }, str(g.ev.source)) : null, h("span", { class: "flex-fill small" }, linkify(g.ev.text)),
        g.count > 1 ? h("span", { class: "chip tone-off" }, `\u00d7${g.count}`) : null)))
      : empty("No events recorded for this lane.")));

    return { lane, body: out };
  }
  function prDetail(file, lane, pr) {
    const c = obj(pr.checks) || {};
    const t = obj(pr.threads);
    const failing = arr(c.failing);
    const passing = Array.isArray(c.passing) ? c.passing : [];
    const reviews = arr(pr.reviews);
    return h("div", { class: "mb-3" },
      h("h4", { class: "d-flex flex-wrap align-items-center gap-1" }, link(pr.url, `#${str(pr.number) || "?"} ${str(pr.title)}`), stamp(pr.read, pr.read ? `Read by Foreman ${whenExact(pr.read)}` : null)),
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
        ["Checks", num(c.passed) !== null || num(c.failed) !== null || num(c.pending) !== null ? `${num(c.passed) ?? 0} passed, ${num(c.failed) ?? 0} failed, ${num(c.pending) ?? 0} pending` : null],
      ]),
      failing.map((f) => h("div", { class: "border rounded p-2 mb-2" },
        h("div", { class: "d-flex flex-wrap align-items-center gap-2" },
          h("span", { class: "fw-medium" }, str(f.name)), f.workflow ? h("span", { class: "text-secondary" }, str(f.workflow)) : null,
          chip(["", "\u00d7", "bad"], human(f.conclusion) || "failed"), f.duration !== undefined ? h("span", { class: "text-secondary" }, checkDuration(f.duration)) : null,
          f.url ? h("span", { class: "ms-auto" }, link(f.url, "log")) : null),
        arr(f.annotations).slice(0, 5).map((an) => h("div", { class: "small mt-1" },
          link(an.url, `${str(an.path)}${an.line ? `:${str(an.line)}` : ""}`, { class: "font-monospace" }), " ", str(an.message))))),
      passing.length ? h("details", null, h("summary", null, plural(passing.length, "passing check")),
        plainList(passing.map((p) => plainRow(typeof p === "string" ? p : [str(p.name), p.url ? [" ", link(p.url, "log")] : null])))) : null);
  }

  const offcanvas = () => window.tabler.Offcanvas.getOrCreateInstance($("detail"));
  // A lane in the lane store opens its store drawer, even when a status file lists it too; a lane only in a status file keeps the old detail.
  const isStoreLane = (_repo, id) => !!storeLane(id);
  const STEPS = [["recorded", "Recorded"], ["authorized", "Authorized"], ["dispatched", "Dispatched"], ["received", "Received"], ["applied", "Applied"], ["confirmed", "Confirmed"]];
  const NOT_APPROVED = ["implementation", "pull request", "merge", "release"];
  // Only a page served on this PC can open inside the drawer.
  const localUrl = (u) => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) && ["localhost", "127.0.0.1"].includes(x.hostname) ? x.href : null; } catch { return null; } };
  function linkOf(x) { return typeof x === "string" ? { url: x, label: x } : { url: str(obj(x)?.url), label: str(obj(x)?.label) || str(obj(x)?.title) || str(obj(x)?.url), kind: str(obj(x)?.kind) }; }
  function specLink(r) {
    const links = (Array.isArray(r.links) ? r.links : []).map(linkOf).filter((x) => x.url);
    const named = links.find((x) => /spec/i.test(`${x.kind} ${x.label}`));
    return named || (/spec/i.test(str(obj(r.binds)?.kind)) ? links[0] || null : null);
  }
  // The delivery steps of one decision, with Not delivered yet or Uncertain written out.
  function decisionSteps(d) {
    const reached = new Set(arr(d.history).map((x) => str(x.state)).concat(str(d.state)));
    const at = Object.fromEntries(arr(d.history).map((x) => [str(x.state), x.at]));
    const cur = STEPS.findIndex(([k]) => k === str(d.state));
    const word = str(obj(d.delivery)?.word);
    const out = [];
    if (word === "Not delivered yet") out.push(h("div", { class: "fm-callout", role: "status" },
      h("strong", null, "Not delivered yet. "), obj(d.delivery)?.running
        ? "This lane's session ended its turn without calling wait, so nothing in it reads your decision. Your decision is recorded and will not be sent twice. Foreman brings the session forward and asks it to wait at its next check, or Open in session does it now."
        : `This lane's session is not running: ${str(obj(d.delivery)?.reason) || "its terminal was closed"}. Your decision is recorded and will not be sent twice. Foreman resumes the lane at its next check, or Open in session resumes it now.`));
    else if (word === "Uncertain") out.push(h("div", { class: "fm-callout", role: "status" },
      h("strong", null, "Uncertain. "), `${str(obj(d.delivery)?.reason) || "The lane went away before confirming"}. It is never sent again on its own; Open in session to check the lane.`));
    // Finished steps are filled green, the step the decision is waiting on is a blue ring, later steps are hollow.
    const next = STEPS.findIndex(([k], i) => !(reached.has(k) || (cur >= 0 && i <= cur)));
    out.push(h("ol", { class: "dsteps", "aria-label": "Delivery steps" }, STEPS.map(([k, label], i) => {
      const done = reached.has(k) || (cur >= 0 && i <= cur);
      const waiting = !done && i === next;
      return h("li", { class: `dstep${done ? " done" : waiting ? " now" : ""}`, "aria-current": waiting ? "step" : null, title: at[k] ? whenExact(at[k]) : null },
        h("span", { class: "dstep-dot", "aria-hidden": "true" }), h("span", { class: "dstep-label" }, label),
        h("span", { class: "visually-hidden" }, done ? ", done" : waiting ? ", waiting" : ", not yet"));
    })));
    return out;
  }
  function storeDetail(l) {
    const a = obj(l.attention) || {};
    const item = [...inboxItems("all"), ...inboxItems("all", true)].find((i) => i.lane === l.id) || null;
    const r = obj(item?.request) || obj(l.openRequest) || {};
    const b = obj(r.binds);
    const body = [];
    if (!item && /recover/i.test(str(a.word))) body.push(h("div", { class: "fm-callout mb-3", role: "status" },
      h("strong", null, "Recovering on its own. "), a.cause ? `${str(a.cause).replace(/\.?$/, ".")} ` : "", "Nothing needs you unless it asks."));
    if (item) body.push(h("div", { class: "drawer-item" }, itemBody(item), decisionActions(item)));
    if (b) {
      const kind = str(b.kind);
      const not = NOT_APPROVED.filter((x) => !kind.toLowerCase().includes(x));
      body.push(h("h3", { class: "drawer-kicker mt-3" }, "Exactly what this approves"),
        kv([["Action", kind], ["Revision", str(b.revision) ? `revision ${str(b.revision)}` : ""], ["Attempt", str(b.attempt)], ["Lane", `${str(l.title) || l.id}${num(l.attempt) ? `, attempt ${l.attempt}` : ""}`],
          ["Host", `${hostName(l.harness)}${l.endedAt || l.stopReason ? `, session stopped${l.endedAt ? ` at ${when(l.endedAt)}` : ""}${l.stopReason ? ` (${str(l.stopReason)})` : ""}` : l.connected ? ", session running" : ""}`],
          ["Does not approve", not.length > 1 ? `${not.slice(0, -1).join(", ")} or ${not.slice(-1)[0]}` : not[0] || "anything else"]]),
        h("div", { class: "d-flex flex-wrap gap-2" }, openInSession({ lane: l.id, repo: l.repo, title: l.title, harness: l.harness, tab: l.tab, sessionId: l.sessionId }, true),
          h("button", { type: "button", class: "btn", onclick: () => $("detail-body").querySelector("[data-section=lane]")?.scrollIntoView({ block: "start" }) }, "Inspect lane")));
    }
    const last = arr(l.decisions).slice(-1)[0];
    if (last) body.push(h("h3", { class: "drawer-kicker mt-3" }, `Your last decision: ${str(last.answer)}`), decisionSteps(last));
    // After a decision is applied the request closes, so the specification stays reachable from the lane's latest decision report.
    const asked = arr(l.recentEvents).filter((e) => e.kind === "decision").map((e) => obj(e.report) || {}).slice(-1)[0] || {};
    const reportedSpecs = arr(obj(l.data)?.sites).filter((s) => s.kind === "spec" && loopbackHttp(s.address));
    const spec = specLink(r) || specLink(asked) || (reportedSpecs.length === 1 ? { url: reportedSpecs[0].address } : null);
    if (spec) {
      const local = loopbackHttp(spec.url);
      const site = local ? reportedSpecs.find((s) => [loopbackHttp(s.address), ownerLaunch(s.ownerAddress)].some((u) => u && new URL(u).origin === new URL(local).origin)) : null;
      const owner = ownerLaunch(site?.ownerAddress) || ownerLaunch(spec.url);
      const here = inlineOwner(owner);
      const preview = loopbackHttp(site?.address) || (local && !ownerLaunch(local) ? local : null);
      const openHere = here && S.specOpen === l.id;
      // Evidence comes after the decision and its scope; phones keep it collapsed until asked for, and a re-render keeps the reader's choice.
      const wide = !window.matchMedia || window.matchMedia("(min-width: 768px)").matches;
      const shown = openHere || (S.evidenceOpen?.[l.id] ?? wide);
      body.push(h("details", { class: "drawer-evidence mt-3", open: shown ? "" : null,
        ontoggle: (e) => { S.evidenceOpen = { ...(S.evidenceOpen || {}), [l.id]: e.currentTarget.open }; } },
        h("summary", { class: "drawer-kicker" }, "The specification"),
        preview && !openHere ? h("div", { class: "spec-thumb", "aria-hidden": "true" }, h("iframe", { src: preview, tabindex: "-1", title: "Specification thumbnail", sandbox: "", loading: "lazy", referrerpolicy: "no-referrer" })) : null,
        h("div", { class: "d-flex flex-wrap align-items-center gap-2" },
          here ? h("button", { type: "button", class: "btn btn-sm", "data-key": `spec:${l.id}`, "aria-expanded": openHere ? "true" : "false",
            onclick: () => { S.specOpen = openHere ? false : l.id; render(); } }, openHere ? "Close spec" : "Read spec here") : null,
          owner ? link(owner, "Open in new tab", { class: "btn btn-sm", external: true }) : null,
          link(site?.address || (ownerLaunch(spec.url) ? null : spec.url), local ? "Reviewer copy" : "Source document", { class: "btn btn-sm", external: true }),
          h("span", { class: "small text-secondary" }, [here ? "Your owner copy" : owner ? "Open in a new tab to establish the private owner session" : "Owner link missing. The lane must report its private launch link.", str(r.specNote || asked.specNote) ? `, ${str(r.specNote || asked.specNote)}` : ""].join(""))),
        openHere ? h("p", { class: "small text-secondary mb-1 mt-2" }, "Select text in the specification to comment. Your comments save to its review, as they do in a new tab.") : null,
        openHere ? h("iframe", { class: "spec-frame", src: here, referrerpolicy: "no-referrer", title: `Specification for ${str(l.title) || l.id}`, sandbox: "allow-scripts allow-same-origin allow-forms allow-popups" }) : null));
    }
    const deps = arr(l.dependsOn);
    const outcomes = arr(l.recentEvents).filter((e) => e.kind === "completion" || e.kind === "applied").map((e) => `${str(e.kind)} ${when(e.at)}`);
    const said = l.lastEventAt ? "reported" : "observed";
    const cost = spendLane(l.id);
    const costEst = cost && ((num(cost.credits) && cost.creditsEstimated) || (num(cost.money) && cost.moneyEstimated));
    const running = l.endedAt || l.stopReason ? `${hostName(l.harness)} session stopped${l.endedAt ? ` at ${when(l.endedAt)}` : ""}${l.stopReason ? ` (${str(l.stopReason)})` : ""}`
      : `${hostName(l.harness)} session${l.lastEventAt ? `, last event ${ago(l.lastEventAt)}` : ", not connected to the lane tools yet"}`;
    body.push(h("h3", { class: "drawer-kicker mt-3", "data-section": "lane" }, "Where it stands"),
      stands([["Work items", itemsOf(l).length ? itemLine(l) : "No work item", l.verified ? "verified" : said],
        ["Phase", `${str(l.phase) || "Starting"}${num(l.attempt) ? `, attempt ${l.attempt}` : ""}`, said],
        ["Running", running, "observed"],
        ["Cost", drawerCost(l), costEst ? "estimated" : cost?.matched ? "observed" : null],
        ["Depends on", deps.length ? deps.map((d) => `${str(d.title) || d.id}${d.merged ? " (merged)" : ""}`).join(", ") : "Nothing", said],
        ["Attention", `${str(a.word) || "Unknown"}${a.cause ? `: ${str(a.cause)}` : ""}`, "observed"],
        ["Decisions", item ? `Waiting on you: ${plain(obj(item.request)?.question) || endless(obj(item.recovery)?.what) || str(item.word) || "a decision"}` : arr(l.decisions).length ? arr(l.decisions).map((d) => `${str(d.answer)} (${str(obj(d.delivery)?.word) || str(d.state)}, from ${str(d.device) || (d.source === "phone" ? "phone" : "this PC")})`).join("; ") : "None pending", "observed"],
        ["Outcomes", outcomes.length ? outcomes.join(", ") : "None yet", l.verified && outcomes.length ? "verified" : outcomes.length ? said : null],
        ["Session", `${hostName(l.harness)}${l.tab ? `, tab ${str(l.tab)}` : ""}${l.sessionId ? `, ${str(l.sessionId)}` : ""}`, "observed"],
        ["Worktree", l.worktree ? mono(str(l.worktree)) : null, "observed"]]),
      moveLines(l));
    const ph = arr(l.phases);
    body.push(h("h3", { class: "drawer-kicker mt-3" }, "Timeline"), ph.length ? h("dl", { class: "kv kv-marked timeline-rows small mb-0" }, ph.map((p) => [
      h("dt", { class: "font-monospace fw-normal" }, when(p.at)), h("dd", null, `${str(p.phase)}${num(p.attempt) ? `, attempt ${p.attempt}` : ""}${p.by ? `, ${str(p.by)}` : ""}`),
      h("dd", { class: "kv-mark" }, h("span", { class: `lane-mark mark-${said}` }, said))])) : empty("No phase reported yet."));
    const acts = arr(l.activity);
    if (acts.length) body.push(h("h3", { class: "drawer-kicker mt-3" }, "Subagents"), h("dl", { class: "kv kv-marked timeline-rows small mb-0" }, acts.map((x) => [
      h("dt", { class: "font-monospace fw-normal" }, when(x.at)), h("dd", null, `${str(x.who) || "Lane"}: ${str(x.what)}`),
      h("dd", { class: "kv-mark" }, h("span", { class: "lane-mark mark-reported" }, "reported"))])));
    const ev = arr(l.recentEvents).slice(-10).reverse();
    body.push(h("details", { class: "small mt-3" }, h("summary", null, `Recent events (${ev.length})`),
      ev.length ? h("ul", { class: "list-unstyled mb-0" }, ev.map((e) => h("li", null, `${when(e.at)} ${str(e.kind)}${str(obj(e.report)?.phase) ? `: ${str(e.report.phase)}` : ""}${e.kind === "recovery" ? `: attempt ${num(obj(e.report)?.attempts) ?? "?"}${endless(obj(e.report)?.what) ? `, ${endless(e.report.what)}` : ""}` : ""}`))) : empty("None yet.")));
    const foot = [];
    if (l.reviewRequest && str(l.reviewRequest.text)) foot.push(copyBtn(str(l.reviewRequest.text), "Copy review request", `drawer:${l.id}|copy`));
    if (l.sessionId) foot.push(h("button", { type: "button", class: "btn btn-sm", onclick: (e) => openReader({ repo: l.repo, kind: "session", id: l.id, title: `Session: ${str(l.title) || l.id}` }, e.currentTarget) }, "Read conversation"));
    if (!item && !b) foot.push(openInSession({ lane: l.id, repo: l.repo, title: l.title, harness: l.harness, tab: l.tab, sessionId: l.sessionId }));
    if (foot.length) body.push(h("div", { class: "d-flex flex-wrap gap-2 mt-3" }, foot, l.reviewRequest ? h("span", { class: "small text-secondary align-self-center" }, "Copying never sends anything.") : null));
    return body;
  }
  // The inline reader: a pull request, issue, work item, run, job log, file, session, preview or screenshot read inside the drawer.
  const READER_KINDS = { pr: "Pull request", issue: "Issue", work: "Work item", jira: "Jira issue", run: "Workflow run", job: "Job log", file: "File", session: "Session", page: "Preview", shot: "Screenshot" };
  async function openReader(r, el) {
    const cur = S.reader;
    const from = cur ? cur.from : S.lane;
    const again = cur && cur.kind === r.kind && str(cur.id) === str(r.id) && str(cur.path) === str(r.path) && str(cur.src) === str(r.src);
    S.readerOpener = cur ? S.readerOpener : el || document.activeElement;
    if (!cur) S.readerScroll = $("detail-body").scrollTop;
    S.reader = { repo: r.repo, kind: r.kind, id: r.id, path: r.path, line: r.line, src: r.src, url: r.url, title: r.title,
      from, prev: again ? cur.prev : cur, data: null, error: null, loading: !(r.kind === "page" || r.kind === "shot"), v: (cur?.v ?? 0) + 1 };
    writeHash();
    render();
    if (S.reader.loading) await loadReader(S.reader, r.fresh);
  }
  async function loadReader(rd, fresh) {
    const q = new URLSearchParams({ repo: str(rd.repo), kind: rd.kind, id: str(rd.id) });
    if (rd.path) q.set("path", rd.path);
    if (fresh) q.set("fresh", "1");
    let data = null, error = null;
    try {
      const response = await api(`/api/view?${q}`);
      if (response.status === 401) { lock(); return; }
      const body = await response.json().catch(() => ({}));
      if (response.ok) data = body; else error = str(body.error) || `The dashboard answered ${response.status}.`;
    } catch { error = "The dashboard did not answer."; }
    if (S.reader !== rd) return;
    S.reader = { ...rd, data, error, loading: false, v: rd.v + 1 };
    render();
  }
  function closeReader() {
    const rd = S.reader;
    if (!rd) return;
    if (rd.prev) { S.reader = { ...rd.prev, v: rd.v + 1 }; writeHash(); render(); return; }
    const opener = S.readerOpener;
    S.reader = null;
    S.readerOpener = null;
    writeHash();
    render();
    if (S.lane) { $("detail-body").scrollTop = S.readerScroll || 0; if (opener && opener.isConnected) opener.focus({ preventScroll: true }); return; }
    refocus(opener);
  }
  const sourceName = (rd) => (rd.kind === "page" || rd.kind === "shot" ? "a new tab" : str(obj(rd.data)?.source) || (rd.kind === "jira" ? "Jira" : rd.kind === "work" ? "Azure DevOps" : "its source"));
  const cutNote = (cut, what) => (cut ? h("p", { class: "small text-secondary mb-1" }, `Only the first ${what} are shown here; the rest are at the source.`) : null);
  const textBlock = (t, cls) => (str(t).trim() ? h("div", { class: `reader-text ${cls || ""}` }, linkify(str(t))) : null);
  // GitHub and Azure DevOps write descriptions and comments in Markdown. This renders the common parts as elements; nothing is parsed as HTML.
  const MD_INLINE = /(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)|(!?)\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)(?:\s+"[^"]*")?\)|(\*\*|__)(\S(?:[\s\S]*?\S)?)\6|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w_])|~~(\S(?:[^~\n]*?\S)?)~~|(https?:\/\/[^\s<>"]+)/g;
  function mdInline(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(MD_INLINE)) {
      if (m.index > last) out.push(text.slice(last, m.index));
      if (m[1]) out.push(h("code", null, m[2]));
      else if (m[5]) out.push(m[3] ? link(m[5], `Image: ${m[4]}`) : link(m[5], mdInline(m[4])));
      else if (m[6]) out.push(h("strong", null, mdInline(m[7])));
      else if (m[8] || m[9]) out.push(h("em", null, mdInline(m[8] || m[9])));
      else if (m[10]) out.push(h("del", null, mdInline(m[10])));
      else { const t = m[11].match(/^(.*?)([.,;:!?)\]]*)$/); out.push(link(t[1], t[1]), t[2]); }
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(text.slice(last));
    return out;
  }
  const MD_FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/, MD_ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/, MD_HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const MD_RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/, MD_QUOTE = /^\s{0,3}>\s?/, MD_TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const mdCells = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
  function mdBlocks(lines) {
    const out = [];
    let i = 0;
    const startsBlock = (l, next) => MD_FENCE.test(l) || MD_HEAD.test(l) || MD_RULE.test(l) || MD_QUOTE.test(l) || MD_ITEM.test(l) || (l.includes("|") && next !== undefined && MD_TABLE_SEP.test(next));
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      const fence = line.match(MD_FENCE);
      if (fence) {
        const body = [];
        for (i++; i < lines.length && !(lines[i].trim().startsWith(fence[1][0].repeat(fence[1].length)) && !lines[i].trim().replace(/[`~]/g, "")); i++) body.push(lines[i]);
        i++;
        out.push(h("pre", { class: "reader-pre", tabindex: "0", "aria-label": fence[2] ? `${fence[2]} code` : "Code" }, body.join("\n")));
        continue;
      }
      const head = line.match(MD_HEAD);
      if (head) { out.push(h("div", { class: `md-h md-h${head[1].length}`, role: "heading", "aria-level": String(Math.min(6, head[1].length + 3)) }, mdInline(head[2]))); i++; continue; }
      if (MD_RULE.test(line)) { out.push(h("hr")); i++; continue; }
      if (MD_QUOTE.test(line)) {
        const body = [];
        while (i < lines.length && MD_QUOTE.test(lines[i])) body.push(lines[i++].replace(MD_QUOTE, ""));
        out.push(h("blockquote", null, mdBlocks(body)));
        continue;
      }
      if (line.includes("|") && MD_TABLE_SEP.test(lines[i + 1] ?? "")) {
        const cols = mdCells(line);
        const rows = [];
        for (i += 2; i < lines.length && lines[i].includes("|") && lines[i].trim(); i++) rows.push(mdCells(lines[i]));
        out.push(h("div", { class: "table-responsive" }, h("table", { class: "table table-sm md-table" },
          h("thead", null, h("tr", null, cols.map((c) => h("th", null, mdInline(c))))),
          h("tbody", null, rows.map((r) => h("tr", null, cols.map((_, k) => h("td", null, mdInline(r[k] ?? "")))))))));
        continue;
      }
      const item = line.match(MD_ITEM);
      if (item) {
        const base = item[1].length, ordered = /\d/.test(item[2]);
        const items = [];
        while (i < lines.length) {
          const m = lines[i].match(MD_ITEM);
          if (m && m[1].length === base && /\d/.test(m[2]) === ordered) { items.push([m[3]]); i++; continue; }
          if (!items.length) break;
          const indent = lines[i].match(/^\s*/)[0].length;
          if (lines[i].trim() && indent > base) { items[items.length - 1].push(lines[i].slice(Math.min(indent, base + 2))); i++; continue; }
          if (!lines[i].trim() && i + 1 < lines.length && (lines[i + 1].match(/^\s*/)[0].length > base || (MD_ITEM.test(lines[i + 1]) && lines[i + 1].match(MD_ITEM)[1].length === base))) { items[items.length - 1].push(""); i++; continue; }
          break;
        }
        out.push(h(ordered ? "ol" : "ul", null, items.map((body) => {
          const task = body[0].match(/^\[([ xX])\]\s+(.*)$/);
          if (task) body = [task[2], ...body.slice(1)];
          const kids = body.length === 1 ? mdInline(body[0]) : mdBlocks(body);
          return h("li", task ? { class: "md-task" } : null, task ? h("span", { class: "me-1", "aria-label": task[1] === " " ? "Not done" : "Done" }, task[1] === " " ? "\u2610" : "\u2611") : null, kids);
        })));
        continue;
      }
      const para = [line];
      for (i++; i < lines.length && lines[i].trim() && !startsBlock(lines[i], lines[i + 1]); i++) para.push(lines[i]);
      out.push(h("p", null, para.map((l, k) => [k ? h("br") : null, mdInline(l.trim())])));
    }
    return out;
  }
  const mdBlock = (t) => {
    const text = str(t).replace(/<!--[\s\S]*?-->/g, "").replace(/<br\s*\/?>/gi, "\n").trim();
    return text ? h("div", { class: "reader-md" }, mdBlocks(text.split(/\r?\n/))) : null;
  };
  function diffBlock(patch) {
    return h("pre", { class: "reader-pre diff" }, str(patch).split("\n").map((line) => h("span", { class: line.startsWith("@@") ? "d-hunk" : line.startsWith("+") ? "d-add" : line.startsWith("-") ? "d-del" : null }, `${line}\n`)));
  }
  function talk(list, empty_, md) {
    const items = arr(list);
    if (!items.length) return empty(empty_);
    return h("ol", { class: "reader-talk list-unstyled mb-0" }, items.map((c) => h("li", null,
      h("div", { class: "small text-secondary" }, h("strong", { class: "text-body" }, str(c.author) || "someone"), c.state ? ` ${human(c.state).toLowerCase()}` : "",
        c.path ? [" on ", mono(`${str(c.path)}${c.line ? `:${c.line}` : ""}`)] : "", c.at ? ` \u00b7 ${when(c.at)}` : ""),
      (md ? mdBlock : textBlock)(c.body))));
  }
  const runTone = (s) => (/success|completed|merged|closed|done/i.test(str(s)) ? "ok" : /fail|cancel|timed|error/i.test(str(s)) ? "bad" : /open|progress|queued|pending|waiting|active|new/i.test(str(s)) ? "wait" : "off");
  const stateChip = (s) => (str(s) ? chip(["", runTone(s) === "ok" ? "\u2713" : runTone(s) === "bad" ? "\u00d7" : "\u25cb", runTone(s)], human(s)) : null);
  function stepList(steps) {
    const items = arr(steps);
    return items.length ? h("ol", { class: "reader-steps small mb-0" }, items.map((s) => h("li", null, stateChip(s.state), " ", str(s.name)))) : null;
  }
  function readerBody(rd) {
    const d = obj(rd.data) || {};
    const open = (r, text, attrs) => h("button", { type: "button", class: `btn btn-sm ${attrs?.class || ""}`, onclick: (e) => openReader({ repo: rd.repo, ...r }, e.currentTarget) }, text);
    if (rd.kind === "shot") return [h("img", { class: "reader-shot", src: rd.src, alt: str(rd.title) || "Screenshot" })];
    if (rd.kind === "page") return [h("iframe", { class: "reader-frame", src: rd.src, title: str(rd.title) || "Preview", sandbox: "allow-scripts allow-same-origin allow-forms allow-popups" })];
    if (rd.loading) return [h("div", { class: "text-secondary", role: "status" }, h("span", { class: "spinner-border spinner-border-sm me-2", "aria-hidden": "true" }), `Reading the ${(READER_KINDS[rd.kind] || "record").toLowerCase()}\u2026`)];
    if (rd.error) return [h("div", { class: "alert alert-warning", role: "alert" }, rd.error, " ", h("button", { type: "button", class: "btn btn-sm ms-2", onclick: () => openReader(rd) }, "Try again"))];
    if (rd.kind === "pr") {
      const files = arr(d.files);
      return [
        kv([["State", [stateChip(d.draft ? "draft" : d.state)]], ["Author", str(d.author)], ["Branches", d.head ? [mono(str(d.head)), " into ", mono(str(d.base))] : null],
          ["Diff", num(d.additions) !== null ? `+${d.additions} / -${num(d.deletions) ?? 0} in ${plural(num(d.changedFiles) ?? files.length, "file")}` : null], ["Head", d.sha ? mono(shortSha(d.sha)) : null], ["Opened", d.at ? `${whenExact(d.at)} (${ago(d.at)})` : null]]),
        h("h4", { class: "mt-3" }, "Description"), mdBlock(d.body) || empty("No description."),
        h("h4", { class: "mt-3" }, `Files (${files.length})`), cutNote(d.filesCut, `${files.length} files`),
        d.noDiff && files.length ? h("p", { class: "small text-secondary mb-1" }, "Line diffs are not shown for this host; open a file to read it at the pull request's head.") : null,
        files.length ? files.map((f) => {
          const read = obj(f.read);
          const head = [mono(str(f.path)), " ", num(f.additions) !== null ? [h("span", { class: "text-success" }, `+${num(f.additions)}`), " ", h("span", { class: "text-danger" }, `-${num(f.deletions) ?? 0}`)] : null,
            f.status && f.status !== "modified" && f.status !== "edit" ? h("span", { class: "tag ms-1" }, str(f.status)) : null];
          if (read && !f.patch) return h("div", { class: "reader-file" }, open({ kind: "file", id: str(read.id), path: str(read.path), title: str(read.path) }, head, { class: "btn-ghost-primary p-0 text-start" }));
          return h("details", { class: "reader-file", ontoggle: (e) => { const box = e.currentTarget; if (box.open && !box.dataset.filled) { box.dataset.filled = "1"; box.append(f.patch ? diffBlock(f.patch) : empty("No text diff for this file.")); } } }, h("summary", null, head));
        }) : empty("No files."),
        h("h4", { class: "mt-3" }, "Reviews"), cutNote(d.reviewsCut, "100 reviews"), talk(d.reviews, "No reviews yet.", true),
        h("h4", { class: "mt-3" }, "Review comments"), cutNote(d.notesCut, `${arr(d.notes).length} line comments`), talk(d.notes, "No line comments.", true),
        h("h4", { class: "mt-3" }, "Conversation"), cutNote(d.commentsCut, `${arr(d.comments).length} comments`), talk(d.comments, "No comments.", true),
      ];
    }
    if (rd.kind === "issue" || rd.kind === "work" || rd.kind === "jira") return [
      startLane(rd, d),
      kv([["State", stateChip(d.state)], ["Type", str(d.type)], ["Author", str(d.author)], ["Assigned", strs(d.assignees).join(", ") || null], ["Labels", strs(d.labels).length ? strs(d.labels).map((l) => h("span", { class: "tag me-1" }, l)) : null],
        ["Iteration", str(d.iteration)], ["Opened", d.at ? `${whenExact(d.at)} (${ago(d.at)})` : null]]),
      h("h4", { class: "mt-3" }, "Description"), (rd.kind === "issue" ? mdBlock : textBlock)(d.body) || empty("No description."),
      str(d.criteria) ? [h("h4", { class: "mt-3" }, "Acceptance criteria"), textBlock(d.criteria)] : null,
      h("h4", { class: "mt-3" }, "Comments"), cutNote(d.commentsCut, `${arr(d.comments).length} comments`), talk(d.comments, "No comments.", rd.kind === "issue"),
    ];
    if (rd.kind === "run") return [
      kv([["State", stateChip(d.state)], ["Workflow", str(d.name)], ["Branch", d.branch ? mono(str(d.branch)) : null], ["Commit", d.sha ? mono(shortSha(d.sha)) : null], ["Trigger", str(d.event)], ["Started", d.at ? `${whenExact(d.at)} (${ago(d.at)})` : null]]),
      h("h4", { class: "mt-3" }, "Jobs"),
      arr(d.jobs).length ? arr(d.jobs).map((j) => h("div", { class: "border rounded p-2 mb-2" },
        h("div", { class: "d-flex flex-wrap align-items-center gap-2" }, h("span", { class: "fw-medium" }, str(j.name)), stateChip(j.state), h("span", { class: "ms-auto" }, open({ kind: "job", id: str(j.id), url: j.url, title: str(j.name) }, "Read log"))),
        h("details", { class: "small mt-1" }, h("summary", null, plural(arr(j.steps).length, "step")), stepList(j.steps)))) : empty("No jobs."),
    ];
    if (rd.kind === "job") return [
      kv([["State", stateChip(d.state)], ["Run", d.run ? open({ kind: "run", id: str(d.run), title: `Run ${d.run}` }, `Run ${d.run}`, { class: "btn-ghost-primary p-0" }) : null]]),
      arr(d.steps).length ? h("details", { class: "small mb-2" }, h("summary", null, plural(arr(d.steps).length, "step")), stepList(d.steps)) : null,
      num(d.cut) ? h("p", { class: "small text-secondary mb-1" }, `The last 400 lines; ${plural(d.cut, "earlier line")} are at the source.`) : null,
      h("pre", { class: "reader-pre log", tabindex: "0" }, str(d.log) || "This job has no log yet."),
    ];
    if (rd.kind === "file") return [
      h("p", { class: "small text-secondary mb-1" }, mono(str(d.path)), " at ", mono(shortSha(str(d.id)) || str(d.id)), num(d.size) !== null ? `, ${num(d.size)} bytes` : "", d.cut ? ", shortened" : ""),
      h("pre", { class: "reader-pre code", tabindex: "0" }, str(d.text).split("\n").map((line, i) => h("span", { class: rd.line && Number(rd.line) === i + 1 ? "d-mark" : null, "data-line": String(i + 1) }, `${line}\n`))),
    ];
    if (rd.kind === "session") {
      const items = arr(d.entries);
      return [
        num(d.cut) ? h("p", { class: "small text-secondary mb-1" }, `The latest ${items.length} entries; ${plural(d.cut, "earlier entry")} are in the session.`) : null,
        items.length ? h("ol", { class: "reader-talk list-unstyled mb-0" }, items.map((x) => h("li", { class: `who-${str(x.who)}` },
          h("div", { class: "small text-secondary" }, h("strong", { class: "text-body" }, { user: "You", agent: "Agent", tool: "Tool", subagent: "Subagent", permission: "Permission" }[x.who] || human(x.who)), x.at ? ` \u00b7 ${when(x.at)}` : ""),
          x.who === "tool" || x.who === "subagent" ? h("div", { class: "small font-monospace" }, str(x.text)) : mdBlock(x.text)))) : empty("Nothing in this session yet."),
      ];
    }
    return [empty("Nothing to show.")];
  }
  // An open work item no lane has yet can be handed to Foreman from its reader.
  function startLane(rd, d) {
    const id = str(d.id) || str(d.number) || str(rd.id);
    if (!rd.repo || !id || /^(closed|done|resolved|removed|completed)$/i.test(str(d.state))) return null;
    const bare = (v) => str(v).replace(/^#/, "").toLowerCase();
    const lane = arr(S.data?.lanes).find((l) => str(l.repo) === rd.repo && itemsOf(l).some((it) => bare(idOf(it)) === bare(id)));
    if (lane) return h("p", { class: "small text-secondary mb-2" }, `Lane ${str(lane.title) || str(lane.id)} has this item.`);
    const ref = rd.kind === "issue" ? `#${id}` : id;
    return h("div", { class: "mb-3" }, reqButton("Ask Foreman to start a lane",
      { request: "ask", repo: rd.repo, text: `Start a lane for ${ref}${str(d.title) ? ` (${str(d.title)})` : ""}.`.slice(0, 1000) },
      { primary: true, off: S.offline ? OFFLINE : foremanOn() ? null : "Foreman is offline. Start the lane once it is back.", items: [`${ref} ${str(d.title)}`.trim()] }));
  }
  function renderReader() {
    const rd = S.reader;
    const box = $("detail");
    box.classList.add("reading");
    const d = obj(rd.data) || {};
    $("detail-kind").textContent = READER_KINDS[rd.kind] || "Record";
    $("dtitle").textContent = str(d.title) ? `${rd.kind === "pr" || rd.kind === "issue" ? `#${str(d.number)} ` : rd.kind === "work" || rd.kind === "jira" ? `${str(d.id)} ` : ""}${str(d.title)}` : str(rd.title) || `${READER_KINDS[rd.kind] || "Record"} ${str(rd.id)}`;
    $("detail-state").replaceChildren();
    const body = $("detail-body");
    if (body.dataset.rv === String(rd.v)) return;
    body.dataset.rv = String(rd.v);
    const backTo = rd.prev ? `Back to ${(READER_KINDS[rd.prev.kind] || "record").toLowerCase()}` : S.lane ? "Back to lane" : null;
    const src = rd.kind === "page" || rd.kind === "shot" ? rd.src : str(d.url) || rd.url;
    const bar = h("div", { class: "reader-bar d-flex flex-wrap align-items-center gap-2 mb-3" },
      backTo ? h("button", { type: "button", class: "btn btn-sm", "data-key": "reader-back", onclick: () => closeReader() }, `\u2190 ${backTo}`) : null,
      rd.kind !== "page" && rd.kind !== "shot" && !rd.loading ? h("button", { type: "button", class: "btn btn-sm", onclick: () => openReader({ ...rd, prev: undefined, fresh: true }) }, "Refresh") : null,
      d.read ? h("span", { class: "small text-secondary" }, `Read ${ago(d.read)}`) : null,
      src ? h("span", { class: "ms-auto" }, link(src, `Open in ${sourceName(rd)}`, { external: true, class: "btn btn-sm btn-ghost-secondary" })) : null);
    body.replaceChildren(bar, ...nodes(readerBody(rd)));
    body.scrollTop = 0;
    const mark = body.querySelector(".d-mark");
    if (mark) mark.scrollIntoView({ block: "center" });
  }
  function renderDetail() {
    const box = $("detail");
    if (S.reader) {
      renderReader();
      if (!S.detailShown) { S.detailShown = true; offcanvas().show(); }
      box.setAttribute("aria-busy", S.reader.loading ? "true" : "false");
      return;
    }
    box.classList.remove("reading");
    delete $("detail-body").dataset.rv;
    const store = S.lane ? storeLane(S.lane) : null;
    if (!S.lane || (!store && (!S.view || S.view === "all"))) {
      if (S.detailShown) { S.detailShown = false; offcanvas().hide(); }
      return;
    }
    const file = S.view && S.view !== "all" ? fileOf(S.view) : null;
    const body = $("detail-body");
    const scroll = body.scrollTop;
    if (store) {
      const open = [...inboxItems("all"), ...inboxItems("all", true)].find((i) => i.lane === store.id);
      const group = open && INBOX_GROUPS.find(([k]) => k === open.category);
      $("detail-kind").textContent = group ? `Decision \u00b7 ${group[1]}` : "Lane";
      $("dtitle").textContent = str(store.title) || store.id;
      $("detail-state").replaceChildren(attnChip(store.attention));
      body.replaceChildren(...nodes(storeDetail(store)));
    } else if (file && S.detail && S.detail.error && S.detail.for === S.lane) {
      const lane = laneById(file, S.lane);
      $("detail-kind").textContent = lane ? LANE_KINDS[lane.kind] || human(lane.kind) || "Lane" : "Lane";
      $("dtitle").textContent = lane ? str(lane.title) || lane.id : S.lane;
      $("detail-state").replaceChildren();
      body.replaceChildren(h("div", { class: "alert alert-danger", role: "alert" }, `${S.detail.error} It retries on the next update.`));
    } else if (!file || !S.detail || S.detail.lane?.id !== S.lane) {
      $("detail-kind").textContent = "";
      $("dtitle").textContent = "Loading lane detail";
      $("detail-state").replaceChildren();
      body.replaceChildren();
    } else {
      const { lane, body: parts } = detailBody(S.view, file, S.detail);
      $("detail-kind").textContent = LANE_KINDS[lane.kind] || human(lane.kind) || "Lane";
      $("dtitle").textContent = str(lane.title) || lane.id;
      $("detail-state").replaceChildren(stateBadge(lane.state), " ", activityChip(activityOf(S.view, lane)));
      body.replaceChildren(...nodes(parts));
    }
    body.scrollTop = scroll;
    if (!S.detailShown) { S.detailShown = true; offcanvas().show(); }
    box.setAttribute("aria-busy", store || S.detail ? "false" : "true");
  }

  // Navigation.
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    return { view: p.get("view") === "all" ? "all" : p.get("repo"), lane: p.get("lane"), page: p.get("page"), state: p.get("state"),
      reader: READER_KINDS[p.get("read")] && !["page", "shot"].includes(p.get("read")) && p.get("rid") ? { repo: p.get("rrepo") || p.get("repo"), kind: p.get("read"), id: p.get("rid"), path: p.get("rpath") || undefined, line: p.get("rline") || undefined } : null };
  }
  // An open reader stays in the address, so a link to the dashboard can land on the record itself.
  const readerKey = (r) => (r ? [r.repo, r.kind, r.id, r.path || ""].map(str).join("|") : "");
  function writeHash() {
    const p = new URLSearchParams();
    if (S.view === "all") p.set("view", "all");
    else if (S.view) p.set("repo", S.view);
    if (S.page !== "board") p.set("page", S.page);
    if (["board", "inbox"].includes(S.page) && boardState() !== "all") p.set("state", boardState());
    if (S.lane) p.set("lane", S.lane);
    const rd = S.reader;
    if (rd && !["page", "shot"].includes(rd.kind)) {
      p.set("read", rd.kind);
      p.set("rid", str(rd.id));
      if (str(rd.repo) !== str(S.view)) p.set("rrepo", str(rd.repo));
      if (rd.path) p.set("rpath", rd.path);
      if (rd.line) p.set("rline", String(rd.line));
    }
    const hash = p.toString() ? `#${p}` : "";
    S.hash = hash;
    if (location.hash !== hash) history.replaceState(null, "", hash || location.pathname);
  }
  function defaultView() {
    const ok = sortedEntries().filter((e) => e.status === "ok");
    if (!entries().length) return arr(S.data?.lanes).length ? "all" : null;
    let best = null;
    for (const e of ok) if (needsCount(e.key) && (!best || needsCount(e.key) > needsCount(best.key))) best = e;
    return (best || ok[0] || sortedEntries()[0]).key;
  }
  function resolveView() {
    if (!entries().length) {
      S.view = defaultView();
      if (S.lane && !storeLane(S.lane)) { S.lane = null; S.detail = null; }
      return;
    }
    if (S.view !== "all" && !entry(S.view)) { S.view = defaultView(); if (!storeLane(S.lane)) S.lane = null; }
    if (S.lane && !storeLane(S.lane) && !laneById(fileOf(S.view), S.lane)) { S.lane = null; S.detail = null; }
  }
  function selectView(key) {
    if (S.view !== key) { S.lastNeeds = null; S.order = {}; S.sel = {}; }
    S.view = key;
    S.lane = null;
    S.detail = null;
    S.reader = null;
    S.readerOpener = null;
    writeHash();
    render();
    const menu = $("side-menu");
    if (menu.classList.contains("show")) window.tabler.Collapse?.getInstance?.(menu)?.hide();
  }
  async function openLane(repo, id, opener) {
    // A store lane opens in the current scope; its record is already in the page state.
    if (isStoreLane(repo, id)) {
      S.lane = id;
      S.detail = null;
      S.reader = null;
      S.opener = opener || null;
      writeHash();
      render();
      return;
    }
    if (S.view !== repo) { S.view = repo; S.lastNeeds = null; S.order = {}; }
    S.lane = id;
    S.detail = null;
    S.reader = null;
    S.opener = opener || null;
    writeHash();
    render();
    await loadDetail();
    render();
  }
  function closeLane() {
    const opener = S.opener;
    const id = S.lane;
    S.lane = null;
    S.detail = null;
    S.reader = null;
    S.opener = null;
    writeHash();
    render();
    const target = (opener && document.querySelector(`[data-key="${CSS.escape(opener)}"]`)) || [...document.querySelectorAll("#main [data-key]")].find((el) => el.dataset.key.endsWith(`|${id}`) || el.dataset.key.endsWith(`:${id}|title`));
    if (target) target.focus();
    else $("main").focus({ preventScroll: true });
  }

  // Data.
  async function loadState() {
    try {
      const response = await api("/api/state");
      if (response.status === 401) { lock(); return; }
      if (!response.ok) return;
      S.data = await response.json();
    } catch { return; }
    let restore = null;
    if (S.view === null) {
      const hash = readHash();
      S.view = hash.view === "all" || (hash.view && entry(hash.view)) ? hash.view : defaultView();
      S.lane = hash.lane && (storeLane(hash.lane) || (S.view && S.view !== "all" && laneById(fileOf(S.view), hash.lane))) ? hash.lane : null;
      if (hash.page) S.page = pageOf(hash.page);
      // The state filter comes from the address first, then from the last one picked on this browser.
      S.filter["board|state"] = hash.state || remembered("foreman-board-state", "all", BOARD_STATES.map((s) => s[0]));
      restore = hash.reader;
      writeHash();
    }
    resolveView();
    if (S.lane && !isStoreLane(S.view, S.lane)) await loadDetail();
    render();
    if (restore) openReader(restore);
  }
  async function loadDetail() {
    if (!S.lane || !S.view) return;
    try {
      const response = await api(`/api/lane?repo=${encodeURIComponent(S.view)}&lane=${encodeURIComponent(S.lane)}`);
      if (response.ok) { S.detail = await response.json(); return; }
      if (response.status === 404 && !laneById(fileOf(S.view), S.lane)) { S.lane = null; S.detail = null; writeHash(); return; }
      S.detail = { error: `The dashboard could not load this lane's detail (HTTP ${response.status}).`, for: S.lane };
    } catch {
      S.detail = { error: "The dashboard could not reach its server to load this lane's detail.", for: S.lane };
    }
  }
  let events = null;
  let stateTimer = null;
  function lock() {
    S.locked = true;
    // Data from the previous server instance can no longer be verified, so the locked page shows none of it.
    S.data = null;
    S.detail = null;
    S.lane = null;
    S.lastNeeds = null;
    S.seenInbox = null;
    if (events) { events.close(); events = null; }
    render();
  }
  function connect() {
    if (S.locked) return;
    events = new EventSource(`/events?key=${encodeURIComponent(pageKey)}`);
    heardAt = Date.now();
    const heard = () => { heardAt = Date.now(); };
    events.addEventListener("ping", heard);
    events.addEventListener("hello", () => { heard(); clearTimeout(offlineTimer); S.reconnecting = false; setOffline(false); loadState(); });
    // Bursts of lane reports arrive together; one read of the state follows them.
    // Store changes arrive as their own event types; each, like a state push, leads to one read of the state.
    const refresh = () => { heard(); clearTimeout(stateTimer); stateTimer = setTimeout(loadState, 150); };
    for (const type of ["state", "lane", "event", "decision", "move", "restart"]) events.addEventListener(type, refresh);
    events.onerror = () => {
      if (!events) return;
      // A dropped stream retries on its own; the page says Reconnecting and only goes offline if that lasts.
      if (events.readyState !== EventSource.CLOSED) {
        if (!S.reconnecting) { S.reconnecting = true; render(); }
        clearTimeout(offlineTimer);
        offlineTimer = setTimeout(() => { if (S.reconnecting) setOffline(true); }, 10000);
        return;
      }
      setOffline(true);
      // A refused key also closes the stream; asking for the state tells the two apart.
      events.close(); events = null; loadState(); setTimeout(connect, 5000);
    };
  }
  let offlineTimer = null;
  // The server pings every 15 seconds. A stream that stays silent past two pings has stalled without an error
  // (a sleeping laptop, a changed network), so the page reconnects and reads the state again.
  let heardAt = 0;
  function reconnect() {
    if (S.locked || !pageKey) return;
    if (events) { events.close(); events = null; }
    if (!S.offline && !S.reconnecting) { S.reconnecting = true; render(); }
    loadState();
    connect();
  }
  setInterval(() => { if (events && Date.now() - heardAt > 40000) reconnect(); }, 5000);
  window.addEventListener("online", reconnect);
  window.addEventListener("offline", () => setOffline(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && !S.locked && pageKey) loadState(); });
  function setOffline(value) {
    if (S.offline === value) return;
    S.offline = value;
    document.body.classList.toggle("offline", value);
    render();
  }

  function announce() {
    if (!S.data || S.locked) return;
    const scope = S.view || "all";
    const count = scopeNeeds(scope);
    // Inbox arrivals are tracked across every project, so changing the view never hides one; the first load only records them.
    const items = arr(S.data.inbox);
    const keyOf = (i) => `${i.lane}|${i.request?.seq ?? ""}|${i.word ?? ""}`;
    const fresh = S.seenInbox ? items.filter((i) => !S.seenInbox.has(keyOf(i))) : [];
    S.seenInbox = new Set(items.map(keyOf));
    if (fresh.length) {
      const first = fresh[0];
      const what = first.request?.question || first.word || "needs you";
      $("live").textContent = `New in Inbox: ${first.title || first.lane}: ${what}${fresh.length > 1 ? `, and ${fresh.length - 1} more` : ""}`;
    } else if (S.lastNeedsView === scope && S.lastNeeds !== null && count !== S.lastNeeds) {
      $("live").textContent = `Needs you: ${count}, ${count > S.lastNeeds ? "up" : "down"} from ${S.lastNeeds}`;
    }
    S.lastNeeds = count;
    S.lastNeedsView = scope;
  }

  // Tooltips are delegated from the body; instances on elements about to be replaced are disposed first.
  function disposeTips() {
    for (const el of document.querySelectorAll('[data-bs-toggle="tooltip"]')) window.tabler.Tooltip.getInstance(el)?.dispose();
  }

  // Phones stack each table row into a card; every cell carries its column name for the CSS label.
  function labelTables() {
    for (const t of document.querySelectorAll("table.dense-table")) {
      const names = [...t.querySelectorAll("thead th")].map((th) => th.textContent.replace(/[\u25b2\u25bc\u21c5]/g, "").trim());
      for (const tr of t.querySelectorAll("tbody tr")) {
        [...tr.children].forEach((td, i) => { if (names[i]) td.setAttribute("data-label", names[i]); });
      }
    }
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
    renderNav();
    renderSources();
    renderMain();
    renderDetail();
    labelTables();
    announce();
    if (document.activeElement !== active) {
      const el = focusKey && document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        if (selection && el.setSelectionRange) { try { el.setSelectionRange(selection[0], selection[1]); } catch {} }
      } else if (S.detailShown && active && !active.isConnected) {
        // A replaced control with no key keeps focus in the open drawer.
        $("dtitle").focus({ preventScroll: true });
      }
    }
    window.scrollTo(0, y);
    if (S.focusNext != null) {
      const cards = [...document.querySelectorAll(".ib-card")];
      const card = cards[Math.min(S.focusNext, cards.length - 1)];
      S.focusNext = null;
      const target = card?.querySelector("button:not([disabled]),a[href],textarea");
      if (target) target.focus();
    }
  }

  // Events.
  applyTheme(savedTheme());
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
  $("home").addEventListener("click", (e) => {
    e.preventDefault();
    if (S.data) selectView(defaultView());
  });
  $("scope").addEventListener("change", (e) => selectView(e.target.value));
  // Refresh reads the sources through the dashboard server. Asking Foreman to refresh its lanes is a separate request on the Lanes page.
  $("refresh-all").addEventListener("click", () => (repoView() ? refreshData(S.view) : loadState()));
  $("theme").addEventListener("click", () => {
    const next = savedTheme() === "dark" ? "light" : "dark";
    try { localStorage.setItem("foreman-theme", next); } catch {}
    applyTheme(next);
    render();
  });
  // Until a theme is picked here, the page follows the system as it changes.
  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => { applyTheme(savedTheme()); renderTheme(); });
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
  // A rerender can replace the link that opened the reader, so fall back to one with the same address.
  const refocus = (el) => {
    const href = el?.getAttribute?.("href");
    const target = el?.isConnected ? el : href ? [...document.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === href && a.getClientRects().length) : null;
    (target || $("main")).focus({ preventScroll: !target });
  };
  const dropReader = () => { const opener = S.readerOpener; S.reader = null; S.readerOpener = null; return opener; };
  $("detail-close").addEventListener("click", () => { const opener = S.reader ? dropReader() : null; if (S.lane) closeLane(); else { render(); if (opener) refocus(opener); } });
  // Escape, the backdrop and the close button all end here.
  $("detail").addEventListener("hidden.bs.offcanvas", () => { S.detailShown = false; const had = !!S.reader; const opener = had ? dropReader() : null; if (S.lane) closeLane(); else if (had) { render(); refocus(opener); } });
  // The offcanvas trap only reacts to focus landing outside it, so Tab past either end of the drawer wraps here.
  $("detail").addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !S.detailShown) return;
    const items = [...$("detail").querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,iframe,[tabindex]:not([tabindex="-1"])')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1], at = document.activeElement;
    const atStart = at === first || at === $("dtitle") || at === $("detail");
    if (e.shiftKey ? atStart : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  });
  $("detail").addEventListener("shown.bs.offcanvas", () => $("dtitle").focus());
  // Keys for working through cards without a pointer: j and k move between cards, Enter opens the focused control, Esc closes, ? lists them.
  // Typing in a field is never taken over, and localStorage foreman-keys=off turns them off.
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || S.locked) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    try { if (localStorage.getItem("foreman-keys") === "off") return; } catch {}
    if (e.key === "?") { e.preventDefault(); toast("Keys: j next card, k previous card, Enter opens the focused link or button, Esc closes.", "ok"); return; }
    if (e.key !== "j" && e.key !== "k") return;
    // While the drawer or a reader is open, the board behind it does not move.
    if (S.reader || S.detailShown) return;
    const cards = [...document.querySelectorAll("#main .ib-card, #main .lane-card")].filter((c) => c.getClientRects().length);
    if (!cards.length) return;
    e.preventDefault();
    const at = cards.findIndex((c) => c.contains(document.activeElement));
    const next = cards[at < 0 ? (e.key === "j" ? 0 : cards.length - 1) : Math.max(0, Math.min(cards.length - 1, at + (e.key === "j" ? 1 : -1)))];
    // A card from Foreman's status file can have no control, so the card itself takes focus.
    let target = next.querySelector(".lane-title button, button.linkish, button:not([disabled]), a[href]");
    if (!target) { next.tabIndex = -1; target = next; }
    target.focus();
    target.scrollIntoView({ block: "nearest" });
  });
  window.addEventListener("hashchange", () => {
    if (location.hash === S.hash) return;
    if (new URLSearchParams(location.hash.slice(1)).has("key")) { location.reload(); return; }
    const hash = readHash();
    const view = hash.view === "all" || (hash.view && entry(hash.view)) ? hash.view : defaultView();
    const page = hash.page ? pageOf(hash.page) : "board";
    const state = hash.state || "all";
    if (state !== boardState()) { S.filter["board|state"] = state; render(); }
    if (view !== S.view) { S.page = page; selectView(view); }
    else if (page !== S.page) { S.page = page; writeHash(); render(); }
    if (hash.lane && (storeLane(hash.lane) || (view && view !== "all" && laneById(fileOf(view), hash.lane)))) { if (hash.lane !== S.lane) openLane(view, hash.lane, null); }
    // The open drawer passes straight to the reader; hiding it first would let the late hidden event drop the reader.
    else if (S.lane && hash.reader) { S.lane = null; S.detail = null; S.opener = null; }
    else if (S.lane) closeLane();
    if (hash.reader) { if (readerKey(hash.reader) !== readerKey(S.reader)) openReader(hash.reader); else render(); }
    else if (S.reader && !["page", "shot"].includes(S.reader.kind)) { S.reader = null; S.readerOpener = null; render(); }
  });
  // Print on paper in the light palette, then return to the chosen theme.
  window.addEventListener("beforeprint", () => applyTheme("light"));
  window.addEventListener("afterprint", () => applyTheme(savedTheme()));
  // Relative times and held buttons age on their own; a re-render every 30 seconds keeps them true.
  setInterval(() => { if (!S.locked) render(); }, 30000);

  if (!pageKey) lock();
  else { loadState(); connect(); }
})();
