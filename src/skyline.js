import * as THREE from 'three';
import { CONFIG } from './config.js';

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/**
 * 绘制 2048×512 无缝水平循环的电影级 2.5D 远景天际线全景图
 * 每个年份一套独立视觉语言：
 *  0(总览): 深蓝都市天际线 + 稀疏暖白窗 + 悬垂电线
 *  1(2024): 校园蓝调黄昏 + 晚霞淡云 + 教学楼轮廓 + 暖黄窗格 + 屋顶水塔 + 远处树冠
 *  2(2025): 秋夜暖灯老街屋顶 + 暖橙窗光 + 远山雾气 + 电线杆剪影
 *  3(2026): 暗夜现代都市摩天楼 + 青/品红克制霓虹灯带 + 远景光晕
 */
function makeSkylineBackdropTexture(si) {
  const W = 2048, H = 512;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const r = rng(si * 1337 + 91);

  ctx.clearRect(0, 0, W, H);

  // 1) 柔和云层与大气光晕(水平无缝：在 x 和 x±W 处镜像绘制)
  const cloudColor = si === 1 ? 'rgba(218,186,214,0.16)' : si === 2 ? 'rgba(220,162,126,0.12)' : si === 3 ? 'rgba(42,118,148,0.11)' : 'rgba(130,160,210,0.12)';
  for (let i = 0; i < 18; i++) {
    const cx = r() * W, cy = 45 + r() * 170, rx = 140 + r() * 240, ry = 22 + r() * 44;
    for (const ox of [0, -W, W]) {
      const g = ctx.createRadialGradient(cx + ox, cy, 4, cx + ox, cy, rx);
      g.addColorStop(0, cloudColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(cx + ox, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // 2) 极远处微弱星光(暗夜与秋夜场景)
  if (si === 0 || si === 2 || si === 3) {
    for (let i = 0; i < 65; i++) {
      const x = r() * W, y = 16 + r() * 190, rad = 0.7 + r() * 1.3;
      ctx.fillStyle = `rgba(235,244,255,${0.18 + r() * 0.45})`;
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 3) 远景第二层(极淡雾化剪影楼群，拉出纵深)
  const farColor = si === 1 ? '#455486' : si === 2 ? '#342c3e' : si === 3 ? '#0e1e2b' : '#233150';
  ctx.fillStyle = farColor;
  let fx = 0;
  while (fx < W) {
    const bw = 70 + r() * 130;
    const bh = si === 3 ? (190 + r() * 210) : (130 + r() * 145);
    ctx.fillRect(fx, H - bh, bw, bh);
    // 偶尔加尖顶/屋脊/天线
    if (r() > 0.65) {
      ctx.fillRect(fx + bw * 0.48, H - bh - 34, 2, 34);
    }
    fx += bw + 10 + r() * 28;
  }

  // 4) 中景建筑群(带女儿墙压顶、精致十字/网格发光窗、水塔、电线杆与悬垂电线)
  const midColor = si === 1 ? '#364168' : si === 2 ? '#292230' : si === 3 ? '#0a1520' : '#1b263f';
  const rimColor = si === 1 ? 'rgba(175,190,235,0.22)' : si === 2 ? 'rgba(235,175,130,0.18)' : si === 3 ? 'rgba(95,195,235,0.18)' : 'rgba(140,175,220,0.18)';
  const winGlow1 = si === 3 ? '#5ad4ff' : '#ffd58a';
  const winGlow2 = si === 3 ? '#ff6ea8' : '#ffb866';

  const poles = [];
  let mx = 0;
  while (mx < W - 40) {
    const bw = 95 + r() * 155;
    const bh = si === 3 ? (160 + r() * 190) : (125 + r() * 130);
    const topY = H - bh;

    // 建筑主体 + 屋顶压顶微高光边
    ctx.fillStyle = midColor;
    ctx.fillRect(mx, topY, bw, bh);
    ctx.fillStyle = rimColor;
    ctx.fillRect(mx - 2, topY, bw + 4, 4);

    // 建筑立面竖向/横向微弱纹理线
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let ly = topY + 28; ly < H; ly += 28) ctx.fillRect(mx, ly, bw, 1);

    // 精致窗格(部分亮暖黄/冷青光 + 窗框十字格)
    const cols = Math.max(2, Math.floor((bw - 24) / 34));
    const rows = Math.max(2, Math.floor((bh - 30) / 36));
    for (let rr = 0; rr < rows; rr++) {
      for (let cc = 0; cc < cols; cc++) {
        const wx = mx + 16 + cc * 32;
        const wy = topY + 18 + rr * 34;
        if (wx + 18 > mx + bw - 10) continue;
        const lit = r() > (si === 3 ? 0.58 : 0.66);
        if (lit) {
          const col = (si === 3 && r() > 0.72) ? winGlow2 : winGlow1;
          ctx.fillStyle = col;
          ctx.globalAlpha = 0.72 + r() * 0.25;
          ctx.fillRect(wx, wy, 18, 22);
          // 十字窗框
          ctx.fillStyle = midColor;
          ctx.globalAlpha = 0.85;
          ctx.fillRect(wx + 8, wy, 2, 22);
          ctx.fillRect(wx, wy + 10, 18, 2);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = 'rgba(0,0,0,0.28)';
          ctx.fillRect(wx, wy, 18, 22);
        }
      }
    }

    // 2024 校园水塔 + 排气管
    if ((si === 1 || si === 0) && r() > 0.72) {
      const tx = mx + bw * 0.65;
      ctx.fillStyle = midColor;
      ctx.fillRect(tx - 16, topY - 46, 32, 30);
      ctx.fillRect(tx - 12, topY - 16, 3, 16);
      ctx.fillRect(tx + 9, topY - 16, 3, 16);
      ctx.fillStyle = rimColor;
      ctx.fillRect(tx - 17, topY - 48, 34, 3);
    }

    // 2026 暗夜克制霓虹细灯带
    if (si === 3 && r() > 0.68) {
      const nc = r() > 0.5 ? '#3dd9ff' : '#ff5fa0';
      ctx.fillStyle = nc;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(mx + 10, topY + 10, bw - 20, 3);
      ctx.globalAlpha = 1;
    }

    if (r() > 0.55) poles.push({ x: mx + bw + 8, y: H - 150 - r() * 45 });
    mx += bw + 18 + r() * 42;
  }

  // 5) 街区电线杆与自然下垂弧形电线(极具日系动画电影空气感！)
  ctx.strokeStyle = 'rgba(18,22,32,0.55)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < poles.length; i++) {
    const p1 = poles[i], p2 = poles[(i + 1) % poles.length];
    if (p2.x > p1.x && p2.x - p1.x < 460) {
      for (const dy of [0, 11]) {
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y + dy);
        ctx.quadraticCurveTo((p1.x + p2.x) / 2, Math.max(p1.y, p2.y) + dy + 28, p2.x, p2.y + dy);
        ctx.stroke();
      }
    }
  }

  // 底部柔和过渡雾气，与墙体顶部自然衔接
  const mist = ctx.createLinearGradient(0, H * 0.72, 0, H);
  mist.addColorStop(0, 'rgba(0,0,0,0)');
  mist.addColorStop(1, si === 1 ? 'rgba(56,74,125,0.65)' : si === 2 ? 'rgba(38,32,43,0.7)' : 'rgba(11,25,36,0.75)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, H * 0.72, W, H * 0.28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * 2.5D 电影级远景视差层 + 轻量微光尘/微雨丝空气感粒子(仅 75 个粒子，0 性能负担)
 */
export class AtmosphereLayer {
  constructor(scene) {
    this.scene = scene;
    this.planes = [];
    this.opacities = [1, 0, 0, 0];

    // 4 张无缝远景天际线画板，挂在墙后方 z = -6.8，随进度以 0.26× 慢速视差滚动并平滑 Crossfade
    const W = 28, H = 5.6;
    for (let si = 0; si < 4; si++) {
      const tex = makeSkylineBackdropTexture(si);
      tex.repeat.set(1.35, 1);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: si === 0 ? 1 : 0,
        depthWrite: false,
        fog: false,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
      mesh.position.set(0, CONFIG.wallH + 1.55, CONFIG.wallZ - 4.8);
      mesh.renderOrder = -2;
      scene.add(mesh);
      this.planes.push({ mesh, mat, tex });
    }

    // 极轻量空气粒子(75 颗：暖色飘浮微光尘 / 暗夜微雨丝，几乎 0 GPU 负载)
    this.pCount = 75;
    const pos = new Float32Array(this.pCount * 3);
    this.pMeta = [];
    for (let i = 0; i < this.pCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 16;
      pos[i * 3 + 1] = 0.2 + Math.random() * 4.5;
      pos[i * 3 + 2] = -1.6 + Math.random() * 3.2;
      this.pMeta.push({
        vy: 0.14 + Math.random() * 0.22,
        vx: -0.08 + Math.random() * 0.16,
        phase: Math.random() * Math.PI * 2,
      });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    // 柔光圆点贴图
    const pc = document.createElement('canvas');
    pc.width = 32; pc.height = 32;
    const pctx = pc.getContext('2d');
    const pg = pctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    pg.addColorStop(0, 'rgba(255,255,255,0.95)');
    pg.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    pg.addColorStop(1, 'rgba(255,255,255,0)');
    pctx.fillStyle = pg; pctx.fillRect(0, 0, 32, 32);

    this.pMat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(pc),
      color: '#ffe6c4',
      size: 0.085,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particles = new THREE.Points(geo, this.pMat);
    scene.add(this.particles);
  }

  update(dt, o, activeIdx, lampColor) {
    // 1) 2.5D 远景视差慢速滚动(0.26×) + 年份柔和 Crossfade
    const parallaxOffset = -o * 0.024;
    for (let i = 0; i < this.planes.length; i++) {
      const target = i === activeIdx ? 1 : 0;
      this.opacities[i] += (target - this.opacities[i]) * Math.min(1, dt * 1.8);
      const p = this.planes[i];
      p.mat.opacity = this.opacities[i];
      p.mesh.visible = this.opacities[i] > 0.01;
      p.tex.offset.x = parallaxOffset;
    }

    // 2) 更新空气微光尘 / 暗夜微雨丝(2026 段下落略快呈细雨感，其余段呈飘浮微光尘)
    const isRain = activeIdx === 3;
    this.pMat.color.copy(lampColor).lerp(new THREE.Color('#ffffff'), 0.45);
    this.pMat.opacity = isRain ? 0.34 : 0.42;
    const attr = this.particles.geometry.attributes.position;
    const now = performance.now() * 0.001;
    for (let i = 0; i < this.pCount; i++) {
      const m = this.pMeta[i];
      let x = attr.getX(i) + (isRain ? 0.45 : m.vx + Math.sin(now + m.phase) * 0.06) * dt;
      let y = attr.getY(i) - (isRain ? m.vy * 4.5 : m.vy * 0.35) * dt;
      if (y < 0.05) { y = 4.6; x = (Math.random() - 0.5) * 16; }
      if (x > 8.5) x = -8.5;
      if (x < -8.5) x = 8.5;
      attr.setXYZ(i, x, y, attr.getZ(i));
    }
    attr.needsUpdate = true;
  }
}
