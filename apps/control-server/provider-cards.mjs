// Router B Fase 2 — tampilan per provider (B.3 Fase 2, disesuaikan keputusan B3).
// Modul ini TIDAK membuat halaman baru: kartu dirender di dalam halaman
// Kunci API yang sudah ada (seksi Provider & Kredit, #video-central).
// - buildProviderCards() murni: menyusun data dari endpoint yang SUDAH ADA
//   (GET /api/key-pools, GET /api/video-control, GET /api/credits/lots,
//   GET /api/credits/admin). TIDAK ada endpoint baru, TIDAK ada tebakan model:
//   model video dari matchingVideoModels hasil Periksa Koneksi, model LLM dari
//   pola yang sama persis dengan workflow-llm.mjs, model gambar hanya ID yang
//   mengandung "image" dari katalog live (bukan ID tebakan).
// - TIDAK ADA secret di sini: daftar key dari /api/key-pools tidak pernah
//   memuat nilai key (hanya label/provider/grup/kuota); builder tidak pernah
//   menerima atau mengeluarkan secret.
// - Reconcile tetap BUKAN settle: kartu hanya mengantar ke #route-recovery
//   (satu-satunya lokasi aksi reconcile, keputusan B2); tombol settle
//   ("Verifikasi biaya") mengantar ke form settle di Pengelolaan Kredit.
export const TERMINAL_JOB_STATUSES = new Set([
  "ready",
  "failed",
  "expired",
  "cancelled",
]);

// Pola LLM yang sama persis dengan workflow-llm.mjs (bukan pola baru).
const LLM_PATTERN = /(deepseek|claude|gpt-|gemini|kimi|glm)/i;
const NOT_LLM_PATTERN = /(image|audio|video|veo|sora)/i;

export function classifyCatalogModels(modelIds = [], matchingVideoModels = []) {
  const ids = [...new Set((modelIds || []).filter((id) => typeof id === "string"))];
  const matched = new Set(
    (matchingVideoModels || []).filter((id) => typeof id === "string"),
  );
  return {
    all: ids,
    video: ids.filter((id) => matched.has(id)),
    // Gambar: hanya ID katalog live yang mengandung "image" (mis. gpt-image-2).
    // Bukan daftar tebakan — ID yang tidak mengandung "image" tidak diklaim.
    image: ids.filter((id) => /image/i.test(id)),
    llm: ids.filter((id) => LLM_PATTERN.test(id) && !NOT_LLM_PATTERN.test(id)),
  };
}

function toArray(value) {
  return Array.isArray(value) ? value : [];
}

function sumRemainingRp(lots) {
  return lots.reduce((n, lot) => n + (Number(lot.remainingRp) || 0), 0);
}

