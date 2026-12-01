import test from "node:test";
import assert from "node:assert/strict";
import { runWorkflowLlm } from "../workflow-llm.mjs";

// Router A Fase 1: LLM memakai provider aktif + endpoint dari peta provider
// (bukan hardcode api.aiide.com); model bukan LLM ditolak; key bukan dari
// provider aktif ditolak dengan kode netral; provider tanpa endpoint chat
// yang diketahui -> Nonaktif dengan pesan jelas (A3).
const DATA = {
  brief: "Cerita tes",
  target: { duration: 30, ratio: "9:16" },
  knowledge: {},
  research: {},
  productionProfile: {},
};
const RESULT = { assets: [], scenes: [], shots: [], hardGoals: [] };

function llmResponse() {
  return new Response(
    JSON.stringify({ id: "chatcmpl-test", choices: [{ message: { content: JSON.stringify(RESULT) } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}
function stubPools(keyId, { previewId = keyId } = {}) {
  return {
    async preview() {
      return { selected: previewId ? { id: previewId } : null };
    },
    async reserveForInternalDispatch(group, provider, { authorize } = {}) {
      assert.equal(group, "video");
      if (authorize) await authorize({ id: keyId });
      return { keyId, provider, secret: "workflow-llm-fixture-secret-not-real" };
    },
    async getForInternalTask() {
      return "workflow-llm-fixture-secret-not-real";
    },
  };
}
function stubCapabilities({ provider, keyId, catalogModels, state = "connected" }) {
  return {
    async status() {
      return {
        configured: true,
        state,
        provider,
        keyId,
        group: "video",
        models: [],
        catalogModels,
      };
    },
    async authorize(selected, model, { service } = {}) {
      assert.equal(service, "llm");
      assert.equal(selected.id, keyId);
      assert.ok(catalogModels.includes(model));
    },
  };
}
async function run({ model, capabilities, pools, fetchImpl, credit = {} }) {
  return runWorkflowLlm({
    data: DATA,
    operation: "analyse",
    model,
    keyPools: pools,
    activation: { async status() { return { ready: true }; } },
    creativeCapabilities: capabilities,
    fetchImpl,
    consent: "I_ACCEPT_PROVIDER_CHARGES",
    checkCredit: credit.check,
    reserveCredit: credit.reserve,
    observeCredit: credit.observe,
  });
}

test("Router A: LLM ke endpoint provider aktif (Hubmodel) dengan key-nya", async () => {
  const keyId = "a".repeat(24);
  const seen = {};
  const fetchImpl = async (url, opts) => {
    seen.url = url;
    seen.auth = opts.headers.authorization;
    return llmResponse();
  };
  const credit = {
    check: (model, provider) => { seen.checkProvider = provider; },
    reserve: (model, provider) => { seen.reserveProvider = provider; },
    observe: () => {},
  };
  const result = await run({
    model: "deepseek-chat",
    capabilities: stubCapabilities({ provider: "hubmodel", keyId, catalogModels: ["deepseek-chat"] }),
    pools: stubPools(keyId),
    fetchImpl,
    credit,
  });
  assert.deepEqual(result, RESULT);
  assert.equal(seen.url, "https://huatianli.cc/v1/chat/completions");
  assert.equal(seen.auth, "Bearer workflow-llm-fixture-secret-not-real");
  assert.equal(seen.checkProvider, "hubmodel");
  assert.equal(seen.reserveProvider, "hubmodel");
});

test("Router A: model bukan LLM ditolak", async () => {
  const keyId = "b".repeat(24);
  await assert.rejects(
    run({
      model: "gpt-image-2",
      capabilities: stubCapabilities({ provider: "aiide", keyId, catalogModels: ["gpt-image-2"] }),
      pools: stubPools(keyId),
      fetchImpl: async () => { throw new Error("must not fetch"); },
    }),
    { code: "WORKFLOW_LLM_MODEL" },
  );
});

test("Router A: key bukan dari provider aktif ditolak dengan kode netral", async () => {
  const keyId = "c".repeat(24);
  await assert.rejects(
    run({
      model: "deepseek-chat",
      capabilities: stubCapabilities({ provider: "hubmodel", keyId, catalogModels: ["deepseek-chat"] }),
      pools: stubPools(keyId, { previewId: "d".repeat(24) }),
      fetchImpl: async () => { throw new Error("must not fetch"); },
    }),
    { code: "WORKFLOW_LLM_NO_ACTIVE_KEY" },
  );
});

test("Router A: provider tanpa endpoint chat yang diketahui -> Nonaktif jelas", async () => {
  const keyId = "e".repeat(24);
  await assert.rejects(
    run({
      model: "gpt-4o",
      capabilities: stubCapabilities({ provider: "openai", keyId, catalogModels: ["gpt-4o"] }),
      pools: stubPools(keyId),
      fetchImpl: async () => { throw new Error("must not fetch"); },
    }),
    { code: "WORKFLOW_LLM_NO_ENDPOINT" },
  );
});

test("Router A: tidak ada provider bermodel LLM -> WORKFLOW_LLM_NO_PROVIDER", async () => {
  const keyId = "f".repeat(24);
  const noProvider = {
    async status() {
      return { configured: false, state: "no_available_key", provider: null, models: [], catalogModels: [] };
    },
    async authorize() { throw new Error("must not authorize"); },
  };
  await assert.rejects(
    run({
      model: "deepseek-chat",
      capabilities: noProvider,
      pools: stubPools(keyId),
      fetchImpl: async () => { throw new Error("must not fetch"); },
    }),
    { code: "WORKFLOW_LLM_NO_PROVIDER" },
  );
});
