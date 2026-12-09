// Reads the pinned OpenMotion creative library and the Cohortex classification. The installer builds the indexes with
// this module, the wizard serves from it and the agent calls it through catalog.mjs, so all three apply the same rules:
// IDs must match upstream's patterns, paths cannot leave the library, and items without a permissive license are absent.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export const TEMPLATE_ID = /^motion-[a-z0-9][a-z0-9-]{0,80}$/;
export const SKILL_ID = /^[a-z0-9][a-z0-9-]{0,99}$/;
export const ITEM_ID = /^(openmotion|cohortex):(template|skill|brandkit|design-system|component|technique|option)\/[a-z0-9][a-z0-9-]{0,99}$/;
export const PERMISSIVE = new Set(["Apache-2.0", "MIT", "BSD-2-Clause", "BSD-3-Clause", "ISC", "0BSD", "CC0-1.0", "CC-BY-4.0"]);
// A license or an SPDX AND expression qualifies only when every part is permissive. OR, WITH and parentheses do not.
export const isPermissive = (license) => typeof license === "string"
  && license.split(" AND ").every((part) => PERMISSIVE.has(part.trim()));
export const STAGES = ["story", "visual", "evidence", "motion", "audio", "delivery"];
export const MAX_READ = 1024 * 1024;

const here = dirname(fileURLToPath(import.meta.url));
export const classificationPath = join(here, "data", "classification.json");
export const pointerPath = (home = homedir()) => join(home, ".cohortex", "libraries", "openmotion.json");

const LFS = /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([a-f0-9]{64})\nsize ([1-9][0-9]*)\n$/;
export const isLfsPointer = (buffer) => buffer.length <= 1024 && LFS.test(buffer.toString("utf8"));

// Resolves a library-relative path to a regular file inside the root, or throws. Rejects backslashes, control
// characters, colons, absolute paths, empty or dot segments, links that resolve elsewhere and files over the limit.
export function safePath(root, rel, { maxBytes = MAX_READ } = {}) {
  if (typeof rel !== "string" || !rel || /[\\\x00-\x1f:]/.test(rel) || isAbsolute(rel) || rel.startsWith("/")) {
    throw new Error(`Rejected path: ${JSON.stringify(rel)}`);
  }
  if (rel.split("/").some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`Rejected path: ${JSON.stringify(rel)}`);
  }
  const base = realpathSync(root);
  const target = join(base, ...rel.split("/"));
  let real;
  try { real = realpathSync(target); } catch { throw new Error(`Not found: ${rel}`); }
  if (real !== target) throw new Error(`Rejected path: ${rel} resolves outside the library`);
  const stat = lstatSync(real);
  if (!stat.isFile()) throw new Error(`Not a file: ${rel}`);
  if (stat.size > maxBytes) throw new Error(`Too large: ${rel}`);
  return real;
}

export function safeRead(root, rel, options) {
  const buffer = readFileSync(safePath(root, rel, options));
  if (isLfsPointer(buffer)) throw new Error(`Unavailable: ${rel} is a Git LFS pointer`);
  return buffer;
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const display = (text) => String(text ?? "").replaceAll(" \u2014 ", ": ").replaceAll("\u2014", ",").trim();
const words = (text) => String(text ?? "").split(/[,\uFF0C\u3001;\uFF1B/]+/).map((part) => part.trim().toLowerCase()).filter(Boolean);

export function loadClassification(path = classificationPath) {
  return readJson(path);
}

// The installed library location, written by the installer once a verified copy is in place.
export function libraryInfo(home = homedir()) {
  const pointer = pointerPath(home);
  if (!existsSync(pointer)) return { available: false, reason: "The OpenMotion library is not installed. Run the Cohortex installer with the Technical Demo agent." };
  const info = readJson(pointer);
  const manifest = join(info.path, ".cohortex", "manifest.json");
  if (!existsSync(manifest)) return { available: false, reason: `The OpenMotion library at ${info.path} is incomplete. Rerun the Cohortex installer.` };
  return { available: true, ...info, manifest: readJson(manifest) };
}

function text(root, rel) {
  try { return safeRead(root, rel).toString("utf8"); } catch { return null; }
}

function frontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(source ?? "");
  if (!match) return {};
  const out = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const field = /^([a-zA-Z_-]+):\s*(.*)$/.exec(lines[i]);
    if (!field) continue;
    let value = field[2].trim();
    if ([">-", ">", "|", "|-"].includes(value)) {
      const block = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) block.push(lines[++i].trim());
      value = block.join(" ");
    }
    out[field[1]] = value.replace(/^['"]|['"]$/g, "");
  }
  return out;
}

