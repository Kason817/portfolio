/**
 * 荣誉档案展示模块（关于 ABOUT 页第二屏）
 * 同时支持两种纯 CSS 3D 交互模式（零额外 WebGL 开销，60fps 流畅承载 20~40+ 张证书）：
 *  - Mode A（扇形翻阅 FAN DECK · 参考图 3）：3D 扇形卡叠，支持水平拖拽惯性翻阅、点击侧卡居中、点击主卡放大
 *  - Mode B（空间散落 SPATIAL ORBIT · 参考图 2）：滚轮驱动 3D 空间绽放 + 鼠标视差漫游 + 悬停扶正 + 点击放大
 */

export const DEFAULT_HONORS = [
  { id: 'h-01', title: '国家奖学金', level: '国家级', year: '2025', src: null },
  { id: 'h-02', title: '省级优秀毕业生', level: '省级', year: '2025', src: null },
  { id: 'h-03', title: '硕士研究生一等奖学金', level: '校级', year: '2025', src: null },
  { id: 'h-04', title: '全国大学生广告艺术大赛 · 国家一等奖', level: '国家级', year: '2024', src: null },
  { id: 'h-05', title: '中国好创意暨全国数字艺术设计大赛 · 国赛二等奖', level: '国家级', year: '2024', src: null },
  { id: 'h-06', title: '米兰设计周高校设计展 · 国家级二等奖', level: '国家级', year: '2024', src: null },
  { id: 'h-07', title: '未来设计师 NCDA 视觉传达 · 国家三等奖', level: '国家级', year: '2024', src: null },
  { id: 'h-08', title: '中国大学生计算机设计大赛 · 国家级三等奖', level: '国家级', year: '2023', src: null },
  { id: 'h-09', title: 'AIGC 创新设计挑战赛 · 最佳视觉表现奖', level: '国家级', year: '2025', src: null },
  { id: 'h-10', title: '大学生创新创业训练计划 · 国家级立项优秀', level: '国家级', year: '2024', src: null },
  { id: 'h-11', title: '省级工业与视觉设计大赛 · 一等奖', level: '省级', year: '2024', src: null },
  { id: 'h-12', title: '省级数字媒体创意大赛 · 一等奖', level: '省级', year: '2024', src: null },
  { id: 'h-13', title: '省级大学生艺术展演 · 平面设计一等奖', level: '省级', year: '2023', src: null },
  { id: 'h-14', title: '省级互联网+创新创业大赛 · 银奖', level: '省级', year: '2024', src: null },
  { id: 'h-15', title: '省级高校海报双年展 · 优秀作品奖', level: '省级', year: '2023', src: null },
  { id: 'h-16', title: '省级青年视觉设计竞赛 · 二等奖', level: '省级', year: '2023', src: null },
  { id: 'h-17', title: '省级交互与体验设计挑战赛 · 二等奖', level: '省级', year: '2025', src: null },
  { id: 'h-18', title: '本科优秀毕业设计（论文）荣誉证书', level: '校级', year: '2025', src: null },
  { id: 'h-19', title: '三好学生标兵 · 荣誉称号', level: '校级', year: '2024', src: null },
  { id: 'h-20', title: 'SIEMENS 研发部优秀实习设计师致谢函', level: '企业荣誉', year: '2026', src: null },
];

export function getHonorsList(profile) {
  if (Array.isArray(profile?.honors)) return profile.honors;
  return DEFAULT_HONORS;
}

// 缓存占位证书 Canvas DataURL，避免重复绘制
const certCache = new Map();

