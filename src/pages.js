import { posterDataURL } from './textures.js';
import { mountIPShowcase } from './showcase.js';
import { renderHonorsMarqueeHTML, mountCompactFanDeck } from './honors.js';

const $ = (s) => document.querySelector(s);
export const itemSrc = (it) => it.src || it.poster || (it._ds ||= posterDataURL(it.seed || 1, it.shape));
const EASE = 'cubic-bezier(.77,0,.18,1)';

let current = null;
let raf = 0;
let pageCleanup = null;

function runPageCleanup() {
  cancelAnimationFrame(raf);
  raf = 0;
  if (pageCleanup) {
    try { pageCleanup(); } catch (e) { console.warn('[pages] cleanup error', e); }
    pageCleanup = null;
  }
}

export function isPageOpen() { return !!current; }

async function wipe(label, mid) {
  const w = $('#wipe');
  $('#wipeLabel').textContent = label;
  w.style.display = 'flex';
  await w.animate([{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration: 400, easing: EASE, fill: 'forwards' }).finished;
  await mid();
  await w.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 100% 0)' }], { duration: 400, easing: EASE, fill: 'forwards' }).finished;
  w.style.display = 'none';
}

const LABELS = { work: '作品 / WORK', about: '关于 / ABOUT', resume: '简历 / RESUME', contact: '联系 / CONTACT' };

export async function openPage(name, ctx) {
  if (current === name) return;
  const apply = async () => {
    runPageCleanup();
    const page = $('#page');
    $('#pageInner').innerHTML = '';
    page.className = 'open p-' + name;
    page.setAttribute('aria-hidden', 'false');
    current = name;
    ctx.onOpen?.(name);
    RENDER[name]($('#pageInner'), ctx);
    document.body.classList.add('page-open');
  };
  if (name === 'resume' || name === 'contact') await apply();
  else await wipe(LABELS[name] || name, apply);
}

export async function closePage(ctx) {
  if (!current) return;
  const isFloat = current === 'resume' || current === 'contact';
  const clear = async () => {
    runPageCleanup();
    const page = $('#page');
    page.className = '';
    page.setAttribute('aria-hidden', 'true');
    $('#pageInner').innerHTML = '';
    current = null;
    document.body.classList.remove('page-open');
    ctx.onClose?.();
  };
  if (isFloat) await clear();
  else await wipe('华柯麒 / 作品集', clear);
}

export function refreshOpenPage(ctx) {
  if (!current) return;
  runPageCleanup();
  $('#pageInner').innerHTML = '';
  RENDER[current]($('#pageInner'), ctx);
}