// Parses the skill cards upstream keeps in studio/src/motion/skillCatalog.ts, one object literal per line.
export function parseSkillCards(source) {
  const cards = new Map();
  for (const line of String(source ?? "").split(/\r?\n/)) {
    if (!/^\s*\{\s*id:\s*'/.test(line)) continue;
    const head = line.split(/\bcover:/)[0];
    const card = {};
    for (const match of head.matchAll(/\b(id|title|useWhen|repository|license|category|tagline|name|output):\s*'((?:\\.|[^'\\])*)'/g)) {
      card[match[1]] ??= match[2].replace(/\\(.)/g, "$1");
    }
    if (card.id) cards.set(card.id, card);
  }
  return cards;
}

function templateRecord(root, id) {
  const raw = text(root, `library/templates/catalog/${id}/template.json`);
  if (!raw) return null;
  const data = JSON.parse(raw);
  const entry = data.entry ?? {};
  const original = data.locales?.en?.original ?? entry.original ?? {};
  const dir = `library/templates/catalog/${id}`;
  const demo = existsSync(join(root, ...dir.split("/"), "source", "demos", "sequence.html")) ? `${dir}/source/demos/sequence.html` : null;
  const still = ["webp", "jpg", "png"].map((ext) => `${dir}/source/assets/reference-1.${ext}`)
    .find((rel) => existsSync(join(root, ...rel.split("/")))) ?? null;
  const tags = [...new Set([...words(original.visualPresentation), ...words(original.promotionalUseCases)])];
  return {
    templateId: id,
    name: display(original.templateName) || id,
    summary: display(original.summary),
    style: display(original.styleDescription),
    category: words(original.visualPresentation)[0] ?? "template",
    tags,
    duration: Number.parseFloat(original.durationSeconds) || null,
    width: entry.width ?? null,
    height: entry.height ?? null,
    kind: "prism",
    demo,
    still,
    localSource: { directory: dir },
  };
}

