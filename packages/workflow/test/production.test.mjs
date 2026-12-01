import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  normalizeProfile,
  profileFields,
  intent,
  grades,
  cameraLore,
  planClips,
  compileClips,
  referenceManifest,
  effectiveProfile,
} from "../src/index.mjs";
const fixture = JSON.parse(
  await readFile(
    new URL("../../../examples/workflow-romcom.json", import.meta.url),
  ),
);
function base() {
  const d = structuredClone(fixture);
  Object.assign(d, {
    workflowVersion: 2,
    productionProfile: normalizeProfile(),
    clipFormat: "single",
    clipLimit: 30,
    environmentGeometry: {
      layout: "Door A left, door B right; elevator at far end.",
    },
    referenceLibrary: [],
  });
  return d;
}
const image = {
  id: "a".repeat(24),
  kind: "image",
  name: "master.png",
  sha256: "b".repeat(64),
  bytes: 1000,
};
const audio = {
  id: "c".repeat(24),
  kind: "audio",
  name: "voice.mp3",
  sha256: "d".repeat(64),
  bytes: 1000,
  durationSeconds: 16,
};
test("medium enforces realism independently from genre and preserves animated rendering", () => {
  const p = normalizeProfile({
    visualMedium: "Live action",
    visualRealism: "Stylized 3D",
    visualGenre: "Film fantasi",
  });
  assert.equal(p.visualRealism, "Realism / Photorealistic");
  assert.equal(p.visualGenre, "Film fantasi");
  assert.match(intent.renderingClause(p), /anatomy/);
  const animated = normalizeProfile({
    visualMedium: "Animasi 3D",
    visualRealism: "Photorealistic CGI",
  });
  assert.equal(animated.visualRealism, "Photorealistic CGI");
  assert.equal(
    normalizeProfile({ visualMedium: "Anime / animasi 2D" }).visualRealism,
    "Stylized 2D / anime",
  );
  assert.equal(profileFields.length, 7);
  assert.equal(grades.recipes.length, 25);
  assert.equal(cameraLore.records.length, 42);
  assert.throws(() => normalizeProfile({ unexpected: "secret" }));
});
test("clip packaging preserves every shot, exact runtime, scene boundaries and concurrent panels", () => {
  const d = base();
  for (const [mode, count] of [
    ["single", 24],
    ["multi", 9],
    ["auto", 12],
  ]) {
    d.clipFormat = mode;
    const clips = planClips(d);
    assert.equal(clips.length, count);
    assert.deepEqual(
      clips.flatMap((c) => c.shots.map((s) => s.id)),
      d.shots.map((s) => s.id),
    );
    assert.equal(
      clips.reduce((n, c) => n + c.duration, 0),
      180,
    );
    assert(clips.every((c) => c.shots.every((s) => s.sceneId === c.sceneId)));
  }
  d.target.layout = "full-triple";
  assert.equal(planClips(d).length, 24);
  d.clipFormat = "multi";
  d.target.layout = "single";
  d.clipLimit = 4;
  assert(planClips(d).some((c) => c.overLimit));
  assert.equal(planClips(d)[0].duration, d.shots[0].duration);
});
test("scoped references bind exact file order, avoid fallback leaks and detect missing/changed media", () => {
  const d = base(),
    s = d.shots[0],
    req = d.assets.find((a) => a.id === s.assetIds[0]);
  req.choice = "existing";
  req.assetId = image.id;
  req.sha256 = image.sha256;
  d.referenceLibrary = [
    {
      id: "ref1",
      assetId: image.id,
      sha256: image.sha256,
      requirementId: req.id,
      scope: "shot",
      shotId: d.shots[1].id,
      role: "identity",
    },
  ];
  let manifest = referenceManifest(planClips(d)[0], d, (id) =>
    id === image.id ? image : null,
  );
  assert.equal(manifest.bindings.length, 0);
  assert(manifest.issues.some((v) => v.includes(req.name)));
  d.referenceLibrary[0].shotId = s.id;
  d.referenceLibrary.push({
    ...d.referenceLibrary[0],
    id: "ref2",
    role: "style",
  });
  manifest = referenceManifest(planClips(d)[0], d, () => image);
  assert.equal(manifest.bindings.length, 1);
  assert.equal(manifest.bindings[0].tag, "@Image 1");
  assert.deepEqual(manifest.bindings[0].roles, ["identity", "style"]);
  assert(
    referenceManifest(planClips(d)[0], d, () => ({
      ...image,
      sha256: "changed",
    })).issues.some((v) => v.includes("berubah")),
  );
});
test("compiler binds speaker audio and preserves direction, timing and untruncated manual text", () => {
  const d = base(),
    s = d.shots[0];
  d.assets = [
    { id: "char", name: "Naya", kind: "character", choice: "existing" },
  ];
  s.assetIds = ["char"];
  s.dialogue = "Naya: Halo.";
  s.description = "One controlled gesture.";
  d.hardGoals = [];
  d.shots = [s];
  d.referenceLibrary = [
    {
      id: "ref1",
      assetId: image.id,
      sha256: image.sha256,
      requirementId: "char",
      scope: "mapped",
      role: "identity",
    },
    {
      id: "ref2",
      assetId: audio.id,
      sha256: audio.sha256,
      requirementId: "char",
      scope: "mapped",
      role: "voice",
    },
  ];
  const resolve = (id) => (id === image.id ? image : audio);
  let c = compileClips(d, resolve)[0];
  assert.match(c.providerPrompt, /Naya \(voice @Audio 1\): Halo/);
  assert.match(c.providerPrompt, /@Image 1/);
  assert.match(c.fullPrompt, /REALISM \/ PHOTOREALISTIC/);
  assert.equal(c.issues.length, 0);
  d.assets[0].name = "Ibu Naya";
  s.dialogue = "Ibu: Halo.";
  assert.match(
    compileClips(d, resolve)[0].providerPrompt,
    /Ibu \(voice @Audio 1\): Halo/,
  );
  s.prompt = "KEEP-THIS ".repeat(500);
  c = compileClips(d, resolve)[0];
  assert(c.providerPrompt.includes(s.prompt));
  assert(c.issues.some((v) => v.includes("4000")));
  s.prompt = "Use @Image 99";
  assert(
    compileClips(d, resolve)[0].issues.some((v) => v.includes("Tag aset")),
  );
  s.direction = { move: "Slow push-in", start: 90, end: 10 };
  assert(
    compileClips(d, resolve)[0].issues.some((v) => v.includes("Waktu akhir")),
  );
});
test("audio/video aggregate limits and locked look snapshots cannot silently change", () => {
  const d = base();
  d.referenceLibrary = [1, 2].map((n) => ({
    id: "r" + n,
    assetId: "audio" + n,
    scope: "project",
    role: "sfx",
  }));
  assert(
    referenceManifest(planClips(d)[0], d, (id) => ({
      ...audio,
      id,
    })).issues.some((v) => v.includes("30 detik")),
  );
  const s = d.shots[0];
  s.direction = { locked: true };
  s.profileSnapshot = normalizeProfile({ visualGenre: "Film fantasi" });
  d.productionProfile.visualGenre = "Horror";
  assert.equal(effectiveProfile(s, d).visualGenre, "Film fantasi");
});
