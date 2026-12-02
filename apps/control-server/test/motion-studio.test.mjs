import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  compileMotion,
  normalizeMotionSpec,
} from "../../../packages/workflow/src/motion.mjs";
import {
  movements,
  cameraLore,
} from "../../../packages/workflow/src/index.mjs";
import { videoCatalog } from "../../../packages/providers/src/video-plan.mjs";
import { createMotionService } from "../motion-service.mjs";

// Port Studio Gerak: compileMotion camera + reference
// (packages/workflow/src/motion.mjs), gembok mode character, batas prompt
// 3000 / terkompilasi 20000, 45 gerakan kamera, motion-service dengan
// videoEngine stub, tanpa string "Aragi" di file produk, nama file unduhan
// dramasaku-motion-<id>.mp4.

const IMAGE_ID = "a".repeat(24);
const IMAGE_NO_URL_ID = "a1".repeat(12);
const VIDEO_ID = "b".repeat(24);
const PROJECT_ID = "e".repeat(32);
const MODEL_S = "seedance2.5-S（全参考）";

const motionStudioSrc = await readFile(
  new URL("../motion-studio.js", import.meta.url),
  "utf8",
);
const motionServiceSrc = await readFile(
  new URL("../motion-service.mjs", import.meta.url),
  "utf8",
);
const uiHtml = await readFile(new URL("../ui.html", import.meta.url), "utf8");
const motionSection = uiHtml.match(
  /<section[^>]*id="motion-studio"[\s\S]*?<\/section>/,
)?.[0];
assert.ok(motionSection, "section motion-studio harus ada di ui.html");

function assetStore() {
  return new Map([
    [
      IMAGE_ID,
      {
        id: IMAGE_ID,
        kind: "image",
        name: "karakter.png",
        providerReference: "https://contoh.invalid/karakter.png",
      },
    ],
    [
      IMAGE_NO_URL_ID,
      { id: IMAGE_NO_URL_ID, kind: "image", name: "tanpa-url.png" },
    ],
    [
      VIDEO_ID,
      {
        id: VIDEO_ID,
        kind: "video",
        name: "gerak.mp4",
        providerReference: "https://contoh.invalid/gerak.mp4",
      },
    ],
  ]);
}

function stubHash(input) {
  return createHash("sha256")
    .update(JSON.stringify([input.model, input.prompt, input.assets]))
    .digest("hex");
}

function makeEngine({ jobs = [], quote = 50000 } = {}) {
  const store = assetStore();
  const missing = (input) =>
    (input.assets || [])
      .map((r) => r.assetId)
      .filter((id) => !store.get(id)?.providerReference);
  return {
    store,
    async prepare(input) {
      return {
        input: {
          model: input.model,
          mode: input.mode,
          prompt: input.prompt,
          duration: input.duration,
          ratio: input.ratio,
          resolution: input.resolution,
          generateAudio: false,
          watermark: false,
          assets: input.assets,
        },
        requestHash: stubHash(input),
        missingReferences: missing(input),
        provider: "hubmodel",
        model: input.model,
      };
    },
    async submit({ input, consent, expectedRequestHash }, projectId, source) {
      if (consent !== "I_ACCEPT_PROVIDER_CHARGES")
        throw Object.assign(new Error("VIDEO_COST_CONSENT_REQUIRED"), {
          code: "VIDEO_COST_CONSENT_REQUIRED",
          status: 403,
        });
      if (!["motion_camera", "motion_reference"].includes(source))
        throw Object.assign(new Error("VIDEO_SOURCE_INVALID"), {
          code: "VIDEO_SOURCE_INVALID",
          status: 422,
        });
      if (expectedRequestHash !== stubHash(input))
        throw Object.assign(new Error("VIDEO_REQUEST_CHANGED"), {
          code: "VIDEO_REQUEST_CHANGED",
          status: 409,
        });
      if (missing(input).length)
        throw Object.assign(
          new Error("VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE"),
          {
            code: "VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE",
            status: 409,
          },
        );
      return {
        id: "c".repeat(24),
        status: "waiting",
        source,
        model: input.model,
        projectId,
      };
    },
    motionJobs(projectId) {
      return jobs.filter((j) => j.projectId === projectId);
    },
    async list() {
      return {
        provider: "hubmodel",
        enabled: true,
        capabilityVerified: true,
        autoActivation: false,
        availableModels: [MODEL_S],
        managed: false,
        jobs,
      };
    },
    control() {
      return {
        routes: [
          { id: "hubmodel", quote, credit: 100000, enabled: true },
        ],
      };
    },
  };
}

