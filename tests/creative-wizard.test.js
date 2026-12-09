import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { runCatalog } from "../wizard/catalog.mjs";
import { isPermissive, loadClassification, readItems, safeRead, writeIndexes } from "../wizard/library.mjs";
import { compileBrief, identityOption, initialState, measureTrack, startWizard, validateLaunch, validateState } from "../wizard/server.mjs";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";
const rules = loadClassification().conflicts;

function put(root, rel, body) {
  const path = join(root, ...rel.split("/"));
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof body === "string" ? body : JSON.stringify(body));
}

const template = (name, width, height, use) => ({
  entry: { width, height },
  locales: { en: { original: { templateName: name, summary: `${name} summary`, visualPresentation: "interface animation",
    promotionalUseCases: use, durationSeconds: "12" } } },
});

// A small library in the upstream layout: one skill with a permissive license, one proprietary, one with no known
// license, one card without a directory, components with no license of their own, a permissive AND expression and an
// OFL part, an invalid template ID and a Git LFS pointer in place of a still.
function fixtureHome(t) {
  const home = mkdtempSync(join(tmpdir(), "cohortex-wizard-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, ".cohortex", "libraries", `openmotion-${COMMIT}`);
  put(root, "library/templates/catalog/catalog.json", { publication: { version: "0.9.7" }, templateIds: ["motion-alpha", "motion-beta", "Bad ID"] });
  put(root, "library/templates/catalog/motion-alpha/template.json", template("Alpha", 1920, 1080, "product launch"));
  put(root, "library/templates/catalog/motion-alpha/TEMPLATE.md", "# Alpha\n");
  put(root, "library/templates/catalog/motion-alpha/source/motion.md", "Ease out, 400 ms.\n");
  put(root, "library/templates/catalog/motion-alpha/source/demos/sequence.html", "<p>demo</p>");
  put(root, "library/templates/catalog/motion-beta/template.json", template("Beta", 1080, 1920, "brand promotion"));
  put(root, "library/templates/catalog/motion-beta/TEMPLATE.md", "# Beta\n");
  put(root, "library/templates/catalog/motion-beta/source/assets/reference-1.webp",
    `version https://git-lfs.github.com/spec/v1\noid sha256:${"a".repeat(64)}\nsize 1234\n`);
  put(root, "studio/src/motion/skillCatalog.ts", [
    "export const cards = [",
    "  { id: 'good-skill', title: 'Good skill', useWhen: 'Explain a flow', license: 'MIT', category: 'Explainers', cover: 'x' },",
    "  { id: 'closed-skill', title: 'Closed', useWhen: 'x', license: 'Proprietary', category: 'Explainers' },",
    "  { id: 'ghost-skill', title: 'Ghost', useWhen: 'x', license: 'MIT', category: 'Explainers' },",
    "];",
  ].join("\n"));
  for (const id of ["good-skill", "closed-skill", "unlisted-skill"]) put(root, `library/skills/${id}/SKILL.md`, `---\nname: ${id}\n---\nBody\n`);
  put(root, "library/brand-kits/catalog.json", { entries: [{ id: "acme", name: "Acme", category: "Tech", description: "Bold", tags: ["Bold"],
    sample: { style: { font: "Inter" }, colors: ["#101010"] } }] });
  put(root, "library/design/systems/catalog.json", { systems: [{ id: "mono", title: "Mono", category: "Minimal", description: "Plain", swatches: ["#fff"] }] });
  put(root, "library/design/systems/mono/DESIGN.md", "Use one typeface.\n");
  put(root, "library/components/registry/catalog.json", { revision: "r1", items: [
    { name: "wipe-left", title: "Wipe left", type: "block", description: "A wipe", tags: ["transition"] },
    { name: "dual-wipe", title: "Dual wipe", type: "block", description: "Two wipes", tags: ["transition"], license: "Apache-2.0 AND MIT" },
    { name: "font-swap", title: "Font swap", type: "block", description: "Bundles a font", tags: ["transition"], license: "MIT AND OFL-1.1" }] });
  writeIndexes(root, COMMIT);
  put(home, ".cohortex/libraries/openmotion.json", { path: root, commit: COMMIT, repository: "https://github.com/nexu-io/openmotion" });
  return { home, root, items: new Map(readItems(root).map((item) => [item.id, item])) };
}

const launchFor = (overrides = {}) => ({
  contract: "cohortex.creative-wizard.launch/1", film: "dry-run",
  context: { intent: "Show the dry run", subject: "cohortex installer", audience: "maintainers", objectives: ["trust the plan"],
    scope: "dry run only", evidence: ["bin/cohortex.js"], constraints: [], preferences: [] },
  stages: { story: { options: [{ id: "cohortex:technique/result-first", reason: "The plan is the result", recommended: true },
    { id: "cohortex:technique/question-first", reason: "What will it touch?" }] } },
  ...overrides,
});

test("the library index keeps provenance and leaves out items without a permissive license", (t) => {
  const { home, root, items } = fixtureHome(t);
  const manifest = JSON.parse(readFileSync(join(root, ".cohortex", "manifest.json"), "utf8"));
  assert.equal(manifest.counts.templates, 2);
  assert.deepEqual(manifest.excluded.map((entry) => entry.id).sort(),
    ["openmotion:component/font-swap", "openmotion:skill/closed-skill", "openmotion:skill/ghost-skill", "openmotion:skill/unlisted-skill"]);
  assert.ok(items.has("openmotion:skill/good-skill"));
  assert.equal(items.get("openmotion:component/dual-wipe").license, "Apache-2.0 AND MIT");
  assert.equal(items.get("openmotion:component/wipe-left").license, "Apache-2.0");
  for (const item of items.values()) {
    assert.ok(isPermissive(item.license), item.id);
    assert.ok(item.use, item.id);
    if (item.source !== "cohortex") assert.equal(item.commit, COMMIT.slice(0, 12), item.id);
  }
  assert.equal(items.get("openmotion:brandkit/acme").use, "apply-palette-type");
  assert.equal(items.get("openmotion:component/wipe-left").use, "adapt-code");
  assert.equal(items.get("openmotion:template/alpha").example.type, "demo");
  assert.throws(() => safeRead(root, "library/templates/catalog/motion-beta/source/assets/reference-1.webp"), /LFS pointer/);
  assert.throws(() => safeRead(root, "library/../../outside"), /Rejected path/);
  assert.equal(runCatalog(["search", "wipe", "--stage", "motion"], home).items[0].id, "openmotion:component/wipe-left");
});

test("the four catalog calls read the local copy and report a missing library as unavailable", (t) => {
  const { home } = fixtureHome(t);
  const list = runCatalog(["openmotion_list_templates"], home);
  assert.equal(list.total, 2);
  assert.ok(existsSync(list.indexPath));
  assert.equal(runCatalog(["openmotion_list_skills"], home).total, 1);
  const alpha = runCatalog(["openmotion_get_template", "motion-alpha"], home);
  assert.equal(alpha.motionDocument.content, "Ease out, 400 ms.\n");
  assert.equal(alpha.version.commit, COMMIT);
  assert.equal(runCatalog(["openmotion_get_skill", "good-skill"], home).license, "MIT");
  assert.throws(() => runCatalog(["openmotion_get_skill", "closed-skill"], home), /excluded/);
  assert.throws(() => runCatalog(["openmotion_get_template", "good-skill"], home), /Not a template ID/);
  assert.equal(runCatalog(["reference", "openmotion:design-system/mono"], home).document, "Use one typeface.\n");

  const empty = mkdtempSync(join(tmpdir(), "cohortex-wizard-empty-"));
  t.after(() => rmSync(empty, { recursive: true, force: true }));
  assert.equal(runCatalog(["status"], empty).available, false);
  put(empty, ".cohortex/libraries/openmotion.json", { path: join(empty, "partial"), commit: COMMIT });
  assert.equal(runCatalog(["search", "x"], empty).available, false);
});

test("a launch offers at most four options per stage, each from that stage, and adds the subject's identity", (t) => {
  const { items } = fixtureHome(t);
  const many = ["result-first", "failure-first", "mechanism-first", "question-first"].map((id) => ({ id: `cohortex:technique/${id}` }));
  assert.doesNotThrow(() => validateLaunch(launchFor({ stages: { story: { options: many } } }), items));
  assert.throws(() => validateLaunch(launchFor({ stages: { story: { options: [...many, { id: "openmotion:skill/good-skill" }] } } }), items), /more than 4/);
  assert.throws(() => validateLaunch(launchFor({ stages: { story: { options: [{ id: "openmotion:component/wipe-left" }] } } }), items), /does not belong to story/);
  assert.throws(() => validateLaunch(launchFor({ stages: { story: { options: [{ id: "openmotion:skill/closed-skill" }] } } }), items), /Unknown option/);

  const identity = { stage: "visual", field: "identity", value: "navy and Inter from the app header", source: "subject", from: "app/header.css" };
  const unavailable = { stage: "audio", field: "voice", source: "unavailable", from: "memory store unreachable" };
  const remembered = { stage: "audio", field: "narration", value: "Steady explainer", source: "remembered", from: "project notes" };
  const withIdentity = new Map(items).set("cohortex:option/identity-derived", identityOption(identity));
  const launch = validateLaunch(launchFor({ context: { ...launchFor().context, preferences: [identity, unavailable, remembered] } }), withIdentity);
  const visual = launch.stages.visual.options;
  assert.equal(visual.at(-1).id, "cohortex:option/identity-derived");
  assert.equal(visual.at(-1).recommended, false);
  assert.equal(launch.context.preferences[1].value, null);

  const state = initialState(launch, "hash");
  assert.deepEqual(state.stages.audio.unavailable, ["voice"]);
  assert.equal(state.stages.audio.fields.voice, undefined);
  assert.deepEqual(state.stages.audio.fields.narration, { source: "remembered", value: "Steady explainer" });
  assert.deepEqual(state.stages.visual.choices, []);
});

test("conflicting choices, foreign items and unknown sources are refused", (t) => {
  const { items } = fixtureHome(t);
  const launch = validateLaunch(launchFor(), items);
  const base = { launch: "hash", stages: {} };
  assert.throws(() => validateState({ ...base, stages: { audio: { fields: {
    voice: { source: "user", id: "cohortex:option/voice-none" }, narration: { source: "user", id: "cohortex:option/narration-steady" } } } } },
  launch, items, rules), /cannot be combined/);
  assert.throws(() => validateState({ ...base, stages: { motion: { choices: ["openmotion:template/alpha"] },
    delivery: { fields: { format: { source: "user", id: "cohortex:option/format-portrait" } } } } }, launch, items, rules), /cannot be combined/);
  assert.throws(() => validateState({ ...base, stages: { story: { choices: ["openmotion:brandkit/acme"] } } }, launch, items, rules), /not an option for story/);
  assert.throws(() => validateState({ ...base, stages: { story: { source: "agent" } } }, launch, items, rules), /Unknown source/);
  assert.doesNotThrow(() => validateState({ ...base, stages: { motion: { choices: ["openmotion:template/alpha"] },
    delivery: { fields: { format: { source: "user", id: "cohortex:option/format-landscape" } } } } }, launch, items, rules));
});

test("the brief keeps each decision's source, lists chosen references and carries settled stages unchanged", (t) => {
  const { items } = fixtureHome(t);
  const launch = validateLaunch(launchFor(), items);
  const state = validateState({ launch: "hash", stages: {
    story: { source: "user", choices: ["cohortex:technique/result-first"] },
    visual: { source: "user", choices: ["openmotion:brandkit/acme"], custom: "Keep it quiet" },
    evidence: { source: "delegated" },
    motion: { source: "user", choices: ["openmotion:template/alpha", "openmotion:component/wipe-left", "openmotion:component/dual-wipe"] },
    audio: { fields: { voice: { source: "remembered", id: "cohortex:option/voice-remembered" },
      music: { source: "user", id: "cohortex:option/music-supplied", measured: { path: "/m/bed.wav", seconds: 61.2, lufs: -18, truePeak: -2 } } } },
    delivery: { fields: { duration: { source: "user", id: "cohortex:option/duration-60" }, format: { source: "user", id: "cohortex:option/format-landscape" } } },
  } }, launch, items, rules);
  const library = { repository: "https://github.com/nexu-io/openmotion", commit: COMMIT, manifest: { catalogVersion: "0.9.7" } };
  const { brief } = compileBrief(launch, state, items, { library });
  assert.equal(brief.contract, "cohortex.creative-brief/1");
  assert.equal(brief.revision, 1);
  assert.deepEqual(brief.decisions.story, { source: "user", choices: [{ id: "cohortex:technique/result-first", recommended: true }] });
  assert.deepEqual(brief.decisions.evidence, { source: "delegated" });
  assert.equal(brief.decisions.audio.voice.source, "remembered");
  assert.equal(brief.decisions.audio.mix.source, "delegated");
  assert.equal(brief.decisions.audio.music.measured.seconds, 61.2);
  const references = Object.fromEntries(brief.references.map((entry) => [entry.id, entry]));
  assert.equal(references["openmotion:brandkit/acme"].use, "apply-palette-type");
  assert.equal(references["openmotion:template/alpha"].version, `0.9.7@${COMMIT.slice(0, 12)}`);
  assert.equal(references["openmotion:component/wipe-left"].license, "Apache-2.0");
  assert.equal(references["openmotion:component/dual-wipe"].license, "Apache-2.0 AND MIT");
  assert.ok(brief.summary.every((line) => line.text && line.source), JSON.stringify(brief.summary));
  assert.throws(() => compileBrief(launch, { stages: { ...state.stages, story: {} } }, items), /Still undecided: story/);

  // Reopen only Motion: every other stage is settled from the previous brief and comes back unchanged.
  const reopen = launchFor({ previous: "dry-run.brief.json", stages: Object.fromEntries(["story", "visual", "evidence", "audio", "delivery"]
    .map((stage) => [stage, { status: "settled", source: brief.decisions[stage].source, decision: brief.decisions[stage] }])) });
  const reopened = validateLaunch(reopen, items);
  const next = validateState({ launch: "hash2", stages: { ...Object.fromEntries(["story", "visual", "evidence", "audio", "delivery"]
    .map((stage) => [stage, { settled: true }])), motion: { source: "user", choices: ["openmotion:template/alpha"] } } }, reopened, items, rules);
  const second = compileBrief(reopened, next, items, { previous: brief, library }).brief;
  assert.equal(second.revision, 2);
  for (const stage of ["story", "visual", "evidence", "audio", "delivery"]) assert.deepEqual(second.decisions[stage], brief.decisions[stage], stage);
  assert.deepEqual(second.decisions.motion.choices, [{ id: "openmotion:template/alpha" }]);
});

function call(port, path, { host = `127.0.0.1:${port}`, method = "GET", body, cookie } = {}) {
  return new Promise((done, fail) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers: { host, ...(cookie ? { cookie } : {}),
      ...(body ? { "content-type": "application/json" } : {}) } }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => done({ status: res.statusCode, headers: res.headers, json: JSON.parse(Buffer.concat(chunks).toString("utf8") || "null") }));
    });
    req.on("error", fail);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}

