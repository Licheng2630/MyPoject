/*
 * L'Étranger / 局外人 — interactive book model
 * ---------------------------------------------------------------
 * Everything is built from the textures prepared in textures.js.
 * The book stands on a quilted cloth, lit like a small still life.
 * Units are metres.
 */
(function () {
  'use strict';

  // --------------------------------------------------------------- geometry
  const W = 0.15;            // cover width
  const H = 0.215;           // cover height
  const T = 0.027;           // spine-to-fore-edge thickness
  const BOARD = 0.0026;      // board thickness
  const BAND_H = 0.109;      // belly-band height
  const BAND_BOTTOM = -H / 2; // -0.1075
  const BAND_TOP = BAND_BOTTOM + BAND_H; // 0.0015
  const BAND_A = 0.0758;     // half width of the band loop (fore edge)
  const BAND_B = 0.01435;    // half depth of the band loop (front/back)
  const BAND_R = 0.0016;     // rounded corner radius at the fore edge
  const BAND_CX = 0;         // loop centre
  const BAND_SKIN = 0.00026;

  // Text block: a 2.6 mm square at the fore edge and 3 mm at the head and
  // tail. The old block was 8 mm narrower than the cover, which left a deep
  // open box between the spine cloth and the paper block at both ends.
  const PAGE_W = 0.146;
  const PAGE_H = 0.209;
  const PAGE_D = 0.0216;
  const PAGE_CX = -0.0006;
  const PAGE_LEFT = PAGE_CX - PAGE_W / 2; // -0.0736
  const PAGE_TOP = PAGE_H / 2;            // 0.1045

  // The spine shell is a curved leaf. These helpers describe its outer
  // surface so the belly band and the head/tail turn-ins can hug it.
  const SPINE_BULGE = 0.0036;
  function spineSurfaceX(z) {
    return -W / 2 + 0.0002 - SPINE_BULGE * Math.sin(Math.PI * (z + T / 2) / T);
  }

  const DEFAULT_VIEW = { theta: -0.52, phi: 1.32, radius: 0.62 };
  const MIN_RADIUS = 0.36;
  const MAX_RADIUS = 1.35;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const smoothstep = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const damp = (cur, goal, speed, dt) => cur + (goal - cur) * (1 - Math.exp(-speed * dt));

  // --------------------------------------------------------------- elements
  const canvas = document.getElementById('scene');
  const loader = document.getElementById('loader');
  const barFill = document.getElementById('barFill');
  const loaderStatus = document.getElementById('loaderStatus');
  const aboutBtn = document.getElementById('aboutBtn');
  const aboutModal = document.getElementById('aboutModal');
  const bandBtn = document.getElementById('bandBtn');
  const spinBtn = document.getElementById('spinBtn');
  const resetBtn = document.getElementById('resetBtn');
  const viewButtons = Array.prototype.slice.call(document.querySelectorAll('[data-view]'));

  const STATUS_CN = {
    'reading the jacket': '读取封面',
    'weaving the cloth': '织出布纹',
    'printing the covers': '印制封面',
    'wrapping the band': '包裹腰封',
    'cutting the pages': '裁切书页',
    'quilting the table': '铺好绗缝',
    'lighting the room': '布置光线',
    ready: '即将完成',
  };

  // --------------------------------------------------------------- runtime
  let renderer, scene, camera, clock;
  let bookRoot, book, bandGroup, bandMaterials = [];
  let contactGroup;
  let textures;
  let running = false;
  let resizeQueued = false;

  const orbit = {
    theta: DEFAULT_VIEW.theta,
    phi: DEFAULT_VIEW.phi,
    radius: DEFAULT_VIEW.radius,
    goalTheta: DEFAULT_VIEW.theta,
    goalPhi: DEFAULT_VIEW.phi,
    goalRadius: DEFAULT_VIEW.radius,
    target: new THREE.Vector3(0.115, 0.101, 0),
  };

  const pointers = new Map();
  let dragMode = null; // 'rotate' | 'pinch'
  let lastPinch = 0;
  let dragMoved = 0;
  let dragging = false;
  let spin = false;
  let camTween = null;
  let bandAnim = { t: 1, goal: 1 };
  let bandOn = true;

  // --------------------------------------------------------------- helpers
  function roundedRectShape(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    const rr = Math.min(r, w / 2, h / 2);
    s.moveTo(x + rr, y);
    s.lineTo(x + w - rr, y);
    s.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
    s.lineTo(x + w, y + h - rr);
    s.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
    s.lineTo(x + rr, y + h);
    s.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
    s.lineTo(x, y + rr);
    s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
    return s;
  }

  // A bevelled board. The printed face sits on the flat inset face, so the
  // cloth is allowed to show as a hairline around the print.
  function boardGeometry(w, h, d, radius, bevel) {
    const b = bevel == null ? 0.00034 : bevel;
    const shape = roundedRectShape(w - 2 * b, h - 2 * b, Math.max(0.0004, radius - b));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.0004, d - 2 * b),
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      curveSegments: 8,
      steps: 1,
    });
    geo.center();
    geo.computeVertexNormals();
    return geo;
  }

  function cloneRepeat(texture, rx, ry) {
    const t = texture.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  }

  function roundedAlphaMap() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 734;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, c.width, c.height);
    // the printed face is inset from the board edge by the bevel; 1.1 mm
    // corners keep the fabric corner visible under the print.
    const b = 0;
    const r = 5;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(b + r, b);
    ctx.lineTo(c.width - b - r, b);
    ctx.quadraticCurveTo(c.width - b, b, c.width - b, b + r);
    ctx.lineTo(c.width - b, c.height - b - r);
    ctx.quadraticCurveTo(c.width - b, c.height - b, c.width - b - r, c.height - b);
    ctx.lineTo(b + r, c.height - b);
    ctx.quadraticCurveTo(b, c.height - b, b, c.height - b - r);
    ctx.lineTo(b, b + r);
    ctx.quadraticCurveTo(b, b, b + r, b);
    ctx.closePath();
    ctx.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  }

  // --------------------------------------------------------------- band path
  function bandPerimeter() {
    const A = BAND_A;
    const B = BAND_B;
    const R = BAND_R;
    const cx = BAND_CX;
    const pts = [];
    const segments = [];
    let acc = 0;
    let prev = null;

    function push(x, z, nx, nz) {
      if (prev && Math.hypot(x - prev.x, z - prev.z) < 1e-7) {
        // keep the latest normal at a shared point
        const p = pts[pts.length - 1];
        p.nx = nx;
        p.nz = nz;
        return;
      }
      if (prev) acc += Math.hypot(x - prev.x, z - prev.z);
      pts.push({ x: x, z: z, nx: nx, nz: nz, d: acc });
      prev = { x: x, z: z };
    }

    function line(x0, z0, x1, z1, nx, nz, key) {
      const d0 = acc;
      push(x0, z0, nx, nz);
      push(x1, z1, nx, nz);
      segments.push({ key: key, d0: d0, d1: acc });
    }

    function corner(ccx, ccz, phi0, phi1, key, steps) {
      const d0 = acc;
      for (let i = 1; i <= steps; i++) {
        const phi = phi0 + (phi1 - phi0) * (i / steps);
        const nx = Math.sin(phi);
        const nz = Math.cos(phi);
        push(ccx + R * nx, ccz + R * nz, nx, nz);
      }
      segments.push({ key: key, d0: d0, d1: acc });
    }

    // The loop follows the actual cover contour: the old rounded rectangle
    // was 2.8 mm wider than the book at the spine, so its front corners cut
    // across the round and opened a wedge-shaped gap near the hinge.
    const spineGap = 0.00065;
    const frontLeft = -W / 2 + 0.0002; // -0.0748, the spine's front edge
    const spineBandX = (z) => spineSurfaceX(z) - spineGap;
    const spineBandN = (z) => {
      const slope = -SPINE_BULGE * (Math.PI / T) * Math.cos((Math.PI * (z + T / 2)) / T);
      const l = Math.hypot(1, slope);
      return { nx: -1 / l, nz: slope / l };
    };

    function mixNormal(a, b, t) {
      const nx = a.nx + (b.nx - a.nx) * t;
      const nz = a.nz + (b.nz - a.nz) * t;
      const l = Math.hypot(nx, nz) || 1;
      return { nx: nx / l, nz: nz / l };
    }

    // short fold between the flat front/back panel and the curved spine
    function fold(x0, z0, x1, z1, n0, n1, key) {
      const d0 = acc;
      for (let i = 0; i <= 3; i++) {
        const t = i / 3;
        const nn = mixNormal(n0, n1, t);
        push(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, nn.nx, nn.nz);
      }
      segments.push({ key: key, d0: d0, d1: acc });
    }

    // front (+Z), left to right
    line(frontLeft, B, cx + A - R, B, 0, 1, 'front');
    // fore-edge corner, front right
    corner(cx + A - R, B - R, 0, Math.PI / 2, 'cornerFR', 8);
    // fore edge (+X)
    line(cx + A, B - R, cx + A, -B + R, 1, 0, 'fore');
    // back right corner
    corner(cx + A - R, -B + R, Math.PI / 2, Math.PI, 'cornerBR', 8);
    // back (-Z), right to left
    line(cx + A - R, -B, frontLeft, -B, 0, -1, 'back');
    // fold from the back board into the round
    const backFold = spineBandN(-T / 2);
    fold(frontLeft, -B, spineBandX(-T / 2), -T / 2, { nx: 0, nz: -1 }, backFold, 'cornerBL');
    // spine (-X), a true arc so the paper stays on the cloth
    {
      const d0 = acc;
      const steps = 22;
      for (let i = 1; i <= steps; i++) {
        const z = -T / 2 + (T * i) / steps;
        const nn = spineBandN(z);
        push(spineBandX(z), z, nn.nx, nn.nz);
      }
      segments.push({ key: 'spine', d0: d0, d1: acc });
    }
    // fold from the round back onto the front panel
    const frontFold = spineBandN(T / 2);
    fold(spineBandX(T / 2), T / 2, frontLeft, B, frontFold, { nx: 0, nz: 1 }, 'cornerFL');

    return { points: pts, segments: segments, total: acc };
  }

  // --------------------------------------------------------------- band art
  function paperStrip(w, h, seed) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    let s = seed || 1;
    const rnd = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#e9e2d3');
    g.addColorStop(0.18, '#f2ecdf');
    g.addColorStop(0.55, '#f4eee2');
    g.addColorStop(0.86, '#eee7d9');
    g.addColorStop(1, '#e4dccb');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // fibres
    ctx.lineWidth = 0.7;
    for (let i = 0; i < 320; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const len = 2 + rnd() * 14;
      ctx.strokeStyle = rnd() > 0.5 ? 'rgba(255,252,244,0.30)' : 'rgba(108,96,76,0.10)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (rnd() - 0.5) * 1.6, y + len);
      ctx.stroke();
    }
    // foxing and dust
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rnd() > 0.5 ? 'rgba(255,252,242,0.22)' : 'rgba(98,86,66,0.06)';
      ctx.fillRect(rnd() * w, rnd() * h, 1, 1 + rnd() * 2);
    }
    // a soft fold
    const fold = ctx.createLinearGradient(w * 0.32, 0, w * 0.68, 0);
    fold.addColorStop(0, 'rgba(255,255,250,0)');
    fold.addColorStop(0.48, 'rgba(255,255,250,0.20)');
    fold.addColorStop(0.54, 'rgba(92,80,61,0.055)');
    fold.addColorStop(1, 'rgba(255,255,250,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(0, 0, w, h);
    return c;
  }

  function makeBandAtlas(tex, perimeter) {
    const H = 900;
    const K = H / BAND_H; // px per metre
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(perimeter.total * K);
    cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#efe8da';
    ctx.fillRect(0, 0, cv.width, H);

    const src = tex.canvases;
    const fore = paperStrip(220, H, 771);
    const corners = {};
    const crop = (img, x, w) => {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w));
      c.height = img.height;
      c.getContext('2d').drawImage(img, x, 0, w, img.height, 0, 0, c.width, c.height);
      return c;
    };
    corners.frontR = crop(src.bandFront, src.bandFront.width - 56, 56);
    corners.frontL = crop(src.bandFront, 0, 56);
    corners.backL = crop(src.bandBack, 0, 56);
    corners.backR = crop(src.bandBack, src.bandBack.width - 56, 56);

    const byKey = {
      front: src.bandFront,
      cornerFR: corners.frontR,
      fore: fore,
      cornerBR: corners.backL,
      back: src.bandBack,
      cornerBL: corners.backR,
      spine: src.bandSpine,
      cornerFL: corners.frontL,
    };

    const segs = perimeter.segments;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      const x0 = seg.d0 * K;
      const x1 = seg.d1 * K;
      const w = Math.max(1, x1 - x0 + 0.6);
      const img = byKey[seg.key];
      if (img) {
        ctx.drawImage(img, 0, 0, img.width, img.height, x0, 0, w, H);
      }
      // a whisper of fold shading on the rounded corners
      if (seg.key.indexOf('corner') === 0) {
        const g = ctx.createLinearGradient(x0, 0, x1, 0);
        g.addColorStop(0, 'rgba(255,255,250,0.10)');
        g.addColorStop(0.45, 'rgba(255,255,250,0.16)');
        g.addColorStop(0.56, 'rgba(80,68,50,0.10)');
        g.addColorStop(1, 'rgba(255,255,250,0.03)');
        ctx.fillStyle = g;
        ctx.fillRect(x0, 0, w, H);
      }
    }

    // paper tooth over the whole face; very low so the portrait stays clear
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.globalCompositeOperation = 'soft-light';
    const tooth = paperStrip(256, 256, 792);
    const pat = ctx.createPattern(tooth, 'repeat');
    ctx.fillStyle = pat;
    ctx.fillRect(0, 0, cv.width, H);
    ctx.restore();

    // the top and bottom edge get a faint cut line
    ctx.fillStyle = 'rgba(96,84,64,0.08)';
    ctx.fillRect(0, 0, cv.width, 1);
    ctx.fillRect(0, H - 1, cv.width, 1);

    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  // --------------------------------------------------------------- band mesh
  function buildBand(tex, perimeter) {
    const pts = perimeter.points; // includes the closing duplicate
    const n = pts.length;
    const total = perimeter.total;
    const group = new THREE.Group();

    const atlas = makeBandAtlas(tex, perimeter);
    atlas.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const paperN = cloneRepeat(tex.normals.paper, 9, 2.5);
    const paperMat = new THREE.MeshPhysicalMaterial({
      color: 0xf1ebdf,
      roughness: 0.72,
      metalness: 0,
      sheen: 0.12,
      sheenColor: new THREE.Color(0xfffbf0),
      envMapIntensity: 0.4,
      normalMap: cloneRepeat(tex.normals.paper, 6, 2),
      normalScale: new THREE.Vector2(0.22, 0.22),
    });
    const bandMat = new THREE.MeshPhysicalMaterial({
      map: atlas,
      normalMap: paperN,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughness: 0.7,
      metalness: 0,
      sheen: 0.1,
      sheenColor: new THREE.Color(0xfff8ea),
      envMapIntensity: 0.42,
      side: THREE.FrontSide,
      transparent: true,
      opacity: 1,
    });
    bandMat.alphaTest = 0.01;

    // --- outer shell
    const pos = new Float32Array(n * 2 * 3);
    const nor = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const k = i * 6;
      pos[k] = p.x;
      pos[k + 1] = 0;
      pos[k + 2] = p.z;
      pos[k + 3] = p.x;
      pos[k + 4] = BAND_H;
      pos[k + 5] = p.z;
      nor[k] = p.nx;
      nor[k + 1] = 0;
      nor[k + 2] = p.nz;
      nor[k + 3] = p.nx;
      nor[k + 4] = 0;
      nor[k + 5] = p.nz;
      const u = p.d / total;
      uv[i * 4] = u;
      uv[i * 4 + 1] = 0;
      uv[i * 4 + 2] = u;
      uv[i * 4 + 3] = 1;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    const outer = new THREE.BufferGeometry();
    outer.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    outer.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    outer.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    outer.setIndex(idx);
    const outerMesh = new THREE.Mesh(outer, bandMat);
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    group.add(outerMesh);

    // --- inner shell, inset by the paper thickness
    const ipos = new Float32Array(n * 2 * 3);
    const inor = new Float32Array(n * 2 * 3);
    const iidx = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const x = p.x - p.nx * BAND_SKIN;
      const z = p.z - p.nz * BAND_SKIN;
      const k = i * 6;
      ipos[k] = x;
      ipos[k + 1] = 0;
      ipos[k + 2] = z;
      ipos[k + 3] = x;
      ipos[k + 4] = BAND_H;
      ipos[k + 5] = z;
      inor[k] = -p.nx;
      inor[k + 1] = 0;
      inor[k + 2] = -p.nz;
      inor[k + 3] = -p.nx;
      inor[k + 4] = 0;
      inor[k + 5] = -p.nz;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = i * 2;
      iidx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const inner = new THREE.BufferGeometry();
    inner.setAttribute('position', new THREE.BufferAttribute(ipos, 3));
    inner.setAttribute('normal', new THREE.BufferAttribute(inor, 3));
    inner.setIndex(iidx);
    const innerMat = paperMat.clone();
    innerMat.side = THREE.FrontSide;
    const innerMesh = new THREE.Mesh(inner, innerMat);
    innerMesh.receiveShadow = true;
    group.add(innerMesh);

    // --- top and bottom cut edges
    function rim(y, up) {
      const rpos = new Float32Array(n * 2 * 3);
      const rnor = new Float32Array(n * 2 * 3);
      const ridx = [];
      for (let i = 0; i < n; i++) {
        const p = pts[i];
        const x = p.x - p.nx * BAND_SKIN;
        const z = p.z - p.nz * BAND_SKIN;
        const k = i * 6;
        rpos[k] = p.x;
        rpos[k + 1] = y;
        rpos[k + 2] = p.z;
        rpos[k + 3] = x;
        rpos[k + 4] = y;
        rpos[k + 5] = z;
        rnor[k] = 0;
        rnor[k + 1] = up;
        rnor[k + 2] = 0;
        rnor[k + 3] = 0;
        rnor[k + 4] = up;
        rnor[k + 5] = 0;
      }
      for (let i = 0; i < n - 1; i++) {
        const a = i * 2;
        if (up > 0) ridx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        else ridx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(rpos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(rnor, 3));
      g.setIndex(ridx);
      return g;
    }
    const topRim = new THREE.Mesh(rim(BAND_H, 1), paperMat);
    const bottomRim = new THREE.Mesh(rim(0, -1), paperMat);
    topRim.castShadow = true;
    bottomRim.castShadow = true;
    group.add(topRim, bottomRim);

    bandMaterials = [bandMat, innerMat, paperMat];
    group.position.set(0, BAND_BOTTOM, 0);
    group.userData.baseY = BAND_BOTTOM;
    return group;
  }

  // --------------------------------------------------------------- the book
  function buildBook(tex) {
    const root = new THREE.Group();
    root.position.set(0.135, 0, 0);
    // a barely perceptible lean, as if the book had just been stood up
    root.rotation.z = -0.008;

    const book = new THREE.Group();
    book.position.y = H / 2;
    root.add(book);

    const clothColor = new THREE.Color(0xffffff);
    const clothMat = new THREE.MeshPhysicalMaterial({
      color: clothColor,
      map: cloneRepeat(tex.maps.cloth, 2.6, 3.6),
      normalMap: cloneRepeat(tex.normals.cloth, 2.6, 3.6),
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.84,
      metalness: 0,
      sheen: 0.26,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color(0xfdf8ea),
      envMapIntensity: 0.5,
    });
    // The 2.6 mm extruded rim of the boards is the cloth turn-in. Extrude's
    // side UVs are in metres, so the woven map collapsed into white ribbons
    // along the head; a plain sage cloth edge reads correctly instead.
    const edgeMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f9b91,
      roughness: 0.9,
      metalness: 0,
      sheen: 0.16,
      sheenRoughness: 0.92,
      sheenColor: new THREE.Color(0xf2ecdf),
      envMapIntensity: 0.36,
    });
    const alpha = roundedAlphaMap();
    const clothNormal = cloneRepeat(tex.normals.cloth, 2.2, 3.2);

    const frontMat = new THREE.MeshPhysicalMaterial({
      map: tex.maps.frontCover,
      color: 0xdfe7e4,
      normalMap: clothNormal,
      normalScale: new THREE.Vector2(0.16, 0.16),
      alphaMap: alpha,
      alphaTest: 0.5,
      roughness: 0.8,
      metalness: 0,
      sheen: 0.22,
      sheenRoughness: 0.9,
      sheenColor: new THREE.Color(0xfbf6e9),
      envMapIntensity: 0.48,
    });
    const backMat = frontMat.clone();
    backMat.map = tex.maps.backCover;
    // the bio is printed on cloth; keep the fibre only as a whisper so the
    // type doesn't look corrugated
    backMat.normalScale = new THREE.Vector2(0.08, 0.08);
    backMat.needsUpdate = true;

    const geo = boardGeometry(W, H, BOARD, 0.0014, 0.00034);
    const boardMats = [clothMat, edgeMat];
    const frontBoard = new THREE.Mesh(geo, boardMats);
    frontBoard.position.z = T / 2 - BOARD / 2;
    // the thin board lip casts a hard wedge across the table at this light
    // angle; the page block already carries the book's shadow, so let it.
    frontBoard.castShadow = false;
    frontBoard.receiveShadow = true;
    book.add(frontBoard);

    const backBoard = new THREE.Mesh(geo, boardMats);
    backBoard.position.z = -T / 2 + BOARD / 2;
    backBoard.castShadow = false;
    backBoard.receiveShadow = true;
    book.add(backBoard);

    // printed faces: the flat part of the bevelled board
    const faceW = W - 0.00068;
    const faceH = H - 0.00068;
    // the bevelled board's flat faces sit at the outermost z; the print must
    // sit just proud of them or the board swallows it whole.
    const faceZ = T / 2 + 0.00007;
    const frontFace = new THREE.Mesh(new THREE.PlaneGeometry(faceW, faceH), frontMat);
    frontFace.position.z = faceZ;
    frontFace.receiveShadow = true;
    book.add(frontFace);

    const backFace = new THREE.Mesh(new THREE.PlaneGeometry(faceW, faceH), backMat);
    backFace.rotation.y = Math.PI;
    backFace.position.z = -faceZ;
    backFace.receiveShadow = true;
    book.add(backFace);

    // --- text block
    const pageMat = new THREE.MeshStandardMaterial({
      color: 0xeee4d2,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.25,
    });
    // The cut edge is a stack of hundreds of leaves. The texture now carries
    // only very low-contrast, irregular hairlines and a little gathered dust;
    // a normal map at 0.5 was drawing vertical corrugations across it.
    const foreMat = new THREE.MeshStandardMaterial({
      map: tex.maps.pageFore,
      color: 0xffffff,
      emissive: 0x3a3124,
      emissiveIntensity: 0.55,
      roughness: 0.94,
      metalness: 0,
      envMapIntensity: 0.26,
    });
    const topMat = new THREE.MeshStandardMaterial({
      map: tex.maps.pageTop,
      color: 0xf2e8d6,
      roughness: 0.95,
      metalness: 0,
      envMapIntensity: 0.26,
    });
    const pageMats = [foreMat, pageMat, topMat, topMat, pageMat, pageMat];
    const pages = new THREE.Mesh(new THREE.BoxGeometry(PAGE_W, PAGE_H, PAGE_D), pageMats);
    pages.position.set(PAGE_CX, 0, 0);
    pages.castShadow = true;
    pages.receiveShadow = true;
    book.add(pages);

    // the round of the text block: a cream paper back that closes the deep
    // box between the flat page block and the curved spine cloth. It shares
    // the head-edge paper so the curved sliver doesn't read as a white gap.
    addSpineRound(book, topMat);

    // --- gently rounded cloth spine, mapped with the spine art
    const spineGeo = makeSpineGeometry();
    const spineMat = new THREE.MeshPhysicalMaterial({
      map: tex.maps.spine,
      normalMap: cloneRepeat(tex.normals.cloth, 1.1, 3.2),
      normalScale: new THREE.Vector2(0.2, 0.2),
      roughness: 0.82,
      metalness: 0,
      sheen: 0.25,
      sheenRoughness: 0.88,
      sheenColor: new THREE.Color(0xfbf6e9),
      envMapIntensity: 0.48,
    });
    const spine = new THREE.Mesh(spineGeo, spineMat);
    spine.castShadow = true;
    spine.receiveShadow = true;
    book.add(spine);

    // turn the cloth in over the head and tail of the round
    addSpineHeadTail(book, tex, 1);
    addSpineHeadTail(book, tex, -1);

    // --- belly band
    const peri = bandPerimeter();
    bandGroup = buildBand(tex, peri);
    book.add(bandGroup);

    bookRoot = root;
    return root;
  }

  function makeSpineGeometry() {
    const steps = 30;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const z = -T / 2 + t * T;
      const x = spineSurfaceX(z);
      const dx = -SPINE_BULGE * Math.PI * Math.cos(Math.PI * t);
      const dz = T;
      const nl = Math.hypot(dz, dx);
      const nx = -dz / nl;
      const nz = dx / nl;
      for (let j = 0; j < 2; j++) {
        // 0 = tail, 1 = head
        positions.push(x, j === 0 ? -H / 2 : H / 2, z);
        normals.push(nx, 0, nz);
        uvs.push(t, j);
      }
    }
    for (let i = 0; i < steps; i++) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    return g;
  }

  const ROUND_Z = PAGE_D / 2 + 0.00006; // just shy of the boards' inner faces
  function spineRoundX(z) {
    return spineSurfaceX(z) + 0.0007; // a hair inside the cloth
  }

  // A cream paper "round" filling the crescent between the flat text block
  // and the curved spine cloth. Without it, the head and tail read as an open
  // box: you can see the inner faces of both boards and the whole hollow.
  // It is painted with the same head-edge paper so the crescent blends into
  // the cut edge instead of flashing as a smooth white wedge.
  function addSpineRound(parent, mat) {
    const steps = 28;
    const pos = [];
    const uv = [];
    const idx = [];
    const y0 = -PAGE_TOP;
    const y1 = PAGE_TOP;

    // top and bottom faces
    const topBase = 0;
    for (let i = 0; i <= steps; i++) {
      const z = -ROUND_Z + (2 * ROUND_Z * i) / steps;
      const v = i / steps;
      pos.push(PAGE_LEFT, y1, z, spineRoundX(z), y1, z);
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < steps; i++) {
      const r0 = topBase + i * 2, l0 = r0 + 1, r1 = r0 + 2, l1 = r0 + 3;
      idx.push(r0, l0, l1, r0, l1, r1);
    }
    const bottomBase = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const z = -ROUND_Z + (2 * ROUND_Z * i) / steps;
      const v = i / steps;
      pos.push(PAGE_LEFT, y0, z, spineRoundX(z), y0, z);
      uv.push(0, v, 1, v);
    }
    for (let i = 0; i < steps; i++) {
      const r0 = bottomBase + i * 2, l0 = r0 + 1, r1 = r0 + 2, l1 = r0 + 3;
      idx.push(r0, l1, l0, r0, r1, l1);
    }
    // curved outer wall (hidden by the cloth, but give it valid UVs)
    const wallBase = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const z = -ROUND_Z + (2 * ROUND_Z * i) / steps;
      const x = spineRoundX(z);
      pos.push(x, y0, z, x, y1, z);
      uv.push(i / steps, 0, i / steps, 1);
    }
    for (let i = 0; i < steps; i++) {
      const b0 = wallBase + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      idx.push(b0, b1, t0, b1, t1, t0);
    }
    // end walls
    function endWall(z, front) {
      const base = pos.length / 3;
      const x = spineRoundX(z);
      pos.push(PAGE_LEFT, y0, z, x, y0, z, x, y1, z, PAGE_LEFT, y1, z);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      if (front) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    endWall(-ROUND_Z, false);
    endWall(ROUND_Z, true);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }

  // Cloth turn-in at the head (dir=1) and tail (dir=-1): a narrow top strip
  // from the spine edge to the round, then a short lip down onto the paper.
  function addSpineHeadTail(parent, tex, dir) {
    const steps = 28;
    const yEdge = dir * (H / 2 - 0.00006);
    const yInner = dir * (PAGE_TOP + 0.00006);
    const pos = [];
    const uv = [];
    const idx = [];

    // horizontal turn-in strip
    for (let i = 0; i <= steps; i++) {
      const z = -ROUND_Z + (2 * ROUND_Z * i) / steps;
      const xo = spineSurfaceX(z) + 0.00003;
      const xi = spineRoundX(z);
      pos.push(xi, yEdge, z, xo, yEdge, z);
      uv.push(z / 0.05, 0, z / 0.05, 0.35);
    }
    for (let i = 0; i < steps; i++) {
      const r0 = i * 2, l0 = r0 + 1, r1 = r0 + 2, l1 = r0 + 3;
      if (dir > 0) idx.push(r0, l0, l1, r0, l1, r1);
      else idx.push(r0, l1, l0, r0, r1, l1);
    }

    // lip dropping from the turn-in to the paper round
    const lipBase = pos.length / 3;
    for (let i = 0; i <= steps; i++) {
      const z = -ROUND_Z + (2 * ROUND_Z * i) / steps;
      const x = spineRoundX(z);
      pos.push(x, yInner, z, x, yEdge, z);
      uv.push(z / 0.05, 0, z / 0.05, 0.9);
    }
    for (let i = 0; i < steps; i++) {
      const b0 = lipBase + i * 2, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
      if (dir > 0) idx.push(b0, t0, t1, b0, t1, b1);
      else idx.push(b0, t1, t0, b0, b1, t1);
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();

    // Plain self-coloured cloth: the woven map at this grazing angle moirés
    // into grey ribbons along the tiny turn-in ledge.
    const capMat = new THREE.MeshPhysicalMaterial({
      color: 0xa3ada4,
      roughness: 0.9,
      metalness: 0,
      sheen: 0.18,
      sheenRoughness: 0.92,
      sheenColor: new THREE.Color(0xf4efe2),
      envMapIntensity: 0.38,
      side: THREE.DoubleSide,
    });
    const cap = new THREE.Mesh(g, capMat);
    cap.castShadow = false;
    cap.receiveShadow = true;
    parent.add(cap);

    // a small cream headband at the foot of the turn-in
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const z = (-ROUND_Z + 0.0002) + ((2 * ROUND_Z - 0.0004) * i) / 6;
      pts.push(new THREE.Vector3(spineRoundX(z) + 0.00022, dir * (PAGE_TOP + 0.00038), z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const band = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 24, 0.00046, 6, false),
      new THREE.MeshStandardMaterial({
        color: 0xf0e5d2,
        roughness: 0.88,
        metalness: 0,
        envMapIntensity: 0.2,
      })
    );
    band.castShadow = false;
    band.receiveShadow = true;
    parent.add(band);
  }

  // --------------------------------------------------------------- the room
  function radialAlpha() {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(256, 256, 40, 256, 256, 254);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.55, '#fff');
    g.addColorStop(0.82, '#8a8a8a');
    g.addColorStop(1, '#000');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace;
    return t;
  }

  function buildGround(tex) {
    const size = 3.4;
    const quiltMap = cloneRepeat(tex.maps.quilt, 15, 15);
    const quiltNormal = cloneRepeat(tex.normals.quilt, 15, 15);
    const quiltRough = cloneRepeat(tex.roughness.quilt, 15, 15);
    const mat = new THREE.MeshPhysicalMaterial({
      map: quiltMap,
      normalMap: quiltNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: quiltRough,
      roughness: 0.98,
      color: 0xe9e2d4,
      metalness: 0,
      sheen: 0.18,
      sheenRoughness: 0.9,
      sheenColor: new THREE.Color(0xfff9ec),
      envMapIntensity: 0.3,
      transparent: true,
      alphaMap: radialAlpha(),
      depthWrite: true,
    });
    const geo = new THREE.PlaneGeometry(size, size, 1, 1);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0.05, 0, 0);
    mesh.receiveShadow = false;
    mesh.renderOrder = 0;
    scene.add(mesh);

    // the long cast shadow is baked so it stays soft and never reads as a
    // stray sheet of paper lying beside the book
    const castMat = new THREE.MeshBasicMaterial({
      map: tex.maps.cast,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      color: 0xffffff,
    });
    const cast = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), castMat);
    cast.rotation.x = -Math.PI / 2;
    cast.position.set(0.22, 0.0004, -0.08);
    cast.renderOrder = 1;
    scene.add(cast);

    // a soft pool of contact shadow right under the book
    const cMat = new THREE.MeshBasicMaterial({
      map: tex.maps.contact,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      color: 0xffffff,
    });
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.30), cMat);
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.0008;
    contact.renderOrder = 2;
    contactGroup = new THREE.Group();
    contactGroup.position.set(0.135, 0, 0);
    contactGroup.add(contact);
    scene.add(contactGroup);
  }

  function addLights() {
    const hemi = new THREE.HemisphereLight(0xfff7e7, 0x6e6558, 0.42);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff1d9, 2.9);
    key.position.set(-0.38, 0.84, 0.52);
    key.target.position.set(0.135, 0.09, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -0.34;
    key.shadow.camera.right = 0.34;
    key.shadow.camera.top = 0.36;
    key.shadow.camera.bottom = -0.3;
    key.shadow.camera.near = 0.05;
    key.shadow.camera.far = 2.4;
    key.shadow.bias = -0.00012;
    key.shadow.normalBias = 0.004;
    key.shadow.radius = 14;
    key.shadow.blurSamples = 16;
    scene.add(key, key.target);

    const fill = new THREE.DirectionalLight(0xdce9f0, 0.72);
    fill.position.set(0.6, 0.23, 0.35);
    fill.target.position.set(0.13, 0.1, 0);
    scene.add(fill, fill.target);

    const rim = new THREE.DirectionalLight(0xffe7c2, 2.1);
    rim.position.set(0.25, 0.46, -0.5);
    rim.target.position.set(0.13, 0.11, 0);
    scene.add(rim, rim.target);

    const bounce = new THREE.DirectionalLight(0xf6ead6, 0.4);
    bounce.position.set(-0.1, -0.25, 0.4);
    bounce.target.position.set(0.13, 0.05, 0);
    scene.add(bounce, bounce.target);

    // a low, warm bounce off the table catches the fore edge; without it the
    // cut paper sits in the key light's shadow and turns olive-grey
    const foreBounce = new THREE.DirectionalLight(0xfff0d8, 0.78);
    foreBounce.position.set(0.78, 0.16, 0.1);
    foreBounce.target.position.set(0.13, 0.09, 0);
    scene.add(foreBounce, foreBounce.target);
  }

  function buildEnvironment(tex) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    tex.maps.env.mapping = THREE.EquirectangularReflectionMapping;
    const rt = pmrem.fromEquirectangular(tex.maps.env);
    scene.environment = rt.texture;
    pmrem.dispose();
  }

  // --------------------------------------------------------------- camera
  function framingRadius() {
    const aspect = Math.max(0.35, window.innerWidth / Math.max(1, window.innerHeight));
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    const byWidth = 0.205 / (2 * tan * aspect);
    const byHeight = 0.315 / (2 * tan);
    return clamp(Math.max(byWidth, byHeight, 0.53), 0.53, 1.25);
  }

  // The page title owns the left third of the screen. Seen from the back the
  // book mirrors to that side, so the camera looks a little further right and
  // the volume stays clear of the type.
  function baseTargetX() {
    return 0.135 - (window.innerWidth < 820 ? 0.006 : 0.023);
  }

  function targetXFor(name) {
    return name === 'back' ? baseTargetX() + 0.044 : baseTargetX();
  }

  function setCameraFromOrbit() {
    const r = orbit.radius;
    const sp = Math.sin(orbit.phi);
    camera.position.set(
      orbit.target.x + r * sp * Math.sin(orbit.theta),
      orbit.target.y + r * Math.cos(orbit.phi),
      orbit.target.z + r * sp * Math.cos(orbit.theta)
    );
    camera.lookAt(orbit.target);
  }

  function tweenToView(view, immediate) {
    const goalTheta = nearestAngle(orbit.theta, view.theta);
    if (immediate) {
      orbit.theta = orbit.goalTheta = goalTheta;
      orbit.phi = orbit.goalPhi = view.phi;
      orbit.radius = orbit.goalRadius = view.radius;
      if (view.targetX != null) orbit.target.x = view.targetX;
      camTween = null;
      return;
    }
    camTween = {
      t: 0,
      dur: 0.95,
      fromTheta: orbit.theta,
      fromPhi: orbit.phi,
      fromRadius: orbit.radius,
      fromTargetX: orbit.target.x,
      toTheta: goalTheta,
      toPhi: view.phi,
      toRadius: view.radius,
      toTargetX: view.targetX == null ? orbit.target.x : view.targetX,
    };
    orbit.goalTheta = goalTheta;
    orbit.goalPhi = view.phi;
    orbit.goalRadius = view.radius;
  }

  function nearestAngle(from, to) {
    let a = to;
    while (a - from > Math.PI) a -= Math.PI * 2;
    while (a - from < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function applyView(name) {
    spin = false;
    spinBtn.classList.remove('on');
    spinBtn.setAttribute('aria-pressed', 'false');
    const preset = {
      front: { theta: 0, phi: 1.39, radius: 0.57 },
      spine: { theta: -Math.PI / 2, phi: 1.4, radius: 0.53 },
      back: { theta: Math.PI, phi: 1.4, radius: 0.58 },
      fore: { theta: Math.PI / 2, phi: 1.4, radius: 0.53 },
    }[name];
    if (!preset) return;
    // On a portrait screen the fixed close-up radii would crop the book; never
    // frame it tighter than the viewport can hold.
    preset.radius = Math.max(preset.radius, framingRadius() * 0.97);
    preset.targetX = targetXFor(name);
    tweenToView(preset, false);
    setActiveView(name);
  }

  function setActiveView(name) {
    for (let i = 0; i < viewButtons.length; i++) {
      viewButtons[i].classList.toggle('active', viewButtons[i].getAttribute('data-view') === name);
    }
  }

  function clearActiveView() {
    for (let i = 0; i < viewButtons.length; i++) viewButtons[i].classList.remove('active');
  }

  function resetAll() {
    spin = false;
    spinBtn.classList.remove('on');
    spinBtn.setAttribute('aria-pressed', 'false');
    setActiveView('front');
    // ensure the band comes home
    bandAnim.goal = 1;
    bandOn = true;
    setBandUI();
    tweenToView(
      {
        theta: DEFAULT_VIEW.theta,
        phi: DEFAULT_VIEW.phi,
        radius: framingRadius(),
        targetX: baseTargetX(),
      },
      false
    );
  }

  // --------------------------------------------------------------- band / ui
  function setBandUI() {
    bandBtn.classList.toggle('on', bandOn);
    bandBtn.classList.toggle('off', !bandOn);
    bandBtn.setAttribute('aria-pressed', bandOn ? 'true' : 'false');
    bandBtn.setAttribute('title', bandOn ? '取下腰封' : '装回腰封');
  }

  function toggleBand() {
    bandOn = !bandOn;
    bandAnim.goal = bandOn ? 1 : 0;
    setBandUI();
  }

  function updateBand(dt) {
    const speed = 1.8;
    bandAnim.t = damp(bandAnim.t, bandAnim.goal, speed, dt);
    if (Math.abs(bandAnim.t - bandAnim.goal) < 0.0008) bandAnim.t = bandAnim.goal;
    const t = bandAnim.t;
    const y = BAND_BOTTOM + (1 - t) * 0.245;
    bandGroup.position.y = y;
    // it only fades at the very top of the slip, where it is already off the book
    const op = smoothstep(0, 0.14, t);
    for (let i = 0; i < bandMaterials.length; i++) {
      const m = bandMaterials[i];
      m.opacity = op;
      m.transparent = true;
      m.depthWrite = op > 0.6;
    }
    bandGroup.visible = t > 0.001;
  }

  function openAbout() {
    aboutModal.classList.add('open');
    aboutModal.setAttribute('aria-hidden', 'false');
    aboutBtn.setAttribute('aria-expanded', 'true');
    const close = aboutModal.querySelector('.modal-close');
    if (close) setTimeout(() => close.focus(), 40);
    orbit.goalRadius = Math.max(orbit.goalRadius, orbit.radius * 1.04);
  }

  function closeAbout() {
    aboutModal.classList.remove('open');
    aboutModal.setAttribute('aria-hidden', 'true');
    aboutBtn.setAttribute('aria-expanded', 'false');
    aboutBtn.focus({ preventScroll: true });
  }

  // --------------------------------------------------------------- input
  function setGoalsFromPointer(dx, dy) {
    orbit.goalTheta -= dx * 0.0062;
    orbit.goalPhi = clamp(orbit.goalPhi + dy * 0.0046, 0.46, 1.55);
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button > 0) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    camTween = null;
    if (pointers.size === 1) {
      dragging = true;
      dragMode = 'rotate';
      lastPinch = 0;
      dragMoved = 0;
      canvas.classList.add('dragging');
      clearActiveView();
    } else if (pointers.size === 2) {
      dragMode = 'pinch';
      dragging = false;
      const p = Array.from(pointers.values());
      lastPinch = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      canvas.classList.remove('dragging');
    }
  }

  function onPointerMove(e) {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (dragMode === 'pinch' && pointers.size >= 2) {
      const arr = Array.from(pointers.values());
      const dist = Math.hypot(arr[0].x - arr[1].x, arr[0].y - arr[1].y);
      if (lastPinch > 0) {
        orbit.goalRadius = clamp(orbit.goalRadius * (lastPinch / Math.max(1, dist)), MIN_RADIUS, MAX_RADIUS);
      }
      lastPinch = dist;
      return;
    }
    if (dragMode !== 'rotate') return;

    dragMoved += Math.abs(dx) + Math.abs(dy);
    setGoalsFromPointer(dx, dy);
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      dragging = false;
      dragMode = null;
      canvas.classList.remove('dragging');
      if (dragMoved > 6) clearActiveView();
    } else if (pointers.size === 1) {
      dragMode = 'rotate';
      dragging = true;
      lastPinch = 0;
      dragMoved = 0;
    }
  }

  function onWheel(e) {
    e.preventDefault();
    camTween = null;
    const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    orbit.goalRadius = clamp(orbit.goalRadius * Math.exp(delta * 0.0011), MIN_RADIUS, MAX_RADIUS);
  }

  function bindUI() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('lostpointercapture', (e) => {
      if (pointers.has(e.pointerId)) onPointerUp(e);
    });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('dblclick', () => {
      tweenToView(
        {
          theta: DEFAULT_VIEW.theta,
          phi: DEFAULT_VIEW.phi,
          radius: framingRadius(),
          targetX: baseTargetX(),
        },
        false
      );
      setActiveView('front');
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    for (let i = 0; i < viewButtons.length; i++) {
      viewButtons[i].addEventListener('click', () => applyView(viewButtons[i].getAttribute('data-view')));
    }

    bandBtn.addEventListener('click', toggleBand);
    spinBtn.addEventListener('click', () => {
      spin = !spin;
      spinBtn.classList.toggle('on', spin);
      spinBtn.setAttribute('aria-pressed', spin ? 'true' : 'false');
      if (spin) {
        camTween = null;
        clearActiveView();
      }
    });
    resetBtn.addEventListener('click', resetAll);

    aboutBtn.addEventListener('click', openAbout);
    aboutModal.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeAbout();
    });

    document.addEventListener('keydown', (e) => {
      if (e.target && /input|textarea|select|button|a/i.test(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (aboutModal.classList.contains('open')) closeAbout();
        return;
      }
      const tag = e.key.toLowerCase();
      if (tag === '1') applyView('front');
      else if (tag === '2') applyView('spine');
      else if (tag === '3') applyView('back');
      else if (tag === '4') applyView('fore');
      else if (tag === 'b') toggleBand();
      else if (tag === 'r') resetAll();
      else if (tag === 's' || e.code === 'Space') {
        e.preventDefault();
        spinBtn.click();
      }
    });

    window.addEventListener('resize', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    window.addEventListener('beforeunload', () => {
      if (renderer) renderer.dispose();
    });
  }

  function onResize() {
    if (resizeQueued) return;
    resizeQueued = true;
    requestAnimationFrame(() => {
      resizeQueued = false;
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      const fit = framingRadius();
      orbit.goalRadius = clamp(orbit.goalRadius, MIN_RADIUS, Math.max(MAX_RADIUS, fit * 1.2));
      if (!running) orbit.radius = fit;
    });
  }

  // --------------------------------------------------------------- loop
  function updateCamera(dt) {
    if (camTween) {
      camTween.t += dt / camTween.dur;
      const k = easeInOut(clamp(camTween.t, 0, 1));
      orbit.theta = camTween.fromTheta + (camTween.toTheta - camTween.fromTheta) * k;
      orbit.phi = camTween.fromPhi + (camTween.toPhi - camTween.fromPhi) * k;
      orbit.radius = camTween.fromRadius + (camTween.toRadius - camTween.fromRadius) * k;
      orbit.target.x = camTween.fromTargetX + (camTween.toTargetX - camTween.fromTargetX) * k;
      if (camTween.t >= 1) {
        camTween = null;
        orbit.goalTheta = orbit.theta;
        orbit.goalPhi = orbit.phi;
        orbit.goalRadius = orbit.radius;
      }
    } else {
      if (spin && !dragging) {
        orbit.goalTheta += dt * 0.2;
      }
      orbit.theta = damp(orbit.theta, orbit.goalTheta, 10, dt);
      orbit.phi = damp(orbit.phi, orbit.goalPhi, 10, dt);
      orbit.radius = damp(orbit.radius, orbit.goalRadius, 9, dt);
    }
    setCameraFromOrbit();
  }

  function animate() {
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 0.04);
    updateCamera(dt);
    updateBand(dt);
    // the contact shadow breathes very slightly with the view, keeping the
    // book anchored without looking like a decal
    if (contactGroup) {
      contactGroup.position.x = bookRoot.position.x + Math.sin(orbit.theta) * 0.004;
    }
    renderer.render(scene, camera);
    requestAnimationFrame(animate);
  }

  // --------------------------------------------------------------- boot
  function setProgress(p, label) {
    if (barFill) barFill.style.transform = 'scaleX(' + clamp(p, 0.02, 1) + ')';
    if (loaderStatus && label) loaderStatus.textContent = STATUS_CN[label] || label;
  }

  function fail(message) {
    if (loaderStatus) loaderStatus.textContent = message;
    if (barFill) barFill.style.background = '#8a4b3a';
    console.error(message);
  }

  async function boot() {
    if (!window.THREE) {
      fail('Three.js 未能载入，请确认 vendor/three.min.js 存在。');
      return;
    }
    if (!window.CamusTextures || !window.BOOK_IMAGES) {
      fail('图像资源未能载入，请确认 assets/embedded.js 与 textures.js 存在。');
      return;
    }

    try {
      textures = await window.CamusTextures.build(window.BOOK_IMAGES, setProgress);
    } catch (err) {
      console.error(err);
      fail('装帧失败：无法读取封面图像。');
      return;
    }

    try {
      initThree(textures);
    } catch (err) {
      console.error(err);
      fail('此设备无法建立 WebGL 场景。');
      return;
    }

    setProgress(1, 'ready');
    bindUI();
    onResize();
    running = true;
    clock.start();
    requestAnimationFrame(animate);

    // a small breath before the curtain lifts
    setTimeout(() => {
      document.body.classList.add('ready');
      loader.classList.add('done');
      const fit = framingRadius();
      orbit.theta = DEFAULT_VIEW.theta - 0.06;
      orbit.phi = DEFAULT_VIEW.phi - 0.025;
      orbit.radius = fit * 1.06;
      orbit.goalTheta = orbit.theta;
      orbit.goalPhi = orbit.phi;
      orbit.goalRadius = orbit.radius;
      setCameraFromOrbit();
      tweenToView({ theta: DEFAULT_VIEW.theta, phi: DEFAULT_VIEW.phi, radius: fit }, false);
      camTween.dur = 1.8;
      const hash = (location.hash || '').replace('#', '');
      if (hash && /^(front|spine|back|fore)$/.test(hash)) {
        setTimeout(() => applyView(hash), 1900);
      }
    }, 280);
  }

  function initThree(tex) {
    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    if ('useLegacyLights' in renderer) renderer.useLegacyLights = false;

    scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xe9e1d2, 1.1, 2.7);
    clock = new THREE.Clock(false);

    camera = new THREE.PerspectiveCamera(30, window.innerWidth / Math.max(1, window.innerHeight), 0.005, 8);
    orbit.target.set(baseTargetX(), 0.101, 0);
    orbit.radius = framingRadius();
    orbit.goalRadius = orbit.radius;
    orbit.theta = orbit.goalTheta = DEFAULT_VIEW.theta;
    orbit.phi = orbit.goalPhi = DEFAULT_VIEW.phi;
    setCameraFromOrbit();

    // max anisotropy for the printed surfaces
    const maxA = renderer.capabilities.getMaxAnisotropy();
    const maps = tex.maps;
    const keys = Object.keys(maps);
    for (let i = 0; i < keys.length; i++) {
      if (maps[keys[i]] && maps[keys[i]].isTexture) {
        maps[keys[i]].anisotropy = Math.min(8, maxA);
      }
    }

    buildEnvironment(tex);
    addLights();
    buildGround(tex);
    scene.add(buildBook(tex));

    setBandUI();
    setActiveView('front');

    // a small handle for debugging and deep links
    window.__camus = {
      scene: scene,
      camera: camera,
      renderer: renderer,
      book: bookRoot,
      band: bandGroup,
      textures: tex,
      orbit: orbit,
      applyView: applyView,
      toggleBand: toggleBand,
      reset: resetAll,
      settle: function (name) {
        document.body.classList.add('ready');
        const ld = document.getElementById('loader');
        if (ld) {
          ld.classList.add('done');
          ld.style.display = 'none';
        }
        canvas.style.transition = 'none';
        canvas.style.opacity = '1';
        camTween = null;
        spin = false;
        const fit = framingRadius();
        let theta = DEFAULT_VIEW.theta;
        let phi = DEFAULT_VIEW.phi;
        let radius = fit;
        const presets = {
          front: { theta: 0, phi: 1.39, radius: Math.min(0.57, fit * 1.02) },
          spine: { theta: -Math.PI / 2, phi: 1.4, radius: Math.min(0.53, fit) },
          back: { theta: Math.PI, phi: 1.4, radius: Math.min(0.58, fit * 1.02) },
          fore: { theta: Math.PI / 2, phi: 1.4, radius: Math.min(0.53, fit) },
        };
        if (presets[name]) {
          theta = presets[name].theta;
          phi = presets[name].phi;
          radius = Math.max(presets[name].radius, fit * 0.97);
        }
        orbit.theta = orbit.goalTheta = theta;
        orbit.phi = orbit.goalPhi = phi;
        orbit.radius = orbit.goalRadius = radius;
        orbit.target.x = targetXFor(name);
        setCameraFromOrbit();
        bandOn = name !== 'bandoff';
        bandAnim.t = bandAnim.goal = bandOn ? 1 : 0;
        setBandUI();
        setActiveView(presets[name] ? name : 'front');
        updateBand(0.016);
        renderer.render(scene, camera);
        return { camera: camera.position.toArray(), size: [innerWidth, innerHeight] };
      },
    };
  }

  boot();
})();
