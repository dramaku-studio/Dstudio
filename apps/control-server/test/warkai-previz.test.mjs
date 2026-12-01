import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { warkaiBridge } from "../warkai-previz.mjs";
import { planPreviz } from "../previz-plan.mjs";

test("local handoff survives restart, checks revision ownership and verifies downloaded bytes", async (t) => {
  const root = await mkdtemp(tmpdir() + "/aragi-wk-test-"),
    bytes = Buffer.from("test-video");
  const jobs = new Map();
  let submits = 0,
    corrupt = false;
  const service = http.createServer(async (req, res) => {
    const [, , , , id, action] = req.url.split("/");
    if (req.method === "POST") {
      let body = "";
      for await (const part of req) body += part;
      const { plan, width, height } = JSON.parse(body);
      assert.deepEqual([width, height], [720, 1280]);
      submits++;
      const fresh = randomUUID();
      jobs.set(fresh, { plan });
      res.end(JSON.stringify({ id: fresh }));
      return;
    }
    const j = jobs.get(id);
    if (!j) {
      res.writeHead(404).end();
      return;
    }
    if (action === "snapshot") {
      res.end(JSON.stringify({ aragiPlan: j.plan }));
      return;
    }
    if (action === "clips") {
      res.end(corrupt ? "bad" : bytes);
      return;
    }
    res.end(
      JSON.stringify({
        schema: "warkai.previz.batch.v1",
        id,
        mode: "clean",
        status: "ready",
        fps: 24,
        projectName: "QA",
        clips: [
          {
            clipId: "CL001",
            order: 1,
            status: "ready",
            startFrame: 0,
            endFrameExclusive: 96,
            measured: {
              bytes: bytes.length,
              durationSeconds: 4,
              sha256: createHash("sha256").update(bytes).digest("hex"),
            },
          },
        ],
      }),
    );
  });
  await new Promise((r) => service.listen(0, "127.0.0.1", r));
  t.after(async () => {
    await new Promise((r) => service.close(r));
    await rm(root, { recursive: true, force: true });
  });
  const port = service.address().port,
    api = warkaiBridge(root, port);
  const plan = planPreviz({
    story: "Mira menutup pintu.",
    ratio: "9:16",
    seconds: 4,
    model: "Seedance2.5 · 720P（全参考）",
  });
  const first = await api.submit("one", plan);
  assert.equal((await api.submit("one", plan)).id, first.id);
  assert.equal(submits, 1);
  const revised = randomUUID();
  jobs.set(revised, jobs.get(first.id));
  const reopened = warkaiBridge(root, port);
  await assert.rejects(reopened.status("two", first.id), {
    code: "WARKAI_BATCH_MISSING",
  });
  await assert.rejects(
    reopened.attach({ ownerId: "two", role: "operator" }, revised),
    { code: "WARKAI_BATCH_MISSING" },
  );
  await reopened.attach({ ownerId: "one", role: "operator" }, revised);
  assert.equal((await reopened.list("one")).length, 2);
  const file = await reopened.media("one", revised, 1);
  let value = "";
  for await (const chunk of file.stream) value += chunk;
  assert.equal(value, bytes.toString());
  await file.cleanup();
  corrupt = true;
  await assert.rejects(reopened.media("one", revised, 1), {
    code: "WARKAI_MEDIA_INVALID",
  });
});
