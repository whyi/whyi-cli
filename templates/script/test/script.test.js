import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";

test("prints a greeting", () => {
  const result = spawnSync(process.execPath, ["src/script.js"], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Hello from/);
});