function makeService(engine) {
  return createMotionService({
    videoEngine: engine,
    seedance: { resolveAsset: (id) => engine.store.get(id) ?? null },
    currentProject: async () => PROJECT_ID,
    catalog: () => videoCatalog(),
  });
}

const cameraBody = (overrides = {}) => ({
  prompt: "Karakter berjalan pelan ke arah kamera.",
  motionSpec: {
    mode: "camera",
    imageId: IMAGE_ID,
    videoId: null,
    cameraMove: "Slow push-in",
    sceneSource: "image",
  },
  settings: {
    model: MODEL_S,
    duration: 5,
    ratio: "9:16",
    resolution: "720p",
    generateAudio: false,
  },
  expectedProjectId: PROJECT_ID,
  ...overrides,
});
const referenceBody = (overrides = {}) => ({
  ...cameraBody(),
  motionSpec: {
    mode: "reference",
    imageId: IMAGE_ID,
    videoId: VIDEO_ID,
    cameraMove: "Slow Dolly In",
    sceneSource: "video",
  },
  ...overrides,
});

test("compileMotion camera: mode reference, gambar awal, tanpa watermark", () => {
  const out = compileMotion(
    "Karakter berjalan pelan.",
    {
      mode: "camera",
      imageId: IMAGE_ID,
      videoId: null,
      cameraMove: "Slow push-in",
      sceneSource: "image",
    },
    {
      model: MODEL_S,
      duration: 5,
      ratio: "9:16",
      resolution: "720p",
      generateAudio: false,
    },
    (id) => assetStore().get(id) ?? null,
  );
  assert.equal(out.mode, "reference");
  assert.equal(out.watermark, false);
  assert.equal(out.generateAudio, false);
  assert.deepEqual(out.assets, [
    { assetId: IMAGE_ID, role: "reference_image" },
  ]);
  assert.match(out.prompt, /Slow push-in/);
  assert.match(out.prompt, /ACTION \/ CONTINUITY: Karakter berjalan pelan\./);
  assert.equal(out.duration, 5);
  assert.equal(out.ratio, "9:16");
  assert.equal(out.resolution, "720p");
});

test("compileMotion reference: video referensi + sceneSource video", () => {
  const out = compileMotion(
    "Ikuti ritme gerakan video.",
    {
      mode: "reference",
      imageId: IMAGE_ID,
      videoId: VIDEO_ID,
      cameraMove: "Slow Dolly In",
      sceneSource: "video",
    },
    {
      model: MODEL_S,
      duration: 5,
      ratio: "9:16",
      resolution: "720p",
      generateAudio: false,
    },
    (id) => assetStore().get(id) ?? null,
  );
  assert.deepEqual(out.assets, [
    { assetId: IMAGE_ID, role: "reference_image" },
    { assetId: VIDEO_ID, role: "reference_video" },
  ]);
  assert.match(out.prompt, /@Video 1/);
  assert.match(out.prompt, /Preserve the video environment/);
  assert.match(out.prompt, /exact performance replication is not a supported parameter/);
});

test("mode character ditolak MOTION_CONTROL_NOT_SUPPORTED", () => {
  assert.throws(
    () =>
      compileMotion(
        "Tiru gerakan.",
        {
          mode: "character",
          imageId: IMAGE_ID,
          videoId: null,
          cameraMove: "Slow push-in",
          sceneSource: "image",
        },
        { model: MODEL_S, duration: 5, ratio: "9:16", resolution: "720p" },
        (id) => assetStore().get(id) ?? null,
      ),
    (e) => e.code === "MOTION_CONTROL_NOT_SUPPORTED" && e.status === 422,
  );
  // normalizeMotionSpec menerima mode character (gemboknya di compileMotion).
  assert.equal(
    normalizeMotionSpec({ mode: "character", cameraMove: "Slow push-in" })
      .mode,
    "character",
  );
});

