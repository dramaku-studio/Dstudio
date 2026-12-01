/* Authored production triggers informed by Cinematique and Atlas Cloud's prompt taxonomy.
   Genre/medium/mood stay separate from scene content, lighting and the selected ARAGI grade. */
export const intent = Object.freeze({
  media: [
    "Live action",
    "Animasi 3D",
    "Anime / animasi 2D",
    "Stop motion",
    "Ilustrasi / komik",
  ],
  genres: [
    "Drama / romcom",
    "Film fantasi",
    "Sci-fi",
    "Thriller / misteri",
    "Horror",
    "Wuxia / aksi",
    "Dokumenter",
    "Iklan / produk",
    "Musikal / performance",
    "Historical drama",
  ],
  vibes: [
    "Romcom natural",
    "Drama intim",
    "Komedi ekspresif",
    "Tegang tertahan",
    "Hangat & romantis",
    "Dreamy / ethereal",
    "Epic / heroic",
    "Mysterious / noir",
    "Melankolis",
    "Playful / whimsical",
    "Gritty / raw",
    "Nostalgic",
    "Surreal / uncanny",
  ],
  styles: [
    "Natural cinematic",
    "Stylized cinematic",
    "Documentary observational",
    "Dreamlike",
    "Retro film",
    "Graphic / illustrative",
  ],
  renderingsFor(medium) {
    return (
      {
        "Live action": ["Realism / Photorealistic"],
        "Animasi 3D": ["Stylized 3D", "Photorealistic CGI"],
        "Anime / animasi 2D": ["Stylized 2D / anime"],
        "Stop motion": ["Tactile stop motion"],
        "Ilustrasi / komik": ["Graphic illustration"],
      }[medium] || ["Realism / Photorealistic"]
    );
  },
  qualify(profile) {
    if (!this.media.includes(profile.visualMedium))
      profile.visualMedium = "Live action";
    const choices = this.renderingsFor(profile.visualMedium);
    if (!choices.includes(profile.visualRealism))
      profile.visualRealism = choices[0];
    return profile;
  },
  renderingClause(profile) {
    profile = this.qualify(profile);
    if (profile.visualMedium === "Live action")
      return "REALISM / PHOTOREALISTIC is mandatory for live-action rendering. Where humans are visible, preserve the approved identity, inherent complexion, believable anatomy and body proportions, consistent faces, eyes and hands. Render natural skin variation and fine skin detail at the actual focus and viewing distance, plausible hair, cloth and material response, motivated shadows, contact and physical motion. Avoid waxy beauty smoothing, plastic skin, doll-like features, cartoon anatomy and unmotivated synthetic gloss. Preserve this baseline across all covered shots while allowing the approved genre, mood, grading and style. Assess actual face, hand, motion and speech consistency through playback QC.";
    if (profile.visualRealism === "Photorealistic CGI")
      return "Photorealistic CGI: preserve the approved 3D character design with physically plausible anatomy, materials, skin and light response where applicable. Rendering aims for photographic plausibility while remaining a 3D animation medium. Keep temporal identity and surface detail coherent; verify the result through playback QC.";
    return (
      profile.visualRealism +
      ": preserve the approved design language, anatomy rules, surface treatment and temporal consistency of this medium. Do not automatically convert it into live-action human photography."
    );
  },
  compile(profile) {
    profile = this.qualify(profile);
    const media = {
      "Live action":
        "Live-action cinematic rendering with believable anatomy, material response and physical space.",
      "Animasi 3D":
        profile.visualRealism === "Photorealistic CGI"
          ? "Coherent 3D animation with photographic material/light response, approved character topology and physically plausible performance timing."
          : "Coherent 3D animation with intentionally designed characters, consistent topology, materials and animation timing. Preserve the chosen degree of stylization; do not force photographic pores.",
      "Anime / animasi 2D":
        "Consistent 2D/anime character design, line treatment, silhouette and animation timing. Preserve model sheets and illustrated surface treatment.",
      "Stop motion":
        "Tactile stop-motion animation with coherent miniature scale, crafted materials and deliberately stepped performance.",
      "Ilustrasi / komik":
        "Illustrated/comic rendering with consistent graphic shapes, linework and character sheets.",
    };
    const genres = {
      "Drama / romcom":
        "Let relationship beats, listening and readable reactions carry the scene.",
      "Film fantasi":
        "Keep any already-approved extraordinary phenomena governed by the project world rules and physical interactions. Do not add creatures, magic, costumes or locations absent from the brief.",
      "Sci-fi":
        "Maintain the approved technology design and causal behavior; add no new gadgets or world rules.",
      "Thriller / misteri":
        "Control what is revealed and when through the existing action and audience attention.",
      Horror:
        "Build unease through the approved information and timing, without adding threats or gore.",
      "Wuxia / aksi":
        "Maintain legible action geography, contact, momentum, and approved choreography. Add no combat or weapons absent from the brief.",
      Dokumenter:
        "Favor coherent observational staging; do not invent events or present fictional detail as verified fact.",
      "Iklan / produk":
        "Preserve required product shape, text, color and brand assets; make no unsupported performance claims.",
      "Musikal / performance":
        "Keep approved performance timing and audio relationships explicit without inventing lyrics or music.",
      "Historical drama":
        "Follow the approved period brief and assets; flag missing research rather than inventing historical facts.",
    };
    return (
      (media[profile.visualMedium] || media["Live action"]) +
      " Genre: " +
      (profile.visualGenre || "Drama / romcom") +
      ". " +
      (genres[profile.visualGenre] || genres["Drama / romcom"]) +
      " Visual style: " +
      (profile.visualStyle || "Natural cinematic") +
      ". Mood/vibe: " +
      profile.mood +
      ". Apply this through performance rhythm and visual emphasis, preserving explicit lighting, grading, camera, weather and scene instructions. Medium-specific rendering takes priority over generic photographic texture clauses."
    );
  },
});
