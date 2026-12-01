import { intent } from "./intent.mjs";
import { grades } from "./grades.mjs";
const window = { AragiProductionIntent: intent, AragiGradeLibrary: grades };
export const profileFields = [
  {
    title: "Mood & Style Visual",
    key: "mood",
    values: window.AragiProductionIntent.vibes,
    extra: [
      ["visualMedium", "Medium visual", window.AragiProductionIntent.media],
      [
        "visualGenre",
        "Genre / dunia cerita",
        window.AragiProductionIntent.genres,
      ],
      ["visualStyle", "Pendekatan visual", window.AragiProductionIntent.styles],
    ],
  },
  {
    title: "Dramaturgi Acting",
    key: "acting",
    values: [
      "Subtil dan responsif",
      "Hangat dan spontan",
      "Ekspresif terkendali",
      "Tertahan dengan subteks",
    ],
    extra: [
      ["intensity", "Intensitas akting", ["1", "2", "3", "4", "5"]],
      ["emotionalArc", "Perjalanan emosi proyek", null],
      ["actingObjective", "Tujuan tokoh / kebutuhan emosional", null],
      ["actingObstacle", "Hambatan / subteks", null],
      ["actingRhythm", "Ritme mendengar, merespons & jeda", null],
    ],
  },
  {
    title: "Lighting",
    key: "lighting",
    values: [
      "Soft daylight",
      "High-key lembut",
      "Low-key berdimensi",
      "Practical night",
      "Chiaroscuro",
      "Noir",
      "Hard contrast",
    ],
    extra: [
      [
        "lightDirection",
        "Arah / pola cahaya",
        [
          "Sesuai master",
          "Front light",
          "Side light",
          "Backlight",
          "Top light",
          "Rim light",
          "Three-point",
          "Butterfly",
          "Rembrandt",
        ],
      ],
      ["lightSource", "Sumber / posisi cahaya fisik", null],
      ["lightTime", "Waktu adegan", ["Pagi", "Siang", "Sore", "Malam"]],
      [
        "lightContrast",
        "Kontras cahaya",
        ["Lembut dan berdimensi", "Seimbang", "Kontras kuat"],
      ],
    ],
  },
  {
    title: "Color grading",
    key: "grade",
    values: [
      "Warm-neutral natural",
      "Pastel romcom",
      "Cool restrained",
      "Kontras sinematik",
      "Monochrome",
      ...window.AragiGradeLibrary.recipes.map((recipe) => recipe.title),
    ],
    extra: [
      ["saturation", "Saturasi", ["Lembut", "Natural", "Kaya terkendali"]],
      ["skin", "Target skin tone / tonal wajah", null],
    ],
  },
  {
    title: "Kamera & lensa",
    key: "camera",
    values: [
      "Look digital cinema natural",
      "ARRI ALEXA 35 look",
      "Sony VENICE look",
      "Canon cinema look",
      "RED MONSTRO look",
      "Blackmagic Cinema look",
      "16 mm film look",
      "Super 8 look",
      "Mobile camera look",
      "Action camera look",
    ],
    extra: [
      [
        "lens",
        "Karakter optik",
        [
          "Spherical prime",
          "Vintage spherical",
          "Anamorphic look",
          "Fisheye / peephole",
        ],
      ],
      [
        "focal",
        "Focal length",
        ["Sesuai framing shot", "24 mm", "35 mm", "50 mm", "65 mm", "85 mm"],
      ],
      [
        "aperture",
        "Depth of field / aperture look",
        ["T2", "T2.8", "T4", "T5.6"],
      ],
      [
        "focus",
        "Rencana fokus",
        [
          "Sesuai blocking",
          "Rack focus",
          "Reveal from blur",
          "Deep / pan focus",
        ],
      ],
      ["focusTarget", "Target fokus awal → akhir", null],
      ["fps", "Frame rate target", ["24", "25", "30"]],
      ["shutter", "Shutter look", ["180°", "172.8°", "90°"]],
    ],
  },
  {
    title: "Audio & pelafalan",
    key: "audioMode",
    values: ["Dialog + ambience", "Dialog / VO pada editing", "Ambience saja"],
    extra: [
      ["language", "Bahasa", ["Bahasa Indonesia", "English"]],
      [
        "accent",
        "Aksen",
        [
          "Netral",
          "Sunda ringan",
          "Betawi ringan",
          "Jawa ringan",
          "Sesuai master suara",
        ],
      ],
      [
        "pace",
        "Tempo bicara",
        [
          "Percakapan natural",
          "Lambat dengan jeda",
          "Cepat dengan artikulasi jelas",
        ],
      ],
      ["pronunciation", "Panduan nama / istilah", null],
      ["audioQuality", "Target pemeriksaan audio", null],
    ],
  },
  {
    title: "Gaya gerak kamera",
    key: "movementPolicy",
    values: [
      "Mengikuti fungsi beat",
      "Tenang dan natural",
      "Dinamis terkendali",
      "Manual per shot",
    ],
    extra: [
      [
        "movementAmount",
        "Skala gerak",
        ["Pendek dan halus", "Sedang dan terkendali", "Jelas dan ekspresif"],
      ],
      ["movementCue", "Pemicu dan akhir gerak", null],
    ],
  },
];

