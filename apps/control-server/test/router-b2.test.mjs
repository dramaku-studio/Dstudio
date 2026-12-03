// Router B Fase 2 — test staging (node --test).
// Menguji builder murni provider-cards.mjs (tanpa browser/server penuh):
//  (1) satu provider tanpa key; (2) satu provider tanpa lot;
//  (3) provider dengan job nyangkut; (4) saldo/lot + credit basi;
//  (5) provider aktif; (6) klasifikasi model dari katalog live;
//  (7) tidak ada secret yang lolos ke output builder.
// Plus kontrak statis: strip + kartu di ui.html (bukan halaman baru),
// glue di admin-keys.js, konsumsi aksi di credits.js, route statis
// admin-only di server.mjs, dan TIDAK ada endpoint baru.
// Yang TIDAK bisa diuji di staging tree: klik manual di browser (lihat
// qc.md) dan end-to-end server (butuh harness server penuh).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildProviderCards,
  classifyCatalogModels,
} from "../provider-cards.mjs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");

// Dramasaku: SATU rute — Hubmodel saja (reset 1 Des 2026).
const routes = [
  { id: "hubmodel", label: "Seedance 2.5 Route 3", enabled: true, contractReady: true, catalogModel: "seedance2.5-S（全参考）", limit: 1, priority: 1, quote: 30000, credit: 18262, autoApprove: false },
];
const keys = [
  { id: "a1b2c3d4e5f6a1b2c3d4e5f6", label: "Hubmodel utama", provider: "hubmodel", group: "video", enabled: true, remaining: 100, dailyLimit: 100 },
  { id: "b1b2c3d4e5f6a1b2c3d4e5f6", label: "Hubmodel kreatif", provider: "hubmodel", group: "creative", enabled: false, remaining: 5, dailyLimit: 100 },
];
const lots = [
  { id: "lot-hub-1", provider: "hubmodel", unit: "CNY", reference: "TOPUP-1", remainingCny: 6.66, remainingRp: 18262 },
];
const usage = [
  { job: "job-hub-1", provider: "hubmodel", studio: "video", state: "pending", cap: 30000, actual: null },
  { job: "job-hub-2", provider: "hubmodel", studio: "video", state: "settled", cap: 30000, actual: 28000 },
];
const requests = [{ id: "req-1", owner: "user-1", amount: 50000, status: "requested" }];
const unknown = [{ id: "job-hub-stuck", provider: "hubmodel", model: "seedance2.5-S", status: "submission_unknown", providerTaskId: null }];
const jobs = [
  { id: "job-hub-1", provider: "hubmodel", status: "waiting", model: "seedance2.5-S" },
  { id: "job-hub-2", provider: "hubmodel", status: "submitted", model: "seedance2.5-S" },
  { id: "job-hub-3", provider: "hubmodel", status: "ready", model: "seedance2.5-S" },
];
const checks = {
  hubmodel: {
    state: "connected",
    modelCount: 4,
    // S ada di katalog live tapi sengaja TIDAK di matchingVideoModels —
    // menguji bahwa klasifikasi video mengikuti matching, bukan tebakan nama.
    modelIds: ["Seedance2.5 · 720P（全参考）", "deepseek-chat", "gpt-image-2", "seedance2.5-S（全参考）"],
    matchingVideoModels: ["Seedance2.5 · 720P（全参考）"],
  },
};
const base = { routes, mode: "auto", manual: "hubmodel", keys, lots, usage, requests, unknown, jobs, checks };

function cardFor(input, id) {
  return buildProviderCards(input).find((c) => c.id === id);
}

test("B2: rute tanpa key — kartu tetap ada, tanpa key, lot tetap tampil", () => {
  const card = cardFor({ ...base, keys: [] }, "hubmodel");
  assert.ok(card);
  assert.equal(card.hasKey, false);
  assert.equal(card.enabledKeyCount, 0);
  assert.equal(card.checkKeyId, null);
  assert.deepEqual(card.keys, []);
  assert.equal(card.lots.length, 1);
  assert.equal(card.lotRemainingRp, 18262);
  assert.equal(card.credit, 18262);
  assert.equal(card.creditStale, false);
});

test("B2: rute dengan lot vs tanpa lot", () => {
  const hub = cardFor(base, "hubmodel");
  assert.equal(hub.lots.length, 1);
  assert.equal(hub.lotRemainingRp, 18262);
  assert.deepEqual(hub.lotUnitsByUnit, [{ unit: "CNY", amount: 6.66 }]);
  assert.equal(hub.credit, 18262);
  assert.equal(hub.creditStale, false);
  const noLot = cardFor({ ...base, lots: [] }, "hubmodel");
  assert.deepEqual(noLot.lots, []);
  assert.equal(noLot.lotRemainingRp, 0);
  assert.deepEqual(noLot.lotUnitsByUnit, []);
});