// ---------------- 作品 WORK（按 2026 / 2025 / 2024 年份分组归档） ----------------
function renderWork(root, ctx) {
  const raw = ctx.getWorks();
  // 按年份降序分组（2026 → 2025 → 2024）
  const yearMap = new Map();
  raw.forEach((w) => {
    const y = String(w.year || '其他');
    if (!yearMap.has(y)) yearMap.set(y, []);
    yearMap.get(y).push(w);
  });
  const groups = [...yearMap.entries()]
    .sort((a, b) => (Number(b[0]) || 0) - (Number(a[0]) || 0))
    .map(([year, items]) => ({ year, items }));

  const ordered = groups.flatMap((g) => g.items);
  const cats = ['全部', ...new Set(ordered.map((w) => w.category).filter(Boolean))];
  const catCount = (c) => (c === '全部' ? ordered.length : ordered.filter((w) => w.category === c).length);

  let flatIdx = 0;
  root.innerHTML = `
    <div class="work-head">
      <h2 class="pg-title">作品<i>WORK · ${String(ordered.length).padStart(2, '0')} ARCHIVES</i></h2>
      <div class="filters">${cats.map((c, i) => `
        <button type="button" data-cat="${c}" class="${i ? '' : 'on'}">
          <span>${c}</span><em>${String(catCount(c)).padStart(2, '0')}</em>
        </button>`).join('')}
      </div>
    </div>
    <div class="work-groups">${groups.map((g) => `
      <section class="work-group" data-year="${g.year}">
        <header class="wg-head">
          <span class="wg-year">${g.year}</span>
          <span class="wg-line"></span>
          <span class="wg-count" data-total="${g.items.length}">${String(g.items.length).padStart(2, '0')} WORKS</span>
        </header>
        <ul class="work-list">${g.items.map((w, localIdx) => {
          const idx = flatIdx++;
          const isVid = !!(w.isVideo || w.video);
          return `
            <li data-i="${idx}" data-cat="${w.category || ''}">
              <span class="n">${String(localIdx + 1).padStart(2, '0')}</span>
              <span class="t">${w.starred ? '<b class="star">★</b> ' : ''}${w.title}${isVid ? '<em class="vid-tag">视频</em>' : ''}</span>
              <span class="c">${w.category || ''}${isVid ? ' · VIDEO' : ''}${(w.pages && w.pages.length) ? ` · ${w.pages.length}P` : ''}</span>
              <span class="y">${g.year}</span>
            </li>`;
        }).join('')}</ul>
      </section>`).join('')}
    </div>
    <div class="work-preview"><img alt="" /></div>`;

  const prev = root.querySelector('.work-preview'), img = prev.querySelector('img');
  root.querySelectorAll('.work-list li').forEach((li) => {
    const it = ordered[+li.dataset.i];
    li.addEventListener('mouseenter', () => { img.src = itemSrc(it); prev.classList.add('on'); });
    li.addEventListener('mouseleave', () => prev.classList.remove('on'));
    li.addEventListener('click', () => ctx.openViewer(it, ordered));
  });
  root.addEventListener('mousemove', (e) => { prev.style.transform = `translate3d(${e.clientX + 28}px, ${e.clientY - 140}px, 0)`; });

  root.querySelectorAll('.filters button').forEach((btn) => btn.addEventListener('click', () => {
    const cat = btn.dataset.cat;
    root.querySelectorAll('.filters button').forEach((x) => x.classList.toggle('on', x === btn));
    root.querySelectorAll('.work-group').forEach((sec) => {
      let visible = 0;
      sec.querySelectorAll('.work-list li').forEach((li) => {
        const show = cat === '全部' || li.dataset.cat === cat;
        li.style.display = show ? '' : 'none';
        if (show) visible++;
      });
      sec.style.display = visible ? '' : 'none';
      const badge = sec.querySelector('.wg-count');
      if (badge) {
        const total = badge.dataset.total;
        badge.textContent = cat === '全部'
          ? `${String(total).padStart(2, '0')} WORKS`
          : `${String(visible).padStart(2, '0')} / ${String(total).padStart(2, '0')} WORKS`;
      }
    });
  }));
}

// ---------------- 关于 ABOUT（单屏融合布局：顶部荣誉跑马灯 + 左上 3D IP + 左下扇形证书叠 + 右侧个人档案） ----------------
function renderAbout(root, ctx) {
  const p = ctx.profile;
  root.innerHTML = `
    ${renderHonorsMarqueeHTML(p)}
    <div class="about">
      <div class="about-left">
        <div class="about-fig">
          <div class="about-3d" id="about3d">
            <div class="about-3d-glow" aria-hidden="true"></div>
            <div class="about-3d-hud">
              <span class="plate">IP · 柯麒</span>
              <span class="about-3d-hint" id="about3dHint"><i>↻</i> 360° 拖拽 · 点击挥手</span>
            </div>
          </div>
        </div>
        <div class="about-honors" id="aboutHonors"></div>
      </div>
      <div class="about-txt">
        <h2 class="pg-title">关于<i>ABOUT</i></h2>
        <h3>${p.name}<small>${p.role}</small></h3>
        <p class="lead">${p.intro}</p>
        <div class="cols">
          <div><h4>经历 TIMELINE</h4><ul class="tl">${p.timeline.map((t) => `<li><b>${t.when}</b><span>${t.what}</span></li>`).join('')}</ul></div>
          <div><h4>技能 SKILLS</h4><ul class="sk">${p.skills.map((s) => `<li>${s}</li>`).join('')}</ul></div>
        </div>
      </div>
    </div>`;

  const stageBox = root.querySelector('#about3d');
  const hint = root.querySelector('#about3dHint');
  const showcase = mountIPShowcase(stageBox, {
    onInteract: () => hint?.classList.add('faded'),
  });

  if (!showcase) {
    const fallback = document.createElement('img');
    fallback.src = 'assets/ip_cutout.png';
    fallback.alt = 'IP';
    stageBox.prepend(fallback);
    if (hint) hint.style.display = 'none';
    root.addEventListener('mousemove', (e) => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      fallback.style.transform = `perspective(900px) rotateY(${x * 16}deg) rotateX(${-y * 8}deg)`;
    });
  }

  const honorsCtrl = mountCompactFanDeck(root.querySelector('#aboutHonors'), p);

  pageCleanup = () => {
    showcase?.dispose();
    honorsCtrl?.dispose();
  };
}

