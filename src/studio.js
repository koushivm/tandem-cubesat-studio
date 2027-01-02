"use strict";
const Studio = (() => {
  const $ = (id) => document.getElementById(id);
  const T = Tandem,
    A = Avionics,
    N = Network,
    X = Experiment;
  const num = (v, d = 1, u = "") => (Number.isFinite(v) ? v.toFixed(d) + (u ? " " + u : "") : "—");
  const mb = (v) => num(v, 1, "MB");
  const safe = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch],
    );
  const row = (...cells) => "<tr>" + cells.map((c) => "<td>" + c + "</td>").join("") + "</tr>";
  const table = (labels, body) =>
    "<table><thead><tr>" +
    labels.map((l) => "<th>" + l + "</th>").join("") +
    "</tr></thead><tbody>" +
    body +
    "</tbody></table>";
  const longTime = (t) =>
    [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
      .map((v) => String(v).padStart(2, "0"))
      .join(":");
  const current = () => document.body.dataset.tab;
  const fields = Object.fromEntries(T.fields.map((f) => [f[0], f]));
  const fieldName = (k) => fields[k][1] + (fields[k][2] ? " (" + fields[k][2] + ")" : "");
  function create({ load, switchTo, inspect, pause, download, clock, metric, pair, option, now }) {
    let result,
      p,
      net,
      title,
      flight,
      records,
      base = T.simulate(T.baseline),
      baseLabel = "Stereo survey";
    const csv = (file, rows) =>
      download("Tandem-" + file + "-" + p.seed + ".csv", X.csv(rows), "text/csv");
    const earth = Instruments.earth($("earth"));
    const button = (id, fn) => ($(id).onclick = fn);
    function freeze() {
      pause();
      stopPlanet();
      stopFlight();
      if (current() === "pilot") paintFlight();
    }
    document
      .querySelectorAll("[data-close]")
      .forEach((el) => (el.onclick = () => $(el.dataset.close).close()));
    function bind(sim, name) {
      stopPlanet();
      stopFlight();
      result = sim;
      p = sim.plan;
      title = name;
      net = N.analyze(result);
      records = X.telemetry(result);
      status();
      $("verifications").innerHTML = Trades.checks(result, net)
        .map(
          ([name, ok, note]) =>
            '<div><span class="' +
            (ok ? "good" : "warn") +
            '">' +
            (ok ? "✓" : "△") +
            "</span><div><b>" +
            name +
            "</b><small>" +
            note +
            "</small></div></div>",
        )
        .join("");
      $("cmdAt").max = 3600;
      $("filterMode").innerHTML =
        option("", "All modes") +
        [...new Set(records.map((r) => r.mode))].map((s) => option(s, s)).join("");
      $("filterWho").value = "";
      $("sysRange").max = sim.summary.duration;
      $("sites").innerHTML = net.stations[0].name === "Custom" ? option("-1", "Custom") : "";
      $("sites").innerHTML += N.presets.map(([s], i) => option(i, s)).join("");
      $("sites").value = String(N.presets.findIndex(([s]) => s === net.stations[0].name));
      $("useFleet").checked = Boolean(p.network);
      const q = net.summary;
      $("groundKPIs").innerHTML =
        metric("Generated", num(q.generated), "MB") +
        metric("Delivered", num(q.delivered), "MB") +
        metric("Queued", num(q.queue), "MB") +
        metric("Lost", num(q.dropped), "MB");
      passes = null;
      flight = null;
      cancelStudy();
      study = null;
      previewGrid();
      $("timelinePlan").textContent = p.ops.length
        ? p.ops
            .map((o) => clock(o.at) + " · " + T.vehicles[o.id] + " · " + A.actions[o.action])
            .join("   /   ")
        : "No scheduled commands. Open Command on the flight deck to add one.";
    }
    function frame(t) {
      const f = result.history[t],
        n = net.frames[t],
        worst = Math.max(...f.craft.map((v) => v.temp));
      const tiles = [
        [
          "ground",
          "GROUND LINK",
          n.station || "No signal",
          n.station ? num(n.rate, 1, "Mb/s") : "Recorder active",
          n.station ? "good" : "muted",
        ],
        [
          "systems",
          "RECORDER",
          mb(n.queue),
          n.dropped > 0.001 ? mb(n.dropped) + " lost" : mb(n.delivered) + " sent",
          n.dropped > 0.001 ? "bad" : "ice",
        ],
        [
          "systems",
          "WARMEST BUS",
          num(worst, 1, "°C"),
          num(p.hot - worst, 1, "°C") + " margin",
          worst >= p.hot ? "bad" : "amber",
        ],
        [
          "pilot",
          "LATCH STATE",
          f.craft
            .map((v) =>
              v.mode === "Docked"
                ? "Locked"
                : v.mode === "Settling"
                  ? "Settling"
                  : v.lockedOut
                    ? "Jammed"
                    : "Open",
            )
            .join(" / "),
          p.settle ? p.settle + " s dwell" : "Ports A / B",
          "",
        ],
      ];
      $("ribbon").innerHTML = tiles
        .map(
          ([dest, a, b, d, color]) =>
            '<button data-dest="' +
            dest +
            '"><span class="kicker">' +
            a +
            '</span><b class="' +
            color +
            '">' +
            b +
            "</b><small>" +
            d +
            "</small></button>",
        )
        .join("");
    }
    $("ribbon").onclick = (e) => {
      const btn = e.target.closest("[data-dest]");
      if (btn) switchTo(btn.dataset.dest);
    };
    button("dossier", () =>
      download(
        "Tandem-report-" + p.seed + ".json",
        JSON.stringify(Trades.brief(result), null, 2),
        "application/json",
      ),
    );
    // Command edits create a new deterministic branch, preserving the previous one as a comparison.
    function pin(r = result, label = title) {
      base = r;
      baseLabel = label;
    }
    $("cmd").innerHTML = Object.entries(A.actions)
      .map(([k, desc]) => option(k, desc))
      .join("");
    $("cmd").onchange = () => ($("cmdDesc").textContent = A.detail[$("cmd").value]);
    function openCommand(t) {
      freeze();
      $("cmdAt").value = t;
      $("cmdError").textContent = "";
      $("cmd").onchange();
      $("timelineOps").innerHTML =
        p.ops
          .map(
            (o, i) =>
              '<div class="item"><div><b>' +
              clock(o.at) +
              " · " +
              T.vehicles[o.id] +
              "</b><p>" +
              A.actions[o.action] +
              (o.at > result.summary.duration ? " · Outside flight" : "") +
              '</p></div><button type="button" data-remove="' +
              i +
              '">Remove</button></div>',
          )
          .join("") ||
        "<p>This plan has no scheduled commands. Preset faults are set in Mission plan.</p>";
      $("clearOps").disabled = !p.ops.length;
      $("commands").showModal();
    }
    function branch(ops, t) {
      const updated = T.validate({ ...p, ops });
      pin();
      $("commands").close();
      load(updated, "Command run", Math.max(0, t - 1));
      inspect(Math.min(t, result.summary.duration));
    }
    $("schedule").onsubmit = (e) => {
      e.preventDefault();
      try {
        const at = $("cmdAt").valueAsNumber,
          id = +$("cmdId").value;
        if (at > result.summary.duration || at > result.summary.craft[id].finish)
          throw Error("Choose a second before this vehicle stops responding.");
        const action = $("cmd").value;
        branch([...p.ops, { at, id, action }], at);
      } catch (err) {
        $("cmdError").textContent = err.message;
      }
    };
    $("timelineOps").onclick = (e) => {
      const b = e.target.closest("[data-remove]");
      if (!b) return;
      const i = +b.dataset.remove;
      branch(
        p.ops.filter((_, k) => k !== i),
        p.ops[i].at,
      );
    };
    button("clearOps", () => branch([], now()));
    button("inject", () => openCommand(now()));
    button("sysCommand", () => openCommand(+$("sysRange").value));
    // Guided exercises use the same plan editor and command timeline as free flight.
    const badgesKey = "tandem.challenges.2";
    let exercise = null;
    const completed = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem(badgesKey) || "[]");
      if (Array.isArray(saved))
        for (const i of saved) if (Number.isInteger(i) && Challenges.tasks[i]) completed.add(i);
    } catch {}
    function showChallenges() {
      $("challengeCount").textContent = completed.size + " / " + Challenges.tasks.length + " complete";
      $("taskList").innerHTML = Challenges.tasks
        .map(
          (task, i) =>
            '<div class="item"><div><b>' +
            (completed.has(i) ? "✓ " : i + 1 + " · ") +
            task.title +
            "</b><p>" +
            task.goal +
            '</p></div><button data-start="' +
            i +
            '">Start</button></div>',
        )
        .join("");
    }
    function status() {
      $("exercise").hidden = exercise === null;
      if (exercise === null) return;
      const task = Challenges.tasks[exercise],
        grade = Challenges.grade(exercise, result, net);
      if (grade.passed) {
        completed.add(exercise);
        try {
          localStorage.setItem(badgesKey, JSON.stringify([...completed]));
        } catch {}
      }
      $("assignment").textContent =
        (grade.passed ? "Completed · " : "Challenge " + (exercise + 1) + " · ") + task.title;
      $("taskGoal").textContent = task.goal;
      $("taskHint").textContent = task.hint;
      $("taskChecks").innerHTML = grade.checks
        .map(
          ([label, ok]) =>
            '<span class="' + (ok ? "good" : "amber") + '">' + (ok ? "✓ " : "○ ") + label + "</span>",
        )
        .join("");
      $("taskWarning").textContent = grade.changes.length
        ? "Reset the challenge or undo changes to " + grade.changes.join(", ") + "."
        : "";
      $("nextTask").hidden = !grade.passed || exercise === Challenges.tasks.length - 1;
    }
    function startTask(i) {
      $("saved").close();
      exercise = i;
      const task = Challenges.tasks[i];
      $("taskHint").hidden = true;
      const reference = T.simulate(T.presets[task.scenario]);
      pin(reference, task.scenario);
      load(reference.plan, task.scenario, task.at);
    }
    $("taskList").onclick = (e) => {
      const b = e.target.closest("[data-start]");
      if (b) startTask(+b.dataset.start);
    };
    button("resetTask", () => startTask(exercise));
    button("nextTask", () => startTask(exercise + 1));
    button("endTask", () => {
      exercise = null;
      status();
    });
    button("hintTask", () => {
      $("taskHint").hidden = !$("taskHint").hidden;
    });

    // Local snapshots are treated as untrusted JSON on every restore.
    const storageKey = "tandem.saved.2";
    let library = [],
      persistent = true;
    try {
      const raw = JSON.parse(localStorage.getItem(storageKey) || "[]");
      if (!Array.isArray(raw)) throw Error("Invalid storage");
      library = raw
        .slice(0, 20)
        .filter((x) => typeof x?.name === "string" && typeof x?.data === "string")
        .map((x) => ({ name: x.name.slice(0, 48), data: X.serialize(X.parse(x.data)) }));
    } catch {
      persistent = false;
    }
    function persist() {
      if (persistent)
        try {
          localStorage.setItem(storageKey, JSON.stringify(library));
        } catch {
          persistent = false;
        }
      $("saveNote").textContent = persistent
        ? "Saved in this browser."
        : "Local storage is unavailable. Snapshots last for this session. Export JSON to keep them.";
    }
    function listSaved() {
      $("saves").innerHTML =
        library
          .map((s, i) => {
            const v = X.parse(s.data);
            return (
              '<div class="item"><div><b>' +
              safe(s.name) +
              "</b><p>" +
              v.span +
              " m · Seed " +
              v.seed +
              " · " +
              v.ops.length +
              ' commands</p></div><div class="row"><button data-case="' +
              i +
              '" data-use="open">Open</button><button data-case="' +
              i +
              '" data-use="pin">Pin</button><button data-case="' +
              i +
              '" data-use="delete">Remove</button></div></div>'
            );
          })
          .join("") || "<p>No snapshots saved.</p>";
    }
    function saved() {
      freeze();
      showChallenges();
      listSaved();
      $("caseName").value = title + " · " + p.seed;
      $("saveNote").textContent = persistent ? "" : "Storage unavailable. Use JSON export.";
      $("saved").showModal();
    }
    button("archive", saved);
    button("selectBase", saved);
    $("saveFlight").onsubmit = (e) => {
      e.preventDefault();
      const name = $("caseName").value.trim();
      if (!name || library.length >= 20) {
        $("saveNote").textContent = name ? "Remove a snapshot before adding another." : "Enter a name.";
        return;
      }
      library.unshift({ name, data: X.serialize(p) });
      persist();
      listSaved();
    };
    $("saves").onclick = (e) => {
      const b = e.target.closest("[data-case]");
      if (!b) return;
      const id = +b.dataset.case,
        s = library[id],
        plan = X.parse(s.data);
      if (b.dataset.use === "delete") {
        if (b.textContent !== "Confirm") {
          b.textContent = "Confirm";
          return;
        }
        library.splice(id, 1);
        persist();
        listSaved();
        return;
      }
      $("saved").close();
      if (b.dataset.use === "pin") {
        pin(T.simulate(plan), s.name);
        switchTo("design");
      } else load(plan, "Saved plan", 0);
    };
    // Station access, stored data and forecast clock.
    let groundTime = 0,
      passes = null,
      orbitFrame = 0,
      planetPlaying = false,
      previous = 0,
      elapsed = 0,
      map = false;
    function showGround(t) {
      groundTime = Dynamics.clamp(Math.round(t), 0, +$("hours").value * 3600);
      $("groundTime").value = groundTime;
      earth.paint(net, groundTime);
      const pos = net.path.sample(groundTime),
        live = net.frames[groundTime];
      const best = net.stations
        .map((s) => N.access(pos, s, net.path.r))
        .sort((a, b) => b.elevation - a.elevation)[0];
      const connected = best.elevation >= p.mask;
      $("contact").innerHTML =
        pair("Simulated time", longTime(groundTime)) +
        pair("Latitude", num(pos.lat, 2, "°")) +
        pair("Longitude", num(pos.lon, 2, "°")) +
        pair("Highest station", best.site) +
        pair("Elevation", num(best.elevation, 1, "°")) +
        pair("Slant range", num(best.range, 0, "km")) +
        pair("Available rate", num(N.downlink(best.elevation, p), 2, "Mb/s")) +
        pair("Link", connected ? "In view" : "Below mask") +
        (live ? pair("Data sent", mb(live.delivered)) : "");
      $("groundHint").textContent = live
        ? "Recorded flight · totals below the globe cover the complete mission."
        : "Orbit forecast · payload and queue accounting end with the mission.";
    }
    function stopPlanet() {
      cancelAnimationFrame(orbitFrame);
      planetPlaying = false;
      $("orbitPlay").textContent = "Play";
    }
    function planetTick(ts) {
      if (!planetPlaying) return;
      elapsed += (Math.min(250, ts - previous) * Number($("orbitRate").value)) / 1000;
      previous = ts;
      if (elapsed >= 1) {
        const step = Math.floor(elapsed);
        elapsed -= step;
        showGround(groundTime + step);
      }
      if (groundTime >= +$("groundTime").max) stopPlanet();
      else orbitFrame = requestAnimationFrame(planetTick);
    }
    button("orbitPlay", () => {
      if (planetPlaying) return stopPlanet();
      if (groundTime >= +$("groundTime").max) showGround(0);
      planetPlaying = true;
      previous = performance.now();
      elapsed = 0;
      $("orbitPlay").textContent = "Pause";
      orbitFrame = requestAnimationFrame(planetTick);
    });
    $("groundTime").oninput = (e) => {
      stopPlanet();
      showGround(+e.target.value);
    };
    button("sync", () => {
      stopPlanet();
      showGround(now());
    });
    button("tracking", () => {
      map = false;
      $("mapToggle").textContent = "Flat map";
      earth.set("globe");
    });
    button("mapToggle", () => {
      map = !map;
      earth.set(map ? "map" : "globe");
      $("mapToggle").textContent = map ? "Globe" : "Flat map";
    });
    function generatePasses() {
      const hours = +$("hours").value;
      $("groundTime").max = hours * 3600;
      passes = N.forecast(p, hours);
      $("passCSV").disabled = !passes.length;
      $("passes").innerHTML = passes.length
        ? table(
            ["Site", "Start", "End", "Duration", "Peak", "Slant range", "Capacity", ""],
            passes
              .map((r, i) =>
                row(
                  r.station,
                  longTime(r.start_s),
                  longTime(r.end_s),
                  r.duration_s + " s",
                  num(r.peak_deg, 1, "°"),
                  num(r.closest_km, 0, " km"),
                  mb(r.capacity_MB),
                  '<button data-peak="' + i + '">Peak →</button>',
                ),
              )
              .join(""),
          )
        : '<p class="inset">No visible pass. Try a longer window or other stations.</p>';
    }
    $("hours").onchange = () => {
      stopPlanet();
      generatePasses();
      showGround(groundTime);
    };
    $("passes").onclick = (e) => {
      const b = e.target.closest("[data-peak]");
      if (!b) return;
      stopPlanet();
      earth.set(map ? "map" : "globe");
      showGround(passes[+b.dataset.peak].peak_s);
      $("ground").scrollIntoView();
    };
    button("linkCSV", () => csv("link", N.recorder(net)));
    button("passCSV", () => csv("passes", passes));
    function siteChange() {
      const site = N.presets[+$("sites").value];
      const t = groundTime;
      load(
        {
          ...p,
          latitude: site?.[1] ?? p.latitude,
          longitude: site?.[2] ?? p.longitude,
          network: Number($("useFleet").checked),
        },
        "Network plan",
        now(),
      );
      switchTo("ground");
      showGround(t);
    }
    button("applySite", siteChange);
    $("useFleet").onchange = siteChange;
    // Time-synchronized systems view. Only the visible page is rendered.
    const quantities = {
      net: ["Net power", "W"],
      temp: ["Temperature", "°C"],
      charge: ["State of charge", "%"],
      attitude: ["Pointing error", "°"],
      spin: ["Angular rate", "°/s"],
      effort: ["Thrust command", "%"],
      dv: ["Δv used", "m/s"],
      error: ["Tracking error", "m"],
      queue: ["Recorder", "MB"],
    };
    $("sysMetric").innerHTML = Object.entries(quantities)
      .map(([k, [n]]) => option(k, n))
      .join("");
    function systems(t) {
      $("sysTime").textContent = "T+" + clock(t);
      $("sysRange").value = t;
      const f = result.history[t],
        key = $("sysMetric").value;
      const channel = key === "queue";
      const series = channel
        ? [net.frames.map((n) => n.queue)]
        : [0, 1].map((i) => result.history.map((r) => r.craft[i][key]));
      const threshold = {
        temp: p.hot,
        charge: p.reserve,
        dv: p.budget,
        queue: p.storage,
        attitude: p.alignment,
        spin: p.turn,
      }[key];
      $("sysCharts").innerHTML = profile(
        series,
        t,
        quantities[key][1],
        threshold,
        channel ? ["Stored"] : T.vehicles,
      );
      $("sysCards").innerHTML = f.craft
        .map((v, i) => {
          const charge = (v.charge * p.capacity) / 100;
          return (
            '<article class="panel"><h3 class="' +
            (i ? "amber" : "ice") +
            '">' +
            T.vehicles[i] +
            " · " +
            v.mode +
            "</h3><dl>" +
            pair("Array / load", num(v.production, 1) + " / " + num(v.watts, 1, "W")) +
            pair("Net power", num(v.net, 2, "W")) +
            pair("Stored energy", num(charge, 3, "Wh")) +
            pair("Bus temperature", num(v.temp, 2, "°C")) +
            pair("Thermal margin", num(p.hot - v.temp, 1, "°C")) +
            pair("Angle / rate", num(v.attitude, 2, "°") + " / " + num(v.spin, 3, "°/s")) +
            pair("Δv margin", num(p.budget - v.dv, 3, "m/s")) +
            pair("Capture dwell", v.dwell + " / " + p.settle + " s") +
            pair("Latch", v.lockedOut ? "Inhibited" : v.mode === "Docked" ? "Locked" : "Open") +
            "</dl></article>"
          );
        })
        .join("");
    }
    function profile(series, t, unit, threshold, names) {
      const lo = Math.min(0, ...series.flat()),
        hi = Math.max(0.001, ...series.flat(), threshold ?? 0),
        w = 960,
        h = 184;
      const last = Math.max(1, ...series.map((s) => s.length - 1)),
        x = (i) => 60 + (i / last) * 875,
        y = (v) => 154 - ((v - lo) / (hi - lo)) * 135;
      let svg =
        '<svg viewBox="0 0 ' + w + " " + h + '" role="img" aria-label="Time history in ' + unit + '">';
      for (let i = 0; i <= 4; i++) {
        const value = lo + ((hi - lo) * i) / 4;
        svg +=
          '<path stroke="#304157" d="M60 ' +
          y(value) +
          'H935"/><text x="50" text-anchor="end" y="' +
          (y(value) + 4) +
          '">' +
          Number(value.toPrecision(3)) +
          '</text><text x="' +
          x((last * i) / 4) +
          '" y="177" text-anchor="middle">' +
          clock(Math.round((last * i) / 4)) +
          "</text>";
      }
      if (threshold !== undefined)
        svg += '<path stroke="#ff8583" stroke-dasharray="5 5" d="M60 ' + y(threshold) + 'H935"/>';
      for (const [i, values] of series.entries())
        svg +=
          '<polyline fill="none" stroke="' +
          (i ? "#ffac69" : "#7de2ff") +
          '" stroke-width="2" ' +
          (i ? 'stroke-dasharray="6 4"' : "") +
          ' points="' +
          values.map((v, j) => x(j).toFixed(1) + "," + y(v).toFixed(2)).join(" ") +
          '"/>';
      if (t != null) svg += '<path d="M' + x(t) + ' 8V158" stroke="#fff"/>';
      return (
        '<div class="trace"><div class="row wrap">' +
        names
          .map(
            (s, i) =>
              '<b class="' +
              (i ? "amber" : "ice") +
              '">' +
              safe(s) +
              " · " +
              num(series[i][t ?? series[i].length - 1], 3, unit) +
              "</b>",
          )
          .join("") +
        (threshold !== undefined
          ? '<small class="bad">Limit ' + threshold + " " + unit + "</small>"
          : "") +
        "</div>" +
        svg +
        "</svg></div>"
      );
    }
    $("sysRange").oninput = (e) => systems(+e.target.value);
    $("sysMetric").onchange = () => systems(+$("sysRange").value);
    $("sysCharts").onclick = (e) => {
      const svg = e.target.closest("svg");
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      systems(
        Math.round(
          Dynamics.clamp((((e.clientX - rect.left) / rect.width) * 960 - 60) / 875, 0, 1) *
            result.summary.duration,
        ),
      );
    };
    button("sysJump", () => inspect(+$("sysRange").value));
    let selection = [],
      page = 0;
    function pageOfRows() {
      const offset = page * 40;
      const rows = selection.slice(offset, offset + 40);
      $("records").innerHTML = table(
        [
          "Time",
          "Vehicle",
          "Mode",
          "Range (m)",
          "Speed (m/s)",
          "Draw (W)",
          "Charge (%)",
          "Temp (°C)",
          "Angle (°)",
          "Δv (m/s)",
        ],
        rows
          .map((r) =>
            row(
              '<button data-sample="' + r.time_s + '">' + clock(r.time_s) + "</button>",
              r.vehicle,
              r.mode,
              num(r.range_to_port_m, 3),
              num(Math.hypot(r.vx_m_s, r.vy_m_s, r.vz_m_s), 4),
              num(r.load_W),
              num(r.battery_pct),
              num(r.temperature_C),
              num(r.attitude_deg, 2),
              num(r.delta_v_m_s, 3),
            ),
          )
          .join(""),
      );
      $("rowCount").textContent = rows.length
        ? offset + 1 + "–" + (offset + rows.length) + " of " + selection.length
        : "No matching samples";
      $("prevRows").disabled = !page;
      $("nextRows").disabled = offset + 40 >= selection.length;
      $("filtered").disabled = !selection.length;
      $("records").scrollTop = 0;
    }
    function filter() {
      selection = records.filter(
        (r) =>
          (!$("filterWho").value || r.vehicle === $("filterWho").value) &&
          (!$("filterMode").value || r.mode === $("filterMode").value),
      );
      page = 0;
      pageOfRows();
    }
    $("filterWho").onchange = $("filterMode").onchange = filter;
    button("nextRows", () => {
      page++;
      pageOfRows();
    });
    button("prevRows", () => {
      page--;
      pageOfRows();
    });
    button("filtered", () => csv("selection", selection));
    $("records").onclick = (e) => {
      const el = e.target.closest("[data-sample]");
      if (el) {
        systems(+el.dataset.sample);
        $("systems").scrollIntoView();
      }
    };
    // Performance study: keep the same seeds across every grid point.
    let study = null,
      job = null,
      selected = -1;
    for (const id of ["axisX", "axisY"])
      $(id).innerHTML = Trades.axes.map((k) => option(k, fieldName(k))).join("");
    $("axisX").value = "span";
    $("axisY").value = "thrust";
    function cancelStudy() {
      if (job) job.cancelled = true;
      job = null;
      $("studyProgress").hidden = true;
      $("tradeRun").textContent = "Run study";
    }
    function previewGrid() {
      cancelStudy();
      study = null;
      selected = -1;
      $("tradeExport").disabled = true;
      $("heat").replaceChildren();
      $("candidate").innerHTML =
        "<h2>Candidate inspector</h2><p>Run the study, then select any cell to inspect confidence bounds and apply the new settings.</p>";
      try {
        const g = Trades.grid(p, $("axisX").value, $("axisY").value, +$("dimension").value);
        $("tradeRun").disabled = false;
        $("studyTitle").textContent = "Design space";
        $("studyStatus").textContent =
          g.plans.length +
          " designs · " +
          g.plans.length * +$("repeats").value +
          " simulations · initial seed " +
          p.seed;
        paintGrid(g, []);
      } catch (err) {
        $("tradeRun").disabled = true;
        $("studyStatus").textContent = err.message;
      }
    }
    for (const id of ["axisX", "axisY", "dimension", "repeats"]) $(id).onchange = previewGrid;
    function paintGrid(g, rows) {
      const metric = $("target").value;
      const data = rows.map((r) => r[metric]).filter(Number.isFinite);
      const hi = metric === "rate" ? 1 : Math.max(...data),
        lo = metric === "rate" ? 0 : Math.min(...data);
      let markup =
        '<div class="matrix" style="grid-template-columns:repeat(' +
        (g.xs.length + 1) +
        ',minmax(45px,1fr))"><small>↓ / →</small>' +
        g.xs.map((value) => "<b>" + value + "</b>").join("");
      for (const [j, y] of g.ys.entries()) {
        markup += "<b>" + y + "</b>";
        for (let i = 0; i < g.xs.length; i++) {
          const idx = j * g.xs.length + i,
            r = rows[idx],
            v = r?.[metric];
          const score = Number.isFinite(v) ? (v - lo) / (hi - lo || 1) : 0;
          const intensity = metric === "dv" || metric === "time" ? 1 - score : score;
          const text = metric === "rate" ? num(100 * v, 0, "%") : num(v, metric === "dv" ? 2 : 0);
          const bg = Number.isFinite(v)
            ? "rgba(53,198,170," + (0.05 + 0.48 * intensity) + ")"
            : "#152030";
          markup +=
            '<button aria-label="' +
            fieldName(g.a) +
            " " +
            g.xs[i] +
            ", " +
            fieldName(g.b) +
            " " +
            y +
            (r ? ", " + text : "") +
            '" style="background:' +
            bg +
            '" ' +
            (r ? 'data-cell="' + idx + '"' : "disabled") +
            ' aria-pressed="' +
            (selected === idx) +
            '">' +
            (r ? text : "·") +
            (r?.front ? " ★" : "") +
            "</button>";
        }
      }
      $("heat").innerHTML = markup + "</div>";
    }
    function candidate(idx) {
      if (!study) return;
      selected = idx;
      const r = study.rows[idx],
        g = study.g;
      $("candidate").innerHTML =
        "<h2>" +
        (r.front ? "★ Non-dominated design" : "Candidate design") +
        "</h2><dl>" +
        pair(fieldName(g.a), r.plan[g.a]) +
        pair(fieldName(g.b), r.plan[g.b]) +
        pair("Success", r.passed + " / " + r.n) +
        pair("Wilson 95%", num(100 * r.lower) + "–" + num(100 * r.upper) + "%") +
        pair("Fleet Δv", num(r.dv, 3, "m/s")) +
        pair("Survey time", num(r.science, 0, "s")) +
        pair("Duration", num(r.time, 0, "s")) +
        '</dl><p>Applying pins this flight and loads the candidate at its initial seed. Export this study first to retain all cells.</p><button class="primary" id="applyDesign">Apply candidate</button>';
      button("applyDesign", () => {
        pin();
        load(r.plan, "Design candidate", Math.min(r.plan.outbound, now()));
        switchTo("design");
      });
      paintGrid(g, study.rows);
    }
    $("heat").onclick = (e) => {
      const b = e.target.closest("[data-cell]");
      if (b) candidate(+b.dataset.cell);
    };
    $("target").onchange = () => {
      if (study) paintGrid(study.g, study.rows);
    };
    button("tradeExport", () => csv("study", Trades.report(study.rows, study.g.a, study.g.b)));
    button("tradeRun", () => {
      if (job) {
        previewGrid();
        $("studyStatus").textContent = "Study stopped. Run again to compute the complete grid.";
        return;
      }
      previewGrid();
      if ($("tradeRun").disabled) return;
      const g = Trades.grid(p, $("axisX").value, $("axisY").value, +$("dimension").value);
      const run = (job = { g, n: +$("repeats").value, rows: [] });
      $("tradeRun").textContent = "Stop";
      $("studyProgress").hidden = false;
      $("studyProgress").max = g.plans.length;
      $("studyProgress").value = 0;
      function cell() {
        if (run.cancelled) return;
        const rows = run.rows;
        rows.push(Trades.evaluate(g.plans[rows.length], run.n));
        $("studyProgress").value = rows.length;
        $("studyStatus").textContent = "Testing design " + rows.length + " of " + g.plans.length;
        paintGrid(g, rows);
        if (rows.length < g.plans.length) return setTimeout(cell, 0);
        Trades.rank(rows);
        study = run;
        cancelStudy();
        $("tradeExport").disabled = false;
        $("studyStatus").textContent =
          rows.length * run.n +
          " trials · " +
          rows.filter((r) => r.front).length +
          " non-dominated · select a cell";
        candidate(
          rows.indexOf(
            [...rows].sort((a, b) => b.rate - a.rate || b.science - a.science || a.dv - b.dv)[0],
          ),
        );
      }
      setTimeout(cell, 0);
    });
    function compare() {
      const net0 = N.analyze(base);
      const stats = (r) => [
        r.summary.recovered,
        r.summary.science,
        r.summary.totalDv,
        r.summary.duration,
        r.summary.minCharge,
        Math.max(...r.summary.craft.map((c) => c.high)),
      ];
      const a = stats(base).concat(net0.summary.delivered, net0.summary.dropped),
        b = stats(result).concat(net.summary.delivered, net.summary.dropped);
      const names = [
        "Docked",
        "Stereo (s)",
        "Fleet Δv (m/s)",
        "Duration (s)",
        "Min charge (%)",
        "Peak temperature (°C)",
        "Delivered (MB)",
        "Lost (MB)",
      ];
      const diff = T.fields
        .filter(([k]) => p[k] !== base.plan[k])
        .map(([k, n]) => n + " " + base.plan[k] + " → " + p[k]);
      if (base.plan.fault !== p.fault) diff.push(T.faults[base.plan.fault] + " → " + T.faults[p.fault]);
      if (JSON.stringify(base.plan.ops) !== JSON.stringify(p.ops)) diff.push("Command timeline changed");
      $("compare").innerHTML =
        '<p class="inset">' +
        (diff.join(" · ") ||
          "The pinned and active inputs match. Load a different scenario or apply a candidate.") +
        '</p><div class="scroll">' +
        table(
          ["Metric", "Pinned · " + safe(baseLabel), "Active · " + safe(title), "Change"],
          names
            .map((name, i) =>
              row(name, num(a[i], 3), num(b[i], 3), (b[i] > a[i] ? "+" : "") + num(b[i] - a[i], 3)),
            )
            .join(""),
        ) +
        "</div>" +
        profile(
          [base, result].map((r) => r.history.map((f) => f.craft[0].dv + f.craft[1].dv)),
          null,
          "m/s",
          undefined,
          ["Pinned Δv", "Active Δv"],
        );
    }
    button("pinBase", () => {
      pin();
      compare();
    });
    // Independent near-port trainer. A fixed step is shared by keyboard and touch.
    let flyFrame = 0,
      running = false,
      stamp = 0,
      bank = 0;
    const keys = new Set();
    const practiceCamera = Scene.create($("exterior"), Cinema.settings);
    practiceCamera.control("paths");
    $("trainingView").onchange = () => {
      const mode = $("trainingView").value;
      $("exterior").hidden = $("cameraNote").hidden = mode === "scope";
      $("port").hidden = mode !== "scope";
      if (mode === "scope") Cinema.stopRecording();
      $("practicebar").hidden = mode === "scope";
      practiceCamera.control(["top", "profile", "sweep"].includes(mode) ? mode : "home");
      paintFlight();
    };
    function paintPractice(v, a) {
      const craft = [0, 1].map((i) => {
        const controlled = i === v.id;
        return {
          mode: controlled
            ? v.status === "Docked"
              ? "Docked"
              : v.steady
                ? "Settling"
                : "Approach"
            : "Docked",
          angle: [0, 0, 0],
          state: controlled ? v.state.slice() : [...T.geometry(p, i).dock, 0, 0, 0],
          portRange: controlled ? a.range : 0,
          speed: controlled ? a.speed : 0,
        };
      });
      const t = (v.source ?? T.geometry(p, v.id).gateTime) + a.elapsed + (running ? bank : 0);
      practiceCamera.paint({ plan: p, history: [{ craft, t }] }, 0);
    }
    function stopFlight() {
      running = false;
      cancelAnimationFrame(flyFrame);
      keys.clear();
      $("fly").textContent = "Start";
      document.querySelectorAll("[data-key]").forEach((b) => b.classList.remove("lit"));
    }
    const tips = {
      auto: "Autopilot closes the gap and corrects both lateral axes. Switch modes at any point.",
      assist:
        "Use Q to advance and E to back away. Lateral correction and braking are automatic when you release the keys.",
      manual:
        "Hold a control to accelerate. Releasing it leaves the vehicle coasting. Use Space to brake. W/S control normal motion and A/D control radial motion.",
      brake: "Velocity damping is active. Choose Assisted or Manual to resume translation.",
    };
    function updateMode() {
      document.querySelectorAll("[data-key]").forEach((b) => b.classList.remove("lit"));
      $("pilotHelp").textContent = tips[$("steering").value];
      document
        .querySelectorAll("[data-key]")
        .forEach((b) => (b.disabled = !["manual", "assist"].includes($("steering").value)));
    }
    $("steering").onchange = () => {
      keys.clear();
      updateMode();
    };
    button("brake", () => {
      $("steering").value = "brake";
      $("steering").onchange();
    });
    function paintFlight() {
      if (!flight) return;
      const v = flight,
        a = Pilot.info(v),
        done = !["Ready", "Flying"].includes(v.status);
      const state = !running && v.status === "Flying" ? "Paused" : v.status;
      if ($("port").hidden) paintPractice(v, a);
      else
        Instruments.scope($("port"), { ...a, status: state, vehicle: T.vehicles[v.id], pass: a.aligned });
      $("pilotStatus").textContent = state + " · " + num(a.elapsed, 1, "s");
      $("fly").textContent = running ? "Pause" : done ? "Retry" : v.tick ? "Resume" : "Start";
      $("pAbort").disabled = done;
      $("flightCSV").disabled = !v.path.length;
      $("pilotRead").innerHTML =
        pair("Axial gap", num(a.gap * 1000, 1, "mm")) +
        pair("Lateral miss", num(a.radial * 1000, 1, "mm")) +
        pair("Speed", num(a.speed * 1000, 1, "mm/s")) +
        pair("Closing", num(a.close * 1000, 1, "mm/s")) +
        pair("Braking distance", num(a.stopping * 1000, 1, "mm")) +
        pair("Remaining Δv", num(v.fuel, 3, "m/s")) +
        pair("Stable time", num(v.steady * 0.1, 1, "/ 3 s"));
      $("instructor").textContent =
        (v.source == null ? "Practice start" : "Flight state at " + clock(v.source)) +
        " · " +
        (v.status === "Docked"
          ? "Captured. You held both tolerances for three seconds."
          : done
            ? v.status + ". Reset or retry to make another attempt."
            : a.aligned
              ? "Hold steady inside the capture window."
              : a.stopping > a.gap
                ? "Brake now. The predicted stop lies past the port."
                : a.radial > 0.05
                  ? "Move the tracked dot toward the green ring."
                  : "Lateral alignment is good. Approach slowly and brake inside the ring.");
    }
    function resetFlight() {
      stopFlight();
      updateMode();
      $("fly").disabled = false;
      $("trainingView").disabled = false;
      try {
        flight = Pilot.begin(result, +$("pilotWho").value, $("lesson").value);
        paintFlight();
      } catch (err) {
        flight = null;
        $("trainingView").value = "scope";
        $("trainingView").onchange();
        $("trainingView").disabled = true;
        $("instructor").textContent = err.message;
        $("fly").disabled = true;
        $("flightCSV").disabled = true;
        $("pAbort").disabled = true;
        $("pilotStatus").textContent = "Unavailable";
        $("pilotRead").replaceChildren();
        $("port").width = $("port").width;
      }
    }
    function runFlight(now) {
      if (!running) return;
      bank += Math.min(0.25, (now - stamp) / 1000) * Number($("pSpeed").value);
      stamp = now;
      while (bank >= Pilot.dt) {
        const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
        Pilot.step(flight, $("steering").value, [axis("d", "a"), axis("e", "q"), axis("w", "s")]);
        bank -= Pilot.dt;
        if (flight.status !== "Flying") {
          stopFlight();
          break;
        }
      }
      paintFlight();
      if (running) flyFrame = requestAnimationFrame(runFlight);
    }
    button("fly", () => {
      if (running) {
        stopFlight();
        paintFlight();
        return;
      }
      if (!flight || !["Ready", "Flying"].includes(flight.status)) resetFlight();
      if (!flight) return;
      running = true;
      bank = 0;
      stamp = performance.now();
      $("fly").textContent = "Pause";
      flyFrame = requestAnimationFrame(runFlight);
    });
    button("newAttempt", resetFlight);
    $("pilotWho").onchange = $("lesson").onchange = resetFlight;
    button("pAbort", () => {
      stopFlight();
      flight.status = "Aborted";
      paintFlight();
    });
    button("flightCSV", () => csv("training", flight.path));
    function key(name, down) {
      const btn = document.querySelector('[data-key="' + name + '"]');
      if (!btn || btn.disabled) return;
      btn.classList.toggle("lit", down);
      if (down) keys.add(name);
      else keys.delete(name);
    }
    document.querySelectorAll("[data-key]").forEach((b) => {
      b.onpointerdown = (e) => {
        b.setPointerCapture(e.pointerId);
        key(b.dataset.key, true);
      };
      b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => key(b.dataset.key, false);
    });
    document.addEventListener("keydown", (e) => {
      if (
        current() !== "pilot" ||
        document.querySelector("dialog[open]") ||
        e.target.closest("input,select,textarea") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.code === "Space" && running) {
        e.preventDefault();
        $("brake").click();
      } else if (/^[wasdqe]$/i.test(e.key)) {
        e.preventDefault();
        key(e.key.toLowerCase(), true);
      }
    });
    document.addEventListener("keyup", (e) => {
      if (/^[wasdqe]$/i.test(e.key)) key(e.key.toLowerCase(), false);
    });
    window.addEventListener("blur", () => {
      if (running) {
        stopFlight();
        paintFlight();
      }
      keys.clear();
    });
    new ResizeObserver(() => {
      if (current() === "pilot") paintFlight();
    }).observe($("port"));
    function tab(id) {
      stopPlanet();
      stopFlight();
      if (id === "systems") {
        systems(now());
        filter();
      }
      if (id === "ground") {
        if (!passes) generatePasses();
        showGround(now());
      }
      if (id === "pilot") {
        if (flight) paintFlight();
        else resetFlight();
      }
      if (id === "design") compare();
    }
    function prepareProject(data) {
      exercise = null;
      pin(T.simulate(data.comparison), "Project baseline");
      $("pilotWho").value = data.pilot;
      $("lesson").value = data.lesson;
      $("steering").value = "auto";
      $("trainingView").value = "external";
      flight = null;
      $("trainingView").onchange();
    }
    return { bind, frame, tab, freeze, practiceCamera, prepareProject, comparison: () => base.plan };
  }
  return { create };
})();
