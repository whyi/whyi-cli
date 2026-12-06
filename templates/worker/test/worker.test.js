import assert from "node:assert/strict";
import test from "node:test";
import { processJob } from "../src/worker.js";

test("processes a job", () => {
  assert.deepEqual(processJob("demo"), {
    processed: true,
    job: "demo",
  });
});
