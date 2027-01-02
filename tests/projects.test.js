"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../src/projects");
const T = require("../src/mission");
const F = require("../src/fleet");
const S = require("../src/scenario");
const X = require("../src/analysis");

test("Each studio template creates independent validated inputs for a real tool", () => {
  const html = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "..", "index.html"),
    "utf8",
  );
  assert.deepEqual(
    [...html.matchAll(/data-tab="(\w+)"/g)].map((x) => x[1]),
    P.tools,
  );
  for (const key of Object.keys(P.templates)) {
    const value = P.create(key);
    assert.ok(P.tools.includes(value.view));
    assert.deepEqual(P.decode(JSON.stringify(value)), value);
    assert.ok(T.simulate(value.plan).history[value.time]);
    value.fleet.targets.length = 0;
    value.scenario.scenario.satellites[0].name = "Edited";
    assert.ok(P.create(key).fleet.targets.length);
    assert.notEqual(P.create(key).scenario.scenario.satellites[0].name, "Edited");
  }
  assert.equal(P.create("recovery").plan.fault, T.presets["Jammed collar"].fault);
});

test("Old flight, fleet and scenario documents open as separate projects", () => {
  const plan = T.presets["Wide formation"];
  assert.deepEqual(P.decode(X.serialize(plan)).plan, plan);
  const fleet = F.defaults();
  fleet.hours = 12;
  const delivery = P.decode(F.encode({ plan, o: fleet }));
  assert.equal(delivery.view, "fleet");
  assert.deepEqual(delivery.fleet, fleet);
  const scenario = S.demo();
  const channel = { name: "Delay", unit: "ms", values: S.times(scenario).map((t) => t / 3) };
  const doc = S.pack(scenario, 1, 2, channel);
  const project = P.decode(JSON.stringify(doc));
  assert.equal(project.name, scenario.name);
  assert.equal(project.view, "scenario");
  assert.deepEqual(P.decode(JSON.stringify(project)).scenario, doc);
});

test("Reject malformed projects before loading any of the workspaces", () => {
  for (const change of [
    { view: "__proto__" },
    { format: 3 },
    { template: "constructor" },
    { name: "  " },
    { notes: "a".repeat(1201) },
    { time: -1 },
    { time: 1.5 },
    { pilot: "2" },
    { lesson: "bad" },
    { scenario: S.demo() },
    { fleet: { planes: 2 } },
    { fleet: { ...F.defaults(), disabled: [15] } },
    { plan: { ...T.baseline, altitude: 2001 } },
    { comparison: { ...T.baseline, fault: "invented" } },
  ])
    assert.throws(() => P.decode(JSON.stringify({ ...P.create(), ...change })));
  assert.throws(() => P.decode(" ".repeat(P.limit + 1)));
  assert.throws(() => P.decode("{}"));
});

function storage() {
  let text = null;
  return {
    getItem: () => text,
    setItem: (_, next) => {
      text = next;
    },
  };
}
test("Local changes survive a reload and preserve favorites when a project is updated", () => {
  const mem = storage();
  const db = P.shelf(mem);
  db.save("p-one", P.create());
  db.star("p-one");
  db.save("p-two", P.create("fleet"));
  db.save("p-one", { ...P.create(), name: "Revised" });
  const other = P.shelf(mem);
  assert.deepEqual(
    other.library.projects.map((x) => x.data.name),
    ["Revised", "Coastal watch"],
  );
  assert.deepEqual(other.library.stars, ["p-one"]);
  other.remove("p-one");
  assert.deepEqual(P.shelf(mem).library.stars, []);
  assert.equal(P.shelf(mem).library.projects.length, 1);
});
test("A stale tab, unavailable storage or broken library cannot silently overwrite data", () => {
  const mem = storage();
  const first = P.shelf(mem),
    second = P.shelf(mem);
  first.save("p-a", P.create());
  assert.throws(() => second.save("p-b", P.create()), /another tab/);
  const saved = mem.getItem();
  mem.setItem = () => {
    throw Error("full");
  };
  assert.throws(() => first.remove("p-a"), /full/);
  assert.throws(() => first.star("p-a"), /full/);
  assert.equal(first.library.projects.length, 1);
  assert.equal(first.library.stars.length, 0);
  assert.equal(mem.getItem(), saved);
  assert.throws(() => P.shelf({ getItem: () => "{}" }));
});
