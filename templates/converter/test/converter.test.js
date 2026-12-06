import assert from "node:assert/strict";
import test from "node:test";
import { toUpper } from "../src/converter.js";

test("converts text to upper case", () => {
  assert.equal(toUpper("whyi"), "WHYI");
});
