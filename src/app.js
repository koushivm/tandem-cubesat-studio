"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const all = (s) => [...document.querySelectorAll(s)];
  const X = Experiment,
    T = Tandem;
  const glyphs = {
    left: "M20 12H4m7-7-7 7 7 7",
    right: "M4 12h16m-7-7 7 7-7 7",
    star: "M12 2.6l3 6.2 6.9 1-5 4.8 1.2 6.8-6.1-3.2-6.1 3.2 1.2-6.8-5-4.8 6.9-1z",
    list: "M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1",
    panel: "M3 4h18v16H3zM9 4v16",
    save: "M3 3h14l4 4v14H3zM8 3v6h8V3M8 21v-7h8v7",
    edit: "m3 21 5-1L21 7l-4-4L4 16zM14 6l4 4",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6",
    trash: "M3 6h18M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7",
    more: "M4 12h.3m7.7 0h.3m7.7 0h.3",

    orbit: "M19 12a7 7 0 1 0-7 7M3 18Q0 13 11 7T22 6Q24 10 12 16T3 18M21 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0",
    code: "m7 6-5 6 5 6m10-12 5 6-5 6M14 3l-4 18",
    fleet: "M10 3h4v4h-4zM2 16h4v4H2zM18 16h4v4h-4zM5 14l4-6m6 0 4 6M8 18h8",
    compare: "M4 5h6v14H4zM14 5h6v14h-6z",
    book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14",
    pilot: "M12 2v6m0 8v6M2 12h6m8 0h6M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
    globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20M12 2q9 10 0 20",
    pulse: "M4 4h16v16H4zM4 12h4l2-5 4 10 2-5h4",
    grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    archive: "M3 6h7l2 2h9v12H3zM3 10h18",
    deck: "M2 12h5l3-8 4 16 3-8h5",
    sliders: "M4 6h7m4 0h5M4 18h3m4 0h9M4 12h11m4 0h1M11 4v4h4V4zM7 16v4h4v-4zM15 10v4h4v-4z",
    bars: "M4 19v-6m5 6V5m6 14V9m5 10V3",
    report: "M5 3h10l4 4v14H5zM9 11h6M9 15h6M14 3v5h5",
    up: "M12 16V3M6 9l6-6 6 6M4 15v5h16v-5",
    down: "M12 3v13M6 10l6 6 6-6M4 16v4h16v-4",
    help: "M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12 12 14M12 17v.1",
    minus: "M5 12h14",
    plus: "M5 12h14M12 5v14",
    paths: "M2 17Q5 3 22 7M3 20Q10 6 20 11",
    home: "M3 10a9 9 0 1 1 2 8M3 4v6h6",
    play: "M6 4l13 8-13 8z",
    pause: "M7 4h3v16H7zM14 4h3v16h-3z",
    back: "M5 5v14m14-13L8 12l11 6z",
    next: "M19 5v14M5 6l11 6-11 6z",
    close: "M6 6l12 12M18 6 6 18",
  };
  const icon = (k) =>
    '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" fill="' +
    (["play", "pause"].includes(k) ? "currentColor" : "none") +
    '"><path d="' +
    glyphs[k] +
    '"/></svg>';
  for (const b of all("[data-icon]")) {
    b.insertAdjacentHTML("afterbegin", icon(b.dataset.icon));
    if (b.ariaLabel) b.title = b.ariaLabel;
  }
  const scene = Scene.create($("view"), Cinema.settings);
  const tone = (i) => (i ? "amber" : "ice");
  const who = (name) => (name === "Aster" ? "ice" : name === "Nova" ? "amber" : "muted");
  const clock = (t) => [Math.floor(t / 60), t % 60].map((n) => String(n).padStart(2, "0")).join(":");
  const metric = (name, v, u = "") =>
    '<div class="metric"><span>' + name + "</span><strong>" + v + "</strong><small>" + u + "</small></div>";
  const unit = (v, n, u) => v.toFixed(n) + " " + u;
  const option = (v, name) => '<option value="' + v + '">' + name + "</option>";
  const note = (message) => {
    $("error").hidden = !message;
    $("error").textContent = message;
  };
  const active = () => document.body.dataset.tab;
  let result,
    t = 0,
    playing = false,
    last,
    raf,
    elapsed = 0,
    scenario;
  function switchTo(tab) {
    pause();
    Cinema.leave();
    elapsed = 0;
    stopAt = null;
    document.body.dataset.tab = tab;
    for (const el of all(".tab")) el.hidden = el.id !== tab;
    for (const el of all("button[data-tab]")) {
      el.classList.toggle("active", el.dataset.tab === tab);
      if (el.dataset.tab === tab) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    }
    desk.tab(tab);
    studio.tab(tab);
    operations.tab(tab);
    workspace.tab(tab);
    if (tab === "deck") render(t);
    if (tab === "review") plot();
    window.scrollTo(0, 0);
  }
  all("[data-tab],[data-go]").forEach((b) => (b.onclick = () => switchTo(b.dataset.tab || b.dataset.go)));
  $("help").onclick = () => {
    studio.freeze();
    $("guide").showModal();
  };
  $("dismiss").onclick = () => $("guide").close();
  const phaseColors = {
    Deploy: "#68c5ea",
    Survey: "#74dcb4",
    Return: "#7395ed",
    Hold: "#f7d587",
    Approach: "#f7a459",
    Capture: "#ff8757",
    Settling: "#b394ff",
    Retreat: "#ee8186",
    Parked: "#d4a4db",
    Uncontrolled: "#e3535a",
    Docked: "#7b8b9e",
  };
  function lanes() {
    let seen = new Set();
    $("lanes").innerHTML = T.vehicles
      .map((name, id) => {
        let seg = "",
          prev = "",
          start = 0;
        const history = result.history;
        for (let i = 0; i <= history.length; i++) {
          const mode = history[i]?.craft[id].mode;
          if (mode === prev) continue;
          if (prev) seg += '<i style="flex:' + (i - start) + ";background:" + phaseColors[prev] + '"></i>';
          if (mode) seen.add(mode);
          prev = mode;
          start = i;
        }
        return '<div aria-label="' + name + ' phases">' + seg + "</div>";
      })
      .join("");
    $("phases").innerHTML = Object.keys(phaseColors)
      .filter((k) => seen.has(k))
      .map((k) => '<span><i style="background:' + phaseColors[k] + '"></i>' + k + "</span>")
      .join("");
  }
  function events(list) {
    return list
      .map(
        (e) =>
          '<button data-at="' +
          e.t +
          '"><time>' +
          clock(e.t) +
          '</time><b class="' +
          who(e.who) +
          '">' +
          e.who +
          '</b><span class="' +
          e.kind +
          '">' +
          e.text +
          "</span></button>",
      )
      .join("");
  }
  function playLabel() {
    $("play").innerHTML = icon(playing ? "pause" : "play");
    $("play").title = $("play").ariaLabel = playing ? "Pause" : "Play";
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    playLabel();
  }
  function jump(when) {
    pause();
    stopAt = null;
    elapsed = 0;
    render(when);
  }
  function inspect(when) {
    stopAt = null;
    elapsed = 0;
    t = when;
    switchTo("deck");
  }
  let lastPaint = 0,
    stopAt = null;
  function tick(now) {
    if (!playing) return;
    elapsed += (Math.max(0, Math.min(250, now - last)) / 1000) * Number($("rate").value);
    last = now;
    const end = stopAt ?? result.summary.duration;
    if (t + elapsed >= end) {
      render(end);
      stopAt = null;
      elapsed = 0;
      pause();
      return;
    }
    const amount = Math.floor(elapsed);
    if (amount) {
      elapsed -= amount;
      render(t + amount, elapsed);
      lastPaint = now;
    } else if (now - lastPaint >= 1000 / 50) {
      scene.paint(result, t, elapsed);
      lastPaint = now;
    }
    raf = requestAnimationFrame(tick);
  }
  $("play").onclick = () => {
    if (playing) return pause();
    if (t >= result.summary.duration) {
      render(0);
      elapsed = 0;
    }
    playing = true;
    playLabel();
    last = performance.now();
    lastPaint = last;
    raf = requestAnimationFrame(tick);
  };
  $("dockReplay").onclick = () => {
    const finalLeg = result.events.find((e) => e.text === "Approach");
    const abort = result.events.find((e) => e.kind === "bad");
    const when = finalLeg
      ? finalLeg.t + Math.floor(0.33 * result.plan.final)
      : (abort?.t ?? result.summary.duration) - 35;
    $("rate").value = "5";
    $("camera").value = "home";
    scene.reset();
    jump(Math.max(0, Math.min(when, result.summary.duration - 1)));
    $("play").click();
  };
  function replayPort(id) {
    const craft = result.summary.craft[id];
    if (!craft.attempt) return;
    const end = craft.attempt.t;
    scene.reset();
    $("camera").value = "home";
    $("rate").value = "1";
    jump(Math.max(0, end - 12));
    stopAt = Math.min(end + 1, result.summary.duration);
    $("play").click();
  }
  $("seek").oninput = (e) => jump(+e.target.value);
  for (const b of all("[data-jump]"))
    b.onclick = () => {
      const times = result.events.map((e) => e.t);
      const cmd = b.dataset.jump;
      jump(
        cmd === "back"
          ? times.filter((v) => v < t).at(-1) || 0
          : cmd === "next"
            ? (times.find((v) => v > t) ?? result.summary.duration)
            : 0,
      );
    };
  for (const list of all(".events"))
    list.onclick = (e) => {
      const row = e.target.closest("[data-at]");
      if (row) inspect(+row.dataset.at);
    };
  document.addEventListener("keydown", (e) => {
    if (
      active() !== "deck" ||
      document.querySelector("dialog[open]") ||
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target.closest("select,input,button")
    )
      return;
    if (!["Space", "ArrowRight", "ArrowLeft"].includes(e.code)) return;
    e.preventDefault();
    if (e.code === "Space") $("play").click();
    else jump(t + (e.code === "ArrowLeft" ? -1 : 1));
  });
  $("camera").onchange = (e) => scene.control(e.target.value);
  all("[data-view]").forEach(
    (b) =>
      (b.onclick = () => {
        const v = b.dataset.view;
        if (v === "home") $("camera").value = "home";
        if (v === "paths") b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
        scene.control(v);
      }),
  );
  const readout = (label, val) => '<div class="num"><small>' + label + "</small>" + val + "</div>";
  function render(when, fraction = 0) {
    t = Dynamics.clamp(when, 0, result.summary.duration);
    const f = result.history[t],
      p = result.plan;
    $("seek").value = t;
    $("time").textContent = "T+" + clock(t);
    $("sun").textContent = f.light ? "☼ Sunlit" : "◐ Eclipse";
    $("collection").textContent = f.collecting
      ? "● Stereo active"
      : f.science >= p.dwell
        ? "Survey complete"
        : "Stereo idle";
    const locks = f.craft.filter((v) => v.mode === "Docked").length;
    if (locks === 2) $("collection").textContent = "Both ports locked · 2/2";
    else if (locks === 1)
      $("collection").textContent = (f.craft[0].mode === "Docked" ? "Aster" : "Nova") + " locked · 1/2";
    else if (f.craft.some((v) => v.mode === "Settling"))
      $("collection").textContent = "Checking capture dwell";
    else if (f.craft.some((v) => v.mode === "Approach" || v.mode === "Capture"))
      $("collection").textContent = "Final approach";
    $("collection").className = f.collecting || locks > 0 ? "good" : "";
    $("liveMetrics").innerHTML =
      metric("Baseline", f.separation.toFixed(2), "m") +
      metric("Observation", f.science, "/ " + p.dwell + " s");
    $("deputies").innerHTML = f.craft
      .map(
        (v, i) =>
          '<div class="deputy ' +
          tone(i) +
          '"><div class="row"><h3>' +
          T.vehicles[i] +
          '</h3><small>2U</small><span class="phase">' +
          v.mode +
          '</span></div><div class="readouts">' +
          readout("Port range", unit(v.portRange, 3, "m")) +
          readout("Speed", unit(v.speed, 3, "m/s")) +
          readout("Δv used", unit(v.dv, 3, "m/s")) +
          '</div><div class="battery ' +
          (v.charge <= p.reserve ? "bad" : "") +
          '"><span>Battery</span><div class="meter"><i style="width:' +
          v.charge +
          '%"></i></div>' +
          v.charge.toFixed(1) +
          "%</div></div>",
      )
      .join("");
    const current = result.events.filter((e) => e.t <= t);
    if ($("log").dataset.rows !== String(current.length)) {
      $("log").innerHTML = events(current.reverse());
      $("log").dataset.rows = current.length;
      $("log").scrollTop = 0;
    }
    studio.frame(t);
    scene.paint(result, t, fraction);
  }
  // Inputs are generated from the same field definitions used by the simulator.
  const specs = [
    ["01", "Orbit & geometry", 0, 4],
    ["02", "Recovery sequence", 4, 7],
    ["03", "Vehicle & power", 7, 13],
    ["04", "Uncertainty & faults", 13, 17],
    ["05", "Formation & capture", 17, 23],
    ["06", "Power & thermal", 23, 27],
    ["07", "Orbit & receiver", 27, 33],
    ["08", "Payload & communications", 33, 37],
  ];
  const descriptions = {
    none: "Position noise changes each second. Calibration error and thrust gain stay fixed through each trial.",
    dropout:
      "Nova holds for 30 seconds, starting 15 seconds before the approach gate. Its local clock pauses.",
    offset: "At the approach gate Nova develops a 120 mm radial camera bias. Capture uses its true position.",
    weak: "When Aster starts its return, its thrust falls to 12% of the realized value.",
    shade: "The solar arrays provide no power for either deputy, even during sunlit portions of the orbit.",
  };
  $("groups").innerHTML = specs
    .map(
      ([n, label, a, b]) =>
        '<article class="panel"><h2><span class="amber">' +
        n +
        "</span>" +
        label +
        "</h2>" +
        T.fields
          .slice(a, b)
          .map(
            ([key, name, u, lo, hi, step]) =>
              "<label>" +
              name +
              (u ? " (" + u + ")" : "") +
              '<input name="' +
              key +
              '" id="p-' +
              key +
              '" type="number" required min="' +
              lo +
              '" max="' +
              hi +
              '" step="' +
              (step === 1 ? 1 : "any") +
              '"></label>',
          )
          .join("") +
        (a === 4
          ? "<p>Return spacing delays Nova’s departure from the survey station. Each deputy checks its position and speed at a gate 2 m from the carrier center.</p>"
          : "") +
        (a === 17
          ? "<p>The radial and normal percentages set the direction of the baseline. The along-track component preserves its length. Dwell requires all capture checks to stay green continuously.</p>"
          : "") +
        (a === 23
          ? "<p>Array output applies in sunlight. Crossing the high temperature limit triggers a retreat even with a full battery.</p>"
          : "") +
        (a === 27
          ? "<p>The ascending node is measured from the Greenwich meridian at launch. Eclipse phase is a separate experiment control.</p>"
          : "") +
        (a === 33
          ? "<p>Rates use megabits per second. The carrier stores megabytes and uses the highest visible station. Unsent data beyond capacity is lost.</p>"
          : "") +
        (a === 13
          ? '<label class="wide">Fault injection<select id="fault">' +
            Object.entries(T.faults)
              .map(([id, txt]) => option(id, txt))
              .join("") +
            '</select></label><p id="faultText"></p>'
          : "") +
        "</article>",
    )
    .join("");
  $("fault").onchange = () => ($("faultText").textContent = descriptions[$("fault").value]);
  function populate() {
    for (const [key] of T.fields) $("p-" + key).value = result.plan[key];
    $("fault").value = result.plan.fault;
    $("fault").onchange();
  }
  function draftPending() {
    const p = result.plan;
    return $("fault").value !== p.fault || T.fields.some(([key]) => $("p-" + key).valueAsNumber !== p[key]);
  }
  $("undo").onclick = populate;
  $("editor").onsubmit = (e) => {
    e.preventDefault();
    const p = { fault: $("fault").value, ops: result.plan.ops };
    for (const [key] of T.fields) p[key] = $("p-" + key).valueAsNumber;
    load(p, "Custom plan", 0);
  };
  function download(file, data, kind) {
    const a = document.createElement("a"),
      url = URL.createObjectURL(new Blob([data], { type: kind }));
    a.href = url;
    a.download = file;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  $("export").onclick = () =>
    download("Tandem-" + result.plan.seed + ".json", X.serialize(result.plan), "application/json");
  $("import").onclick = () => {
    studio.freeze();
    $("file").click();
  };
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const ticket = desk.ticket();
    try {
      if (file.size > 65536) throw Error("Mission files must be under 64 KB.");
      const plan = X.parse(await file.text());
      if (desk.isCurrent(ticket)) load(plan, "Imported plan", 0);
    } catch (err) {
      if (desk.isCurrent(ticket)) note("Import failed. " + err.message);
    }
    e.target.value = "";
  };
  $("telemetryCSV").onclick = () =>
    download("Flight-" + result.plan.seed + ".csv", X.csv(X.telemetry(result)), "text/csv");
  $("print").onclick = () => {
    const box = $("reviewPlan"),
      before = box.open;
    box.open = true;
    window.addEventListener("afterprint", () => (box.open = before), { once: true });
    window.print();
  };
  const variables = {
    temp: ["Temperature", "°C"],
    net: ["Net power", "W"],
    watts: ["Load", "W"],
    production: ["Generation", "W"],
    attitude: ["Pointing error", "°"],
    spin: ["Angular rate", "°/s"],
    dwell: ["Capture dwell", "s"],
    portRange: ["Port range", "m"],
    speed: ["Speed", "m/s"],
    error: ["Tracking error", "m"],
    dv: ["Δv used", "m/s"],
    charge: ["Battery", "%"],
    effort: ["Thrust request", "%"],
  };
  $("variable").innerHTML = Object.entries(variables)
    .map(([key, [label, unit]]) => option(key, label + " (" + unit + ")"))
    .join("");
  $("variable").value = "portRange";
  $("variable").onchange = plot;
  function plot() {
    const key = $("variable").value,
      h = result.history,
      W = Math.max(310, $("plot").clientWidth - 22),
      H = 225,
      x0 = 59,
      y0 = 12,
      w = W - x0 - 18,
      height = H - 43;
    const max = Math.max(0.001, ...h.flatMap((f) => f.craft.map((v) => v[key]))) * 1.06;
    let min =
      key === "charge"
        ? Math.max(0, Math.floor(result.summary.minCharge) - 1)
        : Math.min(0, ...h.flatMap((f) => f.craft.map((v) => v[key])));
    const x = (t) => x0 + (w * t) / (h.length - 1),
      y = (v) => y0 + (height * (max - v)) / (max - min);
    let svg =
      '<svg role="img" aria-label="' +
      variables[key][0] +
      ' for both deputies over mission time" viewBox="0 0 ' +
      W +
      " " +
      H +
      '"><g fill="var(--muted)" font-family="monospace" font-size="11">';
    for (let i = 0; i <= 4; i++) {
      const v = min + ((max - min) * i) / 4,
        time = Math.round(((h.length - 1) * i) / 4);
      svg +=
        '<path stroke="var(--edge)" d="M' +
        x0 +
        " " +
        y(v) +
        "h" +
        w +
        '"/><text x="' +
        (x0 - 9) +
        '" text-anchor="end" y="' +
        (y(v) + 4) +
        '">' +
        Number(v.toPrecision(3)) +
        '</text><text x="' +
        x(time) +
        '" text-anchor="middle" y="' +
        (H - 5) +
        '">' +
        clock(time) +
        "</text>";
    }
    for (const id of [0, 1])
      svg +=
        '<polyline fill="none" stroke="var(' +
        (id ? "--hot" : "--ice") +
        ')" stroke-width="1.9" ' +
        (id ? 'stroke-dasharray="5 3"' : "") +
        ' points="' +
        h.map((f) => x(f.t).toFixed(2) + "," + y(f.craft[id][key]).toFixed(2)).join(" ") +
        '"/>';
    $("plot").innerHTML = svg + "</g></svg>";
    const el = $("plot").querySelector("svg");
    el.onclick = (e) => {
      const rect = el.getBoundingClientRect();
      inspect(Math.round(((((e.clientX - rect.left) * W) / rect.width - x0) / w) * (h.length - 1)));
    };
  }
  new ResizeObserver(() => {
    if (active() === "review") plot();
  }).observe($("plot"));
  const pair = (key, v) => "<div><dt>" + key + "</dt><dd>" + v + "</dd></div>";
  function report() {
    const { summary: s, plan: p } = result;
    $("verdict").textContent =
      (s.success ? "Mission achieved. " : "Objective missed. ") +
      "The goal is to recover both deputies and collect at least " +
      Math.ceil(0.9 * p.dwell) +
      " seconds of stereo observations.";
    $("score").innerHTML =
      metric("Docked", s.recovered, "/ 2") +
      metric("Survey", s.coverage.toFixed(1), "%") +
      metric("Fleet Δv", s.totalDv.toFixed(3), "m/s") +
      metric("Elapsed", clock(s.duration));
    $("reports").innerHTML = s.craft
      .map((v, i) => {
        const a = v.attempt;
        return (
          '<article class="panel"><h3 class="' +
          tone(i) +
          '">' +
          v.name +
          " · " +
          v.mode +
          "</h3><p>" +
          (v.reason || "Latched within 50 mm and 25 mm/s.") +
          "</p><dl>" +
          pair("End of control", clock(v.finish)) +
          pair("Last capture range", a ? unit(a.range * 1000, 1, "mm") : "No attempt") +
          pair("Speed at attempt", a ? unit(a.speed * 1000, 1, "mm/s") : "—") +
          pair("Final alignment", a ? unit(a.angle, 3, "°") : "—") +
          pair("Final angular rate", a ? unit(a.rate, 3, "°/s") : "—") +
          pair("Latch blocker", a?.reason || "—") +
          pair("Peak temperature", unit(v.high, 1, "°C")) +
          pair("Δv used", unit(v.dv, 3, "m/s")) +
          pair("Lowest charge", unit(v.low, 1, "%")) +
          pair("Thrust limited", v.limited + " s") +
          pair("Hold time", v.delay + " s") +
          "</dl></article>"
        );
      })
      .join("");
    $("allEvents").innerHTML = events(result.events);
    $("inputs").innerHTML =
      T.fields.map(([k, label, u]) => "<div>" + label + "<b>" + p[k] + " " + u + "</b></div>").join("") +
      "<div>Fault<b>" +
      T.faults[p.fault] +
      "</b></div>" +
      p.ops
        .map(
          (o) =>
            "<div>" +
            clock(o.at) +
            " · " +
            T.vehicles[o.id] +
            "<b>" +
            Avionics.actions[o.action] +
            "</b></div>",
        )
        .join("");
  }
  // Keep the full experiment even when a single seeded trial is open for replay.
  let batch = null;
  const pct = (v) => (100 * v).toFixed(1) + "%";
  function table() {
    const out = batch.rows
      .map((r, i) => {
        if ($("failed").checked && r.success) return "";
        return (
          "<tr><td>" +
          (i + 1) +
          "</td><td>" +
          r.seed +
          '</td><td class="' +
          (r.success ? "good" : "bad") +
          '">' +
          r.outcome +
          "</td><td>" +
          r.docked +
          "/2</td><td>" +
          r.science_s +
          " s</td><td>" +
          unit(r.total_dv_m_s, 3, "m/s") +
          "</td><td>" +
          unit(r.max_calibration_mm, 1, "mm") +
          '</td><td><button class="link" data-trial="' +
          i +
          '">Replay →</button></td></tr>'
        );
      })
      .join("");
    $("trials").innerHTML = out || '<tr><td colspan="8">No missed missions in this sample.</td></tr>';
  }
  $("failed").onchange = table;
  $("trials").onclick = (e) => {
    const btn = e.target.closest("[data-trial]");
    if (!btn) return;
    const index = Number(btn.dataset.trial);
    const plan = X.planFor(batch.selected.plan, index);
    load(plan, "Trial " + (index + 1), 0, true);
    const anomaly = result.events.find((e) => e.kind === "bad");
    jump(anomaly?.t ?? Math.min(plan.outbound, result.summary.duration));
  };
  $("trialsCSV").onclick = () =>
    download(
      "Trials-" + batch.plan.seed + ".csv",
      X.csv(batch.bands.flatMap((b) => b.rows.map((row) => ({ sigma_mm: b.plan.bias, ...row })))),
      "text/csv",
    );
  function finishBatch() {
    if (!batch) return;
    batch.running = false;
    $("bar").hidden = true;
    $("startBatch").textContent = "Run trials";
    $("progress").textContent =
      batch.name +
      " · Initial seed " +
      batch.plan.seed +
      " · " +
      batch.completed +
      " trials" +
      (batch.completed < batch.total ? " (stopped early)" : "");
    const choices = batch.bands.filter((b) => b.rows.length);
    if (!choices.length) return;
    $("sweep").hidden = !batch.sweep;
    $("bands").innerHTML = choices
      .map((band, i) => {
        const s = X.summarize(band.rows);
        return (
          '<button data-band="' +
          i +
          '"><b>' +
          band.plan.bias +
          ' mm</b><span class="meter"><i style="width:' +
          pct(s.rate) +
          '"></i></span><span>' +
          pct(s.rate) +
          "</span><span>" +
          s.passed +
          " / " +
          s.n +
          "</span></button>"
        );
      })
      .join("");
    selectBand(
      Math.max(
        0,
        choices.findIndex((b) => b.plan.bias === batch.plan.bias),
      ),
    );
  }
  $("bands").onclick = (e) => {
    const b = e.target.closest("[data-band]");
    if (b) selectBand(+b.dataset.band);
  };
  function selectBand(index) {
    for (const b of all("[data-band]")) b.setAttribute("aria-pressed", Number(b.dataset.band) === index);
    batch.selected = batch.bands[index];
    batch.rows = batch.selected.rows;
    const s = X.summarize(batch.rows);
    $("stats").innerHTML =
      '<div class="metrics">' +
      metric("Success", pct(s.rate)) +
      metric("Passed", s.passed, "/ " + s.n) +
      metric("Median Δv", s.p50.toFixed(2), "m/s") +
      metric("95th pct. Δv", s.p95.toFixed(2), "m/s") +
      "</div><p>95% Wilson interval for simulated success is " +
      pct(s.lower) +
      " to " +
      pct(s.upper) +
      ". This describes sampling uncertainty under the chosen model.</p><p>" +
      Object.entries(s.counts)
        .map(([k, v]) => k + " (" + v + ")")
        .join(" · ") +
      "</p>";
    $("results").hidden = false;
    table();
  }
  function clearBatch() {
    batch = null;
    $("sweep").hidden = true;
    $("bar").hidden = true;
    $("stats").replaceChildren();
    $("results").hidden = true;
    $("startBatch").textContent = "Run trials";
    $("progress").textContent = "Ready to test the active mission.";
  }
  $("experiment").onchange = () => {
    for (const opt of $("count").options)
      opt.textContent = opt.value + ($("experiment").value === "sweep" ? " per setting" : " trials");
  };
  $("startBatch").onclick = () => {
    if (batch?.running) {
      finishBatch();
      return;
    }
    clearBatch();
    const sweep = $("experiment").value === "sweep";
    const bands = X.settings(result.plan, sweep).map((plan) => ({ plan, rows: [] }));
    const count = +$("count").value;
    const job = (batch = {
      plan: result.plan,
      name: scenario,
      count,
      running: true,
      sweep,
      bands,
      total: count * bands.length,
      completed: 0,
    });
    $("failed").checked = false;
    $("startBatch").textContent = "Stop trials";
    $("bar").hidden = false;
    $("bar").max = job.total;
    $("bar").value = 0;
    function step() {
      if (batch !== job || !job.running) return;
      const start = performance.now();
      do {
        const group = job.bands[Math.floor(job.completed / job.count)];
        group.rows.push(X.assess(X.planFor(group.plan, group.rows.length)));
        job.completed++;
      } while (job.completed < job.total && performance.now() - start < 22);
      $("progress").textContent = "Running " + job.completed + " of " + job.total + " trials…";
      $("bar").value = job.completed;
      if (job.completed >= job.total) finishBatch();
      else setTimeout(step, 0);
    }
    step();
  };
  function load(plan, name, when, retain = false) {
    const sim = T.simulate(plan);
    stopAt = null;
    elapsed = 0;
    note("");
    pause();
    result = sim;
    scenario = name;
    if (!retain) clearBatch();
    const custom = !Object.hasOwn(T.presets, name);
    $("presets").innerHTML =
      (custom ? option("", name) : "") +
      Object.keys(T.presets)
        .map((k) => option(k, k))
        .join("");
    $("presets").value = custom ? "" : name;
    $("orbit").innerHTML = [
      plan.altitude + " km LEO",
      (sim.orbital.period / 60).toFixed(1) + " min orbit",
      plan.span + " m span",
      "Seed " + plan.seed,
    ]
      .map((v) => "<span>" + v + "</span>")
      .join("");
    $("dockReplay").textContent = sim.summary.recovered
      ? "Replay docking"
      : sim.events.some((e) => e.text === "Approach")
        ? "Replay approach"
        : "Replay abort";
    $("total").textContent = " / " + clock(result.summary.duration);
    $("seek").max = result.summary.duration;
    delete $("log").dataset.rows;
    scene.reset();
    Cinema.mission(sim);
    $("camera").value = "home";
    studio.bind(sim, name);
    operations.bind(sim, name);
    populate();
    lanes();
    report();
    stopAt = null;
    elapsed = 0;
    t = Math.max(0, Math.min(when, sim.summary.duration));
    switchTo("deck");
  }
  $("presets").onchange = (e) => {
    const name = e.target.value;
    if (name) load(T.presets[name], name, 0);
  };
  const studio = Studio.create({
    load,
    switchTo,
    inspect,
    jump,
    pause,
    download,
    clock,
    metric,
    pair,
    option,
    now: () => t,
  });
  const operations = Operations.create({ load, switchTo, inspect, download, clock });
  const workspace = ScenarioUI.create({ download, flight: () => result.plan });
  const desk = Workbench.create({
    icon,
    download,
    load,
    switchTo,
    workspace,
    studio,
    operations,
    draftPending,
    flight: () => ({ plan: result.plan, time: t }),
  });
  Cinema.connect({
    scene,
    practice: studio.practiceCamera,
    replayPort,
    now: () => t,
    freeze: studio.freeze,
  });
  desk.start();
  if (workspace.connected || location.hash === "#scenario") {
    window.addEventListener("load", () => window.scrollTo(0, 0), { once: true });
  }
})();
