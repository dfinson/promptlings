#!/usr/bin/env node
// The creative direction wizard's local server. Technical Demo starts it with a launch file; it serves the prebuilt
// page on loopback behind a one-time token, keeps every change in a state file, writes the creative brief when the
// user completes, prints one JSON line and exits. It never opens a browser and makes no model or network calls.
//
//   node server.mjs --launch <film.launch.json> [--port <n>] [--brief <file>] [--home <dir>]
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { STAGES, conflictBetween, libraryInfo, loadClassification, readItems, safePath, searchItems } from "./library.mjs";

export const LAUNCH_CONTRACT = "cohortex.creative-wizard.launch/1";
export const BRIEF_CONTRACT = "cohortex.creative-brief/1";
export const SOURCES = ["user", "delegated", "remembered", "request", "subject"];
const FIELD_STAGES = ["audio", "delivery"];
const MAX_BODY = 256 * 1024;
const MAX_TEXT = 2000;
const MAX_OPTIONS = 4;
const FILM = /^[a-z0-9][a-z0-9-]{0,63}$/;
const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "public");

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".m4a": "audio/mp4",
  ".mp4": "video/mp4", ".webm": "video/webm",
};
const APP_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self';"
  + " frame-src 'self'; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'";
// Library demos and examples run sandboxed with an opaque origin, offline.
const SANDBOX_CSP = "sandbox allow-scripts; default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';"
  + " img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'";
const DEMO_PATH = /^library\/templates\/catalog\/motion-[a-z0-9][a-z0-9-]{0,80}\/source\/(demos|assets)\/[A-Za-z0-9._-]+$/;
const AUDIO_EXT = new Set([".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"]);

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, max = MAX_TEXT) => typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null;
const strings = (value) => Array.isArray(value) ? value.map((entry) => text(entry)).filter(Boolean).slice(0, 40) : [];
const sha = (body) => createHash("sha256").update(body).digest("hex");

function writeAtomic(path, value) {
  writeFileSync(`${path}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${path}.tmp`, path);
}

function readJsonFile(path, label) {
  try {
    if (statSync(path).size > MAX_BODY) throw new Error("too large");
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read ${label} ${path}: ${error.message}`);
  }
}

// The option offered when research found identity material in the subject's own sources. Never preselected.
export function identityOption(preference) {
  return {
    id: "cohortex:option/identity-derived", source: "cohortex", kind: "option", field: "identity", name: "Derived from the subject",
    description: `Use the identity found in the subject's own sources: ${preference.value}`, category: "Identity", tags: ["identity"],
    stages: ["visual"], license: "Apache-2.0", use: "apply-palette-type", reference: null, example: null, conflicts: [],
    derivedFrom: preference.from ?? null,
  };
}

