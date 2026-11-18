import assert from "node:assert/strict";
import test from "node:test";

import { getMidtransMode } from "./midtrans-mode.ts";

test("identifies Sandbox and production from server-side key prefixes", () => {
  assert.equal(getMidtransMode("SB-Mid-server-test"), "sandbox");
  assert.equal(getMidtransMode("Mid-server-test"), "production");
  assert.equal(getMidtransMode(undefined), null);
  assert.equal(getMidtransMode("invalid"), null);
});
