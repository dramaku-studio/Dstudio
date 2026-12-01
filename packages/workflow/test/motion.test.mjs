import test from "node:test";
import assert from "node:assert/strict";
import { compileMotion, normalizeMotionSpec } from "../src/motion.mjs";
const image = { id: "a".repeat(24), kind: "image" },
  video = { id: "b".repeat(24), kind: "video" },
  settings = {
    model: "dreamina-seedance-2-0-hc",
    duration: 5,
    resolution: "480p",
    ratio: "16:9",
  };
test("motion camera and reference plans have distinct inputs; unsupported performance transfer cannot masquerade as generic video", () => {
  const camera = compileMotion(
    "The character looks toward the window.",
    { imageId: image.id, cameraMove: "Slow push-in" },
    settings,
    (id) => (id === image.id ? image : video),
  );
  assert.equal(camera.mode, "image_to_video");
  assert.equal(camera.assets[0].role, "first_frame");
  assert.match(camera.prompt, /Slow push-in/);
  const ref = compileMotion(
    "Follow the supplied action.",
    {
      mode: "reference",
      imageId: image.id,
      videoId: video.id,
      sceneSource: "video",
    },
    settings,
    (id) => (id === image.id ? image : video),
  );
  assert.equal(ref.mode, "reference");
  assert.deepEqual(
    ref.assets.map((a) => a.role),
    ["reference_image", "reference_video"],
  );
  assert.match(
    ref.prompt,
    /exact performance replication is not a supported parameter/,
  );
  assert.throws(
    () =>
      compileMotion(
        "Follow the supplied action.",
        { mode: "character", imageId: image.id, videoId: video.id },
        settings,
        () => image,
      ),
    { code: "MOTION_CONTROL_NOT_SUPPORTED" },
  );
  assert.throws(() => normalizeMotionSpec({ cameraMove: "invented" }));
  assert.throws(
    () =>
      compileMotion(
        "An action.",
        { imageId: image.id, mode: "reference" },
        settings,
        (id) => (id === image.id ? image : null),
      ),
    { code: "MOTION_REFERENCE_VIDEO_REQUIRED" },
  );
});
