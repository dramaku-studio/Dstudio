import test from "node:test";
import assert from "node:assert/strict";
import {
  initialControl,
  settingsUpdate,
} from "../video-control.mjs";

// Router A Fase 1 (A4): field lama shareCreative dari klien lama diabaikan
// diam-diam — settingsUpdate tidak boleh gagal dan field itu tidak
// berpengaruh pada state.
function validInput(overrides = {}) {
  return {
    provider: "hubmodel",
    enabled: false,
    limit: 1,
    priority: 1,
    quote: null,
    credit: null,
    mode: "manual",
    manual: "hubmodel",
    ...overrides,
  };
}

test("Router A: initialControl tidak lagi membawa shareCreative", () => {
  const control = initialControl();
  assert.equal("shareCreative" in control, false);
  assert.equal(control.mode, "manual");
  assert.equal(control.manual, "hubmodel");
});

test("Router A: settingsUpdate mengabaikan shareCreative (boolean) tanpa gagal", () => {
  const control = initialControl();
  const next = settingsUpdate(control, validInput({ shareCreative: true }));
  assert.equal("shareCreative" in next, false);
  assert.equal(next.mode, "manual");
  const again = settingsUpdate(next, validInput({ shareCreative: false }));
  assert.equal("shareCreative" in again, false);
});

test("Router A: settingsUpdate mengabaikan shareCreative bukan-boolean (klien lama)", () => {
  const control = initialControl();
  const next = settingsUpdate(control, validInput({ shareCreative: "yes" }));
  assert.equal("shareCreative" in next, false);
});

test("Router A: pembaruan route normal tetap bekerja tanpa shareCreative", () => {
  const control = initialControl();
  const next = settingsUpdate(
    control,
    validInput({ enabled: true, quote: 30000, credit: 50000 }),
  );
  assert.equal(next.routes.hubmodel.enabled, true);
  assert.equal(next.routes.hubmodel.quote, 30000);
  assert.equal(next.routes.hubmodel.credit, 50000);
});
