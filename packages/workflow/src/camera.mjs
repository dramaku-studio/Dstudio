/* Internal camera vocabulary. Source taxonomy: https://aishotstudio.com/42-camera-movements-ai-prompts/
   Motion clauses below are authored for this prototype. Framing, optics and focus keep their own controls. */
const cameraLore = (() => {
  const motion = (
    label,
    family,
    kind,
    instruction,
    warning = "",
    extra = {},
  ) => ({
    label,
    target: "movement",
    family,
    kind,
    instruction,
    warning,
    ...extra,
  });
  const records = [
    motion(
      "Slow Dolly In",
      "Dolly & track",
      "dolly-in",
      "Advance the camera gently toward the existing subject; let foreground and background change scale at different rates.",
      "",
      { aliases: ["Slow push-in"] },
    ),
    motion(
      "Slow Dolly Out",
      "Dolly & track",
      "dolly-out",
      "Retreat gently from the subject, progressively opening the existing spatial context.",
      "",
      { aliases: ["Slow pull-out"] },
    ),
    motion(
      "Fast Dolly In",
      "Dolly & track",
      "dolly-in",
      "Make one quick, controlled approach to the attention target and settle without passing through it.",
      "Pastikan akselerasi mendukung beat dan tidak memakan waktu membaca reaksi.",
      { amount: 2.4 },
    ),
    motion(
      "Vertigo Effect (Zolly)",
      "Lens & perspective",
      "zolly",
      "Retreat the camera while increasing focal length to hold subject size approximately stable; change the apparent depth of the existing background.",
      "Efek perspektif intens; perlu cukup ruang dan uji hasil model.",
    ),
    motion(
      "Extreme Macro Zoom",
      "Lens & perspective",
      "macro",
      "Transition toward a macro detail that already exists on the selected attention target. Preserve material continuity through the scale change.",
      "Tentukan detail akhir. Efek makro lintas skala belum dijamin provider.",
    ),
    motion(
      "Cosmic Hyper Zoom",
      "Lens & perspective",
      "cosmic",
      "Use one continuous large-scale reframing from the approved wide context toward the specified detail; keep the intended target identifiable.",
      "Perlu master awal/akhir yang cocok; jangan mengarang lokasi atau skala kosmik.",
    ),
    {
      label: "Over the Shoulder (OTS) Shot",
      target: "framing",
      value: "Over-the-shoulder",
      instruction:
        "Keep an appropriate portion of the foreground shoulder and the reverse subject readable on the established dialogue axis.",
    },
    {
      label: "Fisheye or Peephole Lens",
      target: "lens",
      value: "Fisheye / peephole",
      instruction:
        "Use a deliberately distorted very wide view with curved straight lines; use a circular boundary only when the shot calls for a peephole.",
    },
    motion(
      "Reveal from Behind",
      "Dolly & track",
      "truck-right",
      "Slide past an existing foreground occluder to uncover the selected information.",
      "Gunakan objek penghalang yang sudah ada; jangan menambah properti demi reveal.",
    ),
    motion(
      "Through Shot",
      "Dolly & track",
      "through",
      "Move through the approved opening along a clear path, preserving believable clearance and room geometry.",
      "Tentukan jalur, ukuran bukaan, dan batas frame akhir.",
    ),
    {
      label: "Reveal from Blur",
      target: "focus",
      value: "Reveal from blur",
      instruction:
        "Begin with deliberately soft focus and resolve the existing attention target once, then hold it.",
    },
    {
      label: "Rack Focus",
      target: "focus",
      value: "Rack focus",
      instruction:
        "Transfer focus once from the approved foreground plane to the specified background target. Keep camera position and framing as directed.",
    },
    motion(
      "Tilt Up",
      "Pan & tilt",
      "tilt-up",
      "Rotate the camera upward from a fixed position to reveal the selected upper information.",
    ),
    motion(
      "Tilt Down",
      "Pan & tilt",
      "tilt-down",
      "Rotate the camera downward from a fixed position to arrive on the selected lower information.",
    ),
    motion(
      "Camera Truck Left",
      "Dolly & track",
      "truck-left",
      "Translate the camera to its left across the existing scene, preserving lateral parallax and subject blocking.",
    ),
    motion(
      "Lateral Truck Right",
      "Dolly & track",
      "truck-right",
      "Translate the camera to its right across the existing scene, preserving lateral parallax and subject blocking.",
    ),
    motion(
      "Orbit 180 (Spin)",
      "Orbit & roll",
      "orbit",
      "Travel halfway around the attention target while keeping the target framed.",
      "Lintasan 180° dapat melintasi sumbu dialog; pastikan transisi ruang disetujui.",
      { turn: Math.PI, aliases: ["True Orbit 180 [Seedance 1.5 Pro]"] },
    ),
    motion(
      "Fast 360 Orbit (Spin)",
      "Orbit & roll",
      "orbit",
      "Make one full fast camera circuit around the selected target and return to a planned landing composition.",
      "Perlu coverage lingkungan penuh dan uji kontinuitas identitas.",
      { turn: Math.PI * 2, aliases: ["True Orbit 360 [Seedance 1.5 Pro]"] },
    ),
    motion(
      "Slow Cinematic Arc",
      "Orbit & roll",
      "orbit",
      "Make a short, gentle curved move to expose more of the existing side profile.",
      "Tentukan sisi awal/akhir dan pertahankan sumbu bila tidak ada transisi yang disetujui.",
      { turn: 0.65, aliases: ["Short arc"] },
    ),
    motion(
      "Pedestal Down",
      "Vertical & crane",
      "pedestal-down",
      "Lower the whole camera vertically while keeping the directed viewing orientation; reveal through height change rather than tilting.",
    ),
    motion(
      "Pedestal Up",
      "Vertical & crane",
      "pedestal-up",
      "Raise the whole camera vertically while keeping the directed viewing orientation; preserve room geometry.",
    ),
    motion(
      "Crane Up (High Angle Reveal)",
      "Vertical & crane",
      "crane-up",
      "Lift the camera into a wider elevated view of the existing scene, with a controlled endpoint.",
    ),
    motion(
      "Crane Down (Landing)",
      "Vertical & crane",
      "crane-down",
      "Descend from an elevated view into the planned subject composition and settle before the cut.",
    ),
    motion(
      "Smooth Optical Zoom In",
      "Lens & perspective",
      "zoom-in",
      "Hold the camera position and magnify with a focal-length change. Preserve perspective from the fixed viewpoint.",
      "Zoom mengubah pembesaran; dolly mengubah perspektif.",
      { aliases: ["Optical zoom"] },
    ),
    motion(
      "Smooth Optical Zoom Out",
      "Lens & perspective",
      "zoom-out",
      "Hold the camera position and reduce magnification with a focal-length change to reveal existing context.",
    ),
    motion(
      "Snap Zoom (Crash Zoom)",
      "Lens & perspective",
      "snap",
      "Make one abrupt focal-length jump onto the selected attention target from a fixed camera position.",
      "Butuh motivasi komedi/urgensi dan jeda agar detail terbaca.",
    ),
    motion(
      "Drone Fly Over",
      "Aerial",
      "flyover",
      "Move forward over the approved landscape at a consistent planned height.",
      "Gunakan hanya jika lokasi dan blocking mendukung sudut udara.",
    ),
    motion(
      "Epic Drone Reveal",
      "Aerial",
      "drone-reveal",
      "Rise above an existing foreground boundary and tilt toward the approved scene to uncover its scale.",
      "Jangan menciptakan bentang alam tambahan untuk memaksakan reveal.",
    ),
    motion(
      "Large Scale Drone Orbit",
      "Aerial",
      "orbit",
      "Circle the approved landscape or large target along a broad elevated arc.",
      "Perlu konteks lingkungan dan lintasan yang sesuai.",
      { turn: Math.PI * 1.25 },
    ),
    {
      label: "Top Down (God's Eye View)",
      target: "angle",
      value: "Overhead",
      instruction:
        "Look vertically downward. Any rotation must follow the separately selected camera movement.",
    },
    motion(
      "FPV Drone Aggressive (Drone Dive)",
      "Aerial",
      "fpv",
      "Dive along the approved vertical path toward the target, retaining spatial readability and a clear safe endpoint.",
      "Gerak kompleks; perlu uji provider dan master geometri.",
    ),
    motion(
      "Handheld Documentary Style",
      "Subject follow",
      "handheld",
      "Use small motivated handheld corrections around the existing action, preserving readable faces and spatial direction.",
      "Jangan menambah goyangan berlebihan pada dialog tenang.",
    ),
    motion(
      "Whip Pan",
      "Pan & tilt",
      "whip",
      "Rotate rapidly across the approved direction with brief directional blur, then settle on the specified reveal.",
      "Target awal/akhir harus jelas; hindari hilangnya informasi penting.",
    ),
    {
      label: "Dutch Angle (Roll)",
      target: "angle",
      value: "Dutch angle",
      instruction:
        "Use a deliberately tilted horizon only when the beat calls for instability; keep motion separately specified.",
    },
    motion(
      "Leading Shot (Backward Tracking)",
      "Subject follow",
      "leading",
      "Move backward ahead of the existing walking subject, keeping pace and preserving the planned subject scale.",
    ),
    motion(
      "Following Shot (Forward Tracking)",
      "Subject follow",
      "follow",
      "Follow behind the existing subject along the established path while matching the subject pace.",
      "",
      { aliases: ["Follow shot"] },
    ),
    motion(
      "Side Tracking (Parallel)",
      "Subject follow",
      "truck-right",
      "Track laterally beside the existing subject at matching pace while preserving lateral background parallax.",
      "",
      { aliases: ["Side tracking"] },
    ),
    motion(
      "POV Walk (First Person Walk)",
      "Subject follow",
      "pov",
      "Move along the approved first-person route with restrained natural walking sway. Do not add a new character body or route.",
      "Pastikan POV sesuai tokoh dan arah gerak cerita.",
      { framing: "Point of view" },
    ),
    motion(
      "Hyperlapse (Moving Time-Lapse)",
      "Temporal effects",
      "hyperlapse",
      "Advance along the approved route with visibly accelerated temporal progression while keeping the endpoint stable.",
      "Perubahan waktu harus sesuai cerita; tidak cocok untuk dialog waktu nyata.",
    ),
    motion(
      "Barrel Roll (Vortex Inception Shot)",
      "Orbit & roll",
      "roll",
      "Translate forward while completing one axial camera rotation, then settle on the planned upright ending.",
      "Efek disorientasi; periksa horizon dan kenyamanan penonton.",
      { turn: Math.PI * 2 },
    ),
    motion(
      "Bullet Time (Frozen Moment)",
      "Temporal effects",
      "bullet",
      "Hold the approved subject action nearly still while the camera changes viewpoint around the subject.",
      "Waktu adegan berbeda dari gerak kamera; perlu uji dukungan provider.",
    ),
    motion(
      "Worm’s Eye Tracking (Ground Level)",
      "Subject follow",
      "ground-track",
      "Track close to ground level looking upward at the existing action while preserving the intended travel direction.",
      "Periksa geometri kaki, ruang lintasan dan arah layar.",
      { angle: "Ground level" },
    ),
  ];
  const legacy = [
    motion(
      "Locked camera",
      "Static",
      "locked",
      "Keep the viewpoint fixed; let the planned acting and blocking drive the beat.",
    ),
    motion(
      "Pan reveal",
      "Pan & tilt",
      "pan",
      "Pan from a fixed camera position to uncover the specified existing information.",
    ),
    motion(
      "Tilt reveal",
      "Pan & tilt",
      "tilt-up",
      "Tilt from a fixed camera position toward the specified reveal; name the starting and final attention targets.",
    ),
  ];
  const find = (value) =>
    [...legacy, ...records].find(
      (r) => r.label === value || r.aliases?.includes(value),
    ) || legacy[0];
  return Object.freeze({
    records,
    find,
    movements: records.filter((r) => r.target === "movement"),
    instruction(value) {
      return find(value).instruction;
    },
  });
})();

export { cameraLore };
