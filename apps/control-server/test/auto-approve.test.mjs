// Auto-approve (Mode Go-Live) — test staging (node --test).
// Menguji tanpa server penuh / tanpa API provider:
//  (1) evaluateAutoApprove murni: lolos, over-limit, lot habis, fallback A3,
//      sakelar mati, nominal tidak valid.
//  (2) settingsUpdate: flag autoApprove default mati, bisa dinyalakan, dan
//      klien lama yang tidak mengirim field tidak mematikan sakelar.
//  (3) Integrasi ledger (openCredits :memory:): fund() otomatis menulis jejak
//      audit yang identik dengan ACC manual (request 'confirmed', fund 'topup'
//      + related + reason penanda otomatis, lot draw, saldo tersedia) dan
//      idempotent (tidak double-charge bila fund diulang dengan referensi sama).
//  (4) Kontrak statis: server/admin-keys/ui.html/credits.js memuat wiring.
// Yang TIDAK bisa diuji di staging tree: end-to-end HTTP server (butuh harness
// server penuh) dan klik manual di browser (lihat qc.md).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  AUTO_APPROVE_LIMIT,
  evaluateAutoApprove,
  autoApproveReasonText,
  autoApproveFundReason,
} from "../auto-approve.mjs";
import { initialControl, settingsUpdate } from "../video-control.mjs";
import { openCredits } from "../credit-ledger.mjs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

const lots = (entries) =>
  entries.map(([id, provider, remainingRp, unit = "CNY"]) => ({
    id,
    provider,
    unit,
    remainingRp,
  }));
const routes = (entries) =>
  entries.map(([id, autoApprove]) => ({ id, autoApprove }));

test("AA-1: sakelar nyala + nominal <= 50000 + lot cukup -> lolos di provider aktif", () => {
  assert.equal(AUTO_APPROVE_LIMIT, 50000);
  const d = evaluateAutoApprove({
    amount: 50000,
    routes: routes([["hubmodel", true], ["aiide", false]]),
    lots: lots([["lot-hm", "hubmodel", 82260]]),
  });
  assert.deepEqual(d, { approved: true, provider: "hubmodel", lotId: "lot-hm" });
});

test("AA-2: fallback A3 — lot provider aktif kurang, provider kedua dipakai", () => {
  const d = evaluateAutoApprove({
    amount: 50000,
    routes: routes([["hubmodel", true], ["aiide", true]]),
    lots: lots([
      ["lot-hm", "hubmodel", 18262],
      ["lot-ai", "aiide", 90000],
    ]),
  });
  assert.deepEqual(d, { approved: true, provider: "aiide", lotId: "lot-ai" });
});

test("AA-3: di atas batas Rp50.000 -> pending + alasan over-limit", () => {
  const d = evaluateAutoApprove({
    amount: 50001,
    routes: routes([["hubmodel", true]]),
    lots: lots([["lot-hm", "hubmodel", 82260]]),
  });
  assert.equal(d.approved, false);
  assert.equal(d.reason, "AUTO_APPROVE_OVER_LIMIT");
  assert.match(autoApproveReasonText(d.reason), /Rp50\.000/);
});

test("AA-4: lot tidak cukup di semua provider -> pending + alasan lot", () => {
  const d = evaluateAutoApprove({
    amount: 50000,
    routes: routes([["hubmodel", true], ["aiide", true]]),
    lots: lots([
      ["lot-hm", "hubmodel", 18262],
      ["lot-ai", "aiide", 40000],
    ]),
  });
  assert.deepEqual(d, { approved: false, reason: "AUTO_APPROVE_LOT_INSUFFICIENT" });
  assert.match(autoApproveReasonText(d.reason), /Lot provider tidak cukup/);
});

test("AA-5: sakelar mati -> request tetap pending seperti hari ini", () => {
  const d = evaluateAutoApprove({
    amount: 50000,
    routes: routes([["hubmodel", false], ["aiide", true]]),
    lots: lots([["lot-hm", "hubmodel", 82260]]),
  });
  assert.deepEqual(d, { approved: false, reason: "AUTO_APPROVE_DISABLED" });
});

test("AA-6: nominal <= 0 -> tidak valid (di request layer, credits.request menolaknya)", () => {
  for (const amount of [0, -1000]) {
    const d = evaluateAutoApprove({
      amount,
      routes: routes([["hubmodel", true]]),
      lots: lots([["lot-hm", "hubmodel", 82260]]),
    });
    assert.equal(d.approved, false);
    assert.equal(d.reason, "AUTO_APPROVE_INVALID");
  }
  const credits = openCredits(":memory:");
  assert.throws(() => credits.request("u1", { id: "r-bad", amount: 0 }), /CREDIT_AMOUNT/);
  credits.close();
});

