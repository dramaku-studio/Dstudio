import {
  feedbackCode,
  providerProgress,
  retryDelay,
} from "./video-feedback.mjs";
import { createHash } from "node:crypto";
import {
  compileAiideRequest,
  validateProviderReference,
} from "./aiide-video-plan.mjs";
import { responseJson } from "./aiide-video-adapter.mjs";

const base = {
  family: "external",
  modes: ["text_to_video", "reference"],
  maxImages: 30,
  maxVideos: 10,
  maxAudios: 10,
  maxDuration: 30,
  supportsAudio: false,
  supportsWatermark: false,
};
// ID model Hubmodel = nama persis dari katalog live GET /v1/models
// (terverifikasi via Periksa Koneksi, 26 Nov 2026), BUKAN ID dari docs
// (docs memakai seedance-2-5-301010线路3 / seedance_2.5_720p(稳定) —
// nama itu tidak ada di katalog live, sehingga pencocokan key selalu 0).
const hubRoute3Id = "Seedance2.5 · 720P（全参考）";
const hubStableId = "Seedance2.5 · 720P稳定（301按秒）";
// Lanchi B: jalur flat ¥7,5/request (katalog live huatianli.cc/api/pricing,
// 30 Nov 2026). Tarif flat dicatat di hubmodelDocsPrice (server.mjs) —
// profil di sini tidak menyimpan harga.
const hubLanchiBId = "seedance-2.5 · 720P · 澜驰B(¥7.5)";
// 888API (888api.xin): ID model persis dari kartu harga resmi —
// seedance2.5-720p-lite ¥3,5/video FLAT (4–30 dtk), seedance2.5-720-max
// ¥5/video FLAT, seedance2.5-flash-720p ¥0,20/dtk. Terakhir terverifikasi
// langsung 26 Nov 2026; dikonfirmasi tidak berubah di cek mingguan
// 30 Nov 2026. Re-verifikasi live ronde ini GAGAL (situs timeout,
// 30 Nov 2026) — fakta di bawah memakai verifikasi terakhir itu.
// Dukungan 9:16 di kartu lite/max BELUM terkonfirmasi — dibuktikan tes live.
const eightLiteId = "seedance2.5-720p-lite";
const eightMaxId = "seedance2.5-720-max";
const eightFlashId = "seedance2.5-flash-720p";
export const profiles = [
  // Batas prompt Hubmodel = 20000 karakter, sama dengan batas compileVideo
  // di bawah (INVALID_PROMPT); batas upstream Doubao/Seedance 2.5 terverifikasi
  // 20000 karakter (29 Nov 2026), khusus Hubmodel belum terverifikasi — dibuktikan tes live.
  {
    ...base,
    id: hubRoute3Id,
    label: "Seedance 2.5 Route 3",
    provider: "hubmodel",
    promptMaxChars: 20000,
    minDuration: 4,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  {
    ...base,
    id: hubStableId,
    label: "Seedance 2.5 Stable 720p",
    provider: "hubmodel",
    promptMaxChars: 20000,
    minDuration: 5,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  // Lanchi B: 720p tetap, rasio hanya 9:16/16:9/1:1 (wajib di katalog),
  // durasi 5–30 dtk. Flat ¥7,5/request — JANGAN hitung per detik.
  {
    ...base,
    id: hubLanchiBId,
    label: "Seedance 2.5 Lanchi B 720p",
    provider: "hubmodel",
    promptMaxChars: 20000,
    minDuration: 5,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  // "S" eksplisit di label: bedakan dari Route 3 (keduanya Full Reference).
  {
    ...base,
    id: "seedance2.5-S（全参考）",
    label: "Seedance 2.5 Full Reference S 720p",
    provider: "hubmodel",
    promptMaxChars: 20000,
    minDuration: 5,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1", "4:3", "3:4", "21:9"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  // 888API lite: 720p tetap, rasio 9:16/16:9/1:1 (9:16 belum terkonfirmasi
  // di kartu — dibuktikan tes live), durasi 4–30 dtk, refs 30/10/10,
  // prompt maks 10.000 karakter. Flat ¥3,5/request — JANGAN hitung per detik.
  {
    ...base,
    id: eightLiteId,
    label: "Seedance 2.5 Lite 720p",
    provider: "888api",
    promptMaxChars: 10000,
    minDuration: 4,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  // 888API max: sama seperti lite, flat ¥5/request. Batas prompt 20000
  // karakter — dikonfirmasi admin 888API via DM 1 Des 2026 11:24 WIB
  // (kelebihan batas -> error, bukan dipotong diam-diam). Lite/flash
  // tetap 10000 (kartu harga resmi / belum diketahui — konservatif).
  {
    ...base,
    id: eightMaxId,
    label: "Seedance 2.5 Max 720p",
    provider: "888api",
    promptMaxChars: 20000,
    minDuration: 4,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1"],
    referenceAudioFormats: ["audio/mpeg"],
  },
  // 888API flash: per-detik ¥0,20; refs terbatas (10 gambar, 5 audio,
  // TANPA video) — maxVideos: 0 menolak video ref dengan REF_LIMIT.
  {
    ...base,
    id: eightFlashId,
    label: "Seedance 2.5 Flash 720p",
    provider: "888api",
    promptMaxChars: 10000,
    minDuration: 4,
    maxImages: 10,
    maxVideos: 0,
    maxAudios: 5,
    resolutions: ["720p"],
    ratioOptions: ["9:16", "16:9", "1:1"],
    referenceAudioFormats: ["audio/mpeg"],
  },
];
export function routedModelId(provider) {
  if (provider === "aiide") return "dreamina-seedance-2-5-hc";
  return profiles.find(model => model.provider === provider)?.id;
}
export const origins = {
  "888api": "https://888api.xin",
  hubmodel: "https://huatianli.cc",
};
export const routeNames = {
  // Urutan = prioritas awal rute (888api=1, hubmodel=2, aiide=3) — spec
  // routing per-key 1 Des 2026: key 1 dipakai dulu, peralihan manual saja.
  "888api": "Seedance 2.5 888API",
  hubmodel: "Seedance 2.5 Route 3",
  aiide: "Dreamina Seedance 2.5",
};
export function videoError(code, status = 422) {
  return Object.assign(new Error(code), { code, status });
}
export function compileVideo(input, resolveAsset, options = {}) {
  const model = profiles.find((m) => m.id === input?.model);
  if (String(input?.prompt ?? "").includes("[missing-reference:"))
    throw videoError("VIDEO_TAG_UNBOUND");
  const counts = { image: 0, audio: 0, video: 0 };
  const refs = input?.assets ?? [];
  if (!Array.isArray(refs)) throw videoError("INVALID_ASSETS");
  for (const ref of refs) {
    const a = resolveAsset(ref?.assetId);
    if (a) counts[a.kind]++;
  }
  for (const m of String(input?.prompt || "").matchAll(
    /(?<![\w@])@(image|audio|video)[ \t]*(\d+)\b/gi,
  )) {
    if (Number(m[2]) < 1 || Number(m[2]) > counts[m[1].toLowerCase()])
      throw videoError("VIDEO_TAG_UNBOUND");
  }
  if (!model) return compileAiideRequest(input, resolveAsset, options);
  // Batas prompt per-profil (888API: 10.000 karakter); default 20000
  // (Hubmodel/upstream). Profil tanpa promptMaxChars -> 20000.
  if (
    typeof input.prompt !== "string" ||
    !input.prompt.trim() ||
    [...input.prompt].length > (model.promptMaxChars ?? 20000)
  )
    throw videoError("INVALID_PROMPT");
  if (!["id", "en"].includes(input.promptLanguage ?? "id"))
    throw videoError("INVALID_PROMPT_LANGUAGE");
  if (
    !model.ratioOptions.includes(input.ratio) ||
    !model.resolutions.includes(input.resolution) ||
    !Number.isInteger(input.duration) ||
    input.duration < model.minDuration ||
    input.duration > 30
  )
    throw videoError("VIDEO_SETTINGS_UNSUPPORTED");
  if (
    !model.modes.includes(input.mode) ||
    (input.mode === "reference") !== Boolean(refs.length) ||
    input.generateAudio ||
    input.watermark ||
    input.draft ||
    input.seed != null
  )
    throw videoError("VIDEO_SETTINGS_UNSUPPORTED");
  if (counts.image > model.maxImages || counts.video > model.maxVideos || counts.audio > model.maxAudios)
    throw videoError("REF_LIMIT");
  const seen = new Set(),
    bindings = [],
    missingReferences = [],
    media = { images: [], videos: [], audios: [] };
  for (const ref of refs) {
    const a = resolveAsset(ref.assetId);
    if (!a || ref.role !== "reference_" + a.kind || seen.has(a.id))
      throw videoError("ASSET_ROLE_MISMATCH");
    if (a.kind === "audio" && model.referenceAudioFormats && !model.referenceAudioFormats.includes(a.mime))
      throw videoError("REFERENCE_AUDIO_MP3_REQUIRED");
    seen.add(a.id);
    const key = a.kind + "s",
      // Nama token mengikuti konvensi aggregator Seedance: @image1/@audio1
      // (kecil, tanpa spasi, sesuai urutan array) — BUKAN "@Image 1".
      name = "@" + a.kind + (media[key].length + 1);
    const url = a.providerReference
      ? validateProviderReference(a.providerReference, { allowAsset: false })
      : null;
    if (!url) missingReferences.push(a.id);
    bindings.push({ id: a.id, sha: a.sha256, name });
    media[key].push(url);
  }
  if (options.forDispatch && missingReferences.length)
    throw videoError("AIIDE_LOCAL_ASSETS_NEED_PUBLIC_REFERENCE");
  // Token referensi dinormalisasi ke @Image1/@Audio1 (kapital, tanpa spasi),
  // bentuk kanonis Seedance 2.5 (Runware) — BUKAN "@Image 1" atau "@image1".
  const prompt = input.prompt.replace(
    /(?<![\w@])@(image|audio|video)[ \t]*(\d+)\b/gi,
    (_, kind, n) =>
      "@" + kind[0].toUpperCase() + kind.slice(1).toLowerCase() + Number(n),
  );
  const payload = {
    model: model.id,
    prompt,
    ...(model.id === hubRoute3Id ? {} : { resolution: input.resolution }),
    duration: input.duration,
    aspect_ratio: input.ratio,
  };
  // Bentuk payload referensi Hubmodel: content array (default) atau legacy.
  // content = kontrak yang didokumentasikan Hubmodel/Doubao ("画布 content 数组"):
  // tiap referensi bertipe + berperan, URL di dalam { url }, urutan item =
  // urutan penomoran tag (pool gambar/video/audio dihitung terpisah).
  // Teks prompt SELURUHNYA tetap di top-level `prompt` — JANGAN sertakan
  // item text di content (aturan preseden Hubmodel: bila keduanya ada,
  // `prompt` yang dipakai). Flag options.payloadShape ("content" | "legacy"):
  // "legacy" mengembalikan persis bentuk Tes 02 v2 (image_refs/audio_refs
  // array URL polos) untuk rollback tanpa deploy ulang.
  const payloadShape =
    model.provider === "hubmodel" ? (options.payloadShape ?? "content") : "legacy";
  if (model.provider === "hubmodel" && payloadShape === "content") {
    const contentKinds = {
      images: ["image_url", "reference_image"],
      videos: ["video_url", "reference_video"],
      audios: ["audio_url", "reference_audio"],
    };
    const content = [];
    for (const [kind, values] of Object.entries(media)) {
      if (!values.length) continue;
      const [type, role] = contentKinds[kind];
      for (const url of values) content.push({ type, role, [type]: { url } });
    }
    if (content.length) payload.content = content;
  } else {
    const hubFields = {
      images: model.id === hubRoute3Id ? "images" : "image_refs",
      videos: "video_refs",
      audios: "audio_refs",
    };
    for (const [kind, values] of Object.entries(media)) {
      // 888API memakai bentuk *_refs (legacy Hubmodel) — BENTUK INI BELUM
      // terverifikasi dari docs 888API (ronde ini situs tidak terbaca);
      // dibuktikan tes live; alternatifnya content array seperti Hubmodel.
      if (values.length) payload[["hubmodel", "888api"].includes(model.provider) ? hubFields[kind] : kind] = values;
    }
  }
  const requestHash = createHash("sha256")
    .update(
      JSON.stringify([
        model.provider,
        payload,
        bindings,
        input.promptLanguage ?? "id",
      ]),
    )
    .digest("hex");
  const normalized = {
    model: model.id,
    mode: input.mode,
    prompt: input.prompt,
    promptLanguage: input.promptLanguage ?? "id",
    resolution: input.resolution,
    ratio: input.ratio,
    duration: input.duration,
    generateAudio: false,
    watermark: false,
    draft: false,
    assets: refs.map((r) => ({ assetId: r.assetId, role: r.role })),
  };
  return {
    input: normalized,
    status: "prepared_local",
    warnings: [],
    attachmentCount: refs.length,
    model: model.id,
    mode: input.mode,
    provider: model.provider,
    requestHash,
    payload,
    missingReferences,
  };
}

export function channelAdapter(provider, secret, fetchImpl) {
  const origin = origins[provider];
  if (!profiles.some((model) => model.provider === provider))
    throw videoError("VIDEO_CONTRACT_PENDING");
  // 888API: POST /v1/videos (legacy /v1/videos/generations dipertahankan
  // di docs — 30 Nov 2026). Path ini dibuktikan tes live.
  const path = provider === "888api" ? "/v1/videos" : "/v1/video/generations";
  const endpoint = origin + path;
  const headers = {
    authorization: "Bearer " + secret,
    "content-type": "application/json",
    accept: "application/json",
  };
  const taskPath = (id) => {
    if (!/^[A-Za-z0-9][\w.-]{0,180}$/.test(id) || [".", ".."].includes(id))
      throw videoError("VIDEO_TASK_ID_INVALID");
    return endpoint + "/" + encodeURIComponent(id);
  };
  const call = (url, opts = {}) =>
    fetchImpl(url, {
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(30000),
      ...opts,
    });
  return {
    async submit(plan) {
      const res = await call(endpoint, {
          method: "POST",
          body: JSON.stringify(plan.payload),
        }),
        data = await responseJson(res);
      const id = data.task_id || data.id || data.data?.task_id || data.data?.id;
      if (!res.ok || !id) {
        const e = videoError("AIIDE_SUBMISSION_UNKNOWN", res.ok ? 502 : res.status);
        e.feedback = feedbackCode(data, res.status);
        throw e;
      }
      taskPath(id);
      return { providerTaskId: id };
    },
    async getStatus(id) {
      const res = await call(taskPath(id), { method: "GET" }),
        d = await responseJson(res);
      if (!res.ok)
        throw Object.assign(videoError(feedbackCode(d, res.status), 502), {
          retryMs: retryDelay(res.headers),
        });
      const body = Array.isArray(d.data) ? d : (d.data ?? d),
        state = String(body.status ?? d.status ?? "").toLowerCase();
      const progress = providerProgress(body.progress);
      if (["completed", "succeeded", "success"].includes(state))
        return {
          state: "succeeded",
          videoUrl:
            provider === "hubmodel"
              ? (body.url ?? d.url ?? body.data?.[0]?.url ?? d.data?.[0]?.url)
              : (body.result_url ??
                body.video_url ??
                body.data?.video_url ??
                body.output?.video_url),
        };
      if (["failed", "failure", "cancelled", "expired"].includes(state))
        return { state: "failed", errorCode: feedbackCode(body) };
      if (
        [
          "queued",
          "submitted",
          "pending",
          "not_start",
          "running",
          "processing",
          "in_progress",
        ].includes(state)
      )
        return {
          state: ["running", "processing", "in_progress"].includes(state)
            ? "running"
            : "queued",
          progress,
        };
      throw videoError("AIIDE_STATUS_UNRECOGNIZED", 502);
    },
    content: (id) =>
      call(taskPath(id) + "/content", {
        method: "GET",
        headers: { authorization: "Bearer " + secret, accept: "video/mp4" },
        signal: AbortSignal.timeout(120000),
      }),
  };
}
