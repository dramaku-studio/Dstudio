import { grades } from "./grades.mjs";
import { sizes, framings, angles } from "./index.mjs";
const bad = () => {
  throw Object.assign(Error("IMAGE_DIRECTION_INVALID"), {
    code: "IMAGE_DIRECTION_INVALID",
    status: 422,
  });
};
export function normalizeImageSpec(value = {}) {
  if (
    !value ||
    Array.isArray(value) ||
    typeof value !== "object" ||
    Object.keys(value).some(
      (k) => !["size", "framing", "angle", "references", "grade"].includes(k),
    )
  )
    bad();
  const spec = {
    grade: value.grade ?? "",
    size: value.size ?? "Medium",
    framing: value.framing ?? "Single",
    angle: value.angle ?? "Eye level",
    references: value.references ?? [],
  };
  if (
    (spec.grade !== "" && !grades.find(spec.grade)) ||
    !sizes.includes(spec.size) ||
    !framings.includes(spec.framing) ||
    !angles.includes(spec.angle) ||
    !Array.isArray(spec.references) ||
    spec.references.length > 10 ||
    spec.references.some(
      (id) => typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id),
    ) ||
    new Set(spec.references).size !== spec.references.length
  )
    bad();
  return { ...spec, references: [...spec.references] };
}
export function compileImagePrompt(brief, spec, resolve = () => null) {
  spec = normalizeImageSpec(spec);
  if (typeof brief !== "string" || !brief.trim() || brief.length > 4000) bad();
  const refs = spec.references.map((id, i) => {
    const a = resolve(id);
    if (!a || a.kind !== "image")
      throw Object.assign(Error("IMAGE_REFERENCE_MISSING"), {
        code: "IMAGE_REFERENCE_MISSING",
        status: 422,
      });
    return "@Image " + (i + 1) + " = " + a.name;
  });
  const prompt = [
    "STILL IMAGE · " +
      spec.size +
      "; framing " +
      spec.framing +
      "; angle " +
      spec.angle +
      ". Compose a single still frame, not a camera-movement sequence.",
    refs.length
      ? "REFERENCE ORDER: " +
        refs.join("; ") +
        ". Use only attached references for the subjects or details named in the brief. Preserve their approved identity, materials and spatial relationships."
      : "",
    "VISUAL BRIEF: " + brief.trim(),
    spec.grade ? "COLOR GRADING: " + grades.compile({grade: spec.grade}) : "",
  ]
    .filter(Boolean)
    .join("\n\n");
  if (prompt.length > 4000)
    throw Object.assign(Error("IMAGE_PROMPT_TOO_LONG"), {
      code: "IMAGE_PROMPT_TOO_LONG",
      status: 422,
    });
  return prompt;
}
