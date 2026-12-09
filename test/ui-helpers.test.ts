import { test } from "node:test";
import assert from "node:assert/strict";
import { isBackdropClick, latestOnly } from "../web/src/ui/helpers.ts";

test("a click counts as a backdrop click only if it started and ended on the dialog itself", () => {
  const dialog = {}; const input = {};
  assert.equal(isBackdropClick(dialog, dialog, dialog), true);
  assert.equal(isBackdropClick(input, dialog, dialog), false); // drag from inside the form
  assert.equal(isBackdropClick(dialog, input, dialog), false);
});

test("latestOnly drops answers to requests that were overtaken", () => {
  const latest = latestOnly();
  const first = latest.start();
  const second = latest.start();
  assert.equal(latest.isCurrent(first), false);
  assert.equal(latest.isCurrent(second), true);
});
