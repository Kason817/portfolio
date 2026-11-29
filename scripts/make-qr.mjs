import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

/**
 * 100% 离线纯 JS 标准 ISO/IEC 18004 QR Code 编码器（Byte 模式，ECC-M）
 * 零网络依赖，0.1 秒生成 1000x1000 高清 PNG + SVG 永久静态二维码
 */
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  GF_EXP[i] = x;
  GF_LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]);

function rsGenPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, ecLen) {
  const gen = rsGenPoly(ecLen);
  const res = new Uint8Array(ecLen);
  for (const b of data) {
    const factor = b ^ res[0];
    res.copyWithin(0, 1);
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) res[i] ^= gfMul(gen[i + 1], factor);
    }
  }
  return res;
}

// Version 3-M (29x29, 44 data bytes, 26 EC bytes, 1 block) or Version 4-M (33x33, 64 data bytes, 36 EC bytes, 2 blocks of 32+18)
function makeQR(text) {
  const bytes = Buffer.from(text, 'utf8');
  // Choose Version 4-M (capacity 62 bytes in Byte mode)
  if (bytes.length > 62) throw new Error('Text too long for V4-M');
  const ver = 4, size = 17 + 4 * ver; // 33x33
  const totalDataBytes = 64, blocks = 2, dataPerBlock = 32, ecPerBlock = 18;

  // Bitstream: mode 0100 (4 bits) + len (8 bits) + data + terminator 0000 + pad bytes
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  pushBits(0, Math.min(4, totalDataBytes * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  const pads = [0xec, 0x11];
  for (let pi = 0; data.length < totalDataBytes; pi++) data.push(pads[pi & 1]);

  // Split into 2 blocks, compute RS ECC, interleave
  const dBlocks = [], eBlocks = [];
  for (let b = 0; b < blocks; b++) {
    const slice = data.slice(b * dataPerBlock, (b + 1) * dataPerBlock);
    dBlocks.push(slice);
    eBlocks.push(rsCompute(slice, ecPerBlock));
  }
  const codewords = [];
  for (let i = 0; i < dataPerBlock; i++) for (let b = 0; b < blocks; b++) codewords.push(dBlocks[b][i]);
  for (let i = 0; i < ecPerBlock; i++) for (let b = 0; b < blocks; b++) codewords.push(eBlocks[b][i]);

  // Build function pattern matrix
  const mat = Array.from({ length: size }, () => new Int8Array(size)); // 0=empty, 1=black, -1=white
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const setFunc = (r, c, dark) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mat[r][c] = dark ? 1 : -1;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (tr, tc) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(tr + dr, tc + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment pattern for Version 4 at (26, 26)
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setFunc(26 + dr, 26 + dc, dark);
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Dark module + reserve format info areas
  setFunc(size - 8, 8, true);
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
    if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
  }

  // Place data bits (zigzag)
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col = 5;
    const upward = ((size - 1 - col) >> 1) % 2 === 0;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        // Apply mask pattern 0: (r + c) % 2 === 0
        if ((r + c) % 2 === 0) dark = !dark;
        mat[r][c] = dark ? 1 : -1;
      }
    }
  }

  // Format info for ECC-M (00) + Mask 0 (000) -> 15-bit BCH + XOR 0x5412 = 0x5412
  const fmtBits = 0x5412;
  for (let i = 0; i < 6; i++) setFunc(8, i, ((fmtBits >> (14 - i)) & 1) === 1);
  setFunc(8, 7, ((fmtBits >> 8) & 1) === 1);
  setFunc(8, 8, ((fmtBits >> 7) & 1) === 1);
  setFunc(7, 8, ((fmtBits >> 6) & 1) === 1);
  for (let i = 0; i < 6; i++) setFunc(5 - i, 8, ((fmtBits >> (5 - i)) & 1) === 1);
  for (let i = 0; i < 8; i++) setFunc(8, size - 1 - i, ((fmtBits >> i) & 1) === 1);
  for (let i = 0; i < 7; i++) setFunc(size - 1 - i, 8, ((fmtBits >> (14 - i)) & 1) === 1);

  return mat;
}

const url = process.argv[2] || 'https://portfolio.whrkgyfhcc.workers.dev';
const outFile = process.argv[3] || 'portfolio_qr.png';
const mat = makeQR(url);
const N = mat.length;
const margin = 4;
const total = N + margin * 2;
const scale = Math.floor(1000 / total);
const imgSize = total * scale;

let rects = '';
for (let r = 0; r < N; r++) {
  for (let c = 0; c < N; c++) {
    if (mat[r][c] === 1) {
      rects += `<rect x="${(c + margin) * scale}" y="${(r + margin) * scale}" width="${scale}" height="${scale}"/>`;
    }
  }
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${imgSize}" height="${imgSize}" viewBox="0 0 ${imgSize} ${imgSize}"><rect width="100%" height="100%" fill="#ffffff"/><g fill="#111111">${rects}</g></svg>`;

await sharp(Buffer.from(svg)).png().toFile(outFile);
console.log('✓ 生成成功:', path.resolve(outFile), `${imgSize}x${imgSize}px`);