// ---------------- 简历 RESUME ----------------
/** 逐级 2x 高质量下采样：防止超高 DPI 简历图在 3D 晃动小挂牌中被浏览器双线性采样吞掉细笔画 */
function buildCrispBadgeThumb(src, targetW = 1100) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (!img.naturalWidth || img.naturalWidth <= targetW * 1.35) {
        resolve(src);
        return;
      }
      let cur = img, cw = img.naturalWidth, ch = img.naturalHeight;
      while (cw * 0.5 > targetW) {
        const nw = Math.round(cw * 0.5), nh = Math.round(ch * 0.5);
        const c = document.createElement('canvas');
        c.width = nw; c.height = nh;
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(cur, 0, 0, nw, nh);
        cur = c; cw = nw; ch = nh;
      }
      const fw = targetW, fh = Math.round(ch * (targetW / cw));
      const out = document.createElement('canvas');
      out.width = fw; out.height = fh;
      const og = out.getContext('2d');
      og.imageSmoothingEnabled = true;
      og.imageSmoothingQuality = 'high';
      og.drawImage(cur, 0, 0, fw, fh);
      try {
        resolve(out.toDataURL('image/png'));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

function renderResume(root, ctx) {
  const p = ctx.profile;
  root.innerHTML = `
    <div class="resume-stage">
      <div class="lanyard" id="lanyard">
        <div class="strap"><span>HUA KEQI · PORTFOLIO</span></div>
        <div class="ring"></div>
        <div class="clip"><i></i></div>
        <div class="folder-wrap" id="fwrap">
          <div class="card" id="rcard">
            <div class="sleeve-gloss"></div>
            <div class="hole"></div>
            <div class="card-fb">
              <div class="fb-head">
                <div><b>${p.name}</b><span>${p.role}</span></div>
                <img class="fb-avatar" src="assets/ip_cutout.png" alt="" />
              </div>
              <div class="fb-sec"><em>PROFILE / 个人简介</em><p>${p.intro}</p></div>
              <div class="fb-sec"><em>EXPERIENCE / 经历</em>
                ${p.timeline.map((t) => `<div class="fb-row"><b>${t.when}</b><span>${t.what}</span></div>`).join('')}
              </div>
              <div class="fb-sec"><em>SKILLS / 专业技能</em>
                <div class="fb-tags">${p.skills.map((s) => `<i>${s}</i>`).join('')}</div>
              </div>
              <div class="fb-foot"><span>PORTFOLIO 2024—2026</span><span>RESUME SHEET</span></div>
            </div>
            ${p.resume?.image ? `<img class="resume-img" src="${p.resume.image}" alt="简历" onerror="this.remove()" draggable="false" />` : ''}
          </div>
        </div>
      </div>
      <div class="resume-cap">
        <span class="rc-left">简历 RESUME <em>— 拖动晃动 · 点击放大</em></span>
        <a href="${p.resume?.pdf || '#'}" download="华柯麒-简历.pdf">下载 PDF ↓</a>
      </div>
    </div>`;

  const lan = root.querySelector('#lanyard');
  const card = root.querySelector('#rcard');
  const rImg = root.querySelector('.resume-img');
  if (rImg && p.resume?.image) {
    rImg.dataset.hdSrc = p.resume.image;
    buildCrispBadgeThumb(p.resume.image, 1100).then((crisp) => {
      if (rImg.isConnected && crisp && crisp !== rImg.src) rImg.src = crisp;
    });
  }
  lan.animate([{ transform: 'translateY(-110%) rotate(-12deg)' }, { transform: 'translateY(0%) rotate(4deg)' }], { duration: 720, easing: 'cubic-bezier(.22,1,.36,1)' });

  let ang = 6, vel = -24, dragging = false, moved = 0, last = 0, tiltX = 0;
  const step = (now) => {
    const dt = Math.min(0.033, (now - (last || now)) / 1000); last = now;
    if (!dragging) { vel += (-22 * ang - 1.65 * vel) * dt; ang += vel * dt; tiltX += (0 - tiltX) * Math.min(1, dt * 6); }
    const settled = !dragging && Math.abs(ang) < 0.03 && Math.abs(vel) < 0.03 && Math.abs(tiltX) < 0.03;
    if (settled) {
      lan.style.transform = 'none';
      card.style.transform = 'translateX(-50%)';
    } else {
      lan.style.transform = `rotate(${ang.toFixed(3)}deg)`;
      card.style.transform = `translateX(-50%) perspective(1100px) rotateY(${(vel * 0.42).toFixed(2)}deg) rotateX(${tiltX.toFixed(2)}deg)`;
    }
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  const cx = () => lan.getBoundingClientRect().left;
  let lp = 0;
  lan.addEventListener('pointerdown', (e) => { dragging = true; moved = 0; lp = e.clientX; lan.setPointerCapture(e.pointerId); });
  lan.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    moved += Math.abs(e.clientX - lp); lp = e.clientX;
    const a = -Math.atan2(e.clientX - cx(), Math.max(70, e.clientY)) * 180 / Math.PI;
    vel = (a - ang) * 28; ang = Math.max(-38, Math.min(38, a));
    tiltX = ((e.clientY / innerHeight) - 0.5) * -14;
  });
  lan.addEventListener('pointerup', () => { dragging = false; if (moved < 6) zoomResume(card); });
}