export function getHonorCardImage(item, idx = 0) {
  if (item.src) return item.src;
  const key = `${item.id || idx}|${item.title}|${item.level}|${item.year}`;
  if (certCache.has(key)) return certCache.get(key);

  const W = 540, H = 380;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  // 按荣誉级别匹配高级证书底色与烫金/银边
  const themes = {
    '国家级': { bg: '#f4efe4', border: '#a37b3b', ink: '#1a1714', accent: '#b53428', foil: '#c9a155' },
    '省级':   { bg: '#eceae4', border: '#546880', ink: '#161b22', accent: '#2a568a', foil: '#768ca6' },
    '校级':   { bg: '#181b22', border: '#8c7a5b', ink: '#ece6da', accent: '#c9a155', foil: '#a38d68' },
    '企业荣誉': { bg: '#101920', border: '#2e8b8c', ink: '#eef4f7', accent: '#36b5b0', foil: '#58b7b4' },
  };
  const th = themes[item.level] || themes[(idx % 2) ? '省级' : '国家级'];

  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, W, H);

  // 纸纹微噪与内框双线
  ctx.strokeStyle = th.border;
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.strokeRect(25, 25, W - 50, H - 50);
  ctx.globalAlpha = 1;

  // 四角几何装饰角标
  ctx.fillStyle = th.foil;
  for (const [x, y] of [[18, 18], [W - 24, 18], [18, H - 24], [W - 24, H - 24]]) {
    ctx.fillRect(x, y, 6, 6);
  }

  // 顶部英文抬头 + 编号
  ctx.fillStyle = th.foil;
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`CERTIFICATE OF HONOR  ·  NO.${String(idx + 1).padStart(2, '0')}`, W / 2, 62);

  // 级别徽章
  const lv = item.level || 'HONOR';
  ctx.fillStyle = th.accent;
  ctx.fillRect(W / 2 - 42, 80, 84, 24);
  ctx.fillStyle = '#fff';
  ctx.font = '600 12px "AlibabaPuHuiTi", "PingFang SC", sans-serif';
  ctx.fillText(lv, W / 2, 96);

  // 证书主标题（支持自动换行）
  ctx.fillStyle = th.ink;
  ctx.font = '800 24px "AlibabaPuHuiTi", "PingFang SC", sans-serif';
  const title = item.title || '荣誉证书';
  const lines = [];
  let cur = '';
  for (const ch of title) {
    if (ctx.measureText(cur + ch).width > W - 110 && cur) {
      lines.push(cur); cur = ch;
    } else { cur += ch; }
  }
  if (cur) lines.push(cur);
  const startY = lines.length > 1 ? 158 : 174;
  lines.slice(0, 3).forEach((ln, li) => ctx.fillText(ln, W / 2, startY + li * 34));

  // 分隔细线与获奖人信息
  ctx.strokeStyle = th.border;
  ctx.globalAlpha = 0.35;
  ctx.beginPath(); ctx.moveTo(110, 258); ctx.lineTo(W - 110, 258); ctx.stroke();
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = th.ink;
  ctx.font = '400 12px "AlibabaPuHuiTi", "PingFang SC", sans-serif';
  ctx.fillText('AWARDED TO  华柯麒 KASON', W / 2, 286);

  // 底部年份与印章圆章
  ctx.globalAlpha = 0.55;
  ctx.font = '600 12px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`YEAR / ${item.year || '2025'}`, 46, H - 44);
  ctx.textAlign = 'right';
  ctx.fillText('ARCHIVE PLACEHOLDER', W - 46, H - 44);
  ctx.globalAlpha = 1;

  // 右下印章圆纹
  ctx.save();
  ctx.translate(W - 86, H - 94);
  ctx.strokeStyle = th.accent;
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, 19, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = th.accent;
  ctx.font = '700 9px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('HONOR', 0, 3);
  ctx.restore();

  const url = c.toDataURL('image/jpeg', 0.86);
  certCache.set(key, url);
  return url;
}

/**
 * 渲染顶部全宽自动滚动荣誉条 HTML（置于「关于」页最顶端）
 */
export function renderHonorsMarqueeHTML(profile) {
  const list = getHonorsList(profile);
  if (!list.length) return '';
  const items = list.map((h) => `<span><i>★</i> ${esc(h.title)}<em>${esc(h.year || '')}</em></span>`).join('');
  return `
    <div class="honors-marquee about-top-marquee" aria-hidden="true">
      <div class="hm-track">${items}${items}</div>
    </div>`;
}