// Builds every record the wizard and the four catalog calls read. Skills and components whose license is unknown or not
// permissive, and skill cards without a local directory, are left out and listed in the manifest.
export function readLibrary(root, classification = loadClassification()) {
  const catalog = readJson(join(root, "library", "templates", "catalog", "catalog.json"));
  const version = catalog.publication?.version ?? null;
  const templates = [];
  for (const id of catalog.templateIds ?? []) {
    if (!TEMPLATE_ID.test(id)) continue;
    const record = templateRecord(root, id);
    if (record) templates.push(record);
  }

  const cards = parseSkillCards(text(root, "studio/src/motion/skillCatalog.ts"));
  const skills = [];
  const excluded = [];
  const skillsDir = join(root, "library", "skills");
  for (const dir of existsSync(skillsDir) ? readdirSync(skillsDir).sort() : []) {
    if (!SKILL_ID.test(dir) || !existsSync(join(skillsDir, dir, "SKILL.md"))) continue;
    const meta = frontmatter(text(root, `library/skills/${dir}/SKILL.md`));
    const card = cards.get(dir);
    const fallback = classification.uncardedSkills?.[dir];
    const license = card ? card.license : (fallback?.license ?? null);
    if (!isPermissive(license)) { excluded.push({ id: `openmotion:skill/${dir}`, license: license ?? "unknown" }); continue; }
    skills.push({
      skillId: dir,
      title: display(card?.title ?? meta.name ?? dir),
      description: display(card?.useWhen ?? meta.description ?? "").replace(/^OpenMotion:\s*/, ""),
      output: display(card?.output ?? ""),
      category: card?.category ?? fallback?.category ?? "Other",
      tags: words(`${card?.category ?? fallback?.category ?? ""},${card?.tagline ?? ""}`),
      repository: card?.repository || undefined,
      license,
      localSource: { directory: `library/skills/${dir}` },
    });
  }
  for (const card of cards.values()) {
    if (!existsSync(join(skillsDir, card.id, "SKILL.md"))) excluded.push({ id: `openmotion:skill/${card.id}`, license: card.license ?? "unknown", reason: "no local directory" });
  }

  const brandkits = (readJson(join(root, "library", "brand-kits", "catalog.json")).entries ?? []).map((entry) => ({
    id: entry.id, name: display(entry.name), category: entry.category, description: display(entry.description),
    tags: (entry.tags ?? []).map((tag) => String(tag).toLowerCase()),
    style: entry.sample?.style ?? {}, palette: entry.sample?.colors ?? [],
  }));
  const systems = (readJson(join(root, "library", "design", "systems", "catalog.json")).systems ?? []).map((entry) => ({
    id: entry.id, name: display(entry.title), category: entry.category, description: display(entry.description),
    tags: [String(entry.category ?? "").toLowerCase()].filter(Boolean), swatches: entry.swatches ?? [],
  }));
  const registry = readJson(join(root, "library", "components", "registry", "catalog.json"));
  // A registry item without its own license falls under OpenMotion's root Apache-2.0 license.
  const components = [];
  for (const item of registry.items ?? []) {
    const license = item.license ?? "Apache-2.0";
    if (!isPermissive(license)) { excluded.push({ id: `openmotion:component/${item.name}`, license }); continue; }
    components.push({
      id: item.name, name: display(item.title ?? item.name), type: item.type, description: display(item.description),
      tags: (item.tags ?? []).map((tag) => String(tag).toLowerCase()), duration: item.duration ?? null, license,
    });
  }
  return { version, templates, skills, brandkits, systems, components, componentRevision: registry.revision ?? null, excluded };
}

const stagesFor = (tags, map) => STAGES.filter((stage) => (map[stage] ?? []).some((tag) => tags.includes(tag)));

// One flat list of wizard items across every source, each carrying its stage mapping, source identity, version,
// reference, license, the use it allows and its example.
export function buildItems(library, commit, classification = loadClassification()) {
  const items = [];
  const short = commit ? commit.slice(0, 12) : null;
  const om = (kind, id) => `openmotion:${kind}/${id}`;
  for (const t of library.templates) {
    const stages = new Set(["motion", "visual", ...stagesFor(t.tags, classification.templateTags ?? {})]);
    items.push({
      id: om("template", t.templateId.replace(/^motion-/, "")), sourceId: t.templateId, source: "openmotion", kind: "template",
      name: t.name, description: t.summary || t.style, category: t.category, tags: t.tags, stages: [...stages],
      version: library.version, commit: short, license: "Apache-2.0", use: "follow-design-document", reference: t.localSource.directory,
      example: t.demo ? { type: "demo", path: t.demo, still: t.still } : t.still ? { type: "still", path: t.still } : null,
      format: t.width && t.height ? (t.width > t.height ? "landscape" : t.width < t.height ? "portrait" : "square") : null,
    });
  }
  for (const s of library.skills) {
    items.push({
      id: om("skill", s.skillId), sourceId: s.skillId, source: "openmotion", kind: "skill", name: s.title, description: s.description,
      detail: s.output, category: s.category, tags: s.tags, stages: classification.skillCategories?.[s.category] ?? [],
      version: library.version, commit: short, license: s.license, use: "follow-design-document", reference: s.localSource.directory,
      repository: s.repository, example: null,
    });
  }
  for (const k of library.brandkits) {
    items.push({
      id: om("brandkit", k.id), sourceId: k.id, source: "openmotion", kind: "brandkit", name: k.name, description: k.description,
      category: k.category, tags: k.tags, stages: ["visual"], version: library.version, commit: short, license: "Apache-2.0",
      use: "apply-palette-type", reference: "library/brand-kits/catalog.json", example: { type: "palette", style: k.style, palette: k.palette },
    });
  }
  for (const d of library.systems) {
    items.push({
      id: om("design-system", d.id), sourceId: d.id, source: "openmotion", kind: "design-system", name: d.name, description: d.description,
      category: d.category, tags: d.tags, stages: ["visual"], version: library.version, commit: short, license: "Apache-2.0",
      use: "follow-design-document", reference: `library/design/systems/${d.id}`, example: { type: "swatches", swatches: d.swatches },
    });
  }
  for (const c of library.components) {
    items.push({
      id: om("component", c.id), sourceId: c.id, source: "hyperframes-registry", kind: "component", name: c.name,
      description: c.description, category: c.type, tags: c.tags, stages: stagesFor(c.tags, classification.componentTags ?? {}),
      version: library.componentRevision, commit: short, license: c.license, use: "adapt-code",
      reference: "library/components/registry/catalog.json", example: null,
    });
  }
  for (const entry of classification.cohortex ?? []) {
    if (isPermissive(entry.license)) items.push({ source: "cohortex", version: classification.version, commit: null, ...entry });
  }
  for (const item of items) item.conflicts = conflictSides(item, classification.conflicts ?? []);
  return items.filter((item) => ITEM_ID.test(item.id) && isPermissive(item.license));
}

