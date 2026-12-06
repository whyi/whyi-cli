import assert from "node:assert/strict";
import test from "node:test";
import { generateFile } from "../src/generator.js";

test("generates a heading", () => {
  assert.equal(generateFile("demo"), "# demo\n");
});