export function buildProviderCards(input = {}) {
  const routes = toArray(input.routes);
  const keys = toArray(input.keys);
  const lots = toArray(input.lots);
  const usage = toArray(input.usage);
  const requests = toArray(input.requests);
  const unknown = toArray(input.unknown);
  const jobs = toArray(input.jobs);
  const checks = input.checks || {};
  const mode = input.mode || "manual";
  const manual = input.manual || null;
  // Tugas 3: teks stempel waktu snapshot ("Data per HH:MM:SS …") —
// sudah diterjemahkan pemanggil (admin-keys.js, videoText); builder
// hanya meneruskannya, tanpa secret dan tanpa logika bahasa.
  const loadedAtText =
    typeof input.loadedAtText === "string" && input.loadedAtText
      ? input.loadedAtText
      : null;

  const orderedRoutes = [...routes].sort(
    (a, b) => (Number(a.priority) || 0) - (Number(b.priority) || 0),
  );
  const eligible = orderedRoutes.filter((r) => r.enabled && r.contractReady);
  const activeProviderId =
    mode === "auto"
      ? (eligible[0]?.id ?? manual ?? orderedRoutes[0]?.id ?? null)
      : (eligible.find((r) => r.id === manual)?.id ??
        eligible[0]?.id ??
        manual ??
        null);

  const ids = [];
  const seen = new Set();
  for (const id of [
    ...orderedRoutes.map((r) => r.id),
    ...keys.map((k) => k.provider),
    ...lots.map((l) => l.provider),
  ]) {
    if (typeof id === "string" && id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }

  const pendingRequests = requests.filter((r) => r.status === "requested");

  return ids.map((id) => {
    const route = routes.find((r) => r.id === id) || null;
    const providerKeys = keys.filter((k) => k.provider === id);
    const providerLots = lots.filter((l) => l.provider === id);
    const providerUnknown = unknown.filter((j) => j.provider === id);
    const providerJobs = jobs.filter((j) => j.provider === id);
    const providerUsage = usage.filter((u) => u.provider === id);
    const pendingUsage = providerUsage.filter((u) =>
      ["pending", "overrun"].includes(u.state),
    );
    const check = checks[id] || null;
    const models = check?.state === "connected"
      ? {
          checked: true,
          state: check.state,
          modelCount: Number(check.modelCount) || 0,
          ...classifyCatalogModels(check.modelIds, check.matchingVideoModels),
        }
      : { checked: false, state: check?.state || null, modelCount: 0, all: [], video: [], image: [], llm: [] };
    const lotRemainingRp = sumRemainingRp(providerLots);
    const lotUnitsByUnit = [];
    for (const lot of providerLots) {
      const row = lotUnitsByUnit.find((x) => x.unit === lot.unit);
      const amount = Number(lot.remainingCny) || 0;
      if (row) row.amount += amount;
      else lotUnitsByUnit.push({ unit: lot.unit, amount });
    }
    const checkKey =
      providerKeys.find((k) => k.enabled && k.group === "video") ||
      providerKeys.find((k) => k.enabled) ||
      null;
    return {
      id,
      label: route?.label || id,
      isRoute: route !== null,
      enabled: route?.enabled === true,
      contractReady: route?.contractReady === true,
      catalogModel: route?.catalogModel ?? null,
      // Routing per-key (§5.3): daftar model rute ini + status sakelar,
      // untuk checkbox On/Off di kartu (datanya dari routeSummary.modelList).
      routeModels: (route?.modelList ?? []).map((m) => ({
        id: m.id,
        label: m.label,
        resolutions: m.resolutions ?? [],
        minDuration: m.minDuration ?? null,
        maxDuration: m.maxDuration ?? null,
        enabled: m.enabled !== false,
      })),
      autoApprove: route?.autoApprove === true,
      isActiveProvider: id === activeProviderId,
      keys: providerKeys.map((k) => ({
        id: k.id,
        label: k.label,
        provider: k.provider,
        group: k.group,
        enabled: k.enabled === true,
        remaining: k.remaining ?? null,
        dailyLimit: k.dailyLimit ?? null,
      })),
      enabledKeyCount: providerKeys.filter((k) => k.enabled).length,
      hasKey: providerKeys.length > 0,
      checkKeyId: checkKey?.id ?? null,
      lots: providerLots.map((l) => ({
        id: l.id,
        reference: l.reference,
        unit: l.unit,
        remainingCny: Number(l.remainingCny) || 0,
        remainingRp: Number(l.remainingRp) || 0,
      })),
      lotRemainingRp,
      lotUnitsByUnit,
      // Sisa anggaran route (B1: tampil-saja dari lot). Basi bila berbeda
      // dari jumlah sisa lot — kartu menandainya supaya admin menekan
      // "Sinkronkan" di Pengaturan provider, bukan mengedit angka.
      credit: route?.credit ?? null,
      creditStale:
        route?.credit !== null &&
        route?.credit !== undefined &&
        providerLots.length > 0 &&
        route.credit !== lotRemainingRp,
      limits: {
        limit: route?.limit ?? null,
        priority: route?.priority ?? null,
        quote: route?.quote ?? null,
      },
      queue: {
        pending: providerJobs.filter((j) => j.status === "waiting").length,
        active: providerJobs.filter(
          (j) => j.status !== "waiting" && !TERMINAL_JOB_STATUSES.has(j.status),
        ).length,
        total: providerJobs.length,
      },
      stuck: providerUnknown.map((j) => ({
        id: j.id,
        providerTaskId: j.providerTaskId ?? null,
        model: j.model ?? null,
        status: j.status,
      })),
      pendingUsage: pendingUsage.map((u) => ({
        job: u.job,
        state: u.state,
        cap: u.cap ?? null,
        actual: u.actual ?? null,
      })),
      pendingRequestCount: pendingRequests.length,
      firstPendingRequest: pendingRequests[0]
        ? {
            id: pendingRequests[0].id,
            owner: pendingRequests[0].owner,
            amount: pendingRequests[0].amount,
          }
        : null,
      models,
      loadedAtText,
    };
  });
}

// --- Render (browser saja; builder di atas yang diuji di node) ------------

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function fmtRp(n) {
  return "Rp" + Number(n || 0).toLocaleString("id-ID");
}

function fmtUnit(amount, unit) {
  return Number(amount).toLocaleString("id-ID") + " " + unit;
}

function button(label, onClick, disabled) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "ghost";
  b.textContent = label;
  if (disabled) b.disabled = true;
  b.addEventListener("click", onClick);
  return b;
}

