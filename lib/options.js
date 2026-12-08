import { fail } from "./run.js";

export const experienceAgent = "interactive-presentation";

// CodeBurn feeds the Foreman dashboard's Spend view, so it follows the dashboard selection.
export const includesCodeburn = (options) => options.agents.includes("foreman");

export const usage = `Usage: npx cohortex [options]

Install agents, supporting tools, skills and Basic Memory.

Options:
  --agents NAME,NAME   Select agents (default: all)
  --list              List available agents
  --yes, -y           Approve the printed plan
  --dry-run           Print the plan and exit before downloads or writes
  --help, -h          Show help
  --version, -v       Show version

Storage and ports:
  --memory-backend sqlite|postgres
  --memory-port PORT
  --memory-proxy-port PORT
  --memory-postgres-port PORT`;

export function parseArgs(argv, allAgents) {
  const options = {
    agents: allAgents, yes: false, dryRun: false, memoryPort: 8000,
    list: false, help: false, version: false,
    systemPackages: true, skills: true, readside: true, memory: true, startup: true,
    playwright: true, hyperframes: true, demo: true, dashboard: true,
  };
  let selections = 0;
  const args = [...argv];
  const value = (flag) => {
    const next = args.shift();
    if (!next || next.startsWith("-")) fail(`${flag} requires a value.`);
    return next;
  };
  while (args.length) {
    const arg = args.shift();
    switch (arg) {
      case "--agents": options.agents = value(arg).split(","); selections++; break;
      case "--yes": case "-y": options.yes = true; break;
      case "--dry-run": options.dryRun = true; break;
      case "--memory-backend":
        options.memoryBackend = value(arg);
        if (!["sqlite", "postgres"].includes(options.memoryBackend)) fail("Invalid memory backend. Choose sqlite or postgres.");
        break;
      case "--memory-port":
      case "--memory-proxy-port":
      case "--memory-postgres-port": {
        const port = value(arg);
        if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535) fail("Invalid memory port.");
        options[{ "--memory-port": "memoryPort", "--memory-proxy-port": "memoryProxyPort",
          "--memory-postgres-port": "memoryPostgresPort" }[arg]] = +port;
        break;
      }
      case "--list": options.list = true; break;
      case "--help": case "-h": options.help = true; break;
      case "--version": case "-v": options.version = true; break;
      default:
        if (["install", "publish", "memory", "tools"].includes(arg)) {
          fail(`The ${arg} command was removed.\nRun npx cohortex to install Cohortex. Add --dry-run to inspect the plan.`);
        }
        fail(`Unsupported argument: ${arg}.\nRun npx cohortex to install Cohortex. Use --help for the available options.`);
    }
  }
  if (selections > 1) fail("Pass --agents once, with comma-separated agent names.");
  const unknown = options.agents.filter((name) => !allAgents.includes(name));
  if (!options.agents.length || unknown.length) fail(`Unknown agent: ${unknown.join(", ") || "(empty)"}. Use --list.`);
  options.memoryProxyPort ??= options.memoryPort + 1;
  if (options.memoryProxyPort > 65535 || options.memoryProxyPort === options.memoryPort) fail("Choose distinct valid memory and proxy ports.");
  if (options.memoryPostgresPort !== undefined && options.memoryBackend !== "postgres") {
    fail("--memory-postgres-port requires --memory-backend postgres.");
  }
  if (options.memoryBackend === "postgres") {
    options.memoryPostgresPort ??= 5433;
    if ([5432, options.memoryPort, options.memoryProxyPort].includes(options.memoryPostgresPort)) {
      fail("Choose a dedicated Postgres port distinct from 5432 and the memory ports.");
    }
  }
  options.experience = options.agents.includes(experienceAgent);
  return options;
}