// Validates a launch file against the contract and the installed items. Returns a normalized launch.
export function validateLaunch(launch, itemsById) {
  if (!isObject(launch) || launch.contract !== LAUNCH_CONTRACT) throw new Error(`The launch file must declare contract ${LAUNCH_CONTRACT}.`);
  if (typeof launch.film !== "string" || !FILM.test(launch.film)) throw new Error("The launch film must be a short lowercase name.");
  const context = isObject(launch.context) ? launch.context : {};
  const preferences = (Array.isArray(context.preferences) ? context.preferences : []).filter(isObject).map((pref) => {
    if (!STAGES.includes(pref.stage)) throw new Error(`Unknown preference stage: ${JSON.stringify(pref.stage)}`);
    if (!["remembered", "subject", "request", "unavailable"].includes(pref.source)) throw new Error(`Unknown preference source: ${JSON.stringify(pref.source)}`);
    const value = pref.source === "unavailable" ? null : text(pref.value);
    if (pref.source !== "unavailable" && !value) throw new Error(`Preference ${pref.stage}.${pref.field ?? ""} needs a value.`);
    return { stage: pref.stage, field: text(pref.field, 40), value, source: pref.source, from: text(pref.from, 300) };
  });
  const normalized = {
    contract: LAUNCH_CONTRACT, film: launch.film,
    context: {
      intent: text(context.intent) ?? "", subject: text(context.subject) ?? "", audience: text(context.audience) ?? "",
      objectives: strings(context.objectives), scope: text(context.scope) ?? "", evidence: strings(context.evidence),
      constraints: strings(context.constraints), preferences,
    },
    stages: {}, previous: text(launch.previous, 1000),
  };
  const identity = preferences.find((pref) => pref.stage === "visual" && pref.field === "identity" && pref.source === "subject");
  const raw = isObject(launch.stages) ? launch.stages : {};
  for (const stage of Object.keys(raw)) if (!STAGES.includes(stage)) throw new Error(`Unknown stage: ${JSON.stringify(stage)}`);
  for (const stage of STAGES) {
    const entry = raw[stage];
    if (entry?.status === "settled") {
      const value = text(entry.value);
      if (!value && !isObject(entry.decision)) throw new Error(`Settled stage ${stage} needs a value.`);
      normalized.stages[stage] = { status: "settled", value, source: SOURCES.includes(entry.source) ? entry.source : "request",
        decision: isObject(entry.decision) ? entry.decision : null };
      continue;
    }
    const options = [];
    for (const option of Array.isArray(entry?.options) ? entry.options : []) {
      const item = itemsById.get(option?.id);
      if (!item) throw new Error(`Unknown option for ${stage}: ${JSON.stringify(option?.id)}`);
      if (!item.stages?.includes(stage)) throw new Error(`${option.id} does not belong to ${stage}.`);
      if (options.some((seen) => seen.id === item.id)) continue;
      options.push({ id: item.id, reason: text(option.reason, 300) ?? "", recommended: option.recommended === true });
    }
    if (stage === "visual" && identity && !options.some((option) => option.id === "cohortex:option/identity-derived")) {
      options.push({ id: "cohortex:option/identity-derived", reason: `Found in the subject: ${identity.value}`, recommended: false });
    }
    if (!FIELD_STAGES.includes(stage) && options.length > MAX_OPTIONS + (identity && stage === "visual" ? 1 : 0)) {
      throw new Error(`Stage ${stage} offers more than ${MAX_OPTIONS} options.`);
    }
    normalized.stages[stage] = { status: "open", options };
  }
  return normalized;
}

// The first state for a launch: remembered and requested preferences arrive filled in with their source; an
// unavailable preference store leaves the stage open and marked; settled stages carry their value.
export function initialState(launch, launchHash) {
  const stages = {};
  for (const stage of STAGES) {
    const entry = launch.stages[stage];
    if (entry.status === "settled") { stages[stage] = { source: entry.source, value: entry.value, settled: true }; continue; }
    stages[stage] = FIELD_STAGES.includes(stage) ? { fields: {} } : { choices: [] };
  }
  for (const pref of launch.context.preferences) {
    const target = stages[pref.stage];
    if (target.settled) continue;
    if (pref.source === "unavailable") { (target.unavailable ??= []).push(pref.field ?? pref.stage); continue; }
    if (pref.source === "subject") continue;
    if (FIELD_STAGES.includes(pref.stage) && pref.field) target.fields[pref.field] = { source: pref.source, value: pref.value };
    else if (!target.custom) Object.assign(target, { source: pref.source, custom: pref.value });
  }
  const firstOpen = STAGES.findIndex((stage) => !stages[stage].settled);
  return { version: 1, launch: launchHash, step: firstOpen === -1 ? STAGES.length : firstOpen, stages };
}

