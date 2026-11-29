import * as THREE from 'three';
import defaultWorks from '../data/works.json';
import defaultProfile from '../data/profile.json';
import { dbGet, dbSet } from './storage.js';
import { Stage } from './scene.js';
import { openPage, closePage, isPageOpen, refreshOpenPage, openViewer, closeViewer, isViewerOpen, viewerStep } from './pages.js';
import { AdminPanel } from './admin.js';

const $ = (s) => document.querySelector(s);
const clone = (o) => JSON.parse(JSON.stringify(o));

let worksData = clone(defaultWorks);
let profile = clone(defaultProfile);

// ---------------- 加载进度 ----------------
const manager = new THREE.LoadingManager();
manager.onProgress = (_, loaded, total) => {
  const p = Math.round((loaded / Math.max(total, 1)) * 100);
  $('#ldNum').textContent = String(p).padStart(2, '0');
  $('#ldBar').style.width = p + '%';
};

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('on'), 2000);
}

let stage, ui, admin;
let activeStarItem = null;

class UI {
  constructor() {
    this.timeline = $('#timeline');
    this.buildTimeline();
    this.cursor = $('#cursor');

    window.addEventListener('pointermove', (e) => {
      this.cursor.style.opacity = '1';
      this.cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    }, { passive: true });
    document.addEventListener('pointerleave', () => { this.cursor.style.opacity = '0'; });

    const loop = () => {
      this.updateTimeline();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);

    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest('a, button, li, .note, .card, .lanyard, .about-3d, .h-card, .h-tab, .h-nav, .about-scroll-cue, label, input, textarea');
      this.cursor.classList.toggle('link', !!t);
    });
  }

  buildTimeline() {
    const segs = stage.segs;
    this.timeline.innerHTML = segs.map((s, i) => `
      <div class="tl-seg" data-i="${i}" style="flex:${s.L}">
        <button type="button" class="tl-y">${s.label}</button>
        <div class="tl-line"><i></i></div>
      </div>`).join('');
    this.timeline.querySelectorAll('.tl-seg').forEach((seg, i) => seg.addEventListener('click', () => stage.jumpToSegment(i)));
    this.fills = [...this.timeline.querySelectorAll('.tl-line i')];
    this.tlSegs = [...this.timeline.querySelectorAll('.tl-seg')];
  }

  updateTimeline() {
    const info = stage?.progressInfo;
    if (!info || !this.fills) return;
    info.segs.forEach((s, i) => {
      if (!this.fills[i]) return;
      const k = Math.min(1, Math.max(0, (info.om - s.P) / s.L));
      this.fills[i].style.width = (k * 100).toFixed(2) + '%';
    });
  }

  setSegment(i, seg) {
    this.tlSegs?.forEach((s, k) => s.classList.toggle('on', k === i));
    const hl = $('#headline');
    hl.classList.add('swap');
    setTimeout(() => {
      // 左下角大字上方只要纯粹加粗的大号年份，删去辅助英文
      $('#hlYear').textContent = seg.isIntro ? '2024—2026' : seg.label;
      $('#hlText').innerHTML = seg.headline.map((l) => `<span>${l}</span>`).join('<br>');
      hl.classList.remove('swap');
    }, 240);
  }

  setHover(h) {
    const c = this.cursor, label = $('#cursorLabel');
    c.classList.toggle('poster', h?.type === 'poster');
    c.classList.toggle('char', h?.type === 'character');
    label.textContent = h?.type === 'poster' ? '查看 VIEW' : h?.type === 'character' ? '嗨 HI' : '';
  }

  setStarTip(item) {
    activeStarItem = item;
    const tip = $('#starTip');
    if (item) {
      // 画廊展签式极简高级提示框
      tip.innerHTML = `<div class="st-meta"><span>${item.year}</span><i>${item.category || '代表作'}</i></div><div class="st-title">${item.title}</div><div class="st-act">查看完整作品集 ↗</div>`;
      tip.classList.add('on');
    } else {
      tip.classList.remove('on');
    }
  }
}

const ctx = {
  get profile() { return profile; },
  toast,
  openViewer,
  getWorks: () => worksData.years.flatMap((y) => y.works.map((w) => ({
    ...w,
    year: y.year,
    src: (Array.isArray(w.posters) && w.posters[0]) || w.poster,
    posters: (Array.isArray(w.posters) && w.posters.length) ? w.posters : (w.poster ? [w.poster] : []),
  }))),
  onOpen: (name) => {
    stage.setPaused(true);
    stage.interactive = false;
    document.body.classList.toggle('blur-stage', name === 'resume' || name === 'contact');
  },
  onClose: () => {
    stage.setPaused(userPaused);
    stage.interactive = true;
    document.body.classList.remove('blur-stage');
  },
};

// ---------------- 事件 ----------------
let userPaused = false;
$('#pause').addEventListener('click', () => {
  userPaused = !userPaused;
  stage.setPaused(userPaused);
  $('#pause').classList.toggle('on', userPaused);
});

