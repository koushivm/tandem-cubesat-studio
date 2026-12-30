const { test } = require("node:test");
const assert = require("node:assert/strict");
const D = require("../src/dynamics");
const { n, period } = D.orbit(510);
const initial = [15, 8, -3, 0.03, -0.02, 0.1],
  thrust = [0.001, 0.003, -0.004],
  zero = [0, 0, 0];
function close(a, b, tol = 1e-9) {
  assert.equal(a.length, b.length);
  a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < tol, "component " + i + ": " + x + " vs " + b[i]));
}
test("orbit speed and eclipse fraction at 510 km", () => {
  const o = D.orbit(510);
  assert.ok(o.period / 60 > 94 && o.period / 60 < 95);
  assert.ok(o.fraction > 0.37 && o.fraction < 0.39);
  assert.ok(D.orbit(1000).fraction < o.fraction);
});
test("zero time is identity", () => close(D.transition(n, 0)(initial, thrust), initial));
test("constant acceleration composes over unequal intervals", () => {
  const step = (dt) => D.transition(n, dt);
  close(step(600)(initial, thrust), step(489)(step(111)(initial, thrust), thrust));
});
test("an along-track offset with no velocity remains stationary", () => {
  const state = [0, -16, 0, 0, 0, 0];
  close(D.transition(n, 435)(state, zero), state);
});
test("free cross-track oscillator repeats at one orbital period", () => {
  const state = [0, 0, 3, 0, 0, 0.05];
  close(D.transition(n, period)(state, zero), state);
});
test("unforced trajectory conserves the Hill energy integral", () => {
  const energy = ([x, , z, u, v, w]) => u * u + v * v + w * w - 3 * n * n * x * x + n * n * z * z;
  let state = initial;
  const step = D.transition(n);
  for (let i = 0; i < 2000; i++) state = step(state, zero);
  close([energy(state)], [energy(initial)], 1e-11);
});
test("closed form agrees with an independent Runge–Kutta integration", () => {
  function derivative([x, , z, u, v, w]) {
    return [
      u,
      v,
      w,
      3 * n * n * x + 2 * n * v + thrust[0],
      -2 * n * u + thrust[1],
      -n * n * z + thrust[2],
    ];
  }
  let state = initial;
  const h = 0.25;
  for (let i = 0; i < 1200; i++) {
    const move = (k, f) => state.map((v, j) => v + k[j] * h * f);
    const a = derivative(state),
      b = derivative(move(a, 0.5)),
      c = derivative(move(b, 0.5)),
      d = derivative(move(c, 1));
    state = state.map((v, j) => v + (h * (a[j] + 2 * b[j] + 2 * c[j] + d[j])) / 6);
  }
  close(D.transition(n, 300)(initial, thrust), state, 1e-8);
});
test("quintic trajectory has zero endpoint derivatives", () => {
  close(D.leg(zero, thrust, 0, 10), [...zero, ...zero, ...zero]);
  close(D.leg(zero, thrust, 10, 10), [...thrust, ...zero, ...zero]);
  close(
    D.leg(zero, thrust, 5, 10).slice(0, 3),
    thrust.map((v) => v / 2),
  );
});
test("controller respects the vector limit and cancels orbital drift", () => {
  const goal = [1, 2, 3, 0.5, 0.7, 0.1, 0, 0, 0];
  const a = D.controller(goal, goal, n, 1, zero);
  close(a, [-3 * n * n - 2 * n * 0.7, 2 * n * 0.5, 3 * n * n]);
  close([D.norm(D.controller(initial, goal, n, 0.002, zero))], [0.002]);
});
