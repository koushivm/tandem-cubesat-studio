"use strict";

// Earth is a separate, perspective camera on the same circular orbit as Ground.
// Its texture coordinates depend on simulation seconds, never on frame count.
const Horizon = (() => {
  const D = typeof require === "function" ? require("./dynamics") : Dynamics;
  const N = typeof require === "function" ? require("./network") : Network;
  const { sin, cos, sqrt, asin, atan2, PI } = Math,
    tau = 2 * PI,
    rad = PI / 180;
  const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (x) => {
    const y = sat(x);
    return y * y * (3 - 2 * y);
  };
  const framing = { low: 0.68, orbit: 0.49, wide: 0.25, space: null };
  const defaults = {
    framing: "orbit",
    lighting: "blue",
    motion: true,
    clouds: true,
    stars: true,
    grid: true,
    labels: true,
    detail: "auto",
    scope: true,
    clean: false,
  };
  function orbitAt(p, time) {
    const { n, period } = D.orbit(p.altitude);
    const u = p.anomaly * rad + n * time,
      node = p.node * rad - N.spin * time,
      i = p.inclination * rad;
    const phase = p.phase * rad + n * time;
    const dayThreshold = -sqrt(1 - (N.R / (N.R + p.altitude)) ** 2);
    return { u, node, i, time, period, phase, light: smooth(0.5 + (cos(phase) - dayThreshold) * 8), n };
  }
  // Camera-space ray intersecting the near face of a sphere. Components are
  // expressed in the radial, tangential and orbit-normal basis of the chief.
  function ray(x, y, depression, altitude, heading = 0.32) {
    const ratio = N.R / (N.R + altitude),
      shell = 1 - ratio * ratio;
    const down = sin(depression) + y * cos(depression),
      across = cos(depression) - y * sin(depression);
    const disc = down * down - (1 + x * x + y * y) * shell;
    if (down <= 0 || disc < 0) return null;
    const q = shell / (down + sqrt(disc));
    return [
      (1 - q * down) / ratio,
      (q * (x * cos(heading) + across * sin(heading))) / ratio,
      (q * (across * cos(heading) - x * sin(heading))) / ratio,
    ];
  }
  function geographic(point, orb) {
    const [a, b, c] = point;
    const x = a * cos(orb.u) - b * sin(orb.u),
      y = a * sin(orb.u) + b * cos(orb.u);
    const lon = orb.node + atan2(y * cos(orb.i) - c * sin(orb.i), x);
    return { lat: asin(D.clamp(y * sin(orb.i) + c * cos(orb.i), -1, 1)), lon: atan2(sin(lon), cos(lon)) };
  }
  function surface(w, h) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return canvas;
  }
  // A tileable, domain-warped cloud field with separate fine and broad detail.
  // This is synthetic weather. Coastlines come from the offline map.
  let texture;
  function textureAtlas() {
    if (texture) return texture;
    const land = surface(3072, 1536),
      c = land.getContext("2d");
    c.beginPath();
    for (const ring of Coast) {
      for (let i = 0; i < ring.length; i++) {
        const [lon, lat] = ring[i];
        const x = ((lon + 180) * land.width) / 360,
          y = ((90 - lat) * land.height) / 180;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.closePath();
    }
    c.fillStyle = "white";
    c.fill("evenodd");
    const data = c.getImageData(0, 0, land.width, land.height).data;
    const mask = new Uint8Array(land.width * land.height);
    for (let k = 0; k < mask.length; k++) mask[k] = data[k * 4 + 3];
    const random = new Float32Array(256 * 256);
    const rnd = D.gaussian(69497);
    for (let i = 0; i < random.length; i++) random[i] = rnd();
    function noise(x, y, m) {
      const a = Math.floor(x),
        b = Math.floor(y);
      let u = x - a,
        v = y - b;
      u *= u * (3 - 2 * u);
      v *= v * (3 - 2 * v);
      const x0 = a & m,
        x1 = (a + 1) & m,
        y0 = (b & m) << 8,
        y1 = ((b + 1) & m) << 8;
      return (
        (random[x0 | y0] * (1 - u) + random[x1 | y0] * u) * (1 - v) +
        (random[x0 | y1] * (1 - u) + random[x1 | y1] * u) * v
      );
    }
    const clouds = new Uint8Array(1024 * 1024),
      terrain = new Uint8Array(clouds.length),
      cities = new Uint8Array(clouds.length);
    for (let y = 0; y < 1024; y++) {
      for (let x = 0; x < 1024; x++) {
        const k = y * 1024 + x,
          u = x / 1024,
          v = y / 1024;
        const a = noise(u * 4, v * 4, 3),
          b = noise(2 + u * 8, v * 8, 7);
        const s = u + 0.045 * a + 0.009 * b,
          t = v + 0.046 * noise(v * 4, 3 + u * 4, 3) + 0.006 * b;
        let sum = 0.67 * a + 0.42 * b;
        let intensity = 0.63;
        for (let f = 16; f <= 512; f *= 2) {
          sum += intensity * noise((s + 0.18) * f, (t + 0.07) * f, Math.min(255, f - 1));
          intensity *= 0.74;
        }
        const micro = random[(x & 255) | ((y & 255) << 8)];
        const detail = noise(t * 128, s * 128, 127) + 0.4 * micro;
        clouds[k] =
          255 *
          sat(
            0.84 * smooth((sum + 0.25 + micro * 0.09) * 0.56) +
              0.14 * smooth(0.47 * detail + 0.38 * sum + 0.13),
          );
        terrain[k] = 255 * sat(0.5 + 0.21 * b + 0.1 * sum + 0.112 * detail + 0.06 * micro);
        cities[k] = 255 * sat(0.19 * a + 0.3 * b + 0.29 * detail + 0.43 * micro - 0.77);
      }
    }
    texture = { mask, clouds, terrain, cities };
    return texture;
  }

  function optics(w, h, altitude, style) {
    const f = Math.max(w * 0.82, h * 1.08);
    const dip = Math.acos(N.R / (N.R + altitude));
    const pitch = dip - Math.atan(((framing[style] - 0.5) * h) / f);
    return { f, pitch, dip };
  }
  // Precompute the inverse projection once per viewport and altitude. Sparse
  // knots provide the geographic coast lookup. Weather is sampled per pixel.
  function projection(w, h, altitude, style, gpu = false) {
    const { f, pitch, dip } = optics(w, h, altitude, style);
    const first = Math.max(0, Math.floor(h * framing[style]) - 2),
      size = w * (h - first);

    const rim = new Float32Array(w),
      rows = [];
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - w * 0.5) / f;
      // Solve (sin(pitch)+y cos(pitch))²=(1+x²+y²) sin²(dip).
      const a = cos(pitch) ** 2 - sin(dip) ** 2,
        b = sin(pitch) * cos(pitch),
        c = sin(pitch) ** 2 - (1 + dx * dx) * sin(dip) ** 2;
      rim[x] = h * 0.5 + (f * (-b + sqrt(Math.max(0, b * b - a * c)))) / a;
    }
    const basic = { w, h, first, rim, f, pitch, ratio: N.R / (N.R + altitude) };
    if (gpu) return basic;
    const u = new Float32Array(size),
      v = new Float32Array(size),
      depth = new Float32Array(size);
    for (let y = first; y < h; y++) {
      const row = { left: w, right: -1, knots: [] };
      for (let x = 0; x < w; x++) {
        const index = (y - first) * w + x;
        const point = ray((x + 0.5 - w * 0.5) / f, (y + 0.5 - h * 0.5) / f, pitch, altitude);
        if (!point) continue;
        if (x < row.left) row.left = x;
        row.right = x;
        const l = atan2(point[1], point[0]),
          b = asin(point[2]);
        u[index] = l;
        v[index] = b;
        depth[index] = sat((y + 0.5 - rim[x]) / h);
        if ((x - row.left) % 6 === 0) row.knots.push(point);
      }
      if (row.right >= row.left)
        row.knots.push(ray((row.right + 0.5 - w * 0.5) / f, (y + 0.5 - h * 0.5) / f, pitch, altitude));
      rows.push(row);
    }
    return { w, h, first, u, v, depth, rim, rows, f };
  }
  function palette(orb, lighting) {
    const day = lighting === "night" ? 0 : lighting === "flight" ? orb.light : 1;
    const amber = lighting === "dawn" ? 1 : lighting === "flight" ? 4 * day * (1 - day) : 0;
    return { day, amber };
  }
  const wrap = (v, n) => v - Math.floor(v / n) * n;
  function sampleTile(layer, x, y) {
    const u = Math.floor(x),
      v = Math.floor(y),
      fx = x - u,
      fy = y - v;
    const x1 = u & 1023,
      x2 = (u + 1) & 1023,
      y1 = (v & 1023) << 10,
      y2 = ((v + 1) & 1023) << 10;
    return (
      ((layer[x1 | y1] * (1 - fx) + layer[x2 | y1] * fx) * (1 - fy) +
        (layer[x1 | y2] * (1 - fx) + layer[x2 | y2] * fx) * fy) /
      255
    );
  }
  function renderPlanet(image, proj, orb, pal, cloudy) {
    const { mask, clouds, terrain, cities } = textureAtlas();
    const { w, h, first, u, v, depth, rows } = proj,
      bytes = image.data;
    const { day, amber } = pal;
    const cu = cos(orb.u),
      su = sin(orb.u),
      ci = cos(orb.i),
      si = sin(orb.i);
    const shift = orb.u * 3520,
      spin = orb.node * 280;
    const sunX = 0.73 + 0.09 * sin(orb.phase * 2.4);
    for (let y = first; y < h; y++) {
      const { left, right, knots } = rows[y - first];
      if (right < left) continue;
      let previousX, previousY;
      for (let j = 0; j < knots.length; j++) {
        const point = knots[j],
          a = point[0] * cu - point[1] * su,
          b = point[0] * su + point[1] * cu;
        const gx = (0.5 + (atan2(b * ci - point[2] * si, a) + orb.node) / tau) * 3072;
        const gy = (0.5 - asin(D.clamp(b * si + point[2] * ci, -1, 1)) / PI) * 1536;
        if (j) {
          const x0 = left + (j - 1) * 6,
            span = Math.min(6, right - x0);
          let delta = gx - previousX;
          if (Math.abs(delta) > 1536) delta -= Math.sign(delta) * 3072;
          const stepX = delta / (span || 1),
            stepY = (gy - previousY) / (span || 1);
          const xEnd = Math.min(right + 1, x0 + 6);
          let k = (y - first) * w + x0;
          for (let x = x0; x < xEnd; x++, k++) {
            const e = depth[k],
              ax = x / w,
              dx = ax - sunX;
            const lon = previousX + (x - x0) * stepX,
              lat = previousY + (x - x0) * stepY;
            const row = lat < 0 ? 0 : lat >= 1536 ? 1535 : lat | 0;
            const pos = row * 3072 + (wrap(lon, 3072) | 0);
            const land = mask[pos] / 255;
            const ice = sat((Math.abs(lat - 768) - 540) * 0.012);
            const tu = u[k] * 3520 + shift + spin,
              tv = v[k] * 3520;
            const groundX = tu + tv * 0.19,
              groundY = tv - tu * 0.13;
            const terrainLight = sampleTile(terrain, groundX, groundY);
            const dry = sat(1 - Math.abs(Math.abs(lat - 768) - 215) / 116) * land;
            const cloudX = tu + orb.time * 0.068,
              cloudY = tv + orb.time * 0.019;
            const cloud = cloudy ? sampleTile(clouds, cloudX, cloudY) : 0;
            const shadow = cloudy ? sampleTile(clouds, cloudX - 4, cloudY - 3) : 0;
            const glint = 1 / (1 + dx * dx * 65 + e * 7);
            const light = (0.61 + ax * 0.26 + glint * 0.24) * (1 - shadow * 0.4);
            const relief = land * (0.45 + terrainLight * 0.97),
              reflection = glint * (1 - land);
            const fog = 1 / (1 + e * 21),
              coast = mask[pos] > 0 && mask[pos] < 255 ? 1 : 0;
            const cover = sat(cloud + ice * 0.94);
            const lit = (1 - cover) * light,
              steam = cover * (166 + 48 * cloud + glint * 32);
            const r = (3 + relief * 58 + dry * 46 + reflection * 54) * lit + steam;
            const g = (34 + relief * 48 + dry * 11 + reflection * 80 + coast * 24) * lit + steam * 1.045;
            const bl = (74 - relief * 25 + reflection * 87 + coast * 18) * lit + steam * 1.105;
            const dusk = amber * sat(0.08 + glint * 1.35 + fog * 0.48),
              haze = fog * fog;
            const night =
              (1 - day) *
              (1 - cover) *
              land *
              sampleTile(cities, groundX, groundY) *
              sat((terrainLight - 0.44) * 6);
            const blue = day * (1 - 0.53 * amber);
            const idx = k * 4;
            bytes[idx] =
              (r * (1 - fog * 0.64) + fog * 37 + haze * 93) * day +
              (3 + cloud * 26 + fog * 21) * (1 - day) +
              dusk * (46 + fog * 78) +
              night * 250;
            bytes[idx + 1] =
              (g * (1 - fog * 0.61) + fog * 80 + haze * 98) * day +
              (13 + cloud * 39 + fog * 44) * (1 - day) +
              dusk * 22 +
              night * 152;
            bytes[idx + 2] =
              (bl * (1 - fog * 0.66) + fog * 125 + haze * 79) * blue +
              (34 + cloud * 55 + fog * 87) * (1 - blue) +
              night * 63;
            bytes[idx + 3] = 255;
          }
        }
        previousX = gx;
        previousY = gy;
      }
    }
  }
  function stars(seedCount) {
    const rnd = D.gaussian(3127);
    return Array.from({ length: seedCount }, (_, i) => [
      Math.abs(rnd()) % 1,
      Math.abs(rnd()) % 1,
      i % 39 === 0 ? 1.14 : i % 8 === 0 ? 0.75 : 0.47,
      0.2 + (Math.abs(rnd()) % 1) * 0.77,
    ]);
  }
  const skyStars = stars(1800);
  let starCache;
  function drawSky(ctx, w, h, orb, settings, pal, proj) {
    ctx.fillStyle = "#020510";
    ctx.fillRect(0, 0, w, h);
    const tone = ctx.createLinearGradient(0, 0, w * 0.34, h);
    tone.addColorStop(0, "#02040e");
    tone.addColorStop(0.62, "#091329");
    tone.addColorStop(1, "#142a47");
    ctx.fillStyle = tone;
    ctx.fillRect(0, 0, w, h);
    if (settings.stars) {
      if (!starCache || starCache.width !== w || starCache.height !== h) {
        starCache = surface(w, h);
        const paintStars = (ctx) => {
          const limit = Math.min(skyStars.length, (w * h) / 480);
          for (let i = 0; i < limit; i++) {
            const [sx, sy, r, l] = skyStars[i],
              x = wrap(sx * w - orb.u * w * 0.22, w),
              y = wrap(sy * h + orb.u * h * 0.06, h);
            ctx.fillStyle = i % 7 === 0 ? "#ffe3c9" : "#d7ecff";
            ctx.globalAlpha = l;
            ctx.beginPath();
            ctx.arc(x, y, r, 0, tau);
            ctx.fill();
            if (r > 1) {
              ctx.globalAlpha = l * 0.12;
              ctx.beginPath();
              ctx.arc(x, y, 3.5, 0, tau);
              ctx.fill();
            }
          }
        };
        paintStars(starCache.getContext("2d"));
      }
      const sx = wrap(-orb.u * w * 0.22, w),
        sy = wrap(orb.u * h * 0.06, h);
      for (const x of [sx - w, sx]) for (const y of [sy - h, sy]) ctx.drawImage(starCache, x, y);
    }
    if (!proj) return;
    const { day, amber } = pal;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    function arc(color, weight) {
      ctx.beginPath();
      ctx.moveTo(-1, proj.rim[0]);
      for (let x = 0; x < w; x += 3) ctx.lineTo(x + 0.5, proj.rim[x]);
      ctx.lineTo(w + 1, proj.rim[w - 1]);
      ctx.lineWidth = weight;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    // Soft atmospheric scattering above the geometric horizon.
    if (!proj.halo) {
      proj.halo = surface(w, h);
      const g = proj.halo.getContext("2d"),
        glowHeight = h * 0.17;
      for (let x = 0; x < w; x++) {
        const y = proj.rim[x];
        const grad = g.createLinearGradient(0, y - glowHeight, 0, y);
        grad.addColorStop(0, "rgba(5,11,32,0)");
        grad.addColorStop(0.5, "rgba(7,38,117,.23)");
        grad.addColorStop(0.85, "rgba(16,85,200,.56)");
        grad.addColorStop(1, "rgba(45,131,246,.92)");
        g.fillStyle = grad;
        g.fillRect(x, y - glowHeight, 1, glowHeight);
      }
    }
    ctx.globalAlpha = 0.58 + day * 0.42;
    ctx.drawImage(proj.halo, 0, 0);
    ctx.globalAlpha = 1;
    arc("rgba(80,190,255,.66)", Math.max(1.8, h * 0.011));
    arc("#b5f1ff", Math.max(1.35, h * 0.0045));
    const x = w * (0.73 + 0.09 * sin(orb.phase * 2.4)),
      y = proj.rim[Math.floor(x)] - 2;
    function glow(radius, color) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.globalAlpha = 0.28 + 0.4 * day;
    glow(w * 0.28, "#2178c3");
    if (amber > 0.001) {
      ctx.globalAlpha = amber;
      glow(h * 0.53, "#bc4612");
      glow(h * 0.2, "#ff831c");
      glow(h * 0.085, "#fff2ad");
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.arc(x, y, h * 0.022, 0, tau);
      ctx.fill();
    }
    if (day < 1) {
      ctx.globalAlpha = 0.55 * (1 - day);
      for (let j = 0; j < w; j += 2) {
        const f = j / w,
          t = orb.u,
          energy = 0.5 + 0.3 * sin(15 * f + t * 6) + 0.2 * sin(57 * f + t * 23);
        const y = proj.rim[j] - h * (0.02 + 0.021 * sin(f * 12 - t * 6) + 0.009 * cos(45 * f + t * 18));
        const band = ctx.createLinearGradient(0, y - h * 0.2 * energy, 0, y + 6);
        band.addColorStop(0, "transparent");
        band.addColorStop(0.85, "#14845a");
        band.addColorStop(1, "transparent");
        ctx.fillStyle = band;
        ctx.fillRect(j, y - h * 0.2 * energy, 2, h * 0.2 * energy + 6);
      }
    }
    ctx.restore();
  }
  // Render only the Earth-covered rows. Foreground geometry uses the full
  // screen resolution independently of this bounded working surface.
  function create() {
    let cacheKey,
      proj,
      canvas,
      ctx,
      planet,
      planetCtx,
      pixels,
      lastKey,
      failed = false,
      heldTime,
      priorPlan;
    function draw(c, width, height, p, time, settings) {
      const gpu =
        !failed && settings.detail !== "eco" && settings.framing !== "space"
          ? PlanetGL.renderer(textureAtlas)
          : null;
      const cap =
        settings.detail === "high"
          ? gpu
            ? 1920
            : 1250
          : settings.detail === "eco"
            ? 505
            : gpu
              ? 1250
              : 710;
      const scale = Math.min(
        1.08,
        cap / width,
        (0.72 * cap) / height,
        Math.sqrt((0.49 * cap * cap) / (width * height)),
      );
      const w = Math.round(width * scale),
        h = Math.round(height * scale);
      if (settings.motion || p !== priorPlan || heldTime === undefined) heldTime = time;
      priorPlan = p;
      const t = heldTime;
      const key = [w, h, p.altitude, settings.framing, !!gpu].join("/");
      if (cacheKey !== key) {
        c.canvas.dataset.renderer = gpu ? "WebGL 2" : "Canvas 2D";
        cacheKey = key;
        canvas = surface(w, h);
        ctx = canvas.getContext("2d");
        proj =
          settings.framing === "space" ? null : projection(w, h, p.altitude, settings.framing, !!gpu);
        if (proj && !gpu) {
          planet = surface(w, h - proj.first);
          planetCtx = planet.getContext("2d");
          pixels = planetCtx.createImageData(w, planet.height);
        }
        lastKey = null;
      }
      const stamp = [
        t,
        p.inclination,
        p.anomaly,
        p.node,
        p.phase,
        settings.lighting,
        settings.clouds,
        settings.stars,
      ].join("/");
      if (lastKey !== stamp) {
        const orb = orbitAt(p, t),
          pal = palette(orb, settings.lighting);
        drawSky(ctx, w, h, orb, settings, pal, proj);
        if (proj && gpu) {
          const rendered = gpu(proj, orb, pal, settings.clouds);
          if (!rendered) {
            failed = true;
            return draw(c, width, height, p, time, settings);
          }
          ctx.drawImage(rendered, 0, proj.first);
        } else if (proj) {
          renderPlanet(pixels, proj, orb, pal, settings.clouds);
          planetCtx.putImageData(pixels, 0, 0);
          ctx.drawImage(planet, 0, proj.first);
        }
        lastKey = stamp;
      }
      // Gentle bank of the background camera. Keep both docking ports steady.
      const angle = proj ? -0.054 + 0.047 * sin(orbitAt(p, t).u * 4.5) : 0;
      const pad = 1 + Math.abs(sin(angle)) * Math.max(width / height, height / width);
      c.save();
      c.rotate(angle);
      const cx = (width * cos(angle) + height * sin(angle)) / 2,
        cy = (-width * sin(angle) + height * cos(angle)) / 2;
      c.drawImage(canvas, cx - width * pad * 0.5, cy - height * pad * 0.5, width * pad, height * pad);
      c.restore();
    }
    return { draw };
  }
  return { orbitAt, ray, geographic, optics, defaults, palette, create };
})();
if (typeof module === "object") module.exports = Horizon;
