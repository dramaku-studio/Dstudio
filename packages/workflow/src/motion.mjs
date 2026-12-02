import { movements, cameraLore } from "./index.mjs";
const bad = (code) => {
  throw Object.assign(Error(code), { code, status: 422 });
};
export function normalizeMotionSpec(value = {}) {
  if (
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.keys(value).some(
      (k) =>
        !["mode", "imageId", "videoId", "cameraMove", "sceneSource"].includes(
          k,
        ),
    )
  )
    bad("MOTION_INPUT_INVALID");
  const s = {
    mode: value.mode || "camera",
    imageId: value.imageId || null,
    videoId: value.videoId || null,
    cameraMove: value.cameraMove || "Slow push-in",
    sceneSource: value.sceneSource || "image",
  };
  if (
    !["camera", "reference", "character"].includes(s.mode) ||
    !movements.includes(s.cameraMove) ||
    !["image", "video"].includes(s.sceneSource) ||
    [s.imageId, s.videoId].some((id) => id && !/^[a-f0-9]{24}$/.test(id))
  )
    bad("MOTION_INPUT_INVALID");
  return s;
}
export function compileMotion(prompt, value, settings, resolve) {
  const s = normalizeMotionSpec(value);
  if (s.mode === "character") bad("MOTION_CONTROL_NOT_SUPPORTED");
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 3000)
    bad("MOTION_PROMPT_INVALID");
  const image = resolve(s.imageId);
  if (!image || image.kind !== "image") bad("MOTION_CHARACTER_IMAGE_REQUIRED");
  // Gerak Kamera dulu memakai mode `image_to_video` + peran `first_frame`.
  // Sejak mode itu dihapus (1 Des 2026), gambar awal dikirim sebagai
  // `reference_image` lewat mode `reference` channel Hubmodel — promptnya
  // sudah meminta gambar dipakai sebagai komposisi awal + referensi
  // identitas, jadi perilakunya dekat; bedanya provider tidak lagi
  // menerima first frame eksak.
  const assets = [
    {
      assetId: image.id,
      role: "reference_image",
    },
  ];
  let direction;
  if (s.mode === "camera")
    direction =
      "Use @Image 1 as the opening composition and identity reference. Camera movement: " +
      s.cameraMove +
      ". " +
      cameraLore.instruction(s.cameraMove) +
      " Maintain coherent geometry and physical contacts; animate only the requested subject action.";
  else {
    const video = resolve(s.videoId);
    if (!video || video.kind !== "video")
      bad("MOTION_REFERENCE_VIDEO_REQUIRED");
    assets.push({ assetId: video.id, role: "reference_video" });
    direction =
      "Use @Image 1 for the character identity, costume and material details. Use @Video 1 to guide the requested motion rhythm, action and staging. Preserve the " +
      (s.sceneSource === "image" ? "image" : "video") +
      " environment where compatible with the brief. This is reference-guided generation; exact performance replication is not a supported parameter. Camera instruction: " +
      s.cameraMove +
      ". " +
      cameraLore.instruction(s.cameraMove);
  }
  const compiled = direction + "\n\nACTION / CONTINUITY: " + prompt.trim();
  if (compiled.length > 20000) bad("MOTION_PROMPT_TOO_LONG");
  return {
    model: settings.model,
    mode: "reference",
    prompt: compiled,
    duration: settings.duration,
    ratio: settings.ratio,
    resolution: settings.resolution,
    generateAudio: settings.generateAudio === true,
    watermark: false,
    assets,
  };
}