function zoomResume(card) {
  const r = card.getBoundingClientRect();
  const full = document.createElement('div');
  full.className = 'rfull';
  const clone = card.cloneNode(true);
  clone.removeAttribute('id'); clone.classList.add('zoomed');
  const cloneImg = clone.querySelector('.resume-img');
  if (cloneImg?.dataset.hdSrc) cloneImg.src = cloneImg.dataset.hdSrc;
  full.appendChild(clone); document.body.appendChild(full);
  const H = Math.min(innerHeight * 0.9, innerWidth * 0.9 * 1.414), W = H / 1.414;
  Object.assign(clone.style, { position: 'fixed', transform: 'none', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, fill: 'forwards' });
  clone.animate([
    { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', transform: 'perspective(1200px) rotateY(-12deg) scale(0.98)' },
    { left: (innerWidth - W) / 2 + 'px', top: (innerHeight - H) / 2 + 'px', width: W + 'px', height: H + 'px', transform: 'none' },
  ], { duration: 560, easing: EASE, fill: 'forwards' });
  const close = async () => { window.removeEventListener('keydown', onKey, true); await full.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: 'forwards' }).finished; full.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  window.addEventListener('keydown', onKey, true);
  full.addEventListener('click', close);
}

// ---------------- 联系 CONTACT：自由高信息量 3D 软木线索板(9 张生活照+IP写真 + 底图纸品素材 + 错落联络载体) ----------------
const ALL_CLUE_GALLERY = [
  { src: 'assets/life_photos/life_exhibit.jpg', cap: 'EXHIBITION · LIFE' },
  { src: 'assets/ip_photos/ip_desk.jpg',        cap: 'STUDIO · IP' },
  { src: 'assets/life_photos/life_mirror.jpg',  cap: 'EYEWEAR · LIFE' },
  { src: 'assets/life_photos/life_temple.jpg',  cap: 'SUNLIGHT · LIFE' },
  { src: 'assets/ip_photos/ip_strip.jpg',       cap: '4-CUTS · IP' },
  { src: 'assets/ip_photos/ip_night.jpg',       cap: 'NIGHT WALK · IP' },
  { src: 'assets/life_photos/life_helmet.jpg',  cap: 'NIGHT RIDE · LIFE' },
  { src: 'assets/life_photos/life_street.jpg',  cap: 'STREET · LIFE' },
  { src: 'assets/ip_photos/ip_rain.jpg',        cap: 'RAINY DAY · IP' },
  { src: 'assets/ip_photos/ip_market.jpg',      cap: 'PRINT FAIR · IP' },
  { src: 'assets/ip_photos/ip_window.jpg',      cap: 'QUIET · IP' },
];

// 全部 11 张照片(5 张生活照 + 6 张 IP 写真)全部上板，右下空位也填满并带自然叠压
const BOARD_PHOTOS = [
  { gIdx: 0,  cls: 'cp-p1',  pin: 'silver', pid: 'p1' },  // 展览西装生活照
  { gIdx: 1,  cls: 'cp-p2',  pin: 'yellow', pid: 'p2' },  // 工作室 IP
  { gIdx: 2,  cls: 'cp-p3',  pin: 'blue',   pid: 'p3' },  // 眼镜店对镜拍
  { gIdx: 3,  cls: 'cp-p4',  pin: 'yellow', pid: 'p4' },  // 红发金殿生活照
  { gIdx: 4,  cls: 'cp-p5',  pin: 'blue',   pid: 'p5' },  // 人生四格 IP
  { gIdx: 5,  cls: 'cp-p6',  pin: 'silver', pid: 'p6' },  // 便利店夜行 IP
  { gIdx: 6,  cls: 'cp-p7',  pin: 'red',    pid: 'p7' },  // 机车头盔生活照
  { gIdx: 7,  cls: 'cp-p8',  pin: 'silver', pid: 'p8' },  // 街头夜拍生活照
  { gIdx: 8,  cls: 'cp-p9',  pin: 'yellow', pid: 'p9' },  // 雨天撑伞 IP
  { gIdx: 9,  cls: 'cp-p10', pin: 'red',    pid: 'p10' }, // 市集挑画报 IP(补右下/右中)
  { gIdx: 10, cls: 'cp-p11', pin: 'silver', pid: 'p11' }, // 窗边黑白发呆 IP(补右下空位)
];

