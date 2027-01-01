"use strict";
// Display preferences are deliberately separate from the serialized flight.
const Cinema = (() => {
  const $ = (id) => document.getElementById(id);
  const defaults = () => ({
    ...Horizon.defaults,
    lighting: "flight",
    motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  const settings = defaults();
  const icons = {
    record: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    earth: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20M12 2q9 10 0 20",
    clean: "M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4M8 12h8",
    snapshot: "M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    expand: "M4 9V4h5M4 4l6 6m10-1V4h-5m5 0-6 6M4 15v5h5m-5 0 6-6m10 1v5h-5m5 0-6-6",
  };
  const icon = (k) =>
    '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" fill="none" aria-hidden="true"><path d="' +
    icons[k] +
    '"/></svg>';
  const button = (key, name) =>
    '<button type="button" data-film="' +
    key +
    '" aria-label="' +
    name +
    '" title="' +
    name +
    '">' +
    icon(key) +
    "<span>" +
    name +
    "</span></button>";
  const common =
    button("earth", "Earth") +
    button("clean", "Clean view") +
    button("snapshot", "Save frame") +
    button("record", "Record");
  const flags = {
    showClouds: "clouds",
    showGrid: "grid",
    showLabels: "labels",
    showStars: "stars",
    showScope: "scope",
  };
  let previousFocus;
  function expand(full) {
    document.body.classList.toggle("cinema", full);
    const btn = document.querySelector('[data-film="expand"]');
    if (!btn) return;
    const text = full ? "Exit" : "Expand";
    btn.setAttribute("aria-pressed", String(full));
    btn.title = text;
    btn.ariaLabel = text;
    btn.querySelector("span").textContent = text;
    if (full) {
      previousFocus = document.activeElement;
      btn.focus({ preventScroll: true });
    } else if (previousFocus) {
      previousFocus.focus({ preventScroll: true });
      previousFocus = null;
    }
  }
  function leave() {
    stopRecording();
    if (document.body.classList.contains("cinema")) expand(false);
  }
  function mission(result) {
    for (const [id, v] of result.summary.craft.entries()) {
      const el = $("portClip" + id);
      el.disabled = !v.attempt;
      el.title = v.attempt
        ? "Replay " + v.name + "’s last 12 seconds before " + (v.mode === "Docked" ? "latch" : "timeout")
        : "This flight never attempted capture";
    }
  }
  // Capture only the active canvas. No microphone, camera, screen capture or
  // external service is used. The video track is released on every exit path.
  let capture = null;
  function indicate(on) {
    for (const btn of document.querySelectorAll('[data-film="record"]')) {
      btn.setAttribute("aria-pressed", String(on));
      btn.querySelector("span").textContent = on ? "Stop" : "Record";
      btn.title = btn.ariaLabel = on ? "Stop and save recording" : "Record video";
    }
  }
  function stopRecording() {
    if (!capture) return;
    clearTimeout(capture.timeout);
    if (capture.recorder.state !== "inactive") capture.recorder.stop();
    capture = null;
    indicate(false);
  }
  function record(canvas, label, redraw) {
    if (capture) {
      stopRecording();
      return;
    }
    const info = $("filmNotice");
    let stream;
    const release = () => stream?.getTracks().forEach((track) => track.stop());
    function notice(message) {
      info.textContent = message;
      info.hidden = false;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => {
        info.hidden = true;
      }, 4200);
    }
    try {
      const type = ["video/webm;codecs=vp8", "video/webm", "video/mp4"].find((t) =>
        MediaRecorder.isTypeSupported(t),
      );
      if (!type || !canvas.captureStream) throw Error("Recording unavailable");
      stream = canvas.captureStream(30);
      const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6500000 }),
        chunks = [];
      let error = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onerror = () => {
        error = true;
        stopRecording();
        release();
        notice("Recording stopped. Try Save frame.");
      };
      recorder.onstop = () => {
        if (capture?.recorder === recorder) stopRecording();
        release();
        if (error) return;
        if (!chunks.length) {
          notice("No frames recorded. Play the flight first.");
          return;
        }
        const url = URL.createObjectURL(new Blob(chunks, { type })),
          a = document.createElement("a");
        a.download = "Tandem-" + label + (type.startsWith("video/mp4") ? ".mp4" : ".webm");
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 15000);
      };
      recorder.start(500);
      capture = { recorder, timeout: setTimeout(stopRecording, 90000) };
      indicate(true);
      redraw();
      notice("Recording the exterior view · Stop to save · 90 s limit");
    } catch {
      release();
      stopRecording();
      notice("This browser cannot record the canvas. Use Save frame.");
    }
  }
  let noticeTimer;
  function connect({ scene, practice, replayPort, now, freeze }) {
    $("filmbar").innerHTML =
      '<div class="clipBtns"><button id="portClip0">Port A</button><button id="portClip1">Port B</button></div>' +
      common +
      button("expand", "Expand");
    $("practicebar").innerHTML = common;
    indicate(false);
    $("portClip0").onclick = () => replayPort(0);
    $("portClip1").onclick = () => replayPort(1);
    const isTrainer = () => document.body.dataset.tab === "pilot";
    function update() {
      document.body.classList.toggle("cleanFrame", settings.clean);
      for (const el of document.querySelectorAll('[data-film="clean"]')) {
        el.setAttribute("aria-pressed", String(settings.clean));
        el.querySelector("span").textContent = settings.clean ? "Show HUD" : "Clean view";
        el.title = settings.clean ? "Show instruments" : "Hide instruments";
      }
      (isTrainer() ? practice : scene).paint();
    }
    function populate() {
      for (const key of ["lighting", "framing", "detail"]) $(key).value = settings[key];
      $("earthMotion").value = String(Number(settings.motion));
      for (const [field, prop] of Object.entries(flags)) $(field).checked = settings[prop];
    }
    for (const key of ["lighting", "framing", "detail"])
      $(key).onchange = () => {
        settings[key] = $(key).value;
        update();
      };
    $("earthMotion").onchange = () => {
      settings.motion = $("earthMotion").value === "1";
      update();
    };
    for (const [field, prop] of Object.entries(flags))
      $(field).onchange = () => {
        settings[prop] = $(field).checked;
        update();
      };
    $("resetFilm").onclick = () => {
      Object.assign(settings, defaults());
      populate();
      update();
    };
    $("doneFilm").onclick = $("closeFilm").onclick = () => $("filmSettings").close();
    function saveFrame() {
      const canvas = $(isTrainer() ? "exterior" : "view");
      const label = isTrainer() ? "trainer" : "flight-" + now() + "s";
      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.download = "Tandem-" + label + ".png";
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }, "image/png");
    }
    for (const el of document.querySelectorAll("[data-film]"))
      el.onclick = () => {
        const tool = el.dataset.film;
        if (tool === "earth") {
          freeze();
          populate();
          $("filmSettings").showModal();
        }
        if (tool === "expand") expand(!document.body.classList.contains("cinema"));
        if (tool === "clean") {
          settings.clean = !settings.clean;
          update();
        }
        if (tool === "snapshot") saveFrame();
        if (tool === "record")
          record(
            $(isTrainer() ? "exterior" : "view"),
            isTrainer() ? "practice" : "replay-" + now() + "s",
            update,
          );
      };
    $("view").addEventListener("manualcamera", () => ($("camera").value = "home"));
    $("exterior").addEventListener("manualcamera", () => ($("trainingView").value = "external"));
    document.addEventListener("keydown", (e) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") leave();
    });
    update();
  }
  return { settings, connect, mission, leave, stopRecording };
})();
