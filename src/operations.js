"use strict";
const Operations = (() => {
  const $ = (id) => document.getElementById(id),
    F = Fleet,
    R = Recovery,
    T = Tandem,
    X = Experiment;
  const fmt = (x, n = 1) => (Number.isFinite(x) ? x.toFixed(n) : "—");
  const safe = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const stamp = (v) =>
    v === null
      ? "—"
      : [Math.floor(v / 3600), Math.floor(v / 60) % 60, Math.floor(v % 60)]
          .map((x) => String(x).padStart(2, "0"))
          .join(":");
  const opt = (v, s) => '<option value="' + safe(v) + '">' + safe(s) + "</option>";
  const tr = (...cells) => "<tr>" + cells.map((s) => "<td>" + s + "</td>").join("") + "</tr>";
  const table = (labels, body) =>
    '<div class="op-table"><table><thead><tr>' +
    labels
      .split("|")
      .map((s) => "<th>" + s + "</th>")
      .join("") +
    "</tr></thead><tbody>" +
    body +
    "</tbody></table></div>";
  const action = (k, i, s, active = false) =>
    "<button data-" + k + '="' + i + '"' + (active ? ' aria-pressed="true"' : "") + ">" + s + "</button>";
  const stats = (xs) =>
    '<div class="op-stats">' +
    xs.map(([s, v]) => "<div><small>" + s + "</small><b>" + v + "</b></div>").join("") +
    "</div>";
  const text = (id, value) => ($(id).textContent = value);
  const on = (id, fn) => ($(id).onclick = fn);
  function toggle(id, key, value) {
    for (const el of $(id).querySelectorAll("[data-" + key + "]"))
      el.setAttribute("aria-pressed", el.dataset[key] === value);
  }
  function watch(id, key, fn) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("[data-" + key + "]");
      if (b) fn(b.dataset[key]);
    });
  }
  function timeline(prefix, paint) {
    let t = 0,
      max = 0,
      raf = 0,
      previous = 0;
    const btn = $(prefix + "Play"),
      seek = $(prefix + "Seek");
    function pause() {
      cancelAnimationFrame(raf);
      raf = 0;
      btn.textContent = "Play";
    }
    function set(v) {
      t = Math.min(max, Math.max(0, v));
      seek.value = Math.floor(t);
      text(prefix + "Time", stamp(t));
      paint(t);
    }
    function tick(now) {
      if (document.querySelector("dialog[open]") || document.hidden) {
        pause();
        return;
      }
      if (now - previous >= 32) {
        const dt = Math.min(250, now - previous);
        previous = now;
        set(t + (dt / 1000) * Number($(prefix + "Rate").value));
      }
      if (t >= max) pause();
      else raf = requestAnimationFrame(tick);
    }
    btn.onclick = () => {
      if (raf) {
        pause();
        return;
      }
      if (t >= max) set(0);
      btn.textContent = "Pause";
      previous = performance.now();
      raf = requestAnimationFrame(tick);
    };
    seek.oninput = () => {
      pause();
      set(+seek.value);
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
    });
    return {
      pause,
      seek(v) {
        pause();
        set(v);
      },
      start(n, v) {
        pause();
        max = n;
        seek.max = n;
        set(v);
      },
      paint: () => set(t),
      now: () => t,
    };
  }
  function create({ load, inspect, download, clock, switchTo }) {
    const csv = (name, rows) => download("Tandem-" + name + ".csv", X.csv(rows), "text/csv");
    const json = (name, data) =>
      download("Tandem-" + name + ".json", JSON.stringify(data, null, 2) + "\n", "application/json");
    let active, title, current;
    let fleet,
      config = F.defaults(),
      focused = 0,
      picking = false,
      editing = -1,
      tracks = true,
      page = "targets",
      highlight = -1;
    const atlas = Atlas.create(
      $("fCanvas"),
      (i) => selectCraft(i, false),
      (lat, lon) => {
        const form = $("fTarget").elements;
        form.namedItem("lat").value = fmt(lat, 4);
        form.namedItem("lon").value = fmt(lon, 4);
        picking = false;
        $("fLocation").showModal();
        fTime.paint();
      },
    );
    const fTime = timeline("f", paintFleet);
    function mapMode(type) {
      atlas.mode(type);
      toggle("fViews", "map", type);
      $("fPlus").disabled = $("fMinus").disabled = type === "flat";
      fTime.paint();
    }
    watch("fViews", "map", mapMode);
    $("fCanvas").addEventListener("pointerup", () => {
      if (!atlas.flat() && !atlas.isFollowing()) toggle("fViews", "map", "globe");
    });
    on("fOrbits", () => {
      tracks = !tracks;
      $("fOrbits").setAttribute("aria-pressed", tracks);
      fTime.paint();
    });
    on("fPlus", () => {
      atlas.scale(1.18);
      fTime.paint();
    });
    on("fMinus", () => {
      atlas.scale(1 / 1.18);
      fTime.paint();
    });
    on("fPhoto", () => {
      $("fCanvas").toBlob((blob) => {
        if (blob) download("Tandem-fleet.png", blob, "image/png");
      }, "image/png");
    });
    function selectCraft(i, follow) {
      focused = i;
      $("fCraft").value = String(i);
      if (follow && !atlas.flat()) mapMode("follow");
      else fTime.paint();
    }
    $("fCraft").onchange = () => selectCraft(+$("fCraft").value, true);
    const hues = {
      Idle: "#35475e",
      Reserve: "#e77670",
      Forward: "#b5a3ff",
      Relay: "#b5a3ff",
      Downlink: "#71e9b3",
      Image: "#ffb26a",
    };
    function lanes() {
      const n = fleet.frames.length - 1;
      $("fTracks").innerHTML = fleet.craft
        .map((k, i) => {
          let chunks = "",
            start = 0;
          for (let a = 1; a <= n; a++) {
            const f = fleet.frames[start].state[i],
              g = fleet.frames[a].state[i];
            if (a === n || f.light !== g.light || f.mode !== g.mode) {
              const shade = f.mode === "Idle" && !f.light ? "#1e2a3e" : hues[f.mode];
              chunks +=
                '<i style="flex:' +
                (a - start) +
                ";background:" +
                shade +
                '" title="' +
                stamp(start * F.step) +
                " · " +
                f.mode +
                '"></i>';
              start = a;
            }
          }
          return (
            '<button type="button" data-lane="' +
            i +
            '" aria-label="Seek ' +
            k.name +
            ' timeline"><b>' +
            k.name +
            "</b><span>" +
            chunks +
            "</span></button>"
          );
        })
        .join("");
    }
    $("fTracks").onclick = (e) => {
      const button = e.target.closest("[data-lane]");
      if (!button) return;
      const rect = button.querySelector("span").getBoundingClientRect();
      selectCraft(+button.dataset.lane, true);
      if (e.detail && e.clientX >= rect.x)
        fTime.seek(((e.clientX - rect.x) / rect.width) * fleet.summary.duration);
    };
    function log() {
      const mode = $("fFilter").value;
      const items = fleet.events.map((e, k) => {
        if (mode !== "All" && mode !== e.type) return "";
        return (
          '<button data-event="' +
          k +
          '"><time>' +
          stamp(e.time_s) +
          "</time><span><b>" +
          safe(e.vehicle) +
          " · " +
          safe(e.type) +
          "</b><small>" +
          safe(e.text) +
          "</small></span></button>"
        );
      });
      $("fEvents").innerHTML = items.join("") || '<p class="op-section">No events in this filter.</p>';
      highlight = -1;
    }
    $("fFilter").onchange = () => {
      log();
      fTime.paint();
    };
    watch("fEvents", "event", (k) => {
      const e = fleet.events[+k],
        i = fleet.craft.findIndex((s) => s.name === e.vehicle);
      if (i >= 0) selectCraft(i, true);
      fTime.seek(e.type === "Image" || e.type === "Delivered" ? Math.max(0, e.time_s - F.step) : e.time_s);
      if (window.innerWidth < 880) $("fCanvas").scrollIntoView({ block: "center" });
    });
    on("fMoment", () => {
      const links = fleet.events.filter((e) => ["Downlink", "Forward"].includes(e.type));
      const e = links.find((x) => x.time_s > fTime.now()) || links[0];
      if (e) {
        selectCraft(
          fleet.craft.findIndex((k) => k.name === e.vehicle),
          true,
        );
        fTime.seek(e.time_s);
      }
    });
    function paintFleet(t) {
      if (!fleet || current !== "fleet") return;
      const f = fleet.frames[Math.floor(t / F.step)],
        s = f.state[focused],
        k = fleet.craft[focused];
      const q = atlas.draw(fleet, f, t, focused, picking, tracks);
      if (!q) return;
      text("fTag", k.name + "   /   " + s.mode.toUpperCase() + "  ·  " + (s.light ? "SUN" : "ECLIPSE"));
      text("fPosition", fmt(q.lat, 2) + "° lat   " + fmt(q.lon, 2) + "° lon");
      text("fClock", " / " + stamp(fleet.summary.duration));
      text(
        "fHint",
        picking
          ? "Select a point on Earth or press Escape."
          : atlas.flat()
            ? "Tracks show ± half an orbit. Click a satellite."
            : "Drag Earth or select a satellite. Orbital height is exaggerated.",
      );
      const pickLabel = picking ? "Cancel pick" : "+ Target";
      if ($("fAdd").textContent !== pickLabel) text("fAdd", pickLabel);
      $("fTracks").style.setProperty("--cursor", (100 * t) / fleet.summary.duration + "%");
      const jobs = fleet.summary.requests;
      const dest =
        s.target >= 0
          ? fleet.jobs[s.target].name
          : s.station >= 0
            ? (s.peer >= 0 ? fleet.craft[s.peer].name + " / " : "") + fleet.stations[s.station].name
            : "No active link";
      const status =
        stats([
          ["Charge", fmt(s.charge) + "%"],
          ["Buffer", fmt(s.queue) + " MB"],
          ["Delivered", f.completed + " / " + jobs],
          ["Fleet data", fmt(f.delivered) + " MB"],
        ]) +
        '<div class="op-contact"><i class="op-dot" style="background:' +
        (hues[s.mode] || "#aaa") +
        '"></i>' +
        safe(k.name + " · " + s.mode + " · " + dest) +
        "</div>";
      if ($("fNow").dataset.last !== status) {
        $("fNow").innerHTML = status;
        $("fNow").dataset.last = status;
      }
      let i = -1;
      for (let j = 0; j < fleet.events.length && fleet.events[j].time_s <= t; j++)
        if ($("fFilter").value === "All" || fleet.events[j].type === $("fFilter").value) i = j;
      if (i !== highlight) {
        const list = $("fEvents"),
          el = list.querySelector('[data-event="' + i + '"]');
        list.querySelector("[aria-current]")?.removeAttribute("aria-current");
        highlight = i;
        if (el) {
          el.setAttribute("aria-current", "true");
          if (!list.matches(":hover")) list.scrollTop = el.offsetTop - list.clientHeight * 0.38;
        } else list.scrollTop = 0;
      }
    }
    function simulate(next, start = 0) {
      const fresh = F.run(active, next);
      fleet = fresh;
      config = fleet.o;
      focused = Math.min(focused, fleet.craft.length - 1);
      picking = false;
      const s = fleet.summary;
      text(
        "fNote",
        s.satellites +
          " spacecraft · " +
          config.planes +
          " planes · starts after " +
          title +
          " at T+" +
          stamp(s.begin) +
          ". Forecast at " +
          config.hours +
          " h — " +
          s.completed +
          "/" +
          s.requests +
          " targets delivered · " +
          s.score +
          "/" +
          s.possible +
          " points.",
      );
      $("fCraft").innerHTML = fleet.craft
        .map((k) => opt(k.id, k.name + " · Plane " + (k.plane + 1)))
        .join("");
      $("fCraft").value = String(focused);
      $("fPreset").value =
        Object.keys(F.themes).find(
          (name) => JSON.stringify(F.points(name)) === JSON.stringify(config.targets),
        ) || "";
      $("fMoment").disabled = !fleet.events.some((e) => ["Downlink", "Forward"].includes(e.type));
      $("fCSV").disabled = !s.requests;
      $("fLog").disabled = !fleet.events.length;
      lanes();
      log();
      fTime.start(s.duration, start);
      results(page);
    }
    function reason(j) {
      if (j.delivered !== null) return "Delivered";
      if (j.captured !== null) return "On board";
      if (!j.opportunities) return "Outside footprint";
      if (config.dayOnly && !j.litSlots) return "Dark passes";
      if (!active.plan.payload) return "Camera off";
      if (active.plan.storage < (active.plan.payload * F.step) / 8) return "File too large";
      return "Busy, full or in reserve";
    }
    function results(which) {
      page = which;
      toggle("fPages", "page", page);
      const s = fleet.summary;
      let body = "";
      if (page === "targets") {
        body =
          "<p>Forecast for the full run. Each image takes one 10 s slot. A target earns its priority points once the entire file reaches Earth. Select a time to inspect the transfer.</p>";
        const jump = (t, i) => (t === null ? "—" : action("job", i + "-" + t, stamp(t)));
        body += table(
          "Target|Priority|Access|Captured|Received|Result|Edit",
          fleet.jobs
            .map((j) =>
              tr(
                action("locate", j.id, safe(j.name)),
                j.priority,
                j.opportunities * F.step + " s",
                jump(j.captured, j.id),
                jump(j.delivered, j.id),
                reason(j),
                action("edit", j.id, "Edit") + " " + action("remove", j.id, "Remove"),
              ),
            )
            .join(""),
        );
        if (!s.requests) body += "<p>Add a target above or select a collection.</p>";
      } else if (page === "network") {
        body =
          "<p>One receiver serves one transmission per slot. A contested slot has more than one eligible source. Relay data is part of the received total.</p>";
        body += table(
          "Station|Availability|Contact used|Received|Via relay|Contested",
          fleet.stations
            .map((v, j) =>
              tr(
                safe(v.name),
                config.disabled.includes(j)
                  ? "Offline"
                  : j === config.outage
                    ? stamp(config.start * 60) + " outage"
                    : "Enabled",
                v.seconds + " s",
                fmt(v.received, 2) + " MB",
                fmt(v.relayed, 2) + " MB",
                v.conflicts + " slots",
              ),
            )
            .join(""),
        );
      } else if (page === "ledger") {
        const e = s.initial + s.generated - s.delivered - s.waiting;
        body = stats([
          ["Inherited", fmt(s.initial, 2) + " MB"],
          ["New images", fmt(s.generated, 2) + " MB"],
          ["Received", fmt(s.delivered, 2) + " MB"],
          ["Remaining", fmt(s.waiting, 2) + " MB"],
        ]);
        body +=
          "<p>Incoming + generated − delivered − remaining = " +
          e.toExponential(2) +
          " MB. K01 inherits the recorder balance and the lower final deputy charge. Other spacecraft start with empty recorders and the plan’s starting charge.</p>";
        body += table(
          "Spacecraft|Pictures|Sent|Remaining|Min. charge|Reserve mode",
          fleet.resources
            .map((v, i) =>
              tr(
                fleet.craft[i].name,
                v.pictures,
                fmt(v.sent) + " MB",
                fmt(v.queue) + " MB",
                fmt(v.min) + "%",
                v.safeSeconds + " s",
              ),
            )
            .join(""),
        );
      } else {
        body =
          "<p>Rerun with the same targets, time span and receiver outages. Each row changes only the named setting. Last receipt is the time of the last complete image, even if some targets remain unfinished.</p>";
        const scenarios = [
          ["Current", null],
          ["Single craft", { planes: 1, perPlane: 1 }],
          ["Direct only", { relay: false }],
          ["Relay enabled", { relay: true }],
          ["Highest elevation", { policy: "nearest" }],
          ["Downlink first", { policy: "delivery" }],
          ["Sunlit only", { dayOnly: true }],
        ];
        body += table(
          "Strategy|Captured|Delivered|Last receipt|Points|Through relay|Min. charge",
          scenarios
            .map(([label, change]) => {
              const q = change ? F.run(active, { ...config, ...change }, false).summary : s;
              return tr(
                label,
                q.captured,
                q.completed,
                q.lastReceipt == null ? "—" : q.lastReceipt + " s",
                q.score + " / " + q.possible,
                fmt(q.relayed) + " MB",
                fmt(q.minCharge) + "%",
              );
            })
            .join(""),
        );
      }
      $("fResults").innerHTML = body;
    }
    watch("fPages", "page", results);
    watch("fResults", "job", (code) => {
      const [id, t] = code.split("-").map(Number);
      selectCraft(fleet.jobs[id].owner, true);
      fTime.seek(t - F.step);
      $("fCanvas").scrollIntoView({ block: "center" });
    });
    watch("fResults", "locate", (i) => {
      const j = fleet.jobs[i];
      mapMode("globe");
      atlas.center(j.lat, j.lon);
      fTime.paint();
      $("fCanvas").scrollIntoView({ block: "center" });
    });
    watch("fResults", "edit", (i) => edit(+i));
    watch("fResults", "remove", (i) =>
      simulate({ ...config, targets: config.targets.filter((_, j) => j !== +i) }),
    );
    $("fPreset").innerHTML =
      '<option value="" disabled>Custom targets</option>' +
      Object.keys(F.themes)
        .map((s) => opt(s, s))
        .join("");
    $("fPreset").onchange = (e) => simulate({ ...config, targets: F.points(e.target.value) });
    function edit(index) {
      if (index < 0 && config.targets.length >= 24) {
        text("fNote", "Remove a target before adding another. The limit is 24.");
        return;
      }
      fTime.pause();
      editing = index;
      text("fEditing", index < 0 ? "Add observation target" : "Edit observation target");
      text("fLocError", "");
      const q = fleet.craft[focused].path.sample(fleet.summary.begin + fTime.now());
      const j = config.targets[index] || {
        name: "Site " + (config.targets.length + 1),
        lat: fmt(q.lat, 4),
        lon: fmt(q.lon, 4),
        priority: 3,
      };
      for (const key of ["name", "lat", "lon", "priority"])
        $("fTarget").elements.namedItem(key).value = j[key];
      $("fLocation").showModal();
    }
    on("fAdd", () => {
      if (picking) {
        picking = false;
        fTime.paint();
      } else edit(-1);
    });
    on("fPick", () => {
      $("fLocation").close();
      picking = true;
      fTime.paint();
      $("fCanvas").scrollIntoView({ block: "center" });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && picking) {
        picking = false;
        fTime.paint();
      }
    });
    $("fTarget").onsubmit = (e) => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget),
        targets = config.targets.slice();
      targets[editing < 0 ? targets.length : editing] = {
        name: fields.get("name").trim(),
        lat: +fields.get("lat"),
        lon: +fields.get("lon"),
        priority: +fields.get("priority"),
      };
      try {
        simulate({ ...config, targets });
        $("fLocation").close();
      } catch (e) {
        text("fLocError", e.message);
      }
    };
    function populate(o) {
      text("fError", "");
      text(
        "fSeed",
        active.plan.altitude +
          " km · " +
          active.plan.inclination +
          "° inclination · " +
          active.plan.radio +
          " Mb/s peak · " +
          active.plan.storage +
          " MB per recorder",
      );
      const fields = $("fSetup").elements;
      fields.outage.innerHTML = opt(-1, "No outage") + fleet.stations.map((s, i) => opt(i, s.name)).join("");
      for (const key of ["planes", "perPlane", "hours", "angle", "policy", "outage", "start", "length"])
        fields.namedItem(key).value = o[key];
      fields.dayOnly.value = Number(o.dayOnly);
      fields.relay.checked = o.relay;
      $("fSites").innerHTML = fleet.stations
        .map(
          (s, i) =>
            '<label><input type="checkbox" value="' +
            i +
            '" ' +
            (o.disabled.includes(i) ? "" : "checked") +
            ">" +
            safe(s.name) +
            "</label>",
        )
        .join("");
    }
    on("fConfigure", () => {
      fTime.pause();
      populate(config);
      $("fConfig").showModal();
    });
    on("fDefaults", () => populate(F.defaults()));
    $("fSetup").onsubmit = (e) => {
      e.preventDefault();
      const fields = e.currentTarget.elements,
        patch = { ...config };
      for (const key of ["planes", "perPlane", "hours", "angle", "outage", "start", "length"])
        patch[key] = +fields.namedItem(key).value;
      patch.policy = fields.policy.value;
      patch.dayOnly = !!Number(fields.dayOnly.value);
      patch.relay = fields.relay.checked;
      patch.disabled = [...$("fSites").querySelectorAll("input:not(:checked)")].map((el) => +el.value);
      try {
        simulate(patch);
        $("fConfig").close();
      } catch (e) {
        text("fError", e.message);
      }
    };
    on("fCSV", () => csv("targets", F.rows(fleet)));
    on("fLog", () => csv("events", fleet.events));
    on("fSave", () => download("Tandem-fleet.json", F.encode(fleet), "application/json"));
    on("fOpen", () => {
      fTime.pause();
      $("fFile").click();
    });
    let importGeneration = 0;
    $("fFile").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const generation = ++importGeneration;
      try {
        if (file.size > 65536) throw Error("Fleet files must be under 64 KB.");
        const item = F.decode(await file.text());
        if (importGeneration !== generation) return;
        load(item.plan, "Imported fleet", 0);
        config = item.config;
        switchTo("fleet");
      } catch (e) {
        if (importGeneration === generation) text("fNote", "Could not open fleet. " + e.message);
      }
    };
    new ResizeObserver(() => {
      if (current === "fleet" && fleet) fTime.paint();
    }).observe($("fCanvas"));
    let base,
      alternate,
      cases = [],
      choice,
      views,
      job = null,
      pairs = [],
      reference,
      example = false;
    const rTime = timeline("r", paintPair);
    function renderPair(sim, view, panel, t) {
      const end = sim.summary.duration,
        at = Math.min(t, end),
        idx = Math.floor(at);
      view.paint(sim, idx, at - idx);
      const f = sim.history[idx];
      const status = f.craft
        .map(
          (v, i) =>
            '<span><b class="' +
            (i ? "amber" : "ice") +
            '">' +
            T.vehicles[i] +
            "</b> " +
            safe(v.mode) +
            " · " +
            (v.portRange < 1 ? fmt(1000 * v.portRange, 1) + " mm" : fmt(v.portRange, 2) + " m") +
            "</span>",
        )
        .join("");
      $(panel).innerHTML = status + (t > end ? "<small>Held at " + clock(end) + "</small>" : "");
    }
    function paintPair(t) {
      if (!views || !base || !alternate || current !== "recovery") return;
      renderPair(base, views[0], "rInfoA", t);
      renderPair(alternate, views[1], "rInfoB", t);
    }
    function clearPairs() {
      job = null;
      pairs = [];
      $("rCSV").disabled = true;
      $("rN").disabled = false;
      text("rRun", "Run pairs");
      text(
        "rPairs",
        "Replay the two plans on matched seeds, excluding the seed used to choose the alternative. Count gains and regressions separately.",
      );
      text("rSeeds", "");
    }
    function listCases() {
      const filter = $("rFilter").value;
      const shown = cases
        .map((v, i) =>
          filter && filter !== v.kind
            ? ""
            : tr(
                action("case", i, safe(v.label), choice === v),
                v.kind,
                v.summary.recovered + "/2",
                v.passes + "/8",
                fmt(v.summary.totalDv, 3),
              ),
        )
        .join("");
      $("rOptions").innerHTML = shown
        ? table("Try|Class|Locks|Checks|Δv (m/s)", shown)
        : "<p>No matching intervention. Try a manual reset below.</p>";
    }
    const explanation = () => {
      const a = base.summary,
        issue = a.craft.find((v) => v.reason),
        w = base.events.find((e) => e.kind === "warn");
      const note = issue
        ? issue.name + " · " + issue.reason + (issue.attempt?.reason ? " (" + issue.attempt.reason + ")" : "")
        : a.success
          ? "Flight objectives met. Compare engineering margins."
          : "Stereo time is below the required duration.";
      return (
        (example ? "Sandbox example · " : "Active flight · ") +
        reference +
        " — " +
        note +
        (w ? " · First warning at " + clock(w.t) + "." : "")
      );
    };
    function choose(item, keepValidation = false) {
      if (!item) return;
      if (!keepValidation) {
        choice = item;
        clearPairs();
        listCases();
      }
      alternate = T.simulate(item.plan);
      const a = base.summary,
        b = alternate.summary;
      text("rBase", reference + " · " + a.recovered + "/2");
      text("rAlt", choice.label + " · " + b.recovered + "/2");
      text("rNote", explanation());
      const x = Network.analyze(base).summary,
        y = item.network;
      const values = [
        ["Mission", a.success ? "Pass" : "Miss", b.success ? "Pass" : "Miss"],
        ["Latches", a.recovered, b.recovered],
        ["Stereo (s)", a.science, b.science],
        ["Finish", clock(a.duration), clock(b.duration)],
        ["Total Δv (m/s)", fmt(a.totalDv, 3), fmt(b.totalDv, 3)],
        ["Min. charge", fmt(a.minCharge) + "%", fmt(b.minCharge) + "%"],
        ["Delivered (MB)", fmt(x.delivered), fmt(y.delivered)],
        ["Dropped (MB)", fmt(x.dropped), fmt(y.dropped)],
      ];
      $("rDelta").innerHTML = table("Measure|Reference|Alternative", values.map((v) => tr(...v)).join(""));
      const misses = item.checks.filter((r) => !r[1]).map((r) => r[0]);
      $("rChanges").innerHTML =
        '<p class="ops-kicker">CHANGES</p>' +
        choice.edits.map((x) => "<p>" + safe(x) + "</p>").join("") +
        '<p class="' +
        (misses.length ? "amber" : "good") +
        '">' +
        (misses.length ? "Check · " + misses.join(" / ") : "All eight engineering checks pass") +
        "</p>";
      const fail = base.events.find((e) => e.kind === "bad"),
        warn = base.events.find((e) => e.kind === "warn");
      $("rFault").disabled = !warn && !fail;
      let t = fail?.t ?? Math.min(a.duration, b.duration);
      if (fail?.t > Math.max(...b.craft.map((v) => v.finish || 0))) t = Math.min(t, b.duration + 1);
      rTime.start(Math.max(a.duration, b.duration), Math.max(0, t));
    }
    function screen() {
      const key = $("rCase").value;
      example = !!key;
      reference = key || title;
      base = example ? T.simulate(T.presets[key]) : active;
      if (!views)
        views = ["rA", "rB"].map((k) =>
          Scene.create($(k), { ...Cinema.settings, clean: true, scope: false, grid: false }),
        );
      views.forEach((v) => v.control("home"));
      $("rCamera").value = "home";
      const first = base.events.find((e) => e.kind === "warn" && T.vehicles.includes(e.who));
      $("rWhich").value = first?.who === "Aster" ? "0" : "1";
      $("rAt").value = Math.min(3600, (first?.t ?? T.geometry(base.plan, 1).capture) + 5);
      $("rFilter").value = "";
      cases = R.search(base);
      choose(cases[0]);
    }
    $("rCase").onchange = screen;
    $("rFilter").onchange = () => {
      const f = $("rFilter").value,
        first = cases.find((v) => !f || v.kind === f);
      if (first) choose(first);
      else listCases();
    };
    watch("rOptions", "case", (i) => choose(cases[+i]));
    on("rApply", () => {
      const t = Math.floor(Math.min(rTime.now(), alternate.summary.duration));
      load(alternate.plan, "Recovery plan", t);
    });
    on("rDownload", () =>
      download("Tandem-alternative.json", X.serialize(alternate.plan), "application/json"),
    );
    on("rFault", () =>
      rTime.seek(Math.max(0, (base.events.find((e) => ["warn", "bad"].includes(e.kind))?.t || 0) - 2)),
    );
    on("rReturn", () => {
      const at = [base, alternate].flatMap((s) =>
        s.events.filter((e) => e.text === "Approach").map((e) => e.t),
      );
      rTime.seek(
        at.length
          ? Math.max(0, Math.min(...at) - 3)
          : Math.max(0, Math.min(base.summary.duration, alternate.summary.duration) - 60),
      );
    });
    $("rCamera").onchange = (e) => views.forEach((v) => v.control(e.target.value));
    $("rReset").onsubmit = (e) => {
      e.preventDefault();
      try {
        const c = R.manual(base, +$("rWhich").value, +$("rAt").value);
        cases = [c, ...cases.filter((x) => x.label !== c.label)];
        $("rFilter").value = "";
        choose(c);
      } catch (e) {
        text("rNote", e.message);
      }
    };
    function pairReport() {
      const a = R.summarize(pairs);
      const pct = (v) => fmt(v * 100) + "%",
        interval = (v) => pct(v.rate) + " (" + pct(v.lower) + " – " + pct(v.upper) + ")";
      $("rPairs").innerHTML =
        stats([
          ["Gains", a.wins],
          ["Losses", a.losses],
          ["Unchanged", a.unchanged],
          ["Success Δ", fmt(a.delta * 100) + " pp"],
        ]) +
        "<p>Reference " +
        interval(a.before) +
        " · Alternative " +
        interval(a.after) +
        ". Separate 95% Wilson intervals describe each success fraction. They do not measure uncertainty in the paired difference.</p>";
      $("rSeeds").innerHTML =
        '<p class="op-caption">Select a trial to replay both sides. Green indicates a gain, orange a loss and grey an unchanged outcome. The main flight remains untouched.</p><div class="op-buttons">' +
        pairs
          .map(
            ({ before: a, after: b }, i) =>
              '<button class="' +
              (a.success === b.success ? "" : b.success ? "good" : "amber") +
              '" data-pair="' +
              i +
              '">' +
              (i + 1) +
              (a.success === b.success ? " =" : b.success ? " +" : " −") +
              "</button>",
          )
          .join("") +
        "</div>";
      $("rCSV").disabled = false;
    }
    let screened;
    watch("rSeeds", "pair", (index) => {
      const seed = pairs[+index].before.seed;
      base = T.simulate({ ...screened[0], seed });
      alternate = T.simulate({ ...screened[1], seed });
      const p = R.evaluate(base, { label: choice.label, kind: choice.kind, plan: alternate.plan });
      choose(p, true);
      for (const b of $("rSeeds").querySelectorAll("button"))
        b.setAttribute("aria-pressed", String(b.dataset.pair === index));
      text(
        "rNote",
        "Trial " +
          (+index + 1) +
          " · seed " +
          seed +
          " · paired replay. The intervention table uses the original seed. Select a row to return to screening.",
      );
      $("rSplit").scrollIntoView({ block: "center" });
    });
    const revertScreen = () => {
      if (base.plan.seed !== cases[0].plan.seed) {
        base = T.simulate({ ...base.plan, seed: cases[0].plan.seed });
        choose(choice);
      }
    };
    $("rOptions").addEventListener(
      "click",
      (e) => {
        if (e.target.closest("[data-case]")) revertScreen();
      },
      true,
    );
    $("rFilter").addEventListener("change", revertScreen, true);
    $("rReset").addEventListener("submit", revertScreen, true);
    on("rRun", () => {
      if (job) {
        clearPairs();
        text("rPairs", "Run cancelled. No partial result retained.");
        return;
      }
      revertScreen();
      rTime.pause();
      clearPairs();
      screened = [base.plan, alternate.plan];
      const n = +$("rN").value,
        token = (job = {});
      text("rRun", "Cancel");
      $("rN").disabled = true;
      function step() {
        if (job !== token) return;
        try {
          pairs.push(R.pair(...screened, pairs.length + 1));
          text("rPairs", "Testing matched flights · " + pairs.length + " of " + n);
          if (pairs.length < n) {
            setTimeout(step, 0);
            return;
          }
          job = null;
          $("rN").disabled = false;
          text("rRun", "Run pairs");
          pairReport();
        } catch (e) {
          clearPairs();
          text("rPairs", e.message);
        }
      }
      step();
    });
    on("rCSV", () => csv("pairs", R.rows(pairs)));
    on("rJson", () =>
      json("recovery", {
        reference: Trades.brief(base),
        alternative: Trades.brief(alternate),
        changes: choice.edits,
        validation:
          !job && pairs.length ? { screened, summary: R.summarize(pairs), pairs: R.rows(pairs) } : null,
      }),
    );
    let audit;
    function verify() {
      const v = (audit = Verification.audit(active)),
        p = active.plan,
        o = active.orbital;
      const pass = v.checks.filter((c) => c.pass === true).length,
        applied = v.checks.filter((c) => c.pass !== null).length;
      text(
        "mSummary",
        title +
          " · seed " +
          v.seed +
          " · " +
          pass +
          "/" +
          applied +
          " applicable checks passed over " +
          v.samples +
          " timestamps and " +
          v.steps +
          " integrated vehicle steps. Mission outcome: " +
          (active.summary.success ? "success" : "miss") +
          ".",
      );
      $("mChecks").innerHTML =
        table(
          "Check|Maximum error|Tolerance|Status",
          v.checks
            .map((c) =>
              tr(
                c.time_s == null ? c.name : action("audit", c.time_s, c.name),
                c.value === null ? "—" : (c.value === 0 ? "0" : c.value.toExponential(2)) + " " + c.unit,
                c.limit ? c.limit.toExponential() : "0",
                c.pass === null
                  ? "N/A"
                  : c.pass
                    ? '<span class="good">Pass</span>'
                    : '<span class="amber">Check</span>',
              ),
            )
            .join(""),
        ) +
        '<p class="op-caption">Select a linked check to inspect its worst sample. Numerical tolerances are regression limits. Mission requirements are evaluated separately in Review.</p>';
      const dots = v.series.map((s, i) => [
        75 + 65 * i,
        Math.min(126, 12 - 23 * Math.log10(s.error_m / v.series[0].error_m)),
      ]);
      $("mSeries").innerHTML =
        '<svg class="op-chart" role="img" aria-label="Decreasing position error on a logarithmic scale as the integration step halves" viewBox="0 0 370 158">' +
        dots
          .map(
            ([x, y], i) =>
              '<path d="M65 ' +
              y +
              'H353" stroke="#263e55"/><text x="2" y="' +
              (y + 3) +
              '">' +
              v.series[i].error_m.toExponential(1) +
              '</text><text x="' +
              x +
              '" y="149" text-anchor="middle">' +
              v.series[i].step_s +
              " s</text>",
          )
          .join("") +
        '<polyline stroke="#7de2ff" stroke-width="2" fill="none" points="' +
        dots.map((x) => x.join(",")).join(" ") +
        '"/>' +
        dots.map(([x, y]) => '<circle cx="' + x + '" cy="' + y + '" r="4" fill="#7de2ff"/>').join("") +
        "</svg>" +
        table(
          "Step (s)|Position error (m)|Order",
          v.series.map((r) => tr(r.step_s, r.error_m.toExponential(3), fmt(r.order, 3))).join(""),
        ) +
        '<p class="op-caption">Vertical axis shows position error in metres on a log scale. Halving the step should reduce fourth-order integration error by roughly 16×. Order = log₂(previous error / current error).</p>';
      const gravity = v.gravity,
        end = Math.max(1, ...gravity.map((g) => g.end_s)),
        height = Math.max(1e-6, ...gravity.map((g) => g.peak_mm));
      const x = (t) => 86 + (655 * t) / end,
        y = (d) => 164 - (148 * d) / height;
      const chart =
        '<svg class="gravity-chart" viewBox="0 0 780 202" role="img" aria-label="Position difference in millimetres versus seconds for Aster and Nova">' +
        Array.from({ length: 5 }, (_, k) => {
          const val = (k * height) / 4,
            t = Math.round((k * end) / 4);
          return (
            '<path stroke="#263e55" d="M86 ' +
            y(val) +
            "H741 M" +
            x(t) +
            ' 16V164"/><text x="78" y="' +
            (y(val) + 4) +
            '" text-anchor="end">' +
            val.toPrecision(3) +
            '</text><text x="' +
            x(t) +
            '" y="187" text-anchor="middle">' +
            t +
            " s</text>"
          );
        }).join("") +
        gravity
          .map(
            (g, i) =>
              '<polyline stroke="' +
              (i ? "#ffab63" : "#7de2ff") +
              '" fill="none" stroke-width="2" points="' +
              g.samples_mm.map((d, t) => fmt(x(t), 2) + "," + fmt(y(d), 2)).join(" ") +
              '"/>',
          )
          .join("") +
        "</svg>";
      $("mPhysics").innerHTML =
        '<div class="physics-grid"><div><small>Position difference (mm) · elapsed time (s)</small>' +
        chart +
        "</div><div>" +
        table(
          "Vehicle|Peak (mm)|RMS (mm)|At",
          gravity
            .map((g, i) =>
              tr(
                '<span class="' + (i ? "amber" : "ice") + '">' + g.vehicle + "</span>",
                fmt(g.peak_mm, 4),
                fmt(g.rms_mm, 4),
                action("peak", g.peak_s, clock(g.peak_s)),
              ),
            )
            .join(""),
        ) +
        "<p>Each deputy is integrated in an inertial frame under point-mass gravity with 0.5 s RK4 steps, using the original rotating thrust commands. The curves stop before the latch reset or at the end of controlled flight.</p></div></div>" +
        "<p>These differences include model truncation, integration and roundoff. They describe an open-loop replay, not the expected navigation accuracy of a real satellite. Select a peak time to inspect the flight.</p>";
      const cards = [
        [
          "Relative motion",
          "n = √(μ / r³) · P = 2π / n",
          "At " +
            p.altitude +
            " km, n = " +
            o.n.toFixed(8) +
            " rad/s and P = " +
            fmt(o.period, 2) +
            " s. x is outward, y along track and z normal to the orbital plane. The model linearizes relative motion around a circular reference orbit. It excludes drag and oblateness.",
        ],
        [
          "Independent integration",
          "x″ = 3n²x + 2ny′ + aₓ · y″ = −2nx′ + aᵧ · z″ = −n²z + a𝓏",
          "We integrate each one-second interval with classical fourth-order Runge–Kutta (RK4) using the recorded acceleration. Accepted latches and terminal holds use discrete state changes and are excluded from the position comparison. The separate refinement study starts at (30, −15, 6) m with velocity (0, 0.03, 0.005) m/s and acceleration (2, −1, 1) × 10⁻⁵ m/s².",
        ],
        [
          "Capture and propulsion",
          "Δv = Σ ‖a‖ Δt",
          "The active model requires range ≤ 50 mm, speed ≤ 25 mm/s, angle ≤ " +
            p.alignment +
            "°, angular rate ≤ " +
            p.turn +
            "°/s and an available latch for " +
            p.settle +
            " s. The audit uses pre-latch readings. The enlarged meshes are illustrative. Docking does not model contact forces.",
        ],
        [
          "Energy and science",
          "ΔSOC = 100 (Psolar − Pload) Δt / (3600 C)",
          "C = " +
            p.capacity +
            " Wh. Charge is clipped to 0–100%. Science accrues when both deputies survey with tracking errors under 0.5 m and separation within 1 m of the baseline. Flight success requires both latches and at least 90% of the requested dwell.",
        ],
        [
          "Thermal balance",
          "ΔT = (0.71 Pload + 0.9 Psolar − 0.18 (T + 7)) Δt / 265",
          "This lumped model has an effective heat capacity of 265 J/K and a linear 0.18 W/K loss coefficient. The current thermal limit is " +
            p.hot +
            " °C. Heating and battery updates stop in terminal states.",
        ],
        [
          "Ground links",
          "Dgenerated = Dreceived + Dstored + Dlost",
          "Recorder capacity is " +
            p.storage +
            " MB. Rates are in megabits per second. Divide by eight for decimal MB/s. Above the " +
            p.mask +
            "° mask, rate = " +
            p.radio +
            " × (0.18 + 0.82 sin elevation). The station network and radio law are illustrative.",
        ],
        [
          "Fleet tasking",
          "ψ = acos(R cos ε / r) − ε",
          "A target is visible when its central angle is at most ψ for elevation floor ε. The scheduler samples 10 s slots at their midpoints and assigns one activity per spacecraft. Priority is a planning preference, not a guaranteed optimum. The globe exaggerates altitude. No terrain, weather or physical close-approach screening is modeled.",
        ],
        [
          "Matched experiments",
          "seedᵢ = 1 + ((seed₀ − 1 + 7919 i) mod 999999)",
          "Both alternatives use identical seed sequences beginning at i = 1. The screening seed is excluded. Success Δ is (gains − losses) / pairs. A small sample cannot establish reliability beyond these assumed error distributions.",
        ],
        [
          "Reproducibility",
          "Plan → commands → trajectory → residuals",
          "Evidence JSON includes the plan, engineering checks, recorded events, numerical errors and refinement series. Recreate the active flight from Save plan. These checks cover implementation consistency. Real spacecraft performance requires independent flight data.",
        ],
      ];
      $("mText").innerHTML =
        '<div class="op-methods">' +
        cards
          .map(([a, b, c]) => "<div><h3>" + a + "</h3><code>" + b + "</code><p>" + c + "</p></div>")
          .join("") +
        "</div>";
    }
    watch("mPhysics", "peak", (v) => inspect(+v));
    on("mGravity", () => {
      const [a, b] = audit.gravity;
      csv(
        "gravity",
        Array.from({ length: 1 + Math.max(a.end_s, b.end_s) }, (_, i) => ({
          time_s: i,
          aster_mm: a.samples_mm[i] ?? "",
          nova_mm: b.samples_mm[i] ?? "",
        })),
      );
    });
    watch("mChecks", "audit", (v) => inspect(+v));
    on("mAgain", verify);
    on("mCSV", () => csv("checks", audit.checks));
    on("mSave", () => json("evidence", { flight: Trades.brief(active), verification: audit }));
    function bind(sim, name) {
      importGeneration++;
      clearPairs();
      const sameNetwork =
        active && ["network", "latitude", "longitude"].every((k) => active.plan[k] === sim.plan[k]);
      if (!sameNetwork) config = { ...config, disabled: [], outage: -1 };
      active = sim;
      title = name;
      fleet = null;
      choice = null;
      base = null;
      alternate = null;
      audit = null;

      $("rCase").innerHTML =
        opt("", "Active · " + name) +
        Object.keys(T.presets)
          .map((k) => opt(k, k))
          .join("");
      $("rCase").value = sim.summary.success && name === "Stereo survey" ? "Jammed collar" : "";
    }
    function tab(id) {
      if (id === "projects") importGeneration++;
      fTime.pause();
      rTime.pause();
      picking = false;
      if (job) clearPairs();
      current = id;
      if (id === "fleet") {
        if (fleet) fTime.paint();
        else simulate(config);
      }
      if (id === "recovery") {
        if (base) rTime.paint();
        else screen();
      }
      if (id === "methods") verify();
    }
    function restoreFleet(data) {
      config = F.validate(data, Network.sites(active.plan).length);
      focused = 0;
      fleet = null;
      $("fFilter").value = "All";
    }
    return { bind, tab, restoreFleet, fleetInputs: () => config };
  }
  return { create };
})();
