import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createImageEngine } from "../image-engine.mjs";
import { createStudioCapabilities } from "../studio-capabilities.mjs";
import { createEncryptedKeyPools } from "../../../packages/security/src/key-pools.mjs";
import { createSeedanceLocalStore } from "../../../packages/media/src/seedance-local-store.mjs";
import {
  compileAiideImage,
  imageRequestBody,
} from "../../../packages/providers/src/aiide-image-plan.mjs";
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVXsAAAAASUVORK5CYII=",
  "base64",
);
async function harness(t, { reply } = {}) {
  const root = await mkdtemp(join(tmpdir(), "image-engine-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const assets = createSeedanceLocalStore({ root: join(root, "assets") });
  await assets.init();
  const pools = createEncryptedKeyPools({
    file: join(root, "keys"),
    key: randomBytes(32).toString("base64"),
  });
  const key = await pools.add({
    provider: "aiide",
    group: "video",
    label: "Image fixture",
    secret: "local-qa-NOT-A-REAL-KEY-123456",
    dailyLimit: null,
  });
  const caps = createStudioCapabilities({
    keyPools: pools,
    fetchImpl: async () => Response.json({ data: [{ id: "gpt-image-2" }] }),
  });
  let posts = 0,
    bodies = [];
  const make = () =>
    createImageEngine({
      root: join(root, "jobs"),
      assets,
      keyPools: pools,
      capabilities: caps,
      enabled: true,
      fetchImpl: async (url, opts) => {
        posts++;
        bodies.push({ url, body: opts.body });
        return reply
          ? reply(url, opts)
          : Response.json({ data: [{ b64_json: png.toString("base64") }] });
      },
    });
  const engine = make();
  await engine.init();
  return { root, assets, pools, key, engine, make, posts: () => posts, bodies };
}
async function wait(engine, project = "project-a") {
  for (let i = 0; i < 100; i++) {
    const s = await engine.status(project);
    if (s.jobs[0] && s.jobs[0].status !== "running") return s.jobs[0];
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("Image mock did not settle");
}
function request(x, input, token = "a".repeat(24)) {
  const preview = x.engine.preview(input, "project-a");
  return {
    input,
    token,
    expectedRequestHash: preview.requestHash,
    expectedKeyId: x.key.id,
    expectedProjectId: "project-a",
    consent: "I_ACCEPT_PROVIDER_CHARGES",
  };
}
test("text and local-file image requests return actual local previews/download bytes with one durable submission", async (t) => {
  const x = await harness(t),
    input = {
      model: "gpt-image-2",
      prompt: "Natural cinematic portrait.",
      references: [],
    };
  const req = request(x, input);
  await assert.rejects(
    x.engine.generate({ ...req, consent: null }, "project-a"),
    { code: "IMAGE_COST_CONSENT_REQUIRED" },
  );
  assert.equal(x.posts(), 0);
  await Promise.all([
    x.engine.generate(req, "project-a"),
    x.engine.generate(req, "project-a"),
  ]);
  let job = await wait(x.engine);
  assert.equal(job.status, "ready");
  assert.equal(x.posts(), 1);
  assert.deepEqual((await x.engine.media(job.id, "project-a")).bytes, png);
  assert.equal(x.assets.resolveAsset(job.assetId).generatedImageJobId, job.id);
  const ref = await x.assets.addAsset(png, "character.png", {
    projectId: "project-a",
  });
  input.references = [ref.id];
  input.prompt = "@Image 1 at the window.";
  await x.engine.generate(request(x, input, "b".repeat(24)), "project-a");
  job = await wait(x.engine);
  assert.equal(job.status, "ready");
  assert.equal(x.posts(), 2);
  assert(x.bodies[1].url.endsWith("/images/edits"));
  assert.equal(x.bodies[1].body.getAll("image").length, 1);
  assert.deepEqual(
    Buffer.from(await x.bodies[1].body.get("image").arrayBuffer()),
    png,
  );
  const restarted = x.make();
  await restarted.init();
  await restarted.generate(request(x, input, "b".repeat(24)), "project-a");
  assert.equal(x.posts(), 2);
  await assert.rejects(restarted.media(job.id, "another-project"), {
    code: "IMAGE_JOB_NOT_FOUND",
  });
});
test("ambiguous image POSTs are never retried after restart, changed account/project and missing references are rejected", async (t) => {
  const x = await harness(t, {
      reply: () => {
        throw Error("Simulated network loss");
      },
    }),
    input = {
      model: "gpt-image-2",
      prompt: "A studio interior.",
      references: [],
    },
    req = request(x, input);
  await assert.rejects(
    x.engine.generate({ ...req, expectedProjectId: "other" }, "project-a"),
    { code: "PROJECT_CHANGED_RELOAD" },
  );
  await assert.rejects(
    x.engine.generate({ ...req, expectedKeyId: "c".repeat(24) }, "project-a"),
    { code: "IMAGE_ACCOUNT_CHANGED" },
  );
  assert.equal(x.posts(), 0);
  await x.engine.generate(req, "project-a");
  assert.equal((await wait(x.engine)).status, "submission_unknown");
  const restarted = x.make();
  await restarted.init();
  await restarted.generate(req, "project-a");
  assert.equal(x.posts(), 1);
  await assert.rejects(
    restarted.generate({ ...req, token: "d".repeat(24) }, "project-a"),
    { code: "IMAGE_DUPLICATE_PENDING" },
  );
  assert.throws(() => compileAiideImage({ ...input, model: "undocumented" }));
  assert.throws(() => compileAiideImage({ ...input, prompt: "Use @Image 2" }), {
    code: "IMAGE_REFERENCE_TAG_UNBOUND",
  });
});
test("unapproved image result domains cannot fetch remote content or trigger a second generation", async (t) => {
  const x = await harness(t, {
    reply: () =>
      Response.json({
        data: [
          { url: "https://unverified.example/result.png?signature=private" },
        ],
      }),
  });
  const input = { model: "gpt-image-2", prompt: "A room." };
  await x.engine.generate(request(x, input), "project-a");
  const job = await wait(x.engine);
  assert.equal(job.status, "download_pending");
  assert.equal(job.resultHost, "unverified.example");
  assert.equal(x.posts(), 1);
  assert(!JSON.stringify(job).includes("signature"));
  await x.engine.check(job.id, "project-a");
  assert.equal(x.posts(), 1);
});

test("image restart recovers a saved result without paid resubmission and cleans expired private staging", async (t) => {
  const x = await harness(t);
  const input = { model: "gpt-image-2", prompt: "Recovery fixture." };
  await x.engine.generate(request(x, input), "project-a");
  const job = await wait(x.engine);
  assert.equal(job.status, "ready");
  const path = join(x.root, "jobs", "jobs.json"),
    record = JSON.parse(await readFile(path, "utf8"));
  record.jobs[0].status = "running";
  record.jobs[0].assetId = null;
  await writeFile(path, JSON.stringify(record));
  const recovered = x.make();
  await recovered.init();
  assert.equal((await recovered.status("project-a")).jobs[0].status, "ready");
  assert.equal(x.posts(), 1);
  record.jobs[0].status = "download_pending";
  record.jobs[0].resultUrl =
    "https://unverified.example/private.png?secret=not-shared";
  record.jobs[0].createdAt = "2000-01-01T00:00:00.000Z";
  await writeFile(path, JSON.stringify(record));
  await writeFile(join(x.root, "jobs", job.id + ".result"), png);
  const expired = x.make();
  await expired.init();
  assert.equal((await expired.status("project-a")).jobs[0].status, "expired");
  await assert.rejects(readFile(join(x.root, "jobs", job.id + ".result")), {
    code: "ENOENT",
  });
  assert(
    !JSON.stringify(JSON.parse(await readFile(path, "utf8"))).includes(
      "secret=not-shared",
    ),
  );
  assert.equal(x.posts(), 1);
});
