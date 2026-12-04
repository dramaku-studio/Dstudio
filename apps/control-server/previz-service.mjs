import { extractWorkflowDocument } from "./workflow-documents.mjs";
import { planPreviz, previzTargets } from "./previz-plan.mjs";

const fail = (code, status = 422) =>
  Object.assign(new Error(code), { code, status });

/**
 * Logika server Studio Previz (perencana klip saja, tanpa render).
 *
 * Batas ukuran body ditegakkan di server.mjs saat route dipasang:
 * - POST /api/previz/document: body oktet maks 5 MB (juga ditegakkan
 *   extractWorkflowDocument sebagai DOCUMENT_MAX_5MB).
 * - POST /api/previz/plan: body JSON maks 512.000 byte via readJson(512000).
 *
 * Pengecekan sumber workflow:
 * - Bila `workflow` (createWorkflowStore) diberikan, cerita + revisi
 *   dicocokkan persis seperti pola aslinya: projectId, revision, dan
 *   data.brief harus sama dengan state Alur Produksi aktif.
 * - Bila hanya `workspace` (createWorkspaceStore) yang diberikan, yang bisa
 *   dicocokkan hanyalah projectId + naskah tersimpan (screenplay), karena
 *   store Proyek & Cerita tidak menyimpan nomor revisi; revision pada
 *   plan.source saat itu mengikuti nilai yang dikirim klien dan judul
 *   diambil dari projectName tersimpan. Sebaiknya wiring server.mjs
 *   memberikan keduanya ({workspace, workflow}) supaya revisi ikut
 *   terverifikasi.
 */
export function createPrevizService({ workspace, workflow } = {}) {
  return {
    targets() {
      // Selalu local_only: tidak ada renderer pendamping; rencana klip
      // hanya disusun dan diekspor sebagai JSON, tidak dirender di sini.
      return { targets: previzTargets(), renderer: "local_only" };
    },

    async document(bytes, format) {
      const text = await extractWorkflowDocument(
        bytes,
        "story." + String(format ?? "").toLowerCase(),
      );
      return { text };
    },

    async plan(input) {
      const plan = planPreviz(input);
      if (input?.workflow) {
        if (typeof input.workflow !== "object" || Array.isArray(input.workflow))
          throw fail("PREVIZ_WORKFLOW_CHANGED", 409);
        if (workflow) {
          const current = await workflow.state();
          if (
            current.projectId !== input.workflow.projectId ||
            current.revision !== input.workflow.revision ||
            current.data.brief.trim() !== input.story.trim()
          )
            throw fail("PREVIZ_WORKFLOW_CHANGED", 409);
          plan.source = {
            kind: "workflow",
            projectId: current.projectId,
            revision: current.revision,
            title: current.data.title,
          };
        } else if (workspace) {
          const saved = await workspace.read();
          const screenplay = saved?.workspace?.input?.screenplay;
          if (
            !saved ||
            saved.projectId !== input.workflow.projectId ||
            typeof screenplay !== "string" ||
            screenplay.trim() !== input.story.trim()
          )
            throw fail("PREVIZ_WORKFLOW_CHANGED", 409);
          plan.source = {
            kind: "workflow",
            projectId: saved.projectId,
            revision: input.workflow.revision,
            title: saved.workspace.input.projectName,
          };
        } else {
          throw fail("PREVIZ_WORKFLOW_CHANGED", 409);
        }
      } else {
        plan.source = { kind: "standalone" };
      }
      return plan;
    },
  };
}