// Validates a state submitted by the page. Choices must be known items of that stage, no two chosen items may
// conflict, and every value keeps a known source.
export function validateState(state, launch, itemsById, rules) {
  if (!isObject(state) || !isObject(state.stages)) throw new Error("State must be an object with stages.");
  const out = { version: 1, launch: state.launch, step: Number.isInteger(state.step) ? Math.max(0, Math.min(state.step, 20)) : 0, stages: {} };
  const chosen = [];
  const pick = (id, stage) => {
    const item = itemsById.get(id);
    if (!item || !item.stages?.includes(stage)) throw new Error(`${JSON.stringify(id)} is not an option for ${stage}.`);
    chosen.push(item);
    return item;
  };
  for (const stage of STAGES) {
    const input = isObject(state.stages[stage]) ? state.stages[stage] : {};
    const settled = launch.stages[stage].status === "settled";
    const stageOut = {};
    if (Array.isArray(input.unavailable)) stageOut.unavailable = strings(input.unavailable);
    if (settled && input.settled === true) { out.stages[stage] = { source: launch.stages[stage].source, value: launch.stages[stage].value, settled: true }; continue; }
    if (input.source !== undefined && !SOURCES.includes(input.source)) throw new Error(`Unknown source for ${stage}.`);
    if (input.source) stageOut.source = input.source;
    if (input.custom !== undefined && input.custom !== null && input.custom !== "") {
      const custom = text(input.custom);
      if (!custom) throw new Error(`Custom text for ${stage} is too long.`);
      stageOut.custom = custom;
    }
    if (FIELD_STAGES.includes(stage)) {
      stageOut.fields = {};
      for (const [field, value] of Object.entries(isObject(input.fields) ? input.fields : {})) {
        if (!/^[a-z]{1,20}$/.test(field) || !isObject(value)) throw new Error(`Invalid field ${stage}.${field}.`);
        if (!SOURCES.includes(value.source)) throw new Error(`Unknown source for ${stage}.${field}.`);
        const entry = { source: value.source };
        if (value.id) {
          const item = pick(value.id, stage);
          if (item.field !== field) throw new Error(`${value.id} does not answer ${stage}.${field}.`);
          entry.id = item.id;
        }
        if (value.value !== undefined && value.value !== null && value.value !== "") {
          const custom = text(value.value);
          if (!custom) throw new Error(`Text for ${stage}.${field} is too long.`);
          entry.value = custom;
        }
        if (isObject(value.measured)) entry.measured = measuredOnly(value.measured);
        if (entry.source !== "delegated" && !entry.id && !entry.value) continue;
        stageOut.fields[field] = entry;
      }
    } else {
      stageOut.choices = [];
      for (const choice of Array.isArray(input.choices) ? input.choices.slice(0, 8) : []) {
        const item = pick(isObject(choice) ? choice.id : choice, stage);
        if (!stageOut.choices.includes(item.id)) stageOut.choices.push(item.id);
      }
    }
    out.stages[stage] = stageOut;
  }
  for (let i = 0; i < chosen.length; i++) for (let j = i + 1; j < chosen.length; j++) {
    const reason = conflictBetween(chosen[i], chosen[j], rules);
    if (reason) throw new Error(`${chosen[i].name} and ${chosen[j].name} cannot be combined: ${reason}`);
  }
  return out;
}

function measuredOnly(measured) {
  const out = {};
  for (const key of ["path", "seconds", "lufs", "truePeak"]) {
    if (typeof measured[key] === "number" && Number.isFinite(measured[key])) out[key] = measured[key];
    if (key === "path" && typeof measured.path === "string" && measured.path.length <= 1000) out.path = measured.path;
  }
  return out;
}

const SOURCE_WORDS = {
  user: "You chose", delegated: "Left to the agent", remembered: "Remembered from your preferences",
  request: "From your request", subject: "Found in the subject",
};

