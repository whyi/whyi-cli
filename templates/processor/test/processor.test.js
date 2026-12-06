import assert from "node:assert/strict";
import test from "node:test";
import { processText } from "../src/processor.js";

test("trims text", () => {
  assert.equal(processText("  hello  "), "hello");
});
