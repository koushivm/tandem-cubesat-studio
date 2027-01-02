"use strict";
// A rendered frame for the featured mission and static, illustrative gallery art.
const Covers = (() => {
  const cache = new Map();
  let preview;
  function feature(canvas) {
    if (preview) return;
    preview = Scene.create(canvas, { ...Horizon.defaults, clean: true, framing: "low", lighting: "blue" });
    preview.control("plus");
    preview.control("plus");
    preview.paint(Tandem.simulate(Tandem.baseline), 665);
  }
  function draw(key) {
    const canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 360;
    const c = canvas.getContext("2d");
    c.scale(2, 2);
    const tau = Math.PI * 2;
    const color = {
      orbit: "#53d4ff",
      fleet: "#52efbc",
      recovery: "#ffb056",
      custom: "#a0a3ff",
      trainer: "#80f1ea",
      docking: "#67c7fc",
    }[key];
    const glow = c.createRadialGradient(200, 80, 3, 200, 80, 225);
    glow.addColorStop(0, color + "46");
    glow.addColorStop(1, "#06101d");
    c.fillStyle = "#020810";
    c.fillRect(0, 0, 400, 180);
    c.fillStyle = glow;
    c.fillRect(0, 0, 400, 180);
    function ring(x, y, r, stroke, width = 1, from = 0, to = tau) {
      c.beginPath();
      c.arc(x, y, r, from, to);
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke();
    }
    function dot(x, y, r, fill) {
      c.beginPath();
      c.arc(x, y, r, 0, tau);
      c.fillStyle = fill;
      c.fill();
    }
    function beacon(x, y) {
      c.shadowColor = color;
      c.shadowBlur = 22;
      dot(x, y, 5, color);
      dot(x, y, 2.5, "#f5ffff");
      c.shadowBlur = 0;
      ring(x, y, 9, color + "77");
    }
    function grid(step) {
      c.fillStyle = color + "1a";
      for (let i = 0; i < 400; i += step) c.fillRect(i, 0, 0.55, 180);
      for (let i = 0; i < 180; i += step) c.fillRect(0, i, 400, 0.55);
    }
    if (key === "fleet") {
      c.save();
      c.translate(210, 125);
      c.scale(3.25, -3.25);
      c.translate(-99, 0);
      c.beginPath();
      for (const ring of Coast) {
        ring.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
      }
      c.fillStyle = "#23605e";
      c.fill("evenodd");
      c.strokeStyle = "#66cdb4";
      c.lineWidth = 0.2;
      c.stroke();
      c.restore();
      grid(22);
      const sites = Fleet.points("Coastal watch")
        .slice(0, 6)
        .map((t) => [210 + (t.lon - 99) * 3.25, 125 - t.lat * 3.25]);
      for (const [i, j] of [
        [0, 1],
        [0, 2],
        [0, 5],
        [5, 3],
        [5, 2],
        [5, 4],
      ]) {
        const [x, y] = sites[i],
          [a, b] = sites[j];
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo((x + a) / 2, (y + b) / 2 - 32, a, b);
        c.strokeStyle = "#81ffe2";
        c.lineWidth = 1;
        c.setLineDash([4, 3]);
        c.stroke();
      }
      c.setLineDash([]);
      for (const [x, y] of sites) beacon(x, y);
    } else if (key === "docking" || key === "custom") {
      grid(20);
      function craft(x, y, size) {
        c.save();
        c.translate(x, y);
        c.scale(size, size);
        c.lineWidth = 1.1;
        c.strokeStyle = "#a4d9fd";
        for (const sign of [-1, 1]) {
          c.save();
          c.scale(1, sign);
          c.fillStyle = "#325679";
          c.fillRect(-4, 13, 8, 12);
          c.fillStyle = "#10335c";
          c.fillRect(-15, 21, 30, 36);
          c.strokeRect(-15, 21, 30, 36);
          c.fillStyle = "#5881aa";
          for (let j = -1; j <= 1; j++) c.fillRect(j * 7.5 - 0.5, 21, 1, 36);
          for (let i = 1; i <= 5; i++) c.fillRect(-15, 21 + i * 6, 30, 0.8);
          c.restore();
        }
        c.fillStyle = "#a3c8e5";
        c.fillRect(-30, -11, 60, 22);
        c.fillStyle = "#243e55";
        c.fillRect(-26, -17, 52, 34);
        c.strokeRect(-26, -17, 52, 34);
        c.fillStyle = "#be8d4c";
        c.fillRect(-19, -13, 38, 26);
        c.fillStyle = "#bbc9d7";
        c.fillRect(-5, -17, 10, 34);
        for (const i of [-1, 1]) for (const j of [-1, 1]) dot(22 * i, 12 * j, 1.2, "#dce7f8");
        c.restore();
      }
      c.translate(200, 90);
      if (key === "custom") {
        c.strokeStyle = color;
        c.lineWidth = 1.3;
        c.setLineDash([4, 3]);
        c.beginPath();
        c.moveTo(-135, 36);
        c.quadraticCurveTo(0, -105, 135, 36);
        c.lineTo(-135, 36);
        c.stroke();
        c.setLineDash([]);
        ring(0, -33, 49, color + "77");
        craft(0, -33, 0.65);
        for (const sign of [-1, 1]) {
          craft(sign * 135, 36, 0.46);
          beacon(sign * 66, 36);
        }
      } else {
        c.rotate(-0.19);
        for (let i = 0; i < 2; i++) ring(0, 0, 83 + i * 14, color + "8a", 1, -0.33, 0.33);
        c.strokeStyle = color;
        c.setLineDash([4, 4]);
        c.beginPath();
        c.moveTo(-125, 0);
        c.lineTo(125, 0);
        c.stroke();
        c.setLineDash([]);
        craft(-111, 0, 0.83);
        craft(0, 0, 1.25);
        craft(127, 0, 0.83);
      }
    } else if (key === "orbit") {
      const { mask } = Horizon.textureAtlas();
      const radius = 78;
      for (let k = 0; k < 220; k++)
        dot((k * 83.7) % 400, (k * k * 31.1) % 180, k % 4 === 0 ? 0.78 : 0.36, "#cff6ff8a");
      c.translate(200, 102);
      const planet = c.createRadialGradient(-41, -58, 0, 0, 0, radius);
      planet.addColorStop(0, "#1682b9");
      planet.addColorStop(0.85, "#0b2142");
      planet.addColorStop(1, "#0d4e85");
      c.shadowColor = color;
      c.shadowBlur = 28;
      dot(0, 0, radius, planet);
      c.shadowBlur = 0;
      for (let j = -radius; j < radius; j += 2) {
        for (let i = -radius; i < radius; i += 2) {
          const z = Math.sqrt(radius ** 2 - i * i - j * j);
          if (!Number.isFinite(z)) continue;
          const lon = (Math.atan2(i, z) / tau + 0.5 + 0.22) % 1,
            lat = 0.5 + Math.asin(j / radius) / Math.PI;
          if (mask[Math.floor(lat * 1536) * 3072 + Math.floor(lon * 3072)] > 120) dot(i, j, 0.8, "#a1edff92");
        }
      }
      ring(0, 0, radius, "#91e2ff", 1.2);
      for (const [index, angle] of [-0.44, 0.37, -0.87].entries()) {
        c.save();
        c.rotate(angle);
        const r = 156 - index * 15;
        for (const front of [false, true]) {
          c.save();
          if (!front) {
            c.beginPath();
            c.rect(-400, -400, 800, 800);
            c.arc(0, 0, radius, 0, tau);
            c.clip("evenodd");
          }
          c.beginPath();
          c.ellipse(0, 0, r, 30 + index * 6, 0, front ? 0 : Math.PI, front ? Math.PI : tau);
          c.strokeStyle = front ? (index === 1 ? "#ffcb70" : "#b8ecff") : color + "87";
          c.lineWidth = front ? 1.2 : 0.7;
          c.stroke();
          c.restore();
        }
        const u = [0.6, 2.65, 0.95][index];
        beacon(Math.cos(u) * r, Math.sin(u) * (30 + index * 6));
        c.restore();
      }
    } else if (key === "trainer") {
      grid(20);
      c.translate(200, 90);
      ring(0, 0, 62, color + "af");
      ring(0, 0, 40, color + "9e");
      c.strokeStyle = color;
      c.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        c.rotate(tau / 4);
        c.beginPath();
        c.moveTo(12, 0);
        c.lineTo(83, 0);
        c.stroke();
        for (let j = -6; j <= 6; j++)
          ring(0, 0, 67 + (j % 2) * 2, color, 3, j * 0.1 - 0.008, j * 0.1 + 0.008);
      }
      ring(0, 0, 8, color);
      beacon(21, -18);
      for (const sign of [-1, 1]) {
        for (let i = -4; i <= 4; i++) {
          c.fillStyle = i <= 0 ? color : "#396875";
          c.fillRect(sign * 125, i * 8, i % 2 === 0 ? 25 : 15, 2);
        }
      }
    } else {
      grid(20);
      c.translate(200, 90);
      for (let k = 0; k < 3; k++) {
        const s = k ? -1 : 1;
        c.fillStyle = color + "88";
        c.fillRect(s * 90, -0.5, s * 50, 1);
        for (let j = 0; j < 5; j++) c.fillRect(s * (120 + j * 5), -19, 1, 6);
      }
      dot(0, 0, 74, "#101c29");
      for (const [r, col, w] of [
        [86, color + "59", 1],
        [75, "#08111d", 6],
        [72, "#73828e", 3],
        [66, "#273746", 9],
        [62, "#adc0d2", 1],
        [53, "#090f18", 14],
        [45, color, 2],
        [39, "#5d6c78", 8],
        [33, "#cfdde1", 1],
      ])
        ring(0, 0, r, col, w);
      for (let j = 0; j < 60; j++) {
        c.rotate(tau / 60);
        c.fillStyle = j % 5 === 0 ? color : "#93acbb";
        c.fillRect(-0.5, 77, 1, j % 5 === 0 ? 7 : 3);
        if (j % 5 === 0) {
          dot(0, 66, 3, "#070f17");
          dot(0, 66, 1.6, "#acb9c0");
          ring(0, 0, 54, j % 15 === 0 ? color : "#354554", 8, 0, 0.42);
        }
        if (j % 15 === 0) {
          c.fillStyle = color;
          c.fillRect(-7, 38, 14, 4);
          c.fillRect(-0.5, 8, 1, 21);
        }
      }
      ring(0, 0, 5, color);
      dot(0, 0, 1, "#fff");
      for (let k = 0; k < 4; k++) {
        c.rotate(tau / 4);
        c.strokeStyle = color + "bb";
        c.lineWidth = 1.3;
        c.beginPath();
        c.moveTo(95, 15);
        c.lineTo(95, -15);
        c.lineTo(88, -15);
        c.stroke();
      }
    }
    return canvas;
  }
  function tile(key) {
    if (!cache.has(key)) cache.set(key, draw(key));
    const src = cache.get(key);
    const canvas = src.cloneNode();
    canvas.setAttribute("aria-hidden", "true");
    canvas.getContext("2d").drawImage(src, 0, 0);
    return canvas;
  }
  return { feature, tile };
})();
