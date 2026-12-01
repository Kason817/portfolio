import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const inputPath = process.argv[2];
if (!inputPath) {
  console.error('用法: node scripts/unpack-backup.mjs <portfolio-backup.json路径>');
  process.exit(1);
}

const ROOT = process.cwd();
const PUBLIC_ASSETS = path.join(ROOT, 'public', 'assets');

const ensureDir = (dir) => fs.mkdirSync(dir, { recursive: true });

function parseDataUrl(str) {
  if (typeof str !== 'string' || !str.startsWith('data:')) return null;
  const idx = str.indexOf(',');
  if (idx < 0) return null;
  const meta = str.slice(5, idx);
  const mime = meta.split(';')[0];
  const buf = Buffer.from(str.slice(idx + 1), 'base64');
  return { mime, buf };
}

async function saveImageWebP(dataUrl, relPath, { maxDim = 2400, quality = 90 } = {}) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return dataUrl;
  const absPath = path.join(PUBLIC_ASSETS, relPath);
  ensureDir(path.dirname(absPath));
  let pipe = sharp(parsed.buf, { limitInputPixels: false });
  const meta = await pipe.metadata();
  if (maxDim && ((meta.width || 0) > maxDim || (meta.height || 0) > maxDim)) {
    pipe = pipe.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
  }
  await pipe.webp({ quality, effort: 4 }).toFile(absPath);
  return 'assets/' + relPath.replace(/\\/g, '/');
}

function saveBinary(dataUrl, relPath) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return dataUrl;
  const absPath = path.join(PUBLIC_ASSETS, relPath);
  ensureDir(path.dirname(absPath));
  fs.writeFileSync(absPath, parsed.buf);
  return 'assets/' + relPath.replace(/\\/g, '/');
}

const raw = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
const worksData = raw.worksData;
const profile = raw.profile;

let count = 0;

// 1. 解包总览满印海报墙（3D 墙面专用 1024px 轻量化 WebP）
if (Array.isArray(worksData?.introWall)) {
  for (let i = 0; i < worksData.introWall.length; i++) {
    const it = worksData.introWall[i];
    if (it?.src?.startsWith('data:')) {
      it.src = await saveImageWebP(it.src, `intro/intro_${String(i + 1).padStart(2, '0')}.webp`, { maxDim: 1024, quality: 82 });
      count++;
    }
  }
}

// 2. 解包各年份作品封面（含多连展板，3D 墙面 1024px 轻量化）与 Behance 高清长图（3200px 超清）
for (const y of (worksData?.years || [])) {
  for (const w of (y.works || [])) {
    const safeId = String(w.id || `${y.year}-${count}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    // 多连板 posters
    if (Array.isArray(w.posters) && w.posters.length) {
      for (let pi = 0; pi < w.posters.length; pi++) {
        if (w.posters[pi]?.startsWith('data:')) {
          w.posters[pi] = await saveImageWebP(w.posters[pi], `works/${safeId}/cover_${String(pi + 1).padStart(2, '0')}.webp`, { maxDim: 1024, quality: 84 });
          count++;
        }
      }
      w.poster = w.posters[0] || null;
    } else if (w.poster?.startsWith('data:')) {
      w.poster = await saveImageWebP(w.poster, `works/${safeId}/cover_01.webp`, { maxDim: 1024, quality: 84 });
      count++;
    }
    // 公交站视频作品（支持 MP4 / WebM 独立解包，保留原画质）
    if (w.video?.startsWith('data:')) {
      const mimeMatch = /^data:video\/([a-z0-9]+)/i.exec(w.video);
      const ext = mimeMatch ? (mimeMatch[1] === 'quicktime' ? 'mov' : mimeMatch[1]) : 'mp4';
      w.video = saveBinary(w.video, `works/${safeId}/video.${ext}`);
      w.isVideo = true;
      count++;
    }
    // Behance 详情长图（保留高清文字，不压缩尺寸上限过大，质量 92）
    if (Array.isArray(w.pages) && w.pages.length) {
      for (let gi = 0; gi < w.pages.length; gi++) {
        if (w.pages[gi]?.startsWith('data:')) {
          w.pages[gi] = await saveImageWebP(w.pages[gi], `works/${safeId}/page_${String(gi + 1).padStart(2, '0')}.webp`, { maxDim: 3200, quality: 92 });
          count++;
        }
      }
    }
  }
  for (let ei = 0; ei < (y.extras || []).length; ei++) {
    const ex = y.extras[ei];
    if (ex?.src?.startsWith('data:')) {
      ex.src = await saveImageWebP(ex.src, `works/extra_${y.year}_${String(ei + 1).padStart(2, '0')}.webp`, { maxDim: 2048, quality: 88 });
      count++;
    }
  }
}

// 3. 解包荣誉证书图片
if (Array.isArray(profile?.honors)) {
  for (let hi = 0; hi < profile.honors.length; hi++) {
    const h = profile.honors[hi];
    if (h?.src?.startsWith('data:')) {
      h.src = await saveImageWebP(h.src, `honors/honor_${String(hi + 1).padStart(2, '0')}.webp`, { maxDim: 1600, quality: 88 });
      count++;
    }
  }
}

// 4. 解包简历图片与 PDF
if (profile?.resume?.image?.startsWith('data:')) {
  profile.resume.image = await saveImageWebP(profile.resume.image, 'resume/resume.webp', { maxDim: 3000, quality: 93 });
  count++;
}
if (profile?.resume?.pdf?.startsWith('data:')) {
  profile.resume.pdf = saveBinary(profile.resume.pdf, 'resume/resume.pdf');
  count++;
}

fs.writeFileSync(path.join(ROOT, 'data', 'works.json'), JSON.stringify(worksData, null, 2) + '\n', 'utf8');
fs.writeFileSync(path.join(ROOT, 'data', 'profile.json'), JSON.stringify(profile, null, 2) + '\n', 'utf8');

console.log(`✓ 解包完成：共导出 ${count} 个静态资源文件，已更新 data/works.json 与 data/profile.json`);