test("AA-7: total gabungan dua lot TIDAK boleh dipakai — fund menarik dari satu lot", () => {
  // Dua lot hubmodel @Rp30.000 + Rp30.000 = Rp60.000 gabungan, tapi tidak ada
  // satu lot pun yang menutup Rp50.000 -> tetap pending (fund() akan gagal
  // CREDIT_INSUFFICIENT bila dipaksa dengan salah satu lot).
  const d = evaluateAutoApprove({
    amount: 50000,
    routes: routes([["hubmodel", true]]),
    lots: lots([
      ["lot-a", "hubmodel", 30000],
      ["lot-b", "hubmodel", 30000],
    ]),
  });
  assert.equal(d.approved, false);
  assert.equal(d.reason, "AUTO_APPROVE_LOT_INSUFFICIENT");
});

test("AA-8: settingsUpdate — flag default mati, bisa dinyalakan, klien lama mempertahankannya", () => {
  const base = {
    provider: "hubmodel", mode: "manual", manual: "hubmodel",
    enabled: true, limit: 1, priority: 1, quote: 30000, credit: 82260,
  };
  const fresh = settingsUpdate(initialControl(), base);
  assert.equal(fresh.routes.hubmodel.autoApprove, false);
  const on = settingsUpdate(fresh, { ...base, autoApprove: true });
  assert.equal(on.routes.hubmodel.autoApprove, true);
  // Klien lama (tanpa field autoApprove) menyimpan pengaturan lain tanpa
  // mematikan sakelar.
  const kept = settingsUpdate(on, { ...base, limit: 2 });
  assert.equal(kept.routes.hubmodel.autoApprove, true);
  assert.equal(kept.routes.hubmodel.limit, 2);
  assert.throws(
    () => settingsUpdate(fresh, { ...base, autoApprove: "yes" }),
    /VIDEO_ROUTE_INVALID/,
  );
});

test("AA-9: ledger identik ACC manual — fund otomatis konfirmasi request + lot draw + saldo", () => {
  const credits = openCredits(":memory:");
  try {
    credits.lot({ provider: "hubmodel", unit: "CNY", units: 30, principal: 82260, reference: "lot-hm-1" });
    const lotId = credits.lotBalances()[0].id;
    const reqId = "req-auto-1";
    credits.request("user-1", { id: reqId, amount: 50000 });
    const decision = evaluateAutoApprove({
      amount: 50000,
      routes: routes([["hubmodel", true]]),
      lots: credits.lotBalances(),
    });
    assert.equal(decision.approved, true);
    assert.equal(decision.lotId, lotId);
    credits.fund({
      owner: "user-1", kind: "topup", amount: 50000,
      reference: `auto-approve:${reqId}`, related: reqId,
      reason: autoApproveFundReason(decision.provider), lot: decision.lotId,
    });
    const st = credits.statement("user-1");
    assert.equal(st.available, 50000);
    assert.equal(st.requests[0].status, "confirmed");
    assert.equal(st.funds[0].kind, "topup");
    assert.equal(st.funds[0].related, reqId);
    assert.match(st.funds[0].reason, /Persetujuan otomatis · provider hubmodel/);
    const admin = credits.admin();
    assert.equal(admin.draws.length, 1);
    assert.equal(admin.draws[0].request, reqId);
    assert.equal(admin.draws[0].rupiah, 50000);
    // Idempotent: fund yang sama diulang (retry) tidak menambah saldo.
    credits.fund({
      owner: "user-1", kind: "topup", amount: 50000,
      reference: `auto-approve:${reqId}`, related: reqId,
      reason: autoApproveFundReason(decision.provider), lot: decision.lotId,
    });
    assert.equal(credits.statement("user-1").available, 50000);
    assert.equal(credits.admin().draws.length, 1);
  } finally {
    credits.close();
  }
});

test("AA-10: kontrak statis — wiring ada di server, admin-keys, ui.html, credits.js", () => {
  const server = read("../server.mjs");
  assert.match(server, /tryAutoApprove/);
  assert.match(server, /POST'&&p==='\/api\/credits\/request'/);
  assert.match(server, /auto-approve:\$\{body\.id\}/);
  assert.match(server, /syncRouteCredit\(decision\.provider\)/);
  assert.match(read("../admin-keys.js"), /route-auto-approve/);
  assert.match(read("../ui.html"), /id="route-auto-approve"/);
  assert.match(read("../ui.html"), /Persetujuan otomatis/);
  assert.match(read("../ui.html"), /Rp50\.000 per request/);
  assert.match(read("../credits.js"), /requestMessage/);
  assert.match(read("../credits.js"), /Saldo langsung aktif/);
  assert.match(read("../video-control.mjs"), /autoApprove: false/);
});