// 移动端支持 Fullscreen API 的浏览器显示极简全屏切换按钮（iOS/微信不支持时自动隐藏）
const fsBtn = $('#fsBtn');
const canFS = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const isTouchDevice = (navigator.maxTouchPoints || 0) > 0 || window.matchMedia('(pointer: coarse)').matches;
if (fsBtn && canFS && isTouchDevice) {
  fsBtn.hidden = false;
  fsBtn.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        await (document.exitFullscreen?.() || document.webkitExitFullscreen?.());
      } else {
        await (document.documentElement.requestFullscreen?.() || document.documentElement.webkitRequestFullscreen?.());
      }
    } catch {}
  });
  const syncFS = () => fsBtn.classList.toggle('on', !!(document.fullscreenElement || document.webkitFullscreenElement));
  document.addEventListener('fullscreenchange', syncFS);
  document.addEventListener('webkitfullscreenchange', syncFS);
}
document.querySelectorAll('#nav a').forEach((a) => a.addEventListener('click', (e) => {
  e.preventDefault();
  openPage(a.dataset.page, ctx);
}));
$('#brand').addEventListener('click', (e) => { e.preventDefault(); closeViewer(); closePage(ctx); });
$('#pageClose').addEventListener('click', (e) => { e.preventDefault(); closePage(ctx); });
$('#vClose').addEventListener('click', (e) => { e.preventDefault(); closeViewer(); });
$('#vPrev').addEventListener('click', (e) => { e.preventDefault(); viewerStep(-1); });
$('#vNext').addEventListener('click', (e) => { e.preventDefault(); viewerStep(1); });
$('#starTip').addEventListener('click', () => {
  if (activeStarItem) openViewer(activeStarItem, ctx.getWorks());
});

window.addEventListener('pointermove', (e) => stage?.setPointer(e.clientX, e.clientY), { passive: true });

// 手机端触控左右滑动控制街景前行/倒带（轻点依然触发点击海报或小人互动）
let touchStartX = 0, touchLastX = 0, touchMoved = 0, touchingStage = false, lastTouchTap = 0;
$('#stage').addEventListener('touchstart', (e) => {
  if (isPageOpen() || isViewerOpen() || admin?.open || e.touches.length !== 1) return;
  touchingStage = true;
  touchStartX = touchLastX = e.touches[0].clientX;
  touchMoved = 0;
}, { passive: true });
$('#stage').addEventListener('touchmove', (e) => {
  if (!touchingStage || e.touches.length !== 1) return;
  const x = e.touches[0].clientX;
  const dx = x - touchLastX;
  touchLastX = x;
  touchMoved += Math.abs(dx);
  if (touchMoved > 6) stage?.addBoost(-dx * 0.028);
}, { passive: true });
$('#stage').addEventListener('touchend', () => {
  if (touchingStage && touchMoved <= 10) lastTouchTap = performance.now();
  touchingStage = false;
}, { passive: true });

$('#stage').addEventListener('click', (e) => {
  if (touchMoved > 10) { touchMoved = 0; return; }
  if (!isPageOpen() && !isViewerOpen() && !admin?.open) {
    // 仅手机端轻点（touchend 后 500ms 内的合成 click）传入落点坐标即时检测；桌面端鼠标点击保持原逻辑
    if (performance.now() - lastTouchTap < 500) stage?.clickAt(e.clientX, e.clientY);
    else stage?.clickAt();
  }
});
window.addEventListener('wheel', (e) => {
  if (isPageOpen() || isViewerOpen() || admin?.open) return;
  stage?.addBoost(e.deltaY * 0.004);
}, { passive: true });

// 隐藏手机模拟预览模式（仅桌面端 Ctrl + Shift + M 呼出，页面零提示）
let mobSimEl = null;
function toggleMobilePreview() {
  if (window.self !== window.top) return; // 避免 iframe 内递归嵌套
  if (mobSimEl) {
    mobSimEl.remove();
    mobSimEl = null;
    document.body.classList.remove('mobsim-open');
    stage?.setPaused(userPaused);
    return;
  }
  document.body.classList.add('mobsim-open');
  stage?.setPaused(true);
  const el = document.createElement('div');
  el.id = 'mobSimModal';
  el.innerHTML = `
    <div class="ms-bar">
      <b>MOBILE PREVIEW</b>
      <div class="ms-presets">
        <button type="button" class="on" data-w="390" data-h="844">iPhone 竖屏 390×844</button>
        <button type="button" data-w="844" data-h="390">iPhone 横屏 844×390</button>
        <button type="button" data-w="375" data-h="667">小屏竖屏 375×667</button>
      </div>
      <button type="button" class="ms-close" id="msClose">退出预览 ESC ×</button>
    </div>
    <div class="ms-stage">
      <div class="ms-device" id="msDevice" style="width:390px;height:844px;">
        <iframe src="${location.href}" title="手机预览"></iframe>
      </div>
    </div>`;
  document.body.appendChild(el);
  mobSimEl = el;
  const dev = el.querySelector('#msDevice');
  const fitScale = () => {
    const w = parseFloat(dev.style.width), h = parseFloat(dev.style.height);
    const maxW = window.innerWidth - 48, maxH = window.innerHeight - 96;
    const s = Math.min(1, maxW / w, maxH / h);
    dev.style.transform = `scale(${s.toFixed(3)})`;
  };
  fitScale();
  const onResize = () => fitScale();
  window.addEventListener('resize', onResize);
  el.querySelectorAll('.ms-presets button').forEach((btn) => {
    btn.onclick = () => {
      el.querySelectorAll('.ms-presets button').forEach((b) => b.classList.toggle('on', b === btn));
      dev.style.width = btn.dataset.w + 'px';
      dev.style.height = btn.dataset.h + 'px';
      fitScale();
    };
  });
  const close = () => {
    window.removeEventListener('resize', onResize);
    if (mobSimEl) {
      mobSimEl.remove();
      mobSimEl = null;
      document.body.classList.remove('mobsim-open');
      stage?.setPaused(userPaused);
    }
  };
  el.querySelector('#msClose').onclick = close;
}

