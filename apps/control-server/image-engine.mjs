import { importImage } from "./image-import.mjs";
/** One explicit image request per durable intent. No retry of a paid POST. */
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  lstat,
  rm,
} from "node:fs/promises";
import { join } from "node:path";
import { randomBytes, createHash } from "node:crypto";
import {
  compileAiideImage,
  imageRequestBody,
  AIIDE_IMAGE_MODELS,
} from "../../packages/providers/src/aiide-image-plan.mjs";
import { approvedAiideResultUrl } from "./aiide-video.mjs";
const bad = (code, status = 422) =>
    Object.assign(Error(code), { code, status }),
  idPattern = /^[a-f0-9]{24}$/;
async function readBounded(response, max) {
  if (!response.body) throw bad("IMAGE_RESPONSE_INVALID", 502);
  if (Number(response.headers.get("content-length")) > max)
    throw bad("IMAGE_RESPONSE_TOO_LARGE", 502);
  let n = 0;
  const parts = [],
    r = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      n += value.byteLength;
      if (n > max) {
        await r.cancel();
        throw bad("IMAGE_RESPONSE_TOO_LARGE", 502);
      }
      parts.push(Buffer.from(value));
    }
  } finally {
    r.releaseLock();
  }
  return Buffer.concat(parts);
}
export function createImageEngine({
  reserveCredit, releaseCredit, observeCredit,
  root,
  assets,
  keyPools,
  capabilities,
  fetchImpl = fetch,
  enabled = false,
  allowedMediaHosts = [],
} = {}) {
  const file = join(root, "jobs.json"),
    resultPath = (id) => join(root, id + ".result");
  const activeRequests = new Set();
  let jobs = [],
    chain = Promise.resolve();
  const serial = (fn) => {
    const p = chain.then(fn);
    chain = p.catch(() => {});
    return p;
  };
  const save = async () => {
    const tmp = file + "." + randomBytes(6).toString("hex");
    await writeFile(tmp, JSON.stringify({ schema: 1, jobs }), {
      flag: "wx",
      mode: 0o600,
    });
    await rename(tmp, file);
  };
  const pub = (j) => ({
    id: j.id,
    model: j.model,
    mode: j.mode,
    size: j.size,
    status: j.status,
    requestHash: j.requestHash,
    createdAt: j.createdAt,
    updatedAt: j.updatedAt,
    assetId: j.assetId && assets.resolveAsset(j.assetId) ? j.assetId : null,
    errorCode: j.errorCode || null,
    resultHost: j.resultHost || null,
    actualSize:
      j.assetId && assets.resolveAsset(j.assetId)?.width
        ? assets.resolveAsset(j.assetId).width +
          "x" +
          assets.resolveAsset(j.assetId).height
        : null,
  });
  const find = (id, projectId) => {
    const j = idPattern.test(id || "") && jobs.find((j) => j.id === id);
    if (!j || (j.projectId && j.projectId !== projectId))
      throw bad("IMAGE_JOB_NOT_FOUND", 404);
    return j;
  };
  async function archive(j) {
    try {
      const resultStat = await lstat(resultPath(j.id));
      if (
        !resultStat.isFile() ||
        resultStat.isSymbolicLink() ||
        resultStat.size > 10 * 1024 * 1024
      )
        throw bad("IMAGE_RESULT_CORRUPT");
      const bytes = await readFile(resultPath(j.id));
      if (
        j.resultSha &&
        createHash("sha256").update(bytes).digest("hex") !== j.resultSha
      )
        throw bad("IMAGE_RESULT_CORRUPT");
      await importImage(bytes, "result.png");
      const a = await assets.addAsset(
        bytes,
        "aragi-image-" +
          j.id +
          (bytes[0] === 255
            ? ".jpg"
            : bytes.toString("ascii", 0, 4) === "RIFF"
              ? ".webp"
              : ".png"),
        { projectId: j.projectId, generatedImageJobId: j.id },
      );
      if (a.kind !== "image") throw bad("IMAGE_RESULT_INVALID");
      await assets.inspectAsset(a.id);
      j.assetId = a.id;
      j.status = "ready";
      j.errorCode = null;
      await save();
      await rm(resultPath(j.id), { force: true }).catch(() => {});
    } catch (e) {
      j.status = "result_pending";
      j.errorCode = e.code || "IMAGE_ASSET_SAVE_FAILED";
    }
    j.updatedAt = new Date().toISOString();
    await save();
  }
  async function receiveUrl(j) {
    const url = approvedAiideResultUrl(j.resultUrl, allowedMediaHosts),
      r = await fetchImpl(url.href, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(30000),
        headers: { accept: "image/png,image/jpeg,image/webp" },
      });
    if (
      r.status !== 200 ||
      ![
        "image/png",
        "image/jpeg",
        "image/webp",
        "application/octet-stream",
      ].includes((r.headers.get("content-type") || "").split(";")[0])
    )
      throw bad("IMAGE_RESULT_DOWNLOAD_FAILED", 502);
    return readBounded(r, 10 * 1024 * 1024);
  }
  async function storeResult(j, bytes) {
    if (
      bytes.length < 12 ||
      bytes.length > 10 * 1024 * 1024 ||
      !(
        bytes
          .subarray(0, 8)
          .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        (bytes[0] === 255 && bytes[1] === 216) ||
        (bytes.toString("ascii", 0, 4) === "RIFF" &&
          bytes.toString("ascii", 8, 12) === "WEBP")
      )
    )
      throw bad("IMAGE_RESULT_INVALID", 502);
    await writeFile(resultPath(j.id), bytes, { flag: "wx", mode: 0o600 });
    j.resultSha = createHash("sha256").update(bytes).digest("hex");
    j.status = "result_pending";
    j.resultUrl = null;
    await save();
    await archive(j);
  }
  async function run(j, secret, request) {
    try {
      const r = await fetchImpl(j.endpoint, {
        method: "POST",
        headers: {
          authorization: "Bearer " + secret,
          accept: "application/json",
          ...request.headers,
        },
        body: request.body,
        redirect: "manual",
        signal: AbortSignal.timeout(180000),
      });
      if (
        r.status !== 200 ||
        !(r.headers.get("content-type") || "").startsWith("application/json")
      )
        throw bad("IMAGE_SUBMISSION_UNCERTAIN", 502);
      let body;
      try {
        body = JSON.parse(
          (await readBounded(r, 20 * 1024 * 1024)).toString("utf8"),
        );
      } catch {
        throw bad("IMAGE_RESPONSE_INVALID", 502);
      }
      const result = body.data?.[0];
      if (!result) throw bad("IMAGE_RESULT_INVALID", 502);
      observeCredit?.(j.id,{requestId:body.id||r.headers.get('x-request-id'),images:body.data.length,total_tokens:body.usage?.total_tokens});
      await serial(async () => {
        let bytes;
        if (typeof result.b64_json === "string" && result.b64_json) {
          if (
            !/^[A-Za-z0-9+/]+={0,2}$/.test(result.b64_json) ||
            result.b64_json.length > 14 * 1024 * 1024
          )
            throw bad("IMAGE_RESULT_INVALID", 502);
          bytes = Buffer.from(result.b64_json, "base64");
          if (bytes.toString("base64") !== result.b64_json)
            throw bad("IMAGE_RESULT_INVALID", 502);
        } else if (
          typeof result.url === "string" &&
          result.url.length <= 4000
        ) {
          const url = new URL(result.url);
          if (url.protocol !== "https:") throw bad("IMAGE_RESULT_INVALID", 502);
          j.resultUrl = result.url;
          j.resultHost = url.hostname;
          await save();
          bytes = await receiveUrl(j);
        } else throw bad("IMAGE_RESULT_INVALID", 502);
        await storeResult(j, bytes);
      });
    } catch (e) {
      await serial(async () => {
        j.status = j.resultUrl ? "download_pending" : "submission_unknown";
        j.errorCode = e.code || "IMAGE_SUBMISSION_UNCERTAIN";
        j.updatedAt = new Date().toISOString();
        await save();
      });
    }
  }
  return {
    async init() {
      await mkdir(root, { recursive: true, mode: 0o700 });
      try {
        const s = await lstat(file);
        if (!s.isFile() || s.isSymbolicLink() || s.size > 2_000_000)
          throw bad("IMAGE_HISTORY_CORRUPT");
        const data = JSON.parse(await readFile(file, "utf8"));
        if (
          data.schema !== 1 ||
          !Array.isArray(data.jobs) ||
          data.jobs.length > 500 ||
          data.jobs.some((j) => !idPattern.test(j.id))
        )
          throw bad("IMAGE_HISTORY_CORRUPT");
        jobs = data.jobs;
        for (const j of jobs) {
          if (j.status === "running" && j.resultUrl)
            j.status = "download_pending";
          if (j.status === "running") {
            const existing = assets
              .listAssets()
              .find(
                (a) =>
                  a.generatedImageJobId === j.id && a.projectId === j.projectId,
              );
            if (existing) {
              j.status = "ready";
              j.assetId = existing.id;
            } else
              try {
                const st = await lstat(resultPath(j.id));
                if (!st.isFile() || st.isSymbolicLink()) throw Error();
                j.status = "result_pending";
              } catch {
                j.status = "submission_unknown";
                j.errorCode = "IMAGE_INTERRUPTED_CHECK_PROVIDER";
              }
          }
          if (
            ["result_pending", "download_pending"].includes(j.status) &&
            Date.now() - Date.parse(j.createdAt) > 72 * 3600000
          ) {
            await rm(resultPath(j.id), { force: true });
            j.resultUrl = null;
            j.status = "expired";
          }
          if (j.status === "ready")
            await rm(resultPath(j.id), { force: true }).catch(() => {});
        }
        await save();
      } catch (e) {
        if (e.code !== "ENOENT") throw e;
        await save();
      }
    },
    drain() { return Promise.allSettled([...activeRequests]); },
    hasActiveRequests() {
      return jobs.some((j) => j.status === "running");
    },
    async cleanup() {
      return serial(async () => {
        let changed = false;
        for (const j of jobs)
          if (Date.now() - Date.parse(j.createdAt) > 72 * 3600000) {
            await rm(resultPath(j.id), { force: true }).catch(() => {});
            if (j.resultUrl) {
              j.resultUrl = null;
              changed = true;
            }
            if (j.status !== "ready" && j.status !== "expired") {
              j.status = "expired";
              changed = true;
            }
          }
        if (changed) await save();
      });
    },
    async status(projectId) {
      await chain;
      const connection = enabled
        ? await capabilities.status()
        : { configured: false, state: "offline", models: [] };
      await chain;
      return {
        enabled,
        configured: connection.configured,
        state: connection.state,
        provider: connection.provider || null,
        keyId: connection.keyId || null,
        keyLabel: connection.keyLabel || null,
        availableModels: connection.models,
        models: AIIDE_IMAGE_MODELS,
        autoRetry: false,
        liveVerified: false,
        jobs: jobs
          .filter((j) => !j.projectId || j.projectId === projectId)
          .slice(-30)
          .reverse()
          .map(pub),
      };
    },
    preview(input, projectId) {
      const plan = compileAiideImage(input, (id) => {
        const a = assets.resolveAsset(id);
        return a && (!a.projectId || a.projectId === projectId) ? a : null;
      });
      return {
        model: plan.input.model,
        mode: plan.mode,
        size: plan.input.size,
        requestHash: plan.requestHash,
        referenceCount: plan.files.length,
        endpoint: plan.endpoint,
        projectId,
        count: 1,
        paidCalls: 0,
      };
    },
    async generate(
      {
        input,
        consent,
        token,
        expectedRequestHash,
        approvedCap,
        expectedKeyId,
        expectedProjectId,
      },
      projectId,
    ) {
      if (!enabled) throw bad("IMAGE_LIVE_DISABLED", 403);
      if (expectedProjectId !== projectId)
        throw bad("PROJECT_CHANGED_RELOAD", 409);
      if (consent !== "I_ACCEPT_PROVIDER_CHARGES")
        throw bad("IMAGE_COST_CONSENT_REQUIRED", 403);
      if (!idPattern.test(token || "")) throw bad("IMAGE_TOKEN_INVALID");
      const plan = compileAiideImage(input, (id) => {
        const a = assets.resolveAsset(id);
        return a && (!a.projectId || a.projectId === projectId) ? a : null;
      });
      if (expectedRequestHash !== plan.requestHash)
        throw bad("IMAGE_REQUEST_CHANGED", 409);
      return serial(async () => {
        const prior = jobs.find((j) => j.token === token);
        if (prior) {
          if (
            prior.requestHash !== plan.requestHash ||
            prior.projectId !== projectId
          )
            throw bad("IMAGE_TOKEN_CONFLICT", 409);
          return pub(prior);
        }
        if (jobs.length >= 500) throw bad("IMAGE_HISTORY_FULL", 409);
        if (
          jobs.some(
            (j) =>
              j.projectId === projectId &&
              j.requestHash === plan.requestHash &&
              j.status !== "ready" &&
              j.status !== "expired",
          )
        )
          throw bad("IMAGE_DUPLICATE_PENDING", 409);
        for (const f of plan.files) await assets.inspectAsset(f.id);
        const request = await imageRequestBody(plan, (id) =>
          assets.readAsset(id),
        );
        const key = await capabilities.select({ service: "image" });
        if (!key) throw bad("IMAGE_KEY_REQUIRED", 409);
        if (expectedKeyId !== key.id) throw bad("IMAGE_ACCOUNT_CHANGED", 409);
        const id = randomBytes(12).toString("hex");
        let reserved;
        reserveCredit?.(id, {studio:'image', provider:key.provider,model:plan.input.model}, approvedCap);
        try {
          reserved = await keyPools.reserveForInternalDispatch(
            key.group,
            key.provider,
            {
              authorize: async (chosen) => {
                if (chosen.id !== key.id) throw bad("IMAGE_ACCOUNT_CHANGED", 409);
                await capabilities.authorize(key, plan.input.model);
              },
            },
          );
        } catch (error) {
          releaseCredit?.(id);
          throw error;
        }
        const now = new Date().toISOString(),
          j = {
            id,
            token,
            projectId,
            model: plan.input.model,
            mode: plan.mode,
            size: plan.input.size,
            endpoint: plan.endpoint,
            requestHash: plan.requestHash,
            keyId: reserved.keyId,
            status: "running",
            createdAt: now,
            updatedAt: now,
          };
        jobs.push(j);
        try { await save(); } catch(error) { jobs.pop();releaseCredit?.(j.id);throw error; }
        const task = run(j, reserved.secret, request);
        activeRequests.add(task);
        task.then(() => activeRequests.delete(task), () => activeRequests.delete(task));
        return pub(j);
      });
    },
    async check(id, projectId) {
      return serial(async () => {
        const j = find(id, projectId);
        if (j.status === "result_pending") await archive(j);
        else if (j.status === "download_pending" && j.resultUrl) {
          try {
            await storeResult(j, await receiveUrl(j));
          } catch (e) {
            j.errorCode = e.code || "IMAGE_RESULT_DOWNLOAD_FAILED";
            await save();
          }
        }
        return pub(j);
      });
    },
    async media(id, projectId) {
      await chain;
      const j = find(id, projectId);
      if (j.status !== "ready" || !j.assetId)
        throw bad("IMAGE_RESULT_NOT_READY", 404);
      return assets.readAsset(j.assetId);
    },
  };
}