test("prompt pengguna >3000 karakter ditolak MOTION_PROMPT_INVALID", () => {
  assert.throws(
    () =>
      compileMotion(
        "x".repeat(3001),
        {
          mode: "camera",
          imageId: IMAGE_ID,
          videoId: null,
          cameraMove: "Slow push-in",
          sceneSource: "image",
        },
        { model: MODEL_S, duration: 5, ratio: "9:16", resolution: "720p" },
        (id) => assetStore().get(id) ?? null,
      ),
    (e) => e.code === "MOTION_PROMPT_INVALID" && e.status === 422,
  );
});

test("prompt terkompilasi: prompt 3000 karakter tetap <=20000 untuk semua gerakan", async () => {
  // Batas keras 20000 di motion.mjs (keputusan Mas 2 Des 2026: cap gerak
  // naik dari 4000 ke 20000, samakan dengan batas prompt video Hubmodel).
  // Tidak terjangkau dengan cameraLore saat ini (terukur maks 3515) karena
  // prompt sudah dibatasi 3000 duluan; tes ini mengunci batas atas itu,
  // plus keberadaan guard-nya di sumber.
  for (const move of movements) {
    const out = compileMotion(
      "x".repeat(3000),
      {
        mode: "reference",
        imageId: IMAGE_ID,
        videoId: VIDEO_ID,
        cameraMove: move,
        sceneSource: "image",
      },
      { model: MODEL_S, duration: 5, ratio: "9:16", resolution: "720p" },
      (id) => assetStore().get(id) ?? null,
    );
    assert.ok(
      out.prompt.length <= 20000,
      `${move}: ${out.prompt.length} > 20000`,
    );
  }
  const motionSrc = await readFile(
    new URL("../../../packages/workflow/src/motion.mjs", import.meta.url),
    "utf8",
  );
  assert.match(motionSrc, /MOTION_PROMPT_TOO_LONG/);
  assert.match(motionSrc, /compiled\.length > 20000/);
});

test("45 gerakan kamera unik: 9 nama lama + 36 label cameraLore", () => {
  assert.equal(movements.length, 45);
  assert.equal(new Set(movements).size, 45);
  assert.equal(cameraLore.movements.length, 36);
  for (const label of cameraLore.movements.map((r) => r.label))
    assert.ok(movements.includes(label), `hilang: ${label}`);
  for (const name of [
    "Locked camera",
    "Slow push-in",
    "Slow pull-out",
    "Pan reveal",
    "Tilt reveal",
    "Side tracking",
    "Follow shot",
    "Short arc",
    "Optical zoom",
  ])
    assert.ok(movements.includes(name), `hilang: ${name}`);
  assert.equal(
    typeof cameraLore.instruction("Slow Dolly In"),
    "string",
  );
  assert.ok(cameraLore.instruction("Slow Dolly In").length > 10);
});

test("daftar gerakan cadangan di motion-studio.js identik dengan movements asli", () => {
  const match = motionStudioSrc.match(
    /const FALLBACK_MOVEMENTS = (\[[\s\S]*?\]);/,
  );
  assert.ok(match, "FALLBACK_MOVEMENTS harus ada");
  // Daftar sumber memakai trailing comma (bukan JSON murni).
  assert.deepEqual(JSON.parse(match[1].replace(/,\s*]$/, "]")), movements);
});

test("tidak ada string Aragi di motion-studio.js dan motion-service.mjs", () => {
  for (const [name, src] of [
    ["motion-studio.js", motionStudioSrc],
    ["motion-service.mjs", motionServiceSrc],
  ]) {
    assert.ok(!src.includes("Aragi"), `${name} mengandung "Aragi"`);
    assert.ok(!src.includes("aragi-"), `${name} mengandung "aragi-"`);
  }
  assert.match(motionStudioSrc, /window\.DramasakuMotionStudio/);
  assert.match(motionStudioSrc, /window\.DramasakuImageStudio/);
  assert.match(motionStudioSrc, /window\.dramasakuCredits/);
  assert.ok(!motionStudioSrc.includes("AragiMotionStudio"));
  assert.ok(!motionStudioSrc.includes("aragiCredits"));
});

test("nama file unduhan memakai dramasaku-motion-", () => {
  assert.match(motionStudioSrc, /dramasaku-motion-/);
  assert.ok(!motionStudioSrc.includes("aragi-motion-"));
  assert.match(motionStudioSrc, /"dramasaku-motion-" \+ job\.id \+ "\.mp4"/);
});

