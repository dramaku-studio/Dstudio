import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { importImage } from "../image-import.mjs";
import { createLocalConsole } from "../server.mjs";
import { randomBytes } from "node:crypto";
const exec = promisify(execFile),
  png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVXsAAAAASUVORK5CYII=",
    "base64",
  );
test("common image formats normalize locally and arbitrary signatures never reach FFmpeg", async () => {
  const root = await mkdtemp(join(tmpdir(), "aragi-image-test-"));
  try {
    const source = join(root, "source.png");
    await writeFile(source, png);
    assert.equal((await importImage(png, "source.png")).converted, false);
    for (const ext of ["bmp", "tiff", "gif"]) {
      const path = join(root, "source." + ext);
      await exec("ffmpeg", [
        "-v",
        "error",
        "-i",
        source,
        "-frames:v",
        "1",
        "-threads",
        "1",
        path,
      ]);
      const result = await importImage(await readFile(path), "source." + ext);
      assert.equal(result.converted, true);
      assert.equal(result.name, "source.png");
      assert.equal(result.bytes.subarray(1, 4).toString(), "PNG");
    }
    let calls = 0;
    await assert.rejects(
      importImage(Buffer.from("<svg>unsafe-url-file</svg>"), "file.svg", {
        execImpl: async () => {
          calls++;
        },
      }),
      { code: "IMAGE_FORMAT_UNSUPPORTED" },
    );
    assert.equal(calls, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("image import route requires authenticated CSRF and stores decoded local assets without provider calls", async () => {
  const root = await mkdtemp(join(tmpdir(), "aragi-image-http-"));
  let calls = 0;
  const forbidden = async () => {
    calls++;
    throw Error("Forbidden provider");
  };
  const app = createLocalConsole({
    port: 49000 + Math.floor(Math.random() * 5000),
    adminToken: "local-image-test-admin-fixture",
    vaultKey: randomBytes(32).toString("base64"),
    vaultFile: join(root, "vault"),
    liveFetchImpl: forbidden,
    aiideVideoFetchImpl: forbidden,
    keyTestFetchImpl: forbidden,
  });
  try {
    await app.listen();
    const base = "http://127.0.0.1:" + app.server.address().port;
    assert.equal(
      (
        await fetch(base + "/api/image-studio/import", {
          method: "POST",
          headers: { origin: base },
          body: png,
        })
      ).status,
      401,
    );
    const login = await fetch(base + "/api/login", {
        method: "POST",
        headers: { origin: base, "content-type": "application/json" },
        body: JSON.stringify({ token: "local-image-test-admin-fixture" }),
      }),
      session = await login.json(),
      cookie = login.headers.get("set-cookie").split(";")[0];
    assert.equal(
      (
        await fetch(base + "/api/image-studio/import", {
          method: "POST",
          headers: {
            cookie,
            origin: base,
            "content-type": "application/octet-stream",
          },
          body: png,
        })
      ).status,
      403,
    );
    const response = await fetch(base + "/api/image-studio/import", {
        method: "POST",
        headers: {
          cookie,
          origin: base,
          "content-type": "application/octet-stream",
          "x-dramasaku-csrf": session.csrf,
          "x-asset-name": "image.png",
        },
        body: png,
      }),
      body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.asset.kind, "image");
    assert.equal(body.asset.inspected, true);
    assert.equal(calls, 0);
  } finally {
    await new Promise((r) => app.server.close(r));
    await rm(root, { recursive: true, force: true });
  }
});
