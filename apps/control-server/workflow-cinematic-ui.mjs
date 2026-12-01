import {
  profileFields,
  normalizeProfile,
  effectiveProfile,
  normalizeDirection,
  purposes,
  sizes,
  angles,
  framings,
  movements,
  cameraLore,
  intent,
  compileClips,
} from "/workflow-core/index.mjs";
import { visualChoices } from "/workflow-visual.mjs";
import { drawDiagram } from "/workflow-diagram.mjs";
const h = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const options = (values, value) =>
  values
    .map(
      (v) =>
        '<option value="' +
        h(typeof v === "string" ? v : v.id) +
        '" ' +
        ((typeof v === "string" ? v : v.id) === value ? "selected" : "") +
        ">" +
        h(typeof v === "string" ? v : v.label) +
        "</option>",
    )
    .join("");
const variants = {
  reaction: [
    [
      "Medium close-up",
      "Eye level",
      "Single",
      "Locked camera",
      "Tahan wajah agar jeda respons terbaca.",
    ],
    [
      "Close-up",
      "Eye level",
      "Over-the-shoulder",
      "Slow push-in",
      "Mendekat saat informasi diterima; periksa tekanan pada akting.",
    ],
    [
      "Medium two-shot",
      "Eye level",
      "Two-shot",
      "Locked camera",
      "Lihat respons timbal balik kedua tokoh.",
    ],
  ],
  connection: [
    [
      "Medium close-up",
      "Eye level",
      "Over-the-shoulder",
      "Slow push-in",
      "Mendekat pada perubahan perasaan yang terlihat.",
    ],
    [
      "Medium two-shot",
      "Eye level",
      "Two-shot",
      "Locked camera",
      "Biarkan gestur dua tokoh membawa kedekatan.",
    ],
    [
      "Medium",
      "Shoulder level",
      "Over-the-shoulder",
      "Short arc",
      "Ubah sudut hubungan sambil menjaga arah layar.",
    ],
  ],
  comedy: [
    [
      "Medium close-up",
      "Eye level",
      "Single",
      "Locked camera",
      "Jaga timing balasan dan ekspresi punchline.",
    ],
    [
      "Medium two-shot",
      "Eye level",
      "Two-shot",
      "Pan reveal",
      "Buka lawan main atau informasi baru dengan arah jelas.",
    ],
    [
      "Insert",
      "High angle",
      "Insert",
      "Locked camera",
      "Tunjukkan detail yang memberi makna baru pada dialog.",
    ],
  ],
  geography: [
    [
      "Wide",
      "Eye level",
      "Two-shot",
      "Locked camera",
      "Tampilkan hubungan tokoh dan ruang sekaligus.",
    ],
    [
      "Medium",
      "Eye level",
      "Two-shot",
      "Side tracking",
      "Ikuti perpindahan tokoh sejajar dengan lintasannya.",
    ],
    [
      "Wide",
      "Shoulder level",
      "Single",
      "Pan reveal",
      "Buka ruang berikutnya ketika aksi mengarah ke sana.",
    ],
  ],
  reveal: [
    [
      "Medium",
      "Eye level",
      "Point of view",
      "Pan reveal",
      "Buka informasi dari sudut pandang tokoh.",
    ],
    [
      "Insert",
      "High angle",
      "Insert",
      "Locked camera",
      "Arahkan perhatian ke detail yang mengubah makna.",
    ],
    [
      "Medium two-shot",
      "Eye level",
      "Two-shot",
      "Slow pull-out",
      "Perluas frame untuk membuka konteks tersembunyi.",
    ],
  ],
  tension: [
    [
      "Medium two-shot",
      "Eye level",
      "Two-shot",
      "Locked camera",
      "Tahan kedua tokoh dan jarak di antara mereka.",
    ],
    [
      "Close-up",
      "Eye level",
      "Single",
      "Slow push-in",
      "Mendekat pada tokoh yang menahan respons.",
    ],
    [
      "Medium",
      "High angle",
      "Single",
      "Slow pull-out",
      "Perluas ruang kosong ketika tokoh merasa tersisih.",
    ],
  ],
};
let frame = null;
export function stopCinematic() {
  if (frame) cancelAnimationFrame(frame);
  frame = null;
}
function profileForm(profile, prefix, disabled = false) {
  const field = (key, label, values) =>
    '<label for="' +
    prefix +
    "-" +
    key +
    '">' +
    label +
    "</label>" +
    (values
      ? '<select id="' +
        prefix +
        "-" +
        key +
        '" data-profile-field="' +
        key +
        '" ' +
        (disabled ||
        (key === "visualRealism" && profile.visualMedium === "Live action")
          ? "disabled"
          : "") +
        ">" +
        options(values, profile[key]) +
        "</select>"
      : '<input id="' +
        prefix +
        "-" +
        key +
        '" data-profile-field="' +
        key +
        '" maxlength="1200" value="' +
        h(profile[key]) +
        '" ' +
        (disabled ? "disabled" : "") +
        ">");
  return (
    '<div class="profile-grid">' +
    profileFields
      .map(
        (group) =>
          '<article class="profile-group"><h4>' +
          group.title +
          "</h4>" +
          (group.key === "mood"
            ? field("visualMedium", "Medium visual", intent.media) +
              '<p class="helptext">Bentuk penyajian: live action atau animasi.</p>' +
              field(
                "visualRealism",
                "Realisme / rendering",
                intent.renderingsFor(profile.visualMedium),
              ) +
              '<p class="helptext">' +
              (profile.visualMedium === "Live action"
                ? "Wajib: Realism / Photorealistic untuk manusia, anatomi, kulit dan material yang nyata."
                : "Pilih rendering sesuai medium.") +
              "</p>" +
              field("visualGenre", "Genre cerita", intent.genres) +
              '<p class="helptext">Jenis cerita dan konflik, terpisah dari tingkat realisme.</p>'
            : "") +
          field(
            group.key,
            group.key === "mood" ? "Mood / vibe" : "Pilihan utama",
            group.values,
          ) +
          "<details><summary>Sesuaikan detail</summary>" +
          group.extra
            .filter(
              ([key]) =>
                group.key !== "mood" ||
                !["visualMedium", "visualGenre"].includes(key),
            )
            .map(([key, label, values]) => field(key, label, values))
            .join("") +
          "</details></article>",
      )
      .join("") +
    "</div>"
  );
}
function bindProfile(box, profile, ctx) {
  box.querySelectorAll("[data-profile-field]").forEach((input) => {
    input.oninput = () => {
      profile[input.dataset.profileField] = input.value;
      Object.assign(profile, normalizeProfile(profile));
      ctx.data.workflowVersion = 2;
      ctx.mark();
    };
    if (input.tagName === "SELECT")
      input.onchange = () => queueMicrotask(ctx.render);
  });
  visualChoices.attach(box);
}
function clipControls(data) {
  return (
    '<fieldset class="clip-modes"><legend>Format clip & prompt</legend><div class="clip-choices">' +
    [
      ["single", "Single Shot Clip", "Satu shot per clip, tanpa cut internal."],
      [
        "multi",
        "Multishot Clip",
        "Shot berurutan satu scene digabung sampai batas durasi.",
      ],
      [
        "auto",
        "Disesuaikan Otomatis Clip",
        "Usulan lokal maksimal dua shot dengan kamera tenang.",
      ],
    ]
      .map(
        ([id, label, desc]) =>
          '<label class="clip-choice ' +
          ((data.clipFormat || "single") === id ? "selected" : "") +
          '"><input type="radio" name="wf-clip-format" data-clip-format value="' +
          id +
          '" ' +
          ((data.clipFormat || "single") === id ? "checked" : "") +
          "><strong>" +
          label +
          "</strong><small>" +
          desc +
          "</small></label>",
      )
      .join("") +
    '</div><label for="wf-clip-limit">Durasi maksimal clip · detik</label><input id="wf-clip-limit" type="number" min="4" max="30" step="1" value="' +
    (data.clipLimit || 30) +
    '"><p class="helptext">Rencanakan klip 4–30 detik. Batas akhir mengikuti format yang dipilih. Kamu bisa mengarahkan setiap shot.</p></fieldset>'
  );
}
function bindClipControls(box, ctx) {
  box.querySelectorAll("[data-clip-format]").forEach(
    (input) =>
      (input.onchange = () => {
        ctx.data.clipFormat = input.value;
        ctx.data.workflowVersion = 2;
        ctx.mark();
        queueMicrotask(ctx.render);
      }),
  );
  box.querySelector("#wf-clip-limit").onchange = (e) => {
    ctx.data.clipLimit = Math.max(
      4,
      Math.min(30, Math.round(Number(e.target.value) || 30)),
    );
    ctx.data.workflowVersion = 2;
    ctx.mark();
    queueMicrotask(ctx.render);
  };
}
function beforeFooter(root, el) {
  const footer = root.querySelector("#wf-editor > .wf-actions");
  if (footer) footer.before(el);
  else root.querySelector("#wf-editor").append(el);
}
export function mountCinematic(root, ctx) {
  stopCinematic();
  const { data } = ctx;
  data.productionProfile = normalizeProfile(data.productionProfile || {});
  data.referenceLibrary ||= [];
  data.environmentGeometry ||= { layout: "", scale: "", anchors: "", axis: "" };
  if ([0, 1].includes(data.step)) {
    const box = document.createElement("section");
    box.className = "production-look";
    box.id = "wf-production-look";
    box.innerHTML =
      clipControls(data) +
      '<h3>Arah visual & audio proyek</h3><p class="helptext">Profil diwariskan ke shot. Sutradara dapat menyesuaikan dan mengunci tiap shot.</p>' +
      profileForm(data.productionProfile, "project-look");
    beforeFooter(root, box);
    bindProfile(box, data.productionProfile, ctx);
    bindClipControls(box, ctx);
  }
  if (data.step === 2) mountAssets(root, ctx);
  if ([3, 4].includes(data.step) && data.shots.length) mountDirector(root, ctx);
}
function mountAssets(root, ctx) {
  const { data } = ctx;
  root.querySelectorAll("[data-wf-link]").forEach((select) => {
    if (
      data.referenceLibrary.some(
        (e) => e.requirementId === select.dataset.wfLink,
      )
    ) {
      select.disabled = true;
      const note = document.createElement("small");
      note.textContent = "Pemetaan multi-aset diatur pada pustaka di atas.";
      select.after(note);
    }
  });
  root
    .querySelectorAll("[data-wf-file]")
    .forEach((input) => input.closest("label").remove());
  const box = document.createElement("section");
  box.className = "asset-intake";
  box.id = "wf-unified-assets";
  box.innerHTML =
    '<h3>Tambahkan semua aset di sini</h3><p class="helptext">Pustaka proyek menerima gambar, MP3 dan video. Master ditautkan ke kebutuhan hasil mapping, scene, shot, atau semua clip. Berkas disimpan pada backend lokal komputer ini.</p><label for="wf-master-files" class="dropzone">Pilih / jatuhkan berkas<input id="wf-master-files" type="file" accept=".png,.jpg,.jpeg,.webp,.mp3,.mp4,.mov" multiple></label><p class="helptext">Gambar maksimal 10 MB. Audio/video referensi maksimal 5 MB per berkas. Total durasi dan jumlah lampiran diperiksa per clip serta mengikuti profil provider.</p><p id="wf-upload-note" role="status"></p><div class="wf-library-list">' +
    data.referenceLibrary
      .map((entry) => {
        const file = ctx.media.find((f) => f.id === entry.assetId);
        return (
          '<article class="wf-library-row" data-wf-reference="' +
          entry.id +
          '">' +
          (file?.kind === "image"
            ? '<img alt="" src="/api/media/assets/' + file.id + '/media">'
            : "") +
          "<strong>" +
          h(entry.name) +
          '</strong><p class="helptext">' +
          h(
            file
              ? file.kind + " · " + Math.round(file.bytes / 1024) + " KB"
              : "Berkas perlu dilampirkan ulang",
          ) +
          '</p><label>Rujukan untuk<select data-reference-target="' +
          entry.id +
          '">' +
          options(
            [
              { id: "", label: "Aset tambahan / lainnya" },
              ...data.assets.map((a) => ({ id: a.id, label: a.name })),
            ],
            entry.requirementId || "",
          ) +
          '</select></label><label>Peran<select data-reference-role="' +
          entry.id +
          '">' +
          options(
            file?.kind === "audio"
              ? ["voice", "sfx", "other"]
              : ["identity", "geometry", "prop", "motion", "style", "other"],
            entry.role,
          ) +
          '</select></label><label>Pemakaian<select data-reference-scope="' +
          entry.id +
          '">' +
          options(
            [
              { id: "unused", label: "Belum dipakai clip" },
              { id: "mapped", label: "Ikuti kebutuhan mapping" },
              { id: "project", label: "Semua clip proyek" },
              ...data.scenes.map((s) => ({
                id: "scene:" + s.id,
                label: s.title,
              })),
              ...data.shots.map((s) => ({ id: "shot:" + s.id, label: s.id })),
            ],
            entry.scope === "scene"
              ? "scene:" + entry.sceneId
              : entry.scope === "shot"
                ? "shot:" + entry.shotId
                : entry.scope,
          ) +
          '</select></label><button type="button" class="ghost" data-reference-remove="' +
          entry.id +
          '">Lepas lampiran</button><small>Berkas tetap tersedia di menu Aset untuk dikelola atau dihapus.</small></article>'
        );
      })
      .join("") +
    "</div>";
  const first = root.querySelector(".wf-asset");
  if (first) first.before(box);
  else beforeFooter(root, box);
  const body = (entry) => ({ ...ctx.body(), ...entry });
  async function update(entry) {
    ctx.apply(
      await ctx.api("/api/workflow/reference", {
        method: "POST",
        body: body(entry),
      }),
    );
  }
  for (const key of ["target", "role", "scope"])
    box.querySelectorAll("[data-reference-" + key + "]").forEach(
      (input) =>
        (input.onchange = () =>
          ctx.run(async () => {
            const entry = {
              ...data.referenceLibrary.find(
                (e) =>
                  e.id ===
                  input.dataset[
                    "reference" + key[0].toUpperCase() + key.slice(1)
                  ],
              ),
            };
            if (key === "target") {
              entry.requirementId = input.value || null;
              const requirement = data.assets.find(
                  (a) => a.id === entry.requirementId,
                ),
                file = ctx.media.find((a) => a.id === entry.assetId);
              if (requirement)
                entry.role =
                  file?.kind === "audio"
                    ? requirement.kind === "character" ||
                      requirement.kind === "audio"
                      ? "voice"
                      : "sfx"
                    : requirement.kind === "character"
                      ? "identity"
                      : requirement.kind === "environment"
                        ? "geometry"
                        : "prop";
              if (!entry.requirementId && entry.scope === "mapped")
                entry.scope = "project";
            }
            if (key === "role") entry.role = input.value;
            if (key === "scope") {
              const [scope, id] = input.value.split(":");
              entry.scope = scope;
              entry.sceneId = scope === "scene" ? id : null;
              entry.shotId = scope === "shot" ? id : null;
            }
            await update(entry);
          })),
    );
  box.querySelectorAll("[data-reference-remove]").forEach(
    (button) =>
      (button.onclick = () =>
        ctx.run(async () => {
          ctx.apply(
            await ctx.api("/api/workflow/reference/remove", {
              method: "POST",
              body: { ...ctx.body(), id: button.dataset.referenceRemove },
            }),
          );
        })),
  );
  async function upload(files) {
    return ctx.run(async () => {
      for (const file of files) {
        if (/\.(mp3|mp4|mov)$/i.test(file.name) && file.size > 5 * 1024 * 1024)
          throw Error("REFERENCE_FILE_MAX_5MB");
        const asset = await ctx.upload(file);
        const candidates = data.assets.filter(
          (a) =>
            file.name
              .toLocaleLowerCase()
              .includes(a.name.split(" · ")[0].toLocaleLowerCase()) ||
            (a.kind === "environment" &&
              /envi|floorplan|denah|koridor|corridor/i.test(file.name)),
        );
        const requirement = candidates.length === 1 ? candidates[0] : null;
        await update({
          assetId: asset.id,
          requirementId: requirement?.id || null,
          scope: requirement ? "mapped" : "project",
          role:
            asset.kind === "audio"
              ? requirement
                ? "voice"
                : "sfx"
              : requirement?.kind === "character"
                ? "identity"
                : requirement?.kind === "environment"
                  ? "geometry"
                  : asset.kind === "video"
                    ? "motion"
                    : "prop",
        });
      }
      ctx.status(
        "Lampiran tersimpan. Periksa usulan pemetaan dari nama berkas.",
      );
    });
  }
  box.querySelector("#wf-master-files").onchange = (e) =>
    upload([...e.target.files]);
  const drop = box.querySelector(".dropzone");
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => {
    e.preventDefault();
    upload([...e.dataTransfer.files]);
  };
  const geometry = document.createElement("details");
  geometry.open = data.assets.some((a) => a.kind === "environment");
  geometry.className = "geometry-fields";
  geometry.innerHTML =
    '<summary>Environment · geometri ruang</summary><p class="helptext">Environment mewakili ruang fisik: orientasi, bukaan, jalur, skala dan titik tetap. Ukuran yang belum diketahui dapat dikosongkan.</p>' +
    [
      ["layout", "Orientasi, bukaan & jalur"],
      ["scale", "Ukuran / skala yang diketahui"],
      ["anchors", "Titik tetap & hubungan antarobjek"],
      ["axis", "Sumbu kamera & arah layar"],
    ]
      .map(
        ([key, label]) =>
          '<label for="wf-geometry-' +
          key +
          '">' +
          label +
          '</label><textarea id="wf-geometry-' +
          key +
          '" data-geometry="' +
          key +
          '" rows="2" maxlength="2000">' +
          h(data.environmentGeometry[key]) +
          "</textarea>",
      )
      .join("");
  beforeFooter(root, geometry);
  geometry.querySelectorAll("[data-geometry]").forEach(
    (input) =>
      (input.oninput = () => {
        data.environmentGeometry[input.dataset.geometry] = input.value;
        data.workflowVersion = 2;
        ctx.mark();
      }),
  );
}
function movementGuide(el, d) {
  const select = el.querySelector("#cine-move"),
    selected = cameraLore.find(d.move);
  const box = document.createElement("div");
  box.className = "movement-guide";
  const note = document.createElement("p");
  note.className = "helptext";
  note.id = "cine-technique-note";
  note.textContent =
    selected.instruction + (selected.warning ? " " + selected.warning : "");
  box.append(note);
  const details = document.createElement("details");
  details.className = "movement-picker";
  details.innerHTML =
    '<summary>Pilih teknik gerak dengan skema</summary><p class="helptext">Skema menunjukkan arah gerak kamera. Framing OTS, lensa fisheye, angle dan fokus berada di kontrol teknis masing-masing.</p><input type="search" aria-label="Cari teknik gerak kamera" placeholder="Cari dolly, orbit, drone, zoom…"><div class="motion-choice-grid"></div>';
  const grid = details.querySelector(".motion-choice-grid");
  for (const value of movements) {
    const technique = cameraLore.find(value),
      button = document.createElement("button");
    button.type = "button";
    button.className = "motion-card";
    button.disabled = select.disabled;
    button.dataset.search = (
      value +
      " " +
      technique.family
    ).toLocaleLowerCase();
    button.setAttribute("aria-pressed", String(value === d.move));
    const paths = {
      locked: "M30 65 L30 65",
      "dolly-in": "M90 78 L90 35",
      "dolly-out": "M90 35 L90 78",
      through: "M90 80 L90 15",
      "truck-left": "M145 65 L35 65",
      "truck-right": "M35 65 L145 65",
      pan: "M90 70 Q45 30 20 50",
      "tilt-up": "M25 75 L25 15",
      "tilt-down": "M25 15 L25 75",
      orbit: "M40 65 A55 25 0 1 1 140 65",
      roll: "M40 65 C0 5 165 5 140 65 C125 80 75 20 90 15",
      "pedestal-up": "M30 75 L30 20",
      "pedestal-down": "M30 20 L30 75",
      "crane-up": "M25 75 Q95 70 135 15",
      "crane-down": "M135 15 Q95 70 25 75",
      "zoom-in": "M55 75 L90 30 L125 75",
      "zoom-out": "M70 70 L90 20 L110 70",
      snap: "M35 75 L90 20 L145 75",
      zolly: "M55 75 L90 25 L125 75",
      flyover: "M20 22 L155 22",
      "drone-reveal": "M20 70 Q65 75 150 15",
      fpv: "M20 15 Q110 25 140 80",
      handheld: "M20 65 L45 59 L70 67 L95 60 L120 65 L145 59",
      leading: "M90 35 L90 75",
      follow: "M90 75 L90 35",
      pov: "M70 75 Q110 55 80 35 Q65 20 90 10",
      hyperlapse: "M30 75 L55 65 L80 40 L100 30 L145 15",
      macro: "M35 70 L90 20 L145 70",
      cosmic: "M15 80 L90 10 L165 80",
      bullet: "M35 65 Q90 5 145 65",
      "ground-track": "M20 75 L155 75",
    };
    button.innerHTML =
      '<svg viewBox="0 0 180 90" aria-hidden="true"><rect x="2" y="2" width="176" height="86" rx="9" fill="#101b24"/><circle cx="90" cy="30" r="10" fill="#7c97a8"/><path d="' +
      (paths[technique.kind] || paths.locked) +
      '" fill="none" stroke="#7dd3fc" stroke-width="3" stroke-dasharray="5 3"/><rect x="22" y="65" width="15" height="10" rx="2" fill="#c3ebff"/></svg>';
    const title = document.createElement("strong");
    title.textContent = value;
    button.append(title);
    const family = document.createElement("small");
    family.textContent = technique.family;
    button.append(family);
    button.onclick = () => {
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    grid.append(button);
  }
  details.querySelector("input").oninput = (event) => {
    for (const card of grid.children)
      card.hidden = !card.dataset.search.includes(
        event.target.value.toLocaleLowerCase(),
      );
  };
  box.append(details);
  select.after(box);
}

function mountDirector(root, ctx) {
  const { data } = ctx;
  const shot =
    data.shots.find((s) => s.id === ctx.selectedShot) || data.shots[0];
  shot.direction = normalizeDirection(shot.direction || {});
  const d = shot.direction;
  const box = document.createElement("section");
  box.className = "director";
  box.id = "wf-cinematic-director";
  const select = (id, label, values, value) =>
    '<div><label for="' +
    id +
    '">' +
    label +
    '</label><select id="' +
    id +
    '" ' +
    (d.locked ? "disabled" : "") +
    ">" +
    options(values, value) +
    "</select></div>";
  box.innerHTML =
    '<h3>Arahkan perhatian penonton</h3><label for="cine-shot">Shot yang diarahkan</label><select id="cine-shot">' +
    options(
      data.shots.map((s) => ({
        id: s.id,
        label: s.id + " · " + s.duration + " dtk · " + s.title,
      })),
      shot.id,
    ) +
    '</select><div class="grid">' +
    select(
      "cine-purpose",
      "Fungsi dalam cerita",
      Object.entries(purposes).map(([id, label]) => ({ id, label })),
      d.purpose,
    ) +
    '<label class="inline-check"><input id="cine-lock" type="checkbox" ' +
    (d.locked ? "checked" : "") +
    '>Kunci pilihan sutradara</label></div><div class="shot-grid"><div><div class="grid">' +
    select("cine-size", "Ukuran shot", sizes, d.size) +
    select("cine-frame", "Hubungan dalam frame", framings, d.framing) +
    select("cine-angle", "Sudut kamera", angles, d.angle) +
    select("cine-move", "Gerak kamera", movements, d.move) +
    '</div><p class="helptext">' +
    h(cameraLore.instruction(d.move)) +
    "</p><details><summary>Lintasan & keputusan gerak</summary><p>" +
    h(
      cameraLore.find(d.move).warning ||
        "Motivasikan gerak dari perubahan informasi atau emosi. Kamera diam tetap tersedia.",
    ) +
    "</p>" +
    [
      ["attention", "Apa yang perlu dilihat penonton?"],
      ["cue", "Pemicu gerak / perubahan perhatian"],
      ["why", "Alasan pengarahan"],
    ]
      .map(
        ([key, label]) =>
          "<label>" +
          label +
          '<input data-direction="' +
          key +
          '" maxlength="2000" value="' +
          h(d[key]) +
          '" ' +
          (d.locked ? "disabled" : "") +
          "></label>",
      )
      .join("") +
    '<div class="grid"><label>Mulai gerak · %<input id="cine-start" data-direction="start" type="number" min="0" max="100" value="' +
    d.start +
    '" ' +
    (d.locked ? "disabled" : "") +
    '></label><label>Kamera menetap · %<input id="cine-end" data-direction="end" type="number" min="0" max="100" value="' +
    d.end +
    '" ' +
    (d.locked ? "disabled" : "") +
    '></label></div></details></div><div class="visual"><div class="demo"><canvas id="cine-preview" width="360" height="640" role="img" aria-label="Skema komposisi"></canvas></div><div class="play-controls"><button type="button" id="cine-play">Putar</button><input id="cine-scrub" type="range" min="0" max="100" value="0" aria-label="Waktu preview"><small id="cine-time"></small></div><canvas class="axis" id="cine-axis" width="440" height="220" aria-label="Skema lintasan dan sumbu"></canvas><p class="helptext">Skema ilustratif; hasil video dinilai melalui playback QC.</p></div></div><details class="shot-profile"><summary>Gaya visual & audio shot ini</summary><label class="inline-check"><input id="cine-ownprofile" type="checkbox" ' +
    (shot.lookOverride ? "checked" : "") +
    " " +
    (d.locked ? "disabled" : "") +
    ">Sesuaikan khusus shot ini</label>" +
    profileForm(
      effectiveProfile(shot, data),
      "shot-look",
      d.locked || !shot.lookOverride,
    ) +
    '</details><details class="shot-continuity"><summary>Rinci aksi & kontinuitas</summary>' +
    [
      ["startState", "Posisi / keadaan awal"],
      ["propState", "Prop, tangan & kontak"],
      ["performanceNotes", "Beat akting & respons"],
      ["endState", "Keadaan akhir / sambungan"],
    ]
      .map(
        ([key, label]) =>
          "<label>" +
          label +
          '<textarea rows="2" data-direction="' +
          key +
          '" maxlength="2000" ' +
          (d.locked ? "disabled" : "") +
          ">" +
          h(d[key]) +
          "</textarea></label>",
      )
      .join("") +
    '</details><details><summary>Prompt clip yang memuat shot ini</summary><pre id="cine-prompt"></pre></details>';
  beforeFooter(root, box);
  box.querySelector("#cine-shot").onchange = (e) => {
    ctx.setSelected(e.target.value);
    queueMicrotask(ctx.render);
  };
  for (const [id, key] of [
    ["cine-purpose", "purpose"],
    ["cine-size", "size"],
    ["cine-frame", "framing"],
    ["cine-angle", "angle"],
    ["cine-move", "move"],
  ])
    box.querySelector("#" + id).onchange = (e) => {
      d[key] = e.target.value;
      if (key === "move") {
        const t = cameraLore.find(d.move);
        if (t.angle) d.angle = t.angle;
        if (t.framing) d.framing = t.framing;
      }
      data.workflowVersion = 2;
      ctx.mark();
      queueMicrotask(ctx.render);
    };
  box.querySelector("#cine-lock").onchange = (e) => {
    d.locked = e.target.checked;
    if (d.locked)
      shot.profileSnapshot = effectiveProfile(
        { ...shot, direction: { ...d, locked: false } },
        data,
      );
    else shot.profileSnapshot = null;
    ctx.mark();
    queueMicrotask(ctx.render);
  };
  box.querySelector("#cine-ownprofile").onchange = (e) => {
    shot.lookOverride = e.target.checked
      ? normalizeProfile(data.productionProfile)
      : null;
    ctx.mark();
    queueMicrotask(ctx.render);
  };
  if (shot.lookOverride && !d.locked)
    bindProfile(box.querySelector(".shot-profile"), shot.lookOverride, ctx);
  else visualChoices.attach(box.querySelector(".shot-profile"));
  function preview() {
    const clip = compileClips(data, (id) =>
      ctx.media.find((a) => a.id === id),
    ).find((c) => c.shots.some((s) => s.id === shot.id));
    box.querySelector("#cine-prompt").textContent = clip?.fullPrompt || "";
  }
  box.querySelectorAll("[data-direction]").forEach(
    (input) =>
      (input.oninput = () => {
        d[input.dataset.direction] =
          input.type === "number" ? Number(input.value) : input.value;
        data.workflowVersion = 2;
        ctx.mark();
        preview();
      }),
  );
  movementGuide(box, d);
  const alternatives = document.createElement("details");
  alternatives.innerHTML =
    '<summary>Bandingkan tiga alternatif pengarahan</summary><p class="helptext">Usulan lokal mengikuti fungsi shot; tinjau terhadap aksi, ruang dan kontinuitas.</p><div class="choices"></div>';
  for (const v of variants[d.purpose]) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice";
    button.disabled = d.locked;
    button.textContent = v[0] + " / " + v[3] + " — " + v[4];
    button.onclick = () => {
      Object.assign(d, {
        size: v[0],
        angle: v[1],
        framing: v[2],
        move: v[3],
        why: v[4],
      });
      ctx.mark();
      queueMicrotask(ctx.render);
    };
    alternatives.querySelector(".choices").append(button);
  }
  box.querySelector(".shot-grid").before(alternatives);
  visualChoices.attach(box);
  let progress = 0,
    playing = false,
    last = 0;
  const draw = () => {
    box.querySelector("#cine-time").textContent = drawDiagram(
      box.querySelector("#cine-preview"),
      box.querySelector("#cine-axis"),
      d,
      shot,
      progress,
    );
    box.querySelector("#cine-scrub").value = progress;
  };
  const tick = (time) => {
    if (!box.isConnected) return;
    progress = Math.min(
      100,
      progress + (last ? (time - last) / 10 / shot.duration : 0),
    );
    last = time;
    draw();
    if (progress < 100 && playing) frame = requestAnimationFrame(tick);
    else {
      playing = false;
      box.querySelector("#cine-play").textContent = "Putar";
    }
  };
  box.querySelector("#cine-play").onclick = () => {
    if (playing) {
      playing = false;
      stopCinematic();
      box.querySelector("#cine-play").textContent = "Putar";
      return;
    }
    if (progress >= 100) progress = 0;
    playing = true;
    last = 0;
    box.querySelector("#cine-play").textContent = "Jeda";
    frame = requestAnimationFrame(tick);
  };
  box.querySelector("#cine-scrub").oninput = (e) => {
    playing = false;
    stopCinematic();
    progress = Number(e.target.value);
    draw();
  };
  draw();
  preview();
  if (d.locked)
    root.querySelector("#wf-shot-camera")?.setAttribute("disabled", "");
}
export function clipData(data, media, extendedReferences=false) {
  return compileClips(data, (id) => media.find((f) => f.id === id), extendedReferences);
}
