const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
const { plan, layout, tokens, prepare } = require("./score.js");
const scene = require("./scene.json");
const asText = (p, t) =>
  layout(p, t)
    .map((x) => x.text)
    .join("\n");
test("demo tags the cache edit and recovers both endpoints", () => {
  const p = plan(scene);
  assert.deepEqual(
    p.tracks
      .filter((x) => x.kind !== "keep")
      .map(({ kind, from, to }) => [kind, from, to]),
    [
      ["remove", 1, null],
      ["move", 2, 5],
      ["insert", null, 4],
    ],
  );
  assert.equal(asText(p, 0), scene.before);
  assert.equal(asText(p, 1), scene.after);
});
test("repeated unmatched text is never advertised as a unique move", () => {
  const p = plan({ ...scene, before: "A\nA\nB\nC\nD", after: "B\nC\nD\nA\nA" });
  assert.deepEqual(
    p.tracks.filter((t) => t.text === "A").map((t) => t.kind),
    ["remove", "remove", "insert", "insert"],
  );
});
test("CRLF, one final newline and two spaces per tab are normalized", () => {
  const p = plan({ ...scene, before: "a\r\n\tb\r\n", after: "b\n\n\nc\n" });
  assert.equal(asText(p, 0), "a\n  b");
  assert.equal(asText(p, 1), "b\n\n\nc");
  assert.throws(
    () => plan({ ...scene, before: "x\r\n\tz", after: "x\n  z\n" }),
    /No change/,
  );
});
test("tokens preserve quoted, unicode and markup text literally", () => {
  for (const line of [
    'if (x) return "#f0" // color',
    'const 商品 = "<script>"',
    "Z = 💡",
    "\`2*\${var}\`",
    "# one",
    "'quote",
    "",
    "",
    "    ",
  ]) {
    assert.equal(
      tokens(line)
        .map((v) => v[0])
        .join(""),
      line,
    );
  }
});
test("invalid scenes and out-of-range time fail early", () => {
  for (const change of [
    { before: " " },
    { title: "a\nb" },
    { file: "foo\u202Ejs" },
    { after: "a\n".repeat(13) },
    { seconds: 2.8 },
    { palette: "__proto__" },
    { extra: true },
    { title: null },
  ])
    assert.throws(() => plan({ ...scene, ...change }));
  for (const t of [-1, 2, NaN, Infinity])
    assert.throws(() => layout(plan(scene), t));
});
test("wide content fails preflight instead of clipping", () => {
  const stub = {
    getContext: () => ({ measureText: (s) => ({ width: s.length * 10 }) }),
  };
  assert.throws(
    () => prepare(stub, { ...scene, after: "x".repeat(100) }),
    /Code too wide/,
  );
  assert.throws(
    () => prepare(stub, { ...scene, title: "x".repeat(80) }),
    /title/,
  );
  assert.throws(
    () => prepare(stub, { ...scene, file: "x".repeat(80) }),
    /filename/,
  );
});
test("CLI refuses unsupported formats, positions and existing destinations", () => {
  for (const args of [
    ["x.gif", "0.2"],
    ["out.pdf"],
    ["movie.check"],
    ["x.png", "-1"],
    ["preview.png"],
  ]) {
    const out = spawnSync(
      process.execPath,
      [join(__dirname, "render.cjs"), "scene.json", ...args],
      { cwd: __dirname, encoding: "utf8" },
    );
    assert.equal(out.status, 2);
    assert.ok(out.stderr.length > 0);
  }
});
test("direct replacements have no empty hold and moves have distinct endpoints", () => {
  const p = plan({ ...scene, before: "oldOnly()", after: "newOnly()" });
  for (let i = 0; i <= 100; i++)
    assert(layout(p, i / 100).some((r) => r.alpha > 0.4));
  const reversed = plan({
    ...scene,
    before: "A\nB\nC\nD\nE",
    after: "D\nE\nC\nA\nB",
  });
  assert(
    reversed.tracks
      .filter((x) => x.kind === "move")
      .every((x) => x.from !== x.to),
  );
});

// Enumerate all matching subsequences. This oracle uses no DP.
function oracle(a, b) {
  let max = -1,
    cost = Infinity;
  function visit(i, j, n, d) {
    if (n > max || (n === max && d < cost)) {
      max = n;
      cost = d;
    }
    for (let x = i; x < a.length; x++)
      for (let y = j; y < b.length; y++) {
        if (a[x] === b[y]) visit(x + 1, y + 1, n + 1, d + Math.abs(x - y));
      }
  }
  visit(0, 0, 0, 0);
  return [max, cost];
}
test("3,782 ordered changes match exhaustive optimum and stay ordered between cuts", () => {
  const sequences = Array.from({ length: 62 }, (_, i) =>
    (i + 2).toString(2).slice(1).split(""),
  );
  let count = 0;
  for (const a of sequences)
    for (const b of sequences) {
      if (a === b) continue;
      const before = a.join("\n"),
        after = b.join("\n"),
        p = plan({ ...scene, before, after });
      const keeps = p.tracks.filter((x) => x.kind === "keep");
      assert.deepEqual(
        [keeps.length, keeps.reduce((n, x) => n + Math.abs(x.from - x.to), 0)],
        oracle(a, b),
      );
      assert.equal(asText(p, 0), before);
      assert.equal(asText(p, 1), after);
      for (let i = 0; i <= 50; i++) {
        const rows = layout(p, i / 50);
        for (let j = 1; j < rows.length; j++)
          assert(rows[j].y - rows[j - 1].y >= 1 - 1e-10);
      }
      count++;
    }
  assert.equal(count, 3782);
});
