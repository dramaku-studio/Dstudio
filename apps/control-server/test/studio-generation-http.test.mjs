import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { createLocalConsole } from "../server.mjs";
const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVXsAAAAASUVORK5CYII=",
    "base64",
  ),
  mp4 = await readFile(
    new URL("../../../fixtures/fixture-video.mp4", import.meta.url),
  );
test("Studio Image HTTP generates from references into downloadable assets; Motion is direct and dedicated transfer is server-gated", async () => {
  const root = await mkdtemp(join(tmpdir(), "studio-generation-http-"));
  let imagePosts = 0,
    videoPosts = 0;
  const app = createLocalConsole({
    port: 55000 + Math.floor(Math.random() * 2000),
    adminToken: "studio-generation-http-fixture",
    vaultKey: randomBytes(32).toString("base64"),
    vaultFile: join(root, "vault"),
    aiideAutoActivate: true,
    imageEnabled: true,
    keyTestFetchImpl: async () =>
      Response.json({
        data: [{ id: "gpt-image-2" }, { id: "dreamina-seedance-2-0-hc" }],
      }),
    imageFetchImpl: async (url, opts) => {
      imagePosts++;
      assert(url.endsWith("/images/edits"));
      assert(opts.body instanceof FormData);
      assert.equal(opts.body.getAll("image").length, 1);
      return Response.json({ data: [{ b64_json: png.toString("base64") }] });
    },
    aiideVideoFetchImpl: async (url, opts) => {
      if (opts.method === "POST") {
        videoPosts++;
        const payload = JSON.parse(opts.body);
        if (videoPosts === 1)
          assert.equal(
            payload.metadata.first_frame_image,
            "https://ark-project.tos-cn-beijing.volces.com/doc_image/fixture.png",
          );
        else
          assert.deepEqual(
            payload.metadata.content.map((r) => r.role),
            ["reference_image", "reference_video"],
          );
        return Response.json({ task_id: "task_motion_fixture_" + videoPosts });
      }
      if (url.includes("/v1/video/generations/"))
        return Response.json({
          status: "SUCCESS",
          data: {
            data: {
              content: {
                video_url:
                  "https://ark-acg-ap-southeast-1.tos-ap-southeast-1.volces.com/video/result.mp4",
              },
            },
          },
        });
      return new Response(mp4, { headers: { "content-type": "video/mp4" } });
    },
  });
  try {
    await app.listen();
    const base = "http://127.0.0.1:" + app.server.address().port;
    let cookie = "",
      csrf = "";
    async function call(path, body) {
      const r = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie,
          origin: base,
          "content-type": "application/json",
          "x-dramasaku-csrf": csrf,
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.headers.get("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      const data = await r.json();
      if (data.csrf) csrf = data.csrf;
      return { status: r.status, data };
    }
    assert.equal((await call("/api/images/status")).status, 401);
    await call("/api/login", { token: "studio-generation-http-fixture" });
    await app.keyPools.add({
      group: "video",
      provider: "aiide",
      label: "Mock studio key",
      secret: "mock-studio-key-NOT-A-REAL-SECRET",
      dailyLimit: null,
    });
    const asset = await app.seedance.addAsset(png, "character.png");
    await app.seedance.inspectAsset(asset.id);
    await app.seedance.bindReference(
      asset.id,
      "https://ark-project.tos-cn-beijing.volces.com/doc_image/fixture.png",
    );
    const live = (await call("/api/images/status")).data;
    assert.deepEqual(live.availableModels, ["gpt-image-2"]);
    const input = {
        model: "gpt-image-2",
        prompt: "@Image 1 at a window.",
        references: [asset.id],
      },
      preview = (await call("/api/images/preview", input)).data;
    const gen = {
      input,
      token: "f".repeat(24),
      expectedProjectId: null,
      expectedRequestHash: preview.requestHash,
      expectedKeyId: live.keyId,
      consent: "I_ACCEPT_PROVIDER_CHARGES",
    };
    const started = await call("/api/images/generate", gen);
    assert.equal(started.status, 202);
    let job;
    for (let i = 0; i < 100; i++) {
      job = (await call("/api/images/status")).data.jobs[0];
      if (job.status === "ready") break;
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(job.status, "ready");
    const media = await fetch(
      base + "/api/images/jobs/" + job.id + "/media?download=1",
      { headers: { cookie } },
    );
    assert.equal(media.status, 200);
    assert.match(media.headers.get("content-disposition"), /attachment/);
    assert.deepEqual(Buffer.from(await media.arrayBuffer()), png);
    await call("/api/images/generate", gen);
    assert.equal(imagePosts, 1);
    const motion = {
      expectedProjectId: null,
      prompt: "She turns gently toward the window.",
      motionSpec: {
        mode: "camera",
        imageId: asset.id,
        cameraMove: "Slow push-in",
      },
      settings: {
        model: "dreamina-seedance-2-0-hc",
        duration: 5,
        resolution: "480p",
        ratio: "16:9",
        generateAudio: false,
      },
    };
    assert.equal(
      (
        await call("/api/motion/generate", {
          ...motion,
          motionSpec: { ...motion.motionSpec, mode: "character" },
          consent: "I_ACCEPT_PROVIDER_CHARGES",
        })
      ).data.error,
      "MOTION_CONTROL_NOT_SUPPORTED",
    );
    assert.equal(videoPosts, 0);
    const checked = await call("/api/motion/preview", motion);
    assert.equal(checked.status, 200);
    assert.equal(checked.data.paidCalls, 0);
    const submitted = await call("/api/motion/generate", {
      ...motion,
      expectedRequestHash: checked.data.requestHash,
      consent: "I_ACCEPT_PROVIDER_CHARGES",
    });
    assert.equal(submitted.status, 202);
    assert.equal(videoPosts, 1);
    assert.equal(submitted.data.job.source, "motion_camera");
    await app.aiideVideo.check(submitted.data.job.id);
    const result = (await call("/api/motion/status")).data;
    assert.equal(result.live.jobs[0].status, "ready");
    assert.equal(result.dedicatedMotionControl, false);
    assert.equal(imagePosts, 1);
    assert.equal(videoPosts, 1);
    const driving = await app.seedance.addAsset(mp4, "motion.mp4");
    await app.seedance.inspectAsset(driving.id);
    await app.seedance.bindReference(
      driving.id,
      "https://ark-project.tos-cn-beijing.volces.com/doc_video/fixture.mp4",
    );
    motion.motionSpec = {
      ...motion.motionSpec,
      mode: "reference",
      videoId: driving.id,
      sceneSource: "video",
    };
    const rp = await call("/api/motion/preview", motion);
    assert.equal(rp.status, 200);
    assert.deepEqual(
      rp.data.input.assets.map((r) => r.role),
      ["reference_image", "reference_video"],
    );
    assert.equal(videoPosts, 1);
    const withoutConsent = await call("/api/motion/generate", {
      ...motion,
      expectedRequestHash: rp.data.requestHash,
    });
    assert.equal(withoutConsent.status, 403);
    assert.equal(videoPosts, 1);
    const generated = await call("/api/motion/generate", {
      ...motion,
      expectedRequestHash: rp.data.requestHash,
      consent: "I_ACCEPT_PROVIDER_CHARGES",
    });
    assert.equal(generated.status, 202);
    assert.equal(generated.data.job.source, "motion_reference");
    assert.equal(videoPosts, 2);
    await app.aiideVideo.check(generated.data.job.id);
    assert.equal(
      (await call("/api/motion/status")).data.live.jobs[0].status,
      "ready",
    );
  } finally {
    await new Promise((r) => app.server.close(r));
    await rm(root, { recursive: true, force: true });
  }
});