const sideMatches = (item, side) => Boolean(side.tags?.some((tag) => item.tags?.includes(tag))
  || side.ids?.includes(item.id) || (item.format && side.formats?.includes(item.format)));

// Each conflict rule has two or more sides; an item records the sides it is on, as [{rule, side}].
export function conflictSides(item, rules) {
  const out = [];
  for (const rule of rules) (rule.sides ?? []).forEach((side, index) => { if (sideMatches(item, side)) out.push({ rule: rule.name, side: index }); });
  return out;
}

// Returns the reason a and b cannot be combined, or null. Two items conflict when they sit on different sides of one rule.
export function conflictBetween(a, b, rules) {
  for (const x of a.conflicts ?? []) {
    if ((b.conflicts ?? []).some((y) => y.rule === x.rule && y.side !== x.side)) return rules.find((rule) => rule.name === x.rule)?.reason ?? x.rule;
  }
  return null;
}

const jsonl = (rows) => rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : "");

// Writes the JSONL indexes and manifest under <root>/.cohortex and returns the manifest.
export function writeIndexes(root, commit, classification = loadClassification()) {
  const library = readLibrary(root, classification);
  const items = buildItems(library, commit, classification);
  const out = join(root, ".cohortex");
  mkdirSync(out, { recursive: true });
  const templateRows = library.templates.map(({ templateId, name, summary, category, tags, duration, kind, localSource }) =>
    ({ templateId, name, summary, category, tags, duration, kind, localSource }));
  const skillRows = library.skills.map(({ skillId, title, description, tags, repository, license, localSource }) =>
    ({ skillId, title, description, tags, repository, license, localSource }));
  const write = (name, body) => { const path = join(out, name); writeFileSync(`${path}.tmp`, body); renameSync(`${path}.tmp`, path); };
  write("templates.jsonl", jsonl(templateRows));
  write("skills.jsonl", jsonl(skillRows));
  write("items.jsonl", jsonl(items));
  const counts = { templates: templateRows.length, skills: skillRows.length, brandkits: library.brandkits.length,
    designSystems: library.systems.length, components: library.components.length, items: items.length };
  const manifest = { schema: "cohortex.openmotion-library/1", commit, catalogVersion: library.version,
    skillVersion: commit ? commit.slice(0, 12) : null, counts, excluded: library.excluded };
  write("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function readItems(root) {
  return readFileSync(join(root, ".cohortex", "items.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
}

// Case-insensitive search over name, description, category and tags; every term must match.
export function searchItems(items, { query = "", stage, kind, limit = 60, offset = 0 } = {}) {
  if (typeof query !== "string" || query.length > 200) throw new Error("Invalid query");
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = items.filter((item) => (!stage || item.stages?.includes(stage)) && (!kind || item.kind === kind)
    && terms.every((term) => `${item.name} ${item.description} ${item.category ?? ""} ${(item.tags ?? []).join(" ")}`.toLowerCase().includes(term)));
  const size = Math.max(1, Math.min(Number(limit) || 60, 200));
  const start = Math.max(0, Number(offset) || 0);
  return { total: matches.length, items: matches.slice(start, start + size) };
}

const indexPath = (root, name) => join(root, ".cohortex", name);

function requireLibrary(home) {
  const info = libraryInfo(home);
  if (!info.available) throw new Error(info.reason);
  return info;
}

function inventory(root, directory) {
  const out = [];
  const walk = (rel) => {
    for (const entry of readdirSync(join(root, ...rel.split("/")), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile()) out.push(child.slice(directory.length + 1));
    }
  };
  walk(directory);
  return out.sort();
}

// The four catalog calls. They mirror the shapes of upstream's openmotion_* MCP tools, read only the local copy and
// never need OpenMotion's editing backend.
export function listTemplates(home = homedir()) {
  const info = requireLibrary(home);
  return { indexPath: indexPath(info.path, "templates.jsonl"), total: info.manifest.counts.templates,
    catalogVersion: info.manifest.catalogVersion, source: { repository: info.repository, commit: info.commit } };
}

export function listSkills(home = homedir()) {
  const info = requireLibrary(home);
  return { indexPath: indexPath(info.path, "skills.jsonl"), total: info.manifest.counts.skills,
    skillVersion: info.manifest.skillVersion, source: { repository: info.repository, commit: info.commit } };
}

export function getTemplate(templateId, home = homedir()) {
  if (typeof templateId !== "string" || !TEMPLATE_ID.test(templateId)) {
    throw new Error(`Not a template ID: ${JSON.stringify(templateId)}. Skills are read with openmotion_get_skill.`);
  }
  const info = requireLibrary(home);
  const directory = `library/templates/catalog/${templateId}`;
  const record = templateRecord(info.path, templateId);
  if (!record) throw new Error(`Unknown template: ${templateId}`);
  const motionPath = `${directory}/source/motion.md`;
  const motion = text(info.path, motionPath);
  return {
    metadata: record, version: { catalogVersion: info.manifest.catalogVersion, commit: info.commit },
    files: inventory(info.path, directory), instructions: safeRead(info.path, `${directory}/TEMPLATE.md`).toString("utf8"),
    motionDocument: motion === null ? null : { path: motionPath, content: motion },
    license: "Apache-2.0", use: "follow-design-document", localSource: { directory: join(info.path, ...directory.split("/")) },
  };
}

export function getSkill(skillId, home = homedir()) {
  if (typeof skillId !== "string" || !SKILL_ID.test(skillId) || TEMPLATE_ID.test(skillId)) {
    throw new Error(`Not a skill ID: ${JSON.stringify(skillId)}. Templates are read with openmotion_get_template.`);
  }
  const info = requireLibrary(home);
  const listed = readFileSync(indexPath(info.path, "skills.jsonl"), "utf8").split("\n").filter(Boolean)
    .map((line) => JSON.parse(line)).find((row) => row.skillId === skillId);
  if (!listed) throw new Error(`Unknown or excluded skill: ${skillId}`);
  const directory = `library/skills/${skillId}`;
  const instructions = safeRead(info.path, `${directory}/SKILL.md`).toString("utf8");
  return {
    metadata: listed, version: { skillVersion: info.manifest.skillVersion, commit: info.commit }, instructions,
    motionDocument: { path: `${directory}/SKILL.md`, content: instructions }, files: inventory(info.path, directory),
    license: listed.license, use: "follow-design-document", localSource: { directory: join(info.path, ...directory.split("/")) },
  };
}

// Detailed guidance for one chosen wizard item, read only after the user selects it.
export function getItemReference(item, home = homedir()) {
  if (item.kind === "template") return getTemplate(item.sourceId, home);
  if (item.kind === "skill") return getSkill(item.sourceId, home);
  const info = requireLibrary(home);
  if (item.kind === "design-system") {
    return { id: item.id, license: item.license, use: item.use, document: text(info.path, `${item.reference}/DESIGN.md`), tokens: text(info.path, `${item.reference}/tokens.css`) };
  }
  return { id: item.id, license: item.license, use: item.use, reference: item.reference, example: item.example };
}
