import { intent } from "./intent.mjs";
import { grades } from "./grades.mjs";
import { cameraLore } from "./camera.mjs";
import {
  normalizeProfile,
  profileDefaults,
  profileFields,
} from "./profile.mjs";
export {
  intent,
  grades,
  cameraLore,
  normalizeProfile,
  profileDefaults,
  profileFields,
};
export const TEMPLATE_VERSION = "aragi-production-v2";
export const directionDefaults = Object.freeze({
  purpose: "reaction",
  size: "Medium close-up",
  framing: "Single",
  angle: "Eye level",
  move: "Locked camera",
  attention: "",
  cue: "",
  why: "",
  start: 20,
  end: 75,
  startState: "",
  propState: "",
  performanceNotes: "",
  endState: "",
  locked: false,
});
export const purposes = Object.freeze({
  reaction: "Membaca reaksi",
  connection: "Mendekatkan hubungan",
  comedy: "Membuka lelucon",
  geography: "Menjelaskan ruang",
  reveal: "Mengungkap informasi",
  tension: "Menahan kecanggungan",
});
export const sizes = [
  "Wide",
  "Medium two-shot",
  "Medium",
  "Medium close-up",
  "Close-up",
  "Extreme close-up",
  "Insert",
  "Full body",
  "Establishing",
];
export const framings = [
  "Single",
  "Two-shot",
  "Over-the-shoulder",
  "Point of view",
  "Insert",
];
export const angles = [
  "Eye level",
  "Shoulder level",
  "High angle",
  "Low angle",
  "Overhead",
  "Dutch angle",
  "Hip level",
  "Ground level",
];
export const movements = [
  ...new Set([
    "Locked camera",
    "Slow push-in",
    "Slow pull-out",
    "Pan reveal",
    "Tilt reveal",
    "Side tracking",
    "Follow shot",
    "Short arc",
    "Optical zoom",
    ...cameraLore.movements.map((r) => r.label),
  ]),
];
const bad = (code = "WORKFLOW_DIRECTION_INVALID") => {
  throw Object.assign(Error(code), { code, status: 422 });
};
export function normalizeDirection(value = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) bad();
  const d = { ...directionDefaults };
  for (const [k, v] of Object.entries(value)) {
    if (!(k in d)) bad();
    if (k === "locked") {
      if (typeof v !== "boolean") bad();
    } else if (["start", "end"].includes(k)) {
      if (!Number.isFinite(v) || v < 0 || v > 100) bad();
    } else if (typeof v !== "string" || v.length > 2000 || v.includes("\0"))
      bad();
    d[k] = v;
  }
  if (
    !Object.keys(purposes).includes(d.purpose) ||
    !sizes.includes(d.size) ||
    !framings.includes(d.framing) ||
    !angles.includes(d.angle) ||
    !movements.includes(d.move)
  )
    bad();
  return d;
}
export function effectiveProfile(shot, data) {
  return normalizeProfile(
    shot.direction?.locked && shot.profileSnapshot
      ? shot.profileSnapshot
      : shot.lookOverride || data.productionProfile || {},
  );
}
export function planClips(data) {
  const mode = data.clipFormat || "single",
    limit = data.clipLimit || 30;
  const clips = [];
  let cursor = 0;
  for (const s of data.shots) {
    const start = s.start ?? cursor;
    cursor = Math.max(cursor, start + s.duration);
    const prev = clips.at(-1),
      d = normalizeDirection(s.direction);
    const compatible =
      mode !== "auto" ||
      (d.move === "Locked camera" &&
        prev?.shots.length < 2 &&
        prev.shots.every(
          (v) => normalizeDirection(v.direction).move === "Locked camera",
        ));
    if (
      mode !== "single" &&
      data.target.layout === "single" &&
      prev &&
      prev.sceneId === s.sceneId &&
      prev.end === start &&
      prev.duration + s.duration <= limit &&
      compatible
    ) {
      prev.shots.push(s);
      prev.duration += s.duration;
      prev.end = start + s.duration;
    } else
      clips.push({
        sceneId: s.sceneId,
        shots: [s],
        duration: s.duration,
        start,
        end: start + s.duration,
        lane: s.lane || "FULL",
      });
  }
  return clips.map((c, i) => ({
    ...c,
    id: "CLIP-" + String(i + 1).padStart(3, "0"),
    kind: c.shots.length > 1 ? "multi" : "single",
    overLimit: c.duration > limit,
  }));
}
const roles = {
  character: "identity",
  environment: "geometry",
  prop: "prop",
  audio: "voice",
};
export function referenceManifest(clip, data, resolve = () => null, extendedReferences = false) {
  const entries = [],
    issues = [],
    needs = new Set(clip.shots.flatMap((s) => s.assetIds));
  for (const a of data.assets.filter(
    (a) =>
      needs.has(a.id) &&
      !(data.referenceLibrary || []).some((e) => e.requirementId === a.id),
  ))
    if (a.assetId && a.choice !== "create")
      entries.push({
        assetId: a.assetId,
        sha256: a.sha256,
        requirementId: a.id,
        role: roles[a.kind] || "prop",
        scope: "mapped",
      });
  for (const entry of data.referenceLibrary || []) {
    const relevant =
      entry.scope === "project" ||
      (entry.scope === "scene" &&
        clip.shots.some((s) => s.sceneId === entry.sceneId)) ||
      (entry.scope === "shot" &&
        clip.shots.some((s) => s.id === entry.shotId)) ||
      (entry.scope === "mapped" &&
        needs.has(entry.requirementId) &&
        data.assets.find((a) => a.id === entry.requirementId)?.choice !==
          "create");
    if (relevant) entries.push(entry);
  }
  const bindings = [],
    counts = { image: 0, audio: 0, video: 0 },
    labels = { image: "Image", audio: "Audio", video: "Video" };
  for (const entry of entries) {
    const file = resolve(entry.assetId);
    if (
      !file ||
      !labels[file.kind] ||
      (entry.sha256 && entry.sha256 !== file.sha256)
    ) {
      issues.push("Master tidak tersedia atau berubah: " + entry.assetId);
      continue;
    }
    const previous = bindings.find((b) => b.assetId === file.id);
    if (previous) {
      if (
        entry.requirementId &&
        !previous.requirementIds.includes(entry.requirementId)
      )
        previous.requirementIds.push(entry.requirementId);
      if (!previous.roles.includes(entry.role)) previous.roles.push(entry.role);
      continue;
    }
    bindings.push({
      assetId: file.id,
      sha256: file.sha256,
      name: file.name || entry.name || file.id,
      kind: file.kind,
      tag: "@" + labels[file.kind] + " " + ++counts[file.kind],
      roles: [entry.role],
      requirementIds: entry.requirementId ? [entry.requirementId] : [],
      bytes: file.bytes || 0,
      durationSeconds: file.durationSeconds || 0,
      providerReference: file.providerReference || null,
    });
  }
  for (const id of needs) {
    const a = data.assets.find((a) => a.id === id);
    if (
      !bindings.some(
        (b) =>
          b.requirementIds.includes(id) &&
          (a?.kind === "audio" ? b.kind === "audio" : b.kind !== "audio"),
      )
    )
      issues.push("Master belum tersedia: " + (a?.name || id));
  }
  const maxImages=extendedReferences?30:10;
  if (counts.image > maxImages) issues.push("Referensi gambar clip melebihi "+maxImages+".");
  for (const kind of ["audio", "video"]) {
    const selected = bindings.filter((b) => b.kind === kind);
    if(extendedReferences){if(selected.length>10)issues.push("Referensi "+kind+" melebihi 10.");continue;}
    if (selected.some((b) => b.bytes > 5 * 1024 * 1024))
      issues.push("Berkas " + kind + " melebihi 5 MB.");
    if (selected.reduce((n, b) => n + b.durationSeconds, 0) > 30.01)
      issues.push("Total " + kind + " melebihi 30 detik.");
  }
  const geometry = data.environmentGeometry || {};
  if (
    data.workflowVersion >= 2 &&
    data.assets.some((a) => needs.has(a.id) && a.kind === "environment") &&
    !geometry.layout?.trim()
  )
    issues.push(
      "Konfirmasi geometri environment: bukaan, jalur, orientasi dan titik tetap.",
    );
  return { bindings, counts, issues: [...new Set(issues)], geometry };
}
const shortGrade = {
  C01: "Dense navy recesses, distinct muted green-blue petrol midtones, restrained cyan transitions and small existing amber accents. Preserve inherent complexion with subtle pink/mauve and motivated cool shaded skin, deep readable tone and natural material texture.",
  C02: "Green-petrol environmental midtones dominate over blue, dense near-black masses, luminous greenish-cream practical regions and faint localized highlight bloom. Keep required red colors and naturally source-lit skin; avoid broad amber wash or lifted shadows.",
  C03: "Readable luminous mixed-light night, confident green/cyan-white and cream shop light separated from selective near-black green-charcoal. Preserve source-motivated warm bounce, skin modeling and local red/amber accents without global underexposure.",
  C04: "Dense olive/forest-green daylight, subdued cream upper neutrals with faint mint bias, dark green-charcoal anchors and gentle face transitions. Keep required object colors subdued but recognizable, with restrained photographic acuity.",
  C05: "Blue-gray/slate urban tones, faint cyan reflective highlights, pale blue-gray distance and charcoal shadows. Preserve natural green foliage and true reds separately; avoid a mint/green global wash or HDR wet-road sparkle.",
  F01: "Low-key deep cyan-blue and dense crimson, navy-black anchors and controlled neon. Skin receives motivated colored light with gradual face modeling and natural small-scale texture, avoiding a painted cyan mask or plastic sheen.",
  F02: "Readable dusty rose/terracotta mids, burgundy/maroon-brown shade and cream-ivory highlights. Local practical amber only; strengthen subject-local broad form contrast without orange face boost or global exposure change.",
  F03: "Dense slate/blue-green charcoal shadows, muted olive mids, cream-neutral window highlights and natural source-lit complexion. Restore restrained color/tonal density and broad contrast without a washed-out gray veil, global teal cast or sharpened pores.",
  F04: "Clinical low-key blue-teal/petrol shade versus pale yellow-ivory practical-lit planes. Preserve near-black recesses, natural coat texture and modeled skin without orange tan, gray flattening or turquoise paint.",
  F05: "Strongly desaturated green-gray/pine-moss drama, cream-green upper values and deep green-black anchors. Retain selective contours and scene-integrated complexion without brown sepia, emerald neon or gray matte lifting.",
  K01: "Cool steel-blue/neutral charcoal sports tone with dense but dimensional blacks, cool ivory window whites and natural source-lit skin. Strong broad contrast with gentle skin detail; avoid emerald/forest-green room cast.",
  K02: "Deep cool blue-green foliage shade, black-green recesses, restrained sunlit yellow-olive and pale cream highlights. Preserve matte product density and slight broad contrast without golden lifestyle gloss or HDR sharpening.",
  K03: "Luminous restrained ivory winter tone with pale yellow-cream illuminated neutrals, delicate sage-gray shade and strong black trim. Preserve inherent complexion and soft highlight rolloff; avoid cobalt shadows or golden/yellow skin.",
  K04: "Warm-neutral ivory lit regions versus denser gray-brown/taupe shade. Retain brown-black contact anchors, cream paper and clear glass highlights. Confine honey-brown to existing liquid, without global yellow wash or glowing materials.",
  K05: "Near-neutral slightly cool daylight whites with texture, substantial gray cast shadows, varied true greens and reds. Preserve diffuse food surfaces and small motivated glints without cream-yellow wash, oil glaze or clipped whites.",
  N01: "Restrained mountain/lake tones: subtle pale cream lit upper values versus light blue/cyan-gray shade, dense charcoal/forest foreground, muted taupe and blue-green water. Maintain atmospheric depth without sunset warmth or HDR edges.",
  N02: "Dense dark pine/moss greens and near-black forest gaps, restrained brown and small cool-white existing canopy openings. Keep selected fern/tree forms and only localized diffusion at bright openings; add no fog or global black lift.",
  N03: "Emerald/moss greens, cool mint shade and dense near anchors; existing mist remains pale mint-white with a smooth distance gradient. Firmer near/mid form contrast and restrained natural definition; avoid global whitening or cyan foliage.",
  N04: "Dense low-chroma brown/taupe and blue-charcoal terrain, pale cyan-blue water/sky and restrained existing ochre. Preserve atmospheric distance, selected texture and dimensional water without glowing cyan or crisp travel-HDR detail.",
  N05: "Cold restrained steel-blue/slate, near-black blue water, muted cyan-gray ice and subdued gray-lavender clouds. Protect dimensional separation with soft far contrast; avoid tropical turquoise, warm cream or bright milky sea.",
  P01: "Readable neutral/cool-gray interior whites, restrained natural skin, true denim blue and local colors. Modest subject-local broad contrast and dark hair/fabric anchors; avoid cream-yellow wash, orange isolation or global darkening.",
  P02: "High-value mint-sage/cream pastel environment with muted chroma, rose/mauve cloth and gentle broad contrast. Preserve inherent complexion; modestly strengthen skin color/form and dark hair/eye anchors without whitening or forced tan.",
  P03: "Rich green daylight with cool blue-green tree shade, local sunlit yellow-green, cream-white lit cloth and gray-green shade. Maintain dense anchors and natural canopy influence on skin without beauty fill, golden wash or lime lawns.",
  P04: "Warm-neutral ivory/cream lit regions, sand-beige mids and denser warm-gray/taupe shade. Keep near-black anchors, modest source-linked skin warmth and gentle face/material transitions without broad yellow or orange fill.",
  P05: "Subdued dark olive/moss, warm taupe/brown, gray-ivory and selective near-black hair/fabric. Keep natural complexion subtly warmer and alive relative to olive surroundings, without uniform green-gray faces or advertising-orange warmth.",
};
function look(profile, compact = false) {
  const p = normalizeProfile(profile),
    recipe = grades.find(p.grade);
  return [
    "Medium " +
      p.visualMedium +
      "; rendering " +
      p.visualRealism +
      "; genre " +
      p.visualGenre +
      "; mood " +
      p.mood +
      "; style " +
      p.visualStyle +
      ".",
    compact
      ? p.visualMedium === "Live action"
        ? "REALISM / PHOTOREALISTIC mandatory. Visible humans retain approved identity/complexion, plausible anatomy, stable face/eyes/hands, natural skin/material detail at appropriate focus, contact and motion. Avoid wax/plastic/toon rendering."
        : intent.renderingClause(p)
      : intent.compile(p) + "\n" + intent.renderingClause(p),
    "Acting " +
      p.acting +
      " " +
      p.intensity +
      "/5; objective " +
      p.actingObjective +
      "; subtext " +
      p.actingObstacle +
      "; rhythm " +
      p.actingRhythm +
      ". Project emotional arc (context only): " +
      p.emotionalArc +
      ". Perform only the current beat.",
    "Lighting " +
      p.lighting +
      "; " +
      p.lightDirection +
      "; source " +
      p.lightSource +
      "; time " +
      p.lightTime +
      "; contrast " +
      p.lightContrast +
      ".",
    "Grade " +
      p.grade +
      ": " +
      (recipe
        ? compact
          ? shortGrade[recipe.code]
          : grades.compile(p)
        : p.saturation +
          " saturation; " +
          (p.grade === "Monochrome"
            ? "preserve skin luminance and tonal separation"
            : p.skin)) +
      ".",
    "Camera look " +
      p.camera +
      "; " +
      p.lens +
      " " +
      p.focal +
      " " +
      p.aperture +
      "; " +
      p.fps +
      "fps " +
      p.shutter +
      " shutter; focus " +
      p.focus +
      " " +
      p.focusTarget +
      ". Camera names are visual targets, not capture metadata.",
    "Audio " +
      p.audioMode +
      "; " +
      p.language +
      " " +
      p.accent +
      "; " +
      p.pace +
      "; pronunciation " +
      p.pronunciation +
      ". " +
      p.audioQuality +
      ". Never speak pronunciation notes or reference labels.",
  ].join("\n");
}
function sanitize(text, manifest) {
  let unbound = false;
  const allowed = new Set(manifest.bindings.map((b) => b.tag));
  return {
    text: text.replace(/@(Image|Audio|Video)\s*(\d+)/gi, (_, kind, n) => {
      const tag =
        "@" +
        kind[0].toUpperCase() +
        kind.slice(1).toLowerCase() +
        " " +
        Number(n);
      if (allowed.has(tag)) return tag;
      unbound = true;
      return "[UNBOUND REFERENCE: review required]";
    }),
    get unbound() {
      return unbound;
    },
  };
}
export function compileClip(clip, data, resolve = () => null, extendedReferences = false) {
  const manifest = referenceManifest(clip, data, resolve, extendedReferences),
    issues = [...manifest.issues];
  if (clip.overLimit)
    issues.push(
      "Clip melebihi batas perencanaan " + data.clipLimit + " detik.",
    );
  const lookProfiles = [];
  const shotRows = [];
  let offset = 0;
  for (const shot of clip.shots) {
    const p = effectiveProfile(shot, data),
      d = normalizeDirection(shot.direction),
      signature = JSON.stringify(p);
    let index = lookProfiles.findIndex((v) => v.signature === signature);
    if (index < 0) {
      index = lookProfiles.length;
      lookProfiles.push({ signature, p });
    }
    if (d.move !== "Locked camera" && d.end <= d.start)
      issues.push("Waktu akhir gerak harus setelah awal: " + shot.id);
    const voice = (subject) => {
      const name = subject.trim().toLocaleLowerCase();
      const candidates = manifest.bindings
        .filter((b) => b.kind === "audio" && b.roles.includes("voice"))
        .flatMap((b) =>
          b.requirementIds.map((id) => ({
            binding: b,
            name: data.assets
              .find((a) => a.id === id)
              ?.name.trim()
              .toLocaleLowerCase(),
          })),
        )
        .filter((v) => v.name);
      const exact = candidates.filter((v) => v.name === name),
        matched = exact.length
          ? exact
          : candidates.filter((v) => v.name.startsWith(name + " "));
      if (new Set(matched.map((v) => v.name)).size > 1) {
        issues.push(
          "Atribusi suara ambigu: " +
            subject +
            ". Gunakan nama karakter lengkap.",
        );
        return null;
      }
      return [...new Set(matched.map((v) => v.binding.tag))].join(", ") || null;
    };
    const dialogue = shot.dialogue.replace(
      /(^|\n|[.!?”"]\s+)([^:\n]{1,80}):/g,
      (all, prefix, subject) =>
        prefix +
        subject +
        (voice(subject) ? " (voice " + voice(subject) + ")" : "") +
        ":",
    );
    const refs = manifest.bindings
      .filter(
        (b) =>
          b.requirementIds.some((id) => shot.assetIds.includes(id)) ||
          (data.referenceLibrary || []).some(
            (e) =>
              e.assetId === b.assetId &&
              (e.scope === "project" ||
                (e.scope === "scene" && e.sceneId === shot.sceneId) ||
                (e.scope === "shot" && e.shotId === shot.id)),
          ),
      )
      .map((b) => b.tag)
      .join(", ");
    shotRows.push(
      "[" +
        offset +
        "-" +
        (offset + shot.duration) +
        "s] " +
        shot.id +
        " / LOOK " +
        (index + 1) +
        " / " +
        (refs || "no attached references") +
        "\nINTENT: " +
        purposes[d.purpose] +
        ". " +
        d.why +
        "\nACTION: " +
        shot.description +
        "\nDIALOGUE (exact): " +
        dialogue +
        "\nCAMERA: " +
        d.size +
        "; " +
        d.framing +
        "; " +
        d.angle +
        "; " +
        d.move +
        ". " +
        cameraLore.instruction(d.move) +
        " Cue: " +
        (d.cue || "per action beat") +
        "; move " +
        ((shot.duration * d.start) / 100).toFixed(1) +
        "–" +
        ((shot.duration * d.end) / 100).toFixed(1) +
        "s relative to shot start. Attention: " +
        d.attention +
        ". Supplementary blocking (structured camera controls above take priority): " +
        shot.camera +
        "\nSTATE: " +
        [d.startState, d.propState, d.performanceNotes, d.endState]
          .filter(Boolean)
          .join(" | ") +
        "\nAUDIO: " +
        shot.audio +
        (shot.prompt ? "\nOPERATOR DIRECTION: " + shot.prompt : ""),
    );
    offset += shot.duration;
  }
  const header =
    clip.duration +
    " seconds, " +
    data.target.ratio +
    ", " +
    (clip.kind === "single"
      ? "SINGLE SHOT / one continuous take without internal cuts"
      : "MULTISHOT / cut only at the listed shot boundaries") +
    ". " +
    clip.id +
    " / " +
    TEMPLATE_VERSION +
    ".";
  const bindings =
    "REFERENCE ORDER: " +
    (manifest.bindings
      .map(
        (b) =>
          b.tag +
          " = " +
          b.requirementIds
            .map((id) => data.assets.find((a) => a.id === id)?.name || id)
            .join("/") +
          " " +
          b.roles.join("/") +
          " [" +
          b.name +
          "]",
      )
      .join("; ") || "No bound files. Do not invent reference tags.");
  const space =
    "GEOMETRY: " +
    Object.entries(manifest.geometry)
      .filter(([, v]) => v)
      .map(([k, v]) => k + "=" + v)
      .join("; ") +
    ". Preserve approved topology, scale, openings, fixed anchors and travel paths. Invent no unmeasured dimensions.";
  const locks =
    "CONTINUITY LOCK: preserve approved cast/identity/wardrobe, spatial axis, screen direction and prop ownership/hand occupancy. Execute only current actions in order, keep speaker/voice attribution, settle into the final state. Do not add people/props, teleport or change illumination/genre to mimic a reference scene. Context is not an instruction to perform another shot. Verify actual anatomy, motion, audio and temporal continuity through playback QC.";
  function compose(compact) {
    return [
      header,
      bindings,
      space,
      ...lookProfiles.map(
        (v, i) => "LOOK " + (i + 1) + "\n" + look(v.p, compact),
      ),
      ...shotRows,
      locks,
      data.hardGoals?.length
        ? "HARD GOALS: " + data.hardGoals.map((g) => g.text).join(" | ")
        : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  }
  const full = sanitize(compose(false), manifest),
    provider = sanitize(compose(true), manifest);
  if (full.unbound || provider.unbound)
    issues.push("Tag aset tidak terikat pada lampiran clip.");
  const promptLimit=extendedReferences?15000:4000;
  if (provider.text.length > promptLimit)
    issues.push(
      "Prompt provider " +
        provider.text.length +
        " karakter melebihi "+promptLimit+". Ringkas arahan atau pecah clip; teks tidak dipotong otomatis.",
    );
  return {
    ...clip,
    manifest,
    fullPrompt: full.text,
    providerPrompt: provider.text,
    issues: [...new Set(issues)],
    template: TEMPLATE_VERSION,
  };
}
export function compileClips(data, resolve, extendedReferences = false) {
  return planClips(data).map((clip) => compileClip(clip, data, resolve, extendedReferences));
}