/**
 * 在「关于」页左下区挂载紧凑版 3D 扇形翻阅证书叠（方案 A · 参考图 3）
 */
export function mountCompactFanDeck(root, profile) {
  const list = getHonorsList(profile);
  if (!list.length) {
    root.innerHTML = '';
    return { dispose() {} };
  }

  let lightboxOpen = false;
  let lastManualTime = 0;
  let autoTimer = 0;
  const markManual = () => {
    lastManualTime = performance.now();
    autoTimer = 0;
  };

  const openCertLightbox = (startIdx) => {
    lightboxOpen = true;
    markManual();
    let idx = startIdx;
    const full = document.createElement('div');
    full.className = 'rfull clue-zoom';
    const renderZoom = () => {
      const it = list[idx];
      const src = getHonorCardImage(it, idx);
      full.innerHTML = `
        <button type="button" class="cz-nav cz-prev">←</button>
        <div class="cz-box">
          <img src="${src}" alt="${esc(it.title)}" />
          <span>${esc(it.level || 'HONOR')} · ${esc(it.title)} (${esc(it.year || '')}) — ${idx + 1} / ${list.length}</span>
        </div>
        <button type="button" class="cz-nav cz-next">→</button>`;
      full.querySelector('.cz-prev').onclick = (ev) => { ev.stopPropagation(); idx = (idx - 1 + list.length) % list.length; renderZoom(); };
      full.querySelector('.cz-next').onclick = (ev) => { ev.stopPropagation(); idx = (idx + 1) % list.length; renderZoom(); };
      full.querySelector('.cz-box').onclick = (ev) => ev.stopPropagation();
    };
    renderZoom();
    document.body.appendChild(full);
    full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' });
    const close = async () => {
      window.removeEventListener('keydown', onKey, true);
      await full.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished;
      full.remove();
      lightboxOpen = false;
      markManual();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
      if (ev.key === 'ArrowLeft') { ev.stopPropagation(); idx = (idx - 1 + list.length) % list.length; renderZoom(); }
      if (ev.key === 'ArrowRight') { ev.stopPropagation(); idx = (idx + 1) % list.length; renderZoom(); }
    };
    window.addEventListener('keydown', onKey, true);
    full.addEventListener('click', close);
  };

  root.innerHTML = `
    <div class="cfan-head">
      <span class="cfan-hint">左右拖拽翻阅 · 点击放大</span>
    </div>
    <div class="fan-viewport cfan-viewport" id="fanViewport">
      <div class="fan-deck" id="fanDeck">
        ${list.map((it, i) => `
          <figure class="h-card fan-card cfan-card" data-i="${i}">
            <img src="${getHonorCardImage(it, i)}" alt="${esc(it.title)}" draggable="false" loading="lazy" />
            <span class="hc-badge">${esc(it.level || '')}</span>
          </figure>`).join('')}
      </div>
    </div>
    <div class="fan-meta cfan-meta">
      <button type="button" class="h-nav cfan-nav" id="fanPrev" aria-label="上一张">←</button>
      <div class="fan-info cfan-info" id="fanInfo"></div>
      <button type="button" class="h-nav cfan-nav" id="fanNext" aria-label="下一张">→</button>
    </div>`;

  const vp = root.querySelector('#fanViewport');
  const cards = [...root.querySelectorAll('.fan-card')];
  const infoEl = root.querySelector('#fanInfo');

  const N = list.length;
  let target = 0;
  let cur = 0;
  let vel = 0;
  let dragging = false;
  let lastX = 0;
  let moved = 0;
  let lastNow = 0;
  let rafId = 0;
  let disposed = false;
  let lastShownIdx = -1;

  const wrapIdx = (v) => ((Math.round(v) % N) + N) % N;
  const circDelta = (i, pos) => {
    if (N <= 1) return 0;
    let d = ((i - pos) % N + N) % N;
    if (d > N / 2) d -= N;
    return d;
  };

  const updateInfo = (idx) => {
    if (idx === lastShownIdx) return;
    lastShownIdx = idx;
    const it = list[idx];
    infoEl.innerHTML = `
      <b>${esc(it.title)}</b>
      <em>${String(idx + 1).padStart(2, '0')} / ${String(N).padStart(2, '0')} · ${esc(it.level || '')} · ${esc(it.year || '')}</em>`;
  };

  const layout = () => {
    updateInfo(wrapIdx(cur));

    cards.forEach((card, i) => {
      const d = circDelta(i, cur);
      const ad = Math.abs(d);
      if (ad > 7.5) {
        card.style.opacity = '0';
        card.style.pointerEvents = 'none';
        return;
      }
      const sign = d < 0 ? -1 : d > 0 ? 1 : 0;
      const focus = Math.max(0, 1 - ad);

      // 适配左栏宽度的精致 3D 扇形展开曲线（支持首尾无缝循环）
      const x = sign * (focus > 0 ? Math.pow(ad, 0.85) * 66 : 66 + (ad - 1) * 20);
      const rotY = -sign * Math.min(76, ad < 1 ? ad * 58 : 58 + (ad - 1) * 2.5);
      const z = -Math.min(200, ad * 20) + focus * 46;
      const scale = 0.84 + focus * 0.2 - Math.min(0.14, Math.max(0, ad - 1) * 0.018);
      const op = ad > 6 ? Math.max(0, 1 - (ad - 6) / 1.5) : 1;

      card.style.opacity = op.toFixed(3);
      card.style.pointerEvents = op > 0.15 ? 'auto' : 'none';
      card.style.zIndex = String(100 - Math.round(ad * 8));
      card.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      card.classList.toggle('is-active', ad < 0.35);
    });
  };

  const AUTO_INTERVAL = 2.6; // 自动轮转每张停留秒数
  const IDLE_RESUME_MS = 5000; // 手动操作后 5 秒无交互恢复自动轮转

  const step = (now) => {
    if (disposed) return;
    const dt = Math.min(0.04, (now - (lastNow || now)) / 1000);
    lastNow = now;
    if (!dragging) {
      if (Math.abs(vel) > 0.04) {
        target += vel * dt;
        vel *= Math.exp(-5.5 * dt);
      } else {
        vel = 0;
        target = Math.round(target);
      }
      // 默认自动同方向循环轮转；若刚手动交互，5 秒内暂停自动转，5 秒无交互后恢复
      if (N > 1 && !lightboxOpen && !document.hidden) {
        const idleOk = lastManualTime === 0 || (now - lastManualTime >= IDLE_RESUME_MS);
        if (idleOk) {
          autoTimer += dt;
          if (autoTimer >= AUTO_INTERVAL) {
            autoTimer = 0;
            target = Math.round(target) + 1;
          }
        }
      }
    }
    cur += (target - cur) * Math.min(1, dt * 10);
    layout();
    rafId = requestAnimationFrame(step);
  };
  layout();
  rafId = requestAnimationFrame(step);

  const onDown = (e) => {
    markManual();
    dragging = true; moved = 0; lastX = e.clientX; vel = 0;
    vp.classList.add('dragging');
    vp.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    markManual();
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    moved += Math.abs(dx);
    const delta = -dx / 56;
    target += delta;
    vel = delta * 18;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    markManual();
    vp.classList.remove('dragging');
  };

  vp.addEventListener('pointerdown', onDown);
  vp.addEventListener('pointermove', onMove);
  vp.addEventListener('pointerup', onUp);
  vp.addEventListener('pointercancel', onUp);

  cards.forEach((card, i) => {
    card.addEventListener('click', () => {
      if (moved > 8) return;
      markManual();
      const d = circDelta(i, cur);
      if (Math.abs(d) < 0.4) {
        openCertLightbox(i);
      } else {
        vel = 0;
        target = Math.round(cur + d);
      }
    });
  });

  root.querySelector('#fanPrev').onclick = () => { markManual(); vel = 0; target = Math.round(target) - 1; };
  root.querySelector('#fanNext').onclick = () => { markManual(); vel = 0; target = Math.round(target) + 1; };

  return {
    dispose() {
      disposed = true;
      cancelAnimationFrame(rafId);
      vp.removeEventListener('pointerdown', onDown);
      vp.removeEventListener('pointermove', onMove);
      vp.removeEventListener('pointerup', onUp);
      vp.removeEventListener('pointercancel', onUp);
    },
  };
}

