/** Image direction reuses Workflow vocabulary. Imports/drafts remain local. */
(async () => {
  const [
    { sizes, framings, angles, grades },
    { normalizeImageSpec, compileImagePrompt },
  ] = await Promise.all([
    import("/workflow-core/index.mjs"),
    import("/workflow-core/image.mjs"),
  ]);
  let live = null,
    sending = false,
    poll = null,
    selectedResult = null;
  let slots = [{ assetId: null }],
    projectId,
    uploading = 0;
  const select = (id, label, values, selected) => {
    const box = internalNode("div"),
      caption = internalNode("label", label);
    caption.htmlFor = id;
    const input = document.createElement("select");
    input.id = id;
    for (const value of values) {
      const option = internalNode("option", value);
      option.value = value;
      input.append(option);
    }
    input.value = selected;
    box.append(caption, input);
    return box;
  };
  const direction = $("image-direction");
  direction.append(
    select("image-size", "Jenis shot / ukuran", sizes, "Medium"),
    select("image-framing", "Hubungan dalam frame", framings, "Single"),
    select("image-angle", "Sudut kamera", angles, "Eye level"),
    select("image-grade", "Filter color grading", ["", ...grades.recipes.map(r => r.title)], ""),
    internalNode(
      "p",
      "Pilihan mengikuti dasar sinematografi Workflow. Shot storyboard di atas menautkan gambar ke adegan proyek.",
      "image-studio-help",
    ),
  );
  $("image-grade").options[0].textContent = "Tanpa grading tambahan";
  const spec = () =>
    normalizeImageSpec({
      size: $("image-size").value,
      framing: $("image-framing").value,
      angle: $("image-angle").value,
      grade: $("image-grade").value,
      references: slots.map((s) => s.assetId).filter(Boolean),
    });
  const resolve = (id) => sdAssets.find((a) => a.id === id);
  function compiled() {
    return compileImagePrompt($("image-prompt").value, spec(), resolve);
  }
  function preview() {
    $("image-generate").disabled =
      !!uploading ||
      sending ||
      !live?.enabled ||
      !live.availableModels?.includes($("image-model").value) ||
      !$("image-prompt").value.trim();
    try {
      $("image-compiled-prompt").textContent = $("image-prompt").value.trim()
        ? compiled()
        : "Isi deskripsi gambar untuk menyusun prompt.";
    } catch (e) {
      $("image-compiled-prompt").textContent = message(e);
      $("image-generate").disabled = true;
    }
  }
  function message(e) {
    return (
      {
        IMAGE_LIVE_DISABLED: "Generate gambar sedang OFF.",
        IMAGE_KEY_REQUIRED: "Pembuatan gambar belum tersedia.",
        IMAGE_MODEL_NOT_AVAILABLE:
          "Model gambar tidak tersedia pada key aktif.",
        IMAGE_SUBMISSION_UNCERTAIN:
          "Status pengiriman belum pasti. Periksa riwayat sebelum mencoba lagi.",
        IMAGE_DUPLICATE_PENDING:
          "Permintaan yang sama masih berjalan atau belum pasti. Periksa riwayat.",
        IMAGE_ACCOUNT_CHANGED:
          "Key aktif berubah. Periksa API gambar dan ulangi setelah ditinjau.",
        IMAGE_REQUEST_CHANGED:
          "Pengaturan berubah. Periksa ulang sebelum generate.",
        AIIDE_RESULT_HOST_NOT_APPROVED:
          "Domain hasil belum terverifikasi. Ambil ulang hanya setelah domain disetujui; jangan generate ulang.",

        IMAGE_DIRECTION_INVALID: "Periksa deskripsi dan pilihan shot.",
        IMAGE_REFERENCE_MISSING:
          "Referensi tidak tersedia. Lampirkan ulang gambar.",
        IMAGE_PROMPT_TOO_LONG:
          "Prompt terstruktur melebihi 4.000 karakter. Ringkas deskripsi; teks tidak dipotong.",
        IMAGE_IMPORT_MAX_20MB: "Ukuran gambar maksimal 20 MB.",
        IMAGE_FORMAT_UNSUPPORTED:
          "Format belum dapat dibaca. Coba ekspor sebagai PNG atau JPG.",
        IMAGE_DECODE_FAILED_CHECK_FFMPEG:
          "Gambar belum dapat dibaca oleh FFmpeg/FFprobe di perangkat ini. Coba ekspor sebagai PNG/JPG.",
        IMAGE_DIMENSIONS_INVALID:
          "Resolusi gambar tidak valid atau melebihi 40 megapiksel.",
        IMAGE_NORMALIZED_MAX_10MB:
          "Hasil normalisasi melebihi 10 MB. Perkecil gambar terlebih dahulu.",
      }[e.message] || studioError(e)
    );
  }
  async function svgAsPng(file) {
    const text = await file.text();
    if (/<!DOCTYPE|<!ENTITY|<script\b|<foreignObject\b/i.test(text))
      throw Error("IMAGE_FORMAT_UNSUPPORTED");
    const doc = new DOMParser().parseFromString(text, "image/svg+xml");
    if (
      doc.querySelector("parsererror") ||
      doc.documentElement.localName !== "svg"
    )
      throw Error("IMAGE_FORMAT_UNSUPPORTED");
    for (const el of doc.querySelectorAll("*"))
      for (const a of el.attributes)
        if (
          /^on/i.test(a.name) ||
          (/href$/i.test(a.name) && !a.value.startsWith("#")) ||
          [...a.value.matchAll(/url\(([^)]*)\)/gi)].some(
            (m) =>
              !m[1]
                .trim()
                .replace(/^['"]|['"]$/g, "")
                .startsWith("#"),
          )
        )
          throw Error("IMAGE_FORMAT_UNSUPPORTED");
    const url = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(doc)], {
        type: "image/svg+xml",
      }),
    );
    try {
      const image = new Image();
      image.src = url;
      try {
        await image.decode();
      } catch {
        throw Error("IMAGE_FORMAT_UNSUPPORTED");
      }
      const width = image.naturalWidth,
        height = image.naturalHeight;
      if (!width || !height || width * height > 40_000_000)
        throw Error("IMAGE_DIMENSIONS_INVALID");
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(image, 0, 0);
      const bytes = await new Promise((r) => canvas.toBlob(r, "image/png"));
      if (!bytes) throw Error("IMAGE_FORMAT_UNSUPPORTED");
      return new File([bytes], file.name.replace(/\.svg$/i, "") + ".png", {
        type: "image/png",
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function upload(file, slot) {
    if (!csrf) {
      $("image-reference-status").textContent = "Masuk terlebih dahulu.";
      return;
    }
    const owner = projectId;
    uploading++;
    paint();
    try {
      if (file.size > 20 * 1024 * 1024) throw Error("IMAGE_IMPORT_MAX_20MB");
      const normalized =
        /\.svg$/i.test(file.name) || file.type === "image/svg+xml"
          ? await svgAsPng(file)
          : file;
      const response = await fetch("/api/image-studio/import", {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "x-dramasaku-csrf": csrf,
          "x-asset-name": encodeURIComponent(normalized.name),
        },
        credentials: "same-origin",
        body: normalized,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      await sdRefresh();
      if (projectId !== owner) throw Error("PROJECT_CHANGED_RELOAD");
      if (slots.includes(slot)) slot.assetId = result.asset.id;
      $("image-reference-status").textContent = result.converted
        ? "Gambar dinormalisasi ke PNG dan disimpan lokal."
        : "Gambar siap digunakan.";
    } catch (e) {
      $("image-reference-status").textContent = message(e);
    } finally {
      uploading--;
      paint();
    }
  }
  function paint() {
    const root = $("image-reference-slots");
    root.replaceChildren();
    let count = 0;
    for (const slot of slots) {
      const file = resolve(slot.assetId),
        row = internalNode("article", undefined, "image-reference-slot"),
        visual = file ? internalMedia(file) : internalNode("span", "＋");
      row.append(visual);
      const body = internalNode("div");
      body.append(
        internalNode(
          "strong",
          slot.assetId ? "@Image " + ++count : "Lampiran gambar",
        ),
        internalNode(
          "small",
          file
            ? file.name
            : slot.assetId
              ? "Gambar perlu dilampirkan ulang."
              : "Pilih satu gambar.",
        ),
      );
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*,.heic,.heif,.tif,.tiff,.avif,.bmp,.gif,.svg";
      input.setAttribute(
        "aria-label",
        "Gambar referensi " + (slots.indexOf(slot) + 1),
      );
      input.disabled = !!uploading;
      input.onchange = () => {
        if (input.files[0]) upload(input.files[0], slot);
      };
      body.append(input);
      row.append(body);
      const remove = internalButton("×", () => {
        if (slots.length === 1) slot.assetId = null;
        else slots = slots.filter((s) => s !== slot);
        paint();
      });
      remove.setAttribute(
        "aria-label",
        "Lepas lampiran gambar " + (slots.indexOf(slot) + 1),
      );
      remove.disabled = !!uploading;
      row.append(remove);
      root.append(row);
    }
    $("image-add-reference").disabled = slots.length >= 10 || !!uploading;
    $("image-save-draft").disabled = !internalState?.projectHash || !!uploading;
    $("image-generate").disabled =
      !!uploading ||
      sending ||
      !live?.enabled ||
      !live.availableModels?.includes($("image-model").value);
    preview();
  }
  function attach(id) {
    if (uploading) return false;
    const asset = resolve(id);
    if (!asset || asset.kind !== "image") return false;
    if (slots.some((s) => s.assetId === id)) {
      $("image-reference-status").textContent = "Gambar sudah dilampirkan.";
      return false;
    }
    const empty = slots.find((s) => !s.assetId);
    if (empty) empty.assetId = id;
    else if (slots.length < 10) slots.push({ assetId: id });
    else {
      $("image-reference-status").textContent = "Maksimal 10 gambar referensi.";
      return false;
    }
    paint();
    return true;
  }
  function restore(draft) {
    $("image-prompt").value = draft.prompt;
    $("image-shot").value = draft.shotId || "";
    const value = normalizeImageSpec(draft.imageSpec || {});
    $("image-size").value = value.size;
    $("image-framing").value = value.framing;
    $("image-angle").value = value.angle;
    $("image-grade").value = value.grade;
    slots = value.references.length
      ? value.references.map((assetId) => ({ assetId }))
      : [{ assetId: null }];
    updatePromptCount("image-prompt");
    paint();
  }
  async function toVideo() {
    try {
      const prompt = compiled()
          .replace("STILL IMAGE ·", "VIDEO START FRAME ·")
          .replace(
            "Compose a single still frame, not a camera-movement sequence.",
            "Preserve this opening composition. Animate only actions explicitly requested in the brief; invent no camera movement.",
          ),
        refs = spec().references;
      if (
        !internalSelectMode(
          refs.length > 1
            ? "reference"
            : refs.length
              ? "image_to_video"
              : "text_to_video",
          "image",
        )
      )
        return;
      sdChosen = refs.map((assetId) => ({
        assetId,
        role: refs.length > 1 ? "reference_image" : "first_frame",
      }));
      sdRevise();
      $("sd-prompt").value = prompt;
      sdRenderAssets();
      sdInvalidate();
      $("sd-plan-status").textContent =
        "Prompt gambar dan referensi dimuat. Periksa pengaturan video sebelum generate.";
    } catch (e) {
      $("image-status").textContent = message(e);
    }
  }

  function banner() {
    if (!adminView() || location.hash !== "#image-studio") return;
    sdText(
      "engine-state",
      live?.availableModels?.length
        ? "Engine Gambar aktif"
        : "Studio Gambar · API belum siap",
    );
    $("engine-matches").hidden = true;
    sdText("engine-hint", "Generate satu gambar memerlukan konfirmasi biaya.");
  }
  function showResult(job) {
    if (!job?.assetId) return;
    selectedResult = job.id;
    const target = $("image-result");
    target.replaceChildren();
    const image = internalNode("img");
    image.src = "/api/images/jobs/" + job.id + "/media";
    image.alt = "Hasil gambar";
    const download = internalNode("a", "Unduh gambar");
    download.href = image.src + "?download=1";
    download.download = "aragi-image-" + job.id;
    target.append(
      image,
      download,
      internalButton("Lampirkan hasil", () => {
        if (attach(job.assetId))
          $("image-status").textContent =
            "Hasil dilampirkan untuk variasi berikutnya.";
      }),
      internalButton("Gunakan di video", () => {
        if (internalSelectMode("image_to_video", "image")) {
          sdChosen = [{ assetId: job.assetId, role: "first_frame" }];
          sdRevise();
          sdRenderAssets();
        }
      }),
    );
  }
  function paintJobs() {
    const root = $("image-jobs");
    root.replaceChildren();
    for (const job of live?.jobs || []) {
      const row = internalNode("article", undefined, "image-job");
      row.append(
        internalNode(
          "strong",
          (live.models.find(m=>m.id===job.model)?.label||"Gambar") +
            " · target " +
            job.size +
            (job.actualSize ? " · hasil " + job.actualSize : ""),
        ),
        internalNode(
          "p",
          ({
            running: "Sedang membuat gambar…",
            ready: job.assetId
              ? "Selesai"
              : "Berkas hasil sudah tidak tersedia",
            submission_unknown:
              "Pengiriman belum pasti. Periksa riwayat; jangan kirim ulang otomatis.",
            result_pending:
              "Gambar diterima; penyimpanan lokal perlu diperiksa.",
            download_pending: "Gambar diterima; unduhan perlu diperiksa.",
          }[job.status] || job.status) +
            (job.errorCode ? " · " + message(Error(job.errorCode)) : ""),
        ),
      );
      if (job.assetId)
        row.append(internalButton("Lihat hasil", () => showResult(job)));
      if (["result_pending", "download_pending"].includes(job.status))
        row.append(
          internalButton("Ambil hasil yang sama", async () => {
            try {
              await api("/api/images/jobs/" + job.id + "/check", {
                method: "POST",
                body: {},
              });
              await loadLive();
            } catch (e) {
              $("image-status").textContent = message(e);
            }
          }),
        );
      root.append(row);
    }
    if (!root.children.length)
      root.textContent = "Belum ada generate gambar di proyek ini.";
    const ready = live?.jobs.find(
      (j) =>
        j.status === "ready" &&
        j.assetId &&
        (selectedResult ? j.id === selectedResult : true),
    );
    if (ready) showResult(ready);
  }
  async function loadLive() {
    clearTimeout(poll);
    if (!csrf) return;
    const owner = projectId;
    try {
      const status = await api("/api/images/status");
      if (owner !== projectId) return;
      live = status;
      sdOptions('image-model',live.models,$('image-model').value);
      if (live.jobs.some((j) => j.assetId && !resolve(j.assetId))) {
        await sdRefresh();
        if (owner !== projectId) return;
        internalPaintMedia();
      }
      $("image-engine-status").textContent = !adminView()
        ? (live.availableModels.length ? videoText("Siap untuk membuat gambar.","Ready to generate images.") : videoText("Pembuatan gambar sedang nonaktif.","Image generation is off."))
        : live.availableModels.length
        ? "Dipakai: " +
          (live.provider ?? "—") +
          " · " +
          live.availableModels.join(", ") +
          ". Key " +
          live.keyLabel +
          " terhubung · " +
          live.availableModels.length +
          " profil gambar didukung. Saldo dan hasil nyata mengikuti provider."
        : live.enabled
          ? live.configured
            ? "Key terbaca, tetapi belum ada profil gambar yang didukung dari provider aktif."
            : "Tambahkan key gambar di Kunci API untuk mengaktifkan generator gambar."
          : "Pembuatan gambar sedang nonaktif.";
      paintJobs();
      paint();
      banner();
      if (
        location.hash === "#image-studio" &&
        live.jobs.some((j) => j.status === "running")
      )
        poll = setTimeout(loadLive, 2500);
    } catch (e) {
      $("image-engine-status").textContent = message(e);
    }
  }
  $("image-engine-refresh").onclick = () => loadLive();
  $("image-generate").onclick = async () => {
    if (sending || uploading) return;
    sending = true;
    paint();
    try {
      const input = {
        model: $("image-model").value,
        prompt: compiled(),
        size: $("image-output-size").value,
        references: spec().references,
      };
      const current = await api("/api/images/status");
      if (!current.availableModels.includes(input.model))
        throw Error("IMAGE_MODEL_NOT_AVAILABLE");
      const preview = await api("/api/images/preview", {
        method: "POST",
        body: input,
      });
      if (
        !window.aragiCredits?.enabled && !confirm(
          "Hasilkan SATU gambar melalui " +
            input.model +
            " dengan " +
            input.references.length +
            " referensi? " + videoText("Biaya mengikuti tarif model.","Model rates apply."),
        )
      )
        return;
      const token = [...crypto.getRandomValues(new Uint8Array(12))]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("");
      const { job } = await api("/api/images/generate", {
        method: "POST",
        body: {
          input,
          token,
          expectedRequestHash: preview.requestHash,
          expectedKeyId: current.selection || current.keyId,
          expectedProjectId: preview.projectId,
          consent: "I_ACCEPT_PROVIDER_CHARGES",
        },
      });
      selectedResult = job.id;
      $("image-result").replaceChildren(
        internalNode("p", "Sedang menghasilkan gambar baru…"),
      );
      $("image-status").textContent =
        "Permintaan gambar dikirim. Hasil akan tampil otomatis; jangan kirim ulang saat status belum pasti.";
      await loadLive();
    } catch (e) {
      $("image-status").textContent = message(e);
    } finally {
      sending = false;
      paint();
    }
  };
  window.addEventListener("hashchange", () => {
    if (location.hash === "#image-studio") loadLive();
    else clearTimeout(poll);
  });
  const imageRefreshBefore = refresh;
  refresh = async function () {
    await imageRefreshBefore();
    if (csrf) await loadLive();
  };
  window.AragiImageStudio = {
    attach,
    prepareFile: async (file) =>
      /\.svg$/i.test(file.name) || file.type === "image/svg+xml"
        ? svgAsPng(file)
        : file,
    restore,
    toVideo,
    banner,
    refresh: loadLive,
    syncProject(id) {
      if (projectId !== id) {
        projectId = id;
        slots = [{ assetId: null }];
        $("image-reference-status").textContent = "";
        selectedResult = null;
        $("image-result").replaceChildren(
          internalNode("p", "Gambar hasil generate akan tampil di sini."),
        );
        loadLive();
        paint();
      }
    },
  };
  $("image-add-reference").onclick = () => {
    if (slots.length < 10) {
      slots.push({ assetId: null });
      paint();
    }
  };
  for (const id of [
    "image-size",
    "image-framing",
    "image-angle",
    "image-grade",
    "image-prompt",
  ])
    $(id).addEventListener("input", preview);
  $("image-from-plan").addEventListener("click", preview);
  $("image-save-draft").onclick = async () => {
    if (uploading) return;
    try {
      compiled();
      await internalChange(
        "brief",
        {
          kind: "image",
          prompt: $("image-prompt").value,
          shotId: $("image-shot").value || null,
          imageSpec: spec(),
        },
        "image-status",
      );
    } catch (e) {
      $("image-status").textContent = message(e);
    }
  };
  $("image-copy-prompt").onclick = async () => {
    try {
      await navigator.clipboard.writeText(compiled());
      $("image-status").textContent = "Prompt gambar terstruktur disalin.";
    } catch (e) {
      $("image-status").textContent = message(e);
    }
  };
  window.AragiImageStudio.syncProject(internalState?.projectId ?? null);
  internalPaintMedia();
  paint();
  await loadLive();
})().catch(() => {
  $("image-status").textContent =
    "Pengaturan gambar belum termuat. Muat ulang halaman.";
});