test("motion-studio.js memakai endpoint motion + impor gambar + aset media", () => {
  for (const path of [
    "/api/motion/status",
    "/api/motion/preview",
    "/api/motion/generate",
    "/api/image-studio/import",
    "/api/seedance/assets",
  ])
    assert.ok(motionStudioSrc.includes(path), `hilang: ${path}`);
  assert.match(motionStudioSrc, /\/workflow-core\/index\.mjs/);
  assert.match(motionStudioSrc, /\/workflow-core\/motion\.mjs/);
  assert.match(motionStudioSrc, /I_ACCEPT_PROVIDER_CHARGES/);
  assert.match(motionStudioSrc, /expectedRequestHash/);
  assert.match(motionStudioSrc, /expectedQuote/);
});

test("motion-service status(): gembok character + jobs gerak + katalog", async () => {
  const jobs = [
    {
      id: "c".repeat(24),
      status: "ready",
      source: "motion_camera",
      projectId: PROJECT_ID,
    },
  ];
  const service = makeService(makeEngine({ jobs }));
  const out = await service.status();
  assert.equal(out.dedicatedMotionControl, false);
  assert.equal(out.dedicatedState, "MOTION_CONTROL_NOT_SUPPORTED");
  assert.deepEqual(out.jobs, jobs);
  assert.deepEqual(out.live.jobs, jobs);
  assert.ok(Array.isArray(out.catalog.models));
  assert.ok(out.catalog.models.length > 0);
  assert.ok(
    out.catalog.models.every((m) => m.modes.includes("reference")),
  );
  assert.ok(out.catalog.models.every((m) => m.supportsAudio === false));
});

test("motion-service preview(): hash + quote + tanpa referensi hilang", async () => {
  const service = makeService(makeEngine());
  const out = await service.preview(cameraBody());
  assert.equal(out.paidCalls, 0);
  assert.equal(out.projectId, PROJECT_ID);
  assert.equal(out.quote, 50000);
  assert.deepEqual(out.missingReferences, []);
  assert.equal(typeof out.requestHash, "string");
  assert.equal(out.requestHash.length, 64);
  assert.equal(out.input.mode, "reference");
  assert.equal(out.input.watermark, false);
});

test("motion-service preview(): referensi tanpa URL dilaporkan, bukan dilempar", async () => {
  const service = makeService(makeEngine());
  const out = await service.preview(
    cameraBody({
      motionSpec: {
        mode: "camera",
        imageId: IMAGE_NO_URL_ID,
        videoId: null,
        cameraMove: "Slow push-in",
        sceneSource: "image",
      },
    }),
  );
  assert.deepEqual(out.missingReferences, [IMAGE_NO_URL_ID]);
  assert.equal(typeof out.requestHash, "string");
});

test("motion-service preview(): character dan prompt >3000 ditolak", async () => {
  const service = makeService(makeEngine());
  await assert.rejects(
    () =>
      service.preview(
        cameraBody({
          motionSpec: {
            mode: "character",
            imageId: IMAGE_ID,
            videoId: null,
            cameraMove: "Slow push-in",
            sceneSource: "image",
          },
        }),
      ),
    (e) => e.code === "MOTION_CONTROL_NOT_SUPPORTED",
  );
  await assert.rejects(
    () => service.preview(cameraBody({ prompt: "x".repeat(3001) })),
    (e) => e.code === "MOTION_PROMPT_INVALID",
  );
});

test("motion-service generate(): camera -> motion_camera, reference -> motion_reference", async () => {
  const engine = makeEngine();
  const service = makeService(engine);
  const preview = await service.preview(cameraBody());
  const out = await service.generate({
    ...cameraBody(),
    expectedRequestHash: preview.requestHash,
    expectedQuote: preview.quote,
    consent: "I_ACCEPT_PROVIDER_CHARGES",
  });
  assert.equal(out.job.source, "motion_camera");
  assert.equal(out.job.projectId, PROJECT_ID);

  const previewRef = await service.preview(referenceBody());
  const outRef = await service.generate({
    ...referenceBody(),
    expectedRequestHash: previewRef.requestHash,
    expectedQuote: previewRef.quote,
    consent: "I_ACCEPT_PROVIDER_CHARGES",
  });
  assert.equal(outRef.job.source, "motion_reference");
});

