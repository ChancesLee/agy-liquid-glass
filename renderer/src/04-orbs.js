  // ---------------------------------------------------------------------------
  // Thinking Orbs Engine (MIT License, Copyright (c) 2026 Jakub Antalik,
  // thinking-orbs@0.3.2 — https://libraries.dev/orbs)
  // Vanilla 2D Canvas implementation with a single shared RAF loop & IO/visibility pause.
  // ---------------------------------------------------------------------------
  const ORB_STATES_META = [
    { id: 'working', short: '轨道', label: 'working · 轨道思考' },
    { id: 'searching', short: '检索', label: 'searching · 检索扫描' },
    { id: 'solving', short: '求解', label: 'solving · 推理求解' },
    { id: 'listening', short: '监听', label: 'listening · 监听等待' },
    { id: 'connecting', short: '连接', label: 'connecting · 工具连接' },
    { id: 'weaving', short: '编织', label: 'weaving · 编织整合' },
    { id: 'composing', short: '撰写', label: 'composing · 撰写生成' },
    { id: 'breathing', short: '呼吸', label: 'breathing · 呼吸待命' },
    { id: 'shaping', short: '构形', label: 'shaping · 构形设计' },
    { id: 'swarming', short: '星团', label: 'swarming · 星团协同' },
    { id: 'executing', short: '涡轮', label: 'executing · 脉冲执行' },
    { id: 'awaiting', short: '焦点', label: 'awaiting · 悬停待批' },
    { id: 'imagining', short: '星云', label: 'imagining · 星云创作' }
  ];

  const ORB_COUNT_PAIRS = [['latRings', 'lonDensity'], ['rings', 'lonDensity'], ['lanes', 'segs']];
  const ORB_COUNT_KEYS = ['orbitN', 'ghostN', 'nodeN', 'strandN', 'signals', 'coreN', 'trailN', 'outerN', 'innerN', 'arcDots', 'cloudN'];
  const ORB_ICON_DENSITY_KEYS = ['iconD'];
  const ORB_RADIUS_KEYS = ['rBase', 'rDepth', 'rActive', 'rDot', 'ghostR', 'partR', 'partRDepth', 'nodeR', 'nodeRDepth'];

  const ORB_BASE_PROFILES = {
    globe: { latRings: 17, lonDensity: 44, rBase: 0.6, rDepth: 1.7, rBoost: 1, inkFar: 0.62, inkSpan: 0.54, rsPow: 0.6, rMin: 0.3 },
    orbits: { orbitN: 12, ghostN: 40, ghostR: 0.9, ghostA: 0.5, particles: 3, partR: 1.2, partRDepth: 1.6, rsPow: 0.6, rMin: 0.3 },
    rubik: { latRings: 15, lonDensity: 40, moveCount: 14, rBase: 0.6, rDepth: 1.7, rActive: 0.3, inkFar: 0.62, inkSpan: 0.54, rsPow: 0.6, rMin: 0.3 },
    wave: { rings: 15, lonDensity: 40, rBase: 0.6, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    web: { nodeN: 30, thr: 0.72, signals: 5, nodeR: 1.4, nodeRDepth: 1.8, lineW: 0.8, rsPow: 0.6, rMin: 0.3 },
    braid: { strandN: 52, turns: 3, ghostN: 150, rBase: 1.2, rDepth: 1.8, rsPow: 0.6, rMin: 0.3 },
    ribbon: { lanes: 5, segs: 88, ghostN: 150, rBase: 1.1, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    ring: { lanes: 5, segs: 88, ghostN: 0, faceOn: 1, rBase: 1.1, rDepth: 1.7, rsPow: 0.6, rMin: 0.3 },
    morph: { rDot: 0.021, iconD: 1, rMin: 0.25 },
    swarm: { coreN: 16, satCount: 3, trailN: 7, rBase: 0.72, rDepth: 1.45, lineW: 0.7, rsPow: 0.6, rMin: 0.3 },
    turbine: { outerN: 28, innerN: 16, rBase: 0.65, rDepth: 1.5, rsPow: 0.6, rMin: 0.3 },
    beacon: { arcDots: 14, coreN: 8, rBase: 0.68, rDepth: 1.4, rsPow: 0.6, rMin: 0.3 },
    nebula: { cloudN: 72, rBase: 0.62, rDepth: 1.6, rsPow: 0.6, rMin: 0.3 },
    step_done: { ringN: 18, rMin: 0.3 },
    step_pending: { ringN: 16, rMin: 0.3 }
  };

  const ORB_STATE_TO_MODE = {
    working: 'orbits',
    searching: 'globe',
    solving: 'rubik',
    listening: 'wave',
    connecting: 'web',
    weaving: 'braid',
    composing: 'ribbon',
    breathing: 'ring',
    shaping: 'morph',
    swarming: 'swarm',
    executing: 'turbine',
    awaiting: 'beacon',
    imagining: 'nebula',
    step_done: 'step_done',
    step_pending: 'step_pending'
  };

  const ORB_PRESETS = {
    orbits: { 64: { speed: 1.885, count: 1, size: 1 }, 32: { speed: 2.9072, count: 0.4251, size: 1.6849 }, 20: { speed: 3.9, count: 0.238, size: 2.4 } },
    globe: {
      64: { speed: 2.015, count: 0.42, size: 1.15, extra: { scanMul: 4.08, dimBase: 0.45 } },
      32: { speed: 2.3803, count: 0.1839, size: 1.4769, extra: { scanMul: 4.2301, dimBase: 0.45 } },
      20: { speed: 2.665, count: 0.105, size: 1.75, extra: { scanMul: 4.335, dimBase: 0.45 } }
    },
    rubik: { 64: { speed: 1.82, count: 0.35, size: 1.05 }, 32: { speed: 1.8964, count: 0.1537, size: 1.4951 }, 20: { speed: 1.95, count: 0.088, size: 1.9 } },
    wave: { 64: { speed: 4.388, count: 0.341, size: 1 }, 32: { speed: 4.1512, count: 0.169, size: 1.3232 }, 20: { speed: 3.998, count: 0.105, size: 1.6 } },
    web: { 64: { speed: 3.315, count: 1.35, size: 0.95 }, 32: { speed: 5.0104, count: 0.4942, size: 1.2571 }, 20: { speed: 6.63, count: 0.25, size: 1.52 } },
    braid: { 64: { speed: 1.625, count: 0.5, size: 1 }, 32: { speed: 2.2234, count: 0.2056, size: 1.2011 }, 20: { speed: 2.75, count: 0.1125, size: 1.36 } },
    ribbon: {
      64: { speed: 2.34, count: 0.25, size: 0.85, extra: { spin: 0, bandMul: 3.9, wobMul: 1 } },
      32: { speed: 2.7776, count: 0.0969, size: 0.9766, extra: { spin: 0, bandMul: 4.49, wobMul: 1 } },
      20: { speed: 3.12, count: 0.051, size: 1.073, extra: { spin: 0, bandMul: 4.94, wobMul: 1 } }
    },
    ring: {
      64: { speed: 3.24, count: 0.25, size: 0.956, extra: { spin: 0, bandMul: 3.627, wobMul: 0.368 } },
      32: { speed: 3.5517, count: 0.0678, size: 1.31, extra: { spin: 0, bandMul: 3.8265, wobMul: 0.4751 } },
      20: { speed: 3.78, count: 0.028, size: 1.622, extra: { spin: 0, bandMul: 3.968, wobMul: 0.565 } }
    },
    morph: {
      64: { speed: 2.405, count: 0.702, size: 0.395, extra: { spread: 1.45 } },
      32: { speed: 2.2057, count: 0.5937, size: 0.6916, extra: { spread: 1.45 } },
      20: { speed: 2.08, count: 0.53, size: 1.011, extra: { spread: 1.45 } }
    },
    swarm: {
      64: { speed: 1.35, count: 1, size: 1 },
      32: { speed: 1.5, count: 0.62, size: 1.32 },
      20: { speed: 1.65, count: 0.45, size: 1.62 }
    },
    turbine: {
      64: { speed: 1.45, count: 1, size: 1 },
      32: { speed: 1.6, count: 0.68, size: 1.3 },
      20: { speed: 1.75, count: 0.5, size: 1.55 }
    },
    beacon: {
      64: { speed: 1.1, count: 1, size: 1 },
      32: { speed: 1.15, count: 0.72, size: 1.28 },
      20: { speed: 1.2, count: 0.56, size: 1.55 }
    },
    nebula: {
      64: { speed: 1.15, count: 1, size: 1 },
      32: { speed: 1.25, count: 0.58, size: 1.35 },
      20: { speed: 1.35, count: 0.38, size: 1.68 }
    },
    step_done: {
      18: { speed: 1, count: 1, size: 1 },
      20: { speed: 1, count: 1, size: 1 }
    },
    step_pending: {
      18: { speed: 1, count: 1, size: 1 },
      20: { speed: 1, count: 1, size: 1 }
    }
  };

  function orbLerp(a, b, f) { return a + (b - a) * f; }
  function orbFrac(x) { return x - Math.floor(x); }
  function orbHashD(a, b) {
    const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return h - Math.floor(h);
  }
  function orbVnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = orbHashD(xi, yi), b = orbHashD(xi + 1, yi), c = orbHashD(xi, yi + 1), d = orbHashD(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function orbFibDir(i, n) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    const y = 1 - 2 * (i + 0.5) / n;
    const rad = Math.sqrt(1 - y * y);
    const a = i * golden;
    return [rad * Math.cos(a), y, rad * Math.sin(a)];
  }
  function orbAngleDelta(a, b) { return Math.atan2(Math.sin(a - b), Math.cos(a - b)); }
  function orbMakeProj(yaw, tilt, cx, cy, scale) {
    const st = Math.sin(tilt), ct = Math.cos(tilt), sy = Math.sin(yaw), cyw = Math.cos(yaw);
    return (x, y, z) => {
      const x1 = x * cyw + z * sy;
      const z1 = -x * sy + z * cyw;
      const y1 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      return [cx + x1 * scale, cy - y1 * scale, z2];
    };
  }
  function orbInkColor(w, alpha, dark, tint) {
    if (!tint) {
      const g = Math.round((dark ? 1 - w : w) * 255);
      return `rgba(${g},${g},${g},${alpha})`;
    }
    const ramp = c => Math.round(dark ? c * (1 - w) : c + (255 - c) * w);
    return `rgba(${ramp(tint.r)},${ramp(tint.g)},${ramp(tint.b)},${alpha})`;
  }
  function orbFinalizeFrame(dots, lines, rMin = 0.3) {
    const visible = [];
    for (const d of dots) {
      if ((d.a ?? 1) < 0.02) continue;
      d.r = Math.max(rMin, d.r);
      visible.push(d);
    }
    visible.sort((a, b) => a.z - b.z);
    return { dots: visible, lines: lines.filter(l => (l.a ?? 1) >= 0.02) };
  }
  function orbPaintFrame(ctx, frame, dark, tint) {
    for (const l of frame.lines) {
      const alpha = l.a ?? 1;
      const w = Math.min(1, Math.max(0, l.white));
      ctx.strokeStyle = orbInkColor(w, alpha, dark, tint);
      ctx.lineWidth = l.w;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.lineTo(l.x2, l.y2);
      ctx.stroke();
    }
    for (const d of frame.dots) {
      const alpha = d.a ?? 1;
      const w = Math.min(1, Math.max(0, d.white));
      ctx.fillStyle = orbInkColor(w, alpha, dark, tint);
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function orbRadiusScale(size, pow) { return (size / 300) ** pow; }
  function orbScaleCounts(opts, scale) {
    const out = { ...opts };
    const done = new Set();
    const rt = Math.sqrt(scale);
    for (const [a, b] of ORB_COUNT_PAIRS) {
      const va = out[a], vb = out[b];
      if (va != null && vb != null && !done.has(a) && !done.has(b)) {
        out[a] = Math.max(2, Math.round(va * rt));
        out[b] = Math.max(2, Math.round(vb * rt));
        done.add(a); done.add(b);
      }
    }
    for (const k of ORB_COUNT_KEYS) {
      const v = out[k];
      if (v != null && v !== 0 && !done.has(k)) out[k] = Math.max(1, Math.round(v * scale));
    }
    for (const k of ORB_ICON_DENSITY_KEYS) {
      const v = out[k];
      if (v != null) out[k] = Math.max(0.02, v * scale);
    }
    return out;
  }
  function orbScaleRadii(opts, scale) {
    const out = { ...opts };
    for (const k of ORB_RADIUS_KEYS) {
      const v = out[k];
      if (v != null) out[k] = v * scale;
    }
    out.rSizeMul = (out.rSizeMul ?? 1) * scale;
    return out;
  }

  function orbFrameBraid(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.76;
    const pt = orbMakeProj(t * 0.4, 0.3, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];
    const ghostN = o.ghostN ?? 150;
    for (let i = 0; i < ghostN; i++) {
      const d = orbFibDir(i, ghostN);
      const [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R);
      const depth = (z / R + 1) / 2;
      dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
    }
    const strandN = o.strandN ?? 52, turns = o.turns ?? 3;
    for (let s = 0; s < 3; s++) {
      const phase = s / 3 * 2 * Math.PI;
      for (let i = 0; i < strandN; i++) {
        const u = (orbFrac(i / strandN + t * 0.045) * 2 - 1) * 0.96;
        const surf = Math.sqrt(Math.max(0, 1 - u * u));
        const endFade = Math.min(1, (1 - Math.abs(u)) / 0.1);
        const a = u * Math.PI * turns + phase;
        const weave = 1 + 0.075 * Math.sin(u * Math.PI * turns * 2 + phase * 2 + t * 0.8);
        const rr = surf * R * weave;
        const [px, py, zr] = pt(Math.cos(a) * rr, u * R * weave, Math.sin(a) * rr);
        const depth = (zr / R + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 1.2) + (o.rDepth ?? 1.8) * depth) * rs, white: 0.55 - 0.45 * depth, a: endFade * (0.45 + 0.55 * depth) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbSolveCycle(time, count, slotDur, rest) {
    const cyc = 2 * count * slotDur + rest, tc = time % cyc;
    const amount = new Array(count).fill(0);
    let active = -1;
    if (tc < 2 * count * slotDur) {
      const slot = Math.floor(tc / slotDur), p = (tc - slot * slotDur) / slotDur;
      const cl = Math.min(1, p / 0.7), ep = 1 - (1 - cl) ** 3;
      if (slot < count) {
        for (let i = 0; i < slot; i++) amount[i] = 1;
        amount[slot] = ep; active = slot;
      } else {
        const u = 2 * count - 1 - slot;
        for (let i = 0; i < u; i++) amount[i] = 1;
        amount[u] = 1 - ep; active = u;
      }
    }
    return { amount, active };
  }
  function orbApplyMoves(pt3, moves, sc) {
    let [x, y, z] = pt3, inActive = false;
    for (let i = 0; i < moves.length; i++) {
      if (sc.amount[i] <= 0) continue;
      const mv = moves[i], coord = mv.axis === 0 ? x : mv.axis === 1 ? y : z;
      if (coord < mv.lo || coord >= mv.hi) continue;
      if (i === sc.active) inActive = true;
      const a = mv.ang * sc.amount[i], ca = Math.cos(a), sa = Math.sin(a);
      if (mv.axis === 0) { const y2 = y * ca - z * sa; z = y * sa + z * ca; y = y2; }
      else if (mv.axis === 1) { const x2 = x * ca + z * sa; z = -x * sa + z * ca; x = x2; }
      else { const x2 = x * ca - y * sa; y = x * sa + y * ca; x = x2; }
    }
    return [x, y, z, inActive];
  }
  function orbMakeMoves(count) {
    const moves = [];
    for (let i = 0; i < count; i++) {
      const axis = Math.min(2, Math.floor(orbHashD(i, 2.3) * 3));
      const lo = -1 + 0.5 * Math.min(3, Math.floor(orbHashD(i, 5.9) * 4));
      const dir = orbHashD(i, 7.7) < 0.5 ? 1 : -1;
      moves.push({ axis, lo, hi: lo + 0.5, ang: dir * Math.PI / 2 });
    }
    return moves;
  }
  function orbFrameGlobe(size, t, o) {
    const spin = 0.5, cx = size / 2, cy = size / 2, radius = size / 2 * 0.82;
    const tilt = 0.4 + 0.06 * Math.sin(t * 0.35), pt = orbMakeProj(t * spin, tilt, cx, cy, radius);
    const scan = t * (spin + (1.7 - spin) * (o.scanMul ?? 1)), rs = orbRadiusScale(size, o.rsPow ?? 0.6), dimBase = o.dimBase ?? 1;
    const dots = [], latRings = o.latRings ?? 17, lonDensity = o.lonDensity ?? 44;
    for (let li = 0; li <= latRings; li++) {
      const lat = -Math.PI / 2 + li / latRings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [px, py, z] = pt(cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon));
        const depth = (z + 1) / 2, d = orbAngleDelta(lon + t * spin, scan), boost = Math.exp(-(d * d) / 0.18) * Math.max(0, z);
        dots.push({ x: px, y: py, z, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (o.rBoost ?? 1) * boost) * rs, white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth, a: dimBase + (1 - dimBase) * Math.min(1, boost) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  const orbMovesCache = new Map();
  function orbFrameRubik(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.55, 0.35 + 0.1 * Math.sin(t * 0.9), cx, cy, R);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6), moveCount = o.moveCount ?? 14;
    let moves = orbMovesCache.get(moveCount);
    if (!moves) { moves = orbMakeMoves(moveCount); orbMovesCache.set(moveCount, moves); }
    const sc = orbSolveCycle(t, moveCount, 0.42, 1.2);
    const dots = [], latRings = o.latRings ?? 15, lonDensity = o.lonDensity ?? 40;
    for (let li = 0; li <= latRings; li++) {
      const lat = -Math.PI / 2 + li / latRings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [x, y, z, inActive] = orbApplyMoves([cosLat * Math.cos(lon), sinLat, cosLat * Math.sin(lon)], moves, sc);
        const [px, py, zr] = pt(x, y, z), depth = (zr + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth + (inActive ? o.rActive ?? 0.3 : 0)) * rs, white: (o.inkFar ?? 0.62) - (o.inkSpan ?? 0.54) * depth - (inActive ? 0.14 : 0) });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameWave(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.874;
    const pt = orbMakeProj(t * 0.18, 0.38, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], rings = o.rings ?? 15, lonDensity = o.lonDensity ?? 40;
    for (let ri = 0; ri <= rings; ri++) {
      const lat = -Math.PI / 2 + ri / rings * Math.PI, cosLat = Math.cos(lat), sinLat = Math.sin(lat);
      const w = 0.62 * Math.sin(t * 2.1 - ri * 0.52) + 0.38 * Math.sin(t * 1.27 + ri * 0.83), rr = R * (0.88 + 0.105 * w);
      const lonCount = Math.max(1, Math.round(Math.abs(cosLat) * lonDensity));
      for (let lj = 0; lj < lonCount; lj++) {
        const lon = lj / lonCount * 2 * Math.PI;
        const [px, py, z] = pt(cosLat * Math.cos(lon) * rr, sinLat * rr, cosLat * Math.sin(lon) * rr);
        const depth = (z / R + 1) / 2, crest = Math.max(0, w);
        dots.push({ x: px, y: py, z, r: ((o.rBase ?? 0.6) + (o.rDepth ?? 1.7) * depth) * (1 + 0.4 * crest) * rs, white: 0.66 - 0.56 * depth - 0.1 * crest });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbPolyPath(verts) {
    const V = verts.length, L = [];
    let total = 0;
    for (let i = 0; i < V; i++) {
      const a = verts[i], b = verts[(i + 1) % V], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      L.push(l); total += l;
    }
    return f => {
      let target = f * total, i = 0;
      while (target > L[i] && i < V - 1) { target -= L[i]; i++; }
      const a = verts[i], b = verts[(i + 1) % V], ff = L[i] ? Math.min(1, target / L[i]) : 0;
      return [a[0] + (b[0] - a[0]) * ff, a[1] + (b[1] - a[1]) * ff];
    };
  }
  const ORB_MORPH_CYCLE = [
    f => { const a = -Math.PI / 2 + f * 2 * Math.PI; return [Math.cos(a) * 0.24, Math.sin(a) * 0.24]; },
    orbPolyPath([[0, -0.26], [0.24, 0.16], [-0.24, 0.16]]),
    orbPolyPath([[0, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2], [-0.2, -0.2]])
  ];
  function orbFrameMorph(size, t, o) {
    const HOLD = 1.4, MORPH = 0.9, SEG = HOLD + MORPH, K = ORB_MORPH_CYCLE.length, tc = t % (SEG * K);
    const held = o.shape != null && o.shape >= 0 && o.shape < K ? Math.floor(o.shape) : -1;
    const k = held >= 0 ? held : Math.floor(tc / SEG);
    const local = held >= 0 ? t % SEG : tc - k * SEG;
    const rawM = local > HOLD ? (local - HOLD) / MORPH : 0;
    const m = held >= 0 ? 0 : rawM * rawM * (3 - 2 * rawM);
    const sprd = o.spread ?? 1, pA = ORB_MORPH_CYCLE[k], pB = held >= 0 ? pA : ORB_MORPH_CYCLE[(k + 1) % K];
    const M = 160, pts = [];
    for (let i = 0; i < M; i++) {
      const f = i / M, a = pA(f), b = pB(f);
      pts.push([(a[0] + (b[0] - a[0]) * m) * sprd, (a[1] + (b[1] - a[1]) * m) * sprd]);
    }
    const L = [];
    let total = 0;
    for (let i = 0; i < M; i++) {
      const a = pts[i], b = pts[(i + 1) % M], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      L.push(l); total += l;
    }
    const n = Math.max(6, Math.round(34 * (o.iconD ?? 1))), re = (o.rDot ?? 0.021) * 1.35 * sprd;
    const pulse = 1 + 0.02 * Math.sin(local * 3.1), dots = [], c2 = size / 2;
    let seg = 0, acc = 0;
    for (let k2 = 0; k2 < n; k2++) {
      const target = k2 / n * total;
      while (acc + L[seg] < target && seg < M - 1) { acc += L[seg]; seg++; }
      const a = pts[seg], b = pts[(seg + 1) % M], f = L[seg] ? Math.min(1, (target - acc) / L[seg]) : 0;
      dots.push({ x: c2 + (a[0] + (b[0] - a[0]) * f) * pulse * size, y: c2 + (a[1] + (b[1] - a[1]) * f) * pulse * size, z: 0, r: Math.max(0.35, re * size), white: 0.1 });
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameOrbits(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82, pt = orbMakeProj(t * 0.12, 0.3, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], orbitN = o.orbitN ?? 12, ghostN = o.ghostN ?? 40, particles = o.particles ?? 3;
    for (let orb = 0; orb < orbitN; orb++) {
      const h1 = orbHashD(orb, 1.7), h2 = orbHashD(orb, 5.2), h3 = orbHashD(orb, 8.9), ro = R * (0.45 + 0.52 * h1);
      const th = h1 * 2 * Math.PI, phi = Math.acos(2 * h2 - 1), nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      let ux = -ny, uy = nx;
      const uz = 0, ul = Math.max(1e-6, Math.sqrt(ux * ux + uy * uy));
      ux /= ul; uy /= ul;
      const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux;
      const speed = (0.25 + 0.55 * h3) * (h3 > 0.5 ? 1 : -1);
      for (let k = 0; k < ghostN; k++) {
        const a = k / ghostN * 2 * Math.PI;
        const [px, py, z] = pt((ux * Math.cos(a) + vx * Math.sin(a)) * ro, (uy * Math.cos(a) + vy * Math.sin(a)) * ro, (uz * Math.cos(a) + vz * Math.sin(a)) * ro);
        const depth = (z / ro + 1) / 2;
        dots.push({ x: px, y: py, z, r: (o.ghostR ?? 0.9) * rs, white: 0.72, a: (o.ghostA ?? 0.5) * (0.4 + 0.6 * depth) });
      }
      for (let m = 0; m < particles; m++) {
        const a = t * speed + m / particles * 2 * Math.PI + h2 * 6;
        const [px, py, z] = pt((ux * Math.cos(a) + vx * Math.sin(a)) * ro, (uy * Math.cos(a) + vy * Math.sin(a)) * ro, (uz * Math.cos(a) + vz * Math.sin(a)) * ro);
        const depth = (z / ro + 1) / 2;
        dots.push({ x: px, y: py, z, r: ((o.partR ?? 1.2) + (o.partRDepth ?? 1.6) * depth) * rs, white: 0.3 - 0.22 * depth });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameRibbon(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.78, spin = o.spin ?? 1, camTilt = 0.3;
    const pt = orbMakeProj(t * 0.1 * spin, camTilt, cx, cy, 1), rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], ghostN = o.ghostN ?? 150;
    for (let i = 0; i < ghostN; i++) {
      const d = orbFibDir(i, ghostN), [px, py, z] = pt(d[0] * R, d[1] * R, d[2] * R), depth = (z / R + 1) / 2;
      dots.push({ x: px, y: py, z, r: 0.8 * rs, white: 0.78, a: 0.1 + 0.22 * depth });
    }
    const ya = t * 0.24 * spin, ta = o.faceOn ? -camTilt : 0.55 + 0.3 * Math.sin(t * 0.18) * spin;
    const ux = Math.cos(ya), uy = 0, uz = Math.sin(ya), vx = -uz * Math.sin(ta), vy = Math.cos(ta), vz = ux * Math.sin(ta);
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const wobAmp = 0.23 * (o.wobMul ?? 1), baseR = o.faceOn ? R / (1 + 0.85 * wobAmp) : R;
    const segs = o.segs ?? 88, lanes = Math.max(1, Math.round((o.lanes ?? 5) * (o.bandMul ?? 1)));
    for (let w = 0; w < lanes; w++) {
      const laneOff = (w - (lanes - 1) / 2) * 0.075, edge = Math.abs(w - (lanes - 1) / 2) / Math.max(1, (lanes - 1) / 2);
      for (let k = 0; k < segs; k++) {
        const a = k / segs * 2 * Math.PI;
        const wob = (0.16 * Math.sin(a * 3 - t * 1.7 + w * 0.22) + 0.07 * Math.sin(a * 5 + t * 1.1)) * (o.wobMul ?? 1);
        const radial = o.faceOn ? 1 + wob : 1, off = o.faceOn ? laneOff : laneOff + wob;
        const x = ux * Math.cos(a) + vx * Math.sin(a) + nx * off, y = uy * Math.cos(a) + vy * Math.sin(a) + ny * off, z = uz * Math.cos(a) + vz * Math.sin(a) + nz * off;
        const l = Math.sqrt(x * x + y * y + z * z), rr = baseR * radial;
        const [px, py, zr] = pt(x / l * rr, y / l * rr, z / l * rr), depth = (zr / R + 1) / 2;
        dots.push({ x: px, y: py, z: zr, r: ((o.rBase ?? 1.1) + (o.rDepth ?? 1.7) * depth) * (1 - 0.25 * edge) * rs, white: 0.52 - 0.44 * depth + 0.18 * edge, a: 0.4 + 0.6 * depth });
      }
    }
    return orbFinalizeFrame(dots, [], o.rMin);
  }
  function orbFrameWeb(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.8 * (o.spread ?? 1), pt = orbMakeProj(t * 0.12, 0.32, cx, cy, R);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6), nodeN = o.nodeN ?? 30, thr = o.thr ?? 0.72, nodeR = o.nodeR ?? 1.4, nodeRDepth = o.nodeRDepth ?? 1.8;
    const nodes = [];
    for (let i = 0; i < nodeN; i++) {
      const d = orbFibDir(i, nodeN);
      const x = d[0] + 0.3 * (orbVnoise(i * 0.31 + 9, t * 0.24) - 0.5) * 2;
      const y = d[1] + 0.3 * (orbVnoise(i * 0.53 + 27, t * 0.21) - 0.5) * 2;
      const z = d[2] + 0.3 * (orbVnoise(i * 0.77 + 55, t * 0.27) - 0.5) * 2;
      const l = Math.sqrt(x * x + y * y + z * z);
      nodes.push([x / l, y / l, z / l]);
    }
    const lines = [], dots = [];
    for (let i = 0; i < nodeN; i++) {
      for (let j = i + 1; j < nodeN; j++) {
        const dx = nodes[i][0] - nodes[j][0], dy = nodes[i][1] - nodes[j][1], dz = nodes[i][2] - nodes[j][2];
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist >= thr) continue;
        const [x1, y1, z1] = pt(nodes[i][0], nodes[i][1], nodes[i][2]);
        const [x2, y2, z2] = pt(nodes[j][0], nodes[j][1], nodes[j][2]);
        const depth = ((z1 + z2) / 2 + 1) / 2;
        lines.push({ x1, y1, x2, y2, white: 0.42, a: (1 - dist / thr) * (0.3 + 0.55 * depth), w: Math.max(0.6, (o.lineW ?? 0.8) * rs) });
      }
    }
    for (let i = 0; i < nodeN; i++) {
      const [px, py, z] = pt(nodes[i][0], nodes[i][1], nodes[i][2]), depth = (z + 1) / 2, pulse = 1 + 0.25 * Math.sin(t * 1.4 + i * 2.7);
      dots.push({ x: px, y: py, z, r: (nodeR + nodeRDepth * depth) * pulse * rs, white: 0.55 - 0.45 * depth });
    }
    const signals = o.signals ?? 5;
    for (let s = 0; s < signals; s++) {
      const seg = Math.floor(t * 0.55 + s * 7.31), a = Math.floor(orbHashD(seg, s * 3.1 + 1.7) * nodeN), b = Math.floor(orbHashD(seg, s * 5.7 + 4.2) * nodeN);
      if (a === b) continue;
      const f = orbFrac(t * 0.55 + s * 7.31);
      const x = orbLerp(nodes[a][0], nodes[b][0], f), y = orbLerp(nodes[a][1], nodes[b][1], f), z = orbLerp(nodes[a][2], nodes[b][2], f);
      const l = Math.max(1e-6, Math.sqrt(x * x + y * y + z * z)), [px, py, zr] = pt(x / l, y / l, z / l), depth = (zr + 1) / 2;
      dots.push({ x: px, y: py, z: zr, r: (nodeR * 1.5 + nodeRDepth * depth) * rs, white: 0.05, a: 0.5 + 0.5 * depth });
    }
    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameSwarm(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.84;
    const pt = orbMakeProj(t * 0.18, 0.34 + 0.06 * Math.sin(t * 0.4), cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [], lines = [];

    const phase = orbFrac(t / 5.4);
    const expandWave = Math.sin(phase * Math.PI);
    const orbitScale = 0.60 + 0.25 * expandWave;
    const syncPulse = phase > 0.44 && phase < 0.78 ? Math.sin(((phase - 0.44) / 0.34) * Math.PI) : 0;
    const coreFlash = Math.exp(-(((phase - 0.78) / 0.07) ** 2));

    const coreN = Math.max(6, o.coreN ?? 16);
    const coreR = R * (0.20 + 0.04 * coreFlash);
    for (let i = 0; i < coreN; i++) {
      const d = orbFibDir(i, coreN);
      const spinA = t * 0.45;
      const dx = d[0] * Math.cos(spinA) - d[2] * Math.sin(spinA);
      const dz = d[0] * Math.sin(spinA) + d[2] * Math.cos(spinA);
      const [px, py, z] = pt(dx * coreR, d[1] * coreR, dz * coreR);
      const depth = (z / coreR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.72) * 0.8 + (o.rDepth ?? 1.45) * 0.42 * depth + 0.45 * coreFlash * rs) * rs,
        white: Math.max(0.02, 0.44 - 0.32 * depth - 0.34 * coreFlash),
        a: Math.min(1, 0.55 + 0.40 * depth + 0.25 * coreFlash)
      });
    }
    if (coreFlash > 0.05) {
      const [hx, hy, hz] = pt(0, 0, 0);
      dots.push({
        x: hx,
        y: hy,
        z: hz - 0.5,
        r: Math.max(2.2, R * 0.42 * (0.7 + 0.5 * coreFlash)),
        white: 0.0,
        a: 0.20 * coreFlash
      });
    }

    const satCount = 3;
    const trailN = Math.max(3, o.trailN ?? 7);
    const [cpx, cpy] = pt(0, 0, 0);
    for (let s = 0; s < satCount; s++) {
      const th = s * 2.094 + 0.35;
      const phi = 0.68 + s * 0.44;
      const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
      let ux = -ny, uy = nx;
      const ul = Math.max(1e-6, Math.hypot(ux, uy));
      ux /= ul; uy /= ul;
      const vx = -nz * uy, vy = nz * ux, vz = nx * uy - ny * ux;
      const ro = R * orbitScale * (0.94 + 0.08 * (s % 2));
      const satSpeed = (1.05 + 0.16 * s) * (s % 2 === 1 ? -1 : 1);
      const headA = t * satSpeed + s * 2.2;

      for (let k = 0; k < trailN; k++) {
        const frac = k / trailN;
        const a = headA - frac * 0.65 * Math.sign(satSpeed);
        const sx = (ux * Math.cos(a) + vx * Math.sin(a)) * ro;
        const sy = (uy * Math.cos(a) + vy * Math.sin(a)) * ro;
        const sz = vz * Math.sin(a) * ro;
        const [tx, ty, tz] = pt(sx, sy, sz);
        const depth = (tz / ro + 1) / 2;
        const isHead = k === 0;
        const r = isHead
          ? ((o.rBase ?? 0.72) * 1.45 + (o.rDepth ?? 1.45) * 1.05 * depth) * rs
          : ((o.rBase ?? 0.72) * 0.95 * (1 - frac * 0.72)) * rs;
        dots.push({
          x: tx,
          y: ty,
          z: tz,
          r,
          white: isHead ? 0.22 - 0.20 * depth : 0.58 - 0.32 * depth,
          a: isHead ? 0.75 + 0.25 * depth : (1 - frac) * 0.52 * (0.4 + 0.6 * depth)
        });
        if (isHead) {
          if (tz > 0) {
            dots.push({ x: tx, y: ty, z: tz - 0.2, r: r * 1.9, white: 0.0, a: 0.18 * depth });
          }
          if (syncPulse > 0.04) {
            lines.push({
              x1: tx,
              y1: ty,
              x2: cpx,
              y2: cpy,
              white: 0.38,
              a: 0.34 * syncPulse * (0.4 + 0.6 * depth),
              w: Math.max(0.55, (o.lineW ?? 0.7) * rs)
            });
            const sigU = Math.min(1, Math.max(0, (phase - 0.46) / 0.30));
            const qx = orbLerp(tx, cpx, sigU), qy = orbLerp(ty, cpy, sigU);
            dots.push({
              x: qx,
              y: qy,
              z: tz * (1 - sigU),
              r: ((o.rBase ?? 0.72) * 1.25 + 0.5 * syncPulse) * rs,
              white: 0.0,
              a: 0.85 * syncPulse
            });
          }
        }
      }
    }

    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameTurbine(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.14, 0.48, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const burstPhase = orbFrac(t / 2.2);
    const pulseWave = Math.sin(burstPhase * Math.PI);
    const ringFlex = 0.96 + 0.06 * pulseWave;
    const sweepA1 = t * 2.55;
    const sweepA2 = sweepA1 + Math.PI;

    const outerN = Math.max(12, o.outerN ?? 28);
    const outerAngOff = t * 1.15 + 0.14 * Math.sin(t * 4.6);
    const outerR = R * 0.86 * ringFlex;
    for (let i = 0; i < outerN; i++) {
      const a = (i / outerN) * Math.PI * 2 + outerAngOff;
      const [px, py, z] = pt(Math.cos(a) * outerR, Math.sin(a) * 0.12 * outerR, Math.sin(a) * outerR);
      const depth = (z / outerR + 1) / 2;
      const d1 = orbAngleDelta(a, sweepA1), d2 = orbAngleDelta(a, sweepA2);
      const boost = Math.exp(-(d1 * d1) / 0.22) + Math.exp(-(d2 * d2) / 0.22);
      const r = ((o.rBase ?? 0.65) + (o.rDepth ?? 1.5) * depth) * (1 + 0.42 * boost) * rs;
      dots.push({
        x: px,
        y: py,
        z,
        r,
        white: Math.max(0.0, 0.48 - 0.36 * depth - 0.42 * boost),
        a: Math.min(1, 0.42 + 0.48 * depth + 0.35 * boost)
      });
    }

    const innerN = Math.max(8, o.innerN ?? 16);
    const innerAngOff = -t * 0.92;
    const innerR = R * 0.50 * (1.03 - 0.05 * pulseWave);
    const innerGlow = Math.exp(-(((burstPhase - 0.36) / 0.14) ** 2));
    for (let i = 0; i < innerN; i++) {
      const a = (i / innerN) * Math.PI * 2 + innerAngOff;
      const [px, py, z] = pt(Math.cos(a) * innerR, -Math.sin(a) * 0.18 * innerR, Math.sin(a) * innerR);
      const depth = (z / innerR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z,
        r: ((o.rBase ?? 0.65) * 0.9 + (o.rDepth ?? 1.5) * 0.72 * depth + 0.35 * innerGlow * rs) * rs,
        white: Math.max(0.02, 0.46 - 0.34 * depth - 0.28 * innerGlow),
        a: Math.min(1, 0.45 + 0.45 * depth + 0.25 * innerGlow)
      });
    }

    const [hx, hy, hz] = pt(0, 0, 0);
    const hubR = ((o.rBase ?? 0.65) * 1.45 + 0.35 * innerGlow) * rs;
    dots.push({ x: hx, y: hy, z: hz, r: hubR, white: 0.08, a: 0.92 });
    dots.push({ x: hx, y: hy, z: hz - 0.2, r: hubR * 2.2, white: 0.0, a: 0.14 + 0.14 * innerGlow });

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameBeacon(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.82;
    const pt = orbMakeProj(t * 0.22 + 0.18 * Math.sin(t * 0.85), 0.36, cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const breathPhase = orbFrac(t / 2.8);
    const breath = Math.pow(0.5 - 0.5 * Math.cos(t * 2.24), 1.6);

    if (size >= 30) {
      const ghostN = 32;
      for (let i = 0; i < ghostN; i++) {
        const d = orbFibDir(i, ghostN);
        const [px, py, z] = pt(d[0] * R * 0.86, d[1] * R * 0.86, d[2] * R * 0.86);
        const depth = (z / R + 1) / 2;
        dots.push({ x: px, y: py, z, r: 0.7 * rs, white: 0.74, a: 0.08 + 0.14 * depth });
      }
    }

    const arcDots = Math.max(6, o.arcDots ?? 14);
    const span = 1.78 + 0.38 * breath;
    const arcR = R * (0.78 + 0.07 * breath);
    const arcRot = t * 0.42;
    for (let arm = 0; arm < 2; arm++) {
      const centerA = arm * Math.PI + arcRot;
      for (let i = 0; i < arcDots; i++) {
        const u = i / (arcDots - 1) - 0.5;
        const a = centerA + u * span;
        const endTip = 1 - Math.abs(u) * 2;
        const tipBoost = Math.exp(-(endTip * endTip) / 0.18);
        const [px, py, z] = pt(Math.cos(a) * arcR, Math.sin(a * 2) * 0.06 * arcR, Math.sin(a) * arcR);
        const depth = (z / arcR + 1) / 2;
        dots.push({
          x: px,
          y: py,
          z,
          r: ((o.rBase ?? 0.68) * 0.92 + (o.rDepth ?? 1.4) * 0.75 * depth + 0.45 * tipBoost * rs) * rs,
          white: Math.max(0.02, 0.42 - 0.32 * depth - 0.25 * tipBoost),
          a: 0.38 + 0.52 * depth
        });
      }
    }

    const ripR = R * (0.20 + 0.62 * breathPhase);
    const ripAlpha = Math.sin(breathPhase * Math.PI) * 0.42;
    if (ripAlpha > 0.03) {
      const ripN = 14;
      for (let i = 0; i < ripN; i++) {
        const a = (i / ripN) * Math.PI * 2 + t * 0.2;
        const [px, py, z] = pt(Math.cos(a) * ripR, 0, Math.sin(a) * ripR);
        dots.push({ x: px, y: py, z, r: (o.rBase ?? 0.68) * 0.7 * rs, white: 0.18, a: ripAlpha });
      }
    }

    const coreN = Math.max(4, o.coreN ?? 8);
    const cR = R * (0.14 + 0.04 * breath);
    for (let i = 0; i < coreN; i++) {
      const d = orbFibDir(i, coreN);
      const [px, py, z] = pt(d[0] * cR, d[1] * cR, d[2] * cR);
      const depth = (z / cR + 1) / 2;
      dots.push({
        x: px,
        y: py,
        z: z + 0.3,
        r: ((o.rBase ?? 0.68) * 0.85 + 0.4 * breath) * rs,
        white: 0.15 * (1 - breath) + 0.10 * (1 - depth),
        a: 0.68 + 0.30 * breath
      });
    }
    const [hx, hy, hz] = pt(0, 0, 0);
    const coreSize = Math.max(1.3, R * 0.15 * (0.9 + 0.2 * breath));
    dots.push({ x: hx, y: hy, z: hz + 0.5, r: coreSize, white: 0.02, a: 0.88 + 0.12 * breath });
    dots.push({ x: hx, y: hy, z: hz - 0.1, r: coreSize * 1.9, white: 0.0, a: 0.12 + 0.16 * breath });
    dots.push({ x: hx, y: hy, z: hz - 0.2, r: coreSize * 2.9, white: 0.0, a: 0.04 + 0.07 * breath });

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameNebula(size, t, o) {
    const cx = size / 2, cy = size / 2, R = size / 2 * 0.86;
    const pt = orbMakeProj(t * 0.28, 0.36 + 0.12 * Math.sin(t * 0.5), cx, cy, 1);
    const rs = orbRadiusScale(size, o.rsPow ?? 0.6);
    const dots = [];

    const gather = 0.5 - 0.5 * Math.cos(t * 1.31);
    const auroraLat = -1.1 + orbFrac(t / 4.8) * 2.2;
    const cloudN = Math.max(22, o.cloudN ?? 72);

    for (let i = 0; i < cloudN; i++) {
      const d = orbFibDir(i, cloudN);
      const lat = Math.asin(Math.max(-1, Math.min(1, d[1])));
      const lon = Math.atan2(d[2], d[0]);

      const n1 = orbVnoise(i * 0.37 + t * 0.24, 3.1) - 0.5;
      const n2 = orbVnoise(i * 0.53 + 11, t * 0.21) - 0.5;
      const rDiff = R * (0.42 + 0.44 * orbHashD(i, 4.7) + 0.20 * n1);
      const wDiff = 0.42 - 0.18 * orbHashD(i, 9.2);

      const rForm = R * 0.66 * (1 + 0.22 * Math.sin(3 * lon + t * 0.7) * Math.cos(2 * lat));
      const wForm = 0.12;

      const rr = orbLerp(rDiff, rForm, gather);
      const swirl = 0.5 * (wDiff + wForm) * t + ((wDiff - wForm) / (2 * 1.31)) * Math.sin(t * 1.31);
      const x0 = d[0] * Math.cos(swirl) - d[2] * Math.sin(swirl);
      const z0 = d[0] * Math.sin(swirl) + d[2] * Math.cos(swirl);
      const y0 = d[1] + (1 - gather) * 0.22 * n2;
      const len = Math.max(1e-6, Math.hypot(x0, y0, z0));

      const [px, py, z] = pt((x0 / len) * rr, (y0 / len) * rr, (z0 / len) * rr);
      const depth = (z / R + 1) / 2;

      const twinkle = 0.5 + 0.5 * Math.sin(t * 2.6 + i * 1.73);
      const aurora = gather > 0.45 ? Math.exp(-(((d[1] - auroraLat) / 0.28) ** 2)) * (gather - 0.45) / 0.55 : 0;
      const glow = Math.max(twinkle * (1 - gather) * 0.55, aurora);
      const r = ((o.rBase ?? 0.62) + (o.rDepth ?? 1.6) * depth + 0.55 * glow * rs) * rs;

      dots.push({
        x: px,
        y: py,
        z,
        r,
        white: Math.max(0.02, 0.56 - 0.44 * depth - 0.36 * glow),
        a: Math.min(1, 0.34 + 0.54 * depth + 0.22 * glow)
      });

      if (aurora > 0.65 && depth > 0.65 && i % 3 === 0) {
        dots.push({ x: px, y: py, z: z - 0.15, r: r * 1.9, white: 0.0, a: 0.18 * aurora });
      }
    }

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  function orbFrameStepDone(size, t, o) {
    const cx = size / 2;
    const cy = size / 2;
    const rs = size / 20;
    const ringN = o.ringN ?? 18;
    const breathe = 1 + 0.02 * Math.sin(t * 1.6);
    const R = size * 0.41 * breathe;
    const dots = [];
    const lines = [];

    for (let i = 0; i < ringN; i++) {
      const a = (i / ringN) * Math.PI * 2 + t * 0.38;
      const wave = 0.5 + 0.5 * Math.cos(a - t * 1.8);
      dots.push({
        x: cx + Math.cos(a) * R,
        y: cy + Math.sin(a) * R,
        z: 0.1,
        r: (0.58 + 0.42 * wave) * rs,
        white: 0.25 * (1 - wave),
        a: 0.34 + 0.52 * wave
      });
    }

    const p0 = [cx - size * 0.21, cy + size * 0.02];
    const p1 = [cx - size * 0.04, cy + size * 0.18];
    const p2 = [cx + size * 0.23, cy - size * 0.16];
    lines.push(
      { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], white: 0.06, a: 0.9, w: Math.max(1.1, 1.35 * rs) },
      { x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], white: 0.06, a: 0.9, w: Math.max(1.1, 1.35 * rs) }
    );

    const sweepPos = orbFrac(t * 0.34) * 1.6 - 0.3;
    const checkDots = 9;
    for (let i = 0; i < checkDots; i++) {
      const u = i / (checkDots - 1);
      const px = u < 0.4
        ? orbLerp(p0[0], p1[0], u / 0.4)
        : orbLerp(p1[0], p2[0], (u - 0.4) / 0.6);
      const py = u < 0.4
        ? orbLerp(p0[1], p1[1], u / 0.4)
        : orbLerp(p1[1], p2[1], (u - 0.4) / 0.6);
      const glow = Math.max(0, 1 - Math.abs(u - sweepPos) / 0.28);
      dots.push({
        x: px,
        y: py,
        z: 0.5,
        r: (0.7 + 0.48 * glow) * rs,
        white: 0.12 * (1 - glow),
        a: 0.78 + 0.22 * glow
      });
    }

    return orbFinalizeFrame(dots, lines, o.rMin);
  }

  function orbFrameStepPending(size, t, o) {
    const cx = size / 2;
    const cy = size / 2;
    const rs = size / 20;
    const ringN = o.ringN ?? 16;
    const breathe = 1 + 0.035 * Math.sin(t * 1.4);
    const R = size * 0.39 * breathe;
    const dots = [];

    for (let i = 0; i < ringN; i++) {
      const a = (i / ringN) * Math.PI * 2 + t * 0.18;
      const wave = 0.5 + 0.5 * Math.cos(a - t * 0.95);
      dots.push({
        x: cx + Math.cos(a) * R,
        y: cy + Math.sin(a) * R,
        z: 0.1,
        r: (0.52 + 0.32 * wave) * rs,
        white: 0.28 - 0.18 * wave,
        a: 0.22 + 0.34 * wave
      });
    }

    return orbFinalizeFrame(dots, [], o.rMin);
  }

  const ORB_MODE_FRAMES = {
    orbits: orbFrameOrbits,
    globe: orbFrameGlobe,
    rubik: orbFrameRubik,
    wave: orbFrameWave,
    web: orbFrameWeb,
    braid: orbFrameBraid,
    ribbon: orbFrameRibbon,
    ring: orbFrameRibbon,
    morph: orbFrameMorph,
    swarm: orbFrameSwarm,
    turbine: orbFrameTurbine,
    beacon: orbFrameBeacon,
    nebula: orbFrameNebula,
    step_done: orbFrameStepDone,
    step_pending: orbFrameStepPending
  };
  const orbPresetCache = new Map();
  function resolveOrbPreset(orbState, size) {
    const cleanState = INTERNAL_ORB_STATES.has(orbState) ? orbState : 'working';
    const key = `${cleanState}-${size}`;
    const hit = orbPresetCache.get(key);
    if (hit) return hit;
    const mode = ORB_STATE_TO_MODE[cleanState];
    const preset = ORB_PRESETS[mode][size] || ORB_PRESETS[mode][20];
    let opts = { ...ORB_BASE_PROFILES[mode] };
    if (preset.count !== 1) opts = orbScaleCounts(opts, preset.count);
    if (preset.size !== 1) opts = orbScaleRadii(opts, preset.size);
    if (preset.extra) opts = { ...opts, ...preset.extra };
    const resolved = { mode, speed: preset.speed, opts, frameFn: ORB_MODE_FRAMES[mode] };
    orbPresetCache.set(key, resolved);
    return resolved;
  }

  const CARTOON_ORB_INK_SPECS = Object.freeze({
    toy: { dark: false, tint: { r: 43, g: 124, b: 224 } },
    sticker: { dark: false, tint: { r: 139, g: 108, b: 232 } },
    cel: { dark: false, tint: { r: 30, g: 36, b: 54 } },
    clay: { dark: false, tint: { r: 108, g: 121, b: 230 } },
    'cozy-dark': { dark: true, tint: { r: 255, g: 209, b: 102 } }
  });

  function resolveOrbInkSpec(orbState = 'working', glassOnOverride = null, colorModeOverride = null) {
    const cartoonTheme = document.documentElement.dataset.aglgCartoon || '';
    if (cartoonTheme && CARTOON_ORB_INK_SPECS[cartoonTheme]) {
      return CARTOON_ORB_INK_SPECS[cartoonTheme];
    }
    const glassOn = glassOnOverride !== null ? glassOnOverride : document.documentElement.dataset.aglgGlass === 'on';
    const colorMode = colorModeOverride || document.documentElement.dataset.aglgColorMode || resolveColorMode();
    if (glassOn) {
      if (colorMode === 'white') {
        return { dark: false, tint: { r: 17, g: 24, b: 39 } };
      }
      return {
        dark: true,
        tint: colorMode === 'dark' ? { r: 244, g: 242, b: 237 } : { r: 252, g: 251, b: 248 }
      };
    }
    return {
      dark: colorMode === 'dark',
      tint: colorMode === 'dark' ? { r: 244, g: 242, b: 237 } : { r: 29, g: 28, b: 26 }
    };
  }

  const orbInstances = new Set();
  const orbReducedMq = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  let orbReduced = Boolean(orbReducedMq?.matches);
  let orbRaf = 0;
  let orbLastFrameMs = 0;
  const ORB_FRAME_INTERVAL_MS = 32;
  const orbScratchPool = new Map();

  function getOrbScratchSurface(key, targetW) {
    let surface = orbScratchPool.get(key);
    if (!surface) {
      const canvas = document.createElement('canvas');
      surface = { canvas, ctx: canvas.getContext('2d') };
      if (orbScratchPool.size > 32) orbScratchPool.clear();
      orbScratchPool.set(key, surface);
    }
    if (surface.canvas.width !== targetW || surface.canvas.height !== targetW) {
      surface.canvas.width = targetW;
      surface.canvas.height = targetW;
    }
    return surface;
  }

  function paintOrbEntry(entry, nowMs, frameCache = null, inkSpecOverride = null, dprOverride = 0) {
    const ctx = entry.ctx;
    if (!ctx) return;
    const dpr = dprOverride || Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(entry.size * dpr);
    if (entry.canvas.width !== targetW || entry.canvas.height !== targetW) {
      entry.canvas.width = targetW;
      entry.canvas.height = targetW;
    }

    if (frameCache) {
      const cacheKey = `${entry.orbState}:${entry.size}:${targetW}`;
      let scratch = frameCache.get(cacheKey);
      if (!scratch) {
        const { speed, opts, frameFn } = resolveOrbPreset(entry.orbState, entry.size);
        const { dark, tint } = inkSpecOverride || resolveOrbInkSpec(entry.orbState);
        const tSec = orbReduced ? 0.6 : (nowMs / 1000) * speed;
        scratch = getOrbScratchSurface(cacheKey, targetW);
        if (scratch.ctx) {
          scratch.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          scratch.ctx.clearRect(0, 0, entry.size, entry.size);
          orbPaintFrame(scratch.ctx, frameFn(entry.size, tSec, opts), dark, tint);
        }
        frameCache.set(cacheKey, scratch);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, targetW, targetW);
      ctx.drawImage(scratch.canvas, 0, 0);
      return;
    }

    const { speed, opts, frameFn } = resolveOrbPreset(entry.orbState, entry.size);
    const { dark, tint } = inkSpecOverride || resolveOrbInkSpec(entry.orbState);
    const tSec = orbReduced ? 0.6 : (nowMs / 1000) * speed;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, entry.size, entry.size);
    orbPaintFrame(ctx, frameFn(entry.size, tSec, opts), dark, tint);
  }

  function isOrbRectVisible(canvas) {
    if (!canvas?.isConnected) return false;
    const r = canvas.getBoundingClientRect?.();
    if (!r || r.width <= 0 || r.height <= 0) return false;
    return r.bottom >= -48 && r.top <= window.innerHeight + 48 && r.right >= -48 && r.left <= window.innerWidth + 48;
  }

  function updateOrbScheduler() {
    if (state.disposed) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      return;
    }
    const nowCheck = performance.now();
    for (const entry of [...orbInstances]) {
      if (!entry.mounted && entry.canvas.isConnected) {
        entry.mounted = true;
        orbIo?.observe?.(entry.canvas);
      } else if ((entry.mounted && !entry.canvas.isConnected) || (!entry.mounted && (nowCheck - (entry.createdAt || 0)) > 1500 && !entry.canvas.isConnected)) {
        orbIo?.unobserve?.(entry.canvas);
        orbInstances.delete(entry);
        continue;
      }
      if (entry.canvas.isConnected && !entry.visible && isOrbRectVisible(entry.canvas)) {
        entry.visible = true;
      }
    }
    const isTransitionPaused = document.documentElement.dataset.aglgTransitioning === '1';
    if (orbReduced || document.hidden || isTransitionPaused) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      if (orbReduced) {
        const now = performance.now();
        const frameCache = new Map();
        const inkSpec = resolveOrbInkSpec('working');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        for (const entry of orbInstances) {
          if (entry.visible) paintOrbEntry(entry, now, frameCache, inkSpec, dpr);
        }
      }
      return;
    }
    let anyVisible = false;
    for (const entry of orbInstances) {
      if (entry.visible) { anyVisible = true; break; }
    }
    if (!anyVisible) {
      if (orbRaf) { cancelAnimationFrame(orbRaf); orbRaf = 0; }
      return;
    }
    if (!orbRaf) {
      const tick = now => {
        orbRaf = 0;
        if (state.disposed || orbReduced || document.hidden || document.documentElement.dataset.aglgTransitioning === '1') return;
        const elapsed = now - orbLastFrameMs;
        if (orbLastFrameMs > 0 && elapsed < ORB_FRAME_INTERVAL_MS) {
          orbRaf = requestAnimationFrame(tick);
          return;
        }
        orbLastFrameMs = now;
        const glassOn = document.documentElement.dataset.aglgGlass === 'on';
        const colorMode = document.documentElement.dataset.aglgColorMode || resolveColorMode();
        const inkSpec = resolveOrbInkSpec('working', glassOn, colorMode);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const frameCache = new Map();
        let active = 0;
        for (const entry of [...orbInstances]) {
          if (!entry.mounted && entry.canvas.isConnected) {
            entry.mounted = true;
            orbIo?.observe?.(entry.canvas);
          } else if (entry.mounted && !entry.canvas.isConnected) {
            orbIo?.unobserve?.(entry.canvas);
            orbInstances.delete(entry);
            continue;
          }
          if (!entry.visible) continue;
          paintOrbEntry(entry, now, frameCache, inkSpec, dpr);
          active++;
        }
        if (active > 0) orbRaf = requestAnimationFrame(tick);
      };
      orbRaf = requestAnimationFrame(tick);
    }
  }

  function refreshAllOrbThemes() {
    const now = performance.now();
    const frameCache = new Map();
    const inkSpec = resolveOrbInkSpec('working');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const entry of orbInstances) {
      if (entry.canvas.isConnected && entry.visible) paintOrbEntry(entry, now, frameCache, inkSpec, dpr);
    }
  }

  const orbIo = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        for (const item of entries) {
          const entry = item.target.__aglgOrbEntry;
          if (entry) entry.visible = item.isIntersecting;
        }
        updateOrbScheduler();
      })
    : null;

  const onOrbVisibility = () => updateOrbScheduler();
  document.addEventListener('visibilitychange', onOrbVisibility);
  cleanupFns.push(() => document.removeEventListener('visibilitychange', onOrbVisibility));

  if (orbReducedMq) {
    const onReducedChange = e => {
      orbReduced = e.matches;
      updateOrbScheduler();
    };
    orbReducedMq.addEventListener('change', onReducedChange);
    cleanupFns.push(() => orbReducedMq.removeEventListener('change', onReducedChange));
  }

  function createOrbCanvas(orbState, size = 20) {
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = `width:${size}px;height:${size}px;display:block;`;
    const entry = {
      canvas,
      ctx: canvas.getContext('2d'),
      size,
      orbState: INTERNAL_ORB_STATES.has(orbState) ? orbState : 'working',
      visible: true,
      mounted: false,
      createdAt: performance.now()
    };
    canvas.__aglgOrbEntry = entry;
    orbInstances.add(entry);
    paintOrbEntry(entry, performance.now());
    queueMicrotask(() => {
      if (state.disposed) return;
      if (canvas.isConnected) {
        entry.mounted = true;
        orbIo?.observe?.(canvas);
        updateOrbScheduler();
      }
    });
    return {
      canvas,
      setState(nextState) {
        if (canvas.isConnected) {
          if (!orbInstances.has(entry)) {
            orbInstances.add(entry);
            entry.mounted = true;
            orbIo?.observe?.(canvas);
          }
          if (!entry.visible && isOrbRectVisible(canvas)) {
            entry.visible = true;
          }
        }
        const clean = INTERNAL_ORB_STATES.has(nextState) ? nextState : 'working';
        const changed = entry.orbState !== clean;
        entry.orbState = clean;
        if (changed && (orbReduced || !entry.visible)) {
          paintOrbEntry(entry, performance.now());
        }
        if (entry.visible && !orbRaf && !orbReduced && !document.hidden) {
          updateOrbScheduler();
        }
      },
      destroy() {
        orbIo?.unobserve?.(canvas);
        orbInstances.delete(entry);
        canvas.remove();
        updateOrbScheduler();
      }
    };
  }

  function inferOrbStateFromText(text, hostEl = null) {
    const raw = (text || '').trim();
    const low = raw.toLowerCase();
    if (
      hostEl?.classList?.contains('image-gen-shimmer-yellow')
      || hostEl?.classList?.contains('image-gen-shimmer-banana')
      || /image|nano banana|video|audio|music|draw|paint|render|生图|画图|绘图|图像|视频|音频/.test(low)
    ) {
      return 'imagining';
    }
    if (/approv|confirm|permission|blocked|awaiting|waiting for your|need.*input|审批|批准|确认|阻塞|等待.*回复|等待.*授权/.test(low)) return 'awaiting';
    if (/subagent|swarm|worker|parallel|workflow|background task|delegat|子代理|智能体|蜂群|协作|并行|后台任务/.test(low)) return 'swarming';
    if (/command|terminal|shell|exec|\brun\b|running |test|pytest|npm|pnpm|yarn|cargo|build|compile|deploy|install|命令|终端|测试|执行|运行|构建|部署|安装/.test(low)) return 'executing';
    if (/timer|schedule|countdown|cron|standby|breath|计时|定时|倒计时|待命/.test(low)) return 'breathing';
    if (
      hostEl?.closest?.('[data-testid="browser-subagent-step"], [data-testid="computer-subagent-step"]')
      || /search|grep|find|read|inspect|browse|fetch|list|check|lookup|检索|搜索|读取|查找|查看|浏览/.test(low)
    ) {
      return 'searching';
    }
    if (/solve|analy|reason|plan|debug|think|evaluat|verif|diagnos|推理|分析|规划|排查|求解|思考/.test(low)) return 'solving';
    if (/connect|call|tool|mcp|连接|调用|工具/.test(low)) return 'connecting';
    if (/edit|write|creat|compos|updat|patch|draft|编写|修改|生成|撰写|创建/.test(low)) return 'composing';
    if (/weav|synthes|summar|compact|merg|整理|汇总|压缩|编织/.test(low)) return 'weaving';
    if (/design|styl|glass|layout|ui|theme|shap|设计|样式|布局|主题/.test(low)) return 'shaping';
    if (/wait|listen|idle|等待|监听/.test(low)) return 'listening';
    return 'working';
  }

  function findProjectMapInfo(map, label) {
    if (!map || !label) return null;
    if (Object.prototype.hasOwnProperty.call(map, label)) {
      return map[label];
    }
    const lower = label.toLowerCase();
    for (const [key, val] of Object.entries(map)) {
      if (key.toLowerCase() === lower) return val;
    }
    return null;
  }

  function findRunningProjectInfo(label) {
    return findProjectMapInfo(state.runningProjects, label);
  }

  function getActiveVisibleConversationIds() {
    const ids = new Set();
    if (document.hidden) return ids;
    const addUuid = raw => {
      if (typeof raw !== 'string') return;
      const m = raw.match(UUID_RE);
      if (m?.[0]) ids.add(m[0]);
    };
    for (const elNode of document.querySelectorAll('[data-aglg-root="composer"], [data-aglg-root="branch-bar"]')) {
      addUuid(elNode.dataset?.convId);
    }
    addUuid(extractConversationIdFromUrl(location));
    for (const scopeEl of document.querySelectorAll('[data-main-content-body="true"] [data-conversation-id]')) {
      addUuid(scopeEl.getAttribute?.('data-conversation-id'));
    }
    return ids;
  }

  function markActiveConversationsViewed() {
    if (document.hidden || !state.locallyViewedConvMs) return;
    const now = Date.now();
    for (const cid of getActiveVisibleConversationIds()) {
      setBoundedMapEntry(state.locallyViewedConvMs, cid, now, 64);
    }
  }

  function getActiveConversationTitles(activeIds) {
    const titles = new Set();
    for (const cid of activeIds) {
      const title = String(state.convCache?.get(cid)?.title || '').trim().toLowerCase();
      if (title) titles.add(title);
    }
    return titles;
  }

  function findUnreadProjectInfo(label) {
    markActiveConversationsViewed();
    if (!state.hasHostUnreadProjects) {
      return findProjectMapInfo(state.localUnreadProjects, label);
    }
    const raw = findProjectMapInfo(state.unreadProjects, label);
    if (!raw || raw.count <= 0) return null;

    const activeIds = getActiveVisibleConversationIds();
    if (Array.isArray(raw.items)) {
      const remaining = raw.items.filter(entry => {
        if (!entry?.id) return false;
        if (activeIds.has(entry.id)) return false;
        const viewedAt = state.locallyViewedConvMs.get(entry.id) || 0;
        if (viewedAt > 0 && viewedAt >= ((Number(entry.modifiedMs) || 0) - 500)) return false;
        return true;
      });
      return remaining.length > 0 ? { ...raw, count: remaining.length } : null;
    }

    if (Array.isArray(raw.ids)) {
      const remaining = raw.ids.filter(id => id && !activeIds.has(id) && !state.locallyViewedConvMs.has(id));
      return remaining.length > 0 ? { ...raw, count: remaining.length } : null;
    }

    if (activeIds.size > 0) {
      let matchedActive = 0;
      const activeTitles = getActiveConversationTitles(activeIds);
      if (Array.isArray(raw.titles) && raw.titles.length > 0 && activeTitles.size > 0) {
        for (const t of raw.titles) {
          if (activeTitles.has(String(t || '').trim().toLowerCase())) {
            matchedActive += 1;
          }
        }
      }
      if (matchedActive === 0 && raw.count === 1 && label) {
        const lowerLabel = label.toLowerCase();
        for (const cid of activeIds) {
          const repoName = state.gitBranchCache?.get(cid)?.repoName;
          if (typeof repoName === 'string' && repoName.toLowerCase() === lowerLabel) {
            matchedActive = 1;
            break;
          }
        }
      }
      if (matchedActive > 0) {
        const effectiveCount = raw.count - matchedActive;
        return effectiveCount > 0 ? { ...raw, count: effectiveCount } : null;
      }
    }

    return raw;
  }

  globalThis.__aglgApplyRunningProjects = payload => {
    if (state.disposed) return;
    state.runningProjectsRpcUnsupported = false;
    state.receivedRunningProjectsPush = true;
    markActiveConversationsViewed();
    const prevRunning = state.runningProjects || {};
    const nextRunning = payload && typeof payload.projects === 'object' && payload.projects !== null
      ? payload.projects
      : {};
    const nextRunningJson = JSON.stringify(nextRunning);
    const runningChanged = nextRunningJson !== state.runningProjectsJson;

    const hasHostUnread = Boolean(payload && typeof payload.unreadProjects === 'object' && payload.unreadProjects !== null);
    let unreadChanged = false;
    if (hasHostUnread) {
      state.hasHostUnreadProjects = true;
      const nextUnreadJson = JSON.stringify(payload.unreadProjects);
      if (nextUnreadJson !== state.unreadProjectsJson) {
        state.unreadProjects = payload.unreadProjects;
        state.unreadProjectsJson = nextUnreadJson;
        unreadChanged = true;
      }
    } else if (runningChanged) {
      // Fallback for an un-restarted older sidecar: track running->finished transitions on collapsed folders
      const activeIds = getActiveVisibleConversationIds();
      const activeTitles = activeIds.size > 0 ? getActiveConversationTitles(activeIds) : new Set();
      for (const [label, prevInfo] of Object.entries(prevRunning)) {
        const prevCount = Number(prevInfo?.count) || 0;
        if (prevCount <= 0) continue;
        const nextInfo = findProjectMapInfo(nextRunning, label);
        const nextCount = Number(nextInfo?.count) || 0;
        const delta = prevCount - nextCount;
        if (delta <= 0) continue;
        const collapsedHeader = Array.from(document.querySelectorAll('button[data-testid="project-header"]'))
          .find(b => !b.closest('.aglg-shell') && ((b.getAttribute('data-project-label') || b.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim().toLowerCase() === label.toLowerCase()));
        if (collapsedHeader && collapsedHeader.getAttribute('aria-expanded') === 'false') {
          let activeMatches = 0;
          if (activeIds.size > 0) {
            if (Array.isArray(prevInfo?.ids)) {
              for (const id of prevInfo.ids) {
                if (activeIds.has(id)) activeMatches += 1;
              }
            } else {
              if (Array.isArray(prevInfo?.titles) && activeTitles.size > 0) {
                for (const t of prevInfo.titles) {
                  if (activeTitles.has(String(t || '').trim().toLowerCase())) activeMatches += 1;
                }
              }
              if (activeMatches === 0 && label) {
                const lowerLabel = label.toLowerCase();
                for (const cid of activeIds) {
                  const repoName = state.gitBranchCache?.get(cid)?.repoName;
                  if (typeof repoName === 'string' && repoName.toLowerCase() === lowerLabel) {
                    activeMatches += 1;
                    break;
                  }
                }
              }
            }
          }
          const effectiveDelta = delta - activeMatches;
          if (effectiveDelta > 0) {
            const prevLocal = Number(findProjectMapInfo(state.localUnreadProjects, label)?.count) || 0;
            state.localUnreadProjects[label] = { count: Math.max(prevLocal, effectiveDelta) };
            unreadChanged = true;
          }
        }
      }
    }

    if (!runningChanged && !unreadChanged) return;
    state.runningProjects = nextRunning;
    state.runningProjectsJson = nextRunningJson;
    mountThinkingOrbs();
  };

  async function refreshRunningProjects() {
    if (!isPluginUiActive() || document.hidden || state.runningProjectsRpcUnsupported) return;
    state.lastRunningProjectsFetchMs = Date.now();
    try {
      const res = await callHost('telemetry.runningProjects', {});
      globalThis.__aglgApplyRunningProjects?.(res);
    } catch (err) {
      if (/Unknown RPC method/i.test(String(err?.message || ''))) {
        state.runningProjectsRpcUnsupported = true;
      }
    }
  }

  function syncExpandedProjectUnreadFromDom() {
    if (state.hasHostUnreadProjects) return;
    const scroller = document.querySelector('div.bg-sidebar [data-sidebar-scroll-container="true"]');
    if (!scroller) return;
    const observed = new Map();
    let activeLabel = '';
    let activeExpanded = false;
    for (const node of scroller.querySelectorAll('button[data-testid="project-header"], [data-testid="conversation-row-sidebar"]')) {
      if (node.closest('.aglg-shell')) continue;
      if (node.matches('button[data-testid="project-header"]')) {
        activeLabel = (node.getAttribute('data-project-label') || node.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
        activeExpanded = node.getAttribute('aria-expanded') === 'true';
        if (activeLabel && activeExpanded && !observed.has(activeLabel)) {
          observed.set(activeLabel, 0);
        }
      } else if (activeExpanded && activeLabel) {
        if (node.querySelector('[data-testid="status-unread-dot"]')) {
          observed.set(activeLabel, (observed.get(activeLabel) || 0) + 1);
        }
      }
    }
    for (const [label, count] of observed.entries()) {
      if (count > 0) {
        state.localUnreadProjects[label] = { count };
      } else {
        for (const k of Object.keys(state.localUnreadProjects)) {
          if (k.toLowerCase() === label.toLowerCase()) {
            delete state.localUnreadProjects[k];
          }
        }
      }
    }
  }

  function isNativeLeadingOrbIcon(node) {
    if (!node || node.nodeType !== 1 || node.dataset?.aglgRoot || node.closest?.('.aglg-shell')) return false;
    if (node.tagName === 'svg' || node.tagName === 'SVG') return true;
    if (node.tagName === 'IMG') {
      const testId = node.getAttribute('data-testid') || '';
      const width = Number(node.getAttribute('width') || 0);
      if (/-favicon$/i.test(testId)
        || node.closest?.('[data-testid="idle-status-text"], [data-testid="browser-subagent-step"]')
        || (width > 0 && width <= 24)) {
        return true;
      }
    }
    if (node.classList?.contains('google-symbols')) return true;
    if (node.matches?.('[data-testid="status-loading-spinner"], [data-testid="status-task-running"]')) return true;
    if ((node.tagName === 'SPAN' || node.tagName === 'DIV')
      && !(node.textContent || '').trim()
      && node.querySelector?.('svg, img, .google-symbols, [data-testid="status-loading-spinner"], [data-testid="status-task-running"], [data-agent-state-dot]')) {
      return true;
    }
    return false;
  }

  function mountThinkingOrbs() {
    const pluginActive = isPluginUiActive();
    const allowChat = Boolean(pluginActive && state.settings.orbsEnabled && state.settings.orbsChatEnabled);
    const allowSidebar = Boolean(pluginActive && state.settings.orbsEnabled && state.settings.orbsSidebarEnabled);
    document.documentElement.dataset.aglgOrbsChat = allowChat ? 'on' : 'off';
    document.documentElement.dataset.aglgOrbsSidebar = allowSidebar ? 'on' : 'off';

    // Prune detached or disabled chat orbs
    for (const slot of document.querySelectorAll('[data-aglg-root="orb-chat"]')) {
      const next = slot.nextElementSibling;
      const isFeedCardWithSpinner = allowSidebar
        && next?.parentElement?.matches?.('[data-testid="feed-card-now-doing"]')
        && next.parentElement.previousElementSibling?.matches?.('[data-testid="status-loading-spinner"]');
      if (!allowChat || !next || !next.classList?.contains('animate-shimmer-text') || isFeedCardWithSpinner) {
        slot.firstElementChild?.__aglgOrbHandle?.destroy?.();
        slot.remove();
      }
    }

    const hiddenNativeIcons = new Set();
    if (allowChat) {
      for (const shimmerEl of document.querySelectorAll('.animate-shimmer-text')) {
        if (shimmerEl.closest('.aglg-shell')) continue;
        const parent = shimmerEl.parentElement;
        if (!parent) continue;
        if (allowSidebar
          && parent.matches?.('[data-testid="feed-card-now-doing"]')
          && parent.previousElementSibling?.matches?.('[data-testid="status-loading-spinner"]')) {
          continue;
        }
        const targetState = state.settings.orbsMode === 'auto'
          ? inferOrbStateFromText(shimmerEl.textContent, shimmerEl)
          : state.settings.orbsMode;
        const prev = shimmerEl.previousElementSibling;
        const hideLeadingNativeIcons = startNode => {
          let sib = startNode;
          for (let step = 0; sib && step < 2; step += 1, sib = sib.previousElementSibling) {
            if (isNativeLeadingOrbIcon(sib)) {
              sib.dataset.aglgOrbHidden = '1';
              hiddenNativeIcons.add(sib);
            }
          }
        };
        if (prev?.dataset?.aglgRoot === 'orb-chat') {
          prev.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          hideLeadingNativeIcons(prev.previousElementSibling);
          continue;
        }
        hideLeadingNativeIcons(prev);
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-chat', 'data-aglg-root': 'orb-chat', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 20);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        parent.insertBefore(slot, shimmerEl);
      }
    }

    for (const node of document.querySelectorAll('[data-aglg-orb-hidden="1"]')) {
      if (!hiddenNativeIcons.has(node)) {
        delete node.dataset.aglgOrbHidden;
      }
    }

    const isSuppressedSpinner = elNode => elNode.dataset?.aglgOrbHidden === '1'
      || Boolean(elNode.closest?.('li[data-testid="step-plan-item"]'))
      || (!allowChat && Boolean(elNode.closest?.('[data-main-content-body="true"]')));

    // Sidebar status spinners (hide host SVG via CSS attribute rather than mutating React nodes)
    for (const host of document.querySelectorAll('[data-aglg-orb-replaced="1"]')) {
      if (!allowSidebar || !host.matches('[data-testid="status-loading-spinner"]') || isSuppressedSpinner(host)) {
        delete host.dataset.aglgOrbReplaced;
        const child = host.querySelector(':scope > [data-aglg-root="orb-sidebar"]');
        if (child) {
          child.firstElementChild?.__aglgOrbHandle?.destroy?.();
          child.remove();
        }
      }
    }

    if (allowSidebar) {
      const targetState = state.settings.orbsMode === 'auto' ? 'working' : state.settings.orbsMode;
      for (const spinner of document.querySelectorAll('[data-testid="status-loading-spinner"]')) {
        if (spinner.closest('.aglg-shell') || isSuppressedSpinner(spinner)) continue;
        spinner.dataset.aglgOrbReplaced = '1';
        const existing = spinner.querySelector(':scope > [data-aglg-root="orb-sidebar"]');
        if (existing) {
          existing.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          continue;
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-sidebar', 'data-aglg-root': 'orb-sidebar', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 18);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        spinner.append(slot);
      }
    }

    // Collapsed project folder Thinking Orbs
    for (const slot of document.querySelectorAll('[data-aglg-root="orb-project"]')) {
      const container = slot.closest('[data-testid="project-header-container"]');
      const btn = container?.querySelector('button[data-testid="project-header"]');
      const label = (btn?.getAttribute('data-project-label') || btn?.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
      const info = allowSidebar && btn && btn.getAttribute('aria-expanded') === 'false' ? findRunningProjectInfo(label) : null;
      if (!info || info.count <= 0) {
        slot.querySelector('canvas')?.__aglgOrbHandle?.destroy?.();
        slot.remove();
        if (container) delete container.dataset.aglgProjectRunning;
      }
    }

    if (!allowSidebar) {
      for (const elNode of document.querySelectorAll('[data-aglg-project-running]')) {
        delete elNode.dataset.aglgProjectRunning;
      }
    } else {
      const targetState = state.settings.orbsMode === 'auto' ? 'working' : state.settings.orbsMode;
      for (const btn of document.querySelectorAll('button[data-testid="project-header"]')) {
        if (btn.closest('.aglg-shell')) continue;
        const container = btn.closest('[data-testid="project-header-container"]');
        if (!container) continue;
        const isCollapsed = btn.getAttribute('aria-expanded') === 'false';
        const label = (btn.getAttribute('data-project-label') || btn.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
        const info = isCollapsed ? findRunningProjectInfo(label) : null;
        if (!info || info.count <= 0) {
          delete container.dataset.aglgProjectRunning;
          continue;
        }
        container.dataset.aglgProjectRunning = info.count > 1 ? 'multi' : '1';
        let slot = container.querySelector(':scope > [data-aglg-root="orb-project"]');
        if (slot) {
          slot.querySelector('canvas')?.__aglgOrbHandle?.setState?.(targetState);
          const countEl = slot.querySelector('.aglg-orb-project-count');
          if (info.count > 1) {
            if (countEl) {
              if (countEl.textContent !== String(info.count)) countEl.textContent = String(info.count);
            } else {
              slot.prepend(el('span', { className: 'aglg-orb-project-count' }, String(info.count)));
            }
          } else {
            countEl?.remove();
          }
          continue;
        }
        slot = el('span', { className: 'aglg-orb-slot aglg-orb-project', 'data-aglg-root': 'orb-project', 'aria-hidden': 'true' });
        if (info.count > 1) {
          slot.append(el('span', { className: 'aglg-orb-project-count' }, String(info.count)));
        }
        const handle = createOrbCanvas(targetState, 18);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        container.append(slot);
      }
    }

    // Collapsed project folder Unread/Completed Dots
    markActiveConversationsViewed();
    syncExpandedProjectUnreadFromDom();
    for (const slot of document.querySelectorAll('[data-aglg-root="unread-project"]')) {
      const container = slot.closest('[data-testid="project-header-container"]');
      const btn = container?.querySelector('button[data-testid="project-header"]');
      const label = (btn?.getAttribute('data-project-label') || btn?.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
      const info = pluginActive && btn && btn.getAttribute('aria-expanded') === 'false' && !container?.dataset?.aglgProjectRunning
        ? findUnreadProjectInfo(label)
        : null;
      if (!info || info.count <= 0) {
        slot.remove();
        if (container) delete container.dataset.aglgProjectUnread;
      }
    }

    if (!pluginActive) {
      for (const elNode of document.querySelectorAll('[data-aglg-project-unread]')) {
        delete elNode.dataset.aglgProjectUnread;
      }
    } else {
      for (const btn of document.querySelectorAll('button[data-testid="project-header"]')) {
        if (btn.closest('.aglg-shell')) continue;
        const container = btn.closest('[data-testid="project-header-container"]');
        if (!container) continue;
        const isCollapsed = btn.getAttribute('aria-expanded') === 'false';
        const label = (btn.getAttribute('data-project-label') || btn.querySelector('[data-testid="project-header-name"]')?.textContent || '').trim();
        const unreadInfo = isCollapsed && !container.dataset.aglgProjectRunning ? findUnreadProjectInfo(label) : null;
        if (!unreadInfo || unreadInfo.count <= 0) {
          delete container.dataset.aglgProjectUnread;
          continue;
        }
        container.dataset.aglgProjectUnread = unreadInfo.count > 1 ? 'multi' : '1';
        let slot = container.querySelector(':scope > [data-aglg-root="unread-project"]');
        if (slot) {
          const countEl = slot.querySelector('.aglg-orb-project-count');
          if (unreadInfo.count > 1) {
            if (countEl) {
              if (countEl.textContent !== String(unreadInfo.count)) countEl.textContent = String(unreadInfo.count);
            } else {
              slot.prepend(el('span', { className: 'aglg-orb-project-count' }, String(unreadInfo.count)));
            }
          } else {
            countEl?.remove();
          }
          continue;
        }
        slot = el('span', { className: 'aglg-unread-project', 'data-aglg-root': 'unread-project', 'aria-hidden': 'true' });
        if (unreadInfo.count > 1) {
          slot.append(el('span', { className: 'aglg-orb-project-count' }, String(unreadInfo.count)));
        }
        slot.append(el('span', { className: 'aglg-unread-project-dot' }));
        container.append(slot);
      }
    }

    // Step-plan checklist orbs (done / in_progress / pending)
    const STEP_ORB_STATUSES = new Set(['done', 'in_progress', 'pending']);
    for (const host of document.querySelectorAll('[data-aglg-step-orb="1"]')) {
      const item = host.closest('li[data-testid="step-plan-item"]');
      const st = item?.getAttribute('data-status') || '';
      if (!allowChat || !item || !STEP_ORB_STATUSES.has(st)) {
        delete host.dataset.aglgStepOrb;
        const child = host.querySelector(':scope > [data-aglg-root="orb-step"]');
        if (child) {
          child.firstElementChild?.__aglgOrbHandle?.destroy?.();
          child.remove();
        }
      }
    }

    if (allowChat) {
      for (const item of document.querySelectorAll('li[data-testid="step-plan-item"]')) {
        if (item.closest('.aglg-shell')) continue;
        const st = item.getAttribute('data-status') || '';
        if (!STEP_ORB_STATUSES.has(st)) continue;
        const iconWrap = item.querySelector(':scope > span:first-child');
        if (!iconWrap) continue;
        const targetState = st === 'done'
          ? 'step_done'
          : st === 'pending'
            ? 'step_pending'
            : (state.settings.orbsMode === 'auto' ? inferOrbStateFromText(item.textContent) : state.settings.orbsMode);
        iconWrap.dataset.aglgStepOrb = '1';
        const existing = iconWrap.querySelector(':scope > [data-aglg-root="orb-step"]');
        if (existing) {
          existing.firstElementChild?.__aglgOrbHandle?.setState?.(targetState);
          continue;
        }
        const slot = el('span', { className: 'aglg-orb-slot aglg-orb-step', 'data-aglg-root': 'orb-step', 'aria-hidden': 'true' });
        const handle = createOrbCanvas(targetState, 18);
        handle.canvas.__aglgOrbHandle = handle;
        slot.append(handle.canvas);
        iconWrap.append(slot);
      }
    }

    updateOrbScheduler();
    syncProcessTimelineRows();
  }

  const TIMELINE_SKIP_ANCESTOR_SELECTOR = [
    '.aglg-shell',
    '.surface-composer',
    '[data-testid="planner-response-text"]',
    '[data-testid="progress-update-response-text"]',
    '[data-markdown-root]',
    '[data-testid="step-plan"]',
    '[data-testid="idle-status-text"]',
    '[data-testid="browser-subagent-step"]',
    '[data-testid="browser-subagent-thinking"]',
    '[data-testid="computer-subagent-step"]',
    '[data-testid="aux-pane-floating-composer-status"]',
    '.agy-floating-composer-status',
    'pre',
    '.md-code-surface',
    '[data-aglg-root]'
  ].join(', ');
  const TIMELINE_DONE_TEXT_RE = /^(?:用时\s|思考了\s|Worked\s+for\s|Thought\s+for\s)/i;
  const TIMELINE_MD_SELECTOR = '[data-testid="planner-response-text"], [data-testid="progress-update-response-text"], [data-markdown-root]';

  function clearProcessTimelineAttrs() {
    for (const node of document.querySelectorAll('[data-aglg-timeline-row]')) {
      delete node.dataset.aglgTimelineRow;
    }
    for (const node of document.querySelectorAll('[data-aglg-timeline-link]')) {
      delete node.dataset.aglgTimelineLink;
      node.style.removeProperty('--aglg-timeline-gap');
    }
    for (const node of document.querySelectorAll('[data-aglg-timeline-joined]')) {
      delete node.dataset.aglgTimelineJoined;
    }
  }

  function hasLeadingNativeSvgIcon(btn) {
    if (!btn) return false;
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let cur;
    while ((cur = walker.nextNode())) {
      if (cur.nodeType === 3) {
        if ((cur.nodeValue || '').trim()) return false;
        continue;
      }
      if (cur.closest?.('[data-aglg-root]')) continue;
      if (cur.tagName === 'SVG' || cur.tagName === 'svg') return true;
    }
    return false;
  }

  function hasVisibleBlockBetween(prevRect, currRect, mdRects) {
    if (!mdRects.length) return false;
    for (const mr of mdRects) {
      if (mr.bottom > prevRect.bottom - 2 && mr.top < currRect.top + 2) {
        return true;
      }
    }
    return false;
  }

  function syncProcessTimelineRows() {
    if (!isPluginUiActive()) {
      clearProcessTimelineAttrs();
      return;
    }

    const activeRows = new Set();
    const doneRows = new Set();
    const linkedDownSpans = new Map();
    const joinedRows = new Set();

    const responses = document.querySelectorAll('[data-main-content-body="true"] [data-testid="agent-response"]');
    for (const resp of responses) {
      if (resp.closest?.('.aglg-shell')) continue;
      const respRows = [];
      const rowSet = new Set();

      for (const shimmerEl of resp.querySelectorAll('.animate-shimmer-text')) {
        if (shimmerEl.closest(TIMELINE_SKIP_ANCESTOR_SELECTOR)) continue;
        const btn = shimmerEl.closest('button, [role="button"]');
        const candidate = (btn && !btn.querySelector(TIMELINE_MD_SELECTOR))
          ? btn
          : shimmerEl.parentElement;
        if (!candidate || candidate === resp || candidate.closest(TIMELINE_SKIP_ANCESTOR_SELECTOR)) continue;
        if (candidate.querySelector(TIMELINE_MD_SELECTOR)) continue;
        if (!rowSet.has(candidate)) {
          rowSet.add(candidate);
          activeRows.add(candidate);
          respRows.push(candidate);
        }
      }

      for (const orbEl of resp.querySelectorAll('[data-aglg-root="orb-chat"]')) {
        const parent = orbEl.parentElement;
        if (!parent || parent.closest(TIMELINE_SKIP_ANCESTOR_SELECTOR)) continue;
        const btn = orbEl.closest('button, [role="button"]');
        const candidate = (btn && !btn.querySelector(TIMELINE_MD_SELECTOR)) ? btn : parent;
        if (!candidate || candidate === resp || candidate.closest(TIMELINE_SKIP_ANCESTOR_SELECTOR)) continue;
        if (candidate.querySelector(TIMELINE_MD_SELECTOR)) continue;
        if (!rowSet.has(candidate)) {
          rowSet.add(candidate);
          activeRows.add(candidate);
          respRows.push(candidate);
        }
      }

      for (const btn of resp.querySelectorAll('button, [role="button"]')) {
        if (rowSet.has(btn)) continue;
        if (btn.closest(TIMELINE_SKIP_ANCESTOR_SELECTOR)) continue;
        if (btn.querySelector(TIMELINE_MD_SELECTOR)) continue;
        if (btn.querySelector('.animate-shimmer-text, [data-aglg-root="orb-chat"]')) continue;
        const hasElapsed = Boolean(btn.querySelector('[data-testid="tool-group-elapsed"]'));
        let matched = hasElapsed;
        if (!matched) {
          const text = (btn.textContent || '').replace(/\s+/g, ' ').trim();
          const orig = (typeof getI18nOriginalText === 'function' ? getI18nOriginalText(btn) : '').replace(/\s+/g, ' ').trim();
          if (text.length > 0 && text.length <= 80 && (TIMELINE_DONE_TEXT_RE.test(text) || (orig && orig.length <= 80 && TIMELINE_DONE_TEXT_RE.test(orig)))) {
            matched = true;
          }
        }
        if (!matched || hasLeadingNativeSvgIcon(btn)) continue;
        rowSet.add(btn);
        doneRows.add(btn);
        respRows.push(btn);
      }

      if (respRows.length < 2) continue;

      respRows.sort((a, b) => {
        if (a === b) return 0;
        const pos = a.compareDocumentPosition(b);
        return (pos & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
      });

      const mdRects = [];
      for (const md of resp.querySelectorAll(TIMELINE_MD_SELECTOR)) {
        const mr = md.getBoundingClientRect();
        if (mr.height > 2 && mr.width > 2) mdRects.push(mr);
      }

      for (let i = 1; i < respRows.length; i++) {
        const prev = respRows[i - 1];
        const curr = respRows[i];
        if (!prev.isConnected || !curr.isConnected || prev.contains(curr) || curr.contains(prev)) continue;
        if (
          prev.getAttribute('aria-expanded') === 'true'
          || prev.dataset?.state === 'open'
          || prev.closest?.('[aria-expanded="true"], [data-state="open"]')
        ) {
          continue;
        }
        const prevRect = prev.getBoundingClientRect();
        const currRect = curr.getBoundingClientRect();
        if (prevRect.height <= 0 || currRect.height <= 0) continue;
        if (Math.abs(currRect.left - prevRect.left) > 10) continue;
        const gap = currRect.top - prevRect.bottom;
        if (gap < -4 || gap > 32) continue;
        if (hasVisibleBlockBetween(prevRect, currRect, mdRects)) continue;
        const span = Math.max(6, Math.round((currRect.top + currRect.height / 2) - (prevRect.top + prevRect.height / 2) - 18));
        linkedDownSpans.set(prev, span);
        joinedRows.add(curr);
      }
    }

    for (const node of document.querySelectorAll('[data-aglg-timeline-row]')) {
      if (!activeRows.has(node) && !doneRows.has(node)) {
        delete node.dataset.aglgTimelineRow;
      }
    }
    for (const node of activeRows) {
      if (node.dataset.aglgTimelineRow !== 'active') node.dataset.aglgTimelineRow = 'active';
    }
    for (const node of doneRows) {
      if (node.dataset.aglgTimelineRow !== 'done') node.dataset.aglgTimelineRow = 'done';
    }

    for (const node of document.querySelectorAll('[data-aglg-timeline-link]')) {
      if (!linkedDownSpans.has(node)) {
        delete node.dataset.aglgTimelineLink;
        node.style.removeProperty('--aglg-timeline-gap');
      }
    }
    for (const [node, span] of linkedDownSpans.entries()) {
      if (node.dataset.aglgTimelineLink !== 'down') node.dataset.aglgTimelineLink = 'down';
      const val = `${span}px`;
      if (node.style.getPropertyValue('--aglg-timeline-gap') !== val) {
        node.style.setProperty('--aglg-timeline-gap', val);
      }
    }

    for (const node of document.querySelectorAll('[data-aglg-timeline-joined]')) {
      if (!joinedRows.has(node)) delete node.dataset.aglgTimelineJoined;
    }
    for (const node of joinedRows) {
      if (node.dataset.aglgTimelineJoined !== '1') node.dataset.aglgTimelineJoined = '1';
    }
  }

  function scheduleTelemetryRefresh(delayMs = 1100) {
    if (state.disposed) return;
    if (state.telemetryTimer !== null) clearTimeout(state.telemetryTimer);
    state.telemetryTimer = setTimeout(() => {
      state.telemetryTimer = null;
      const now = Date.now();
      if (now - state.lastTelemetryFetchMs < 1500) return;
      void refreshActiveTelemetry();
    }, delayMs);
  }