// Turns the completed state into the versioned brief. Settled stages carried from a previous brief keep that
// brief's decision unchanged, so reopening one stage replaces only that stage.
export function compileBrief(launch, state, itemsById, { previous = null, library = null } = {}) {
  const decisions = {};
  const summary = [];
  const missing = [];
  const options = (stage) => launch.stages[stage].options ?? [];
  const recommended = (stage, id) => options(stage).some((option) => option.id === id && option.recommended);
  const nameOf = (id) => itemsById.get(id)?.name ?? id;
  const chosenIds = [];
  const classification = loadClassification();
  for (const stage of STAGES) {
    const entry = state.stages[stage] ?? {};
    const launchStage = launch.stages[stage];
    if (entry.settled) {
      const carried = launchStage.decision ?? previous?.decisions?.[stage];
      decisions[stage] = carried ?? { source: entry.source, value: entry.value };
      summary.push({ stage, text: entry.value ?? describeDecision(decisions[stage], nameOf, stage),
        source: carried && stage === "audio" ? sourceLine(carried, stage) : SOURCE_WORDS[entry.source] ?? entry.source });
      collectIds(decisions[stage], chosenIds);
      continue;
    }
    if (FIELD_STAGES.includes(stage)) {
      const fields = classification.fields[stage].map((field) => field.name);
      if (entry.source === "delegated") {
        decisions[stage] = stage === "delivery" ? { source: "delegated" } : Object.fromEntries(fields.map((field) => [field, { source: "delegated" }]));
      } else if (stage === "delivery") {
        const parts = fields.map((field) => entry.fields?.[field]).filter((field) => field && field.source !== "delegated");
        const value = entry.custom ?? parts.map((part) => part.value ?? nameOf(part.id)).join(", ");
        if (!value) missing.push(stage);
        const ids = parts.map((part) => part.id).filter(Boolean);
        const sources = new Set(parts.map((part) => part.source));
        decisions.delivery = { source: entry.custom ? (entry.source ?? "user") : sources.size === 1 ? [...sources][0] : "user", value };
        if (ids.length) decisions.delivery.choices = ids.map((id) => ({ id }));
        chosenIds.push(...ids);
      } else {
        decisions.audio = {};
        for (const field of fields) {
          const value = entry.fields?.[field];
          if (!value) { decisions.audio[field] = { source: "delegated" }; continue; }
          const out = { source: value.source };
          if (value.id) { out.id = value.id; chosenIds.push(value.id); if (recommended(stage, value.id)) out.recommended = true; }
          const label = value.id ? nameOf(value.id) : null;
          if (value.value || label) out.value = value.value && label ? `${label}: ${value.value}` : value.value ?? label;
          if (value.measured) out.measured = value.measured;
          decisions.audio[field] = out;
        }
        if (entry.custom) decisions.audio.custom = entry.custom;
      }
      summary.push({ stage, text: describeDecision(decisions[stage], nameOf, stage), source: sourceLine(decisions[stage], stage) });
      continue;
    }
    const decision = { source: entry.source ?? (entry.choices?.length || entry.custom ? "user" : null) };
    if (decision.source === "delegated") {
      decisions[stage] = { source: "delegated" };
    } else {
      if (entry.choices?.length) decision.choices = entry.choices.map((id) => (recommended(stage, id) ? { id, recommended: true } : { id }));
      if (entry.custom) decision.custom = entry.custom;
      if (!decision.choices && !decision.custom) { missing.push(stage); continue; }
      decisions[stage] = decision;
      chosenIds.push(...(entry.choices ?? []));
    }
    summary.push({ stage, text: describeDecision(decisions[stage], nameOf), source: SOURCE_WORDS[decisions[stage].source] ?? decisions[stage].source });
  }
  if (missing.length) throw new Error(`Still undecided: ${missing.join(", ")}. Choose, write your own or leave it to the agent.`);
  const references = [];
  for (const id of new Set(chosenIds)) {
    const item = itemsById.get(id);
    if (!item || item.kind === "option") continue;
    references.push({ id, version: item.commit ? `${item.version ?? ""}@${item.commit}`.replace(/^@/, "") : item.version, license: item.license,
      use: item.use, reference: item.reference ?? null });
  }
  const context = launch.context;
  return {
    brief: {
      contract: BRIEF_CONTRACT, film: launch.film, revision: (previous?.revision ?? 0) + 1,
      library: library ? { repository: library.repository, commit: library.commit, catalogVersion: library.manifest?.catalogVersion ?? null } : null,
      intent: context.intent, scope: context.scope, audience: context.audience, objectives: context.objectives,
      constraints: context.constraints, evidence: context.evidence,
      preferences: context.preferences.map(({ stage, field, value, source, from }) => ({ stage, field, value, source, ...(from ? { from } : {}) })),
      decisions, references, summary,
    },
  };
}

function collectIds(decision, out) {
  if (!isObject(decision)) return;
  for (const choice of decision.choices ?? []) if (choice?.id) out.push(choice.id);
  for (const value of Object.values(decision)) if (isObject(value) && typeof value.id === "string") out.push(value.id);
}

function describeDecision(decision, nameOf, stage) {
  if (!decision) return "";
  if (stage === "audio") {
    const parts = Object.entries(decision).filter(([key, value]) => key !== "custom" && isObject(value))
      .map(([key, value]) => `${key}: ${value.source === "delegated" ? "left to the agent" : value.value ?? nameOf(value.id)}`);
    return [decision.custom, parts.join("; ")].filter(Boolean).join(". ");
  }
  if (decision.source === "delegated") return "The agent decides";
  const names = (decision.choices ?? []).map((choice) => nameOf(choice.id));
  return [names.join(" with "), decision.custom].filter(Boolean).join(". ") || decision.value || "";
}

