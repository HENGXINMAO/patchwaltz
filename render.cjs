#!/usr/bin/env node
"use strict";
const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { spawnSync } = require("node:child_process");
const usage =
  "node render.cjs scene.json <check|film.gif|film.mp4|still.png> [PNG position 0..1]";
function encode(args, dir) {
  const r = spawnSync(
    process.env.FFMPEG || "ffmpeg",
    ["-nostdin", "-hide_banner", "-loglevel", "error", "-n", ...args],
    { cwd: dir, encoding: "utf8" },
  );
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw Error("FFmpeg failed: " + (r.stderr || r.signal || r.status));
}
async function run([source, dest, position, ...rest]) {
  if (source === "--help") {
    console.log(usage);
    return;
  }
  const mode = dest === "check" ? "check" : path.extname(dest || "").slice(1);
  if (
    !source ||
    (mode === "check" && dest !== "check") ||
    !["png", "gif", "mp4", "check"].includes(mode) ||
    rest.length ||
    (position !== undefined &&
      (mode !== "png" ||
        !position.trim() ||
        !(Number(position) >= 0 && Number(position) <= 1)))
  )
    throw Error(usage);
  if (mode !== "check" && fs.existsSync(dest))
    throw Error("Choose a new output filename.");
  if (fs.statSync(source).size > 65536)
    throw Error("Scene is larger than 64 KiB.");
  let scene;
  try {
    scene = JSON.parse(fs.readFileSync(source, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw Error("Invalid scene JSON.");
  }
  require("./score.js").plan(scene);
  const fps = mode === "gif" ? 20 : mode === "mp4" ? 30 : 0;
  const count = fps ? scene.seconds * fps : 1;
  const width = mode === "gif" ? 960 : 1440;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "patchwaltz-"));
  let browser;
  try {
    const { chromium } = require("playwright-core");
    browser = await chromium.launch({
      channel: process.env.PATCHWALTZ_BROWSER || "msedge",
      headless: true,
    });
    const page = await browser.newPage({ offline: true });
    await page.addScriptTag({ path: path.join(__dirname, "score.js") });
    const audit = await page.evaluate(
      ({ width, scene }) => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = (width * 5) / 8;
        const clip = PatchWaltz.prepare(canvas, scene);
        window.frame = (t) => {
          clip.paint(t);
          return canvas.toDataURL().split(",")[1];
        };
        return {
          counts: clip.counts,
          codeSize: clip.codeSize,
          tracks: clip.tracks.map(({ kind, from, to }) => ({
            kind,
            from: from === null ? null : from + 1,
            to: to === null ? null : to + 1,
          })),
        };
      },
      { width, scene },
    );
    if (mode === "check") {
      console.log(JSON.stringify(audit));
      return;
    }
    for (let i = 0; i < count; i++) {
      const t = fps ? i / (count - 1) : Number(position ?? 1);
      const b64 = await page.evaluate((t) => window.frame(t), t);
      fs.writeFileSync(
        path.join(dir, String(i).padStart(4, "0") + ".png"),
        Buffer.from(b64, "base64"),
      );
    }
    const frames = ["-framerate", String(fps), "-i", "%04d.png"];
    if (mode === "mp4")
      encode(
        [
          ...frames,
          "-an",
          "-c:v",
          "libx264",
          "-crf",
          "16",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
          "clip.mp4",
        ],
        dir,
      );
    if (mode === "gif") {
      encode(
        [
          ...frames,
          "-vf",
          "palettegen=max_colors=192",
          "-frames:v",
          "1",
          "palette.png",
        ],
        dir,
      );
      encode(
        [
          ...frames,
          "-i",
          "palette.png",
          "-filter_complex",
          "[0:v][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
          "-loop",
          "0",
          "clip.gif",
        ],
        dir,
      );
    }
    fs.copyFileSync(
      path.join(dir, mode === "png" ? "0000.png" : "clip." + mode),
      dest,
      fs.constants.COPYFILE_EXCL,
    );
    console.log(
      JSON.stringify({
        format: mode,
        width,
        height: (width * 5) / 8,
        count,
        fps,
        counts: audit.counts,
      }),
    );
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      for (const name of fs.readdirSync(dir)) {
        if (/^(?:\d{4}\.png|palette\.png|clip\.(mp4|gif))$/.test(name))
          fs.unlinkSync(path.join(dir, name));
      }
      fs.rmdirSync(dir);
    }
  }
}
run(process.argv.slice(2)).catch((err) => {
  console.error(err.message);
  process.exitCode = 2;
});
