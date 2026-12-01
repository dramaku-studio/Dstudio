import { compileVideo, channelAdapter } from "../../packages/providers/src/video-routes.mjs";
import { origins } from "../../packages/providers/src/video-routes.mjs";
/** Exercise the real Hubmodel compiler and channel adapter with an in-memory transport only. */
export async function testVideoLocally(input, assets) {
  for (const ref of input.assets || [])
    await assets.inspectAsset(ref.assetId);
  const plan = compileVideo(input, (id) => assets.resolveAsset(id));
  const calls = [];
  const adapter = channelAdapter(
    "hubmodel",
    "local-contract-fixture-NOT-A-KEY",
    async (url, options) => {
      calls.push({ method: options.method, url });
      if (options.method === "POST")
        return Response.json({ task_id: "local-contract-test-0001" });
      return Response.json({
        status: "completed",
        url: "https://huatianli.cc/sample.mp4",
      });
    },
  );
  const task = await adapter.submit(plan),
    result = await adapter.getStatus(task.providerTaskId);
  if (
    calls.length !== 2 ||
    calls[0].url !== origins.hubmodel + "/v1/video/generations" ||
    result.state !== "succeeded"
  )
    throw Error("LOCAL_CONTRACT_TEST_FAILED");
  return {
    state: "passed_local",
    plan,
    checks: [
      "Mode dan model cocok",
      "Parameter tervalidasi",
      "Referensi lokal terbaca",
      "Format request Hubmodel sesuai profil",
      "Respons task dan status terbaca",
    ],
    simulatedRequests: calls.map((c) => ({
      method: c.method,
      path: new URL(c.url).pathname,
    })),
    outboundRequests: 0,
    paidCalls: 0,
    mediaGenerated: false,
    liveVerified: false,
  };
}
