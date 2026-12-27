import assert from "node:assert/strict";
import test from "node:test";
import { createRequestGate } from "./request-gate.ts";

test("an outdated response is rejected once a newer request began", () => {
  const gate = createRequestGate();
  const first = gate.begin();
  const second = gate.begin();
  assert.equal(gate.isCurrent(first), false);
  assert.equal(gate.active, true);
  assert.equal(gate.isCurrent(second), true);
  assert.equal(gate.active, false);
});

test("cancelling invalidates the in-flight request", () => {
  const gate = createRequestGate();
  const token = gate.begin();
  gate.cancel();
  assert.equal(gate.active, false);
  assert.equal(gate.isCurrent(token), false);
});
