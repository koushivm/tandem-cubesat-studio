"use strict";
// Each exercise fixes the seed and the untouched parts of a named scenario.
// Passing depends on the resulting simulation, including any on-board data loss.
const Challenges = (() => {
  const T = typeof require === "function" ? require("./mission") : Tandem;
  const N = typeof require === "function" ? require("./network") : Network;
  const tasks = [
    {
      title: "Free the collar",
      scenario: "Jammed collar",
      fields: ["ops"],
      at: 710,
      goal: "Keep the jam at 685 s. Reset Nova once between 705 and 735 s, then hold the five-second capture check.",
      hint: "On Flight deck open Command, choose Nova and schedule Reset faults and release hold.",
      test: (p, s, q) => [
        ["Reset in window", reset(p, 705, 735)],
        ["Both ports locked", s.recovered === 2],
      ],
    },
    {
      title: "Correct the camera",
      scenario: "Biased camera",
      fields: ["ops"],
      at: 650,
      goal: "Clear Nova’s bias with one reset during 625–715 s. Recover both vehicles by 730 s.",
      hint: "Review the error curve and give the controller time to settle after the reset.",
      test: (p, s) => [
        ["Timed reset", reset(p, 625, 715)],
        ["Recovered by 730 s", s.recovered === 2 && s.duration <= 730],
      ],
    },
    {
      title: "Protect the bus",
      scenario: "Thermal limit",
      fields: ["solar"],
      at: 65,
      goal: "Adjust array output alone. Stay below 44 °C and retain at least 80% charge throughout the mission.",
      hint: "In Mission plan reduce Array output. Too little power also costs you battery margin.",
      test: (p, s) => [
        ["Below 44 °C", s.craft.every((v) => v.high < 44)],
        ["At least 80% charge", s.minCharge >= 80],
      ],
    },
    {
      title: "Ride out the eclipse",
      scenario: "Long eclipse",
      fields: ["capacity"],
      at: 465,
      goal: "Recover both vehicles without shortening the survey. Fit a battery of at most 7 Wh and keep charge above 26%.",
      hint: "Change Battery size in Mission plan. Use Systems to follow the charge through shadow.",
      test: (p, s) => [
        ["Up to 7 Wh", p.capacity <= 7],
        ["Above 26% charge", s.minCharge > 26],
      ],
    },
    {
      title: "Bring every byte home",
      scenario: "Recorder overflow",
      fields: ["storage", "radio"],
      at: 310,
      goal: "Deliver all 337.5 MB with a recorder of at most 128 MB and a downlink of at most 60 Mb/s.",
      hint: "Increase Recorder size and Peak downlink in Mission plan. Check contact times in Ground.",
      test: (p, s, q) => [
        ["Within hardware limits", p.storage <= 128 && p.radio <= 60],
        ["337.5 MB sent", q.delivered >= 337.5 - 1e-7 && q.dropped < 1e-7],
      ],
    },
    {
      title: "Race the return clock",
      scenario: "Wide formation",
      fields: ["inbound", "outbound", "stagger", "final"],
      at: 300,
      goal: "Keep the 108 m span and collect all 220 seconds. Finish by 810 s by changing only travel times and return spacing.",
      hint: "Reduce the return spacing and adjust the durations. Watch the two gate checks in Review.",
      test: (p, s) => [
        ["Full survey", s.science === 220],
        ["At most 810 s", s.duration <= 810],
      ],
    },
  ];
  function reset(p, min, max) {
    const last = p.ops.at(-1);
    return !!last && last.id === 1 && last.action === "restore" && last.at >= min && last.at <= max;
  }
  function grade(index, result, network = N.analyze(result)) {
    const task = tasks[index],
      p = result.plan,
      s = result.summary,
      base = T.presets[task.scenario];
    const changes = T.fields
      .map(([key]) => key)
      .concat("fault")
      .filter((k) => !task.fields.includes(k) && p[k] !== base[k]);
    const extra = task.fields.includes("ops") ? 1 : 0;
    const same = (a, b) => a?.at === b.at && a?.id === b.id && a?.action === b.action;
    if (p.ops.length > base.ops.length + extra || !base.ops.every((op, i) => same(op, p.ops[i])))
      changes.push("ops");
    const checks = [
      ["Original constraints", !changes.length],
      ["Flight objective", s.success],
      ...task.test(p, s, network.summary),
    ];
    return { passed: checks.every((c) => c[1]), checks, changes };
  }
  return { tasks, grade };
})();
if (typeof module === "object") module.exports = Challenges;