const MODE_KEY = 'portfolio_honors_mode';

/**
 * 挂载「荣誉档案」模块到关于页第二屏
 */
export function mountHonorsSection(root, profile, { scrollEl, onOpenZoom } = {}) {
  const list = getHonorsList(profile);
  if (!list.length) {
    root.innerHTML = '';
    return { dispose() {} };
  }

  let mode = localStorage.getItem(MODE_KEY) === 'orbit' ? 'orbit' : 'fan';
  const marqueeItems = list.map((h) => `<span><i>★</i> ${esc(h.title)}<em>${esc(h.year || '')}</em></span>`).join('');

  root.innerHTML = `
    <div class="honors-marquee" aria-hidden="true">
      <div class="hm-track">${marqueeItems}${marqueeItems}</div>
    </div>
    <div class="honors-head">
      <div class="honors-title">
        <h3>荣誉与奖项<i>HONORS · ${String(list.length).padStart(2, '0')} ITEMS</i></h3>
        <p class="honors-sub">支持两种交互视图对比体验 · 点击任意证书查看大图</p>
      </div>
      <div class="honors-switch" role="tablist" aria-label="荣誉展示视图切换">
        <button type="button" class="h-tab ${mode === 'fan' ? 'on' : ''}" data-mode="fan">方案 A · 扇形翻阅</button>
        <button type="button" class="h-tab ${mode === 'orbit' ? 'on' : ''}" data-mode="orbit">方案 B · 空间散落</button>
      </div>
    </div>
    <div class="honors-stage" id="honorsStage"></div>`;

  const stage = root.querySelector('#honorsStage');
  let activeDispose = null;

  const openCertLightbox = (startIdx) => {
    if (onOpenZoom) { onOpenZoom(list, startIdx); return; }
    let idx = startIdx;
    const full = document.createElement('div');
    full.className = 'rfull clue-zoom';
    const renderZoom = () => {
      const it = list[idx];
      const src = getHonorCardImage(it, idx);
      full.innerHTML = `
        <button type="button" class="cz-nav cz-prev">←</button>
        <div class="cz-box">
          <img src="${src}" alt="${esc(it.title)}" />
          <span>${esc(it.level || 'HONOR')} · ${esc(it.title)} (${esc(it.year || '')}) — ${idx + 1} / ${list.length}</span>
        </div>
        <button type="button" class="cz-nav cz-next">→</button>`;
      full.querySelector('.cz-prev').onclick = (ev) => { ev.stopPropagation(); idx = (idx - 1 + list.length) % list.length; renderZoom(); };
      full.querySelector('.cz-next').onclick = (ev) => { ev.stopPropagation(); idx = (idx + 1) % list.length; renderZoom(); };
      full.querySelector('.cz-box').onclick = (ev) => ev.stopPropagation();
    };
    renderZoom();
    document.body.appendChild(full);
    full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' });
    const close = async () => {
      window.removeEventListener('keydown', onKey, true);
      await full.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished;
      full.remove();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
      if (ev.key === 'ArrowLeft') { ev.stopPropagation(); idx = (idx - 1 + list.length) % list.length; renderZoom(); }
      if (ev.key === 'ArrowRight') { ev.stopPropagation(); idx = (idx + 1) % list.length; renderZoom(); }
    };
    window.addEventListener('keydown', onKey, true);
    full.addEventListener('click', close);
  };

  const mountMode = (nextMode) => {
    activeDispose?.();
    activeDispose = null;
    mode = nextMode;
    localStorage.setItem(MODE_KEY, mode);
    root.querySelectorAll('.h-tab').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (mode === 'fan') {
      activeDispose = mountFanDeck(stage, list, openCertLightbox);
    } else {
      activeDispose = mountSpatialOrbit(stage, list, scrollEl, openCertLightbox);
    }
  };

  root.querySelectorAll('.h-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.mode !== mode) mountMode(btn.dataset.mode);
    });
  });

  mountMode(mode);

  return {
    dispose() {
      activeDispose?.();
      activeDispose = null;
    },
  };
}

