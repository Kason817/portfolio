import * as THREE from 'three';

// ---------- 程序化 PBR 纹理：颜色 + 真实切线空间法线贴图(NormalMap) + 粗糙度/水洼蒙版 ----------

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function cv(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function toTex(c, { repeat = false, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** 将灰度高度图 Canvas 转换为真实切线空间 NormalMap(大幅提升路灯斜射下的微浮雕立体感) */
function heightToNormal(srcCanvas, strength = 2.4) {
  const w = srcCanvas.width, h = srcCanvas.height;
  const sctx = srcCanvas.getContext('2d');
  const src = sctx.getImageData(0, 0, w, h).data;
  const out = cv(w, h), octx = out.getContext('2d');
  const dstImg = octx.createImageData(w, h);
  const dst = dstImg.data;
  const lum = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      let nx = -dx, ny = -dy, nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  octx.putImageData(dstImg, 0, 0);
  return out;
}

function speckle(ctx, w, h, r, count, light = 0.1, dark = 0.1) {
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, s = 1 + r() * 2.2;
    ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * light})` : `rgba(0,0,0,${r() * dark})`;
    ctx.fillRect(x, y, s, s);
  }
}
function blotches(ctx, w, h, r, n, a = 0.08) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = 30 + r() * 130;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, r() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.7})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}
function streaks(ctx, w, h, r, n) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, len = 70 + r() * 320, y = r() * h;
    const g = ctx.createLinearGradient(0, y, 0, y + len);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.5, `rgba(0,0,0,${0.04 + r() * 0.07})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1 + r() * 2.5, len);
  }
}

