import { compressImageFile, readFileAsDataURL, dbClear } from './storage.js';
import { DEFAULT_HONORS, getHonorCardImage } from './honors.js';

/**
 * 隐藏全站管理面板(Ctrl + Shift + E 呼出)
 * 支持：满印引入墙上传、作品增删改+星标+Behance 连续长图集上传排序、关于、简历、联系编辑，及 JSON 导入导出
 */
export class AdminPanel {
  constructor({ root, getState, onSave, onReset, toast }) {
    this.root = root;
    this.getState = getState;
    this.onSave = onSave;
    this.onReset = onReset;
    this.toast = toast;
    this.open = false;
    this.tab = 'works';
    this.selWork = null; // { yi, wi }
  }

  toggle() {
    this.open = !this.open;
    this.root.classList.toggle('open', this.open);
    this.root.setAttribute('aria-hidden', String(!this.open));
    document.body.classList.toggle('admin-open', this.open);
    if (this.open) this.render();
  }

  close() { if (this.open) this.toggle(); }

  render() {
    const { worksData, profile } = this.getState();
    const tabs = [
      ['intro', '满印海报墙'],
      ['works', '作品 & 长图集'],
      ['about', '关于 ABOUT'],
      ['honors', '荣誉 HONORS'],
      ['resume', '简历 RESUME'],
      ['contact', '联系 CONTACT'],
    ];
    this.root.innerHTML = `
      <div class="adm-box">
        <div class="adm-head">
          <div><b>STUDIO MANAGER</b><span>隐藏管理面板 · Ctrl+Shift+E 开关</span></div>
          <div class="adm-actions">
            <button type="button" id="admExport">导出备份 JSON</button>
            <label class="adm-btn">导入 JSON<input type="file" id="admImport" accept=".json" hidden /></label>
            <button type="button" id="admReset" class="danger">恢复默认</button>
            <button type="button" id="admClose" class="primary">完成并关闭</button>
          </div>
        </div>
        <div class="adm-tabs">${tabs.map(([k, l]) => `<button type="button" data-t="${k}" class="${this.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <div class="adm-body" id="admBody"></div>
      </div>`;

    this.root.querySelector('#admClose').onclick = () => this.close();
    this.root.querySelectorAll('.adm-tabs button').forEach((b) => {
      b.onclick = () => { this.tab = b.dataset.t; this.render(); };
    });
    this.root.querySelector('#admExport').onclick = () => this.exportJSON();
    this.root.querySelector('#admImport').onchange = (e) => this.importJSON(e.target.files[0]);
    this.root.querySelector('#admReset').onclick = async () => {
      if (!confirm('确定清除所有本地上传并恢复默认内容吗？')) return;
      await dbClear();
      await this.onReset();
      this.selWork = null;
      this.render();
      this.toast('已恢复初始默认数据');
    };

    const body = this.root.querySelector('#admBody');
    if (this.tab === 'intro') this.renderIntro(body, worksData);
    else if (this.tab === 'works') this.renderWorks(body, worksData);
    else if (this.tab === 'about') this.renderAbout(body, profile);
    else if (this.tab === 'honors') this.renderHonors(body, profile);
    else if (this.tab === 'resume') this.renderResume(body, profile);
    else if (this.tab === 'contact') this.renderContact(body, profile);
  }

  // ---- 1. 满印海报墙 ----
  renderIntro(body, worksData) {
    const list = worksData.introWall || (worksData.introWall = []);
    body.innerHTML = `
      <div class="adm-bar">
        <p>上传你的海报或展板图，它们会以<strong>满印拼贴</strong>形式铺满第一段引入墙。</p>
        <label class="adm-btn primary">+ 批量上传海报<input type="file" id="introUp" accept="image/*" multiple hidden /></label>
      </div>
      <div class="adm-grid">
        ${list.length ? list.map((it, i) => `
          <div class="adm-thumb">
            <img src="${it.src}" alt="" />
            <div class="adm-thumb-bar">
              <span>${it.title || '海报'}</span>
              <button type="button" data-del="${i}">删除</button>
            </div>
          </div>`).join('') : '<div class="adm-empty">暂无自定义满印海报（当前使用默认占位与作品封面自动填充）</div>'}
      </div>`;
    body.querySelector('#introUp').onchange = async (e) => {
      const files = [...e.target.files];
      for (const f of files) {
        const res = await compressImageFile(f, 1600, 0.85);
        list.push({ title: f.name.replace(/\.[^.]+$/, ''), src: res.dataUrl, category: '海报', desc: '' });
      }
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast(`已上传 ${files.length} 张满印海报`);
    };
    body.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        list.splice(+b.dataset.del, 1);
        await this.onSave({ rebuildStage: true });
        this.render();
      };
    });
  }

  // ---- 2. 作品管理 + 星标 + Behance 连续长图集 ----
  renderWorks(body, worksData) {
    if (!this.selWork && worksData.years[0]?.works[0]) this.selWork = { yi: 0, wi: 0 };
    const sel = this.selWork;
    const curW = sel ? worksData.years[sel.yi]?.works[sel.wi] : null;

    const curPosters = curW ? getWorkPosters(curW) : [];

    body.innerHTML = `
      <div class="adm-split">
        <div class="adm-side">
          ${worksData.years.map((y, yi) => `
            <div class="adm-yr">
              <div class="adm-yr-h"><b>${y.year}</b><button type="button" data-add="${yi}">+ 新增</button></div>
              ${y.works.map((w, wi) => {
                const pc = getWorkPosters(w).length;
                const isVid = !!(w.isVideo || w.video);
                return `
                <div class="adm-witem ${sel && sel.yi === yi && sel.wi === wi ? 'on' : ''}" data-yi="${yi}" data-wi="${wi}" draggable="true">
                  <div class="adm-witem-main">
                    <span>${w.starred ? '★ ' : ''}${isVid ? '🚌 ' : ''}${w.title}</span>
                    <em>${w.category || ''}${isVid ? ' · 视频' : (pc > 1 ? ` · ${pc}连板` : '')} · ${(w.pages || []).length}张</em>
                  </div>
                  <div class="adm-witem-ord">
                    <button type="button" data-wup="${yi}:${wi}" title="上移" ${wi === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" data-wdn="${yi}:${wi}" title="下移" ${wi === y.works.length - 1 ? 'disabled' : ''}>↓</button>
                  </div>
                </div>`;
              }).join('')}
            </div>`).join('')}
        </div>
        <div class="adm-form" id="admWForm">
          ${curW ? `
            <div class="adm-row2">
              <label>作品名称<input id="wTitle" value="${esc(curW.title)}" /></label>
              <label>作品分类<input id="wCat" value="${esc(curW.category || '')}" placeholder="品牌 / 海报 / 展板 / 交互 / 视频" /></label>
            </div>
            <label>项目简介<textarea id="wDesc" rows="2">${esc(curW.desc || '')}</textarea></label>
            <label class="adm-check">
              <input type="checkbox" id="wStar" ${curW.starred ? 'checked' : ''} />
              <span><b>★ 设为星标代表作</b>（小人走到墙上这幅作品前会自动停下，转身面向屏幕思考）</span>
            </label>
            <label class="adm-check adm-check-vid">
              <input type="checkbox" id="wIsVideo" ${(curW.isVideo || curW.video) ? 'checked' : ''} />
              <span><b>🚌 设为公交站视频作品</b>（在 3D 墙面自适应生成贴墙公交站，右侧播放视频，左侧可选自定义海报）</span>
            </label>
            ${(curW.isVideo || curW.video) ? `
            <div class="adm-sec">
              <div class="adm-sec-h">
                <b>右侧公交站广告屏视频（MP4 / WebM，建议 ≤ 15 MB）</b>
                <label class="adm-btn primary">+ 上传视频<input type="file" id="wVideoUp" accept="video/mp4,video/webm,video/*" hidden /></label>
              </div>
              ${curW.video ? `
                <div class="adm-vid-box">
                  <video src="${curW.video}" controls muted playsinline preload="metadata"></video>
                  <div class="adm-pctrl">
                    <span>${curW.video.startsWith('data:') ? '已上传本地视频（导出 JSON 可自动解包同步 GitHub）' : esc(curW.video)}</span>
                    <button type="button" id="wVideoDel">删</button>
                  </div>
                </div>` : '<div class="adm-hint">暂未上传视频（公交站右侧将显示默认暗色灯箱屏；上传 MP4 后即在 3D 街景中实时循环播放）</div>'}
              <label style="margin-top:8px;">或填写视频路径 / 外链（可选）<input id="wVideoUrl" value="${curW.video && !curW.video.startsWith('data:') ? esc(curW.video) : ''}" placeholder="例如 assets/works/xxx/video.mp4 或 https://..." /></label>
              <label style="margin-top:8px;">公交站箭头路牌标签（独立于作品分类，逗号分隔自动往下生成多块箭头牌）<input id="wBusTags" value="${esc(curW.busTags || '')}" placeholder="例如：视频作品，三维动画，概念短片（留空默认显示「视频作品」）" /></label>
            </div>` : ''}
            <div class="adm-sec">
              <div class="adm-sec-h">
                <b>${(curW.isVideo || curW.video)
                  ? '左侧公交站海报图（可选：不传时默认显示复古蓝白公交站牌，上传后完整替换成你的海报）'
                  : '墙面封面图 / 多连展板（可多选上传，按序紧挨贴在 3D 墙面，点击均进入本作品）'}</b>
                <label class="adm-btn primary">+ 上传封面图${(curW.isVideo || curW.video) ? '' : '（可多选）'}<input type="file" id="wCoverUp" accept="image/*" ${(curW.isVideo || curW.video) ? '' : 'multiple'} hidden /></label>
              </div>
              <div class="adm-pages">
                ${curPosters.length ? curPosters.map((src, ci) => `
                  <div class="adm-pitem">
                    <img src="${src}" alt="" />
                    <div class="adm-pctrl">
                      <span>${(curW.isVideo || curW.video) ? '左侧海报' : (ci === 0 ? '展板 #1 (主)' : `展板 #${ci + 1}`)}</span>
                      <button type="button" data-cup="${ci}">↑</button>
                      <button type="button" data-cdn="${ci}">↓</button>
                      <button type="button" data-cdel="${ci}">删</button>
                    </div>
                  </div>`).join('') : `<div class="adm-hint">${(curW.isVideo || curW.video)
                    ? '未上传左侧海报（3D 公交站左侧将显示默认复古蓝白「作品集站」站牌）'
                    : '未上传墙面封面（墙面显示占位海报；支持一次选择 2~3 张连板展板）'}</div>`}
              </div>
            </div>
            <div class="adm-sec">
              <div class="adm-sec-h">
                <b>Behance 连续作品集长图（推荐 4–8 张，按顺序无缝拼接）</b>
                <label class="adm-btn primary">+ 批量上传长图<input type="file" id="wPagesUp" accept="image/*" multiple hidden /></label>
              </div>
              <div class="adm-pages">
                ${(curW.pages || []).length ? curW.pages.map((src, pi) => `
                  <div class="adm-pitem">
                    <img src="${src}" alt="" />
                    <div class="adm-pctrl">
                      <span>#${pi + 1}</span>
                      <button type="button" data-up="${pi}">↑</button>
                      <button type="button" data-dn="${pi}">↓</button>
                      <button type="button" data-pdel="${pi}">删</button>
                    </div>
                  </div>`).join('') : '<div class="adm-hint">暂未上传详情页长图（打开作品时将仅展示封面）</div>'}
              </div>
            </div>
            <div class="adm-foot-row">
              <button type="button" id="wSave" class="primary">保存此作品并刷新墙面</button>
              <button type="button" id="wDel" class="danger">删除作品</button>
            </div>
          ` : '<div class="adm-empty">请在左侧选择或新增一件作品</div>'}
        </div>
      </div>`;

    const moveWork = async (yi, fromWi, toWi) => {
      const list = worksData.years[yi]?.works;
      if (!list || fromWi === toWi || toWi < 0 || toWi >= list.length) return;
      const [moved] = list.splice(fromWi, 1);
      list.splice(toWi, 0, moved);
      if (this.selWork && this.selWork.yi === yi) {
        if (this.selWork.wi === fromWi) this.selWork.wi = toWi;
        else if (fromWi < this.selWork.wi && toWi >= this.selWork.wi) this.selWork.wi--;
        else if (fromWi > this.selWork.wi && toWi <= this.selWork.wi) this.selWork.wi++;
      }
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast('作品展示顺序已更新并同步到 3D 墙面');
    };

    let dragInfo = null;
    body.querySelectorAll('.adm-witem').forEach((el) => {
      const yi = +el.dataset.yi, wi = +el.dataset.wi;
      el.onclick = () => { this.selWork = { yi, wi }; this.render(); };
      el.addEventListener('dragstart', (e) => {
        dragInfo = { yi, wi };
        el.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => {
        el.classList.remove('dragging');
        body.querySelectorAll('.adm-witem.drag-over').forEach((x) => x.classList.remove('drag-over'));
        dragInfo = null;
      });
      el.addEventListener('dragover', (e) => {
        if (!dragInfo || dragInfo.yi !== yi || dragInfo.wi === wi) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        el.classList.add('drag-over');
      });
      el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
      el.addEventListener('drop', (e) => {
        e.preventDefault();
        el.classList.remove('drag-over');
        if (!dragInfo || dragInfo.yi !== yi || dragInfo.wi === wi) return;
        moveWork(yi, dragInfo.wi, wi);
      });
    });
    body.querySelectorAll('[data-wup]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const [yi, wi] = b.dataset.wup.split(':').map(Number);
        moveWork(yi, wi, wi - 1);
      };
    });
    body.querySelectorAll('[data-wdn]').forEach((b) => {
      b.onclick = (e) => {
        e.stopPropagation();
        const [yi, wi] = b.dataset.wdn.split(':').map(Number);
        moveWork(yi, wi, wi + 1);
      };
    });
    body.querySelectorAll('[data-add]').forEach((btn) => {
      btn.onclick = async () => {
        const yi = +btn.dataset.add;
        const y = worksData.years[yi];
        y.works.push({ id: `${y.year}-${Date.now().toString(36)}`, title: `${y.year} 新作品`, category: '平面', desc: '', poster: null, starred: false, pages: [] });
        this.selWork = { yi, wi: y.works.length - 1 };
        await this.onSave({ rebuildStage: true });
        this.render();
      };
    });

    if (!curW) return;
    body.querySelector('#wIsVideo').onchange = async (e) => {
      curW.isVideo = e.target.checked;
      if (!curW.isVideo) delete curW.video;
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast(curW.isVideo ? '已切换为公交站视频作品（3D 墙面已生成公交站）' : '已切回普通海报作品');
    };
    const vidUp = body.querySelector('#wVideoUp');
    if (vidUp) {
      vidUp.onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const sizeMB = f.size / (1024 * 1024);
        if (sizeMB > 22 && !confirm(`该视频大小为 ${sizeMB.toFixed(1)} MB（超过 Cloudflare 25MB 单文件上限且导出 JSON 较大），确定仍要本地上传吗？`)) return;
        this.toast('正在读取视频，请稍候…');
        const dataUrl = await readFileAsDataURL(f);
        curW.isVideo = true;
        curW.video = dataUrl;
        await this.onSave({ rebuildStage: true });
        this.render();
        this.toast(`视频已上传（${sizeMB.toFixed(1)} MB）并同步到公交站大屏`);
      };
    }
    const vidDel = body.querySelector('#wVideoDel');
    if (vidDel) {
      vidDel.onclick = async () => {
        delete curW.video;
        await this.onSave({ rebuildStage: true });
        this.render();
        this.toast('已移除视频');
      };
    }
    body.querySelector('#wSave').onclick = async () => {
      curW.title = body.querySelector('#wTitle').value.trim() || '未命名作品';
      curW.category = body.querySelector('#wCat').value.trim();
      curW.desc = body.querySelector('#wDesc').value.trim();
      curW.starred = body.querySelector('#wStar').checked;
      curW.isVideo = body.querySelector('#wIsVideo').checked;
      const vUrlEl = body.querySelector('#wVideoUrl');
      if (vUrlEl) {
        const vUrl = vUrlEl.value.trim();
        if (vUrl) curW.video = vUrl;
      }
      const bTagsEl = body.querySelector('#wBusTags');
      if (bTagsEl) {
        curW.busTags = bTagsEl.value.trim();
      }
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast('作品已保存并同步到 3D 墙面');
    };
    body.querySelector('#wDel').onclick = async () => {
      if (!confirm(`确定删除「${curW.title}」吗？`)) return;
      worksData.years[sel.yi].works.splice(sel.wi, 1);
      this.selWork = null;
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast('作品已删除');
    };
    const syncPosters = (arr) => {
      curW.posters = arr;
      curW.poster = arr[0] || null;
    };
    body.querySelector('#wCoverUp').onchange = async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      const isVid = !!(curW.isVideo || curW.video);
      const arr = isVid ? [] : getWorkPosters(curW).slice();
      for (const f of files) {
        // 3D 墙面封面图轻压至 2048px (92% 质量)，清晰且不爆显存
        const res = await compressImageFile(f, 2048, 0.92);
        arr.push(res.dataUrl);
        if (isVid) break;
      }
      syncPosters(arr);
      await this.onSave({ rebuildStage: true });
      this.render();
      this.toast(isVid ? '公交站左侧海报已更新并同步上墙' : (files.length > 1 ? `已添加 ${files.length} 张连板封面并按序上墙` : '墙面封面图已添加并同步上墙'));
    };
    body.querySelectorAll('[data-cup]').forEach((b) => b.onclick = async () => {
      const i = +b.dataset.cup; if (i <= 0) return;
      const arr = getWorkPosters(curW).slice();
      [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      syncPosters(arr);
      await this.onSave({ rebuildStage: true }); this.render();
    });
    body.querySelectorAll('[data-cdn]').forEach((b) => b.onclick = async () => {
      const arr = getWorkPosters(curW).slice();
      const i = +b.dataset.cdn; if (i >= arr.length - 1) return;
      [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      syncPosters(arr);
      await this.onSave({ rebuildStage: true }); this.render();
    });
    body.querySelectorAll('[data-cdel]').forEach((b) => b.onclick = async () => {
      const arr = getWorkPosters(curW).slice();
      arr.splice(+b.dataset.cdel, 1);
      syncPosters(arr);
      await this.onSave({ rebuildStage: true }); this.render();
    });

    body.querySelector('#wPagesUp').onchange = async (e) => {
      const files = [...e.target.files];
      curW.pages ||= [];
      for (const f of files) {
        // Behance 详情页长图 100% 原图无损保存，绝不缩图模糊小字！
        const dataUrl = await readFileAsDataURL(f);
        curW.pages.push(dataUrl);
      }
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast(`已原图无损添加 ${files.length} 张连续作品集长图`);
    };
    body.querySelectorAll('[data-up]').forEach((b) => b.onclick = async () => {
      const i = +b.dataset.up; if (i <= 0) return;
      [curW.pages[i - 1], curW.pages[i]] = [curW.pages[i], curW.pages[i - 1]];
      await this.onSave({ rebuildStage: false }); this.render();
    });
    body.querySelectorAll('[data-dn]').forEach((b) => b.onclick = async () => {
      const i = +b.dataset.dn; if (i >= curW.pages.length - 1) return;
      [curW.pages[i + 1], curW.pages[i]] = [curW.pages[i], curW.pages[i + 1]];
      await this.onSave({ rebuildStage: false }); this.render();
    });
    body.querySelectorAll('[data-pdel]').forEach((b) => b.onclick = async () => {
      curW.pages.splice(+b.dataset.pdel, 1);
      await this.onSave({ rebuildStage: false }); this.render();
    });
  }

  // ---- 3. 关于 ABOUT ----
  renderAbout(body, profile) {
    const tlText = (profile.timeline || []).map((t) => `${t.when} | ${t.what}`).join('\n');
    body.innerHTML = `
      <div class="adm-form single">
        <div class="adm-row2">
          <label>姓名<input id="pName" value="${esc(profile.name)}" /></label>
          <label>头衔 / 方向<input id="pRole" value="${esc(profile.role)}" /></label>
        </div>
        <label>个人简介<textarea id="pIntro" rows="3">${esc(profile.intro)}</textarea></label>
        <label>经历时间线（每行一条，格式：年份 | 内容）<textarea id="pTL" rows="4">${esc(tlText)}</textarea></label>
        <label>技能标签（用中文或英文逗号隔开）<input id="pSk" value="${esc((profile.skills || []).join('，'))}" /></label>
        <button type="button" id="pSave" class="primary">保存关于页信息</button>
      </div>`;
    body.querySelector('#pSave').onclick = async () => {
      profile.name = body.querySelector('#pName').value.trim();
      profile.role = body.querySelector('#pRole').value.trim();
      profile.intro = body.querySelector('#pIntro').value.trim();
      profile.timeline = body.querySelector('#pTL').value.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
        const [when, ...rest] = l.split('|');
        return { when: (when || '').trim(), what: rest.join('|').trim() };
      });
      profile.skills = body.querySelector('#pSk').value.split(/[，,]/).map((s) => s.trim()).filter(Boolean);
      await this.onSave({ rebuildStage: false });
      this.toast('关于页信息已保存');
    };
  }

  // ---- 3.5 荣誉 HONORS（批量上传证书、编辑名称/级别/年份、删除与清空占位） ----
  renderHonors(body, profile) {
    if (!Array.isArray(profile.honors)) {
      profile.honors = DEFAULT_HONORS.map((x) => ({ ...x }));
    }
    const list = profile.honors;
    body.innerHTML = `
      <div class="adm-bar">
        <p>共 <strong>${list.length}</strong> 项荣誉证书（展示在「关于」页顶部滚动荣誉条与左下 3D 扇形证书叠中）。</p>
        <div class="adm-actions">
          <label class="adm-btn primary">+ 批量上传证书<input type="file" id="honUp" accept="image/*" multiple hidden /></label>
          <button type="button" id="honAddText">+ 新增文字项</button>
          <button type="button" id="honClearPh" class="danger">清空占位项</button>
        </div>
      </div>
      <div class="adm-grid">
        ${list.length ? list.map((it, i) => `
          <div class="adm-thumb adm-hthumb" data-hi="${i}" draggable="true">
            <span class="adm-hidx">#${String(i + 1).padStart(2, '0')}</span>
            <img src="${getHonorCardImage(it, i)}" alt="" draggable="false" />
            <div class="adm-hfields">
              <input class="ht" value="${esc(it.title || '')}" placeholder="奖项名称" />
              <div class="adm-hrow">
                <input class="hl" value="${esc(it.level || '')}" placeholder="国家级/省级" />
                <input class="hy" value="${esc(it.year || '')}" placeholder="年份" />
              </div>
            </div>
            <div class="adm-thumb-bar">
              <div class="adm-hord">
                <button type="button" data-hprev="${i}" title="前移" ${i === 0 ? 'disabled' : ''}>←</button>
                <button type="button" data-hnext="${i}" title="后移" ${i === list.length - 1 ? 'disabled' : ''}>→</button>
              </div>
              <label class="adm-mini">换图<input type="file" data-hrep="${i}" accept="image/*" hidden /></label>
              <button type="button" data-hdel="${i}">删除</button>
            </div>
          </div>`).join('') : '<div class="adm-empty">暂无荣誉证书，请点击右上角「批量上传证书」或「新增文字项」</div>'}
      </div>
      ${list.length ? '<div class="adm-foot-row" style="margin-top:16px;"><button type="button" id="honSave" class="primary">保存全部荣誉文字修改</button></div>' : ''}`;

    body.querySelector('#honUp').onchange = async (e) => {
      const files = [...e.target.files];
      if (!files.length) return;
      for (const f of files) {
        const res = await compressImageFile(f, 1600, 0.88);
        const title = f.name.replace(/\.[^.]+$/, '');
        list.push({ id: 'h-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, level: '获奖证书', year: String(new Date().getFullYear()), src: res.dataUrl });
      }
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast(`已上传 ${files.length} 张荣誉证书`);
    };

    body.querySelector('#honAddText').onclick = async () => {
      list.unshift({ id: 'h-' + Date.now().toString(36), title: '新荣誉奖项', level: '国家级', year: '2025', src: null });
      await this.onSave({ rebuildStage: false });
      this.render();
    };

    body.querySelector('#honClearPh').onclick = async () => {
      const before = list.length;
      profile.honors = list.filter((x) => !!x.src);
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast(`已清空 ${before - profile.honors.length} 项默认占位证书`);
    };

    body.querySelectorAll('[data-hrep]').forEach((inp) => {
      inp.onchange = async (e) => {
        const f = e.target.files[0]; if (!f) return;
        const i = +inp.dataset.hrep;
        const res = await compressImageFile(f, 1600, 0.88);
        list[i].src = res.dataUrl;
        await this.onSave({ rebuildStage: false });
        this.render();
        this.toast('证书图片已替换');
      };
    });

    const syncHonorTextInputs = () => {
      body.querySelectorAll('.adm-hthumb').forEach((card) => {
        const i = +card.dataset.hi;
        if (!list[i]) return;
        list[i].title = card.querySelector('.ht').value.trim() || '荣誉证书';
        list[i].level = card.querySelector('.hl').value.trim();
        list[i].year = card.querySelector('.hy').value.trim();
      });
    };

    const moveHonor = async (fromIdx, toIdx) => {
      if (fromIdx === toIdx || toIdx < 0 || toIdx >= list.length) return;
      syncHonorTextInputs();
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast('荣誉顺序已调整');
    };

    let dragHi = -1;
    body.querySelectorAll('.adm-hthumb').forEach((card) => {
      const idx = +card.dataset.hi;
      card.addEventListener('dragstart', (e) => {
        if (e.target.closest('input, button, label')) { e.preventDefault(); return; }
        dragHi = idx;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        body.querySelectorAll('.adm-hthumb.drag-over').forEach((x) => x.classList.remove('drag-over'));
        dragHi = -1;
      });
      card.addEventListener('dragover', (e) => {
        if (dragHi < 0 || dragHi === idx) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        card.classList.add('drag-over');
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-over'));
      card.addEventListener('drop', (e) => {
        e.preventDefault();
        card.classList.remove('drag-over');
        if (dragHi < 0 || dragHi === idx) return;
        moveHonor(dragHi, idx);
      });
    });

    body.querySelectorAll('[data-hprev]').forEach((b) => {
      b.onclick = () => moveHonor(+b.dataset.hprev, +b.dataset.hprev - 1);
    });
    body.querySelectorAll('[data-hnext]').forEach((b) => {
      b.onclick = () => moveHonor(+b.dataset.hnext, +b.dataset.hnext + 1);
    });

    body.querySelectorAll('[data-hdel]').forEach((b) => {
      b.onclick = async () => {
        syncHonorTextInputs();
        list.splice(+b.dataset.hdel, 1);
        await this.onSave({ rebuildStage: false });
        this.render();
      };
    });

    const saveBtn = body.querySelector('#honSave');
    if (saveBtn) {
      saveBtn.onclick = async () => {
        syncHonorTextInputs();
        await this.onSave({ rebuildStage: false });
        this.render();
        this.toast('荣誉档案文字修改已保存');
      };
    }
  }

  // ---- 4. 简历 RESUME ----
  renderResume(body, profile) {
    body.innerHTML = `
      <div class="adm-form single">
        <div class="adm-sec">
          <div class="adm-sec-h">
            <b>简历样机图片（A4 比例，将直接贴在 3D 挂牌上）</b>
            <label class="adm-btn primary">上传简历图片<input type="file" id="rImgUp" accept="image/*" hidden /></label>
          </div>
          ${profile.resume?.image && profile.resume.image.startsWith('data:') ? `<div class="adm-cover-prev"><img src="${profile.resume.image}" alt="" /></div>` : '<div class="adm-hint">尚未上传自定义简历图片（挂牌当前使用自动排版兜底）</div>'}
        </div>
        <div class="adm-sec">
          <div class="adm-sec-h">
            <b>简历 PDF 文件（供访客点击下载）</b>
            <label class="adm-btn">上传 PDF<input type="file" id="rPdfUp" accept="application/pdf" hidden /></label>
          </div>
          <div class="adm-hint">${profile.resume?.pdf?.startsWith('data:') ? '已上传自定义 PDF 文件 ✓' : '尚未上传自定义 PDF'}</div>
        </div>
      </div>`;
    body.querySelector('#rImgUp').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      // 简历图片同样原图无损保存，放大阅读每个字都清晰
      profile.resume ||= {};
      profile.resume.image = await readFileAsDataURL(f);
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast('简历样机图片已原图无损更新');
    };
    body.querySelector('#rPdfUp').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      profile.resume ||= {};
      profile.resume.pdf = await readFileAsDataURL(f);
      await this.onSave({ rebuildStage: false });
      this.render();
      this.toast('简历 PDF 已更新');
    };
  }

  // ---- 5. 联系 CONTACT ----
  renderContact(body, profile) {
    const list = profile.contacts || (profile.contacts = []);
    body.innerHTML = `
      <div class="adm-form single">
        <div id="cRows">${list.map((c, i) => `
          <div class="adm-crow">
            <input class="cl" value="${esc(c.label)}" placeholder="标签(如 邮箱 EMAIL)" />
            <input class="cv" value="${esc(c.value)}" placeholder="联系方式内容" />
            <button type="button" data-cdel="${i}">删除</button>
          </div>`).join('')}</div>
        <div class="adm-foot-row">
          <button type="button" id="cAdd">+ 新增联系方式</button>
          <button type="button" id="cSave" class="primary">保存联系方式</button>
        </div>
      </div>`;
    body.querySelectorAll('[data-cdel]').forEach((b) => b.onclick = async () => {
      list.splice(+b.dataset.cdel, 1);
      await this.onSave({ rebuildStage: false }); this.render();
    });
    body.querySelector('#cAdd').onclick = () => { list.push({ label: '新渠道', value: '' }); this.render(); };
    body.querySelector('#cSave').onclick = async () => {
      profile.contacts = [...body.querySelectorAll('.adm-crow')].map((r) => ({
        label: r.querySelector('.cl').value.trim(),
        value: r.querySelector('.cv').value.trim(),
      })).filter((x) => x.label || x.value);
      await this.onSave({ rebuildStage: false });
      this.toast('联系方式已保存');
    };
  }

  exportJSON() {
    const blob = new Blob([JSON.stringify(this.getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `portfolio-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    this.toast('已导出完整作品集数据包');
  }

  async importJSON(file) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.worksData && parsed.profile) {
        const st = this.getState();
        Object.assign(st.worksData, parsed.worksData);
        Object.assign(st.profile, parsed.profile);
        await this.onSave({ rebuildStage: true });
        this.selWork = null;
        this.render();
        this.toast('数据包已成功导入');
      }
    } catch {
      this.toast('JSON 文件格式无效');
    }
  }
}

const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const getWorkPosters = (w) => (Array.isArray(w?.posters) && w.posters.length) ? w.posters : (w?.poster ? [w.poster] : []);
