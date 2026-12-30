"use strict";
const fs = require("node:fs");
const path = require("node:path");
const read = (file) => fs.readFileSync(path.join(__dirname, file), "utf8");
const page = read("index.html")
  .replace(
    /<link rel="stylesheet" href="(src\/[^"]+)".*?>/g,
    (_, src) => "<style>\n" + read(src) + "</style>",
  )
  .replace(/<script src="(src\/[^"]+)"><\/script>/g, (_, src) => "<script>\n" + read(src) + "</script>")
  .replace("</head>", () => "<!--\n" + read("LICENSE") + "-->\n</head>");
if (/(href|src)="src\//.test(page)) throw Error("Unbundled reference");
fs.mkdirSync(path.join(__dirname, "dist"), { recursive: true });
fs.writeFileSync(path.join(__dirname, "dist", "Tandem.html"), page);
console.log("Built dist/Tandem.html");
