const warkaiUI = (() => {
  const status = $("wk-status"),
    media = $("wk-media"),
    select = $("wk-history"),
    direct = $("wk-direct"),
    send = $("wk-send");
  const tr = (id, en) => (window.DramasakuLang?.language === "en" ? en : id);
  const onPage = () =>
    csrf && ["#previz-studio", "#film-studio"].includes(location.hash);
  let active = "",
    identity = null,
    timer,
    epoch = 0,
    signature = "",
    loading = false;
  function stop() {
    clearTimeout(timer);
    epoch++;
  }
  function reset() {
    stop();
    active = "";
    signature = "";
    status.textContent = "";
    media.replaceChildren();
    direct.hidden = true;
    direct.removeAttribute("href");
  }
  function message(e) {
    const messages = {
      WARKAI_OFFLINE: [
        "Warkai lokal belum terhubung. Jalankan Studio Warkai lalu coba lagi.",
        "Local Warkai is unavailable. Start Warkai Studio and try again.",
      ],
      WARKAI_REQUEST_REJECTED: [
        "Warkai menolak rencana. Periksa durasi, jumlah shot, dan ketersediaan encoder.",
        "Warkai rejected the plan. Check duration, shot count and encoder availability.",
      ],
      WARKAI_BATCH_MISSING: [
        "Batch tidak ditemukan untuk akun ini.",
        "Batch not found for this account.",
      ],
      WARKAI_CLEAN_REQUIRED: [
        "Pilih batch Clean Previz.",
        "Choose a Clean Previz batch.",
      ],
      WARKAI_INVALID_BATCH: [
        "Masukkan ID batch atau tautan Studio Warkai.",
        "Enter a batch ID or Warkai Studio link.",
      ],
      WARKAI_CAPACITY: [
        "Maksimum 120 shot dan 30 menit per proyek Warkai.",
        "Warkai supports 120 shots and 30 minutes per project.",
      ],
      PREVIZ_WORKFLOW_CHANGED: [
        "Revisi berubah. Ambil ulang cerita dari Alur Produksi.",
        "The revision changed. Reopen the story from Alur Produksi.",
      ],
      WARKAI_LOCAL_ONLY: [
        "Buka Dramasaku pada komputer yang menjalankan Warkai.",
        "Open Dramasaku on the computer running Warkai.",
      ],
    };
    return messages[e.message] ? tr(...messages[e.message]) : e.message;
  }
  function paint(m) {
    direct.href = m.studioUrl;
    direct.hidden = false;
    const n = m.clips.filter((c) => c.status === "ready").length;
    status.textContent =
      n +
      "/" +
      m.clips.length +
      " " +
      tr("klip siap", "clips ready") +
      " · " +
      (m.status === "pending"
        ? tr(
            "Menunggu pengarahan dan render di Warkai.",
            "Awaiting direction and render in Warkai.",
          )
        : m.status === "ready"
          ? tr("Render selesai.", "Render complete.")
          : tr("Render berlangsung.", "Rendering."));
    const key = JSON.stringify([m.id, m.clips, window.DramasakuLang?.language]);
    if (key === signature) return;
    signature = key;
    const existing = new Map(
      [...media.children].map((el) => [el.dataset.key, el]),
    );
    for (const c of m.clips) {
      const id =
        m.id + "/" + c.id + "/" + c.status + "/" + window.DramasakuLang?.language;
      let row = existing.get(id);
      if (row) {
        existing.delete(id);
        continue;
      }
      row = document.createElement("article");
      row.dataset.key = id;
      row.dataset.order = c.order;
      const label =
        c.id +
        " · " +
        c.startFrame / m.fps +
        "–" +
        c.endFrameExclusive / m.fps +
        " s";
      row.append(internalNode("strong", label));
      if (c.media) {
        const video = document.createElement("video");
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.src = c.media;
        video.setAttribute("aria-label", label);
        const link = internalNode(
          "a",
          tr("Unduh MP4", "Download MP4") + " · " + c.seconds + " s",
        );
        link.href = c.media + "?download=1";
        link.download = "";
        row.append(video, link);
      } else
        row.append(
          internalNode(
            "p",
            c.status === "rendering"
              ? tr("Sedang dirender", "Rendering")
              : tr("Menunggu render", "Awaiting render"),
          ),
        );
      const next = [...media.children].find(
        (el) => Number(el.dataset.order) > c.order,
      );
      media.insertBefore(row, next || null);
    }
    for (const el of existing.values()) el.remove();
  }
  async function poll() {
    stop();
    const version = epoch;
    if (!onPage() || document.hidden || !active) return;
    let ready = false;
    try {
      const m = await api("/api/previz/batches/" + active);
      if (version !== epoch) return;
      paint(m);
      ready = m.status === "ready";
    } catch (e) {
      if (version === epoch) status.textContent = message(e);
    }
    if (version === epoch && !ready) timer = setTimeout(poll, 5000);
  }
  async function history(preferred) {
    if (!onPage()) return;
    const sessionKey = csrf;
    const { batches } = await api("/api/previz/batches");
    if (csrf !== sessionKey || !onPage()) return;
    const restored = sessionStorage.getItem("aragi.previz.batch");
    const chosen =
      preferred ||
      active ||
      (batches.some((b) => b.id === restored) ? restored : batches[0]?.id) ||
      "";
    select.replaceChildren(
      ...batches.map(
        (b) => new Option(b.title + " · " + b.id.slice(0, 8), b.id),
      ),
    );
    $("wk-history-label").hidden = !batches.length;
    if (chosen !== active) reset();
    active = chosen;
    if (active) sessionStorage.setItem("aragi.previz.batch", active);
    select.value = chosen;
    await poll();
  }
  async function session() {
    if (identity !== csrf) {
      identity = csrf;
      reset();
      select.replaceChildren();
      $("wk-history-label").hidden = true;
      const linked = new URLSearchParams(location.search).get("previzBatch");
      $("wk-id").value =
        csrf && /^[a-f0-9-]{36}$/.test(linked || "") ? linked : "";
      if ($("wk-id").value) $("wk-link-form").closest("details").open = true;
    }
    if (!onPage()) {
      stop();
      return;
    }
    try {
      await history();
    } catch (e) {
      status.textContent = message(e);
    }
  }
  async function perform(path, body) {
    if (loading || !onPage()) return;
    loading = true;
    stop();
    const sessionKey = csrf;
    send.disabled = true;
    $("wk-link-form").querySelector("button").disabled = true;
    status.textContent = tr(
      "Menghubungkan ke Warkai…",
      "Connecting to Warkai…",
    );
    try {
      const m = await api(path, { method: "POST", body });
      if (csrf === sessionKey && onPage()) {
        await history(m.id);
        $("wk-id").value = "";
      }
    } catch (e) {
      if (csrf === sessionKey) status.textContent = message(e);
    } finally {
      loading = false;
      send.disabled = false;
      $("wk-link-form").querySelector("button").disabled = false;
    }
  }
  select.onchange = () => {
    const id = select.value;
    reset();
    active = id;
    sessionStorage.setItem("aragi.previz.batch", id);
    poll();
  };
  $("wk-link-form").onsubmit = (e) => {
    e.preventDefault();
    let id = $("wk-id").value.trim();
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      try {
        const url = new URL(id);
        id =
          url.searchParams.get("batch") || url.pathname.split("/").pop() || "";
      } catch {
        id = "";
      }
    }
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      status.textContent = message(Error("WARKAI_INVALID_BATCH"));
      return;
    }
    perform("/api/previz/batches/attach", { id });
  };
  window.addEventListener("hashchange", session);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else poll();
  });
  $("language-switch").addEventListener("change", () => poll());
  return { session, send: (input) => perform("/api/previz/batches", input) };
})();