test("B2: provider dengan job nyangkut — stuck + antrean + pemakaian pending", () => {
  const hub = cardFor(base, "hubmodel");
  assert.equal(hub.stuck.length, 1);
  assert.equal(hub.stuck[0].id, "job-hub-stuck");
  assert.deepEqual(hub.queue, { pending: 1, active: 1, total: 3 });
  assert.equal(hub.pendingUsage.length, 1);
  assert.equal(hub.pendingUsage[0].job, "job-hub-1");
  assert.equal(hub.pendingRequestCount, 1);
  assert.deepEqual(hub.firstPendingRequest, { id: "req-1", owner: "user-1", amount: 50000 });
  const noLot = cardFor({ ...base, lots: [] }, "hubmodel");
  assert.equal(noLot.stuck.length, 1);
  assert.equal(noLot.pendingUsage.length, 1);
});

test("B2: credit basi ditandai bila route.credit != jumlah sisa lot", () => {
  const stale = cardFor({ ...base, routes: routes.map((r) => (r.id === "hubmodel" ? { ...r, credit: 10000 } : r)) }, "hubmodel");
  assert.equal(stale.creditStale, true);
  // Tanpa lot, tidak ada pembanding — tidak ditandai basi.
  const noLot = cardFor({ ...base, lots: [] }, "hubmodel");
  assert.equal(noLot.creditStale, false);
});

test("B2: provider aktif mengikuti mode route (auto = prioritas, manual = pilihan)", () => {
  assert.equal(cardFor(base, "hubmodel").isActiveProvider, true);
  const manual = cardFor({ ...base, mode: "manual", manual: "hubmodel" }, "hubmodel");
  assert.equal(manual.isActiveProvider, true);
  // Manual menunjuk provider tak dikenal -> jatuh kembali ke satu-satunya rute (hubmodel).
  assert.equal(cardFor({ ...base, mode: "manual", manual: "other" }, "hubmodel").isActiveProvider, true);
});

test("B2: klasifikasi model dari katalog live — video cocok, LLM, gambar", () => {
  const hub = cardFor(base, "hubmodel");
  assert.equal(hub.models.checked, true);
  assert.deepEqual(hub.models.video, ["Seedance2.5 · 720P（全参考）"]);
  assert.deepEqual(hub.models.llm, ["deepseek-chat"]);
  assert.deepEqual(hub.models.image, ["gpt-image-2"]);
  // Tanpa Periksa Koneksi: belum diperiksa, semua hitungan 0 (bukan tebakan).
  const unchecked = cardFor({ ...base, checks: {} }, "hubmodel");
  assert.equal(unchecked.models.checked, false);
  assert.deepEqual(unchecked.models.video, []);
  assert.deepEqual(unchecked.models.llm, []);
  assert.deepEqual(unchecked.models.image, []);
  // Pola LLM sama dengan workflow-llm: gpt-video bukan LLM, veo/sora bukan.
  const cls = classifyCatalogModels(["gpt-4o", "gpt-video-1", "claude-sonnet", "veo-3", "kimi-k2", "flux-image"], []);
  assert.deepEqual(cls.llm, ["gpt-4o", "claude-sonnet", "kimi-k2"]);
  assert.deepEqual(cls.image, ["flux-image"]);
});

test("B2: provider hanya dari lot (tanpa route/key) tetap dapat kartu", () => {
  const cards = buildProviderCards({ ...base, lots: [...lots, { id: "lot-x", provider: "other", unit: "CREDIT", reference: "X", remainingCny: 10, remainingRp: 1000 }] });
  const other = cards.find((c) => c.id === "other");
  assert.ok(other);
  assert.equal(other.isRoute, false);
  assert.equal(other.lotRemainingRp, 1000);
});

test("B2: builder tidak pernah mengeluarkan secret", () => {
  const sneaky = { ...base, keys: [{ ...keys[0], secret: "sk-RAHASIA-JANGAN-BOCOR" }] };
  const out = JSON.stringify(buildProviderCards(sneaky));
  assert.doesNotMatch(out, /sk-RAHASIA-JANGAN-BOCOR/);
  assert.doesNotMatch(out, /"secret"/);
});

