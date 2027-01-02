"use strict";
const ScenarioUI = (() => {
  const S = Scenario,
    $ = (id) => document.getElementById("sc" + id),
    text = (id, v) => ($(id).textContent = v),
    on = (id, fn) => ($(id).onclick = fn);
  const fmt = (n, d = 1) => n.toFixed(d),
    clock = (t) =>
      [Math.floor(t / 3600), Math.floor(t / 60) % 60, Math.floor(t) % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":"),
    stamp = (u) => u.slice(11, 19),
    safe = (v) =>
      String(v)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;"),
    button = (attr, id, label) => "<button data-" + attr + '="' + id + '">' + safe(label) + "</button>",
    info = (name, v) => "<div><small>" + name + "</small><b>" + v + "</b></div>",
    row = (xs) => "<tr>" + xs.map((x) => "<td>" + x + "</td>").join("") + "</tr>",
    table = (heads, rows) =>
      '<div class="sc-table"><table><thead><tr>' +
      heads.map((h) => "<th>" + h + "</th>").join("") +
      "</tr></thead><tbody>" +
      rows.map(row).join("") +
      "</tbody></table></div>";
  const channels = {
    elevation_deg: ["Elevation", "°"],
    range_km: ["Slant range", "km"],
    altitude_km: ["Altitude", "km"],
    azimuth_deg: ["Azimuth", "°"],
    off_nadir_deg: ["Off nadir", "°"],
    range_rate_km_s: ["Range rate", "km/s"],
    doppler_hz: ["Doppler", "Hz"],
    margin_db: ["Link margin", "dB"],
    received_dbm: ["Received power", "dBm"],
    fspl_db: ["Free-space loss", "dB"],
    sunlit: ["Sunlit", "0 / 1"],
  };
  function create({ download, flight }) {
    const match = location.hash.match(/^#tandem=([0-9a-f]{48})$/);
    const connected = !!match && location.hostname === "127.0.0.1" && location.protocol === "http:";
    if (connected) history.replaceState(null, "", location.pathname);
    let doc,
      sim,
      report,
      path,
      station,
      k,
      now = 0,
      frame = 0,
      active = false,
      tracks = true,
      page = "access",
      field = "elevation_deg",
      editing = "satellites",
      mapData,
      source = "Demo",
      revision = null,
      dirty = false,
      busy = false,
      focusGroup = "satellites";
    let editCount = 0,
      readGeneration = 0,
      pendingImport = null,
      mode = "globe",
      first = true;
    const note = (message, bad = false) => {
      text("Status", message);
      $("Status").classList.toggle("sc-warn", bad);
    };
    const atlas = Atlas.create(
      $("Canvas"),
      (i) => select("satellites", i),
      () => {},
    );
    function setView(m) {
      mode = m;
      atlas.mode(m);
      syncView();
      paint();
    }
    function syncView() {
      for (const el of $("Views").children) el.setAttribute("aria-pressed", String(el.dataset.mode === mode));
    }
    function pause() {
      cancelAnimationFrame(frame);
      frame = 0;
      text("Play", "Play");
    }
    function seek(t) {
      pause();
      now = Math.max(0, Math.min(sim.duration, t));
      paint();
    }
    function play() {
      if (frame) {
        pause();
        return;
      }
      if (now >= sim.duration) now = 0;
      let previous = performance.now();
      text("Play", "Pause");
      function tick(time) {
        if (!active || document.hidden || document.querySelector("dialog[open]")) {
          pause();
          return;
        }
        if (time - previous >= 33) {
          now = Math.min(
            sim.duration,
            now + (Math.min(time - previous, 300) * Number($("Rate").value)) / 1000,
          );
          previous = time;
          paint();
        }
        if (now >= sim.duration) pause();
        else frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
    function skyPoint(p) {
      const radius = (68 * (90 - p.elevation_deg)) / 90,
        a = p.azimuth_deg * S.rad;
      return [100 + radius * Math.sin(a), 92 - radius * Math.cos(a)];
    }
    function makeSky() {
      let out =
        '<g fill="none" stroke="#32475f">' +
        [68, 45.33, 22.67].map((r) => '<circle cx="100" cy="92" r="' + r + '"/>').join("") +
        '<path d="M32 92h136M100 24v136M52 44l96 96M52 140l96-96" stroke="#24384c"/></g>';
      out +=
        '<g fill="#b1c1d6" text-anchor="middle" font-size="11"><text x="100" y="16">N</text><text x="100" y="177">S</text><text x="18" y="96">W</text><text x="182" y="96">E</text></g>';
      for (const pass of report.pair.windows) {
        const a = Array.from({ length: 81 }, (_, i) =>
          skyPoint(S.observe(doc.scenario, k, path, station, pass.start_s + (i * pass.duration_s) / 80)),
        );
        out +=
          '<polyline points="' +
          a.map((q) => q.map((x) => fmt(x, 2)).join(",")).join(" ") +
          '" stroke="#70d7f9" stroke-width="1.6" fill="none"/>';
      }
      $("Sky").innerHTML = out + '<circle id="scSpot" r="4" fill="#ffaf60" stroke="white"/>';
    }
    function paint() {
      if (!active || !sim) return;
      const s = doc.scenario,
        q = S.observe(s, k, path, station, now),
        solar = S.sun(s, now);
      const state = sim.paths.map((p, i) => {
        const a = p.sample(now),
          ok = S.geometry(a, station, s.satellites[i]).margin >= 0;
        return { mode: "Track", light: S.lit(a, solar), station: ok ? doc.site : -1, target: -1 };
      });
      atlas.draw(mapData, { state, t: now }, now, doc.satellite, false, tracks);
      $("Seek").value = now;
      text("Utc", q.utc.slice(0, 19).replace("T", " ") + " UTC");
      text(
        "Subpoint",
        fmt(q.lat_deg, 2) + "°  /  " + fmt(q.lon_deg, 2) + "°   ·   " + fmt(q.altitude_km, 0) + " km",
      );
      text("Flag", q.access ? "IN VIEW" : "NO ACCESS");
      $("Flag").className = q.access ? "sc-good" : "";
      const [x, y] = skyPoint(q);
      $("Spot").setAttribute("cx", x);
      $("Spot").setAttribute("cy", y);
      $("Spot").style.display = q.elevation_deg >= 0 ? "" : "none";
      $("Spot").setAttribute("fill", q.access ? "#ffaf60" : "#718795");
      $("Metrics").innerHTML =
        info("Azimuth", fmt(q.azimuth_deg, 2) + "°") +
        info("Elevation", fmt(q.elevation_deg, 2) + "°") +
        info("Range", fmt(q.range_km) + " km") +
        info("Range rate", fmt(q.range_rate_km_s, 3) + " km/s") +
        info("Doppler", fmt(q.doppler_hz / 1000, 2) + " kHz") +
        info("RF margin", q.access ? fmt(q.margin_db) + " dB" : "—");
      text(
        "Condition",
        (q.sunlit ? "Sunlit" : "Eclipse") +
          " · " +
          (station.kind === "Target" ? "Nadir sensor" : "Ground antenna") +
          " · " +
          k.model,
      );
      for (const el of $("Result").querySelectorAll(".sc-needle"))
        el.style.left = (100 * now) / sim.duration + "%";
      const live = $("Live");
      if (live) {
        let val = q[field];
        if (field === "custom") {
          const i = Math.min(report.samples.length - 2, Math.floor(now / s.step_s)),
            a = doc.channel.values,
            u = (now - report.samples[i].time_s) / (report.samples[i + 1].time_s - report.samples[i].time_s);
          val = a[i] * (1 - u) + a[i + 1] * u;
        }
        text(
          "Live",
          clock(now) +
            "   ·   " +
            Number(val).toPrecision(5) +
            " " +
            (field === "custom" ? doc.channel.unit : channels[field][1]),
        );
      }
    }
    function objectList() {
      $("Objects").innerHTML = ["satellites", "sites"]
        .map((group, g) => {
          const list = doc.scenario[group],
            index = g ? doc.site : doc.satellite;
          return (
            '<div class="sc-group"><span>' +
            (g ? "GROUND SITES" : "SATELLITES") +
            " · " +
            list.length +
            '</span><button data-add="' +
            group +
            '" aria-label="Add ' +
            (g ? "site" : "satellite") +
            '" ' +
            (list.length >= (g ? 12 : 8) ? "disabled" : "") +
            ">+</button></div>" +
            list
              .map(
                (o, i) =>
                  '<button class="sc-object" data-group="' +
                  group +
                  '" data-id="' +
                  i +
                  '" aria-pressed="' +
                  (index === i) +
                  '"><span>' +
                  (g ? (o.kind === "Target" ? "●" : "□") : "◇") +
                  "</span><div><b>" +
                  safe(o.name) +
                  "</b><small>" +
                  (g
                    ? o.kind + " · " + o.mask_deg + "° mask"
                    : o.model + " · " + fmt(o.perigee_km, 0) + "–" + fmt(o.apogee_km, 0) + " km") +
                  "</small></div></button>",
              )
              .join("")
          );
        })
        .join("");
      text("Edit", focusGroup === "satellites" ? "Edit satellite" : "Edit site");
    }
    function refresh() {
      path = sim.paths[doc.satellite];
      station = sim.sites[doc.site];
      k = doc.scenario.satellites[doc.satellite];
      report = S.report(sim, doc.satellite, doc.site);
      mapData = {
        craft: sim.paths.map((p, i) => ({
          path: p,
          plane: i % 4,
          id: i,
          name: doc.scenario.satellites[i].name,
        })),
        stations: sim.sites,
        selectedSite: doc.site,
        jobs: [],
        o: { perPlane: 1 },
        summary: { begin: 0 },
        solar: (t) => S.sun(doc.scenario, t),
        displayRadius: (r) => 1 + 0.31 * Math.log1p((r - S.R) / 310),
        footprint: (p) => S.footprint(p, station, k),
      };
      text("Path", k.name + "  →  " + station.name);
      text("Name", doc.scenario.name);
      $("Seek").max = sim.duration;
      $("Next").disabled = !report.pair.windows.length;
      if (!doc.channel && field === "custom") field = "elevation_deg";
      objectList();
      makeSky();
      render();
      paint();
      note(
        source +
          "  ·  " +
          doc.scenario.minutes +
          " min  ·  " +
          sim.pairs.length +
          " paths  ·  " +
          sim.windows.length +
          " access windows  ·  " +
          doc.scenario.step_s +
          " s samples" +
          (doc.channel ? "  ·  Imported curve: " + doc.channel.name : ""),
      );
    }
    function changed() {
      readGeneration++;
      if (!connected) return;
      dirty = true;
      editCount++;
      text("Sync", "Local edits · publish to share them");
    }
    function install(raw, label, edited = true) {
      const next = S.documentOf(raw),
        data = S.compute(next.scenario);
      pause();
      doc = next;
      sim = data;
      source = label;
      now = Math.min(now, sim.duration);
      if (doc.channel) {
        field = "custom";
        page = "plot";
      }
      if (edited) changed();
      else readGeneration++;
      refresh();
    }
    function center() {
      atlas.center(station.lat_deg, station.lon_deg);
      mode = "globe";
      syncView();
      const p = report.pair.windows[0];
      seek(p ? Math.max(0, p.peak_s - 60) : 0);
    }
    function select(group, id, t) {
      pause();
      focusGroup = group;
      if ((group === "satellites" ? doc.satellite : doc.site) !== id) {
        const previous = doc.channel;
        doc[group === "satellites" ? "satellite" : "site"] = id;
        doc.channel = null;
        changed();
        refresh();
        if (previous) note("The selected path changed. Recalculate the external curve for this path.");
      } else objectList();
      if (group === "sites") {
        atlas.center(station.lat_deg, station.lon_deg);
        mode = "globe";
        syncView();
      }
      seek(t ?? now);
    }
    function edit(group, id) {
      pause();
      editing = group;
      const settings = group === "scenario",
        adding = id === -1;
      const item = settings
        ? doc.scenario
        : adding
          ? group === "satellites"
            ? S.satellite("Satellite " + (doc.scenario.satellites.length + 1))
            : S.site("Site " + (doc.scenario.sites.length + 1), 0, 0)
          : doc.scenario[group][id];
      const type = group === "satellites" ? "satellite" : settings ? "scenario" : "site";
      text("Title", (adding ? "Add " : "Edit ") + type);
      $("Remove").hidden = settings || adding || doc.scenario[group].length === 1;
      let html =
        '<label>Name<input name="name" required maxlength="40" value="' + safe(item.name) + '"></label>';
      if (settings)
        html +=
          '<label>Epoch · UTC<input type="datetime-local" name="epoch" step="1" required value="' +
          item.epoch.slice(0, -1) +
          '"></label>';
      else {
        const sat = group === "satellites",
          prop = sat ? "model" : "kind";
        html +=
          "<label>" +
          (sat ? "Propagator" : "Object type") +
          '<select name="' +
          prop +
          '">' +
          (sat ? ["Kepler", "J2"] : ["Facility", "Target"])
            .map((o) => "<option " + (item[prop] === o ? "selected" : "") + ">" + o + "</option>")
            .join("") +
          "</select></label>";
      }
      for (const [key, title, unit, min, max] of S.fields[group])
        html +=
          "<label>" +
          title +
          " · " +
          unit +
          '<input type="number" name="' +
          key +
          '" required step="' +
          (["minutes", "step_s"].includes(key) ? 1 : "any") +
          '" min="' +
          min +
          '" max="' +
          max +
          '" value="' +
          item[key] +
          '"></label>';
      $("Fields").innerHTML = html;
      text(
        "FormError",
        settings
          ? "Whole UTC seconds. Frequency and gains set the ideal radio budget."
          : group === "sites"
            ? "Targets also require the selected satellite’s nadir sensor to cover the site."
            : "Heights use a spherical Earth. J2 includes secular node and apsis drift.",
      );
      function apply(remove) {
        try {
          const obj = JSON.parse(JSON.stringify(doc)),
            s = obj.scenario;
          let next = Object.fromEntries(new FormData($("Form")));
          for (const [key] of S.fields[editing]) next[key] = Number(next[key]);
          if (settings) {
            if (next.epoch.length === 16) next.epoch += ":00";
            next.epoch += "Z";
            Object.assign(s, next);
          } else {
            const prop = group === "satellites" ? "satellite" : "site";
            if (remove) {
              s[group].splice(id, 1);
              obj[prop] = Math.min(id, s[group].length - 1);
            } else {
              obj[prop] = adding ? s[group].length : id;
              s[group][obj[prop]] = next;
            }
            focusGroup = group;
          }
          const old = obj.channel;
          obj.channel = null;
          install(obj, "Edited scenario");
          if (old) note("Model changed. Recompute the external curve with the new settings.");
          $("Editor").close();
        } catch (e) {
          text("FormError", e.message);
        }
      }
      $("Form").onsubmit = (e) => {
        e.preventDefault();
        apply(false);
      };
      on("Remove", () => apply(true));
      $("Editor").showModal();
    }
    function render() {
      for (const el of $("Tabs").children) el.setAttribute("aria-pressed", String(el.dataset.page === page));
      const s = doc.scenario,
        p = report.pair,
        n = sim.network[doc.site],
        o = report.orbit;
      let out = "";
      if (page === "access") {
        out =
          '<div class="sc-summary">' +
          info("Selected path", p.windows.length + (p.windows.length === 1 ? " pass" : " passes")) +
          info("Contact time", fmt(p.covered_s / 60, 2) + " min") +
          info("All satellites · " + safe(station.name), fmt(n.percent, 2) + "%") +
          info("Longest site gap", clock(n.longest_gap_s)) +
          "</div>";
        out +=
          '<div class="sc-timeline">' +
          sim.paths
            .map((_, i) => {
              const r = sim.pairs[i * sim.sites.length + doc.site];
              return (
                '<div class="sc-lane">' +
                button("sat", i, s.satellites[i].name) +
                '<div class="sc-rail" data-rail="' +
                i +
                '">' +
                r.windows
                  .map(
                    (w) =>
                      '<button title="Jump to peak · ' +
                      stamp(w.start_utc) +
                      " to " +
                      stamp(w.stop_utc) +
                      ' UTC" aria-label="Peak for ' +
                      safe(w.satellite) +
                      " at " +
                      clock(w.peak_s) +
                      '" data-peak="' +
                      w.peak_s +
                      '" style="left:' +
                      (100 * w.start_s) / sim.duration +
                      "%;width:" +
                      (100 * w.duration_s) / sim.duration +
                      '%"></button>',
                  )
                  .join("") +
                '<i class="sc-needle"></i></div><small>' +
                fmt(r.covered_s / 60, 1) +
                " min</small></div>"
              );
            })
            .join("") +
          '<div class="sc-lane"><small>Elapsed</small><div class="sc-ticks">' +
          [0, 1, 2, 3, 4]
            .map((i) => "<span>" + clock((i * sim.duration) / 4).slice(0, 5) + "</span>")
            .join("") +
          "</div><small>hh:mm</small></div></div>";
        out +=
          "<p>Access to " +
          safe(station.name) +
          " · Choose a bar to inspect its highest elevation. Site coverage merges overlapping contacts. The sky plot shows the selected path, with north at the top.</p>";
      } else if (page === "windows") {
        out =
          "<p>All paths in UTC. Select a peak to load its satellite and site. The search refines closest approaches and bisects access boundaries. Start and stop times are clipped to this scenario.</p>";
        out += sim.windows.length
          ? table(
              [
                "Satellite",
                "Site",
                "Start UTC",
                "Stop UTC",
                "Span",
                "Peak",
                "Range at peak",
                "Margin at peak",
              ],
              sim.windows.map((w, i) => [
                safe(w.satellite),
                safe(w.site),
                w.start_utc.slice(5, 19).replace("T", " "),
                w.stop_utc.slice(5, 19).replace("T", " "),
                fmt(w.duration_s, 2) + " s",
                button("window", i, fmt(w.peak_deg, 2) + "°"),
                fmt(w.range_at_peak_km) + " km",
                fmt(w.margin_at_peak_db) + " dB",
              ]),
            )
          : "<p>No geometric access found. Extend the duration or lower the mask.</p>";
      } else if (page === "model") {
        out =
          '<div class="sc-summary">' +
          info("Semimajor axis", fmt(o.axis_km, 3) + " km") +
          info("Eccentricity", fmt(o.eccentricity, 6)) +
          info("Kepler period", fmt(o.period_s / 60, 3) + " min") +
          info("Node drift", fmt(o.node_deg_day, 4) + "°/day") +
          "</div>";
        out +=
          "<p>Kepler propagates the mean anomaly. J2 adds mean drift of the node and argument of perigee (" +
          fmt(o.apsis_deg_day, 4) +
          "°/day). Earth rotates under the orbit from the UTC epoch. The globe exaggerates altitude. Use the Earth-fixed samples for measurements.</p><p>Facilities use the elevation mask. Targets also require off-nadir angle ≤ " +
          k.sensor_deg +
          "°. A geometric window can have negative RF margin. The link model assumes free space, fixed gains and a one-way Doppler shift.</p>";
        out += table(
          ["Epoch", "End", "Carrier", "EIRP", "Receive gain", "Loss", "Sensitivity"],
          [
            [
              s.epoch,
              S.utc(s, sim.duration),
              s.frequency_mhz + " MHz",
              s.eirp_dbw + " dBW",
              s.gain_dbi + " dBi",
              s.loss_db + " dB",
              s.threshold_dbm + " dBm",
            ],
          ],
        );
      } else if (page === "plot") {
        const opts = { ...channels };
        if (doc.channel) opts.custom = [doc.channel.name, doc.channel.unit];
        const values = field === "custom" ? doc.channel.values : report.samples.map((r) => +r[field]);
        const min = Math.min(...values),
          max = Math.max(...values),
          span = max - min || 1;
        const trace = values
          .map(
            (v, i) =>
              fmt((report.samples[i].time_s * 1000) / sim.duration, 3) +
              "," +
              fmt(156 - (146 * (v - min)) / span, 3),
          )
          .join(" ");
        out =
          '<div class="sc-row"><select id="scField" aria-label="Plot quantity">' +
          Object.entries(opts)
            .map(
              ([key, [name, unit]]) =>
                '<option value="' +
                key +
                '" ' +
                (field === key ? "selected" : "") +
                ">" +
                safe(name) +
                " · " +
                safe(unit) +
                "</option>",
            )
            .join("") +
          '</select><b id="scLive"></b></div>';
        out +=
          '<div class="sc-chart"><div class="sc-scale"><span>' +
          max.toPrecision(4) +
          "</span><span>" +
          min.toPrecision(4) +
          '</span></div><div class="sc-rail" data-rail="' +
          doc.satellite +
          '"><svg viewBox="0 0 1000 166" preserveAspectRatio="none" role="img" aria-label="Selected channel versus elapsed time">' +
          p.windows
            .map(
              (w) =>
                '<rect x="' +
                (w.start_s * 1000) / sim.duration +
                '" width="' +
                (w.duration_s * 1000) / sim.duration +
                '" height="166" fill="#66ebbf24"/>',
            )
            .join("") +
          '<polyline points="' +
          trace +
          '" fill="none" stroke="#84defe" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><i class="sc-needle"></i></div></div>';
        out +=
          '<div class="sc-ticks"><span>' +
          s.epoch +
          "</span><span>" +
          S.utc(s, sim.duration).slice(0, 19) +
          "Z</span></div><p>Click to seek · " +
          values.length +
          " samples · Shading marks geometric access. " +
          (field === "custom"
            ? "External values interpolate linearly between samples."
            : "RF values outside access are theoretical only.") +
          "</p>";
      } else {
        out =
          '<div class="sc-connect"><div><h2>Work offline</h2><p>Download a script for ' +
          safe(k.name) +
          " and " +
          safe(station.name) +
          ". It contains " +
          report.samples.length +
          ' samples and an editable delay model. Run it with Python or MATLAB, then open the resulting JSON here to plot your curve. Rename an older output before rerunning.</p><div class="sc-actions"><button data-script="python">Python .py</button><button data-script="matlab">MATLAB .m</button><button id="scReturn">Open result</button></div></div>';
        out +=
          '<div><h2>Control a live session</h2><p>From the source folder run <code>node connect.js</code>. Open the private URL in a browser. Run either example in that folder and enter the same URL when prompted. Keep the URL private. Python and MATLAB run on your computer.</p><div class="sc-actions"><button data-example="python">Python</button><button data-example="matlab">MATLAB</button></div><pre id="scSnippet"></pre></div></div>';
      }
      $("Result").innerHTML = out;
      if (page === "plot")
        $("Field").onchange = (e) => {
          field = e.target.value;
          render();
          paint();
        };
      if (page === "scripts") {
        text("Snippet", ScenarioScripts.examples.python);
        on("Return", () => $("File").click());
      }
    }
    function choose(p) {
      page = p;
      render();
      paint();
    }
    $("Tabs").onclick = (e) => {
      if (e.target.dataset.page) choose(e.target.dataset.page);
    };
    $("Views").onclick = (e) => {
      if (e.target.dataset.mode) setView(e.target.dataset.mode);
    };
    $("Objects").onclick = (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.add) edit(b.dataset.add, -1);
      else select(b.dataset.group, +b.dataset.id);
    };
    $("Result").onclick = (e) => {
      const b = e.target.closest("button"),
        rail = e.target.closest("[data-rail]"),
        d = b?.dataset;
      if (d?.sat !== undefined) select("satellites", +d.sat);
      else if (d?.window !== undefined) {
        const w = sim.windows[+d.window],
          s = doc.scenario;
        const i = s.satellites.findIndex((o) => o.name === w.satellite),
          j = s.sites.findIndex((o) => o.name === w.site);
        if (doc.satellite !== i || doc.site !== j) {
          doc.satellite = i;
          doc.site = j;
          doc.channel = null;
          changed();
          refresh();
        }
        center();
        seek(w.peak_s);
        $("Canvas").scrollIntoView({ block: "center" });
      } else if (rail) {
        const rect = rail.getBoundingClientRect(),
          t = d?.peak !== undefined ? +d.peak : ((e.clientX - rect.left) * sim.duration) / rect.width;
        select("satellites", +rail.dataset.rail, t);
      } else if (d?.example) text("Snippet", ScenarioScripts.examples[d.example]);
      else if (d?.script)
        download(
          d.script === "python" ? "tandem_study.py" : "tandem_study.m",
          ScenarioScripts.generate(d.script, doc, report.samples),
          "text/plain;charset=utf-8",
        );
    };
    on("Code", () => {
      pause();
      choose("scripts");
      $("Result").scrollIntoView({ block: "center" });
    });
    on("Play", play);
    on("Edit", () => edit(focusGroup, focusGroup === "satellites" ? doc.satellite : doc.site));
    on("Config", () => edit("scenario", 0));
    on("Close", () => $("Editor").close());
    on("Plus", () => {
      atlas.scale(1.15);
      paint();
    });
    on("Minus", () => {
      atlas.scale(1 / 1.15);
      paint();
    });
    on("Tracks", () => {
      tracks = !tracks;
      $("Tracks").setAttribute("aria-pressed", tracks);
      paint();
    });
    on("Next", () => {
      const a = report.pair.windows;
      const w = a.find((v) => v.peak_s > now + 0.01) || a[0];
      if (w) seek(w.peak_s);
    });
    $("Seek").oninput = (e) => seek(+e.target.value);
    $("Canvas").addEventListener("pointerup", () => {
      if (mode === "follow" && !atlas.isFollowing()) {
        mode = "globe";
        syncView();
      }
    });
    on("Png", () =>
      $("Canvas").toBlob((b) => {
        if (b) download("Tandem-scenario.png", b, "image/png");
      }),
    );
    const json = (name, data) =>
      download("Tandem-" + name + ".json", JSON.stringify(data, null, 2) + "\n", "application/json");
    on("Report", () =>
      json("report", { document: doc, ...report, windows: sim.windows, network: sim.network }),
    );
    on("SampleCsv", () =>
      download(
        "Tandem-samples.csv",
        Experiment.csv(
          report.samples.map((r, i) => (doc.channel ? { ...r, external: doc.channel.values[i] } : r)),
        ),
        "text/csv",
      ),
    );
    on("PassCsv", () =>
      download(
        "Tandem-passes.csv",
        Experiment.csv(sim.windows) ||
          "satellite,site,start_s,stop_s,start_utc,stop_utc,duration_s,peak_s,peak_deg,range_at_peak_km,margin_at_peak_db\r\n",
        "text/csv",
      ),
    );
    on("Save", () => json("scenario", doc));
    on("Open", () => $("File").click());
    $("File").onchange = async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const request = ++readGeneration;
      pendingImport = request;
      try {
        if (file.size > 1500000) throw Error("Choose a scenario under 1.5 MB.");
        const raw = await file.text();
        if (request !== readGeneration) return;
        const data = JSON.parse(raw);
        install(data, "Opened file");
        center();
        if (doc.channel) $("Result").scrollIntoView({ block: "center" });
      } catch (err) {
        if (request === readGeneration) note("Cannot open file. " + err.message, true);
      } finally {
        if (pendingImport === request) pendingImport = null;
      }
    };
    on("Demo", () => {
      install(S.pack(), "Demo");
      center();
    });
    on("Flight", () => {
      install(S.pack(S.fromPlan(flight())), "Flight orbit at the demo epoch");
      center();
    });
    new ResizeObserver(() => {
      if (active) paint();
    }).observe($("Canvas"));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
    });
    async function api(url, body) {
      const r = await fetch(url, {
        headers: { "X-Tandem": match[1], "Content-Type": "application/json" },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
      });
      const q = await r.json();
      if (!r.ok) throw Error(q.error);
      return q;
    }
    async function synchronize(action) {
      if (busy || $("Editor").open || !active) return;
      // A background refresh may announce a change, but only an explicit pull
      // may supersede a file the user is currently opening.
      if (action === "pull") readGeneration++;
      busy = true;
      $("Push").disabled = $("Pull").disabled = true;
      $("Session").setAttribute("aria-busy", "true");
      const previousCount = editCount,
        previousRead = readGeneration;
      if (action !== "poll") text("Sync", action === "push" ? "Publishing…" : "Pulling latest revision…");
      try {
        if (action === "poll") {
          const v = await api("/revision");
          if (v.revision === revision) {
            text("Sync", dirty ? "Local edits · publish to share them" : "Following session");
            return;
          }
          if (pendingImport === readGeneration) {
            text("Sync", "Session update deferred while opening a file.");
            return;
          }
          if (dirty) {
            text("Sync", "New revision available. Save your edits to a file before pulling.");
            return;
          }
        }
        if (action === "push") {
          if (revision == null) throw Error("Pull the session first.");
          const v = await api("/publish", { revision, document: doc });
          revision = v.revision;
          if (previousCount !== editCount) {
            text("Revision", "LIVE · " + revision);
            return;
          }
        } else {
          const v = await api("/state");
          if (
            $("Editor").open ||
            !active ||
            previousCount !== editCount ||
            previousRead !== readGeneration ||
            (action === "poll" && dirty)
          )
            return;
          install(v.document, "Live session", false);
          revision = v.revision;
          center();
        }
        dirty = false;
        text("Revision", "LIVE · " + revision);
        text("Sync", "Following session");
      } catch (e) {
        text("Sync", "Sync paused · " + e.message);
      } finally {
        busy = false;
        $("Push").disabled = $("Pull").disabled = false;
        $("Session").setAttribute("aria-busy", "false");
      }
    }
    if (connected) {
      $("Session").hidden = false;
      on("Push", () => synchronize("push"));
      on("Pull", () => {
        if (!dirty || window.confirm("Replace local edits with the latest published scenario?"))
          synchronize("pull");
      });
      setInterval(() => {
        if (!document.hidden) synchronize("poll");
      }, 2000);
    }
    function tab(name) {
      pause();
      active = name === "scenario";
      if (!active) return;
      if (first) {
        first = false;
        install(S.pack(), "Demo", false);
        center();
      } else paint();
      if (connected) synchronize("poll");
    }
    function restore(value) {
      first = false;
      focusGroup = "satellites";
      field = "elevation_deg";
      page = "access";
      install(value, "Project", true);
      center();
    }
    return { tab, connected, restore, snapshot: () => (doc ? S.documentOf(doc) : S.pack()) };
  }
  return { create };
})();