// =========================================================================
// 方案 A：3D 扇形翻阅卡叠（Fan Deck · 参考图 3）
// =========================================================================
function mountFanDeck(stage, list, onZoom) {
  stage.className = 'honors-stage mode-fan';
  stage.innerHTML = `
    <div class="fan-viewport" id="fanViewport">
      <div class="fan-deck" id="fanDeck">
        ${list.map((it, i) => `
          <figure class="h-card fan-card" data-i="${i}">
            <img src="${getHonorCardImage(it, i)}" alt="${esc(it.title)}" draggable="false" loading="lazy" />
            <span class="hc-badge">${esc(it.level || '')}</span>
          </figure>`).join('')}
      </div>
    </div>
    <div class="fan-meta">
      <button type="button" class="h-nav" id="fanPrev" aria-label="上一张">←</button>
      <div class="fan-info" id="fanInfo"></div>
      <button type="button" class="h-nav" id="fanNext" aria-label="下一张">→</button>
    </div>
    <div class="fan-tip">左右拖拽或点击两侧卡片翻阅 · 点击居中证书放大查看</div>`;

  const vp = stage.querySelector('#fanViewport');
  const cards = [...stage.querySelectorAll('.fan-card')];
  const infoEl = stage.querySelector('#fanInfo');

  let target = Math.floor(list.length / 2);
  let cur = target;
  let vel = 0;
  let dragging = false;
  let lastX = 0;
  let moved = 0;
  let lastNow = 0;
  let rafId = 0;
  let disposed = false;
  let lastShownIdx = -1;

  const clampTarget = (v) => Math.max(0, Math.min(list.length - 1, v));

  const updateInfo = (idx) => {
    if (idx === lastShownIdx) return;
    lastShownIdx = idx;
    const it = list[idx];
    infoEl.innerHTML = `
      <span class="fi-idx">${String(idx + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}</span>
      <b>${esc(it.title)}</b>
      <em>${esc(it.level || '')} · ${esc(it.year || '')}</em>`;
  };

  const layout = () => {
    const activeIdx = Math.round(cur);
    updateInfo(Math.max(0, Math.min(list.length - 1, activeIdx)));

    cards.forEach((card, i) => {
      const d = i - cur;
      const ad = Math.abs(d);
      // 超出 10 张外的卡片隐藏，保证 30~40+ 张证书依旧 60fps 流畅且扇形干净雕塑感强
      if (ad > 10.5) {
        card.style.opacity = '0';
        card.style.pointerEvents = 'none';
        return;
      }
      const sign = d < 0 ? -1 : d > 0 ? 1 : 0;
      const focus = Math.max(0, 1 - ad); // 1=正中，0=侧翼

      // 参考图 3 的紧凑书页/唱片扇形展开曲线：
      // 中心卡面向观众略微靠前，两侧卡紧邻展开、旋转至 ±62°~76° 形成极富张力的 3D 扇面
      const x = sign * (focus > 0 ? Math.pow(ad, 0.85) * 92 : 92 + (ad - 1) * 34);
      const rotY = -sign * Math.min(76, ad < 1 ? ad * 56 : 56 + (ad - 1) * 2.4);
      const z = -Math.min(260, ad * 22) + focus * 68;
      const scale = 0.86 + focus * 0.22 - Math.min(0.14, Math.max(0, ad - 1) * 0.015);
      const op = ad > 8.5 ? Math.max(0, 1 - (ad - 8.5) / 2) : 1;

      card.style.opacity = op.toFixed(3);
      card.style.pointerEvents = op > 0.15 ? 'auto' : 'none';
      card.style.zIndex = String(100 - Math.round(ad * 6));
      card.style.transform = `translate3d(${x.toFixed(1)}px, 0, ${z.toFixed(1)}px) rotateY(${rotY.toFixed(2)}deg) scale(${scale.toFixed(3)})`;
      card.classList.toggle('is-active', ad < 0.35);
    });
  };

  const step = (now) => {
    if (disposed) return;
    const dt = Math.min(0.04, (now - (lastNow || now)) / 1000);
    lastNow = now;
    if (!dragging) {
      if (Math.abs(vel) > 0.04) {
        target = clampTarget(target + vel * dt);
        vel *= Math.exp(-5.5 * dt);
      } else {
        vel = 0;
        target = Math.round(target);
      }
    }
    cur += (target - cur) * Math.min(1, dt * 11);
    layout();
    rafId = requestAnimationFrame(step);
  };
  layout();
  rafId = requestAnimationFrame(step);

  const onDown = (e) => {
    dragging = true; moved = 0; lastX = e.clientX; vel = 0;
    vp.classList.add('dragging');
    vp.setPointerCapture(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    moved += Math.abs(dx);
    const delta = -dx / 68;
    target = clampTarget(target + delta);
    vel = delta * 18;
  };
  const onUp = () => {
    if (!dragging) return;
    dragging = false;
    vp.classList.remove('dragging');
  };

  vp.addEventListener('pointerdown', onDown);
  vp.addEventListener('pointermove', onMove);
  vp.addEventListener('pointerup', onUp);
  vp.addEventListener('pointercancel', onUp);

  cards.forEach((card, i) => {
    card.addEventListener('click', () => {
      if (moved > 8) return;
      if (Math.abs(i - cur) < 0.4) {
        onZoom(i);
      } else {
        vel = 0;
        target = i;
      }
    });
  });

  stage.querySelector('#fanPrev').onclick = () => { vel = 0; target = clampTarget(Math.round(target) - 1); };
  stage.querySelector('#fanNext').onclick = () => { vel = 0; target = clampTarget(Math.round(target) + 1); };

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    vp.removeEventListener('pointerdown', onDown);
    vp.removeEventListener('pointermove', onMove);
    vp.removeEventListener('pointerup', onUp);
    vp.removeEventListener('pointercancel', onUp);
  };
}