function sourceLine(decision, stage) {
  if (stage !== "audio") return SOURCE_WORDS[decision.source] ?? decision.source;
  const bySource = new Map();
  for (const [key, value] of Object.entries(decision)) {
    if (!isObject(value)) continue;
    bySource.set(value.source, [...(bySource.get(value.source) ?? []), key]);
  }
  return [...bySource].map(([source, keys]) => `${keys.join(", ")}: ${(SOURCE_WORDS[source] ?? source).toLowerCase()}`).join("; ");
}

function run(command, args) {
  return new Promise((done) => {
    execFile(command, args, { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) =>
      done({ ok: !error, stdout: String(stdout), stderr: String(stderr), error }));
  });
}

// Measures a supplied music track's length, integrated loudness and true peak with ffprobe and ffmpeg.
export async function measureTrack(path) {
  if (typeof path !== "string" || !isAbsolute(path) || path.length > 1000) throw new Error("Give the track's full path.");
  if (!AUDIO_EXT.has(extname(path).toLowerCase())) throw new Error("The track must be an audio file (wav, mp3, m4a, aac, flac, ogg or opus).");
  if (!existsSync(path) || !statSync(path).isFile()) throw new Error("The track was not found.");
  const probe = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "json", path]);
  if (!probe.ok) throw new Error(probe.error?.code === "ENOENT" ? "ffprobe is not installed, so the track cannot be measured." : "ffprobe could not read the track.");
  const seconds = Number.parseFloat(JSON.parse(probe.stdout).format?.duration);
  const loud = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"]);
  if (!loud.ok) throw new Error("ffmpeg could not measure the track's loudness.");
  const summary = loud.stderr.slice(loud.stderr.lastIndexOf("Summary:"));
  const lufs = Number.parseFloat(/I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(summary)?.[1]);
  const truePeak = Number.parseFloat(/True peak:\s+Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(summary)?.[1]);
  return { path, seconds: Math.round(seconds * 100) / 100, lufs, truePeak };
}

function args(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = /^--(launch|port|brief|home)$/.exec(argv[i]);
    if (!flag || i + 1 >= argv.length) throw new Error(`Usage: server.mjs --launch <file> [--port n] [--brief file] [--home dir]`);
    out[flag[1]] = argv[++i];
  }
  if (!out.launch) throw new Error("Usage: server.mjs --launch <file> [--port n] [--brief file] [--home dir]");
  return out;
}

