// Persetujuan otomatis (auto-approve) request saldo — Mode Go-Live.
// Keputusan Mas Ardi 26 Nov 2026 13:26 WIB (spec ~/workspace/aragi-auto-approve-spec.md):
//  1. batas per permintaan Rp50.000; 2. TIDAK ADA batas mingguan — yang membatasi
//     total adalah lot provider (stok); 3. gagal -> PENDING + alasan (bukan tolak;
//     tolak hanya untuk request tidak valid, nominal <= 0); 4. sakelar per-route
//     (per studio) default MATI, di pengaturan route; 5. dialog konfirmasi biaya
//     per-generate tetap ada.
// Integrasi routing: A1 lot provider aktif, A3 fallback urutan prioritas route,
// B1 angka lot yang dicek = Sisa lot otomatis (lotBalances), B3 sakelar di
// pengaturan route, A2 kelompok key sudah digabung (tidak relevan di sini).
// Modul ini murni (tanpa I/O) supaya bisa diuji tanpa server/provider.
export const AUTO_APPROVE_LIMIT = 50000;

export const AUTO_APPROVE_REASONS = {
  AUTO_APPROVE_INVALID: "Nominal request tidak valid.",
  AUTO_APPROVE_DISABLED:
    "Persetujuan otomatis belum dinyalakan untuk provider aktif — menunggu admin.",
  AUTO_APPROVE_OVER_LIMIT:
    "Melebihi batas persetujuan otomatis Rp50.000 per request — menunggu admin.",
  AUTO_APPROVE_LOT_INSUFFICIENT:
    "Lot provider tidak cukup — menunggu admin (admin top-up provider + Sync Deposit).",
  AUTO_APPROVE_FUND_FAILED:
    "Persetujuan otomatis gagal diproses — menunggu admin.",
};

export function autoApproveReasonText(reason) {
  return AUTO_APPROVE_REASONS[reason] ?? AUTO_APPROVE_REASONS.AUTO_APPROVE_FUND_FAILED;
}

// Alasan ledger untuk fund otomatis — jejak audit identik ACC manual, hanya
// ditandai otomatis + provider pendananya (fund kind tetap 'topup', related
// tetap id request, lot draw tetap lewat fund() seperti ACC manual).
export function autoApproveFundReason(provider) {
  return `Persetujuan otomatis · provider ${provider} · maks. Rp50.000 per request`;
}

// routes: daftar route {id, autoApprove} SUDAH urut prioritas route
// (creativeRouteProviders di server.mjs); lots: credits.lotBalances().
// Sakelar yang dibaca adalah milik route provider AKTIF (routes[0]) — satu
// sakelar per studio; provider fallback (A3) hanya soal lot, bukan sakelar
// kedua. Lot yang dipilih: lot CNY milik provider itu yang sisa Rp-nya paling
// besar di antara yang menutup nominal (fund() menarik dari SATU lot, jadi
// total gabungan beberapa lot tidak boleh dipakai sebagai patokan cukup).
export function evaluateAutoApprove({ amount, routes, lots }) {
  if (!Number.isSafeInteger(amount) || amount <= 0)
    return { approved: false, reason: "AUTO_APPROVE_INVALID" };
  if (!Array.isArray(routes) || routes.length === 0 || routes[0].autoApprove !== true)
    return { approved: false, reason: "AUTO_APPROVE_DISABLED" };
  if (amount > AUTO_APPROVE_LIMIT)
    return { approved: false, reason: "AUTO_APPROVE_OVER_LIMIT" };
  for (const route of routes) {
    const candidates = (lots ?? [])
      .filter((l) => l.provider === route.id && l.unit === "CNY" && l.remainingRp >= amount)
      .sort((a, b) => b.remainingRp - a.remainingRp);
    if (candidates.length)
      return { approved: true, provider: route.id, lotId: candidates[0].id };
  }
  return { approved: false, reason: "AUTO_APPROVE_LOT_INSUFFICIENT" };
}
