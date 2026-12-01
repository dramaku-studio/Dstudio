// Router B Fase 1 — test staging (node --test).
// Menguji dua hal yang bisa diuji tanpa browser/server penuh:
//  (1) invariansi settingsUpdate yang menjadi tumpuan butir B1: form route
//      TIDAK boleh menghilangkan credit dari body (settingsUpdate menolaknya),
//      dan credit snapshot harus dipertahankan apa adanya saat field lain diubah.
//  (2) kontrak statis presentasi: elemen/penanda B1 yang harus ada di tiap file.
// Yang TIDAK bisa diuji di staging tree: klik manual di browser (lihat qc.md),
// dan end-to-end server (butuh harness server penuh — di luar item ini).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialControl, settingsUpdate } from "../video-control.mjs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

test("B1: submit route tanpa credit ditolak — form harus mengirim credit snapshot", () => {
  const input = {
    provider: "hubmodel", mode: "manual", manual: "hubmodel",
    enabled: true, limit: 1, priority: 1, quote: 30000,
    credit: undefined,
  };
  assert.throws(() => settingsUpdate(initialControl(), input), /VIDEO_ROUTE_INVALID/);
});

test("B1: submit dengan credit snapshot mempertahankan nilai + menerapkan field lain", () => {
  const current = initialControl();
  const next = settingsUpdate(current, {
    provider: "hubmodel", mode: "manual", manual: "hubmodel",
    enabled: true, limit: 2, priority: 3, quote: 25000, credit: 18262,
  });
  assert.equal(next.routes.hubmodel.credit, 18262);
  assert.equal(next.routes.hubmodel.limit, 2);
  assert.equal(next.routes.hubmodel.quote, 25000);
  // Route lain tidak tersentuh.
  assert.equal(next.routes.aiide.credit, null);
});

test("B1: route aktif tanpa credit ditolak (VIDEO_BUDGET_REQUIRED)", () => {
  assert.throws(
    () => settingsUpdate(initialControl(), {
      provider: "hubmodel", mode: "manual", manual: "hubmodel",
      enabled: true, limit: 1, priority: 1, quote: 30000, credit: null,
    }),
    /VIDEO_BUDGET_REQUIRED/,
  );
});

test("B1: route-credit readonly + tombol Sinkronkan + Tambah saldo provider (ui.html)", () => {
  const html = read("../ui.html");
  assert.match(html, /id="route-credit"[^>]*readonly/);
  assert.match(html, /id="route-sync"[^>]*>Sinkronkan</);
  assert.match(html, /id="route-add-lot"[^>]*>Tambah saldo provider</);
  assert.match(html, /id="route-reconcile-banner"/);
  assert.match(html, /id="admin-reconcile-banner"/);
  assert.match(html, /id="lot-details"/);
  assert.match(html, /dihitung otomatis dari pembelian saldo provider/);
});

test("B1: keyCheckNote + sinkron saat buka halaman + hapus Pindahkan ke Video (admin-keys.js)", () => {
  const js = read("../admin-keys.js");
  assert.doesNotMatch(js, /Pindahkan ke Video/);
  assert.doesNotMatch(js, /move-to-video/);
  assert.match(js, /function keyCheckNote\(card,result,key\)/);
  assert.match(js, /key-check-details/);
  assert.match(js, /api\("\/api\/credits\/sync-route-credit"/);
  assert.match(js, /body\.credit = controlSnapshot\.routes\.find/);
  assert.match(js, /route-reconcile-banner/);
  // Ringkasan #pool-message tidak lagi memuat daftar 64 ID model.
  assert.doesNotMatch(js, /Daftar model: /);
});

test("B1: isi-otomatis settle semua baris pending + banner pemakaian (credits.js)", () => {
  const js = read("../credits.js");
  assert.match(js, /function fillSettle\(r,focusOverrun\)/);
  assert.match(js, /r\.state==='pending'\?action\('Verifikasi biaya'/);
  assert.match(js, /admin-reconcile-banner/);
  assert.match(js, /aragiPendingLotProvider/);
});

test("B1: endpoint sync-route-credit + perbaikan revision (server.mjs)", () => {
  const js = read("../server.mjs");
  assert.match(js, /\/api\/credits\/sync-route-credit/);
  assert.match(js, /revision:control\.revision/);
  assert.match(js, /if\(route\.credit===remainingRp\)return true;/);
  // Endpoint move-to-video ikut dihapus beserta tombolnya (B5).
  assert.doesNotMatch(js, /move-to-video/);
});