// Starts the wizard for one launch file. Resolves with {url, port, close} once listening.
export async function startWizard({ launch: launchPath, port = 0, brief: briefPath, home = homedir(), onComplete, log = () => {} }) {
  const info = libraryInfo(home);
  if (!info.available) throw Object.assign(new Error(info.reason), { code: "LIBRARY_UNAVAILABLE" });
  const classification = loadClassification();
  const rules = classification.conflicts ?? [];
  const items = readItems(info.path);
  const itemsById = new Map(items.map((item) => [item.id, item]));
  // Audio and delivery options appear as fields, so the library browser lists everything else.
  const browsable = items.filter((item) => item.kind !== "option");
  const launchFile = resolve(launchPath);
  const launchBody = readFileSync(launchFile);
  if (launchBody.length > MAX_BODY) throw new Error("The launch file is too large.");
  const raw = JSON.parse(launchBody.toString("utf8"));
  const identity = (raw.context?.preferences ?? []).find?.((pref) => pref?.stage === "visual" && pref?.field === "identity" && pref?.source === "subject");
  if (identity) itemsById.set("cohortex:option/identity-derived", identityOption(identity));
  const launch = validateLaunch(raw, itemsById);
  // A stage settled from a previous brief carries its decision; show it to the user in words.
  for (const stage of STAGES) {
    const entry = launch.stages[stage];
    if (entry.status === "settled" && !entry.value) entry.value = describeDecision(entry.decision, (id) => itemsById.get(id)?.name ?? id, stage);
  }
  const base = launchFile.replace(/(\.launch)?\.json$/i, "");
  const statePath = `${base}.state.json`;
  const outPath = briefPath ? resolve(briefPath) : `${base}.brief.json`;
  const previousPath = launch.previous ? resolve(dirname(launchFile), launch.previous) : null;
  const previous = previousPath ? readJsonFile(previousPath, "previous brief") : null;
  if (previous && previous.contract !== BRIEF_CONTRACT) throw new Error("The previous brief does not use the brief contract.");
  const launchHash = sha(launchBody);
  let state = null;
  if (existsSync(statePath)) {
    try {
      const saved = JSON.parse(readFileSync(statePath, "utf8"));
      if (saved.launch === launchHash) state = validateState(saved, launch, itemsById, rules);
    } catch { state = null; }
  }
  state ??= initialState(launch, launchHash);
  state.launch = launchHash;
  writeAtomic(statePath, state);

  const token = randomBytes(24).toString("base64url");
  const tokenBuffer = Buffer.from(token);
  const matches = (candidate) => typeof candidate === "string" && candidate.length === token.length && timingSafeEqual(Buffer.from(candidate), tokenBuffer);
  let actualPort = 0;
  let finished = false;
  const hosts = () => new Set([`127.0.0.1:${actualPort}`, `localhost:${actualPort}`]);

  const send = (res, status, body, headers = {}) => {
    const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Content-Type": "application/json; charset=utf-8", ...headers });
    res.end(payload);
  };
  const sendFile = (res, file, csp, headers = {}) => {
    const type = TYPES[extname(file).toLowerCase()];
    if (!type) return send(res, 404, { error: "Not found" });
    send(res, 200, readFileSync(file), { "Content-Type": type, "Content-Security-Policy": csp, ...headers });
  };
  const body = (req) => new Promise((done, fail) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => { size += chunk.length; if (size > MAX_BODY) { fail(new Error("Request too large")); req.destroy(); } else chunks.push(chunk); });
    req.on("end", () => { try { done(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); } catch { fail(new Error("Invalid JSON")); } });
    req.on("error", fail);
  });
  const cookieToken = (req) => /(?:^|;\s*)wizard=([A-Za-z0-9_-]+)/.exec(req.headers.cookie ?? "")?.[1];
  const itemView = (item) => item && ({
    id: item.id, kind: item.kind, source: item.source, name: item.name, description: item.description, category: item.category,
    tags: item.tags, stages: item.stages, field: item.field, needsText: item.needsText, needsTrack: item.needsTrack,
    license: item.license, use: item.use, version: item.version, example: item.example, format: item.format, conflicts: item.conflicts,
  });

  const server = createServer(async (req, res) => {
    try {
      if (!hosts().has(req.headers.host ?? "")) return send(res, 421, { error: "Wrong host" });
      const url = new URL(req.url, `http://${req.headers.host}`);
      const origin = req.headers.origin;
      if (origin && origin !== "null" && !hosts().has(origin.replace(/^http:\/\//, ""))) return send(res, 403, { error: "Wrong origin" });

      // Library demos and Cohortex examples carry the token in the path, since a sandboxed frame sends no cookie.
      const tokenPath = /^\/t\/([A-Za-z0-9_-]+)\/(lib|examples)\/(.+)$/.exec(url.pathname);
      if (tokenPath) {
        if (!matches(tokenPath[1])) return send(res, 403, { error: "Missing or wrong token" });
        const rel = decodeURIComponent(tokenPath[3]);
        if (tokenPath[2] === "lib") {
          if (!DEMO_PATH.test(rel)) return send(res, 404, { error: "Not found" });
          return sendFile(res, safePath(info.path, rel, { maxBytes: 8 * 1024 * 1024 }), SANDBOX_CSP);
        }
        return sendFile(res, safePath(join(publicDir, "examples"), rel, { maxBytes: 4 * 1024 * 1024 }), SANDBOX_CSP);
      }

      const queryToken = url.searchParams.get("token");
      const authed = matches(cookieToken(req)) || matches(queryToken);
      if (!authed) return send(res, 403, { error: "Missing or wrong token. Open the link the agent printed." });
      const cookie = matches(queryToken) ? { "Set-Cookie": `wizard=${token}; HttpOnly; SameSite=Strict; Path=/` } : {};

      if (url.pathname === "/" || url.pathname === "/index.html") return sendFile(res, join(publicDir, "index.html"), APP_CSP, cookie);
      if (url.pathname.startsWith("/assets/")) {
        return sendFile(res, safePath(publicDir, url.pathname.slice(1), { maxBytes: 8 * 1024 * 1024 }), APP_CSP);
      }
      if (url.pathname === "/api/session" && req.method === "GET") {
        const options = {};
        for (const stage of STAGES) {
          const stageOptions = launch.stages[stage].options ?? [];
          options[stage] = stageOptions.map((option) => ({ ...option, item: itemView(itemsById.get(option.id)) }));
        }
        const fieldOptions = {};
        for (const stage of FIELD_STAGES) {
          fieldOptions[stage] = classification.fields[stage].map((field) => ({ ...field,
            options: items.filter((item) => item.field === field.name && item.stages.includes(stage)).map(itemView) }));
        }
        return send(res, 200, {
          film: launch.film, context: launch.context, stages: Object.fromEntries(STAGES.map((stage) => [stage, {
            status: launch.stages[stage].status, value: launch.stages[stage].value ?? null, source: launch.stages[stage].source ?? null,
            options: options[stage] }])),
          fields: fieldOptions, conflicts: rules.map(({ name, reason }) => ({ name, reason })), state, revision: (previous?.revision ?? 0) + 1,
          assets: `/t/${token}/`, library: { commit: info.commit, catalogVersion: info.manifest.catalogVersion },
        }, cookie);
      }
      if (url.pathname === "/api/state" && req.method === "PUT") {
        const next = validateState(await body(req), launch, itemsById, rules);
        next.launch = launchHash;
        state = next;
        writeAtomic(statePath, state);
        return send(res, 200, { saved: true, state });
      }
      if (url.pathname === "/api/search" && req.method === "GET") {
        const stage = url.searchParams.get("stage");
        if (stage && !STAGES.includes(stage)) return send(res, 400, { error: "Unknown stage" });
        const found = searchItems(browsable, { query: url.searchParams.get("q") ?? "", stage: stage || undefined,
          kind: url.searchParams.get("kind") || undefined, limit: url.searchParams.get("limit"), offset: url.searchParams.get("offset") });
        return send(res, 200, { total: found.total, items: found.items.map(itemView) });
      }
      if (url.pathname === "/api/item" && req.method === "GET") {
        const item = itemsById.get(url.searchParams.get("id") ?? "");
        return item ? send(res, 200, itemView(item)) : send(res, 404, { error: "Unknown item" });
      }
      if (url.pathname === "/api/measure" && req.method === "POST") {
        const request = await body(req);
        return send(res, 200, await measureTrack(request.path));
      }
      if (url.pathname === "/api/complete" && req.method === "POST") {
        if (finished) return send(res, 409, { error: "Already completed" });
        const request = await body(req);
        if (isObject(request.state)) { state = validateState(request.state, launch, itemsById, rules); state.launch = launchHash; writeAtomic(statePath, state); }
        const { brief } = compileBrief(launch, state, itemsById, { previous, library: info });
        writeAtomic(outPath, brief);
        finished = true;
        send(res, 200, { completed: true, brief: outPath, summary: brief.summary });
        onComplete?.({ brief: outPath, summary: brief.summary, revision: brief.revision });
        return undefined;
      }
      return send(res, 404, { error: "Not found" });
    } catch (error) {
      return send(res, /Not found|Unknown/.test(error.message) ? 404 : 400, { error: error.message });
    }
  });

  await new Promise((done, fail) => { server.once("error", fail); server.listen(Number(port) || 0, "127.0.0.1", done); });
  actualPort = server.address().port;
  const url = `http://127.0.0.1:${actualPort}/?token=${token}`;
  log({ event: "ready", url, state: statePath, brief: outPath });
  return { url, port: actualPort, token, statePath, briefPath: outPath, close: () => new Promise((done) => server.close(done)) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const print = (value) => process.stdout.write(`${JSON.stringify(value)}\n`);
  try {
    const options = args(process.argv.slice(2));
    let wizard;
    wizard = await startWizard({ ...options, log: print, onComplete: (result) => {
      print({ event: "complete", ...result });
      wizard.close().then(() => process.exit(0));
      setTimeout(() => process.exit(0), 2000).unref();
    } });
    const stop = (signal) => { print({ event: "closed", signal, state: wizard.statePath }); process.exit(130); };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  } catch (error) {
    print({ event: "error", code: error.code ?? "LAUNCH_INVALID", error: error.message });
    process.exit(2);
  }
}
