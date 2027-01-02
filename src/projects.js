"use strict";
// Project files contain inputs. Results are recomputed by the individual tools.
const Projects = (() => {
  const node = typeof require === "function";
  const T = node ? require("./mission") : Tandem,
    X = node ? require("./analysis") : Experiment,
    S = node ? require("./scenario") : Scenario,
    F = node ? require("./fleet") : Fleet,
    N = node ? require("./network") : Network;
  const tools = [
    "deck",
    "plan",
    "pilot",
    "recovery",
    "scenario",
    "fleet",
    "ground",
    "systems",
    "design",
    "batch",
    "review",
    "methods",
  ];
  const templates = {
    docking: [
      "CubeSat docking",
      "Flight deck",
      "Deploy Aster and Nova, collect stereo observations and guide both satellites back to Kestrel.",
      "deck",
      "pilot",
    ],
    orbit: [
      "Indian Ocean survey",
      "Orbit analysis",
      "Model ground tracks, station access and radio links. Add calculations from Python or MATLAB.",
      "scenario",
      "orbit",
    ],
    fleet: [
      "Coastal watch",
      "Constellation",
      "Coordinate six spacecraft across three orbital planes and schedule coastal observations.",
      "fleet",
      "fleet",
    ],
    recovery: [
      "Jammed collar",
      "Fault recovery",
      "Investigate a failed capture and compare corrective commands against the original flight.",
      "recovery",
      "pulse",
    ],
    custom: [
      "Mission design",
      "Mission plan",
      "Start with editable flight parameters, then simulate your own deployment and rendezvous.",
      "plan",
      "sliders",
    ],
    trainer: [
      "Precision approach",
      "Docking trainer",
      "Practice relative motion and final alignment with assisted or manual control.",
      "pilot",
      "pilot",
    ],
  };
  const limit = 2 * 1024 * 1024;
  function validate(o) {
    if (
      o?.type !== "Tandem project" ||
      o.format !== 1 ||
      typeof o.template !== "string" ||
      !Object.hasOwn(templates, o.template) ||
      !tools.includes(o.view)
    )
      throw Error("Choose a supported Tandem project.");
    if (
      typeof o.name !== "string" ||
      !o.name.trim() ||
      o.name.length > 72 ||
      /[\x00-\x1f]/.test(o.name) ||
      typeof o.notes !== "string" ||
      o.notes.length > 1200
    )
      throw Error("Use a project name of 1–72 characters and up to 1,200 characters of notes.");
    if (
      !Number.isSafeInteger(o.time) ||
      o.time < 0 ||
      o.time > 10000 ||
      !["0", "1"].includes(o.pilot) ||
      !["standard", "drift", "flight"].includes(o.lesson)
    )
      throw Error("Invalid flight time or training settings.");
    if (!o.fleet || !Object.keys(F.defaults()).every((k) => Object.hasOwn(o.fleet, k)))
      throw Error("Incomplete fleet configuration.");
    const plan = T.validate(o.plan);
    return {
      type: o.type,
      format: 1,
      name: o.name.trim(),
      notes: o.notes,
      template: o.template,
      view: o.view,
      time: o.time,
      plan,
      comparison: T.validate(o.comparison),
      pilot: o.pilot,
      lesson: o.lesson,
      scenario: S.documentOf(o.scenario),
      fleet: F.validate(o.fleet, N.sites(plan).length),
    };
  }
  function create(template = "docking") {
    if (!Object.hasOwn(templates, template)) throw Error("Unknown project template.");
    const [name, , notes, view] = templates[template];
    const plan = template === "recovery" ? T.presets["Jammed collar"] : T.baseline;
    return validate({
      type: "Tandem project",
      format: 1,
      name,
      notes,
      template,
      view,
      plan,
      comparison: T.baseline,
      pilot: "0",
      lesson: "standard",
      time: plan.outbound + 20,
      scenario: S.pack(),
      fleet: F.defaults(),
    });
  }
  function decode(text) {
    if (typeof text !== "string" || text.length > limit) throw Error("Choose a project file up to 2 MB.");
    const raw = JSON.parse(text);
    if (raw?.type === "Tandem project") return validate(raw);
    if (raw?.type === "Tandem scenario") {
      const scenario = S.documentOf(raw);
      return validate({ ...create("orbit"), name: scenario.scenario.name, scenario, notes: "" });
    }
    if (raw?.type === "Tandem fleet") {
      const { config, plan } = F.decode(text);
      return validate({
        ...create("fleet"),
        name: "Imported fleet",
        plan,
        fleet: config,
        notes: "",
        time: 0,
      });
    }
    return validate({
      ...create("custom"),
      name: "Imported flight",
      plan: X.parse(text),
      time: 0,
      notes: "",
      view: "deck",
    });
  }
  // Keep the previous snapshot intact on failed writes and stale tabs.
  const key = "tandem.projects.1";
  function shelf(storage) {
    let latest = storage.getItem(key);
    const empty = { projects: [], stars: [] };
    const library = latest === null ? empty : JSON.parse(latest);
    if (
      !Array.isArray(library.projects) ||
      !Array.isArray(library.stars) ||
      !library.stars.every((x) => typeof x === "string")
    )
      throw Error("Invalid project library.");
    const seen = new Set();
    for (const entry of library.projects) {
      if (
        typeof entry?.id !== "string" ||
        !/^p-[a-z0-9-]+$/.test(entry.id) ||
        seen.has(entry.id) ||
        !Number.isSafeInteger(entry.updated) ||
        !Number.isFinite(new Date(entry.updated).getTime())
      )
        throw Error("Invalid saved project.");
      entry.data = validate(entry.data);
      seen.add(entry.id);
    }
    function write(next) {
      if (storage.getItem(key) !== latest)
        throw Error("Your library changed in another tab. Download your work and reload.");
      const text = JSON.stringify(next);
      storage.setItem(key, text);
      latest = text;
      Object.assign(library, next);
    }
    function save(id, data) {
      if (typeof id !== "string" || !/^p-[a-z0-9-]+$/.test(id)) throw Error("Invalid project identifier.");
      const record = { id, data: validate(data), updated: Date.now() };
      write({ ...library, projects: [record, ...library.projects.filter((x) => x.id !== id)] });
    }
    function remove(id) {
      write({
        projects: library.projects.filter((x) => x.id !== id),
        stars: library.stars.filter((x) => x !== id),
      });
    }
    function star(id) {
      const stars = library.stars;
      write({ ...library, stars: stars.includes(id) ? stars.filter((x) => x !== id) : [...stars, id] });
    }
    return { library, save, star, remove };
  }
  return { create, validate, decode, limit, templates, tools, shelf };
})();
if (typeof module === "object") module.exports = Projects;