/** 墙面 PBR 纹理组：{ map, normalMap } */
export function makeWallTextures(kind) {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d');
  const r = rng(kind.length * 977 + 29);
  const base = { campus: '#9ca2b8', panel: '#b89270', concrete: '#46545e' }[kind] || '#888';
  ctx.fillStyle = base; ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, r, 40, 0.1);
  speckle(ctx, S, S, r, 14000, 0.12, 0.15);
  streaks(ctx, S, S, r, 34);

  // 底部雨水潮湿暗边 + 顶部压顶石下方微阴影(AO)
  const damp = ctx.createLinearGradient(0, S * 0.75, 0, S);
  damp.addColorStop(0, 'rgba(0,0,0,0)');
  damp.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = damp; ctx.fillRect(0, S * 0.75, S, S * 0.25);

  const topAO = ctx.createLinearGradient(0, 0, 0, S * 0.12);
  topAO.addColorStop(0, 'rgba(0,0,0,0.32)');
  topAO.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topAO; ctx.fillRect(0, 0, S, S * 0.12);

  ctx.lineWidth = 2;
  if (kind === 'panel') {
    for (let y = 0; y <= S; y += 128) {
      ctx.strokeStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,220,0.14)';
      ctx.beginPath(); ctx.moveTo(0, y + 2); ctx.lineTo(S, y + 2); ctx.stroke();
    }
    for (let x = 0; x <= S; x += 170) {
      ctx.strokeStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke();
    }
  } else if (kind === 'concrete') {
    for (let y = 0; y < S; y += 128) {
      ctx.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`;
      ctx.fillRect(0, y, S, 128);
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke();
    }
    for (let x = 0; x < S; x += 256) {
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = 64; x < S; x += 128) for (let y = 64; y < S; y += 128) {
      ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
    }
  } else {
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    for (let y = 0; y < S; y += 170) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
    for (let x = 0; x < S; x += 256) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
  }

  const nCanvas = heightToNormal(c, kind === 'concrete' ? 3.2 : 2.5);
  return {
    map: toTex(c, { repeat: true }),
    normalMap: toTex(nCanvas, { repeat: true, srgb: false }),
  };
}

export function makeSidewalkTextures() {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d'), r = rng(7);
  ctx.fillStyle = '#5f616a'; ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, r, 20, 0.1);
  speckle(ctx, S, S, r, 10000, 0.1, 0.15);
  ctx.strokeStyle = 'rgba(0,0,0,0.58)'; ctx.lineWidth = 3;
  for (const x of [1, S / 2]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, S); ctx.stroke(); }
  for (const y of [1, S / 2]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(S, y); ctx.stroke(); }
  return {
    map: toTex(c, { repeat: true }),
    normalMap: toTex(heightToNormal(c, 2.8), { repeat: true, srgb: false }),
  };
}

/** 湿润沥青路面 + 雨后局部积水水滩蒙版(干/微湿沥青不透倒影，仅在几块不规则水滩中透出清晰倒影) */
export function makeWetRoadTextures() {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d'), r = rng(21);
  ctx.fillStyle = '#15181e'; ctx.fillRect(0, 0, S, S);
  blotches(ctx, S, S, r, 24, 0.12);
  speckle(ctx, S, S, r, 18000, 0.14, 0.2);

  // Alpha 图：纯白(#ffffff) = 实心湿润沥青(不透镜面)，纯黑(#050505) = 局部积水水滩(透出清晰倒影)
  const a = cv(S, S), actx = a.getContext('2d');
  actx.fillStyle = '#ffffff'; actx.fillRect(0, 0, S, S);
  // 精心分布 5 块大小错落、边缘自然羽化的横向不规则水滩
  const puddles = [
    { x: 95,  y: 120, rx: 88, ry: 28, rot: -0.08 },
    { x: 310, y: 95,  rx: 112, ry: 34, rot: 0.05 },
    { x: 445, y: 210, rx: 72, ry: 24, rot: -0.04 },
    { x: 185, y: 315, rx: 105, ry: 32, rot: 0.06 },
    { x: 380, y: 410, rx: 92, ry: 26, rot: -0.06 },
  ];
  for (const p of puddles) {
    // 主水滩 + 旁边 2 个偏移小水洼融合成自然不规则轮廓
    const blobs = [
      [p.x, p.y, p.rx, p.ry],
      [p.x + p.rx * 0.42, p.y + p.ry * 0.2, p.rx * 0.55, p.ry * 0.72],
      [p.x - p.rx * 0.38, p.y - p.ry * 0.18, p.rx * 0.52, p.ry * 0.68],
    ];
    for (const [bx, by, rx, ry] of blobs) {
      actx.save();
      actx.translate(bx, by);
      actx.rotate(p.rot);
      actx.scale(1, ry / rx);
      const g = actx.createRadialGradient(0, 0, rx * 0.28, 0, 0, rx);
      g.addColorStop(0, 'rgba(0,0,0,0.96)');
      g.addColorStop(0.68, 'rgba(15,15,15,0.88)');
      g.addColorStop(0.88, 'rgba(140,140,140,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      actx.fillStyle = g;
      actx.beginPath(); actx.arc(0, 0, rx, 0, 7); actx.fill();
      actx.restore();
    }
  }
  return {
    map: toTex(c, { repeat: true }),
    alphaMap: toTex(a, { repeat: true, srgb: false }),
    normalMap: toTex(heightToNormal(c, 3.0), { repeat: true, srgb: false }),
  };
}

export function makeGlowTexture() {
  const S = 128;
  const c = cv(S, S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,244,220,0.82)');
  g.addColorStop(0.58, 'rgba(255,215,160,0.22)');
  g.addColorStop(1, 'rgba(255,215,160,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  return toTex(c);
}

export function makeFoliageTexture() {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d'), r = rng(404);
  ctx.clearRect(0, 0, S, S);
  ctx.strokeStyle = '#0c0f14'; ctx.lineCap = 'round';
  for (let b = 0; b < 5; b++) {
    ctx.lineWidth = 6 - b * 0.8;
    ctx.beginPath();
    ctx.moveTo(S * 0.85, S * 0.1 + b * 20);
    ctx.quadraticCurveTo(S * 0.45, S * (0.2 + b * 0.1), S * (0.08 + r() * 0.3), S * (0.4 + r() * 0.35));
    ctx.stroke();
  }
  for (let i = 0; i < 250; i++) {
    const t = r();
    const x = S * (0.1 + t * 0.85) + (r() - 0.5) * 90;
    const y = S * (0.08 + (1 - t) * 0.65) + (r() - 0.5) * 90;
    const rx = 8 + r() * 16, ry = 4 + r() * 7;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(r() * Math.PI);
    ctx.fillStyle = `rgba(${10 + Math.floor(r() * 16)}, ${14 + Math.floor(r() * 18)}, ${12 + Math.floor(r() * 16)}, ${0.72 + r() * 0.28})`;
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  return toTex(c);
}

// ---------- 海报占位图(竖版/横幅/方版) ----------
const PALETTES = [
  ['#efe6d6', '#1b1b1f', '#d9482b', '#2c4a8e'],
  ['#ece6da', '#14161c', '#1f4fd8', '#d9482b'],
  ['#e8e0cf', '#1b1b1f', '#c9532b', '#274c6b'],
  ['#181b22', '#e8e1d2', '#d9482b', '#6a8fb5'],
  ['#e5dfd2', '#1d1e22', '#9ea63f', '#24292e'],
  ['#f0e8da', '#141518', '#b93624', '#314f73'],
];

export function makePosterCanvas(seed = 1, W = 600, H = 800) {
  const r = rng(seed * 7919 + 11);
  const c = cv(W, H), ctx = c.getContext('2d');
  const [paper, ink, a1, a2] = PALETTES[Math.floor(r() * PALETTES.length)];
  ctx.fillStyle = paper; ctx.fillRect(0, 0, W, H);
  const layout = seed % 5;
  const m = Math.round(Math.min(W, H) * 0.06);

  if (layout === 0) {
    ctx.fillStyle = a1;
    ctx.beginPath(); ctx.arc(W * 0.62, H * 0.42, Math.min(W, H) * 0.42, 0, 7); ctx.fill();
    ctx.fillStyle = a2;
    ctx.beginPath(); ctx.moveTo(m, H * 0.82); ctx.lineTo(W * 0.38, H * 0.35); ctx.lineTo(W - m, H * 0.82); ctx.closePath(); ctx.fill();
    ctx.fillStyle = paper;
    ctx.beginPath(); ctx.ellipse(W * 0.68, H * 0.92, W * 0.55, H * 0.32, -0.18, 0, 7); ctx.fill();
  } else if (layout === 1) {
    const cols = W > H ? 4 : 2, rows = W > H ? 2 : 3;
    const cw = (W - 2 * m) / cols, ch = (H * 0.72 - m) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = m + i * cw, y = m + j * ch, q = (i + j + seed) % 4;
      ctx.fillStyle = [a1, ink, a2, a1][(i * 3 + j) % 4];
      ctx.beginPath();
      const ox = q % 2 ? x + cw : x, oy = q > 1 ? y + ch : y;
      ctx.moveTo(ox, oy);
      ctx.arc(ox, oy, Math.min(cw, ch), (q * Math.PI) / 2, ((q + 1) * Math.PI) / 2);
      ctx.fill();
    }
  } else if (layout === 2) {
    ctx.fillStyle = a2;
    ctx.fillRect(m, m, W * 0.25, H * 0.72);
    ctx.beginPath(); ctx.arc(W * 0.68, H * 0.62, Math.min(W, H) * 0.34, Math.PI, 0); ctx.fill();
    ctx.fillStyle = a1;
    ctx.fillRect(W - m - 48, m + 18, 28, 72);
  } else if (layout === 3) {
    ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.globalAlpha = 0.4;
    const n = 10;
    for (let i = 0; i <= n; i++) {
      const x = m + (W - 2 * m) * i / n, y = m + (H * 0.68 - m) * i / n;
      ctx.beginPath(); ctx.moveTo(x, m); ctx.lineTo(x, H * 0.68); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(m, y); ctx.lineTo(W - m, y); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(m, H * 0.18, m, H * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, ink);
    ctx.fillStyle = g; ctx.fillRect(m, H * 0.18, W - 2 * m, H * 0.54);
    ctx.fillStyle = a1; ctx.beginPath(); ctx.arc(W * 0.75, H * 0.25, 42, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.arc(W * 0.45, H * 0.4, Math.min(W, H) * 0.34, 0, Math.PI * 1.4); ctx.fill();
    ctx.fillStyle = a1;
    ctx.fillRect(W * 0.58, H * 0.52, W * 0.28, H * 0.14);
  }

  ctx.fillStyle = ink;
  ctx.fillRect(m, H - m - 36, W * 0.32, 7);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(m, H - m - 20, W * 0.22, 3);
  ctx.globalAlpha = 1;
  ctx.fillStyle = a1;
  ctx.fillRect(W - m - 34, H - m - 36, 34, 5);

  speckle(ctx, W, H, r, 4500, 0.11, 0.09);
  return c;
}

export function makePosterTexture(seed, shape = 'portrait') {
  const [W, H] = shape === 'landscape' ? [920, 580] : shape === 'square' ? [700, 700] : [600, 820];
  return toTex(makePosterCanvas(seed, W, H));
}
export function posterDataURL(seed, shape = 'portrait') {
  const [W, H] = shape === 'landscape' ? [1100, 700] : shape === 'square' ? [860, 860] : [800, 1100];
  return makePosterCanvas(seed, W, H).toDataURL('image/jpeg', 0.88);
}

/** 纸张褶皱真实法线贴图（保留兼容导出） */
export function makePaperNormal() {
  return makePosterSurfaceNormal('concrete', 99);
}

/**
 * 按墙体类型生成真实纸张 + 墙面透印凹凸法线贴图：
 * - brick    : 红砖灰缝透印（横缝 + 错缝竖缝）+ 湿贴褶皱 + 纸纤维
 * - concrete : 清水混凝土微坑 + 街头浆糊刷痕气泡 + 十字折痕
 * - campus   : 细抹灰颗粒 + 规整折叠海报折痕 + 边缘微皱
 * - collage  : 街头满贴强浆糊褶皱 + 局部气泡 + 多向折痕
 */
function makePosterSurfaceNormal(style = 'concrete', seed = 99) {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d'), r = rng(seed);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, S, S);

  // 1. 墙体底纹透印（砖缝 / 抹灰 / 混凝土）
  if (style === 'brick') {
    const rows = 9;
    const rowH = S / rows;
    ctx.save();
    ctx.filter = 'blur(2.4px)';
    ctx.strokeStyle = 'rgba(20,20,20,0.62)';
    ctx.lineWidth = 7;
    for (let j = 0; j <= rows; j++) {
      const y = j * rowH;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= S; x += 32) ctx.lineTo(x, y + (r() - 0.5) * 2.5);
      ctx.stroke();
      // 错缝竖砖缝
      const cols = 4;
      const colW = S / cols;
      const off = (j % 2) * (colW * 0.5);
      for (let i = 0; i <= cols; i++) {
        const vx = (i * colW + off) % S;
        ctx.beginPath();
        ctx.moveTo(vx, y);
        ctx.lineTo(vx + (r() - 0.5) * 2, y + rowH);
        ctx.stroke();
      }
    }
    // 砖面微凸起伏
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < 4; i++) {
        const bx = ((i + (j % 2) * 0.5) * (S / 4)) % S;
        const by = j * rowH;
        const shade = 135 + Math.floor((r() - 0.5) * 28);
        ctx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
        ctx.fillRect(bx + 5, by + 5, S / 4 - 10, rowH - 10);
      }
    }
    ctx.restore();
  } else if (style === 'concrete' || style === 'collage') {
    // 清水混凝土微坑与模板接缝
    ctx.save();
    ctx.filter = 'blur(2px)';
    for (let i = 0; i < 110; i++) {
      const px = r() * S, py = r() * S, rad = 2 + r() * 8;
      ctx.fillStyle = r() > 0.45 ? 'rgba(40,40,40,0.16)' : 'rgba(215,215,215,0.12)';
      ctx.beginPath(); ctx.arc(px, py, rad, 0, 7); ctx.fill();
    }
    ctx.restore();
  } else if (style === 'campus') {
    // 校园细抹灰质感
    blotches(ctx, S, S, r, 32, 0.08);
  }

  // 2. 十字/三折海报物理折痕（模拟折叠后展开上墙）
  ctx.save();
  ctx.filter = 'blur(1.4px)';
  const drawCrease = (x1, y1, x2, y2, alpha) => {
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = `rgba(0,0,0,${alpha * 0.9})`;
    ctx.beginPath(); ctx.moveTo(x1 + 2.2, y1 + 2.2); ctx.lineTo(x2 + 2.2, y2 + 2.2); ctx.stroke();
  };
  if (style === 'campus' || style === 'concrete') {
    drawCrease(0, S * 0.5, S, S * 0.5, 0.24);
    drawCrease(S * 0.5, 0, S * 0.5, S, 0.2);
  } else {
    drawCrease(0, S * 0.34, S, S * 0.36, 0.22);
    drawCrease(0, S * 0.68, S, S * 0.66, 0.18);
  }
  ctx.restore();

  // 3. 浆糊湿贴拉皱与局部空气鼓包
  ctx.save();
  ctx.filter = 'blur(2.2px)';
  const wrinkleCount = style === 'collage' ? 95 : style === 'brick' ? 75 : 52;
  for (let i = 0; i < wrinkleCount; i++) {
    const bright = r() > 0.48;
    ctx.strokeStyle = bright
      ? `rgba(255,255,255,${0.14 + r() * 0.22})`
      : `rgba(0,0,0,${0.14 + r() * 0.22})`;
    ctx.lineWidth = 1.6 + r() * 3.2;
    ctx.beginPath();
    const x = r() * S, y = r() * S, a = (r() - 0.5) * 3.14, l = 45 + r() * 190;
    const mx = x + Math.cos(a) * l * 0.5 + (r() - 0.5) * 18;
    const my = y + Math.sin(a) * l * 0.5 + (r() - 0.5) * 18;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx, my, x + Math.cos(a) * l, y + Math.sin(a) * l);
    ctx.stroke();
  }
  // 局部气泡鼓包
  const bubbles = style === 'collage' ? 14 : style === 'brick' ? 10 : 5;
  for (let i = 0; i < bubbles; i++) {
    const bx = 40 + r() * (S - 80), by = 40 + r() * (S - 80), br = 14 + r() * 34;
    const g = ctx.createRadialGradient(bx, by, 1, bx, by, br);
    g.addColorStop(0, 'rgba(255,255,255,0.28)');
    g.addColorStop(0.65, 'rgba(180,180,180,0.08)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, 7); ctx.fill();
  }
  ctx.restore();

  // 4. 细腻纸纤维噪点
  speckle(ctx, S, S, r, 7000, 0.08, 0.08);
  const strength = style === 'brick' ? 3.5 : style === 'collage' ? 3.2 : style === 'concrete' ? 2.7 : 2.3;
  return toTex(heightToNormal(c, strength), { srgb: false });
}

/**
 * 生成一套海报物理纸张贴图（可选极轻微边缘磨损 alphaMap + 纸面/浆糊光泽 roughnessMap + 折痕暗影 aoMap）
 * mode: 'clean'（规整直边，无破损）| 'subtle'（极轻微毛边与细微磕碰，绝不破坏画面完整性）
 */
function makePaperWearVariant(mode = 'clean', seed = 101) {
  const S = 512;
  const r = rng(seed);

  // --- 1. Alpha 极轻微边缘磨损蒙版（仅 subtle 模式启用，绝不挖大缺口/撕角）---
  let alphaMap = null;
  if (mode === 'subtle') {
    const ac = cv(S, S), actx = ac.getContext('2d');
    actx.fillStyle = '#000000';
    actx.fillRect(0, 0, S, S);

    const margin = 2;
    const jagAmp = 1.6;
    const nickChance = 0.04;
    const pts = [];
    const segs = 56;
    const edgeNoise = (t, side) => {
      const base = (r() - 0.5) * jagAmp;
      const wave = Math.sin(t * Math.PI * (6 + side * 2) + seed) * 0.7;
      const nick = r() < nickChance ? (2 + r() * 4.5) : 0;
      return Math.max(0, base + wave + nick);
    };
    for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push([margin + t * (S - margin * 2), margin + edgeNoise(t, 0)]); }
    for (let i = 1; i <= segs; i++) { const t = i / segs; pts.push([S - margin - edgeNoise(t, 1), margin + t * (S - margin * 2)]); }
    for (let i = 1; i <= segs; i++) { const t = i / segs; pts.push([S - margin - t * (S - margin * 2), S - margin - edgeNoise(t, 2)]); }
    for (let i = 1; i < segs; i++) { const t = i / segs; pts.push([margin + edgeNoise(t, 3), S - margin - t * (S - margin * 2)]); }

    actx.fillStyle = '#ffffff';
    actx.beginPath();
    pts.forEach(([x, y], idx) => (idx ? actx.lineTo(x, y) : actx.moveTo(x, y)));
    actx.closePath();
    actx.fill();
    alphaMap = toTex(ac, { srgb: false });
  }

  // --- 2. Roughness 贴图：哑光纸底(0.84) + 局部干浆糊/纸面微光泽带(0.52) ---
  const rc = cv(S, S), rctx = rc.getContext('2d');
  rctx.fillStyle = '#d8d8d8';
  rctx.fillRect(0, 0, S, S);
  blotches(rctx, S, S, r, 20, 0.07);
  rctx.save();
  rctx.filter = 'blur(6px)';
  const streakN = mode === 'subtle' ? 8 : 5;
  for (let i = 0; i < streakN; i++) {
    rctx.strokeStyle = `rgba(110,110,110,${0.2 + r() * 0.25})`;
    rctx.lineWidth = 10 + r() * 20;
    rctx.beginPath();
    const x = r() * S, y = r() * S, a = (r() - 0.5) * 1.4, l = 90 + r() * 210;
    rctx.moveTo(x, y); rctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); rctx.stroke();
  }
  rctx.restore();
  speckle(rctx, S, S, r, 3600, 0.06, 0.06);

  // --- 3. AO / 折痕压暗贴图：中心洁净，四边极轻柔收边 + 浅折痕 ---
  const oc = cv(S, S), octx = oc.getContext('2d');
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, S, S);
  const edgeDark = mode === 'subtle' ? 0.16 : 0.09;
  const g = octx.createRadialGradient(S / 2, S / 2, S * 0.32, S / 2, S / 2, S * 0.74);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.78, `rgba(25,20,16,${edgeDark * 0.3})`);
  g.addColorStop(1, `rgba(18,14,10,${edgeDark})`);
  octx.fillStyle = g;
  octx.fillRect(0, 0, S, S);
  octx.save();
  octx.filter = 'blur(2px)';
  octx.strokeStyle = `rgba(30,24,18,${edgeDark * 0.45})`;
  octx.lineWidth = 2.5;
  octx.beginPath(); octx.moveTo(0, S * 0.5); octx.lineTo(S, S * 0.5); octx.stroke();
  octx.beginPath(); octx.moveTo(S * 0.5, 0); octx.lineTo(S * 0.5, S); octx.stroke();
  octx.restore();

  return {
    alphaMap,
    roughnessMap: toTex(rc, { srgb: false }),
    aoMap: toTex(oc, { srgb: false }),
  };
}

/** 一次性构建全部海报材质库（不同墙体法线 + 规整/微磨损贴图，全场景共享零卡顿） */
export function makePosterMaterialMaps() {
  return {
    normals: {
      brick: makePosterSurfaceNormal('brick', 301),
      concrete: makePosterSurfaceNormal('concrete', 302),
      campus: makePosterSurfaceNormal('campus', 303),
      collage: makePosterSurfaceNormal('collage', 304),
    },
    wear: {
      clean: [
        makePaperWearVariant('clean', 401),
        makePaperWearVariant('clean', 402),
      ],
      subtle: [
        makePaperWearVariant('subtle', 501),
        makePaperWearVariant('subtle', 502),
      ],
    },
  };
}

export function makeSoftShadowTexture() {
  const S = 128;
  const c = cv(S, S), ctx = c.getContext('2d');
  ctx.filter = 'blur(9px)';
  ctx.fillStyle = '#000';
  ctx.fillRect(26, 26, S - 52, S - 52);
  return toTex(c, { srgb: false });
}

/**
 * 2025 红砖墙专属爬山虎贴图（绿色为主、局部点缀秋意微黄叶片 + 立体叶脉与藤蔓）
 * 返回 2 套变体：drape（墙头垂挂藤帘）与 corner（立柱/角落斜攀藤）
 */
export function makeIvyTextures() {
  const buildVariant = (mode, seed) => {
    const S = 512;
    const c = cv(S, S), ctx = c.getContext('2d'), r = rng(seed);
    ctx.clearRect(0, 0, S, S);

    const greens = ['#1c3621', '#234227', '#2c4f2e', '#355c34', '#264729', '#3f6338'];
    const yellows = ['#b88a32', '#c99b3c', '#9f6a29', '#d4ad52', '#a87d2e'];

    const drawLeaf = (x, y, sz, ang, isYellow) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      const col = isYellow ? yellows[Math.floor(r() * yellows.length)] : greens[Math.floor(r() * greens.length)];
      // 柔和投影层次
      ctx.fillStyle = 'rgba(8, 12, 8, 0.28)';
      ctx.beginPath();
      ctx.moveTo(2, -sz * 0.4 + 2);
      ctx.bezierCurveTo(sz * 0.85, -sz * 0.25, sz * 0.72, sz * 0.55, 2, sz * 0.95);
      ctx.bezierCurveTo(-sz * 0.72, sz * 0.55, -sz * 0.85, -sz * 0.25, 2, -sz * 0.4 + 2);
      ctx.fill();

      // 三裂/心形爬山虎叶片轮廓
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, -sz * 0.42);
      ctx.bezierCurveTo(sz * 0.45, -sz * 0.5, sz * 0.92, -sz * 0.1, sz * 0.62, sz * 0.28);
      ctx.quadraticCurveTo(sz * 0.42, sz * 0.65, 0, sz * 0.96);
      ctx.quadraticCurveTo(-sz * 0.42, sz * 0.65, -sz * 0.62, sz * 0.28);
      ctx.bezierCurveTo(-sz * 0.92, -sz * 0.1, -sz * 0.45, -sz * 0.5, 0, -sz * 0.42);
      ctx.closePath();
      ctx.fill();

      // 细微中心叶脉高光
      ctx.strokeStyle = isYellow ? 'rgba(255,235,175,0.32)' : 'rgba(155,195,135,0.22)';
      ctx.lineWidth = Math.max(1, sz * 0.055);
      ctx.beginPath();
      ctx.moveTo(0, -sz * 0.25);
      ctx.lineTo(0, sz * 0.78);
      ctx.moveTo(0, sz * 0.12); ctx.lineTo(sz * 0.34, sz * 0.32);
      ctx.moveTo(0, sz * 0.12); ctx.lineTo(-sz * 0.34, sz * 0.32);
      ctx.stroke();
      ctx.restore();
    };

    // 绘制木质藤茎并沿藤生长叶片
    const vineCount = mode === 'drape' ? 9 : 7;
    const leaves = [];
    for (let v = 0; v < vineCount; v++) {
      const t = (v + 0.5) / vineCount;
      let sx, sy, len, dirAngle;
      if (mode === 'drape') {
        sx = S * (0.08 + t * 0.84) + (r() - 0.5) * 28;
        sy = 4;
        // 中间几条藤垂得更长、两侧收短，形成自然帘幕轮廓
        const arch = Math.sin(t * Math.PI);
        len = S * (0.28 + arch * 0.56 + (r() - 0.5) * 0.16);
        dirAngle = Math.PI / 2 + (r() - 0.5) * 0.32;
      } else {
        sx = S * (0.72 + r() * 0.24);
        sy = S * (0.04 + t * 0.34);
        len = S * (0.35 + (1 - t) * 0.48 + (r() - 0.5) * 0.12);
        dirAngle = Math.PI * 0.72 + (r() - 0.5) * 0.38;
      }

      ctx.strokeStyle = '#2d2219';
      ctx.lineWidth = 3.2 - (v % 3) * 0.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      let cx = sx, cy = sy;
      ctx.moveTo(cx, cy);
      const steps = 14;
      for (let s = 1; s <= steps; s++) {
        const k = s / steps;
        const stepLen = len / steps;
        const sway = Math.sin(k * Math.PI * 2.2 + v * 1.7) * 0.35;
        cx += Math.cos(dirAngle + sway) * stepLen;
        cy += Math.sin(dirAngle + sway) * stepLen;
        ctx.lineTo(cx, cy);

        // 沿藤两侧长出 2~3 片大小错落的叶子
        const cluster = k < 0.35 ? 3 : 2;
        for (let lf = 0; lf < cluster; lf++) {
          const side = lf % 2 === 0 ? 1 : -1;
          const off = (8 + r() * 20) * (1 - k * 0.35);
          const lx = cx + Math.cos(dirAngle + side * 1.35) * off;
          const ly = cy + Math.sin(dirAngle + side * 1.35) * off;
          const sz = (17 + r() * 14) * (1.05 - k * 0.38);
          const ang = dirAngle - Math.PI / 2 + side * (0.4 + r() * 0.75);
          // 约 18% 叶片呈现秋夜微黄/琥珀黄（梢头略多一点，更有秋意）
          const isYellow = r() < (0.12 + k * 0.12);
          leaves.push({ x: lx, y: ly, sz, ang, isYellow, z: r() });
        }
      }
      ctx.stroke();
    }

    // 墙头压顶石边缘补一排密集叶丛，让藤蔓有真实生长根基
    if (mode === 'drape') {
      for (let i = 0; i < 42; i++) {
        const lx = S * (0.06 + r() * 0.88);
        const ly = 8 + r() * 44;
        leaves.push({ x: lx, y: ly, sz: 16 + r() * 14, ang: (r() - 0.5) * 1.8, isYellow: r() < 0.14, z: r() });
      }
    }

    // 按随机层级绘制，让绿叶与微黄叶自然前后叠压
    leaves.sort((a, b) => a.z - b.z);
    for (const lf of leaves) drawLeaf(lf.x, lf.y, lf.sz, lf.ang, lf.isYellow);

    const tex = toTex(c, { srgb: true });
    tex.anisotropy = 4;
    return tex;
  };

  return {
    drapeA: buildVariant('drape', 701),
    drapeB: buildVariant('drape', 702),
    corner: buildVariant('corner', 703),
  };
}

/**
 * 2024 校园墙左侧：磨砂方格玻璃砖暖光竖窗贴图（参考图 1）
 */
export function makeGlassBlockTexture() {
  const W = 256, H = 768;
  const c = cv(W, H), ctx = c.getContext('2d'), r = rng(811);
  // 底层暖金室内透光渐变（底部略亮、中部温润）
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#5e4328');
  bg.addColorStop(0.35, '#b88342');
  bg.addColorStop(0.75, '#e8b363');
  bg.addColorStop(1, '#ffcf80');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const cols = 3, rows = 10;
  const bw = W / cols, bh = H / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * bw, y = row * bh;
      // 每块玻璃砖内部的波纹折光与中心暖光高光
      const gx = x + bw * 0.5, gy = y + bh * 0.5;
      const rg = ctx.createRadialGradient(gx, gy, 2, gx, gy, bw * 0.65);
      const glow = 0.65 + (row / rows) * 0.3 + (r() - 0.5) * 0.14;
      rg.addColorStop(0, `rgba(255, 240, 200, ${Math.min(0.95, glow)})`);
      rg.addColorStop(0.55, `rgba(218, 152, 74, ${0.42 + r() * 0.2})`);
      rg.addColorStop(1, 'rgba(48, 32, 18, 0.72)');
      ctx.fillStyle = rg;
      ctx.fillRect(x + 3, y + 3, bw - 6, bh - 6);

      // 玻璃砖冰裂/水波暗纹
      ctx.strokeStyle = 'rgba(255, 244, 210, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 8, y + 8, bw - 16, bh - 16);
      ctx.strokeStyle = 'rgba(30, 22, 14, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x, y, bw, bh);
    }
  }
  return toTex(c, { srgb: true });
}

/**
 * 2026 暗夜清水混凝土：安藤忠雄风格模板拼缝 + 对拉螺栓孔（参考图 2）
 */
export function makeConcreteFormworkOverlay() {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d'), r = rng(822);
  ctx.clearRect(0, 0, S, S);

  // 水平与垂直模板接缝（2x2 板块）
  ctx.strokeStyle = 'rgba(12, 16, 22, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, S / 2); ctx.lineTo(S, S / 2);
  ctx.moveTo(S / 2, 0); ctx.lineTo(S / 2, S);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(200, 215, 228, 0.12)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, S / 2 + 2); ctx.lineTo(S, S / 2 + 2);
  ctx.moveTo(S / 2 + 2, 0); ctx.lineTo(S / 2 + 2, S);
  ctx.stroke();

  // 对拉螺栓圆孔（每块模板 2×2 个凹孔）
  const holes = [
    [0.12, 0.14], [0.38, 0.14], [0.12, 0.36], [0.38, 0.36],
    [0.62, 0.14], [0.88, 0.14], [0.62, 0.36], [0.88, 0.36],
    [0.12, 0.64], [0.38, 0.64], [0.12, 0.86], [0.38, 0.86],
    [0.62, 0.64], [0.88, 0.64], [0.62, 0.86], [0.88, 0.86],
  ];
  for (const [hx, hy] of holes) {
    const x = hx * S, y = hy * S;
    ctx.fillStyle = 'rgba(10, 14, 18, 0.62)';
    ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190, 205, 218, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(x + 0.6, y + 0.8, 4.6, 0.2, Math.PI * 0.95); ctx.stroke();
  }

  // 底部轻微雨水垂流挂痕
  for (let i = 0; i < 24; i++) {
    const rx = r() * S, rw = 2 + r() * 6, rh = 30 + r() * 90;
    const g = ctx.createLinearGradient(0, S - rh, 0, S);
    g.addColorStop(0, 'rgba(12, 16, 20, 0)');
    g.addColorStop(1, `rgba(12, 16, 20, ${0.14 + r() * 0.14})`);
    ctx.fillStyle = g;
    ctx.fillRect(rx, S - rh, rw, rh);
  }
  return toTex(c, { repeat: true, srgb: true });
}

/**
 * 2024 校园墙：建筑竖向石材/抹灰分缝贴图（参考图 1）
 */
export function makeCampusBayOverlay() {
  const S = 512;
  const c = cv(S, S), ctx = c.getContext('2d');
  ctx.clearRect(0, 0, S, S);
  // 细雅建筑竖向分格缝
  ctx.strokeStyle = 'rgba(20, 22, 28, 0.34)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(S * 0.5, 0); ctx.lineTo(S * 0.5, S);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255, 250, 240, 0.12)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(S * 0.5 + 2, 0); ctx.lineTo(S * 0.5 + 2, S);
  ctx.stroke();
  // 顶部与底部微弱建筑阴影过渡
  const topG = ctx.createLinearGradient(0, 0, 0, 56);
  topG.addColorStop(0, 'rgba(12, 14, 18, 0.36)');
  topG.addColorStop(1, 'rgba(12, 14, 18, 0)');
  ctx.fillStyle = topG; ctx.fillRect(0, 0, S, 56);
  const botG = ctx.createLinearGradient(0, S - 64, 0, S);
  botG.addColorStop(0, 'rgba(12, 14, 18, 0)');
  botG.addColorStop(1, 'rgba(12, 14, 18, 0.3)');
  ctx.fillStyle = botG; ctx.fillRect(0, S - 64, S, 64);
  return toTex(c, { repeat: true, srgb: true });
}

/**
 * 2026 雨夜湿润墨绿砖墙上方：暖光竖纹长虹玻璃横气窗贴图（参考图 1）
 */
export function makeRibbedTransomTexture() {
  const W = 512, H = 128;
  const c = cv(W, H), ctx = c.getContext('2d');
  // 室内深暖微光底色（左暖右暗，带柔和灯泡晕染）
  const bg = ctx.createLinearGradient(0, 0, W, 0);
  bg.addColorStop(0, '#5a3b20');
  bg.addColorStop(0.28, '#e3a252');
  bg.addColorStop(0.55, '#c2833c');
  bg.addColorStop(0.82, '#694a2a');
  bg.addColorStop(1, '#362718');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 底部略亮、顶部压暗（窗檐阴影）
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(10, 8, 6, 0.72)');
  vg.addColorStop(0.45, 'rgba(10, 8, 6, 0.05)');
  vg.addColorStop(0.85, 'rgba(255, 224, 165, 0.22)');
  vg.addColorStop(1, 'rgba(10, 8, 6, 0.5)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // 竖向长虹压花玻璃条纹
  for (let x = 0; x < W; x += 6) {
    ctx.fillStyle = 'rgba(255, 240, 200, 0.14)';
    ctx.fillRect(x, 0, 2, H);
    ctx.fillStyle = 'rgba(12, 10, 8, 0.28)';
    ctx.fillRect(x + 3, 0, 2, H);
  }

  // 4 格深色铸铁窗棂竖框与外框
  ctx.strokeStyle = '#181c20';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, W - 8, H - 8);
  ctx.lineWidth = 6;
  for (const fx of [W * 0.25, W * 0.5, W * 0.75]) {
    ctx.beginPath(); ctx.moveTo(fx, 0); ctx.lineTo(fx, H); ctx.stroke();
  }
  return toTex(c, { srgb: true });
}

/**
 * 程序化电影级夜街 IBL 环境贴图（替代默认灰白 RoomEnvironment）：
 * 顶部深蓝夜空 + 地平线暖琥珀街灯高光点 + 底部湿冷暗街面反射（0 KB 外部体积，0 fps 损耗）
 */
export function makeNightStreetEnv(renderer) {
  const W = 256, H = 128;
  const c = cv(W, H), ctx = c.getContext('2d');

  // 垂直天空-地平线-湿润路面渐变（保留深蓝夜色氛围，同时补充柔和的城市天光漫反射避免暗处死黑）
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.0, '#12203b');
  g.addColorStop(0.28, '#283f6b');
  g.addColorStop(0.46, '#4c628a');
  g.addColorStop(0.54, '#36435c');
  g.addColorStop(0.72, '#1c222e');
  g.addColorStop(1.0, '#0d1018');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // 地平线与上空错落分布的暖琥珀街灯与冷蓝月光高光块（驱动金属、玻璃、湿路面真实双色反光）
  const lights = [
    { x: 46,  y: 52, r: 24, col: 'rgba(255, 198, 128, 0.95)' },
    { x: 132, y: 48, r: 28, col: 'rgba(255, 185, 110, 0.9)' },
    { x: 214, y: 54, r: 22, col: 'rgba(175, 215, 255, 0.85)' },
    { x: 88,  y: 26, r: 30, col: 'rgba(130, 170, 240, 0.55)' },
    { x: 178, y: 24, r: 26, col: 'rgba(120, 165, 235, 0.5)' },
    // 地面水滩暖色倒影补光
    { x: 128, y: 92, r: 36, col: 'rgba(215, 155, 95, 0.28)' },
  ];
  for (const l of lights) {
    const rg = ctx.createRadialGradient(l.x, l.y, 1, l.x, l.y, l.r);
    rg.addColorStop(0, l.col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2); ctx.fill();
  }

  const eqTex = new THREE.CanvasTexture(c);
  eqTex.mapping = THREE.EquirectangularReflectionMapping;
  eqTex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(eqTex);
  pmrem.dispose();
  eqTex.dispose();
  return rt.texture;
}

/** 加载本地压缩好的 Poly Haven 1K WebP PBR 贴图组(Color + Normal + Roughness)，附带 ready Promise 供首屏就绪门控 */
export function loadPBRTextures(key, manager, aniso = 8) {
  const loader = new THREE.TextureLoader(manager);
  const promises = [];
  const load = (suffix, srgb) => {
    let resolveDone;
    promises.push(new Promise((res) => { resolveDone = res; }));
    const t = loader.load(
      `assets/pbr/${key}_${suffix}.webp`,
      () => resolveDone(),
      undefined,
      () => resolveDone(),
    );
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const map = load('diff', true);
  const normalMap = load('nor', false);
  const roughnessMap = load('rough', false);
  const ready = Promise.race([
    Promise.all(promises),
    new Promise((res) => setTimeout(res, 6000)),
  ]);
  return { map, normalMap, roughnessMap, ready };
}

/** 贴墙公交站同风格单块箭头路牌贴图（纯文字无图案，宽度与字号按字数自适应） */
export function makeBusStopArrowTexture(text, { isYear = false, variant = 0 } = {}) {
  const str = String(text || '').trim() || '视频作品';
  // 计算视觉字符宽度（中文按 1.0，英文/数字按 0.6）
  let units = 0;
  for (const ch of str) units += ch.charCodeAt(0) > 255 ? 1.0 : 0.6;
  const h = 168;
  const tip = Math.round(h * 0.42);
  const w = Math.round(Math.min(780, Math.max(460, units * 82 + tip + 120)));
  const fontSize = units > 6 ? 54 : (isYear ? 78 : 64);

  const bg = isYear ? '#1b3556' : (variant % 2 === 0 ? '#222830' : '#28313c');
  const fg = isYear ? '#f4f7fb' : '#eef2f7';
  const border = isYear ? 'rgba(235,242,250,0.82)' : 'rgba(220,230,242,0.62)';

  const c = cv(w, h), ctx = c.getContext('2d');
  const traceArrow = (inset = 0) => {
    const l = inset, t = inset, b = h - inset, r = w - tip - inset * 0.6, rx = w - inset * 1.1;
    ctx.beginPath();
    ctx.moveTo(l, t);
    ctx.lineTo(r, t);
    ctx.lineTo(rx, h / 2);
    ctx.lineTo(r, b);
    ctx.lineTo(l, b);
    ctx.closePath();
  };

  traceArrow(0);
  ctx.fillStyle = bg;
  ctx.fill();

  traceArrow(10);
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = isYear
    ? `700 ${fontSize}px "JetBrains Mono", "Alibaba PuHuiTi 3.0", monospace`
    : `700 ${fontSize}px "Alibaba PuHuiTi 3.0", "Microsoft YaHei", sans-serif`;
  ctx.fillText(str, (w - tip) * 0.52, h * 0.52, w - tip - 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return { tex, aspect: w / h };
}

/** 人行道公交候车区地面标线（带自然石板磨损感，克制不抢戏） */
export function makeBusStopGroundMarkingTexture() {
  const c = cv(1024, 256), ctx = c.getContext('2d');
  const r = rng(4041);
  ctx.clearRect(0, 0, 1024, 256);

  // 柔和暗黄/旧白虚线候车框
  ctx.strokeStyle = 'rgba(218, 192, 128, 0.56)';
  ctx.lineWidth = 8;
  ctx.setLineDash([34, 20]);
  ctx.strokeRect(24, 26, 976, 204);
  ctx.setLineDash([]);

  // 居中喷漆字样
  ctx.fillStyle = 'rgba(222, 202, 152, 0.46)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 44px "JetBrains Mono", "Alibaba PuHuiTi 3.0", sans-serif';
  ctx.fillText('BUS STOP  ·  候 车 区', 512, 128);

  // 模拟雨后人行道踩踏磨损斑点
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 + r() * 0.42})`;
    ctx.beginPath();
    ctx.arc(r() * 1024, r() * 256, 2 + r() * 11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
