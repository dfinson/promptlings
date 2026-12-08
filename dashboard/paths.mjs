import { homedir } from "node:os";
import { join } from "node:path";

export function foremanBase(home = homedir()) {
  return join(home, ".cohortex", "foreman");
}