// =========================================================================
// 方案 B：滚轮驱动 3D 空间散落卡片流（Spatial Orbit · 参考图 2）
// =========================================================================
function mountSpatialOrbit(stage, list, scrollEl, onZoom) {
  stage.className = 'honors-stage mode-orbit';
  stage.innerHTML = `
    <div class="orbit-viewport" id="orbitViewport">
      <div class="orbit-center-txt" aria-hidden="true">
        <span>HONORS &amp; AWARDS</span>
        <b>荣誉档案</b>
        <small>${String(list.length).padStart(2, '0')} CERTIFICATES</small>
      </div>
      <div class="orbit-cloud" id="orbitCloud">
        ${list.map((it, i) => `
          <figure class="h-card orbit-card" data-i="${i}">
            <img src="${getHonorCardImage(it, i)}" alt="${esc(it.title)}" draggable="false" loading="lazy" />
            <figcaption><span>${esc(it.level || '')}</span><b>${esc(it.title)}</b></figcaption>
          </figure>`).join('')}
      </div>
    </div>
    <div class="fan-tip">移动鼠标探索 3D 悬浮证书空间 · 悬停扶正预览 · 点击放大高清原图</div>`;

  const vp = stage.querySelector('#orbitViewport');
  const cards = [...stage.querySelectorAll('.orbit-card')];

  // 使用黄金角双环 3D 星座布局：避开正中央标题，20~40 张证书在 3D 空间错落有致不重叠拥挤
  const golden = Math.PI * (3 - Math.sqrt(5));
  const nodes = cards.map((el, i) => {
    const t = (i + 0.5) / list.length;
    const angle = i * golden * 1.65;
    // 半径控制在安全椭圆空间内：中心留出文字呼吸区，上下不碰容器边缘
    const ring = 0.48 + 0.52 * Math.sqrt(t);
    const rx = Math.cos(angle) * ring * 42; // 占视口宽度百分比 (-42% ~ +42%)
    const ry = Math.sin(angle) * ring * 34; // 占视口高度百分比 (-34% ~ +34%)
    const z = -180 + ((i * 73) % 320);      // 纵深 -180px ~ +140px
    const rotY = -rx * 0.48;
    const rotX = ry * 0.36;
    const rotZ = (((i * 29) % 19) - 9) * 1.5;
    const phase = i * 0.85;
    return { el, rx, ry, z, rotX, rotY, rotZ, phase, hovered: false };
  });

  let mx = 0, my = 0, smx = 0, smy = 0;
  let spread = 0.25; // 入场从中心向外绽放的进度（0.25 -> 1）
  let targetSpread = 1;
  let t = 0;
  let lastNow = 0;
  let rafId = 0;
  let disposed = false;

  const updateScrollSpread = () => {
    const r = vp.getBoundingClientRect();
    const vh = window.innerHeight || 800;
    // 元素进入视口下沿 -> 到达视口中部时，spread 从 0.32 平滑绽放到 1.0
    const progress = (vh - r.top) / (vh * 0.72);
    targetSpread = Math.max(0.32, Math.min(1, progress));
  };
  updateScrollSpread();

  const onScroll = () => updateScrollSpread();
  (scrollEl || window).addEventListener('scroll', onScroll, { passive: true });

  const onPointerMove = (e) => {
    const r = vp.getBoundingClientRect();
    mx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
    my = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
  };
  const onPointerLeave = () => { mx = 0; my = 0; };
  vp.addEventListener('pointermove', onPointerMove, { passive: true });
  vp.addEventListener('pointerleave', onPointerLeave);

  nodes.forEach((n, i) => {
    n.el.addEventListener('mouseenter', () => { n.hovered = true; n.el.classList.add('is-hover'); });
    n.el.addEventListener('mouseleave', () => { n.hovered = false; n.el.classList.remove('is-hover'); });
    n.el.addEventListener('click', () => onZoom(i));
  });

  const tick = (now) => {
    if (disposed) return;
    const dt = Math.min(0.04, (now - (lastNow || now)) / 1000);
    lastNow = now;
    t += dt;

    smx += (mx - smx) * Math.min(1, dt * 5.5);
    smy += (my - smy) * Math.min(1, dt * 5.5);
    spread += (targetSpread - spread) * Math.min(1, dt * 5);

    const W = vp.clientWidth || 1000;
    const H = vp.clientHeight || 560;

    for (const n of nodes) {
      const depthK = (n.z + 220) / 360; // 近景视差更大，远景更稳
      const driftX = Math.sin(t * 0.55 + n.phase) * 7;
      const driftY = Math.cos(t * 0.48 + n.phase * 1.2) * 7;
      const x = (n.rx / 100) * W * spread - smx * 46 * depthK + driftX;
      const y = (n.ry / 100) * H * spread - smy * 30 * depthK + driftY;

      if (n.hovered) {
        n.el.style.zIndex = '200';
        n.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 210px) rotateX(0deg) rotateY(0deg) rotateZ(0deg) scale(1.22)`;
      } else {
        const z = n.z * spread;
        const rY = n.rotY + smx * 12;
        const rX = n.rotX - smy * 9;
        n.el.style.zIndex = String(Math.round(80 + depthK * 60));
        n.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${rX.toFixed(1)}deg) rotateY(${rY.toFixed(1)}deg) rotateZ(${n.rotZ.toFixed(1)}deg)`;
      }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  return () => {
    disposed = true;
    cancelAnimationFrame(rafId);
    (scrollEl || window).removeEventListener('scroll', onScroll);
    vp.removeEventListener('pointermove', onPointerMove);
    vp.removeEventListener('pointerleave', onPointerLeave);
  };
}

const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
