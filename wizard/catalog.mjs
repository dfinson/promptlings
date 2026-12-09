#!/usr/bin/env node
// The agent's entry to the pinned creative library. Prints JSON for OpenMotion's four catalog calls under their
// upstream names, plus status, search over every wizard item and the reference for one chosen item.
//
//   node catalog.mjs status
//   node catalog.mjs openmotion_list_templates | openmotion_list_skills
//   node catalog.mjs openmotion_get_template <motion-id> | openmotion_get_skill <skill-id>
//   node catalog.mjs search [query] [--stage <stage>] [--kind <kind>] [--limit <n>] [--offset <n>]
//   node catalog.mjs reference <item-id>
import { pathToFileURL } from "node:url";
import { homedir } from "node:os";
import {
  ITEM_ID, getItemReference, getSkill, getTemplate, libraryInfo, listSkills, listTemplates, readItems, searchItems,
} from "./library.mjs";

const usage = "Usage: catalog.mjs status | openmotion_list_templates | openmotion_get_template <id> | openmotion_list_skills"
  + " | openmotion_get_skill <id> | search [query] [--stage s] [--kind k] [--limit n] [--offset n] | reference <item-id>";

function options(args) {
  const out = { terms: [] };
  for (let i = 0; i < args.length; i++) {
    const flag = /^--(stage|kind|limit|offset)$/.exec(args[i]);
    if (flag) {
      if (i + 1 >= args.length) throw new Error(`${args[i]} needs a value`);
      out[flag[1]] = args[++i];
    } else out.terms.push(args[i]);
  }
  return out;
}

export function runCatalog(argv, home = homedir()) {
  const [command, ...args] = argv;
  switch (command) {
    case "status": {
      const info = libraryInfo(home);
      if (!info.available) return info;
      return { available: true, path: info.path, repository: info.repository, commit: info.commit,
        catalogVersion: info.manifest.catalogVersion, counts: info.manifest.counts, excluded: info.manifest.excluded.length };
    }
    case "openmotion_list_templates": return listTemplates(home);
    case "openmotion_list_skills": return listSkills(home);
    case "openmotion_get_template": return getTemplate(args[0], home);
    case "openmotion_get_skill": return getSkill(args[0], home);
    case "search": {
      const info = libraryInfo(home);
      if (!info.available) return info;
      const { terms, stage, kind, limit, offset } = options(args);
      return searchItems(readItems(info.path), { query: terms.join(" "), stage, kind, limit, offset });
    }
    case "reference": {
      if (!ITEM_ID.test(args[0] ?? "")) throw new Error(`Not an item ID: ${JSON.stringify(args[0])}`);
      const info = libraryInfo(home);
      if (!info.available) return info;
      const item = readItems(info.path).find((row) => row.id === args[0]);
      if (!item) throw new Error(`Unknown item: ${args[0]}`);
      return getItemReference(item, home);
    }
    default: throw new Error(usage);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    process.stdout.write(`${JSON.stringify(runCatalog(process.argv.slice(2)), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${JSON.stringify({ error: error.message })}\n`);
    process.exitCode = 1;
  }
}
