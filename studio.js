"use strict";
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector("canvas");
const fields = ["title", "file", "seconds", "palette", "before", "after"];
let clip = null,
  frame = 0,
  t0 = 0,
  position = 0;
function read() {
  return Object.fromEntries(
    fields.map((k) => [k, k === "seconds" ? Number($(k).value) : $(k).value]),
  );
}
function seek(t) {
  if (!clip) return;
  position = t;
  clip.paint(t);
  $("seek").value = Math.round(t * 1000);
  $("clock").value =
    (t * clip.seconds).toFixed(2) + " / " + clip.seconds.toFixed(2) + "s";
}
function pause() {
  cancelAnimationFrame(frame);
  frame = 0;
  $("play").textContent = "Play";
}
function tick(now) {
  let t = Math.min(1, Math.max(0, (now - t0) / 1000 / clip.seconds));
  seek(t);
  if (t === 1) pause();
  else frame = requestAnimationFrame(tick);
}
function update() {
  pause();
  $("message").textContent = "";
  $("edits").replaceChildren();
  try {
    clip = PatchWaltz.prepare(canvas, read());
    $("fit").textContent = clip.codeSize + " px · " + clip.seconds + " s";
    for (const tr of clip.tracks) {
      if (tr.kind === "keep") continue;
      const el = document.createElement("span");
      el.className = "item " + tr.kind;
      el.textContent =
        tr.kind === "remove"
          ? "− Old " + (tr.from + 1)
          : tr.kind === "insert"
            ? "+ New " + (tr.to + 1)
            : "Move " + (tr.from + 1) + " → " + (tr.to + 1);
      $("edits").append(el);
    }
    seek(position);
  } catch (e) {
    clip = null;
    $("message").textContent = e.message;
    $("fit").textContent = "";
    $("clock").value = "Paused";
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
  }
  for (const k of ["play", "seek", "still", "save"]) $(k).disabled = !clip;
}
function download(name, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$("play").onclick = () => {
  if (frame) return pause();
  if (position === 1) seek(0);
  t0 = performance.now() - position * clip.seconds * 1000;
  $("play").textContent = "Pause";
  frame = requestAnimationFrame(tick);
};
$("seek").oninput = () => {
  pause();
  seek(Number($("seek").value) / 1000);
};
$("swap").onclick = () => {
  [$("before").value, $("after").value] = [$("after").value, $("before").value];
  position = 1 - position;
  update();
};
$("still").onclick = () => {
  pause();
  canvas.toBlob((blob) => download("patch.png", blob));
};
$("save").onclick = () =>
  download(
    "patch.json",
    new Blob([JSON.stringify(read(), null, 2) + "\n"], {
      type: "application/json",
    }),
  );
$("open").onclick = () => $("upload").click();
$("upload").onchange = async (e) => {
  pause();
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  try {
    if (file.size > 65536) throw Error("File exceeds 64 KiB.");
    const doc = JSON.parse(await file.text());
    PatchWaltz.prepare(canvas, doc);
    for (const k of fields) $(k).value = doc[k];
    position = 0;
    update();
  } catch {
    $("message").textContent =
      "Cannot open this scene. Check the JSON, line count and text width. Your previous scene is unchanged.";
  }
};
for (const k of fields) $(k).oninput = update;
update();
