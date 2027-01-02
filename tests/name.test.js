const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("Tandem keeps the same name across updates", () => {
  const readme = read("README.md");
  assert.equal(readme.split(/\r?\n/)[0], "# Tandem CubeSat Studio");
  for (const file of ["index.html", "Tandem.html"]) {
    const html = read(file);
    assert.match(html, /<title>Tandem CubeSat Studio<\/title>/);
    const brand = html.match(/<div class="brand">([\s\S]*?)<\/div>/)?.[1] || "";
    assert.equal(brand.replace(/<[^>]*>/g, "").trim().toLowerCase(), "tandem", file);
  }
  for (const file of ["README.md", "docs/operations.md", "docs/experiments.md"]) {
    assert.doesNotMatch(read(file), /\bTandem[ -]+v?\d/i, file);
  }
});
