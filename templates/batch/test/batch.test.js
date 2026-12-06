import assert from "node:assert/strict";
import test from "node:test";
import { runBatch } from "../src/batch.js";

test("cleans batch items", () => {
  assert.deepEqual(runBatch([" one ", "", "two"]), ["one", "two"]);
});