// 清爽利落的红线走线(精准连图钉圆心，适当自然穿过画面、不杂乱交错，顺带把微信名片连到微信二维码)
const PIN_LINKS = [
  ['p1', 'c0'], ['c0', 'p9'], ['p9', 'c1'], ['c1', 'p4'], ['c1', 'qr'],
  ['c0', 'c2'], ['c2', 'c3'], ['c3', 'p10'],
  ['p2', 'c2'], ['p7', 'c3'], ['qr', 'p6'],
];

const CARD_THEMES = [
  { cls: 'cc-mail cf-0', pin: 'red',  badge: 'CONTACT · 01', stamp: 'DIRECT' },
  { cls: 'cc-wx   cf-1', pin: 'red',  badge: 'CONTACT · 02', stamp: 'ONLINE' },
  { cls: 'cc-xhs  cf-2', pin: 'red',  badge: 'CONTACT · 03', stamp: 'ACTIVE' },
  { cls: 'cc-be   cf-3', pin: 'blue', badge: 'CONTACT · 04', stamp: 'SOCIAL' },
];

function renderContact(root, ctx) {
  const p = ctx.profile;
  const contacts = p.contacts || [];

  root.innerHTML = `
    <div class="clue-stage" id="clueStage">
      <div class="clue-hanger"><div class="clue-wire"></div><div class="clue-nail"></div></div>
      <div class="clue-board" id="clueBoard">
        <div class="clue-cork"></div>
        <div class="clue-gloss"></div>
        <div class="clue-tag-top">CONTACT BOARD · 华柯麒 / 2024—2026</div>

        <!-- 底层氛围底图与纸品线索素材(城市地图剪报 / CMYK 色标条 / 手写胶带便签) -->
        <div class="cprop cprop-map" aria-hidden="true"><span>SHANGHAI / DESIGN ROUTE</span></div>
        <div class="cprop cprop-cmyk" aria-hidden="true"><i></i><i></i><i></i><i></i><em>CMYK · PRINT</em></div>
        <div class="cprop cprop-memo" aria-hidden="true"><b>OPEN FOR COLLAB</b><span>2024—2026 ARCHIVE</span></div>

        <!-- 动态计算图钉精确圆心的红线层 -->
        <svg class="clue-svg" id="clueSvg" aria-hidden="true"></svg>

        <!-- 9 张 IP + 生活照 -->
        ${BOARD_PHOTOS.map((bp) => {
          const ph = ALL_CLUE_GALLERY[bp.gIdx];
          return `
            <figure class="cphoto ${bp.cls}" data-gidx="${bp.gIdx}">
              <i class="pin ${bp.pin}" data-pid="${bp.pid}"></i>
              <img src="${ph.src}" alt="${ph.cap}" draggable="false" />
              <figcaption>${ph.cap}</figcaption>
            </figure>`;
        }).join('')}

        <!-- 右中红框位：微信二维码扫码卡片(点击可放大方便手机扫码) -->
        <figure class="cphoto cp-qr" id="clueQR">
          <i class="pin red" data-pid="qr"></i>
          <img src="assets/wechat_qr.jpg" alt="微信二维码" draggable="false" />
          <figcaption>SCAN · WECHAT</figcaption>
        </figure>

        <!-- 4 张自由错落、精巧醒目的设计师联络载体 -->
        ${contacts.slice(0, 4).map((c, i) => {
          const th = CARD_THEMES[i % CARD_THEMES.length];
          return `
            <a class="ccard ${th.cls}" href="#copy" data-v="${c.value}">
              <i class="pin ${th.pin}" data-pid="c${i}"></i>
              <div class="cc-top"><span class="cc-badge">${th.badge}</span><span class="cc-stamp">${th.stamp}</span></div>
              <div class="cc-label">${c.label}</div>
              <div class="cc-val">${c.value}</div>
              <div class="cc-foot"><span>COPY</span><em>复制 ↗</em></div>
            </a>`;
        }).join('')}
      </div>
      <div class="resume-cap">
        <span class="rc-left">联系 CONTACT <em>— 点击卡片复制联系方式 · 拖动晃动线索板 · 点击照片浏览相册(11张)</em></span>
        <span class="dim">CLUE BOARD / 2024—2026</span>
      </div>
    </div>`;

  const board = root.querySelector('#clueBoard');
  const stageEl = root.querySelector('#clueStage');
  const svg = root.querySelector('#clueSvg');

  // 实时计算等比缩放比例（保证手机竖屏/横屏下软木线索板与电脑端 1020×610 100% 同比例缩放，便签与照片不错位不拉伸）
  let boardScale = 1;
  const updateBoardScale = () => {
    const sw = stageEl.clientWidth || window.innerWidth;
    const sh = stageEl.clientHeight || window.innerHeight;
    const isShort = sh <= 520;
    const maxW = sw * (sw <= 640 ? 0.94 : 0.88);
    const maxH = sh * (isShort ? 0.72 : 0.75);
    boardScale = Math.min(1, maxW / 1020, maxH / 610);
  };
  updateBoardScale();

  // 实时测量每一颗图钉圆心相对于 board 的精确坐标（在原始 1020×610 坐标系下测量），绘制从图钉穿过的红线
  const drawStrings = () => {
    updateBoardScale();
    const prevT = board.style.transform;
    board.style.transform = 'none';
    const br = board.getBoundingClientRect();
    const pts = {};
    board.querySelectorAll('.pin[data-pid]').forEach((el) => {
      const r = el.getBoundingClientRect();
      pts[el.dataset.pid] = {
        x: r.left - br.left + r.width / 2,
        y: r.top - br.top + r.height / 2,
      };
    });
    board.style.transform = prevT;
    svg.setAttribute('viewBox', `0 0 ${br.width} ${br.height}`);
    svg.innerHTML = PIN_LINKS.map(([a, b]) => {
      const p1 = pts[a], p2 = pts[b];
      if (!p1 || !p2) return '';
      const mx = (p1.x + p2.x) / 2;
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const sag = Math.min(26, dist * 0.09);
      const my = (p1.y + p2.y) / 2 + sag;
      return `<path class="str-sh" d="M${p1.x.toFixed(1)},${p1.y.toFixed(1)} Q${mx.toFixed(1)},${(my + 4).toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}" />
              <path class="str-rd" d="M${p1.x.toFixed(1)},${p1.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}" />`;
    }).join('');
  };
  requestAnimationFrame(drawStrings);
  const onResize = () => drawStrings();
  window.addEventListener('resize', onResize);

  // 入场弹性摆动
  board.animate(
    [{ transform: `perspective(1300px) scale(${boardScale.toFixed(3)}) translateY(-16%) rotateX(12deg) rotateZ(-2.5deg)`, opacity: 0 },
     { transform: `perspective(1300px) scale(${boardScale.toFixed(3)}) translateY(0) rotateX(0deg) rotateZ(0deg)`, opacity: 1 }],
    { duration: 640, easing: 'cubic-bezier(.22,1,.36,1)' },
  );

  // 3D 弹簧物理晃动
  let rx = 0, ry = 0, rz = 0, vx = 0, vy = 0, vz = 0;
  let tx = 0, ty = 0, tz = 0;
  let dragging = false, sx = 0, sy = 0, last = 0;

  const step = (now) => {
    if (!board.isConnected) { window.removeEventListener('resize', onResize); return; }
    const dt = Math.min(0.033, (now - (last || now)) / 1000); last = now;
    if (!dragging) {
      vx += ((tx - rx) * 28 - vx * 5.2) * dt; rx += vx * dt;
      vy += ((ty - ry) * 28 - vy * 5.2) * dt; ry += vy * dt;
      vz += ((tz - rz) * 24 - vz * 4.2) * dt; rz += vz * dt;
    }
    board.style.transform = `perspective(1350px) scale(${boardScale.toFixed(4)}) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg)`;
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);

  stageEl.addEventListener('pointermove', (e) => {
    const nx = (e.clientX / innerWidth - 0.5) * 2;
    const ny = (e.clientY / innerHeight - 0.5) * 2;
    if (dragging) {
      const dx = (e.clientX - sx) / innerWidth;
      const dy = (e.clientY - sy) / innerHeight;
      ry = Math.max(-18, Math.min(18, dx * 48));
      rx = Math.max(-14, Math.min(14, -dy * 38));
      rz = Math.max(-8, Math.min(8, dx * 16));
      vx = vy = vz = 0;
    } else {
      ty = nx * 6.5;
      tx = -ny * 4.8;
      tz = nx * 0.7;
    }
  });
  stageEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('a, figure')) return;
    dragging = true; sx = e.clientX; sy = e.clientY;
    stageEl.setPointerCapture(e.pointerId);
  });
  stageEl.addEventListener('pointerup', () => { dragging = false; });

  // 点击联络卡片：绕图钉晃动 + 复制
  root.querySelectorAll('.ccard').forEach((n) => n.addEventListener('click', async (e) => {
    e.preventDefault();
    const v = n.dataset.v;
    try { await navigator.clipboard.writeText(v); } catch { const t = document.createElement('textarea'); t.value = v; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    n.animate([
      { transform: 'rotate(0deg) scale(1)' },
      { transform: 'rotate(-5deg) scale(1.05)' },
      { transform: 'rotate(3deg) scale(1.02)' },
      { transform: 'rotate(0deg) scale(1)' },
    ], { duration: 440, easing: 'ease-out' });
    ctx.toast('已复制联系方式：' + v);
  }));

  // 点击微信二维码：弹出清晰大号扫码窗
  const qrEl = root.querySelector('#clueQR');
  if (qrEl) {
    qrEl.addEventListener('click', () => {
      const full = document.createElement('div');
      full.className = 'rfull clue-zoom';
      full.innerHTML = `<div class="cz-box"><img src="assets/wechat_qr.jpg" alt="微信二维码" style="max-width:340px;max-height:340px;" /><span>微信扫一扫 · SCAN TO ADD WECHAT</span></div>`;
      document.body.appendChild(full);
      full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: 'forwards' });
      const close = async () => { window.removeEventListener('keydown', onKey, true); await full.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).finished; full.remove(); };
      const onKey = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } };
      window.addEventListener('keydown', onKey, true);
      full.addEventListener('click', close);
    });
  }

  // 点击照片：弹出高清相册(支持左右切换查看全部 11 张 IP + 生活照)
  root.querySelectorAll('.cphoto[data-gidx]').forEach((fig) => fig.addEventListener('click', () => {
    let idx = +fig.dataset.gidx;
    const full = document.createElement('div');
    full.className = 'rfull clue-zoom';
    const renderPhoto = () => {
      const ph = ALL_CLUE_GALLERY[idx];
      full.innerHTML = `
        <button type="button" class="cz-nav cz-prev">←</button>
        <div class="cz-box"><img src="${ph.src}" alt="${ph.cap}" /><span>${ph.cap} · ${idx + 1} / ${ALL_CLUE_GALLERY.length}</span></div>
        <button type="button" class="cz-nav cz-next">→</button>`;
      full.querySelector('.cz-prev').onclick = (ev) => { ev.stopPropagation(); idx = mod(idx - 1, ALL_CLUE_GALLERY.length); renderPhoto(); };
      full.querySelector('.cz-next').onclick = (ev) => { ev.stopPropagation(); idx = mod(idx + 1, ALL_CLUE_GALLERY.length); renderPhoto(); };
      full.querySelector('.cz-box').onclick = (ev) => ev.stopPropagation();
    };
    renderPhoto();
    document.body.appendChild(full);
    full.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
    const close = async () => {
      window.removeEventListener('keydown', onKey, true);
      await full.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished;
      full.remove();
    };
    const onKey = (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
      if (ev.key === 'ArrowLeft') { ev.stopPropagation(); idx = mod(idx - 1, ALL_CLUE_GALLERY.length); renderPhoto(); }
      if (ev.key === 'ArrowRight') { ev.stopPropagation(); idx = mod(idx + 1, ALL_CLUE_GALLERY.length); renderPhoto(); }
    };
    window.addEventListener('keydown', onKey, true);
    full.addEventListener('click', close);
  }));
}

