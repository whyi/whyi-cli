import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

test("CLI greets the requested name", () => {
  const result = spawnSync(process.execPath, ["src/cli.mjs", "whyi"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "Hello, whyi!");
});
