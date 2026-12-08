// Criterion: every dashboard control has a label, an icon-only control has a tooltip, and no text starts with an exclamation mark.
// Labelled controls carry a tooltip only when a term in them needs explaining, so their tooltips are not required.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = fileURLToPath(new URL("../dashboard/web/src/", import.meta.url));
const CONTROLS = new Set(["Button", "button", "select", "input", "a", "Segmented"]);

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return d.name === "ui" ? [] : files(p);
    return p.endsWith(".tsx") ? [p] : [];
  });
}

// The end of a JSX opening tag, skipping `>` inside attribute expressions and strings.
function tagEnd(src, i) {
  let depth = 0;
  let quote = null;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "{") depth++;
    else if (ch === "}") depth--;
    else if (ch === ">" && depth === 0) return i;
  }
  return -1;
}

function scan(src) {
  const found = [];
  const stack = [];
  const re = /<(\/?)([A-Za-z][\w.]*)/g;
  let m;
  while ((m = re.exec(src))) {
    const [, closing, name] = m;
    const before = src[m.index - 1];
    if (!closing && before && /[\w)\]]/.test(before)) continue; // a generic or comparison, not JSX
    if (closing) {
      const at = stack.map((x) => x.name).lastIndexOf(name);
      if (at >= 0) {
        const [open] = stack.splice(at);
        if (open.control) open.control.inner = src.slice(open.end + 1, m.index);
      }
      continue;
    }
    const end = tagEnd(src, m.index);
    if (end < 0) continue;
    const attrs = src.slice(m.index + name.length + 1, end);
    const self = attrs.trimEnd().endsWith("/");
    const has = (a) => new RegExp(`(^|\\s)${a}=`).test(attrs);
    const flag = (a) => new RegExp(`(^|\\s)${a}(?=[\\s/=]|$)`).test(attrs);
    const covered = stack.some((x) => x.name === "Tip" || (x.name === "Button" && x.asChildTip));
    let control = null;
    const isControl = CONTROLS.has(name)
      && !(name === "input" && !/type="checkbox"/.test(attrs))
      && !(name === "a" && !has("href"));
    if (isControl) {
      control = { name, line: src.slice(0, m.index).split("\n").length, tip: covered || has("tip") || has("title"), aria: has("aria-label"), self, inner: "" };
      found.push(control);
    }
    if (!self) stack.push({ name, end, control, asChildTip: name === "Button" && flag("asChild") && has("tip") });
    re.lastIndex = end + 1;
  }
  return found;
}

const labelled = (c) => c.aria || c.name === "Segmented" || c.name === "select" || /[A-Za-z{]/.test(c.inner.replace(/<[^>]*>/g, ""));

const iconOnly = (c) => !c.self && !/[A-Za-z{]/.test(c.inner.replace(/<[^>]*>/g, "")) && c.name !== "Segmented" && c.name !== "select";

test("every dashboard control has a label, and every icon-only control a tooltip", () => {
  const missing = [];
  for (const f of files(SRC)) {
    for (const c of scan(readFileSync(f, "utf8"))) {
      const where = `${relative(SRC, f)}:${c.line} <${c.name}>`;
      if (iconOnly(c) && !c.tip) missing.push(`${where} is icon-only and has no tooltip`);
      if (!labelled(c)) missing.push(`${where} has no label`);
    }
  }
  assert.deepEqual(missing, []);
});

test("the scan finds a control without a tooltip and accepts one wrapped in Tip", () => {
  const bare = scan('<div><Button variant="outline" onClick={() => go()}>Open</Button></div>');
  assert.equal(bare.length, 1);
  assert.equal(bare[0].tip, false);
  const wrapped = scan('<Tip content="Opens it"><button type="button" onClick={() => go(a > b)}>Open</button></Tip>');
  assert.equal(wrapped[0].tip, true);
  assert.equal(labelled(wrapped[0]), true);
  const linked = scan('<Button variant="outline" asChild tip="Opens it"><a href={u}>Open</a></Button>');
  assert.equal(linked.find((x) => x.name === "a").tip, true);
  const icon = scan('<Button tip="Closes it" onClick={close}><X aria-hidden /></Button>');
  assert.equal(labelled(icon[0]), false);
});

test("no dashboard text starts with an exclamation mark", () => {
  const bad = [];
  for (const f of files(SRC)) {
    readFileSync(f, "utf8").split("\n").forEach((line, i) => {
      if (/(?<![=-])>\s*!\s*[A-Za-z]/.test(line) || /["`]!\s*[A-Z]/.test(line)) bad.push(`${relative(SRC, f)}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, []);
});
