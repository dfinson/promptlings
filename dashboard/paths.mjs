import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// Cohortex was published as Promptlings. Until the installer migrates ~/.promptlings, keep using its state.
export function foremanBase(home = homedir()) {
  const legacy = join(home, ".promptlings", "foreman");
  return !existsSync(join(home, ".cohortex")) && existsSync(legacy) ? legacy : join(home, ".cohortex", "foreman");
}