// Helper teks id/en (pola video-gate-panel.js): modul ini tidak punya logika
// bahasa sendiri — videoText global dipakai bila ada; bila tidak (node test)
// kembali ke teks Indonesia. Dipakai untuk label tombol yang dibuat di JS.
const txt = (id, en) =>
  typeof videoText === "function" ? videoText(id, en) : id;

export function renderProviderCards(root, cards, handlers = {}) {
  if (!root || typeof document === "undefined") return;
  root.replaceChildren();
  if (!cards.length) {
    root.append(el("p", "Belum ada provider. Tambahkan kunci dulu.", "hint"));
    return;
  }
  for (const card of cards) {
    const article = el("article", null, "provider-card");
    const head = el("div", null, "provider-card-head");
    head.append(el("strong", card.label));
    const pill = el(
      "span",
      card.isActiveProvider
        ? "Provider aktif"
        : card.enabled
          ? "Aktif"
          : "Nonaktif",
      "pill subtle",
    );
    head.append(pill);
    if (!card.hasKey) head.append(el("small", "Belum ada key."));
    article.append(head);

    const keyLine = card.hasKey
      ? `Kunci: ${card.keys.length} (${card.enabledKeyCount} aktif) · ` +
        card.keys.map((k) => k.label + (k.enabled ? "" : " (nonaktif)")).join(", ")
      : "Kunci: belum ada — tambah key dulu (langkah 1 di strip Tugas admin).";
    article.append(el("small", keyLine));

    const conn = card.models.checked
      ? `Periksa Koneksi: terhubung · ${card.models.modelCount} model · Cocok video: ${card.models.video.length}`
      : card.models.state
        ? "Periksa Koneksi: belum berhasil (" + card.models.state + ")."
        : "Periksa Koneksi: belum diperiksa di sesi ini.";
    article.append(el("small", conn));
    if (card.models.checked && card.models.all.length) {
      const details = el("details", null, "key-check-details");
      details.append(el("summary", `Lihat semua model (${card.models.all.length})`));
      details.append(el("small", card.models.all.join(", ")));
      article.append(details);
    }
    article.append(
      el(
        "small",
        "Model: video (profil) " +
          (card.catalogModel || "—") +
          " · Cocok video " +
          card.models.video.length +
          " · Gambar " +
          card.models.image.length +
          " · LLM " +
          card.models.llm.length +
          (card.models.checked ? "" : " (angka model dari Periksa Koneksi terakhir; belum diperiksa = 0)"),
      ),
    );
    // Routing per-key (§5.3): sakelar On/Off per model di kartu ini.
    if (card.isRoute && (card.routeModels || []).length) {
      const modelsBox = el("div", null, "provider-models");
      modelsBox.append(el("strong", "Model provider ini"));
      for (const m of card.routeModels) {
        const label = el("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.checked = m.enabled !== false;
        box.addEventListener("change", () => handlers.onToggleModel?.(card, m.id, box.checked));
        label.append(
          box,
          document.createTextNode(
            " " + m.label + " · " + (m.resolutions || []).join(" / ") + " · " + (m.minDuration ?? "?") + "–" + (m.maxDuration ?? "?") + " dtk",
          ),
        );
        modelsBox.append(label);
      }
      article.append(modelsBox);
    }

    const lotLine =
      card.lots.length === 0
        ? "Saldo provider: belum ada lot — Sync Deposit dulu."
        : "Saldo provider: " +
          card.lotUnitsByUnit
            .map((x) => fmtUnit(x.amount, x.unit))
            .join(" + ") +
          " (" +
          fmtRp(card.lotRemainingRp) +
          ")";
    article.append(el("small", lotLine));
    article.append(
      el(
        "small",
        "Sisa anggaran (route): " +
          (card.credit === null || card.credit === undefined
            ? "—"
            : fmtRp(card.credit)) +
          (card.creditStale
            ? " · belum tersinkron dengan lot — klik Sinkronkan di Pengaturan provider."
            : ""),
      ),
    );

    article.append(
      el(
        "small",
        "Batas: Slot " +
          (card.limits.limit ?? "—") +
          " · Prioritas " +
          (card.limits.priority ?? "—") +
          " · Batas per klip " +
          (card.limits.quote === null || card.limits.quote === undefined
            ? "—"
            : fmtRp(card.limits.quote)),
      ),
    );
    // "Top-up otomatis: …" baris sendiri supaya teksnya persis pasangan
    // i18n (Tugas 6, butir 6) — baris komposit tidak bisa dicocokkan pairs.
    article.append(
      el(
        "small",
        "Top-up otomatis: " + (card.autoApprove ? "Nyala" : "Mati"),
      ),
    );

    article.append(
      el(
        "small",
        "Antrean: menunggu " +
          card.queue.pending +
          " · berjalan " +
          card.queue.active +
          " · job nyangkut " +
          card.stuck.length,
      ),
    );
    // Tugas 3: jam terakhir data dimuat — angka antrean/nyangkut di atas
    // hanya bisa dipercaya bila stempel ini baru.
    if (card.loadedAtText) article.append(el("small", card.loadedAtText));
    if (card.stuck.length) {
      article.append(
        el(
          "small",
          card.stuck.length +
            " job pengirimannya belum jelas — rekonsiliasi di bawah, bukan verifikasi biaya.",
        ),
      );
    }
    if (card.pendingRequestCount) {
      article.append(
        el(
          "small",
          card.pendingRequestCount +
            " permintaan top-up menunggu admin" +
            (card.firstPendingRequest
              ? " (pertama: " + fmtRp(card.firstPendingRequest.amount) + ")"
              : "") +
            ".",
        ),
      );
    }

    const actions = el("div", null, "key-item-actions");
    actions.append(
      button("Periksa Koneksi", () => handlers.onCheck?.(card), !card.checkKeyId),
      button("Pengaturan provider ini", () => handlers.onSelectRoute?.(card.id)),
      button("Tambah saldo provider", () => handlers.onAddLot?.(card.id)),
      button("ACC", () => handlers.onAcc?.(card.id)),
      button(
        "Verifikasi biaya",
        () => handlers.onSettle?.(card.id),
        !card.pendingUsage.length,
      ),
    );
    if (card.stuck.length) {
      actions.append(
        button(
          txt(
            "Buka rekonsiliasi (bukan verifikasi biaya)",
            "Open reconciliation (not cost verification)",
          ),
          () => handlers.onOpenRecovery?.(card.id),
        ),
      );
    }
    article.append(actions);
    root.append(article);
  }
}

// Strip "Tugas admin": 6 langkah terpandu untuk provider yang dipilih di
// dropdown Pengaturan provider. Hanya memperbarui status nonaktif + catatan;
// pengkabelan klik ada di admin-keys.js.
export function updateProviderTaskStrip(strip, card) {
  if (!strip || typeof document === "undefined") return;
  const selected = card?.id ?? null;
  const set = (id, disabled) => {
    const b = strip.querySelector("#" + id);
    if (b) b.disabled = disabled;
  };
  set("task-check", !card?.checkKeyId);
  set("task-reconcile", !(card && card.stuck.length));
  set("task-settle", !(card && card.pendingUsage.length));
  const note = strip.querySelector("#provider-tasks-note");
  if (note) {
    note.textContent = selected
      ? "Provider: " +
        (card.label || selected) +
        (card.stuck.length
          ? " · " + card.stuck.length + " job nyangkut."
          : " · tidak ada job nyangkut.") +
        (card.pendingUsage.length
          ? " · " + card.pendingUsage.length + " pemakaian menunggu verifikasi biaya."
          : " · tidak ada pemakaian menunggu verifikasi biaya.")
      : "Pilih provider di Pengaturan provider.";
  }
}
