import { grades } from "/workflow-core/grades.mjs";
const window = { AragiGradeLibrary: grades };
/* Visual choices reuse frames from the supplied visual-styles.mp4, not generated previews. */
const visualChoices = (() => {
  const thumb = (label, file) => ({
    label,
    image: "/workflow-styles/" + file + ".jpg",
  });
  const fields = {
    mood: [
      thumb("Romcom natural", "mood-romantic"),
      thumb("Drama intim", "mood-melancholic"),
      thumb("Tegang tertahan", "mood-tense"),
      thumb("Komedi ekspresif", "mood-romantic"),
    ],
    lighting: [
      thumb("Soft daylight", "light-soft"),
      thumb("High-key lembut", "light-high-key"),
      thumb("Low-key berdimensi", "light-low-key"),
      thumb("Practical night", "light-motivated"),
      thumb("Chiaroscuro", "light-chiaroscuro"),
      thumb("Noir", "light-noir"),
      thumb("Hard contrast", "light-hard"),
    ],
    lightDirection: [
      thumb("Sesuai master", "direction-three-point"),
      thumb("Front light", "direction-front"),
      thumb("Side light", "direction-side"),
      thumb("Backlight", "direction-back"),
      thumb("Top light", "direction-top"),
      thumb("Rim light", "direction-rim"),
      thumb("Three-point", "direction-three-point"),
      thumb("Butterfly", "direction-butterfly"),
      thumb("Rembrandt", "direction-rembrandt"),
    ],
    grade: [
      thumb("Warm-neutral natural", "grade-natural"),
      thumb("Pastel romcom", "grade-faded"),
      thumb("Cool restrained", "grade-desaturated"),
      thumb("Kontras sinematik", "grade-bleach"),
      thumb("Monochrome", "grade-mono"),
    ],
    camera: [
      thumb("Look digital cinema natural", "body-arri"),
      thumb("ARRI ALEXA 35 look", "body-arri"),
      thumb("Sony VENICE look", "body-sony"),
      thumb("RED MONSTRO look", "body-red"),
      thumb("Blackmagic Cinema look", "body-blackmagic"),
      thumb("16 mm film look", "body-film16"),
      thumb("Super 8 look", "body-super8"),
      thumb("Mobile camera look", "body-mobile"),
      thumb("Action camera look", "body-action"),
    ],
    aperture: [
      thumb("T2", "depth-very-shallow"),
      thumb("T2.8", "depth-shallow"),
      thumb("T4", "depth-medium"),
      thumb("T5.6", "depth-deep"),
    ],
    angle: [
      thumb("Eye level", "angle-eye-level"),
      thumb("Low angle", "angle-low-angle"),
      thumb("High angle", "angle-high-angle"),
      thumb("Ground level", "angle-ground-level"),
      thumb("Overhead", "angle-overhead"),
      thumb("Dutch angle", "angle-dutch-angle"),
    ],
    size: [
      thumb("Extreme close-up", "size-extreme-close"),
      thumb("Close-up", "size-close"),
      thumb("Medium close-up", "size-medium-close"),
      thumb("Medium", "size-medium"),
      thumb("Wide", "size-wide"),
      thumb("Full body", "size-full-body"),
      thumb("Establishing", "size-establishing"),
    ],
    framing: [
      thumb("Single", "size-medium-close"),
      thumb("Two-shot", "size-two-shot"),
      thumb("Over-the-shoulder", "angle-ots"),
      thumb("Point of view", "angle-pov"),
      thumb("Insert", "size-insert"),
    ],
  };
  function itemsFor(key) {
    const base = fields[key] || [];
    if (key === "grade")
      return [
        ...window.AragiGradeLibrary.recipes.map((r) => ({
          label: r.title,
          recipe: r,
        })),
        ...base,
      ];
    return base;
  }
  function attach(container) {
    const selects = [
      ...container.querySelectorAll("select[data-profile-field]"),
    ];
    for (const [id, key] of [
      ["cine-angle", "angle"],
      ["cine-size", "size"],
      ["cine-frame", "framing"],
    ]) {
      const input = container.querySelector("#" + id);
      if (input) {
        input.dataset.visualField = key;
        selects.push(input);
      }
    }
    for (const input of selects) {
      if (input.nextElementSibling?.classList.contains("visual-picker"))
        continue;
      const key = input.dataset.profileField || input.dataset.visualField;
      const options = new Set([...input.options].map((o) => o.value));
      const items = itemsFor(key).filter((item) => options.has(item.label));
      if (!items.length) continue;
      const details = document.createElement("details");
      details.className = "visual-picker";
      const summary = document.createElement("summary");
      summary.textContent =
        key === "grade"
          ? "Pilih look secara visual"
          : "Pilih lewat contoh visual";
      details.append(summary);
      if (key === "grade") {
        const filter = document.createElement("input");
        filter.type = "search";
        filter.placeholder = "Cari look, kode, atau kategori…";
        filter.setAttribute("aria-label", "Cari pilihan color grading");
        details.append(filter);
        filter.oninput = () => {
          for (const card of grid.children)
            card.hidden = !card.dataset.search.includes(
              filter.value.toLocaleLowerCase(),
            );
        };
      }
      const note = document.createElement("p");
      note.className = "helptext";
      note.textContent =
        key === "grade"
          ? "Palet ilustratif referensi look mengikuti resep teks dan status versi katalog. Kecocokan tampilan akhir dinilai lewat QC hasil video."
          : "Contoh visual membantu membandingkan teknik. Tampilan akhir mengikuti aset dan arahan shot; karakter kamera dan aperture dipakai sebagai target visual.";
      details.append(note);
      const grid = document.createElement("div");
      grid.className = "visual-choice-grid";
      for (const item of items) {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "visual-card";
        card.disabled = input.disabled;
        card.dataset.value = item.label;
        card.dataset.search = (
          item.label +
          " " +
          (item.recipe?.group || "")
        ).toLocaleLowerCase();
        card.setAttribute("aria-pressed", String(input.value === item.label));
        if (item.recipe) {
          const palette = document.createElement("span");
          palette.className = "grade-palette";
          palette.setAttribute("aria-hidden", "true");
          for (const color of item.recipe.palette) {
            const swatch = document.createElement("i");
            swatch.style.backgroundColor = color;
            palette.append(swatch);
          }
          card.append(palette);
        } else {
          const img = document.createElement("img");
          img.src = item.image;
          img.alt = "";
          img.loading = "lazy";
          img.width = 240;
          img.height = 240;
          card.append(img);
        }
        const label = document.createElement("strong");
        label.textContent = item.label;
        card.append(label);
        if (item.recipe) {
          const badge = document.createElement("small");
          badge.textContent =
            item.recipe.group +
            " · " +
            item.recipe.status +
            " · v" +
            item.recipe.version;
          card.append(badge);
        }
        card.onclick = () => {
          if (input.disabled) return;
          input.value = item.label;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.dispatchEvent(new Event("change", { bubbles: true }));
          sync();
        };
        grid.append(card);
      }
      function sync() {
        for (const card of grid.children)
          card.setAttribute(
            "aria-pressed",
            String(card.dataset.value === input.value),
          );
        const recipe =
          key === "grade" && window.AragiGradeLibrary.find(input.value);
        if (recipe)
          summary.textContent =
            "Look terpilih · " + recipe.code + " · " + recipe.status;
      }
      input.addEventListener("input", sync);
      input.addEventListener("change", sync);
      sync();
      details.append(grid);
      input.after(details);
    }
  }
  return Object.freeze({ attach });
})();

export { visualChoices };
