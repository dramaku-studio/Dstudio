/** Mini motion workspace; dedicated performance transfer stays gated by verified capability. */
(async () => {
  const [{ movements, cameraLore }, { normalizeMotionSpec, compileMotion }] =
    await Promise.all([
      import("/workflow-core/index.mjs"),
      import("/workflow-core/motion.mjs"),
    ]);
  let state = null,
    projectId,
    mode = "camera",
    busy = false,
    poll = null;
  const message = (e) =>
    ({
      MOTION_CONTROL_NOT_SUPPORTED:
        "Kontrol karakter belum tersedia.",
      MOTION_CHARACTER_IMAGE_REQUIRED: "Pilih gambar karakter / frame awal.",
      MOTION_REFERENCE_VIDEO_REQUIRED: "Pilih video referensi gerakan.",
      MOTION_PROMPT_INVALID: "Isi arahan aksi, maksimal 3.000 karakter.",
      MOTION_PUBLIC_REFERENCES_REQUIRED:
        "Simpan URL publik atau asset ID untuk setiap file yang dipilih. URL harus menunjuk ke media yang sama.",
      AIIDE_ONE_JOB_PER_DAY:
        "Batas lokal akun tercapai. Periksa pengaturan key.",
      AIIDE_DUPLICATE_JOB:
        "Task yang sama masih aktif. Periksa riwayat sebelum mengulang.",
    })[e.message] || studioError(e);
  const spec = () =>
    normalizeMotionSpec({
      mode,
      imageId: $("motion-image").value || null,
      videoId: $("motion-video").value || null,
      cameraMove: $("motion-camera").value,
      sceneSource: $("motion-scene-source").value,
    });
  const settings = () => ({
    model: $("motion-model").value,
    duration: Number($("motion-duration").value),
    ratio: $("motion-ratio").value,
    resolution: $("motion-resolution").value,
    generateAudio: $("motion-audio").checked,
  });
  const body = () => ({
    prompt: $("motion-prompt").value,
    motionSpec: spec(),
    settings: settings(),
    expectedProjectId: projectId ?? null,
  });
  const resolve = (id) => sdAssets.find((a) => a.id === id);
  sdOptions("motion-camera", movements, "Slow push-in");
  function paintFiles() {
    for (const kind of ["image", "video"]) {
      const select = $("motion-" + kind),
        value = select.value;
      sdOptions(
        "motion-" + kind,
        [
          {
            id: "",
            label:
              kind === "image"
                ? "Pilih gambar tersimpan"
                : "Pilih video tersimpan",
          },
          ...sdAssets
            .filter((a) => a.kind === kind)
            .map((a) => ({ id: a.id, label: a.name })),
        ],
        value,
      );
      const asset = resolve(select.value),
        preview = $("motion-" + kind + "-preview");
      preview.replaceChildren();
      if (asset) preview.append(internalMedia(asset));
      $("motion-" + kind + "-url").value = asset?.providerReference || "";
    }
  }
  function banner() {
    if (location.hash !== "#motion-studio") return;
    sdText(
      "engine-state",
      mode === "character"
        ? "Kontrol Karakter · belum didukung"
        : state?.live.enabled
          ? "Studio Gerak siap"
          : "Studio Gerak · API belum siap",
    );
    $("engine-matches").hidden = true;
    sdText(
      "engine-hint",
      mode === "character"
        ? "Mode ini belum tersedia."
        : "Generate satu video gerak memerlukan konfirmasi biaya.",
    );
  }
  function paint() {
    banner();
    $("motion-reference-controls").hidden = mode === "camera";
    const model = state?.catalog.models.find(
        (m) => m.id === $("motion-model").value,
      ),
      live = state?.live,
      eligible =
        live?.enabled &&
        (live.availableModels.includes(model?.id) ||
          (!live.autoActivation && live.capabilityVerified));
    $("motion-generate").disabled = busy || mode === "character" || !eligible;
    $("motion-save").disabled = busy || !internalState?.projectHash;
    $("motion-capability").textContent =
      mode === "character"
        ? "Kontrol karakter belum tersedia."
        : mode === "reference"
          ? "Gunakan gambar untuk karakter dan video untuk arah gerakan. Hasil dapat berbeda dari gerakan asli."
          : "Gerak Kamera memakai gambar awal dan arahan kamera dari dasar sinematografi Workflow. Hasil gerak dan kontinuitas tetap perlu ditinjau.";
    if (mode !== "character" && !eligible)
      $("motion-capability").textContent +=
        " Pembuatan klip sedang nonaktif.";
    $("motion-camera-guide").textContent = cameraLore.instruction(
      $("motion-camera").value,
    );
    $("motion-duration-value").textContent =
      $("motion-duration").value + " detik";
    try {
      $("motion-compiled").textContent = compileMotion(
        $("motion-prompt").value,
        spec(),
        settings(),
        resolve,
      ).prompt;
    } catch (e) {
      $("motion-compiled").textContent = message(e);
      $("motion-generate").disabled = true;
    }
  }
  function modelOptions() {
    const current = $("motion-model").value,
      profiles = (state?.catalog.models || []).filter(
        (m) =>
          m.modes.includes(
            mode === "camera" ? "image_to_video" : "reference",
          ) &&
          (mode === "camera" || m.maxVideos > 0),
      );
    const entitled = profiles.filter((m) =>
      state?.live.availableModels.includes(m.id),
    );
    const models = entitled.length ? entitled : profiles;
    sdOptions(
      "motion-model",
      models.map((m) => ({ id: m.id, label: m.label })),
      current,
    );
    const m = models.find((m) => m.id === $("motion-model").value);
    if (m) {
      sdOptions(
        "motion-ratio",
        m.ratioOptions,
        $("motion-ratio").value || "9:16",
      );
      sdOptions(
        "motion-resolution",
        m.resolutions,
        $("motion-resolution").value,
      );
      $("motion-duration").min = m.minDuration;
      $("motion-duration").max = m.maxDuration;
      $("motion-duration").value = Math.min(
        m.maxDuration,
        Math.max(
          m.minDuration,
          Number($("motion-duration").value) || m.minDuration,
        ),
      );
      $("motion-audio").disabled = !m.supportsAudio;
      if (!m.supportsAudio) $("motion-audio").checked = false;
    }
    paint();
  }
  function show(job) {
    if (job.status !== "ready") return;
    const root = $("motion-result");
    root.replaceChildren();
    const video = internalNode("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.src = "/api/video/jobs/" + job.id + "/media";
    const download = internalNode("a", "Unduh video gerak");
    download.href = video.src + "?download=1";
    download.download = "aragi-motion-" + job.id + ".mp4";
    root.append(video, download);
  }
  function paintJobs() {
    const root = $("motion-jobs");
    root.replaceChildren();
    for (const job of (state?.live.jobs || []).filter(
      (j) => j.source === "motion_" + mode,
    )) {
      const card = internalNode("article", undefined, "image-job");
      card.append(
        internalNode(
          "strong",
          (job.source === "motion_camera"
            ? "Gerak Kamera"
            : "Referensi Gerak") +
            " · " +
            (state.catalog.models.find(m=>m.id===job.model)?.label||"Video"),
        ),
        internalNode(
          "p",
          job.status +
            (job.errorCode ? " · " + studioError(job.errorCode) : ""),
        ),
      );
      if(state.live.managed)card.replaceChildren(card.firstElementChild,videoProgress(job));
      if (job.status === "ready")
        card.append(internalButton("Lihat hasil", () => show(job)));
      else if (job.canCheck||job.providerTaskId)
        card.append(
          internalButton("Periksa task yang sama", async () => {
            try {
              await api("/api/video/jobs/" + job.id + "/check", {
                method: "POST",
                body: {},
              });
              await load();
            } catch (e) {
              $("motion-status").textContent = message(e);
            }
          }),
        );
      root.append(card);
    }
    if (!root.children.length)
      root.textContent = "Belum ada task Studio Gerak.";
    const latest = state?.live.jobs.find(
      (j) => j.status === "ready" && j.source === "motion_" + mode,
    );
    if (latest && !document.querySelector("#motion-result video")) show(latest);
  }
  async function load() {
    clearTimeout(poll);
    if (!csrf) return;
    const owner = projectId;
    try {
      const latest = await api("/api/motion/status");
      if (owner !== projectId) return;
      state = latest;
      modelOptions();
      paintJobs();
      if (
        location.hash === "#motion-studio" &&
        state.live.jobs.some((j) =>
          ["waiting","sending","submitted", "queued", "running", "download_pending"].includes(
            j.status,
          ),
        )
      )
        poll = setTimeout(load, 3000);
    } catch (e) {
      $("motion-status").textContent = message(e);
    }
  }
  for (const kind of ["image", "video"]) {
    $("motion-" + kind).onchange = () => {
      paintFiles();
      paint();
    };
    $("motion-" + kind + "-bind").onclick = async () => {
      try {
        const id = $("motion-" + kind).value;
        if (!id)
          throw Error(
            kind === "image"
              ? "MOTION_CHARACTER_IMAGE_REQUIRED"
              : "MOTION_REFERENCE_VIDEO_REQUIRED",
          );
        await api("/api/media/assets/" + id + "/reference", {
          method: "POST",
          body: { reference: $("motion-" + kind + "-url").value },
        });
        await sdRefresh();
        paintFiles();
        $("motion-status").textContent =
          "Alamat referensi tersimpan untuk file yang dipilih.";
      } catch (e) {
        $("motion-status").textContent = message(e);
      }
    };
    $("motion-" + kind + "-file").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      busy = true;
      paint();
      try {
        if (file.size > (kind === "video" ? 5 : 20) * 1024 * 1024)
          throw Error(
            kind === "video"
              ? "REFERENCE_FILE_MAX_5MB"
              : "IMAGE_IMPORT_MAX_20MB",
          );
        const upload =
          kind === "image" && window.AragiImageStudio
            ? await window.AragiImageStudio.prepareFile(file)
            : file;
        const r = await fetch(
            kind === "image"
              ? "/api/image-studio/import"
              : "/api/media/assets",
            {
              method: "POST",
              headers: {
                "content-type": "application/octet-stream",
                "x-dramasaku-csrf": csrf,
                "x-asset-name": encodeURIComponent(upload.name),
              },
              body: upload,
              credentials: "same-origin",
            },
          ),
          result = await r.json();
        if (!r.ok) throw Error(result.error);
        if (result.asset.kind !== kind) throw Error("ASSET_ROLE_MISMATCH");
        await api("/api/media/assets/" + result.asset.id + "/inspect", {
          method: "POST",
          body: {},
        });
        await sdRefresh();
        paintFiles();
        $("motion-" + kind).value = result.asset.id;
        paintFiles();
        $("motion-status").textContent =
          "File tersimpan lokal. Pasangkan URL publik atau asset ID file yang sama.";
      } catch (error) {
        $("motion-status").textContent = message(error);
      } finally {
        busy = false;
        paint();
      }
    };
  }
  document.querySelectorAll("[name=motion-kind]").forEach(
    (r) =>
      (r.onchange = () => {
        mode = r.value;
        $("motion-result").replaceChildren(
          internalNode(
            "p",
            "Video mode ini akan tampil di sini setelah selesai.",
          ),
        );
        modelOptions();
        paintJobs();
      }),
  );
  for (const id of [
    "motion-camera",
    "motion-duration",
    "motion-prompt",
    "motion-scene-source",
  ])
    $(id).addEventListener("input", paint);
  $("motion-model").onchange = modelOptions;
  $("motion-save").onclick = async () => {
    try {
      await internalChange(
        "brief",
        {
          kind: "motion",
          prompt: $("motion-prompt").value,
          motionSpec: spec(),
        },
        "motion-status",
      );
    } catch (e) {
      $("motion-status").textContent = message(e);
    }
  };
  $("motion-preview").onclick = async () => {
    try {
      const preview = await api("/api/motion/preview", {
        method: "POST",
        body: body(),
      });
      $("motion-compiled").textContent = preview.input.prompt;
      $("motion-status").textContent = preview.missingReferences.length
        ? "Kontrak sesuai; pasangkan URL / asset ID media yang sama sebelum generate."
        : "Kontrak lokal sesuai. Belum ada generate berbayar.";
    } catch (e) {
      $("motion-status").textContent = message(e);
    }
  };
  $("motion-generate").onclick = async () => {
    if (busy) return;
    busy = true;
    paint();
    try {
      const request = body(),
        preview = await api("/api/motion/preview", {
          method: "POST",
          body: request,
        });
      window.aragiCredits?.quoted("motion-generate",preview.quote);
      if (preview.missingReferences.length)
        throw Error("MOTION_PUBLIC_REFERENCES_REQUIRED");
      if (
        !confirm(
          "Hasilkan satu klip gerak · tahan hingga Rp"+Number(preview.quote).toLocaleString("id-ID")+"?",
        )
      )
        return;
      const { job } = await api("/api/motion/generate", {
        method: "POST",
        body: {
          ...request,
          expectedRequestHash: preview.requestHash,
          expectedQuote: preview.quote,
          consent: "I_ACCEPT_PROVIDER_CHARGES",
        },
      });
      $("motion-status").textContent =
        job.status === "submission_unknown"
          ? "Pengiriman belum pasti; cek riwayat, jangan kirim ulang."
          : "Task gerak dikirim. Hasil akan muncul di Studio Gerak.";
      await load();
    } catch (e) {
      $("motion-status").textContent = message(e);
    } finally {
      busy = false;
      paint();
    }
  };
  $("motion-refresh").onclick = load;
  window.AragiMotionStudio = {
    banner,
    onProject(id) {
      if (projectId !== id) {
        projectId = id;
        $("motion-image").value = "";
        $("motion-video").value = "";
        $("motion-result").replaceChildren(
          internalNode("p", "Video gerak akan tampil di sini setelah selesai."),
        );
        paintFiles();
        load();
      }
      paint();
    },
    restore(draft) {
      const s = normalizeMotionSpec(draft.motionSpec || {});
      mode = s.mode;
      document.querySelector("[name=motion-kind][value=" + mode + "]").checked =
        true;
      $("motion-camera").value = s.cameraMove;
      $("motion-scene-source").value = s.sceneSource;
      paintFiles();
      $("motion-image").value = s.imageId || "";
      $("motion-video").value = s.videoId || "";
      $("motion-prompt").value = draft.prompt;
      paintFiles();
      $("motion-result").replaceChildren(
        internalNode(
          "p",
          "Video mode ini akan tampil di sini setelah selesai.",
        ),
      );
      modelOptions();
      paintJobs();
    },
  };
  const before = refresh;
  refresh = async function () {
    await before();
    if (csrf) {
      paintFiles();
      await load();
    }
  };
  window.addEventListener("hashchange", () => {
    if (location.hash === "#motion-studio") {
      paintFiles();
      load();
    } else clearTimeout(poll);
  });
  window.AragiMotionStudio.onProject(internalState?.projectId ?? null);
  await load();
})().catch(() => {
  $("motion-status").textContent =
    "Studio Gerak belum termuat. Muat ulang halaman.";
});