test("B2: ui.html — strip + kartu di DALAM #video-central, yang kini di halaman #provider-credit (Tugas 2)", () => {
  const html = read("../ui.html");
  assert.match(html, /id="provider-tasks"/);
  for (const id of ["task-add-key", "task-check", "task-add-lot", "task-acc", "task-reconcile", "task-settle"]) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /id="provider-cards"/);
  assert.match(html, /id="provider-cards-message"/);
  // Tugas 2 (spec 3 Des 2026): keputusan B2 lama ("bukan halaman baru")
  // digantikan keputusan Mas — Provider & Kredit kini menu sendiri.
  assert.match(html, /data-view="provider-credit"/);
  // Strip + kartu tetap di dalam seksi Provider & Kredit (#video-central),
  // dan #video-central kini di dalam halaman #provider-credit — bukan lagi
  // di dalam #credentials (sudah lewat "Daftar Kunci Tersimpan").
  const providerCredit = html.indexOf('id="provider-credit"');
  const central = html.indexOf('id="video-central"');
  const tasks = html.indexOf('id="provider-tasks"');
  const cards = html.indexOf('id="provider-cards"');
  const listHead = html.indexOf("Daftar Kunci Tersimpan");
  const centralClose = html.indexOf("</section>", central);
  assert.ok(providerCredit > -1 && providerCredit < central);
  assert.ok(central > listHead);
  assert.ok(tasks > central && tasks < centralClose && cards > central && cards < centralClose);
});

test("B2: admin-keys.js — glue kartu + strip + impor dinamis modul", () => {
  const js = read("../admin-keys.js");
  assert.match(js, /await import\("\/provider-cards\.mjs"\)/);
  assert.match(js, /function refreshProviderCards\(\)/);
  assert.match(js, /function openLotFormFor\(provider\)/);
  assert.match(js, /function checkProviderConnection\(provider\)/);
  assert.match(js, /function goCreditAdmin\(\)/);
  assert.match(js, /window\.dramasakuProviderCardAction=\{provider:id,task:"acc"\}/);
  assert.match(js, /window\.dramasakuProviderCardAction=\{provider,task:"settle"\}/);
  assert.match(js, /noteProviderCheck\(key\.provider,result\)/);
  assert.match(js, /refreshProviderCards\(\)\.catch\(\(\)=>\{\}\)/);
  // Tombol Fase 1 memakai fungsi bersama yang sama.
  assert.match(js, /openLotFormFor\(\$\("route-id"\)\.value\)/);
  // Perilaku Fase 1 / auto-approve tidak hilang.
  assert.match(js, /route-auto-approve/);
  assert.match(js, /route-reconcile-banner/);
});

test("B2: credits.js — aksi kartu hanya mengisi form (ACC/settle), tanpa submit", () => {
  const js = read("../credits.js");
  assert.match(js, /window\.dramasakuProviderCardAction/);
  assert.match(js, /fillSettle\(r,r\.state==='overrun'\)/);
  assert.match(js, /Tidak ada pemakaian provider ini yang menunggu verifikasi biaya/);
  // Reconcile tidak ditangani di credits.js.
  assert.doesNotMatch(js, /dramasakuProviderCardAction.*reconcile/);
});

test("B2: provider-cards.mjs — reconcile ≠ settle di label tombol", () => {
  const js = read("../provider-cards.mjs");
  assert.match(js, /Buka rekonsiliasi \(bukan verifikasi biaya\)/);
  assert.match(js, /"Verifikasi biaya"/);
  assert.match(js, /buildProviderCards/);
  assert.match(js, /updateProviderTaskStrip/);
  // Tidak ada endpoint baru di modul ini.
  assert.doesNotMatch(js, /\/api\/providers\/summary/);
});

test("B2: server.mjs — route statis hanya untuk operator login, TIDAK ada endpoint baru", () => {
  const js = read("../server.mjs");
  assert.match(js, /p===\'\/provider-cards\.mjs\'/);
  assert.match(js, /provider-cards\.mjs/);
  // Dramasaku satu operator: tidak ada peran admin/user — route statis ini
  // diletakkan SETELAH pemeriksaan login, jadi hanya operator login yang
  // bisa mengambil modul ini.
  const auth = js.indexOf("if(!s)return fail(401,'AUTH_REQUIRED')");
  const idx = js.indexOf("/provider-cards.mjs");
  assert.ok(auth > -1 && idx > auth);
  assert.doesNotMatch(js, /\/api\/providers\/summary/);
  // Perilaku auto-approve + B1 tidak hilang.
  assert.match(js, /tryAutoApprove/);
  assert.match(js, /\/api\/credits\/sync-route-credit/);
});