test("motion-service generate(): tolak bila expectedRequestHash berubah", async () => {
  const service = makeService(makeEngine());
  await assert.rejects(
    () =>
      service.generate({
        ...cameraBody(),
        expectedRequestHash: "0".repeat(64),
        expectedQuote: 50000,
        consent: "I_ACCEPT_PROVIDER_CHARGES",
      }),
    (e) => e.code === "VIDEO_REQUEST_CHANGED" && e.status === 409,
  );
});

test("motion-service generate(): tolak bila referensi tanpa URL publik", async () => {
  const service = makeService(makeEngine());
  const preview = await service.preview(
    cameraBody({
      motionSpec: {
        mode: "camera",
        imageId: IMAGE_NO_URL_ID,
        videoId: null,
        cameraMove: "Slow push-in",
        sceneSource: "image",
      },
    }),
  );
  assert.deepEqual(preview.missingReferences, [IMAGE_NO_URL_ID]);
  await assert.rejects(
    () =>
      service.generate({
        ...cameraBody({
          motionSpec: {
            mode: "camera",
            imageId: IMAGE_NO_URL_ID,
            videoId: null,
            cameraMove: "Slow push-in",
            sceneSource: "image",
          },
        }),
        expectedRequestHash: preview.requestHash,
        expectedQuote: preview.quote,
        consent: "I_ACCEPT_PROVIDER_CHARGES",
      }),
    (e) => e.code === "VIDEO_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE",
  );
});

test("motion-service generate(): tolak bila proyek berubah dan bila tanpa consent", async () => {
  const service = makeService(makeEngine());
  const preview = await service.preview(cameraBody());
  await assert.rejects(
    () =>
      service.generate({
        ...cameraBody(),
        expectedProjectId: "f".repeat(32),
        expectedRequestHash: preview.requestHash,
        expectedQuote: preview.quote,
        consent: "I_ACCEPT_PROVIDER_CHARGES",
      }),
    (e) => e.code === "PROJECT_CHANGED_RELOAD" && e.status === 409,
  );
  await assert.rejects(
    () =>
      service.generate({
        ...cameraBody(),
        expectedRequestHash: preview.requestHash,
        expectedQuote: preview.quote,
        consent: "TIDAK_SETUJU",
      }),
    (e) => e.code === "VIDEO_COST_CONSENT_REQUIRED" && e.status === 403,
  );
});

test("createMotionService menolak konfigurasi tidak lengkap", () => {
  assert.throws(
    () => createMotionService({}),
    (e) => e.code === "MOTION_SERVICE_CONFIG_INVALID",
  );
});

test("ui.html section motion-studio: elemen lengkap + prompt maxlength 3000", () => {
  const promptTag = motionSection.match(
    /<textarea[^>]*id="motion-prompt"[^>]*>/,
  );
  assert.ok(promptTag, "motion-prompt harus ada");
  assert.match(promptTag[0], /maxlength="3000"/);
  for (const id of [
    "motion-kind",
    "motion-image",
    "motion-image-file",
    "motion-image-preview",
    "motion-image-url",
    "motion-image-bind",
    "motion-reference-controls",
    "motion-video",
    "motion-video-file",
    "motion-video-preview",
    "motion-video-url",
    "motion-video-bind",
    "motion-scene-source",
    "motion-camera",
    "motion-camera-guide",
    "motion-model",
    "motion-duration",
    "motion-ratio",
    "motion-resolution",
    "motion-audio",
    "motion-capability",
    "motion-preview",
    "motion-save",
    "motion-generate",
    "motion-compiled",
    "motion-briefs",
    "motion-result",
    "motion-refresh",
    "motion-jobs",
    "motion-status",
  ])
    assert.ok(
      motionSection.includes(`id="${id}"`) ||
        motionSection.includes(`name="${id}"`),
      `hilang: ${id}`,
    );
  for (const value of ["camera", "reference", "character"])
    assert.ok(
      motionSection.includes(`value="${value}"`),
      `radio hilang: ${value}`,
    );
  assert.ok(!motionSection.includes("Aragi"), "section mengandung Aragi");
  assert.ok(!motionSection.includes("<script"), "section tidak boleh punya script");
  assert.match(motionSection, /maxlength="3000"/);
  assert.ok(!motionSection.includes('maxlength="4000"'));
});