(() => {
  const form = $("previz-form"),
    story = $("previz-story"),
    file = $("previz-doc"),
    model = $("previz-model"),
    ratio = $("previz-ratio"),
    seconds = $("previz-duration"),
    status = $("previz-status"),
    list = $("previz-clips"),
    download = $("previz-export");
  const tr = (id, en) => (window.DramasakuLang?.language === "en" ? en : id);
  let targets = [],
    plan = null,
    revision = 0;
  const mode = $("previz-mode"),
    manual = $("previz-manual"),
    needs = $("previz-needs");
  let source = null;
  function showSource(value) {
    source = value;
    $("previz-source").textContent = value
      ? value.title + " · " + tr("revisi ", "revision ") + value.revision
      : "";
  }
  function explain(code) {
    const hints = {
      PREVIZ_MANUAL: [
        "Periksa setiap durasi klip dan jumlah totalnya. Gunakan detik bulat dalam batas model.",
        "Check each clip and their total. Use whole seconds within the model limits.",
      ],
      PREVIZ_WORKFLOW_CHANGED: [
        "Cerita di Alur Produksi sudah berubah. Buka revisi terbaru dari Alur Produksi.",
        "The workflow story changed. Reopen the latest revision from Alur Produksi.",
      ],
      PREVIZ_STORY: [
        "Isi cerita 1–24.000 karakter.",
        "Enter a story of 1–24,000 characters.",
      ],
      PREVIZ_OPTIONS: [
        "Periksa mode dan panjang arahan produksi.",
        "Check the mode and length of production directions.",
      ],
      PREVIZ_TARGET: [
        "Pilih model dan rasio yang tersedia.",
        "Choose an available model and aspect ratio.",
      ],
      DOCUMENT_DOC_CONVERT_TO_DOCX: [
        "Simpan dokumen DOC sebagai DOCX atau tempel teksnya.",
        "Save the DOC document as DOCX or paste the text.",
      ],
      DOCUMENT_TEXT_INVALID: [
        "Dokumen memerlukan teks terbaca, maksimal 24.000 karakter.",
        "The document must contain readable text, up to 24,000 characters.",
      ],
      DOCUMENT_INVALID: [
        "Dokumen tidak terbaca.",
        "The document could not be read.",
      ],
    };
    return hints[code] ? tr(...hints[code]) : code;
  }
  let savedInput = null;
  function clear() {
    savedInput = null;
    $("wk-send").hidden = true;
    revision++;
    plan = null;
    download.hidden = true;
    list.replaceChildren();
    status.textContent = "";
  }
  function limits() {
    const t = targets.find((x) => x.id === model.value);
    if (!t) return;
    sdOptions("previz-ratio", t.ratios, ratio.value || "9:16");
    $("previz-limit").textContent =
      tr("Durasi keluaran", "Output duration") +
      " " +
      t.minSeconds +
      "–" +
      t.maxSeconds +
      " s · " +
      (t.referenceSeconds
        ? tr("referensi maks. ", "reference max. ") + t.referenceSeconds + " s"
        : tr(
            "batas durasi referensi belum terkonfirmasi",
            "reference duration limit unconfirmed",
          ));
  }
  async function load() {
    if (!csrf || !["#previz-studio", "#film-studio"].includes(location.hash))
      return;
    try {
      if (!targets.length) {
        targets = (await api("/api/previz/targets")).targets;
        sdOptions("previz-model", targets, model.value);
      }
      limits();
    } catch (e) {
      status.textContent = explain(e.message);
    }
  }
  window.AragiPreviz = {
    async fromWorkflow(item) {
      if (
        story.value.trim() &&
        !confirm(
          tr(
            "Ganti cerita yang sedang dibuka dengan cerita dari Alur Produksi?",
            "Replace the current story with the Alur Produksi story?",
          ),
        )
      )
        return;
      clear();
      openView("previz-studio");
      await load();
      story.value = item.story;
      seconds.value = item.seconds;
      mode.value = "auto";
      $("previz-manual-fields").hidden = true;
      manual.value = "";
      manual.required = false;
      needs.value = "";
      const supported = [...ratio.options].some((o) => o.value === item.ratio);
      ratio.value = supported ? item.ratio : "";
      if (!supported)
        status.textContent = tr(
          "Pilih rasio yang didukung model dan renderer.",
          "Choose an aspect ratio supported by the model and renderer.",
        );
      showSource(item);
    },
  };
  mode.onchange = () => {
    clear();
    $("previz-manual-fields").hidden = mode.value !== "manual";
    manual.required = mode.value === "manual";
  };
  story.addEventListener("input", () => showSource(null));
  model.onchange = () => {
    clear();
    limits();
  };
  for (const el of [story, ratio, seconds, manual, needs])
    el.addEventListener("input", clear);
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    file.value = "";
    if (source.size > 5 * 1024 * 1024) {
      status.textContent = tr("Maksimal 5 MB.", "Maximum 5 MB.");
      return;
    }
    if (
      story.value.trim() &&
      !confirm(
        tr(
          "Ganti teks cerita dengan isi dokumen?",
          "Replace the story with this document?",
        ),
      )
    )
      return;
    clear();
    const current = revision;
    try {
      const response = await fetch("/api/previz/document", {
        method: "POST",
        headers: {
          "content-type": "application/octet-stream",
          "x-previz-format": source.name.split(".").at(-1).toLowerCase(),
          "x-dramasaku-csrf": csrf,
        },
        body: source,
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      if (current === revision) {
        showSource(null);
        story.value = data.text;
        status.textContent = source.name;
      }
    } catch (e) {
      if (current === revision) status.textContent = explain(e.message);
    }
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    clear();
    const current = revision;
    try {
      const input = {
        story: story.value,
        mode: mode.value,
        requirements: needs.value,
        workflow: source
          ? { projectId: source.projectId, revision: source.revision }
          : null,
        manualClips:
          mode.value === "manual"
            ? manual.value
                .split(/\r?\n/)
                .filter((line) => line.trim())
                .map((line) => {
                  const [duration, ...rest] = line.split("|");
                  return {
                    seconds: /^\d+$/.test(duration.trim())
                      ? Number(duration)
                      : null,
                    direction: rest.join("|").trim(),
                  };
                })
            : undefined,
        model: model.value,
        ratio: ratio.value,
        seconds: Number(seconds.value),
      };
      const result = await api("/api/previz/plan", {
        method: "POST",
        body: input,
      });
      if (current !== revision) return;
      plan = result;
      savedInput = input;
      $("wk-send").hidden = false;
      const shots = new Map(plan.shots.map((s) => [s.id, s.text]));
      for (const c of plan.clips) {
        const details = document.createElement("details"),
          summary = document.createElement("summary");
        summary.textContent =
          c.id +
          " · " +
          c.startSeconds +
          "–" +
          c.endSeconds +
          " s · " +
          c.shotIds.join(", ");
        details.append(summary);
        if (c.direction) details.append(internalNode("p", c.direction));
        if (c.continuesPrevious)
          details.append(
            internalNode(
              "small",
              tr(
                "Melanjutkan bagian cerita sebelumnya.",
                "Continues the preceding story beat.",
              ),
            ),
          );
        for (const id of c.shotIds)
          details.append(internalNode("p", shots.get(id)));
        list.append(details);
      }
      status.textContent =
        plan.clips.length +
        tr(" klip siap untuk pengarahan.", " clips ready for direction.");
      download.hidden = false;
    } catch (e) {
      if (current === revision)
        status.textContent =
          e.message === "PREVIZ_DURATION_UNREPRESENTABLE"
            ? tr(
                "Total durasi tidak dapat dibagi sesuai batas model. Ubah durasi atau model.",
                "This duration cannot be divided into valid clips. Change duration or model.",
              )
            : explain(e.message);
    }
  };
  $("wk-send").onclick = () => {
    if (savedInput) warkaiUI.send(savedInput);
  };
  download.onclick = () => {
    if (!plan) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "aragi-previz-" + plan.storyHash.slice(0, 8) + ".json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  window.addEventListener("hashchange", load);
  $("language-switch").addEventListener("change", limits);
  const before = refresh;
  refresh = async function () {
    const oldSession = csrf;
    await before();
    if (oldSession && oldSession !== csrf) {
      clear();
      form.reset();
      manual.required = false;
      $("previz-manual-fields").hidden = true;
      showSource(null);
      targets = [];
      model.replaceChildren();
      ratio.replaceChildren();
    }
    await load();
    await warkaiUI.session();
  };
  load();
})();
