import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const OUT = path.resolve('public/assets/pbr');
fs.mkdirSync(OUT, { recursive: true });

// 5 套 Poly Haven CC0 真实扫描 PBR 材质：清水混凝土、复古红砖、校园灰白抹灰、人行道石板、雨夜沥青
const ASSETS = [
  { key: 'concrete', id: 'concrete_wall_008' },
  { key: 'panel',    id: 'red_brick_03' },
  { key: 'campus',   id: 'plastered_wall_02' },
  { key: 'sidewalk', id: 'concrete_pavers' },
  { key: 'asphalt',  id: 'asphalt_02' },
];

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'portfolio-builder/1.0' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function downloadAndCompress(url, outPath, quality = 82) {
  const res = await fetch(url, { headers: { 'User-Agent': 'portfolio-builder/1.0' } });
  if (!res.ok) throw new Error(`DL ${res.status} ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await sharp(buf).resize(1024, 1024, { fit: 'cover' }).webp({ quality }).toFile(outPath);
  const sz = fs.statSync(outPath).size;
  console.log(`  ok ${path.basename(outPath)} (${(sz / 1024).toFixed(0)} KB)`);
}

function pickUrl(channel) {
  if (!channel || !channel['1k']) return null;
  return channel['1k'].jpg?.url || channel['1k'].png?.url || null;
}

let totalBytes = 0;
for (const a of ASSETS) {
  console.log(`[Poly Haven] ${a.key} <- ${a.id}`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${a.id}`);
  const diffUrl = pickUrl(files.Diffuse || files.diff);
  const norUrl = pickUrl(files.nor_gl || files.Normal);
  const roughUrl = pickUrl(files.Rough || files.rough || files.arm);
  if (diffUrl) await downloadAndCompress(diffUrl, path.join(OUT, `${a.key}_diff.webp`), 82);
  if (norUrl) await downloadAndCompress(norUrl, path.join(OUT, `${a.key}_nor.webp`), 80);
  if (roughUrl) await downloadAndCompress(roughUrl, path.join(OUT, `${a.key}_rough.webp`), 76);
}
for (const f of fs.readdirSync(OUT)) totalBytes += fs.statSync(path.join(OUT, f)).size;
console.log(`ALL DONE! Total PBR size: ${(totalBytes / 1024 / 1024).toFixed(2)} MB`);
