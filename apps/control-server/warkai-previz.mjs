import { createHash, randomUUID } from "node:crypto";
import { createWriteStream, createReadStream } from "node:fs";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const error = (code, status) =>
  Object.assign(new Error(code), { code, status });
export function warkaiBridge(root, port = 4318) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("WARKAI_PORT_INVALID");
  const origin = "http://127.0.0.1:" + port;
  const batches = "/api/previz/batches";
  const registry = (owner) =>
    join(root, createHash("sha256").update(owner).digest("hex") + ".json");
  async function history(owner) {
    try {
      return JSON.parse(await readFile(registry(owner), "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return [];
      throw e;
    }
  }
  async function remember(owner, entry) {
    const entries = await history(owner);
    if (!entries.some((e) => e.id === entry.id)) {
      await mkdir(root, { recursive: true, mode: 0o700 });
      const dest = registry(owner),
        temp = dest + "." + randomUUID();
      await writeFile(temp, JSON.stringify([entry, ...entries]), {
        mode: 0o600,
      });
      await rename(temp, dest);
    }
  }
  async function request(path, payload) {
    let response;
    try {
      response = await fetch(origin + path, {
        method: payload ? "POST" : "GET",
        headers: payload ? { "content-type": "application/json" } : {},
        body: payload ? JSON.stringify(payload) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw error("WARKAI_OFFLINE", 503);
    }
    if (!response.ok) {
      await response.body?.cancel();
      throw error(
        response.status === 404
          ? "WARKAI_BATCH_MISSING"
          : "WARKAI_REQUEST_REJECTED",
        response.status === 404 ? 404 : 422,
      );
    }
    return response;
  }
  async function manifest(id) {
    if (!uuid.test(id)) throw error("WARKAI_INVALID_BATCH", 422);
    const data = await (await request(batches + "/" + id)).json();
    if (
      data.id !== id ||
      data.mode !== "clean" ||
      data.schema !== "warkai.previz.batch.v1" ||
      !Array.isArray(data.clips)
    )
      throw error("WARKAI_CLEAN_REQUIRED", 422);
    return data;
  }
  async function owned(owner, id) {
    if (!(await history(owner)).some((e) => e.id === id))
      throw error("WARKAI_BATCH_MISSING", 404);
    return manifest(id);
  }
  function view(m) {
    return {
      id: m.id,
      title: m.projectName,
      status: m.status,
      revision: m.revision,
      studioUrl: origin + "/?batch=" + m.id,
      fps: m.fps,
      visualReview: m.visualReview,
      clips: m.clips
        .map((c) => ({
          id: c.clipId,
          order: c.order,
          startFrame: c.startFrame,
          endFrameExclusive: c.endFrameExclusive,
          status: c.status,
          seconds: c.measured?.durationSeconds ?? c.durationSeconds,
          media:
            c.status === "ready"
              ? "/api/previz/batches/" + m.id + "/clips/" + c.order
              : null,
        }))
        .sort((a, b) => a.order - b.order),
    };
  }
  async function submit(owner, plan) {
    const digest = createHash("sha256")
      .update(JSON.stringify(plan))
      .digest("hex");
    const prior = (await history(owner)).find((e) => e.digest === digest);
    if (prior) return view(await manifest(prior.id));
    if (plan.durationSeconds > 1800 || plan.shots.length > 120)
      throw error("WARKAI_CAPACITY", 422);
    const handoff = randomUUID(),
      [x, y] = plan.ratio.split(":").map(Number),
      unit = 2 * Math.floor(640 / Math.max(x, y));
    const b = await (
      await request(batches, {
        plan: { ...plan, handoff },
        mode: "clean",
        width: x * unit,
        height: y * unit,
      })
    ).json();
    if (!uuid.test(b.id)) throw error("WARKAI_INVALID_BATCH", 502);
    await remember(owner, {
      id: b.id,
      handoff,
      digest,
      title: plan.source?.title || plan.shots[0].text.slice(0, 60),
    });
    return view(await manifest(b.id));
  }
  async function attach(session, id) {
    const entries = await history(session.ownerId);
    if (!uuid.test(id)) throw error("WARKAI_INVALID_BATCH", 422);
    if (!entries.some((e) => e.id === id)) {
      let handoff = null;
      if (session.role !== "admin") {
        const snap = await (
          await request(batches + "/" + id + "/snapshot")
        ).json();
        handoff = snap.aragiPlan?.handoff;
        if (!handoff || !entries.some((e) => e.handoff === handoff))
          throw error("WARKAI_BATCH_MISSING", 404);
      }
      const m = await manifest(id);
      await remember(session.ownerId, { id, handoff, title: m.projectName });
      return view(m);
    }
    return view(await manifest(id));
  }
  async function media(owner, id, order) {
    const m = await owned(owner, id),
      c = m.clips.find((c) => c.order === order);
    if (c?.status !== "ready") throw error("WARKAI_CLIP_PENDING", 409);
    const expected = c.measured;
    if (
      !Number.isSafeInteger(expected?.bytes) ||
      expected.bytes < 1 ||
      !/^[a-f0-9]{64}$/.test(expected.sha256)
    )
      throw error("WARKAI_MEDIA_INVALID", 502);
    const response = await request(
      batches + "/" + id + "/clips/" + order + "/video",
    );
    const folder = await mkdtemp(join(tmpdir(), "aragi-previz-")),
      path = join(folder, "clip.mp4");
    const cleanup = () => rm(folder, { recursive: true, force: true });
    try {
      let bytes = 0;
      const hash = createHash("sha256");
      await pipeline(
        response.body,
        new Transform({
          transform(chunk, enc, done) {
            bytes += chunk.length;
            if (bytes > expected.bytes)
              return done(error("WARKAI_MEDIA_INVALID", 502));
            hash.update(chunk);
            done(null, chunk);
          },
        }),
        createWriteStream(path, { mode: 0o600 }),
      );
      if (bytes !== expected.bytes || hash.digest("hex") !== expected.sha256)
        throw error("WARKAI_MEDIA_INVALID", 502);
      return { size: bytes, path, stream: createReadStream(path), cleanup };
    } catch (e) {
      await cleanup();
      throw e;
    }
  }
  return {
    submit,
    attach,
    media,
    status: async (owner, id) => view(await owned(owner, id)),
    list: async (owner) =>
      (await history(owner)).map(({ id, title }) => ({ id, title })),
  };
}
