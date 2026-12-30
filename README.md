# PatchWaltz · 补丁圆舞曲

**Turn a code change into a six-second film for your README.** Two snippets go in. A line lifts out, the remaining code slides into place, and the change lands. Scrub it in the browser or let a coding agent render a GIF or MP4 one frame at a time.

[Watch the MP4](https://github.com/HENGXINMAO/patchwaltz/raw/refs/heads/main/demo.mp4) · [Scene JSON](scene.json) · [Agent skill](SKILL.md) · [中文说明](#中文说明)

![In lookup.js the expensive parse moves from line 3 to line 6, after the cache check](demo.gif)

Watch the amber row. Moving `parse(text)` below the cache check lets a cache hit return without parsing. Follow the old and new line numbers in the right margin. Red marks removals, green marks additions. The snippets illustrate a refactor and are never executed.

## Try the editor

Download the repository and open **[index.html](index.html)** from the extracted directory in a recent desktop browser. Keep the adjacent scripts with it. No server, sign-in or API key is needed.

1. Replace **Before** and **After** with one small edit. Pick a headline, display filename, duration and palette.
2. Press **Play** or drag the timeline. Use **Swap sides** to review the reverse transition.
3. Download a PNG of the current frame or save the scene as JSON. The editor previews the animation. The CLI encodes video files.

## Render from a terminal

Use Node.js 22+, pnpm, a Chromium browser and FFmpeg with the PNG, GIF, palettegen, paletteuse and libx264 components. The default browser channel is Microsoft Edge. Set `PATCHWALTZ_BROWSER=chrome` to use installed Chrome. Put FFmpeg on PATH or set `FFMPEG` to its absolute executable path.

```sh
git clone https://github.com/HENGXINMAO/patchwaltz.git
cd patchwaltz
pnpm install --frozen-lockfile --ignore-scripts
node --test score.test.cjs
node render.cjs scene.json check
node render.cjs scene.json change.gif
node render.cjs scene.json change.mp4
node render.cjs scene.json cover.png 0.85
```

| Output | Size | Behavior |
| --- | --- | --- |
| `check` | JSON on stdout | Checks text fit in the selected browser and prints one-based line mappings without snippet text |
| `.gif` | 960 × 600 | 20 fps, loops, two-pass palette |
| `.mp4` | 1440 × 900 | 30 fps, silent H.264, yuv420p |
| `.png` | 1440 × 900 | Position between 0 and 1 inclusive, defaults to the last frame |

The sample should report **one deletion, one insertion and one move**. Frame 0 is the original snippet. The last frame is the edited one. For the six-second sample, the GIF contains 120 frames and the MP4 contains 180. The CLI prints a short JSON summary, refuses to overwrite an existing output and exits 2 on failure. Frame times come from frame indices, independent of how fast the machine renders. Browser fonts and encoder versions can change the pixels.

### Brief a coding agent

Give the agent [SKILL.md](SKILL.md) along with this repository and an approved public change. For example:

> Explain the cache refactor in a six-second README demo. Use the original comments and the smallest useful context. Check the line mapping first. Export the GIF, the final still and an MP4.

The skill is a set of instructions for your agent. PatchWaltz does no model inference and needs no network after setup. The CLI launches a fresh headless browser with offline networking. Keep sensitive snippets private. Saved scenes contain both inputs, movies show the code, and intermediate PNGs are written to a temporary directory during export.

## Scene contract

Use [scene.json](scene.json) as a starting point. Every field is required. The file is UTF-8 JSON, up to 64 KiB.

- `title` and `file` are single-line display strings, up to 80 UTF-16 units each, subject to actual measured width.
- `before` and `after` contain up to 12 lines and 1,600 UTF-16 units per side after normalization. CRLF and CR become LF, one final newline is ignored, and tabs expand to two spaces. Empty, unchanged or overly wide snippets fail preflight.
- `palette` accepts `cobalt`, `ember` or `pine`. Set `seconds` to a whole number from 4 through 12.

## Why lines stay in order

First, dynamic programming selects a longest common subsequence of exact lines. Among equally long choices, it minimizes total vertical travel. These anchor lines keep their relative order. Moving every anchor with the same easing curve preserves their spacing throughout the transition.

An unmatched line earns an amber move marker only when its nonblank text appears exactly once on each side at different positions. Other unmatched rows leave or enter individually. When no anchor needs to slide, a short switch replaces the gap between the two versions.

The test suite compares **3,782 ordered snippet pairs** containing up to five lines over a two-symbol alphabet against exhaustive subsequence enumeration. It checks both endpoints and the vertical separation of visible rows at 51 times per pair. Further tests cover normalization, duplicates, text fit, direct replacements, unsupported options and output protection.

### Limits

This is a line-based visual explanation. It cannot infer semantic equivalence, resolve a rename, parse a unified diff, or verify that the edit is correct. Color highlighting is heuristic. Use short left-to-right snippets and check uncommon glyphs on the rendering machine. An interrupted render can leave temporary frame files. Movies contain no audio.

## 中文说明

Patch 是代码补丁，Waltz 是圆舞曲。删去旧行、移动保留行、落下新行，三拍讲清一次改动。解压后打开 `index.html` 就能编辑和预览，保存 JSON 后可用命令行导出动图或视频。适用于 README、版本更新和代码评审。只展示文本，不运行输入的程序。

## Origins

The coding-agent workflow and frame-by-frame Canvas export were inspired by [Cinetic Studio 3.1 at 07e41b2](https://github.com/Leonxlnx/cinetic/tree/07e41b240ad41e3831732b2257e491882b6c4ef3) ([MIT](https://github.com/Leonxlnx/cinetic/blob/07e41b240ad41e3831732b2257e491882b6c4ef3/LICENSE)). PatchWaltz independently implements the short-code animation workflow with original matching, choreography, typography, graphics and fixtures. It does not include Cinetic code, assets, plugins or audio tools. The projects are unaffiliated.

The CLI uses [Playwright](https://playwright.dev/docs/browsers) and an independently installed [FFmpeg](https://ffmpeg.org/). No browser, font or encoder binaries are bundled.

[MIT](LICENSE) © 2026 HENGXINMAO.