export const profileDefaults = {
  mood: "Romcom natural",
  visualMedium: "Live action",
  visualRealism: "Realism / Photorealistic",
  visualGenre: "Drama / romcom",
  visualStyle: "Natural cinematic",
  actingObjective: "Sesuai tujuan tokoh pada beat shot ini",
  actingObstacle: "Sesuai konflik dan subteks naskah",
  actingRhythm:
    "Dengarkan lawan main, respons setelah pemicu, sisakan jeda yang terbaca",
  acting: "Subtil dan responsif",
  intensity: "2",
  emotionalArc: "Menutupi kegugupan → saling memperhatikan → mulai nyaman",
  lighting: "Soft daylight",
  lightSource: "Jendela koridor · tentukan sisi pada master",
  lightTime: "Sore",
  lightDirection: "Sesuai master",
  lightContrast: "Lembut dan berdimensi",
  grade: "Warm-neutral natural",
  saturation: "Lembut",
  skin: "Warna kulit natural, tetap berbeda dari dinding dan pakaian",
  camera: "Look digital cinema natural",
  lens: "Spherical prime",
  focal: "50 mm",
  aperture: "T4",
  focus: "Sesuai blocking",
  focusTarget: "Sesuai perhatian dan blocking shot",
  fps: "24",
  shutter: "180°",
  audioMode: "Dialog + ambience",
  language: "Bahasa Indonesia",
  accent: "Netral",
  pace: "Percakapan natural",
  pronunciation: "Naya = Na-ya; Dimas = Di-mas",
  audioQuality:
    "Dialog jelas, napas wajar, ambience di bawah dialog, tanpa clipping",
  movementPolicy: "Mengikuti fungsi beat",
  movementAmount: "Pendek dan halus",
  movementCue: "Mulai setelah pemicu cerita, menetap sebelum cut",
};
const invalid = () => {
  throw Object.assign(Error("WORKFLOW_PROFILE_INVALID"), {
    code: "WORKFLOW_PROFILE_INVALID",
    status: 422,
  });
};
export function normalizeProfile(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const result = { ...profileDefaults };
  for (const [key, value] of Object.entries(input)) {
    if (
      !(key in profileDefaults) ||
      typeof value !== "string" ||
      value.length > 1200 ||
      value.includes("\0")
    )
      invalid();
    result[key] = value;
  }
  for (const group of profileFields) {
    if (!group.values.includes(result[group.key])) invalid();
    for (const [key, , values] of group.extra)
      if (values && !values.includes(result[key])) invalid();
  }
  return intent.qualify(result);
}
