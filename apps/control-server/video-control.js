const videoText = (id, en) => (window.DramasakuLang?.language === "en" ? en : id);
const feedbackMessages = {
  STUDIO_UNAVAILABLE: ["Fitur sedang tidak tersedia. Coba lagi nanti atau hubungi admin.", "This feature is unavailable. Try again later or contact your admin."],
  STUDIO_REFERENCE_INVALID: ["Periksa format dan alamat lampiran.", "Check the attachment format and URL."],
  STUDIO_SETTINGS_CHANGED: ["Pengaturan berubah. Periksa kembali sebelum melanjutkan.", "Settings changed. Review them before continuing."],
  VIDEO_ACCOUNT_FULL: [
    "Dua slot akun sedang dipakai.",
    "Both account slots are in use.",
  ],
  VIDEO_CLIP_BUDGET: [
    "Total komitmen biaya klip melebihi Rp30.000.",
    "Total committed clip cost exceeds Rp30,000.",
  ],
  AIIDE_POLL_UNAVAILABLE: [
    "Status sementara belum dapat dibaca. Engine akan mengecek kembali.",
    "Status is temporarily unavailable. The engine will check again.",
  ],
  VIDEO_BALANCE: [
    "Saldo provider tidak cukup.",
    "The provider reported insufficient credit.",
  ],
  VIDEO_REFERENCE_DURATION: [
    "Periksa durasi video atau audio referensi.",
    "Check the reference video or audio duration.",
  ],
  VIDEO_CONTENT_POLICY: [
    "Konten belum dapat diproses. Tinjau prompt dan referensi.",
    "This content could not be processed. Review the prompt and references.",
  ],
  VIDEO_REFERENCE_UNAVAILABLE: [
    "Referensi belum dapat dibaca. Periksa URL dan masa berlaku.",
    "The reference could not be read. Check the URL and expiry.",
  ],
  AIIDE_RESULT_HOST_NOT_APPROVED: [
    "Hasil tersedia. Admin perlu memverifikasi host unduhan.",
    "Result available. The admin needs to verify the download host.",
  ],
  AIIDE_VIDEO_FETCH_FAILED: [
    "Pengambilan MP4 tertunda. Engine mengambil ulang task yang sama.",
    "MP4 retrieval is pending. The engine will fetch the same task again.",
  ],
  AIIDE_SUBMISSION_UNKNOWN: [
    "Pengiriman sedang direkonsiliasi.",
    "Submission is awaiting reconciliation.",
  ],
  VIDEO_ACCESS: [
    "Provider menolak akses akun.",
    "The provider denied account access.",
  ],
  VIDEO_RATE_LIMIT: [
    "Provider membatasi permintaan.",
    "The provider rate-limited the request.",
  ],
  VIDEO_PROVIDER_FAILED: [
    "Provider melaporkan kegagalan tanpa rincian yang dikenali.",
    "The provider reported a failure without a recognized reason.",
  ],
  AIIDE_PROVIDER_FAILED: [
    "Provider melaporkan kegagalan.",
    "The provider reported a failure.",
  ],
  AIIDE_INVALID_PARAMETER: [
    "Provider menolak parameter. Periksa pengaturan dan referensi.",
    "The provider rejected a parameter. Review settings and references.",
  ],
  VIDEO_BUDGET_REQUIRED: [
    "Anggaran tersedia belum mencukupi. Periksa Provider & Kredit.",
    "Insufficient available budget. Check Providers & Credit.",
  ],
  VIDEO_CONTROL_CHANGED: [
    "Anggaran berubah. Muat ulang sebelum menyimpan.",
    "The budget changed. Reload before saving.",
  ],
  VIDEO_ROUTE_DISABLED: [
    "Jalur ini belum diaktifkan admin.",
    "This route has not been enabled by the admin.",
  ],
  VIDEO_NO_ROUTE: [
    "Belum ada jalur aktif yang cocok.",
    "No compatible route is available.",
  ],
  VIDEO_CONTRACT_PENDING: [
    "Kontrak model belum dikonfirmasi.",
    "The model contract still needs confirmation.",
  ],
  VIDEO_TAG_UNBOUND: [
    "Ada tag prompt yang belum memiliki lampiran.",
    "A prompt reference tag has no matching attachment.",
  ],
  AIIDE_REQUEST_CHANGED: [
    "Prompt atau lampiran berubah. Periksa ulang.",
    "The prompt or attachments changed. Review again.",
  ],
  VIDEO_NOT_CREATED: [
    "Admin telah memastikan task tidak dibuat.",
    "The admin confirmed the task was never created.",
  ],
  AIIDE_MODEL_NOT_AVAILABLE: [
    "Key belum memiliki akses model ini.",
    "The key does not have access to this model.",
  ],
  AIIDE_NO_ACTIVE_KEY: [
    "Tambahkan key video aktif untuk provider ini.",
    "Add an active video key for this provider.",
  ],
  VIDEO_ROUTE_INVALID: [
    "Periksa harga, saldo, dan kapasitas. Maksimum Rp30.000 per klip.",
    "Check price, balance and capacity. The clip limit is Rp30,000.",
  ],
  VIDEO_QUOTE_CHANGED: [
    "Estimasi biaya berubah. Tinjau ulang.",
    "The cost estimate changed. Review again.",
  ],
  VIDEO_SETTINGS_UNSUPPORTED: [
    "Pengaturan tidak cocok dengan kontrak model.",
    "These settings are incompatible with the model.",
  ],
};
function videoMessage(code) {
  return feedbackMessages[code] ? videoText(...feedbackMessages[code]) : code;
}
function videoProgress(job) {
  const id = job.status,
    minutes = Math.floor(
      Math.max(0, Date.now() - Date.parse(job.sentAt || job.createdAt)) / 60000,
    );
  const stages = {
    waiting:
      (job.routePaused
        ? videoText("Pembuatan dijeda · ", "Creation paused · ")
        : "") +
      videoText("Posisi antrean ", "Queue position ") +
      (job.position || "…") +
      " · " +
      (job.etaSeconds
        ? videoText("sekitar ", "about ") +
          Math.ceil(job.etaSeconds / 60) +
          videoText(" menit", " min")
        : videoText("estimasi belum tersedia", "estimate pending")),
    sending: videoText("Mengirim pekerjaan…", "Submitting job…"),
    submitted: videoText("Pekerjaan diterima", "Job accepted"),
    queued: videoText("Dalam antrean", "Queued"),
    running:
      videoText("Membuat video", "Rendering video") +
      " · " +
      (job.progress != null
        ? job.progress + "%"
        : minutes + videoText(" menit", " min")),
    download_pending: videoText(
      "Render selesai · mengambil hasil",
      "Render complete · retrieving result",
    ),
    submission_unknown: videoText(
      "Menunggu konfirmasi",
      "Awaiting confirmation",
    ),
    cancelled: videoText("Dibatalkan", "Cancelled"),
    ready: videoText("Siap diputar dan diunduh", "Ready to play and download"),
    failed: videoText("Gagal", "Failed"),
    expired: videoText("Kedaluwarsa", "Expired"),
  };
  const group = document.createElement("div");
  group.className = "job-progress";
  const label = document.createElement("span");
  label.textContent = stages[id] || id;
  group.append(label);
  if (
    [
      "waiting",
      "sending",
      "submitted",
      "queued",
      "running",
      "download_pending",
    ].includes(id)
  ) {
    const bar = document.createElement("progress");
    bar.max = 100;
    bar.setAttribute("aria-label", label.textContent);
    if (["running", "queued", "submitted"].includes(id) && job.progress != null)
      bar.value = job.progress;
    group.append(bar);
  }
  if (job.feedback || job.errorCode) {
    const reason = document.createElement("small");
    const code = job.feedback || job.errorCode;
    reason.textContent = feedbackMessages[code]
      ? videoMessage(code)
      : videoText("Perlu pemeriksaan admin", "Admin review needed") +
        (adminView()?" · "+code:"");
    group.append(reason);
  }
  if (id === "waiting")
    group.append(
      internalButton(videoText("Batalkan", "Cancel"), async () => {
        try {
          await api("/api/video/jobs/" + job.id + "/cancel", {
            method: "POST",
            body: {},
          });
          await sdRenderLiveJobs();
        } catch (e) {
          sdText("sd-live-status", videoMessage(e.message));
        }
      }),
    );
  return group;
}
$("language-switch").addEventListener("change", () => {
  if (csrf && location.hash === "#video-studio")
    sdRenderLiveJobs().catch(() => {});
});
