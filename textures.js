/*
 * Camus — L'Étranger / 局外人
 * Procedural texture workshop.
 *
 * Everything here is painted into 2D canvases at load time: the sage cloth,
 * the belly-band paper, letterpress ink, page edges and the quilted surface.
 * The only photographic input is the publisher's cover scan (embedded as a
 * data URI), used for the front of the jacket and the printed belly band.
 */
(function () {
  'use strict';

  const T = (window.CamusTextures = {});

  // ---------------------------------------------------------------------------
  // small helpers
  // ---------------------------------------------------------------------------
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (t) => t * t * (3 - 2 * t);

  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    return { c, ctx, w: c.width, h: c.height };
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
  }

  function canvasTexture(cv, srgb) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  function dataTexture(cv, repeatX, repeatY) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX || 1, repeatY || 1);
    t.anisotropy = 8;
    return t;
  }

  // value noise, used for paper and fabric tooth
  function hash2(x, y, seed) {
    let n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function valueNoise(x, y, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    const a = hash2(xi, yi, seed);
    const b = hash2(xi + 1, yi, seed);
    const c = hash2(xi, yi + 1, seed);
    const d = hash2(xi + 1, yi + 1, seed);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  }
  function fbm(x, y, seed, oct) {
    let v = 0, a = 0.5, f = 1;
    for (let i = 0; i < (oct || 4); i++) {
      v += valueNoise(x * f, y * f, seed + i * 13) * a;
      f *= 2;
      a *= 0.5;
    }
    return v;
  }

  function addGrain(ctx, w, h, amount, seed) {
    const r = rng(seed || 1);
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (r() - 0.5) * amount;
      d[i] = clamp(d[i] + n, 0, 255);
      d[i + 1] = clamp(d[i + 1] + n, 0, 255);
      d[i + 2] = clamp(d[i + 2] + n, 0, 255);
    }
    ctx.putImageData(img, 0, 0);
  }

  function addFibers(ctx, w, h, seed, opacity) {
    const r = rng(seed || 7);
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < 900; i++) {
      const x = r() * w;
      const len = 20 + r() * h * 0.46;
      const y = r() * h - len * 0.2;
      const light = r() > 0.46;
      ctx.strokeStyle = light
        ? 'rgba(255,252,244,' + (0.02 + r() * 0.09) * opacity + ')'
        : 'rgba(76,69,58,' + (0.015 + r() * 0.06) * opacity + ')';
      ctx.lineWidth = 0.35 + r() * 0.9;
      const bend = (r() - 0.5) * 7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(x + bend, y + len * 0.35, x - bend * 0.6, y + len * 0.7, x + bend * 0.2, y + len);
      ctx.stroke();
    }
    ctx.restore();
  }

  function edgeShade(ctx, w, h, strength) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(255,255,255,' + (0.10 * strength) + ')');
    g.addColorStop(0.12, 'rgba(255,255,255,0)');
    g.addColorStop(0.85, 'rgba(54,48,38,0)');
    g.addColorStop(1, 'rgba(54,48,38,' + (0.16 * strength) + ')');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    const gh = ctx.createLinearGradient(0, 0, w, 0);
    gh.addColorStop(0, 'rgba(58,52,42,' + (0.10 * strength) + ')');
    gh.addColorStop(0.06, 'rgba(58,52,42,0)');
    gh.addColorStop(0.94, 'rgba(58,52,42,0)');
    gh.addColorStop(1, 'rgba(58,52,42,' + (0.10 * strength) + ')');
    ctx.fillStyle = gh;
    ctx.fillRect(0, 0, w, h);
  }

  // ---------------------------------------------------------------------------
  // fabric — the muted sage cloth binding
  // ---------------------------------------------------------------------------
  function paintCloth(ctx, w, h, base, seed, detail) {
    const r = rng(seed || 11);
    detail = detail == null ? 1 : detail;
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // broad, soft modulation of the cloth tone
    for (let i = 0; i < 26; i++) {
      const x = r() * w, y = r() * h;
      const rad = (0.08 + r() * 0.24) * Math.max(w, h);
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() > 0.5 ? 'rgba(255,255,246,0.055)' : 'rgba(50,58,50,0.045)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    // the fine vertical grain of the cloth
    const fibers = 1300 * detail;
    for (let i = 0; i < fibers; i++) {
      const x = r() * w;
      const amp = 0.35 + r() * 2.1;
      const freq = 0.003 + r() * 0.018;
      const phase = r() * TAU;
      const light = r() > 0.42;
      const a = (0.022 + r() * 0.10) * detail;
      ctx.strokeStyle = light
        ? 'rgba(255,255,248,' + a + ')'
        : 'rgba(42,48,41,' + a * 0.9 + ')';
      ctx.lineWidth = 0.35 + r() * 1.25;
      ctx.beginPath();
      for (let y = -4; y <= h + 4; y += 7) {
        const px = x + Math.sin(y * freq + phase) * amp + (r() - 0.5) * 0.45;
        if (y === -4) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();
    }

    // sparse long creases, like a book cover that has been handled
    for (let i = 0; i < 26; i++) {
      const x = r() * w;
      const y0 = r() * h;
      const len = h * (0.08 + r() * 0.28);
      const g = ctx.createLinearGradient(x - 8, y0, x + 8, y0 + len);
      g.addColorStop(0, 'rgba(255,255,250,0.00)');
      g.addColorStop(0.5, 'rgba(255,255,250,' + (0.045 + r() * 0.055) + ')');
      g.addColorStop(1, 'rgba(42,48,41,0.035)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 2 + r() * 7;
      ctx.beginPath();
      ctx.moveTo(x + (r() - 0.5) * 9, y0);
      ctx.bezierCurveTo(x + (r() - 0.5) * 20, y0 + len * 0.3, x + (r() - 0.5) * 16, y0 + len * 0.7, x + (r() - 0.5) * 9, y0 + len);
      ctx.stroke();
    }

    if (detail >= 1) addGrain(ctx, w, h, 9, seed + 3);
  }

  function makeClothTile(seed) {
    const { c, ctx, w, h } = canvas(768, 768);
    paintCloth(ctx, w, h, '#a9b3aa', seed || 21, 1.15);
    addGrain(ctx, w, h, 7, seed + 9);
    return c;
  }

  // height -> tangent-space normal map
  function normalFromHeight(src, strength, tile) {
    const w = src.width, h = src.height;
    const sctx = src.getContext('2d');
    const s = sctx.getImageData(0, 0, w, h).data;
    const out = canvas(w, h);
    const img = out.ctx.createImageData(w, h);
    const d = img.data;
    const at = (x, y) => {
      if (tile) {
        x = ((x % w) + w) % w;
        y = ((y % h) + h) % h;
      } else {
        x = clamp(x, 0, w - 1);
        y = clamp(y, 0, h - 1);
      }
      return s[(y * w + x) * 4] / 255;
    };
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
        const dy = (at(x, y - 1) - at(x, y + 1)) * strength;
        let nx = dx, ny = dy, nz = 1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l; ny /= l; nz /= l;
        const i = (y * w + x) * 4;
        d[i] = (nx * 0.5 + 0.5) * 255;
        d[i + 1] = (ny * 0.5 + 0.5) * 255;
        d[i + 2] = (nz * 0.5 + 0.5) * 255;
        d[i + 3] = 255;
      }
    }
    out.ctx.putImageData(img, 0, 0);
    return out.c;
  }

  function makeFabricNormal(seed, strength) {
    const { c, ctx, w, h } = canvas(512, 512);
    const r = rng(seed || 5);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      const x = r() * w;
      const light = r() > 0.5;
      ctx.strokeStyle = light ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.5 + r() * 2.1;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const px = x + Math.sin(y * 0.02 + r() * 6) * 1.5;
        if (y === 0) ctx.moveTo(px, y);
        else ctx.lineTo(px, y);
      }
      ctx.stroke();
    }
    // low frequency undulation, keeps highlights from looking flat
    for (let i = 0; i < 16; i++) {
      const g = ctx.createRadialGradient(r() * w, r() * h, 0, r() * w, r() * h, 90 + r() * 160);
      g.addColorStop(0, 'rgba(255,255,255,0.12)');
      g.addColorStop(1, 'rgba(0,0,0,0.06)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    return normalFromHeight(c, strength || 1.1, true);
  }

  // ---------------------------------------------------------------------------
  // paper
  // ---------------------------------------------------------------------------
  function paintPaper(ctx, w, h, base, seed) {
    const r = rng(seed || 33);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);

    // soft uneven sizing / age
    for (let i = 0; i < 90; i++) {
      const x = r() * w, y = r() * h;
      const rad = 20 + r() * Math.max(w, h) * 0.16;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      const warm = r() > 0.35;
      g.addColorStop(0, warm ? 'rgba(196,176,139,0.035)' : 'rgba(255,255,246,0.05)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }

    addFibers(ctx, w, h, seed + 4, 1.2);

    // faint foxing spots
    for (let i = 0; i < 16; i++) {
      const x = r() * w, y = r() * h;
      const rad = 1 + r() * 5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 3);
      g.addColorStop(0, 'rgba(140,112,72,0.09)');
      g.addColorStop(1, 'rgba(140,112,72,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - rad * 3, y - rad * 3, rad * 6, rad * 6);
    }
    addGrain(ctx, w, h, 7, seed + 8);
  }

  function makePaperTile(seed) {
    const { c, ctx, w, h } = canvas(512, 512);
    paintPaper(ctx, w, h, '#efe9db', seed || 12);
    return c;
  }

  function makePaperNormal(seed) {
    const { c, ctx, w, h } = canvas(512, 512);
    const r = rng(seed || 8);
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 550; i++) {
      ctx.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.09)';
      ctx.lineWidth = 0.4 + r() * 1.2;
      const x = r() * w, y = r() * h, l = 3 + r() * 22;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 2, y + l);
      ctx.stroke();
    }
    return normalFromHeight(c, 0.7, true);
  }

  // ---------------------------------------------------------------------------
  // paper edges of the page block
  // ---------------------------------------------------------------------------
  function makePageEdge(mode, seed) {
    // The fore edge is long and narrow; the head is wide and shallow. They
    // need different line densities, otherwise the fore edge repeats a thick
    // stripe every millimetre and reads as corrugated board.
    const isFore = mode !== 'top';
    const w = 1024;
    const h = isFore ? 1024 : 512;
    const { c, ctx } = canvas(w, h);
    const r = rng(seed || 44);

    const foreEdge = mode === 'fore';
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, foreEdge ? '#e9dfca' : '#e2d7c2');
    g.addColorStop(0.055, foreEdge ? '#f5ecda' : '#efe6d4');
    g.addColorStop(0.5, foreEdge ? '#f0e7d5' : '#ebe1cd');
    g.addColorStop(0.945, foreEdge ? '#e9dfc9' : '#e4d9c3');
    g.addColorStop(1, foreEdge ? '#dbcfb8' : '#d6cab3');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // The leaves are stacked through the book's thickness: on the fore edge
    // their cut edges are vertical lines across the depth, not horizontal
    // bands up the height. Draw the hairlines in a rotated frame so the fore
    // edge finally reads as a stack of paper instead of corrugated board.
    ctx.save();
    if (isFore) {
      ctx.translate(w, 0);
      ctx.rotate(Math.PI / 2);
    }

    // broad, irregular gatherings; barely there, never a repeating band.
    // They run with the leaves, so they sit across the depth of the block.
    const gathers = isFore ? 4 : 2;
    for (let i = 0; i < gathers; i++) {
      const cy = h * (0.08 + r() * 0.84);
      const rad = h * (0.016 + r() * 0.026);
      const gg = ctx.createLinearGradient(0, cy - rad, 0, cy + rad);
      gg.addColorStop(0, 'rgba(86,74,56,0)');
      gg.addColorStop(0.5, 'rgba(86,74,56,' + (0.016 + r() * 0.02) + ')');
      gg.addColorStop(1, 'rgba(86,74,56,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(0, cy - rad, w, rad * 2);
    }

    // leaf / fibre hairlines. The fore edge gets many more, at much lower
    // contrast, because it compresses ~200 mm of paper into the frame.
    const lines = isFore ? 380 : 84;
    for (let i = 0; i < lines; i++) {
      const y = ((i + 0.15 + r() * 0.7) * h) / lines;
      const dark = r();
      const alpha = 0.035 + dark * 0.10;
      const heavy = r() < 0.03;
      ctx.strokeStyle = dark > 0.28
        ? 'rgba(100,89,69,' + (heavy ? alpha + 0.03 : alpha) + ')'
        : 'rgba(255,251,240,' + (0.045 + r() * 0.08) + ')';
      ctx.lineWidth = heavy ? 1.1 + r() * 0.5 : 0.45 + r() * 0.6;
      ctx.beginPath();
      const wob = (r() - 0.5) * (isFore ? 1.5 : 0.9);
      ctx.moveTo(-w * 0.02, y);
      ctx.bezierCurveTo(w * 0.32, y + wob, w * 0.68, y - wob, w * 1.02, y + (r() - 0.5) * 0.8);
      ctx.stroke();
      // an occasional lighter fibre right beside a darker one
      if (r() < 0.2) {
        ctx.strokeStyle = 'rgba(255,252,242,' + (0.05 + r() * 0.06) + ')';
        ctx.lineWidth = 0.4;
        ctx.beginPath();
        ctx.moveTo(w * 0.01, y + 0.8);
        ctx.lineTo(w * 0.99, y + 0.8 + (r() - 0.5) * 0.5);
        ctx.stroke();
      }
    }

    // a handful of faint signature shadows, at irregular intervals
    const sigs = isFore ? 5 : 2;
    for (let i = 0; i < sigs; i++) {
      const y = h * (0.1 + r() * 0.8);
      const a = 0.04 + r() * 0.035;
      ctx.strokeStyle = 'rgba(94,82,63,' + a + ')';
      ctx.lineWidth = 1.3 + r() * 1.6;
      ctx.beginPath();
      ctx.moveTo(w * (0.01 + r() * 0.05), y);
      ctx.lineTo(w * (0.94 + r() * 0.05), y + (r() - 0.5) * 1.2);
      ctx.stroke();
    }
    ctx.restore();

    // fibre dust trapped between the leaves
    for (let i = 0; i < 3800; i++) {
      const x = r() * w, y = r() * h;
      ctx.fillStyle = r() > 0.48 ? 'rgba(255,252,240,0.07)' : 'rgba(88,78,61,0.05)';
      ctx.fillRect(x, y, 0.7 + r() * 0.9, 0.7 + r() * 2.2);
    }

    // low-frequency foxing / handling tone, so the block never looks printed
    for (let i = 0; i < (isFore ? 16 : 8); i++) {
      const x = r() * w, y = r() * h;
      const rad = (0.03 + r() * 0.12) * h;
      const gg = ctx.createRadialGradient(x, y, 0, x, y, rad);
      gg.addColorStop(0, r() > 0.5 ? 'rgba(255,250,236,0.035)' : 'rgba(120,102,76,0.028)');
      gg.addColorStop(1, 'rgba(255,250,236,0)');
      ctx.fillStyle = gg;
      ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // the head and tail corners are slightly grubbier than the middle
    const vg = ctx.createLinearGradient(0, 0, 0, h);
    vg.addColorStop(0, 'rgba(74,64,50,0.10)');
    vg.addColorStop(0.05, 'rgba(74,64,50,0)');
    vg.addColorStop(0.95, 'rgba(74,64,50,0)');
    vg.addColorStop(1, 'rgba(74,64,50,0.10)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // the two ends of the fore edge sit against the boards
    const hg = ctx.createLinearGradient(0, 0, w, 0);
    hg.addColorStop(0, 'rgba(74,64,50,0.07)');
    hg.addColorStop(0.04, 'rgba(74,64,50,0)');
    hg.addColorStop(0.96, 'rgba(74,64,50,0)');
    hg.addColorStop(1, 'rgba(74,64,50,0.07)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, w, h);

    return c;
  }

  // ---------------------------------------------------------------------------
  // quilted fabric ground
  // ---------------------------------------------------------------------------
  function makeQuilt() {
    const S = 1024;
    const color = canvas(S, S);
    const height = canvas(S, S);
    const c = color.ctx, hc = height.ctx;
    const r = rng(71);

    c.fillStyle = '#e9e1d2';
    c.fillRect(0, 0, S, S);
    hc.fillStyle = '#7a7a7a';
    hc.fillRect(0, 0, S, S);

    // subtle cloth tone variation
    for (let i = 0; i < 70; i++) {
      const x = r() * S, y = r() * S, rad = 60 + r() * 260;
      const g = c.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, r() > 0.5 ? 'rgba(255,252,240,0.14)' : 'rgba(140,124,98,0.035)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, S, S);
    }

    // quilted diamond grid, period exactly 256 so the tile repeats
    const period = 256;
    const half = period / 2;
    // puff the cells
    for (let i = 0; i < 8; i++) {
      for (let j = 0; j < 8; j++) {
        const cx = i * period + half, cy = j * period + half;
        const g = c.createRadialGradient(cx - 30, cy - 36, 10, cx, cy, 156);
        g.addColorStop(0, 'rgba(255,252,243,0.15)');
        g.addColorStop(0.7, 'rgba(255,252,243,0.02)');
        g.addColorStop(1, 'rgba(117,100,76,0.045)');
        c.fillStyle = g;
        c.fillRect(i * period, j * period, period, period);

        const hg = hc.createRadialGradient(cx, cy, 4, cx, cy, 180);
        hg.addColorStop(0, '#ffffff');
        hg.addColorStop(0.78, '#8f8f8f');
        hg.addColorStop(1, '#242424');
        hc.fillStyle = hg;
        hc.fillRect(i * period, j * period, period, period);
      }
    }

    // seams: two-stitch lines forming diamonds
    const drawSeam = (ctx, colorMode, offset) => {
      ctx.save();
      ctx.lineCap = 'round';
      for (let k = -8; k < 17; k++) {
        // x + y = k*period
        ctx.beginPath();
        ctx.moveTo(k * period - offset, -offset);
        ctx.lineTo(k * period + S + offset, S + offset);
        ctx.strokeStyle = colorMode ? 'rgba(120,104,82,0.17)' : 'rgba(0,0,0,0.55)';
        ctx.lineWidth = colorMode ? 3 : 6;
        ctx.stroke();
        // x - y = k*period
        ctx.beginPath();
        ctx.moveTo(k * period - offset, S + offset);
        ctx.lineTo(k * period + S + offset, -offset);
        ctx.stroke();
      }
      ctx.restore();
    };
    drawSeam(c, true, 0);
    drawSeam(hc, false, 0);

    // tiny stitch marks beside each seam
    c.save();
    c.strokeStyle = 'rgba(125,110,86,0.38)';
    c.lineWidth = 1.3;
    c.setLineDash([3, 7]);
    for (let k = -8; k < 17; k++) {
      c.beginPath();
      c.moveTo(k * period + 7, 0);
      c.lineTo(k * period + 7 + S, S);
      c.stroke();
      c.beginPath();
      c.moveTo(k * period - 7, 0);
      c.lineTo(k * period - 7 + S, S);
      c.stroke();
      c.beginPath();
      c.moveTo(k * period + 7, S);
      c.lineTo(k * period + 7 + S, 0);
      c.stroke();
      c.beginPath();
      c.moveTo(k * period - 7, S);
      c.lineTo(k * period - 7 + S, 0);
      c.stroke();
    }
    c.restore();

    // cloth fibre
    addFibers(c, S, S, 72, 1.0);
    addGrain(c, S, S, 5, 73);

    // small stitched star / constellation, echoing the quilt in the reference
    c.save();
    c.translate(795, 190);
    c.rotate(-0.1);
    c.strokeStyle = 'rgba(112,127,111,0.28)';
    c.lineWidth = 2.2;
    c.setLineDash([4, 5]);
    const star = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2;
      const rr = i % 2 === 0 ? 42 : 15;
      star.push([Math.cos(a) * rr, Math.sin(a) * rr]);
    }
    c.beginPath();
    star.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    c.closePath();
    c.stroke();
    c.restore();

    const normal = normalFromHeight(height.c, 2.1, true);
    return {
      color: color.c,
      normal,
      roughness: (() => {
        const rc = canvas(S, S);
        rc.ctx.fillStyle = '#d8d8d8';
        rc.ctx.fillRect(0, 0, S, S);
        addGrain(rc.ctx, S, S, 16, 74);
        return rc.c;
      })(),
    };
  }

  // ---------------------------------------------------------------------------
  // lettering
  // ---------------------------------------------------------------------------
  const CN_SERIF = '"SimSun", "Songti SC", "Noto Serif CJK SC", "STSong", serif';
  const CN_SANS = '"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const LATIN_SERIF = 'Georgia, "Times New Roman", "Songti SC", serif';
  const SCRIPT = '"Segoe Script", "Bradley Hand", "Snell Roundhand", "Comic Sans MS", cursive';

  function setFont(ctx, size, family, weight, style) {
    ctx.font = (style || '') + ' ' + (weight || '') + ' ' + size + 'px ' + family;
  }

  function wrapLines(ctx, text, maxWidth) {
    const chars = Array.from(text);
    const lines = [];
    let line = '';
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === '\n') {
        lines.push(line);
        line = '';
        continue;
      }
      const test = line + ch;
      if (line && ctx.measureText(test).width > maxWidth) {
        // do not begin a line with closing punctuation
        if ('，。、；：！？）》」』”’…—'.includes(ch) && line.length > 1) {
          const last = line[line.length - 1];
          lines.push(line.slice(0, -1));
          line = last + ch;
        } else {
          lines.push(line);
          line = ch;
        }
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawParagraph(ctx, text, x, y, maxWidth, lineHeight, opts) {
    opts = opts || {};
    const lines = wrapLines(ctx, text, maxWidth);
    let yy = y;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const isLast = li === lines.length - 1;
      if (opts.justify && !isLast) {
        const chars = Array.from(line);
        let total = 0;
        const widths = chars.map((ch) => ctx.measureText(ch).width);
        widths.forEach((w) => (total += w));
        const gap = chars.length > 1 ? (maxWidth - total) / (chars.length - 1) : 0;
        let xx = x;
        for (let i = 0; i < chars.length; i++) {
          ctx.fillText(chars[i], xx, yy);
          xx += widths[i] + gap;
        }
      } else {
        ctx.fillText(line, x, yy);
      }
      yy += lineHeight;
    }
    return yy;
  }

  function verticalText(ctx, text, x, y, step, drawChar) {
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i++) {
      if (drawChar) drawChar(chars[i], x, y + i * step, i);
      else ctx.fillText(chars[i], x, y + i * step);
    }
  }

  function debossedText(ctx, text, x, y, font, color, align) {
    ctx.save();
    ctx.font = font;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255,255,248,0.20)';
    ctx.fillText(text, x + 1.4, y + 1.8);
    ctx.fillStyle = color || 'rgba(32,31,27,0.92)';
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // front cover — photograph above the band, hand-painted cloth beneath
  // ---------------------------------------------------------------------------
  function makeFrontCover(img) {
    const W = 1536, H = 2200;
    const { c, ctx } = canvas(W, H);
    // only the lower half of this cloth shows once the band is off, so keep it
    // quieter and closer to the tone of the scanned cloth above
    paintCloth(ctx, W, H, '#99a69c', 101, 0.55);

    // the scan occupies the upper 49.32% exactly
    const scanH = Math.round(H * (1085 / 2200));
    ctx.drawImage(img, 0, 0, W, scanH);

    // softly carry the scan's last row down into the cloth, so removing the
    // belly band does not reveal a hard seam
    const strip = canvas(W, 18);
    strip.ctx.drawImage(img, 0, img.height - 22, img.width, 18, 0, 0, W, 18);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.drawImage(strip.c, 0, scanH - 3, W, 42);
    ctx.globalAlpha = 0.22;
    ctx.drawImage(strip.c, 0, scanH + 33, W, 95);
    ctx.restore();

    // let the scanned cloth dissolve into the cloth below it
    const seamTone = ctx.createLinearGradient(0, scanH - 4, 0, scanH + 110);
    seamTone.addColorStop(0, 'rgba(153,166,156,0)');
    seamTone.addColorStop(0.35, 'rgba(153,166,156,0.16)');
    seamTone.addColorStop(1, 'rgba(153,166,156,0)');
    ctx.fillStyle = seamTone;
    ctx.fillRect(0, scanH - 4, W, 120);

    // Under the band the cover is the same cloth, not a second, paler
    // material. Stretch a clean band of the scan down the cover so the grain
    // and tone continue when the band is lifted away; stretching a vertical
    // weave vertically is invisible, while tiling it is not. The patch is
    // taken from the bottom of the scan, just above the band, so its tone
    // meets the seam instead of sitting a shade darker than it.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, scanH, W, H - scanH);
    ctx.clip();
    ctx.drawImage(img, 24, 560, img.width - 48, 185, 0, scanH, W, H - scanH);
    // a soft studio falloff keeps the grain from looking pasted on
    const lg = ctx.createLinearGradient(0, scanH, 0, H);
    lg.addColorStop(0, 'rgba(255,252,242,0.01)');
    lg.addColorStop(0.55, 'rgba(40,46,40,0.00)');
    lg.addColorStop(1, 'rgba(40,46,40,0.045)');
    ctx.fillStyle = lg;
    ctx.fillRect(0, scanH, W, H - scanH);
    ctx.restore();

    // a barely-there fold where the scan was joined
    const fold = ctx.createLinearGradient(0, scanH - 6, 0, scanH + 8);
    fold.addColorStop(0, 'rgba(59,66,58,0)');
    fold.addColorStop(0.5, 'rgba(59,66,58,0.05)');
    fold.addColorStop(1, 'rgba(255,252,242,0.04)');
    ctx.fillStyle = fold;
    ctx.fillRect(0, scanH - 6, W, 14);

    // the cloth cover under the band carries a quiet debossed title
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const titleY = scanH + 330;
    ctx.font = '104px ' + CN_SERIF;
    ctx.fillStyle = 'rgba(250,248,238,0.18)';
    ctx.fillText('局外人', W / 2 + 2, titleY + 4);
    ctx.fillStyle = 'rgba(44,51,44,0.84)';
    ctx.fillText('局外人', W / 2, titleY);
    ctx.font = 'italic 46px ' + SCRIPT;
    ctx.fillStyle = 'rgba(44,51,44,0.68)';
    ctx.fillText("L'Étranger", W / 2, titleY + 100);
    ctx.strokeStyle = 'rgba(60,66,58,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(W / 2 - 190, titleY + 158);
    ctx.lineTo(W / 2 + 190, titleY + 158);
    ctx.stroke();
    ctx.font = '31px ' + CN_SANS;
    ctx.fillStyle = 'rgba(44,51,44,0.56)';
    ctx.fillText('阿尔贝·加缪', W / 2, titleY + 208);
    ctx.font = '22px ' + CN_SANS;
    ctx.fillStyle = 'rgba(44,51,44,0.46)';
    ctx.fillText('上海译文出版社', W / 2, H - 52);
    ctx.restore();

    // a whisper of fibre over the printed scan, tying it to the cloth
    const fibre = canvas(W, scanH);
    paintCloth(fibre.ctx, W, scanH, 'rgba(0,0,0,0)', 102, 0.6);
    ctx.save();
    ctx.globalAlpha = 0.07;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(fibre.c, 0, 0);
    ctx.restore();

    // hinge: a shallow shadow just in from the spine
    const hx = W * 0.035;
    const hg = ctx.createLinearGradient(hx - 14, 0, hx + 24, 0);
    hg.addColorStop(0, 'rgba(255,255,248,0)');
    hg.addColorStop(0.38, 'rgba(255,255,248,0.10)');
    hg.addColorStop(0.52, 'rgba(38,44,37,0.16)');
    hg.addColorStop(0.68, 'rgba(38,44,37,0.06)');
    hg.addColorStop(1, 'rgba(255,255,248,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);

    // cover edges get a little lighter from handling
    ctx.save();
    ctx.strokeStyle = 'rgba(245,242,230,0.20)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    ctx.restore();

    return c;
  }

  // ---------------------------------------------------------------------------
  // back cover
  // ---------------------------------------------------------------------------
  const BLURB_1 =
    '阿尔贝·加缪（1913—1960）是法国声名卓著的小说家、散文家和剧作家，“存在主义”文学的大师。1957年因“热情而冷静地阐明了当代向人类良知提出的种种问题”而获诺贝尔文学奖，是有史以来最年轻的诺奖获奖作家之一。';
  const BLURB_2 =
    '加缪在他的小说、戏剧、随笔和论著中深刻地揭示出人在异己的世界中的孤独、个人与自身的日益异化，以及罪恶和死亡的不可避免，但他在揭示出世界的荒诞的同时却并不绝望和颓丧，他主张要在荒诞中奋起反抗，在绝望中坚持真理和正义，他为世人指出了一条基督教和马克思主义以外的自由人道主义道路。他直面惨淡人生的勇气，他“知其不可而为之”的大无畏精神，使他在第二次世界大战之后不仅在法国，而且在欧洲，并最终在全世界成为他那一代人的代言人和下一代人的精神导师。';

  function makeBackCover() {
    const W = 1536, H = 2200;
    const { c, ctx } = canvas(W, H);
    paintCloth(ctx, W, H, '#aab4ab', 111, 1.0);

    // lighting: slightly brighter at the upper left, like the front scan
    let g = ctx.createRadialGradient(W * 0.2, H * 0.1, 0, W * 0.2, H * 0.1, W * 1.2);
    g.addColorStop(0, 'rgba(255,255,248,0.10)');
    g.addColorStop(1, 'rgba(40,44,38,0.06)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // letterpress blurb: a soft debossed highlight, then the ink
    const font = '37px ' + CN_SERIF;
    ctx.save();
    ctx.font = font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    ctx.fillStyle = 'rgba(255,255,246,0.20)';
    let yy = drawParagraph(ctx, '　　' + BLURB_1, 151.6, 187.2, 1226, 61, { justify: true });
    drawParagraph(ctx, '　　' + BLURB_2, 151.6, yy + 26 + 2.2, 1226, 61, { justify: true });

    ctx.fillStyle = 'rgba(46,46,41,0.80)';
    yy = drawParagraph(ctx, '　　' + BLURB_1, 150, 184, 1226, 61, { justify: true });
    drawParagraph(ctx, '　　' + BLURB_2, 150, yy + 26, 1226, 61, { justify: true });
    ctx.restore();

    // hinge
    const hx = W * 0.035;
    const hg = ctx.createLinearGradient(hx - 14, 0, hx + 24, 0);
    hg.addColorStop(0, 'rgba(255,255,248,0)');
    hg.addColorStop(0.38, 'rgba(255,255,248,0.10)');
    hg.addColorStop(0.52, 'rgba(38,44,37,0.16)');
    hg.addColorStop(0.68, 'rgba(38,44,37,0.06)');
    hg.addColorStop(1, 'rgba(255,255,248,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 0, W, H);

    // colophon under the band (only visible when the band is removed)
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '30px ' + CN_SERIF;
    ctx.fillStyle = 'rgba(55,55,48,0.40)';
    ctx.fillText('上海译文出版社', W / 2, H - 92);
    ctx.font = 'italic 22px ' + LATIN_SERIF;
    ctx.fillText("L'Étranger · Albert Camus", W / 2, H - 52);
    ctx.restore();

    edgeShade(ctx, W, H, 0.7);
    return c;
  }

  // ---------------------------------------------------------------------------
  // spine (the exposed cloth part above the band)
  // ---------------------------------------------------------------------------
  function makeSpine() {
    const W = 280, H = 2200;
    const { c, ctx } = canvas(W, H);
    paintCloth(ctx, W, H, '#a5afa6', 121, 1.15);

    // spine highlight and hinge shadows
    let g = ctx.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, 'rgba(30,36,30,0.15)');
    g.addColorStop(0.12, 'rgba(255,255,248,0.12)');
    g.addColorStop(0.5, 'rgba(255,255,248,0.03)');
    g.addColorStop(0.9, 'rgba(30,36,30,0.08)');
    g.addColorStop(1, 'rgba(30,36,30,0.16)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Chinese title, stacked
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    verticalText(ctx, '局外人', W / 2, 110, 124, (ch, x, y) => {
      debossedText(ctx, ch, x, y, '112px ' + CN_SERIF, 'rgba(30,29,25,0.92)');
    });

    // French title, running up the spine
    ctx.save();
    ctx.translate(W / 2, 628);
    ctx.rotate(-Math.PI / 2);
    ctx.font = 'italic 54px ' + LATIN_SERIF;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(32,31,27,0.88)';
    ctx.fillText("L’Étranger", 0, 0);
    ctx.restore();

    // translator
    verticalText(ctx, '柳鸣九 译', W / 2, 872, 47, (ch, x, y) => {
      debossedText(ctx, ch, x, y, '33px ' + CN_SERIF, 'rgba(35,34,29,0.82)');
    });
    ctx.restore();

    // a tiny rule and edition number
    ctx.save();
    ctx.fillStyle = 'rgba(35,34,29,0.35)';
    ctx.fillRect(W * 0.32, 1042, W * 0.36, 1.3);
    ctx.restore();

    // gentle wear to the spine edges
    const vg = ctx.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(48,42,33,0.10)');
    vg.addColorStop(0.1, 'rgba(48,42,33,0)');
    vg.addColorStop(0.9, 'rgba(48,42,33,0)');
    vg.addColorStop(1, 'rgba(48,42,33,0.12)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    return c;
  }

  // ---------------------------------------------------------------------------
  // handwriting
  // ---------------------------------------------------------------------------
  const HAND_LINES = [
    'Cher Monsieur,',
    'je vous remercie de votre lettre et de la',
    'confiance que vous m’accordez. Le soleil',
    'de cette fin d’après-midi tombe sur la table',
    'et je relis encore une fois les épreuves.',
    'Il me semble que ce livre a été écrit',
    'dans une autre vie, du côté d’Alger,',
    'quand la mer et la lumière ne faisaient',
    'qu’un avec la chaleur des jours.',
    'Je voudrais vous dire simplement',
    'que je crois à la justice, et qu’il faut',
    'imaginer Sisyphe heureux.',
    'Avec toute mon amitié,',
    'Albert Camus',
  ];

  function drawHandwriting(ctx, x, y, width, lineHeight, seed, opacity) {
    const r = rng(seed || 91);
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(86,80,67,' + (opacity == null ? 0.34 : opacity) + ')';
    for (let i = 0; i < HAND_LINES.length; i++) {
      const line = HAND_LINES[i];
      const fs = i === 0 || i === HAND_LINES.length - 1 ? 27 : 24;
      ctx.font = 'italic ' + fs + 'px ' + SCRIPT;
      const jitterX = (r() - 0.5) * 7;
      const jitterY = (r() - 0.5) * 3;
      ctx.save();
      ctx.translate(x + jitterX, y + i * lineHeight + jitterY);
      ctx.rotate((r() - 0.5) * 0.022);
      ctx.fillText(line, 0, 0);
      ctx.restore();
    }
    // a few flourishes
    ctx.strokeStyle = 'rgba(86,80,67,' + (opacity == null ? 0.22 : opacity * 0.6) + ')';
    ctx.lineWidth = 1.1;
    for (let i = 0; i < 4; i++) {
      const yy = y + (1 + Math.floor(r() * 11)) * lineHeight + 6;
      ctx.beginPath();
      ctx.moveTo(x + 10 + r() * 80, yy);
      ctx.bezierCurveTo(x + 150, yy + 6, x + 260, yy - 5, x + width * (0.5 + r() * 0.4), yy + 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // belly-band back: letter, Sisyphus, barcode panel
  // ---------------------------------------------------------------------------
  function drawSisyphus(ctx) {
    const r = rng(301);
    ctx.save();
    ctx.strokeStyle = 'rgba(84,78,64,0.58)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const rough = (pts, close, alpha) => {
      ctx.save();
      ctx.strokeStyle = alpha ? 'rgba(84,78,64,' + alpha + ')' : ctx.strokeStyle;
      ctx.beginPath();
      pts.forEach((p, i) => {
        const x = p[0] + (r() - 0.5) * 4;
        const y = p[1] + (r() - 0.5) * 4;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      if (close) ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };

    // the boulder
    const cx = 300, cy = 600, rad = 158;
    const boulder = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      const rr = rad * (0.93 + (r() - 0.5) * 0.09);
      boulder.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.96]);
    }
    rough(boulder, true, 0.62);
    // internal contour lines
    ctx.save();
    ctx.strokeStyle = 'rgba(84,78,64,0.30)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 5; i++) {
      const a = -0.8 + i * 0.42;
      ctx.beginPath();
      ctx.arc(cx - 20, cy + 10, 95 + i * 9, a, a + 0.8);
      ctx.stroke();
    }
    ctx.restore();

    // slope
    rough([[70, 850], [170, 780], [300, 720], [470, 710], [590, 660]], false, 0.32);
    rough([[85, 880], [205, 812], [330, 760], [500, 745], [610, 692]], false, 0.18);

    // figure pushing the stone
    const head = [455, 520];
    ctx.beginPath();
    ctx.arc(head[0], head[1], 28, 0, TAU);
    ctx.stroke();
    // torso leaning into the stone
    rough([[438, 548], [416, 616], [408, 676], [430, 720]], false, 0.70);
    // arms
    rough([[424, 574], [392, 600], [362, 642]], false, 0.70);
    rough([[430, 590], [400, 622], [386, 664]], false, 0.62);
    // legs
    rough([[426, 712], [464, 760], [486, 812], [470, 858]], false, 0.72);
    rough([[414, 708], [390, 762], [400, 818], [378, 858]], false, 0.62);
    // feet
    rough([[468, 858], [500, 862]], false, 0.6);
    rough([[376, 858], [410, 864]], false, 0.55);
    // small ground
    rough([[340, 884], [520, 880]], false, 0.25);

    // hand-lettered title
    ctx.save();
    ctx.translate(120, 948);
    ctx.rotate(-0.05);
    ctx.font = 'italic 34px ' + SCRIPT;
    ctx.fillStyle = 'rgba(84,78,64,0.52)';
    ctx.fillText('Le Mythe de Sisyphe', 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(105, 1008);
    ctx.rotate(-0.03);
    ctx.font = 'italic 29px ' + SCRIPT;
    ctx.fillStyle = 'rgba(84,78,64,0.44)';
    ctx.fillText('« Il faut imaginer Sisyphe heureux. »', 0, 0);
    ctx.restore();

    ctx.restore();
  }

  function drawBarcode(ctx, x, y, w, h, code) {
    // EAN-13
    const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
    const R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
    const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    const digits = code.split('').map(Number);
    let bits = '101';
    const par = parity[digits[0]];
    for (let i = 0; i < 6; i++) bits += (par[i] === 'L' ? L : G)[digits[i + 1]];
    bits += '01010';
    for (let i = 7; i < 13; i++) bits += R[digits[i]];
    bits += '101';

    const bw = w / bits.length;
    ctx.save();
    ctx.fillStyle = '#1b1a17';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] === '1') {
        const hh = i < 3 || (i >= 45 && i < 50) || i >= bits.length - 3 ? h : h - 12;
        ctx.fillRect(x + i * bw, y, Math.max(0.8, bw + 0.15), hh);
      }
    }
    ctx.font = '500 19px "Arial Narrow", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#211f1b';
    ctx.fillText('9 787532 761760', x + w / 2, y + h + 24);
    ctx.restore();
  }

  function drawQR(ctx, x, y, size, seed) {
    const n = 25;
    const r = rng(seed || 991);
    const cell = size / n;
    ctx.save();
    ctx.fillStyle = '#fbfaf5';
    ctx.fillRect(x - 8, y - 8, size + 16, size + 16);
    ctx.fillStyle = '#1d1c18';
    const finder = (gx, gy) => {
      ctx.fillRect(x + gx * cell, y + gy * cell, 7 * cell, 7 * cell);
      ctx.fillStyle = '#fbfaf5';
      ctx.fillRect(x + (gx + 1) * cell, y + (gy + 1) * cell, 5 * cell, 5 * cell);
      ctx.fillStyle = '#1d1c18';
      ctx.fillRect(x + (gx + 2) * cell, y + (gy + 2) * cell, 3 * cell, 3 * cell);
    };
    for (let yy = 0; yy < n; yy++) {
      for (let xx = 0; xx < n; xx++) {
        const inFinder =
          (xx < 8 && yy < 8) || (xx >= n - 8 && yy < 8) || (xx < 8 && yy >= n - 8);
        if (inFinder) continue;
        if (r() > 0.52) ctx.fillRect(x + xx * cell, y + yy * cell, cell * 0.93, cell * 0.93);
      }
    }
    finder(0, 0);
    finder(n - 7, 0);
    finder(0, n - 7);
    // timing patterns
    for (let i = 8; i < n - 8; i += 2) {
      ctx.fillRect(x + i * cell, y + 6 * cell, cell, cell);
      ctx.fillRect(x + 6 * cell, y + i * cell, cell, cell);
    }
    ctx.fillStyle = '#1d1c18';
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size * 0.12, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fbfaf5';
    ctx.beginPath();
    ctx.arc(x + size / 2, y + size / 2, size * 0.075, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawPublisherMark(ctx, x, y, size) {
    ctx.save();
    // crescent
    ctx.fillStyle = '#1f1e1a';
    ctx.beginPath();
    ctx.arc(x, y, size, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x + size * 0.56, y - size * 0.16, size * 0.86, 0, TAU);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    // small orbit dot
    ctx.fillStyle = '#1f1e1a';
    ctx.beginPath();
    ctx.arc(x + size * 0.78, y + size * 0.62, size * 0.12, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function makeBandBack() {
    const W = 1536, H = 1110;
    const { c, ctx } = canvas(W, H);
    paintPaper(ctx, W, H, '#f0ebdf', 201);

    // a very light vertical fold near the middle
    const fg = ctx.createLinearGradient(W * 0.47, 0, W * 0.5, 0);
    fg.addColorStop(0, 'rgba(255,255,248,0)');
    fg.addColorStop(0.5, 'rgba(255,255,248,0.04)');
    fg.addColorStop(0.55, 'rgba(93,82,64,0.035)');
    fg.addColorStop(1, 'rgba(255,255,248,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(0, 0, W, H);

    // handwriting behind everything
    drawHandwriting(ctx, 760, 78, 700, 46, 402, 0.46);
    drawHandwriting(ctx, 70, 70, 660, 45, 403, 0.18);

    // Sisyphus on the left
    drawSisyphus(ctx);

    // the small white barcode / publisher label
    const lx = 744, ly = 748, lw = 736, lh = 312;
    ctx.save();
    ctx.translate(lx + lw / 2, ly + lh / 2);
    ctx.rotate(0.003);
    ctx.translate(-(lx + lw / 2), -(ly + lh / 2));
    ctx.shadowColor = 'rgba(60,50,35,0.22)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(lx, ly, lw, lh);
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(125,112,88,0.18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(lx + 0.5, ly + 0.5, lw - 1, lh - 1);

    // QR
    drawQR(ctx, lx + 26, ly + 66, 142, 407);
    ctx.textAlign = 'center';
    ctx.font = '20px ' + CN_SANS;
    ctx.fillStyle = 'rgba(40,38,32,0.78)';
    ctx.fillText('上海译文公众号', lx + 97, ly + 248);

    // publisher mark
    drawPublisherMark(ctx, lx + 208, ly + 124, 34);
    ctx.textAlign = 'left';
    ctx.font = '34px ' + CN_SERIF;
    ctx.fillStyle = '#211f1a';
    ctx.fillText('世纪出版', lx + 250, ly + 134);
    ctx.font = '25px ' + CN_SANS;
    ctx.fillStyle = 'rgba(40,38,32,0.82)';
    ctx.fillText('上海译文出版社', lx + 208, ly + 196);
    ctx.font = '20px ' + CN_SANS;
    ctx.fillStyle = 'rgba(40,38,32,0.58)';
    ctx.fillText('www.yiwen.com.cn', lx + 208, ly + 226);

    // barcode area
    ctx.textAlign = 'left';
    ctx.font = '21px ' + CN_SANS;
    ctx.fillStyle = 'rgba(40,38,32,0.80)';
    ctx.fillText('上架建议：外国文学', lx + 386, ly + 42);
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText('ISBN 978-7-5327-6176-0', lx + 386, ly + 74);
    drawBarcode(ctx, lx + 386, ly + 92, 314, 152, '9787532761760');
    ctx.font = '21px ' + CN_SANS;
    ctx.fillStyle = 'rgba(40,38,32,0.8)';
    ctx.fillText('定价：32.00元', lx + 508, ly + 278);
    ctx.restore();

    // a dated note in the lower left corner
    ctx.save();
    ctx.rotate(-0.025);
    ctx.font = 'italic 22px ' + SCRIPT;
    ctx.fillStyle = 'rgba(86,80,67,0.30)';
    ctx.fillText('Paris, le 15 octobre 1955', 83, 1072);
    ctx.restore();

    edgeShade(ctx, W, H, 0.55);
    return c;
  }

  // ---------------------------------------------------------------------------
  // belly-band front
  // ---------------------------------------------------------------------------
  function makeBandFront(img) {
    const W = 1536, H = 1110;
    const { c, ctx } = canvas(W, H);
    ctx.drawImage(img, 0, 0, W, H);

    // photocopy / print grain over the portrait and manuscript
    const grain = canvas(W, H);
    addGrain(grain.ctx, W, H, 12, 501);
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.drawImage(grain.c, 0, 0);
    ctx.restore();

    // paper fibre, a little stronger near the edges
    addFibers(ctx, W, H, 502, 0.45);

    // the fold that always appears at the right edge of a wrapped band
    ctx.save();
    ctx.globalAlpha = 0.5;
    const fold = ctx.createLinearGradient(W - 44, 0, W - 2, 0);
    fold.addColorStop(0, 'rgba(255,255,248,0)');
    fold.addColorStop(0.55, 'rgba(255,255,248,0.16)');
    fold.addColorStop(0.8, 'rgba(80,70,52,0.10)');
    fold.addColorStop(1, 'rgba(80,70,52,0.02)');
    ctx.fillStyle = fold;
    ctx.fillRect(W - 50, 0, 50, H);
    ctx.restore();

    // edge age
    edgeShade(ctx, W, H, 0.4);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,248,0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);
    ctx.restore();

    return c;
  }

  // ---------------------------------------------------------------------------
  // belly-band spine
  // ---------------------------------------------------------------------------
  function makeBandSpine() {
    const W = 280, H = 1220;
    const { c, ctx } = canvas(W, H);
    paintPaper(ctx, W, H, '#efeade', 601);

    // handwriting rotated to run down the spine
    ctx.save();
    ctx.translate(16, 20);
    ctx.rotate(Math.PI / 2);
    ctx.globalAlpha = 0.16;
    drawHandwriting(ctx, 0, 0, 1050, 40, 602, 0.55);
    ctx.restore();

    // publisher mark at the foot
    drawPublisherMark(ctx, W / 2, 782, 27);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(35,33,28,0.88)';
    verticalText(ctx, '上海译文出版社', W / 2, 832, 32, (ch, x, y) => {
      ctx.font = '27px ' + CN_SERIF;
      ctx.fillText(ch, x, y);
    });
    ctx.restore();

    // a whisper of the book's title at the head, in manuscript ink
    ctx.save();
    ctx.translate(W / 2, 42);
    ctx.rotate(Math.PI / 2);
    ctx.font = 'italic 26px ' + SCRIPT;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(86,80,67,0.22)';
    ctx.fillText("L'Étranger", 0, 0);
    ctx.restore();

    edgeShade(ctx, W, H, 0.45);
    return c;
  }

  // ---------------------------------------------------------------------------
  // contact shadow sprite
  // ---------------------------------------------------------------------------
  function makeContactShadow() {
    const W = 512, H = 512;
    const { c, ctx } = canvas(W, H);
    ctx.clearRect(0, 0, W, H);
    // a soft, elongated pool under the book
    const g = ctx.createRadialGradient(W * 0.52, H * 0.58, 8, W * 0.52, H * 0.58, W * 0.36);
    g.addColorStop(0, 'rgba(38,32,22,0.62)');
    g.addColorStop(0.32, 'rgba(38,32,22,0.38)');
    g.addColorStop(0.68, 'rgba(38,32,22,0.12)');
    g.addColorStop(1, 'rgba(38,32,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // a tail of shadow cast behind the leaning book
    ctx.save();
    ctx.translate(W * 0.52, H * 0.56);
    ctx.rotate(0.18);
    const g2 = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.4);
    g2.addColorStop(0, 'rgba(38,32,22,0.18)');
    g2.addColorStop(1, 'rgba(38,32,22,0)');
    ctx.fillStyle = g2;
    ctx.fillRect(-W * 0.4, -H * 0.2, W * 0.8, H * 0.4);
    ctx.restore();
    return c;
  }

  // ---------------------------------------------------------------------------
  // baked cast shadow — the long, soft shadow the book throws to the right
  // ---------------------------------------------------------------------------
  // The dynamic shadow map gives crisp, paper-like wedges at this light angle,
  // so the table shadow is painted instead: the book's silhouette projected
  // along the key light, then blurred into a soft studio falloff.
  function makeCastShadow() {
    const S = 1024;
    const { c, ctx } = canvas(S, S);
    // world window covered by the plane: x 0.00..0.44, z -0.30..0.14
    const X0 = 0.0, X1 = 0.44, Z0 = -0.3, Z1 = 0.14;
    const px = (x) => ((x - X0) / (X1 - X0)) * S;
    const py = (z) => ((z - Z0) / (Z1 - Z0)) * S;

    // key light direction projected on the floor, per unit of height
    const dx = 0.38 / 0.84;
    const dz = -0.52 / 0.84;
    const h = 0.215;
    const bx0 = 0.06, bx1 = 0.21, bz0 = -0.0135, bz1 = 0.0135;
    const poly = [
      [bx0, bz1],
      [bx1, bz1],
      [bx1 + dx * h, bz1 + dz * h],
      [bx1 + dx * h, bz0 + dz * h],
      [bx0 + dx * h, bz0 + dz * h],
      [bx0, bz0],
    ];

    const path = () => {
      ctx.beginPath();
      poly.forEach(([x, z], i) => {
        const X = px(x), Y = py(z);
        if (i) ctx.lineTo(X, Y);
        else ctx.moveTo(X, Y);
      });
      ctx.closePath();
    };

    // three blur passes: a gentle core, a wide penumbra, then a long ambient
    // falloff. Blur is in canvas pixels; 1 px is about 0.43 mm on the table.
    const passes = [
      [28, 0.16],
      [85, 0.13],
      [190, 0.09],
    ];
    for (const [blur, alpha] of passes) {
      ctx.save();
      ctx.filter = `blur(${blur}px)`;
      ctx.fillStyle = `rgba(45,37,27,${alpha})`;
      path();
      ctx.fill();
      ctx.restore();
    }

    // fade the far end into the table so the shadow has no readable edge
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(
      px(0.135), py(0),
      0.04 * S,
      px(0.135), py(0),
      0.46 * S
    );
    mask.addColorStop(0, 'rgba(0,0,0,1)');
    mask.addColorStop(0.42, 'rgba(0,0,0,0.9)');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, S, S);
    ctx.restore();

    return c;
  }

  // ---------------------------------------------------------------------------
  // environment — a tiny warm studio painted into an equirect map
  // ---------------------------------------------------------------------------
  function makeEnvironment() {
    const W = 1024, H = 512;
    const { c, ctx } = canvas(W, H);
    let g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#f8f0e2');
    g.addColorStop(0.34, '#d8cfc0');
    g.addColorStop(0.52, '#b7ada0');
    g.addColorStop(0.7, '#81786c');
    g.addColorStop(1, '#554f46');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // big warm softbox, upper left
    g = ctx.createRadialGradient(W * 0.28, H * 0.18, 10, W * 0.28, H * 0.18, W * 0.3);
    g.addColorStop(0, 'rgba(255,251,240,1)');
    g.addColorStop(0.35, 'rgba(255,244,224,0.72)');
    g.addColorStop(1, 'rgba(255,240,218,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // cool strip right, gives the paper a little silver edge
    g = ctx.createRadialGradient(W * 0.82, H * 0.4, 10, W * 0.82, H * 0.4, W * 0.24);
    g.addColorStop(0, 'rgba(215,228,237,0.55)');
    g.addColorStop(1, 'rgba(215,228,237,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // narrow rim light
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    g = ctx.createLinearGradient(W * 0.55, 0, W * 0.62, 0);
    g.addColorStop(0, 'rgba(255,248,232,0)');
    g.addColorStop(0.5, 'rgba(255,248,232,0.5)');
    g.addColorStop(1, 'rgba(255,248,232,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H * 0.55);
    ctx.restore();

    return c;
  }

  // ---------------------------------------------------------------------------
  // build
  // ---------------------------------------------------------------------------
  T.build = async function (images, progress) {
    const report = (p, label) => progress && progress(p, label);

    report(0.08, 'reading the jacket');
    const coverImg = await loadImage(images.coverTop);
    const bandImg = await loadImage(images.bandFront);

    report(0.24, 'weaving the cloth');
    const clothTile = makeClothTile(21);
    const clothNormal = makeFabricNormal(22, 1.05);

    report(0.4, 'printing the covers');
    const frontCover = makeFrontCover(coverImg);
    const backCover = makeBackCover();
    const spine = makeSpine();

    report(0.56, 'wrapping the band');
    const bandFront = makeBandFront(bandImg);
    const bandBack = makeBandBack();
    const bandSpine = makeBandSpine();
    const paperTile = makePaperTile(602);
    const paperNormal = makePaperNormal(603);

    report(0.7, 'cutting the pages');
    // the fore edge is the stack of leaves: lines must run across the block,
    // not up it. Head and fore edge use different densities (see makePageEdge).
    const pageFore = makePageEdge('fore', 701);
    const pageTop = makePageEdge('top', 702);

    report(0.8, 'quilting the table');
    const quilt = makeQuilt();

    report(0.9, 'lighting the room');
    const env = makeEnvironment();
    const contact = makeContactShadow();
    const cast = makeCastShadow();

    report(1, 'ready');

    return {
      maps: {
        frontCover: canvasTexture(frontCover, true),
        backCover: canvasTexture(backCover, true),
        spine: canvasTexture(spine, true),
        bandFront: canvasTexture(bandFront, true),
        bandBack: canvasTexture(bandBack, true),
        bandSpine: canvasTexture(bandSpine, true),
        cloth: canvasTexture(clothTile, true),
        paper: canvasTexture(paperTile, true),
        pageFore: canvasTexture(pageFore, true),
        pageTop: canvasTexture(pageTop, true),
        quilt: canvasTexture(quilt.color, true),
        contact: canvasTexture(contact, true),
        cast: canvasTexture(cast, true),
        env: canvasTexture(env, true),
      },
      normals: {
        cloth: dataTexture(clothNormal, 2.2, 3.2),
        paper: dataTexture(paperNormal, 2.0, 2.0),
        quilt: dataTexture(quilt.normal, 2.0, 2.0),
      },
      roughness: {
        quilt: dataTexture(quilt.roughness, 2.0, 2.0),
      },
      canvases: {
        frontCover,
        backCover,
        spine,
        bandFront,
        bandBack,
        bandSpine,
      },
    };
  };
})();
