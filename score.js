"use strict";
(function (root) {
  const palettes = {
    cobalt: ["#eeeef8", "#273fbb", "#2338a7", "#d5d8fc"],
    ember: ["#f9eddb", "#a43117", "#982714", "#f0c7a8"],
    pine: ["#e7f2e9", "#176653", "#115242", "#aedccc"],
  };
  const clamp = (t) => Math.max(0, Math.min(t, 1));
  function ease(t) {
    t = clamp(t);
    return t * t * t * (t * (6 * t - 15) + 10);
  }
  function clean(text, label, max) {
    if (typeof text !== "string" || !text.trim() || text.length > max)
      throw Error(label + " needs 1–" + max + " characters.");
    if (
      /[\p{Cc}\u202a-\u202e\u2066-\u2069\u200b\u200e\u200f\u2028\u2029]/u.test(
        text.replace(/\n/g, ""),
      )
    )
      throw Error("Unsupported control in " + label + ".");
    return text;
  }
  function split(src, key) {
    if (typeof src !== "string") throw Error(key + " must be code text.");
    const normalized = clean(
      src.replace(/\r\n?/g, "\n").replace(/\t/g, "  ").replace(/\n$/, ""),
      key,
      1600,
    );
    const rows = normalized.split("\n");
    if (rows.length > 12)
      throw Error(key + " exceeds 12 lines. Show a smaller change.");
    return rows;
  }
  // Optimize globally for the most common lines, then the least vertical travel.
  // A consistent order through the DP resolves any remaining ties.
  function anchors(a, b) {
    const dp = Array.from({ length: a.length + 1 }, () =>
      Array.from({ length: b.length + 1 }, () => ({ pairs: [], cost: 0 })),
    );
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = b.length - 1; j >= 0; j--) {
        const options = [dp[i + 1][j], dp[i][j + 1]];
        if (a[i] === b[j]) {
          const rest = dp[i + 1][j + 1];
          options.unshift({
            pairs: [[i, j], ...rest.pairs],
            cost: Math.abs(i - j) + rest.cost,
          });
        }
        dp[i][j] = options.sort(
          (x, y) => y.pairs.length - x.pairs.length || x.cost - y.cost,
        )[0];
      }
    return dp[0][0].pairs;
  }
  function plan(scene) {
    if (!scene || typeof scene !== "object" || Array.isArray(scene))
      throw Error("Expected a scene object.");
    const { before, after, title, file, palette, seconds } = scene;
    if (
      Object.keys(scene).some(
        (k) =>
          !["before", "after", "title", "file", "palette", "seconds"].includes(
            k,
          ),
      )
    )
      throw Error("Unknown scene field.");
    for (const [k, x] of [
      ["Title", title],
      ["File", file],
    ]) {
      if (clean(x, k, 80).includes("\n")) throw Error(k + " must be one line.");
    }
    if (typeof palette !== "string" || !Object.hasOwn(palettes, palette))
      throw Error("Palette must be cobalt, ember or pine.");
    if (!Number.isInteger(seconds) || seconds < 4 || seconds > 12)
      throw Error("Use 4–12 whole seconds.");
    const a = split(before, "Before"),
      b = split(after, "After");
    if (a.join("\n") === b.join("\n"))
      throw Error("No change after normalizing line endings and tabs.");
    const fixed = anchors(a, b),
      sources = new Set(fixed.map((p) => p[0])),
      targets = new Set(fixed.map((p) => p[1]));
    const tracks = fixed.map(([from, to]) => ({
      from,
      to,
      kind: "keep",
      text: a[from],
    }));
    a.forEach((text, from) => {
      if (sources.has(from)) return;
      const to = b.indexOf(text);
      if (
        text.trim() &&
        a.indexOf(text) === a.lastIndexOf(text) &&
        to >= 0 &&
        to !== from &&
        to === b.lastIndexOf(text) &&
        !targets.has(to)
      ) {
        tracks.push({ from, to, kind: "move", text });
        targets.add(to);
      } else tracks.push({ from, to: null, kind: "remove", text });
    });
    b.forEach((text, to) => {
      if (!targets.has(to))
        tracks.push({ from: null, to, kind: "insert", text });
    });
    return {
      title,
      file,
      seconds,
      palette,
      lines: Math.max(a.length, b.length),
      shift: fixed.some(([i, j]) => i !== j),
      tracks,
    };
  }

  function layout(p, time) {
    if (!Number.isFinite(time) || time < 0 || time > 1)
      throw Error("Time must be in [0,1].");
    const exit = ease((time - 0.23) / 0.15),
      glide = ease((time - 0.38) / 0.24),
      enter = ease((time - 0.62) / 0.15);
    const rows = [];
    for (const line of p.tracks) {
      const { text, kind, from, to } = line;
      if (kind === "keep") {
        rows.push({
          text,
          kind,
          y: from + (to - from) * glide,
          x: 0,
          alpha: 1,
          index: glide < 0.5 ? from : to,
        });
      } else {
        const old = time <= 0.5;
        if ((old && from === null) || (!old && to === null)) continue;
        // Without any gliding anchors there is no need for an empty stage.
        const alpha = p.shift
          ? old
            ? 1 - exit
            : enter
          : 0.42 + 0.58 * ease(Math.abs(time - 0.5) / 0.13);
        if (alpha > 0)
          rows.push({
            text,
            kind,
            y: old ? from : to,
            x: (1 - alpha) * (old ? 21 : -16),
            alpha,
            index: old ? from : to,
          });
      }
    }
    return rows.sort((x, y) => x.y - y.y);
  }
  const mono = '"Cascadia Mono",Consolas,"Liberation Mono",monospace';
  const sans = "Arial,sans-serif";
  function tokens(text) {
    // A small display lexer, never a parser or an evaluator.
    const rx =
      /(\/\/.*|#.*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b(?:const|let|async|await|return|if|else|new|function|class|def|for|of|in|while|export|import|from|throw|fn|pub|match|var|func|true|false|null|None|True|False)\b)|(\b[A-Za-z_$][\w$]*(?=\())|(\b\d+(?:\.\d+)?\b)/g;
    const out = [];
    let start = 0;
    for (const m of text.matchAll(rx)) {
      if (m.index > start) out.push([text.slice(start, m.index), "#f1f2f7"]);
      out.push([
        m[0],
        m[1]
          ? "#acb4c6"
          : m[2]
            ? "#b6e7ae"
            : m[3]
              ? "#c7affb"
              : m[4]
                ? "#91ceff"
                : "#ffd399",
      ]);
      start = m.index + m[0].length;
    }
    if (start < text.length) out.push([text.slice(start), "#f1f2f7"]);
    return out;
  }
  function fit(ctx, items, width, start, end, face) {
    for (let px = start; px >= end; px--) {
      ctx.font = px + "px " + face;
      if (
        items.every(
          (parts) =>
            parts.reduce((w, s) => w + ctx.measureText(s).width, 0) <= width,
        )
      )
        return px;
    }
    return null;
  }
  function prepare(canvas, scene) {
    const p = plan(scene),
      c = canvas.getContext("2d");
    const [paper, accent, dark, tint] = palettes[p.palette];
    const lineTokens = new Map(p.tracks.map((t) => [t.text, tokens(t.text)]));
    const height = Math.min(46, 328 / p.lines);
    const codeSize = fit(
      c,
      Array.from(lineTokens.values(), (parts) => parts.map((x) => x[0])),
      735,
      Math.min(31, Math.floor(height * 0.71)),
      18,
      mono,
    );
    const titleSize = fit(c, [[p.title]], 726, 56, 27, "Georgia, serif");
    if (!codeSize)
      throw Error("Code too wide at 18 px. Split the longest line.");
    if (!titleSize) throw Error("Shorten the title to fit.");
    if (!fit(c, [[p.file]], 426, 18, 18, mono))
      throw Error("Use a shorter filename.");
    const count = (kind) => p.tracks.filter((x) => x.kind === kind).length;
    const counts = {
      insert: count("insert"),
      remove: count("remove"),
      move: count("move"),
    };
    function box(x, y, w, h, r, color) {
      c.fillStyle = color;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    }
    function label(s, x, y, font, fill, align = "left") {
      c.fillStyle = fill;
      c.font = font;
      c.textAlign = align;
      c.textBaseline = "middle";
      c.fillText(s, x, y);
    }
    function paint(t) {
      const rows = layout(p, t);
      c.save();
      c.scale(canvas.width / 1080, canvas.height / 675);
      box(0, 0, 1080, 675, 0, paper);
      const beat = t < 0.23 ? 0 : t < 0.77 ? 1 : 2;
      const head = beat === 0 ? "Before" : beat === 2 ? "After" : "Refactor";
      // Three linked rings rotate with the playhead.
      c.save();
      c.translate(86, 58);
      c.rotate((t * Math.PI * 2) / 3);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.ellipse(0, -6, 7, 15, 0, 0, 2 * Math.PI);
        c.strokeStyle = dark;
        c.lineWidth = 3;
        c.stroke();
        c.rotate((Math.PI * 2) / 3);
      }
      c.restore();
      label("PATCHWALTZ", 122, 59, "bold 18px " + mono, dark);
      label(p.title, 64, 125, titleSize + "px Georgia,serif", "#171b2e");
      label(
        "0" + (beat + 1) + " / 03",
        1016,
        65,
        "18px " + mono,
        dark,
        "right",
      );
      label(head, 1016, 119, "bold 34px " + sans, accent, "right");
      box(71, 183, 950, 421, 22, tint);
      box(64, 174, 950, 421, 22, "#171b2a");
      box(64, 234, 950, 1, 0, "#393f50");
      label(p.file, 95, 205, "18px " + mono, "#eceef6");
      label(
        "−" +
          counts.remove +
          "   +" +
          counts.insert +
          "   " +
          counts.move +
          " moved",
        982,
        205,
        "18px " + mono,
        "#c1c9dd",
        "right",
      );
      const y0 = 414 - ((p.lines - 1) * height) / 2;
      for (const r of rows) {
        const y = y0 + height * r.y;
        c.save();
        c.beginPath();
        c.rect(65, 236, 948, 346 + 10);
        c.clip();
        c.globalAlpha = r.alpha;
        const hue = { remove: "#ff9f98", insert: "#8feaaf", move: "#ffd178" }[
          r.kind
        ];
        if (hue) {
          box(
            78,
            y - height * 0.48,
            922,
            height * 0.96,
            6,
            { remove: "#432b37", insert: "#1b3b36", move: "#3d352c" }[r.kind],
          );
          box(78, y - height * 0.39, 4, height * 0.78, 2, hue);
          label(
            r.kind === "remove" ? "−" : r.kind === "insert" ? "+" : "↕",
            104,
            y,
            "bold 22px " + mono,
            hue,
            "center",
          );
        }
        if ((!p.shift || t < 0.38 || t > 0.62) && r.x >= -2)
          label(
            String(r.index + 1),
            144,
            y,
            "17px " + mono,
            "#a5acbf",
            "right",
          );
        let x = 170 + r.x;
        for (const [s, color] of lineTokens.get(r.text)) {
          label(s, x, y, codeSize + "px " + mono, color);
          x += c.measureText(s).width;
        }
        if (r.kind === "move") {
          const m = p.tracks.find(
            (l) => l.kind === "move" && l.text === r.text,
          );
          label(
            t <= 0.5 ? "→ " + (m.to + 1) : "← " + (m.from + 1),
            982,
            y,
            "17px " + mono,
            hue,
            "right",
          );
        }
        c.restore();
      }
      const sub =
        t < 0.23
          ? "Before"
          : t < 0.38
            ? "Lift"
            : t < 0.62
              ? p.shift
                ? "Shift"
                : "Switch"
              : t < 0.77
                ? "Settle"
                : "After";
      label(sub, 66, 637, "bold 18px " + mono, dark);
      for (let i = 0; i < 3; i++) {
        let x = 191 + 235 * i;
        box(x, 633, 222, 7, 4, tint);
        const a = [0, 0.23, 0.77, 1],
          v = clamp((t - a[i]) / (a[i + 1] - a[i]));
        if (v) box(x, 633, Math.max(1, 222 * v), 7, 4, accent);
      }
      label(
        (t * p.seconds).toFixed(2) + " s",
        1015,
        637,
        "18px " + mono,
        dark,
        "right",
      );
      c.restore();
    }
    return { paint, seconds: p.seconds, counts, codeSize, tracks: p.tracks };
  }
  const api = { plan, anchors, layout, tokens, prepare };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PatchWaltz = api;
})(globalThis);
