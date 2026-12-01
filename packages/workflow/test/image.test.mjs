import test from "node:test";
import assert from "node:assert/strict";
import { normalizeImageSpec, compileImagePrompt } from "../src/image.mjs";
const id = "a".repeat(24);
test("image prompts reuse workflow camera vocabulary and bind ordered real references", () => {
  const prompt = compileImagePrompt(
    "A person listens.",
    {
      size: "Close-up",
      framing: "Over-the-shoulder",
      angle: "Low angle",
      references: [id],
    },
    () => ({ kind: "image", name: "face.png" }),
  );
  assert.match(prompt, /Close-up; framing Over-the-shoulder; angle Low angle/);
  assert.match(prompt, /@Image 1 = face.png/);
  assert.match(prompt, /single still frame/);
  assert.throws(() => normalizeImageSpec({ size: "invented" }));
  assert.throws(() => normalizeImageSpec({ references: [id, id] }));
  assert.throws(
    () =>
      compileImagePrompt("A person listens.", { references: [id] }, () => ({
        kind: "video",
      })),
    { code: "IMAGE_REFERENCE_MISSING" },
  );
  assert.throws(() => compileImagePrompt("x".repeat(4000), {}), {
    code: "IMAGE_PROMPT_TOO_LONG",
  });
});

import { grades } from "../src/grades.mjs";
test("image grading uses each canonical recipe and survives normalized drafts", () => {
  for (const recipe of grades.recipes) {
    const spec = normalizeImageSpec({ grade: recipe.title });
    const restored = normalizeImageSpec(JSON.parse(JSON.stringify(spec)));
    const prompt = compileImagePrompt("A woman listens beside a window.", restored);
    assert.ok(prompt.includes(recipe.block));
    assert.ok(prompt.includes("COLOR-ONLY ADAPTATION"));
    assert.ok(prompt.includes("VISUAL BRIEF: A woman listens beside a window."));
  }
  assert.equal(normalizeImageSpec({}).grade, "");
  assert.throws(() => normalizeImageSpec({grade:"unverified"}), {code:"IMAGE_DIRECTION_INVALID"});
  assert.doesNotMatch(compileImagePrompt("A room.", {}), /COLOR GRADING/);
});
