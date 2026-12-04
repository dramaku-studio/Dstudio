import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chmod, rename, rm, stat } from "node:fs/promises";
import { promisify } from "node:util";
const exec = promisify(execFile);

// Original media is immutable. A derivative can be rebuilt after a restart.
export function browserVideo() {
  const pending = new Map(),
    compatible = new Set();
  async function prepare(path) {
    if (compatible.has(path)) return path;
    const target = path + ".preview.mp4";
    try {
      const file = await stat(target);
      if (file.isFile() && file.size > 0) return target;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const { stdout } = await exec(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type,codec_name,pix_fmt",
        "-of",
        "json",
        path,
      ],
      { timeout: 15000 },
    );
    const streams = JSON.parse(stdout).streams,
      video = streams.find((s) => s.codec_type === "video");
    if (
      video?.codec_name === "h264" &&
      ["yuv420p", "yuvj420p"].includes(video.pix_fmt) &&
      streams
        .filter((s) => s.codec_type === "audio")
        .every((s) => s.codec_name === "aac")
    ) {
      compatible.add(path);
      return path;
    }
    const tmp = target + "." + randomUUID() + ".mp4";
    try {
      await exec(
        "ffmpeg",
        [
          "-nostdin",
          "-v",
          "error",
          "-i",
          path,
          "-map",
          "0:v:0",
          "-map",
          "0:a:0?",
          "-vf",
          "scale=trunc(iw/2)*2:trunc(ih/2)*2",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "22",
          "-pix_fmt",
          "yuv420p",
          "-threads",
          "2",
          "-c:a",
          "aac",
          "-movflags",
          "+faststart",
          tmp,
        ],
        { timeout: 180000, maxBuffer: 65536 },
      );
      await chmod(tmp, 0o600);
      await rename(tmp, target);
      return target;
    } finally {
      await rm(tmp, { force: true });
    }
  }
  return (path) => {
    if (!pending.has(path))
      pending.set(
        path,
        prepare(path).finally(() => pending.delete(path)),
      );
    return pending.get(path);
  };
}
