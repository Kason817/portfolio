import fs from 'fs';
import path from 'path';
import subsetFont from 'subset-font';

/**
 * 一键字体瘦身脚本（node scripts/subset-fonts.mjs）
 * - 始终从 node_modules 里的原始完整阿里巴巴普惠体 3.0 切分（原始字库永不丢失）
 * - 自动扫描 index.html、src/、data/ 全部字符 + 常用标点/数字/英文 + 常见设计/简历汉字
 * - 输出轻量化 WOFF2 至 public/assets/fonts/，通常可将 10.3 MB 压至 ~150-350 KB！
 */
const ROOT = process.cwd();

function collectText(dir, exts) {
  let out = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out += collectText(full, exts);
    else if (exts.some((e) => entry.name.endsWith(e))) out += fs.readFileSync(full, 'utf8');
  }
  return out;
}

// 收集全站实际出现的全部字符 + 常用 ASCII/标点/设计及简历高频补充字
let corpus = '';
corpus += fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
corpus += collectText(path.join(ROOT, 'src'), ['.js', '.css']);
corpus += collectText(path.join(ROOT, 'data'), ['.json']);

// ASCII 全部可打印字符 + 常见中文标点与符号
for (let c = 32; c <= 126; c++) corpus += String.fromCharCode(c);
corpus += '，。！？、：；“”‘’（）【】《》—…·•★☆↑↓←→↗↘×−+±°©®™￥¥%‰';
corpus += '零一二三四五六七八九十百千万亿年月日至春夏秋冬奖学金国家省市校级特等优胜金银铜创意设计视觉品牌交互平面海报错位排版插画摄影摄像剪辑动画视频图文网页产品研究调研体验系统服务空间展览城市毕业本科硕士博士实习研发工程师作品集简历联系邮箱微信电话手机点击查看放大缩小重置关闭返回继续暂停加载中荣誉证书档案总览关于全部';

const uniqueChars = [...new Set(corpus)].join('');
console.log(`扫描全站字符去重完成：共保留 ${uniqueChars.length} 个字符`);

function findFontFile(pkgName) {
  const dir = path.join(ROOT, 'node_modules', pkgName);
  const files = fs.readdirSync(dir);
  const pick = files.find((f) => f.endsWith('.ttf')) || files.find((f) => f.endsWith('.otf')) || files.find((f) => f.endsWith('.woff2'));
  if (!pick) throw new Error(`未找到原始字体文件: ${dir}`);
  return path.join(dir, pick);
}

const jobs = [
  { pkg: 'alibabapuhuiti-3-55-regular', out: path.join(ROOT, 'public', 'assets', 'fonts', 'AlibabaPuHuiTi-Regular.woff2') },
  { pkg: 'alibabapuhuiti-3-85-bold',    out: path.join(ROOT, 'public', 'assets', 'fonts', 'AlibabaPuHuiTi-Bold.woff2') },
];

for (const job of jobs) {
  const srcPath = findFontFile(job.pkg);
  const rawBuf = fs.readFileSync(srcPath);
  const subBuf = await subsetFont(rawBuf, uniqueChars, { targetFormat: 'woff2' });
  fs.writeFileSync(job.out, subBuf);
  console.log(`✓ ${path.basename(job.out)}: ${(rawBuf.length / 1048576).toFixed(2)} MB → ${(subBuf.length / 1024).toFixed(1)} KB`);
}
