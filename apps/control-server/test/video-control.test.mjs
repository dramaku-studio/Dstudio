import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {randomBytes} from "node:crypto";
import {createEncryptedKeyPools} from "../../../packages/security/src/key-pools.mjs";
import {createVideoEngine} from "../video-engine.mjs";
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

// Tugas 3 (spec 3 Des 2026) — server TIDAK diubah (control() +
// reconcile() + `sending` di finally sudah benar); keempat tes ini
// mengunci perilaku itu agar tidak rusak saat client diubah.
const MODEL_S = "seedance2.5-S（全参考）";
const catalogFetch = async () =>
  Response.json({ data: [{ id: MODEL_S }] });
const managedInput = {
  model: MODEL_S,
  mode: "text_to_video",
  prompt: "Klip uji rekonsiliasi",
  duration: 5,
  resolution: "720p",
  ratio: "9:16",
  assets: [],
};
async function makeManaged({ fetchImpl } = {}) {
  const root = await mkdtemp(join(tmpdir(), "ds-reconcile-"));
  const keys = createEncryptedKeyPools({
    file: join(root, "pool.enc.json"),
    key: randomBytes(32).toString("base64"),
  });
  await keys.add({
    group: "video",
    provider: "hubmodel",
    label: "Hubmodel test",
    secret: "hubmodel-local-fake-key-for-test",
  });
  const ledger = {
    holds: [],
    releases: [],
    canSend: () => true,
    hold(id) {
      this.holds.push(id);
    },
    release(id) {
      this.releases.push(id);
    },
    settle() {},
    lotForOwner: () => null,
  };
  const engine = createVideoEngine({
    root: join(root, "jobs"),
    keyPool: keys,
    managed: true,
    creditLedger: ledger,
    priceVideo: () => ({
      unitPrice: "0.35",
      blockSize: 1,
      basis: "per-second",
      source: "test",
    }),
    catalogFetch,
    fetchImpl,
    enabled: true,
    capabilityVerified: true,
  });
  await engine.init();
  await engine.configure({
    provider: "hubmodel",
    mode: "manual",
    manual: "hubmodel",
    limit: 1,
    priority: 1,
    enabled: true,
    quote: 50000,
    credit: 200000,
    revision: engine.control().revision,
  });
  return {
    root,
    engine,
    ledger,
    close: () => rm(root, { recursive: true, force: true }),
  };
}
function makeHangingFetch() {
  let release;
  let hit = false;
  const gate = new Promise((r) => {
    release = r;
  });
  const fetchImpl = async (url, opts) => {
    if (opts?.method === "POST") {
      hit = true;
      await gate;
      return Response.json({ task_id: "cgt-hang-1" });
    }
    throw Error("unexpected fetch " + url);
  };
  return { fetchImpl, release, isHit: () => hit };
}
async function startHangingSend() {
  const hang = makeHangingFetch();
  const t = await makeManaged({ fetchImpl: hang.fetchImpl });
  const j = await t.engine.submit({
    input: managedInput,
    consent: "I_ACCEPT_PROVIDER_CHARGES",
  });
  assert.equal(j.status, "waiting");
  const pumpWork = t.engine.pump();
  for (let i = 0; i < 100 && !hang.isHit(); i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(hang.isHit(), true, "POST tidak pernah sampai ke provider");
  return { ...t, j, hang, pumpWork };
}

test("Tugas 3: control() mengembalikan job submission_unknown di unknown", async () => {
  const root = await mkdtemp(join(tmpdir(), "ds-reconcile-"));
  const keys = createEncryptedKeyPools({
    file: join(root, "pool.enc.json"),
    key: randomBytes(32).toString("base64"),
  });
  await keys.add({
    group: "video",
    provider: "hubmodel",
    label: "Hubmodel test",
    secret: "hubmodel-local-fake-key-for-test",
  });
  const fetchImpl = async (url) => {
    if (String(url).endsWith("/v1/models"))
      return Response.json({
        data: [{ id: "Seedance2.5 · 720P（全参考）" }],
      });
    throw Error("network lost after provider accepted");
  };
  const engine = createVideoEngine({
    root: join(root, "jobs"),
    keyPool: keys,
    enabled: true,
    capabilityVerified: true,
    fetchImpl,
  });
  await engine.init();
  try {
    const j = await engine.submit({
      input: {
        model: "Seedance2.5 · 720P（全参考）",
        mode: "text_to_video",
        prompt: "A smooth aerial orbit around a lighthouse in fog",
        duration: 5,
        resolution: "720p",
        ratio: "9:16",
        assets: [],
      },
      consent: "I_ACCEPT_PROVIDER_CHARGES",
    });
    assert.equal(j.status, "submission_unknown");
    const unknown = engine.control().unknown;
    assert.equal(unknown.length, 1);
    assert.equal(unknown[0].id, j.id);
    assert.equal(unknown[0].status, "submission_unknown");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("Tugas 3: control() TIDAK mengembalikan job yang sedang dikirim", async () => {
  const s = await startHangingSend();
  try {
    assert.equal(s.engine.job(s.j.id).status, "sending");
    assert.deepEqual(s.engine.control().unknown, []);
  } finally {
    s.hang.release();
    await s.pumpWork.catch(() => {});
    await s.close();
  }
  assert.equal(s.engine.job(s.j.id).status, "submitted");
  assert.equal(s.engine.job(s.j.id).providerTaskId, "cgt-hang-1");
});

test("Tugas 3: reconcile() menolak job yang sedang dikirim", async () => {
  const s = await startHangingSend();
  try {
    await assert.rejects(
      s.engine.reconcile({ id: s.j.id, outcome: "confirmed_not_created" }),
      { code: "VIDEO_RECONCILE_INVALID" },
    );
  } finally {
    s.hang.release();
    await s.pumpWork.catch(() => {});
    await s.close();
  }
});

test("Tugas 3: reconcile(confirmed_not_created) — job failed + hold dilepas + kredit route kembali", async () => {
  const fetchImpl = async () => {
    throw Error("network lost");
  };
  const t = await makeManaged({ fetchImpl });
  try {
    const j = await t.engine.submit({
      input: managedInput,
      consent: "I_ACCEPT_PROVIDER_CHARGES",
    });
    assert.equal(j.status, "waiting");
    assert.deepEqual(t.ledger.holds, [j.id], "submit harus hold dana operator");
    const creditAfterSubmit = t.engine
      .control()
      .routes.find((r) => r.id === "hubmodel").credit;
    assert.ok(
      creditAfterSubmit < 200000,
      "submit harus mengurangi kredit route sebesar estimasi",
    );
    await t.engine.pump();
    assert.equal(t.engine.job(j.id).status, "submission_unknown");
    assert.deepEqual(
      t.engine.control().unknown.map((x) => x.id),
      [j.id],
    );
    const out = await t.engine.reconcile({
      id: j.id,
      outcome: "confirmed_not_created",
    });
    assert.equal(out.status, "failed");
    assert.equal(out.errorCode, "VIDEO_NOT_CREATED");
    assert.deepEqual(
      t.ledger.releases,
      [j.id],
      "rekonsiliasi harus melepas hold dana operator",
    );
    assert.equal(
      t.engine.control().routes.find((r) => r.id === "hubmodel").credit,
      200000,
      "rekonsiliasi harus mengembalikan kredit route",
    );
    assert.deepEqual(t.engine.control().unknown, []);
  } finally {
    await t.close();
  }
});
