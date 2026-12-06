import assert from "node:assert/strict";
import test from "node:test";
import { greet } from "../src/index.js";

test("greets a name", () => {
  assert.equal(greet("whyi"), "Hello, whyi!");
});
