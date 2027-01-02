"use strict";
// Scripts embed data only. No file paths, server addresses or session credentials.
const ScenarioScripts = (() => {
  function generate(language, doc, samples) {
    const rows = samples.map((p) => [
      p.time_s,
      p.elevation_deg,
      p.range_km,
      p.range_rate_km_s,
      p.margin_db,
      Number(p.access),
    ]);
    const raw = JSON.stringify({ ...doc, channel: null });
    const header = "time_s, elevation_deg, range_km, range_rate_km_s, margin_db, access";
    if (language === "python")
      return [
        "# Edit the model below and open the resulting JSON in Tandem → Scenario.",
        "import json",
        "from pathlib import Path",
        "",
        "def model(time_s, elevation_deg, range_km, range_rate_km_s, margin_db, access):",
        "    # One-way propagation delay, including samples below the horizon.",
        "    return 1000 * range_km / 299792.458",
        "",
        'name, unit = "One way delay", "ms"',
        "document = json.loads(r'''" + raw + "''')",
        "# " + header,
        "rows = [",
        ...rows.map((row) => "    " + JSON.stringify(row) + ","),
        "]",
        "values = [model(*row) for row in rows]",
        'document["channel"] = dict(name=name, unit=unit, values=values)',
        'output = Path(__file__).with_name("Tandem-python.json")',
        'with output.open("x", encoding="utf-8") as stream:',
        "    json.dump(document, stream, allow_nan=False, ensure_ascii=False)",
        "print(output)",
        "",
      ].join("\n");
    if (language !== "matlab") throw Error("Unknown language.");
    return [
      "% Edit the model below and open the resulting JSON in Tandem → Scenario.",
      "% Each row is a time sample. The default model gives one-way delay in ms.",
      "model = @(data) 1000 .* data(:,3) ./ 299792.458;",
      "name = 'One way delay'; unit = 'ms';",
      "doc = jsondecode([" +
        raw
          .match(/.{1,108}/gu)
          .map((x) => "'" + x + "'")
          .join(" ...\n    ") +
        "]);",
      "% " + header,
      "data = [",
      ...rows.map((row) => "    " + row.join(" ") + ";"),
      "];",
      "values = model(data);",
      "assert(isvector(values) && isreal(values) && numel(values)==size(data,1) && all(isfinite(values)));",
      "doc.channel = struct('name', name, 'unit', unit, 'values', values(:));",
      "doc.scenario.satellites = num2cell(reshape(doc.scenario.satellites, 1, []));",
      "doc.scenario.sites = num2cell(reshape(doc.scenario.sites, 1, []));",
      "filename = fullfile(fileparts(mfilename('fullpath')), 'Tandem-matlab.json');",
      "assert(~isfile(filename), 'Choose a new filename');",
      "fid = fopen(filename, 'wt', 'n', 'UTF-8');",
      "assert(fid >= 0, 'Cannot open file');",
      "guard = onCleanup(@() fclose(fid));",
      "fprintf(fid, '%s\\n', jsonencode(doc));",
      "clear guard",
      "disp(filename);",
      "",
    ].join("\n");
  }
  const examples = {
    python: `from tandem import Tandem

t = Tandem(input("Session URL: "))
r = t.analyze()
print(r["pair"]["covered_s"])
delay = [1000 * p["range_km"] / 299792.458
         for p in r["samples"]]
t.channel("One way delay", "ms", delay)
t.publish()`,
    matlab: `t = TandemClient(input('Session URL: ', 's'));
r = t.analyze();
disp(r.pair.covered_s)
delay = 1000 .* [r.samples.range_km] ./ 299792.458;
t.channel('One way delay', 'ms', delay);
t.publish();`,
  };
  return { generate, examples };
})();
if (typeof module === "object") module.exports = ScenarioScripts;
