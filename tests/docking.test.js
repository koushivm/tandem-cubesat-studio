const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../src/mission");
const Scene = require("../src/scene");
const run = T.simulate(T.baseline);
const offset = T.simulate(T.presets["Biased camera"]);
function pose(frame, id, size, unit, scale) {
  return Scene.placement(frame.craft[id], id, T.limits.port, size, unit, scale);
}
test("mating faces coincide on opposite sides for every docked sample at different scales", () => {
  for (const [size, unit, scale] of [
    [12, 9, 4],
    [27, 27, 18],
    [60, 60, 105],
  ]) {
    for (const frame of run.history.slice(650)) {
      for (const [id, v] of frame.craft.entries()) {
        const side = id ? -1 : 1;
        const { center, socket, locked, gap } = pose(frame, id, size, unit, scale);
        assert.ok(side * center[1] > Scene.carrierFace * size);
        if (v.mode === "Docked") {
          assert.ok(locked);
          assert.deepEqual([center[0], center[2], gap], [0, 0, 0]);
          assert.ok(Math.abs(center[1] - side * Scene.deputyFace * unit - socket) < 1e-9);
        } else {
          assert.ok(!locked && gap > 0);
        }
      }
    }
  }
});
test("Aster remains attached while Nova closes on the other port", () => {
  const at = (t) => run.history[t].craft.map((v, id) => pose(run.history[t], id, 45, 45, 99));
  const a = at(650)[0];
  assert.deepEqual(
    at(649).map((v) => v.locked),
    [false, false],
  );
  assert.deepEqual(
    at(650).map((v) => v.locked),
    [true, false],
  );
  for (let t = 651; t <= 705; t++) assert.deepEqual(at(t)[0], a);
  assert.deepEqual(
    at(705).map((v) => v.locked),
    [true, true],
  );
  assert.ok(at(650)[1].gap > at(685)[1].gap && at(685)[1].gap > at(705)[1].gap);
});
test("interpolated frames close the gap without engaging a latch early or changing telemetry", () => {
  for (const [time, id] of [
    [650, 0],
    [705, 1],
  ]) {
    const original = JSON.stringify(run.history[time - 1]);
    let last = Infinity;
    for (const fraction of [0, 0.2, 0.5, 0.9, 0.99]) {
      const frame = Scene.sample(run.history, time - 1, fraction);
      const p = pose(frame, id, 45, 45, 99);
      assert.ok(p.gap < last && p.gap > 0 && !p.locked);
      last = p.gap;
    }
    assert.ok(last < 0.01);
    assert.equal(JSON.stringify(run.history[time - 1]), original);
  }
});
test("an offset near the port cannot illuminate a latch", () => {
  for (const frame of offset.history.slice(705)) {
    assert.equal(pose(frame, 0, 50, 50, 120).locked, true);
    const miss = pose(frame, 1, 50, 50, 120);
    assert.equal(miss.locked, false);
    assert.ok(miss.gap > 0);
  }
  assert.ok(Math.abs(pose(offset.history[750], 1, 50, 50, 120).center[0]) > 12);
});