const RENDER = { work: renderWork, about: renderAbout, resume: renderResume, contact: renderContact };

// ---------------- Behance 风格连续拼接作品集详情页 ----------------
let vList = [], vIndex = 0;

export function openViewer(item, list = []) {
  vList = list.length ? list : [item];
  vIndex = Math.max(0, vList.findIndex((x) => x === item || (x.id && x.id === item.id)));
  if (vIndex < 0) vIndex = 0;
  showViewer();
  const v = $('#viewer');
  v.scrollTop = 0;
  v.classList.add('open');
  v.setAttribute('aria-hidden', 'false');
}

function stopViewerVideos() {
  document.querySelectorAll('#vStream video').forEach((v) => {
    try { v.pause(); } catch {}
  });
}

function showViewer() {
  stopViewerVideos();
  const it = vList[vIndex];
  const isVid = !!(it.isVideo || it.video);
  const hasPages = !!(it.pages && it.pages.length);
  const hasPosters = !!(it.posters && it.posters.length);
  const pages = hasPages
    ? it.pages
    : (it.video ? (hasPosters ? it.posters : []) : (hasPosters ? it.posters : [itemSrc(it)]));
  $('#vYear').textContent = `${it.year || ''} ${it.category ? '/ ' + it.category : ''}${isVid ? ' · 视频' : ''} ${it.starred ? '· ★ 代表作' : ''}`;
  $('#vTitle').textContent = it.title || '';
  $('#vDesc').textContent = it.desc || '';
  // 顶部 16:9 高清有声视频播放器（如有视频）+ 下方 Behance 连续图文/分镜长图集
  const stream = $('#vStream');
  const videoBlock = it.video ? `
    <figure class="be-video-wrap">
      <video class="be-video" src="${it.video}" ${it.src || it.poster ? `poster="${it.src || it.poster}"` : ''} controls autoplay playsinline preload="metadata"></video>
    </figure>` : '';
  const sheetsHtml = pages.map((src, i) => `<figure class="be-sheet" title="点击放大查看高清细节"><img src="${src}" alt="${it.title || ''} - ${i + 1}" loading="lazy" /></figure>`).join('');
  stream.innerHTML = videoBlock + sheetsHtml;
  stream.querySelectorAll('.be-sheet img').forEach((imgEl) => {
    imgEl.addEventListener('click', () => openHDZoom(imgEl.src));
  });
  $('#viewer').scrollTop = 0;
}