window.addEventListener('keydown', (e) => {
  // 隐藏全站管理面板快捷键：Ctrl + Shift + E
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'e') {
    e.preventDefault();
    admin?.toggle();
    return;
  }
  // 隐藏手机模拟预览模式快捷键：Ctrl + Shift + M
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    toggleMobilePreview();
    return;
  }
  if (mobSimEl) {
    if (e.key === 'Escape') toggleMobilePreview();
    return;
  }
  if (admin?.open) {
    if (e.key === 'Escape') admin.close();
    return;
  }
  if (e.key === 'Escape') { if (isViewerOpen()) closeViewer(); else if (isPageOpen()) closePage(ctx); }
  if (isViewerOpen()) { if (e.key === 'ArrowLeft') viewerStep(-1); if (e.key === 'ArrowRight') viewerStep(1); }
  if (e.key === ' ' && !isPageOpen() && !isViewerOpen()) { e.preventDefault(); $('#pause').click(); }
});

// ---------------- 启动：优先从 IndexedDB 恢复用户上传与修改 ----------------
(async () => {
  const savedWorks = await dbGet('worksData');
  const savedProfile = await dbGet('profile');
  if (savedWorks) worksData = savedWorks;
  if (savedProfile) profile = savedProfile;

  stage = new Stage({
    canvas: $('#stage'),
    data: worksData,
    manager,
    onSegmentChange: (i, seg) => ui?.setSegment(i, seg),
    onHover: (h) => ui?.setHover(h),
    onPosterClick: (it) => {
      const list = it.featured ? ctx.getWorks() : stage.segs.flatMap((s) => s.items);
      openViewer(it, list);
    },
    onStarPause: (it) => ui?.setStarTip(it),
  });

  await stage.init();
  ui = new UI();
  ui.setSegment(Math.max(0, stage.activeIndex), stage.segs[Math.max(0, stage.activeIndex)]);

  admin = new AdminPanel({
    root: $('#adminModal'),
    getState: () => ({ worksData, profile }),
    onSave: async ({ rebuildStage }) => {
      await dbSet('worksData', worksData);
      await dbSet('profile', profile);
      $('#brand b').textContent = profile.name || '华柯麒';
      if (rebuildStage) {
        await stage.reloadData(worksData);
        ui.buildTimeline();
        ui.setSegment(Math.max(0, stage.activeIndex), stage.segs[Math.max(0, stage.activeIndex)]);
      }
      refreshOpenPage(ctx);
    },
    onReset: async () => {
      worksData = clone(defaultWorks);
      profile = clone(defaultProfile);
      await stage.reloadData(worksData);
      ui.buildTimeline();
      ui.setSegment(0, stage.segs[0]);
      refreshOpenPage(ctx);
    },
    toast,
  });

  const ld = $('#loader');
  ld.classList.add('done');
  setTimeout(() => ld.remove(), 800);
  playCinemaSubtitles();
  window.__stage = stage;
})();

/** 无声电影字幕式一次性交互提醒：开场后依次淡入淡出 3 句，播完彻底消失 */
function playCinemaSubtitles() {
  const el = $('#subtitle');
  if (!el) return;
  // 仅真实手机设备或窄屏手机视口显示滑动提示，避免带触控屏的 Windows 笔记本被误判为手机
  const isMob = window.innerWidth <= 860 || /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent);
  const lines = isMob ? [
    '本作品集网站电脑端体验更佳',
    '手指左右滑动，可加速前行或时光倒带',
    '点击墙面海报，展开完整作品集档案',
    '点击小人互动，星标代表作前他会停步思考',
  ] : [
    '滚动鼠标滚轮，可加速前行或时光倒带',
    '点击墙面海报，展开完整作品集档案',
    '点击小人互动，星标代表作前他会停步思考',
  ];
  let idx = 0;
  const next = () => {
    if (idx >= lines.length) { el.remove(); return; }
    if (isPageOpen() || isViewerOpen()) { setTimeout(next, 1200); return; }
    el.textContent = lines[idx++];
    el.classList.add('on');
    setTimeout(() => {
      el.classList.remove('on');
      setTimeout(next, 650);
    }, 3000);
  };
  setTimeout(next, 1300);
}
