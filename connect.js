#!/usr/bin/env node
"use strict";
// Loopback, single-process analysis service. Only structured data crosses the API.
const http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { randomBytes } = require("node:crypto");
const S = require("./src/scenario");
function mission(input) {
  const T = require("./src/mission"),
    V = require("./src/verification"),
    F = require("./src/fleet");
  const { preset = "Stereo survey", parameters = {}, commands = [] } = input;
  if (typeof preset !== "string" || !Object.hasOwn(T.presets, preset)) throw Error("Unknown flight preset.");
  if (
    !parameters ||
    typeof parameters !== "object" ||
    Array.isArray(parameters) ||
    Object.hasOwn(parameters, "ops") ||
    !Array.isArray(commands)
  )
    throw Error("Use a parameter object and a command array.");
  if (Object.keys(input).some((k) => !["preset", "parameters", "commands", "fleet"].includes(k)))
    throw Error("Unknown experiment option.");
  const initial = T.presets[preset];
  const plan = T.validate({ ...initial, ...parameters, ops: [...initial.ops, ...commands] });
  const f = T.simulate(plan);
  const output = {
    flight: require("./src/trades").brief(f),
    verification: V.audit(f),
    telemetry: require("./src/analysis").telemetry(f),
  };
  if (input.fleet !== undefined) {
    const r = F.run(f, input.fleet, false);
    output.fleet = { summary: r.summary, targets: F.rows(r), resources: r.resources, stations: r.stations };
  }
  return output;
}
function start(port = 0) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw Error("Choose a port from 0 to 65535.");
  const key = randomBytes(24).toString("hex");
  const html = fs.readFileSync(path.join(__dirname, "Tandem.html"));
  let revision = 0,
    document = S.pack(),
    origin;
  const server = http.createServer(async (req, res) => {
    const reply = (status, value) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(value));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      "http://" + req.headers.host !== origin ||
      (req.headers.origin !== undefined && req.headers.origin !== origin)
    )
      return reply(403, { error: "Local connections only." });
    if (req.url === "/" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    if (req.url === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.headers["x-tandem"] !== key)
      return reply(401, { error: "Use the session URL printed by Tandem." });
    if (req.method === "GET" && req.url === "/state") return reply(200, { revision, document });
    if (req.method === "GET" && req.url === "/revision") return reply(200, { revision });
    if (req.method !== "POST" || !["/publish", "/analyze", "/mission"].includes(req.url))
      return reply(404, { error: "Unknown endpoint." });
    if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] || ""))
      return reply(415, { error: "Send JSON." });
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 1500000) return reply(413, { error: "Scenario exceeds 1.5 MB." });
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (req.url === "/mission") return reply(200, mission(body));
      if (req.url === "/analyze") return reply(200, S.analyze(body));
      if (body.revision !== revision)
        return reply(409, { error: "Scenario changed. Pull the latest revision before publishing." });
      document = S.documentOf(body.document);
      revision++;
      return reply(200, { revision });
    } catch (e) {
      return reply(400, { error: e instanceof SyntaxError ? "Malformed JSON." : e.message });
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      origin = "http://127.0.0.1:" + server.address().port;
      resolve({ url: origin + "/#tandem=" + key, server });
    });
  });
}
if (require.main === module) {
  async function main() {
    const [action, filename] = process.argv.slice(2);
    if (action === "--example") {
      console.log(JSON.stringify(S.pack(), null, 2));
      return;
    }
    if (action === "--run" || action === "--mission") {
      const raw = fs.readFileSync(filename || 0, "utf8");
      if (raw.length > 1500000) throw Error("Scenario exceeds 1.5 MB.");
      console.log(JSON.stringify((action === "--run" ? S.analyze : mission)(JSON.parse(raw))));
      return;
    }
    if (action === "--help") {
      console.log("node connect.js [port] | --example | --run [scenario.json] | --mission [experiment.json]");
      return;
    }
    const { url } = await start(Number(action || 0));
    console.log(url);
    console.error(
      "Open this private session URL in your browser and use it in Python or MATLAB. Keep this terminal open. Ctrl+C ends the session.",
    );
  }
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
module.exports = { start, mission };