test("the server refuses a missing token or a foreign host, keeps state across a restart and writes the brief once", async (t) => {
  const { home } = fixtureHome(t);
  const dir = mkdtempSync(join(tmpdir(), "cohortex-wizard-film-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const launchPath = join(dir, "dry-run.launch.json");
  writeFileSync(launchPath, JSON.stringify(launchFor({ stages: { ...launchFor().stages,
    visual: { status: "settled", value: "House style", source: "request" }, evidence: { status: "settled", value: "Terminal", source: "request" },
    motion: { status: "settled", value: "Calm", source: "request" }, audio: { status: "settled", value: "No audio", source: "request" },
    delivery: { status: "settled", value: "60 s landscape", source: "request" } } })));
  let completed = null;
  const first = await startWizard({ launch: launchPath, home, onComplete: (result) => { completed = result; } });
  const { port, token } = first;
  assert.match(first.url, new RegExp(`^http://127\\.0\\.0\\.1:${port}/\\?token=`));
  assert.equal((await call(port, "/api/session")).status, 403);
  assert.equal((await call(port, "/api/session?token=wrong")).status, 403);
  assert.equal((await call(port, `/api/session?token=${token}`, { host: `evil.example:${port}` })).status, 421);
  const session = await call(port, `/api/session?token=${token}`);
  assert.equal(session.status, 200);
  const cookie = session.headers["set-cookie"][0].split(";")[0];
  const state = { ...session.json.state, step: 1, stages: { ...session.json.state.stages, story: { source: "user", choices: ["cohortex:technique/question-first"] } } };
  assert.equal((await call(port, "/api/state", { method: "PUT", body: state, cookie })).status, 200);
  await first.close();

  const second = await startWizard({ launch: launchPath, home, onComplete: (result) => { completed = result; } });
  t.after(() => second.close());
  const resumed = await call(second.port, `/api/session?token=${second.token}`);
  assert.deepEqual(resumed.json.state.stages.story.choices, ["cohortex:technique/question-first"]);
  const cookie2 = resumed.headers["set-cookie"][0].split(";")[0];
  const done = await call(second.port, "/api/complete", { method: "POST", body: {}, cookie: cookie2 });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.equal(completed.revision, 1);
  const brief = JSON.parse(readFileSync(join(dir, "dry-run.brief.json"), "utf8"));
  assert.deepEqual(brief.decisions.story.choices, [{ id: "cohortex:technique/question-first" }]);
  assert.equal(brief.decisions.visual.source, "request");
  assert.equal((await call(second.port, "/api/complete", { method: "POST", body: {}, cookie: cookie2 })).status, 409);
});

test("a supplied track is measured for length, loudness and true peak", { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 && "ffmpeg is not installed" }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "cohortex-wizard-track-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const track = join(dir, "bed.wav");
  assert.equal(spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-af", "volume=-12dB", track]).status, 0);
  const measured = await measureTrack(track);
  assert.ok(Math.abs(measured.seconds - 3) < 0.1, JSON.stringify(measured));
  assert.ok(Number.isFinite(measured.lufs) && measured.lufs < -10, JSON.stringify(measured));
  assert.ok(Number.isFinite(measured.truePeak) && measured.truePeak < 0, JSON.stringify(measured));
  await assert.rejects(measureTrack("relative.wav"), /full path/);
  await assert.rejects(measureTrack(join(dir, "notes.txt")), /audio file/);
});

test("the installer copies exactly the shipped wizard files", async (t) => {
  const { installWizard } = await import("../lib/publish.js");
  const home = mkdtempSync(join(tmpdir(), "cohortex-wizard-install-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  put(home, ".cohortex/creative-wizard/stale.mjs", "old");
  const server = installWizard(home);
  const target = dirname(server);
  assert.ok(existsSync(server));
  assert.ok(existsSync(join(target, "catalog.mjs")));
  assert.ok(existsSync(join(target, "data", "classification.json")));
  assert.ok(!existsSync(join(target, "stale.mjs")));
  assert.ok(!existsSync(join(target, "web")));
  assert.ok(JSON.parse(readFileSync(join(target, "version.json"), "utf8")).version);
});