/** 作品长图高清缩放查看器：桌面端滚轮缩放拖拽 + 手机端双指捏合缩放与单指拖拽 + 双击重置 */
function openHDZoom(src) {
  const isMob = window.innerWidth <= 800 || /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent);
  const lb = document.createElement('div');
  lb.className = 'hd-zoom';
  lb.innerHTML = `
    <div class="hd-bar">
      <span id="hdPct">100%</span>
      <button type="button" id="hdIn">放大 +</button>
      <button type="button" id="hdOut">缩小 −</button>
      <button type="button" id="hdFit">重置 1:1</button>
      <button type="button" id="hdClose">关闭 ×</button>
    </div>
    <div class="hd-stage" id="hdStage"><img src="${src}" alt="" draggable="false" /></div>
    <div class="hd-tip">${isMob ? '双指捏合缩放 · 单指拖拽细看文字 · 双击还原' : '滚轮缩放 · 按住拖拽细看文字 · 双击还原'}</div>`;
  document.body.appendChild(lb);

  const img = lb.querySelector('img');
  const stage = lb.querySelector('#hdStage');
  const pct = lb.querySelector('#hdPct');
  let scale = isMob ? 1.0 : 1.6, ox = 0, oy = 0;

  const apply = () => {
    img.style.transform = `translate3d(${ox}px, ${oy}px, 0) scale(${scale})`;
    pct.textContent = `${Math.round(scale * 100)}%`;
  };
  apply();

  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    scale = Math.min(5, Math.max(0.6, scale * factor));
    apply();
  }, { passive: false });

  // 支持桌面端单指拖拽 + 手机端双指捏合缩放与单指顺滑平移
  const pts = new Map();
  let pinchDist = 0, pinchScale = 1, lastSingleX = 0, lastSingleY = 0;

  stage.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.setPointerCapture(e.pointerId);
    if (pts.size === 1) {
      lastSingleX = e.clientX; lastSingleY = e.clientY;
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinchDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      pinchScale = scale;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      ox += e.clientX - lastSingleX;
      oy += e.clientY - lastSingleY;
      lastSingleX = e.clientX; lastSingleY = e.clientY;
      apply();
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      scale = Math.min(5, Math.max(0.6, pinchScale * (d / pinchDist)));
      apply();
    }
  });
  const endPt = (e) => {
    pts.delete(e.pointerId);
    if (pts.size === 1) {
      const [only] = [...pts.values()];
      lastSingleX = only.x; lastSingleY = only.y;
    }
  };
  stage.addEventListener('pointerup', endPt);
  stage.addEventListener('pointercancel', endPt);
  stage.addEventListener('dblclick', () => { scale = 1; ox = 0; oy = 0; apply(); });

  lb.querySelector('#hdIn').onclick = () => { scale = Math.min(5, scale * 1.25); apply(); };
  lb.querySelector('#hdOut').onclick = () => { scale = Math.max(0.6, scale / 1.25); apply(); };
  lb.querySelector('#hdFit').onclick = () => { scale = 1; ox = 0; oy = 0; apply(); };

  const close = () => { window.removeEventListener('keydown', onKey, true); lb.remove(); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  window.addEventListener('keydown', onKey, true);
  lb.querySelector('#hdClose').onclick = close;
}

export function viewerStep(d) { if (vList.length < 2) return; vIndex = mod(vIndex + d, vList.length); showViewer(); }
export function closeViewer() { stopViewerVideos(); $('#viewer').classList.remove('open'); $('#viewer').setAttribute('aria-hidden', 'true'); }
export function isViewerOpen() { return $('#viewer').classList.contains('open'); }
const mod = (a, n) => ((a % n) + n) % n;
