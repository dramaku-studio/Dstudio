import { cameraLore } from "/workflow-core/camera.mjs";
export function drawDiagram(canvas, axis, d, sh, progress) {
  const ctx = canvas.getContext("2d"),
    w = 360,
    H = 640,
    t = progress / 100;
  const amount = Math.max(
      0,
      Math.min(
        1,
        (t - d.start / 100) / Math.max(0.01, (d.end - d.start) / 100),
      ),
    ),
    ease = amount * amount * (3 - 2 * amount);
  ctx.clearRect(0, 0, w, H);
  ctx.fillStyle = "#21212a";
  ctx.fillRect(0, 0, w, H);
  ctx.save();
  ctx.translate(180, 310);
  if (d.angle === "Dutch angle") ctx.rotate(-0.11);
  const motion = cameraLore.find(d.move),
    kind = motion.kind;
  const amountScale = motion.amount || 1;
  const phase = ease * (motion.turn || 0.65);
  if (kind === "roll") ctx.rotate(ease * Math.PI * 2);
  if (kind === "handheld") ctx.rotate(Math.sin(ease * 22) * 0.012);
  if (kind === "pov")
    ctx.translate(Math.sin(ease * 16) * 5, Math.cos(ease * 16) * 5);
  if (kind === "orbit" || kind === "bullet")
    ctx.translate(Math.sin(phase) * 40, 0);
  let scale =
    {
      Wide: 0.65,
      "Medium two-shot": 0.86,
      Medium: 1,
      "Medium close-up": 1.25,
      "Close-up": 1.65,
      "Extreme close-up": 2.2,
      Insert: 1.2,
      "Full body": 0.72,
      Establishing: 0.55,
    }[d.size] || 1;
  if (["dolly-in", "through", "hyperlapse"].includes(kind))
    scale *= 1 + 0.15 * ease * amountScale;
  if (["dolly-out", "crane-up", "drone-reveal"].includes(kind))
    scale *= 1 - 0.18 * ease;
  if (kind === "zoom-in") scale *= 1 + 0.2 * ease;
  if (kind === "zoom-out") scale *= 1 - 0.2 * ease;
  if (kind === "snap") scale *= 1 + 0.35 * Math.min(1, ease * 6);
  if (kind === "macro") scale *= 1 + 1.2 * ease;
  if (kind === "cosmic") scale *= 0.6 + 1.8 * ease;
  if (kind === "fpv") {
    ctx.rotate(0.1 * ease);
    scale *= 1 + 0.3 * ease;
  }
  ctx.scale(scale, scale);
  ctx.translate(
    kind === "pan"
      ? -60 * ease
      : kind === "whip"
        ? -110 * Math.min(1, ease * 5)
        : 0,
    ["tilt-up", "pedestal-up", "crane-up", "drone-reveal"].includes(kind)
      ? 65 * ease
      : ["tilt-down", "pedestal-down", "crane-down", "fpv"].includes(kind)
        ? -65 * ease
        : 0,
  );
  ctx.save();
  if (kind === "dolly-in" || kind === "through")
    ctx.scale(1 - 0.06 * ease * amountScale, 1 - 0.06 * ease * amountScale);
  if (kind === "zolly") ctx.scale(1 + 0.3 * ease, 1 + 0.3 * ease);
  if (["truck-right", "ground-track"].includes(kind))
    ctx.translate(-45 * ease, 0);
  if (kind === "truck-left") ctx.translate(45 * ease, 0);
  if (kind === "flyover") ctx.translate(0, 80 * ease);
  if (["follow", "leading"].includes(kind))
    ctx.scale(1 - 0.08 * ease, 1 - 0.08 * ease);
  if (kind === "orbit" || kind === "bullet")
    ctx.translate(-Math.sin(phase) * 80, Math.cos(phase) * 10);
  ctx.fillStyle = "#37343a";
  ctx.fillRect(-210, -230, 115, 490);
  ctx.fillRect(90, -230, 125, 490);
  ctx.fillStyle = "#56505a";
  ctx.fillRect(-200, -220, 95, 455);
  ctx.fillRect(101, -220, 104, 455);
  ctx.restore();
  ctx.fillStyle = "#b1a495";
  ctx.beginPath();
  ctx.arc(0, -85, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7e8f87";
  ctx.beginPath();
  ctx.roundRect(-40, -50, 80, 155, 18);
  ctx.fill();
  ctx.fillStyle = "#b1a495";
  ctx.fillRect(-47, -30, 13, 93);
  ctx.fillRect(35, -30, 13, 93);
  if (d.framing === "Two-shot") {
    ctx.fillStyle = "#b89a87";
    ctx.beginPath();
    ctx.arc(96, -80, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9692a2";
    ctx.fillRect(64, -45, 65, 155);
  }
  if (d.framing === "Over-the-shoulder") {
    ctx.fillStyle = "#17171e";
    ctx.beginPath();
    ctx.ellipse(-92, 160, 70, 160, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (d.framing === "Insert") {
    ctx.fillStyle = "#786249";
    ctx.fillRect(-40, -55, 80, 120);
    ctx.strokeStyle = "#b09a70";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, -55, 25, Math.PI, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#ffffff18";
  ctx.lineWidth = 1;
  for (const x of [120, 240]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (const y of [H / 3, (H * 2) / 3]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#14131be0";
  ctx.fillRect(22, H - 140, 316, 65);
  ctx.fillStyle = "#b3aab9";
  ctx.font = "16px Arial";
  ctx.textAlign = "center";
  ctx.fillText("Ruang subtitle · cek platform tujuan", 180, H - 105);
  ctx.fillStyle = "#a5dff8";
  ctx.fillText(d.angle + " / " + d.move, 180, 30);
  const a = axis.getContext("2d");
  a.clearRect(0, 0, 440, 220);
  a.fillStyle = "#15141a";
  a.fillRect(0, 0, 440, 220);
  a.strokeStyle = "#83728a";
  a.setLineDash([6, 5]);
  a.beginPath();
  a.moveTo(70, 70);
  a.lineTo(370, 70);
  a.stroke();
  a.setLineDash([]);
  for (const [x, label] of [
    [140, "A"],
    [300, "B"],
  ]) {
    a.fillStyle = "#a88a92";
    a.beginPath();
    a.arc(x, 70, 19, 0, Math.PI * 2);
    a.fill();
    a.fillStyle = "#fff";
    a.font = "17px Arial";
    a.textAlign = "center";
    a.fillText(label, x, 76);
  }
  const cx =
      kind === "orbit" || kind === "bullet"
        ? 220 + 65 * Math.sin(phase)
        : kind === "truck-left"
          ? 220 - 55 * ease
          : kind === "truck-right"
            ? 220 + 55 * ease
            : 220,
    cy =
      kind === "dolly-in"
        ? 175 - 25 * ease
        : kind === "dolly-out"
          ? 175 + 25 * ease
          : 175;
  a.fillStyle = "#9db6c8";
  a.fillRect(cx - 14, cy - 10, 28, 20);
  a.strokeStyle = "#9db6c8";
  a.beginPath();
  a.moveTo(cx - 10, cy - 10);
  a.lineTo(125, 90);
  a.moveTo(cx + 10, cy - 10);
  a.lineTo(310, 90);
  a.stroke();
  a.fillStyle = "#a59aaf";
  a.font = "14px Arial";
  a.fillText("Kamera · sisi sumbu tetap", 220, 213);
  return (sh.duration * t).toFixed(1) + " / " + sh.duration + " dtk";
}
