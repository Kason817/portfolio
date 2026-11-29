// 全局可调参数 —— 柔和电影光(参考图 2)、紧凑黄金比例与四段场景(总览满印引入 + 2024/2025/2026)

export const CONFIG = {
  model: 'assets/models/ip.glb',
  characterHeight: 2.02,
  characterYaw: -Math.PI / 2 + 0.34,

  baseSpeed: 1.05,
  strideLength: 0.72,
  dwellRadius: 1.6,
  dwellSlow: 0.45,
  minItemsPerYear: 4,
  posterGap: [0.85, 1.25],

  // 星标作品自动停步面向屏幕思考时长(秒)
  starPauseSeconds: 2.8,

  camera: { dist: 9.2, y: 1.44, lookY: 1.28, fov: 29, minVisibleWidth: 8.6 },
  wallZ: -1.75,
  wallH: 3.55,
  posterY: 1.92,
  lampSpacing: 8.8,
  lampHeight: 3.85,
  lampZ: -0.62,
};

// 四段场景主题：0=满印海报引入墙(参考图 1) | 1=2024 校园蓝调黄昏(参考图 2) | 2=2025 城市暖灯 | 3=2026 暗夜混凝土
export const THEMES = [
  { // 0: 总览 · 街头满印引入墙 (参考图 1)
    wall: 'concrete',
    skyTop: '#162138', skyBottom: '#35486e', skyHorizon: '#566482',
    fog: '#1e2b44', fogDensity: 0.014,
    hemiSky: '#8fa4d4', hemiGround: '#242938', hemiI: 0.85,
    lamp: '#d9eeff', lampI: 28, coneOpacity: 0.045,
    rimColor: '#9ecbff', rimI: 0.55,
    wetness: 0.65, exposure: 1.0,
    bloomStrength: 0.14,
    lampStyle: 'modern',
  },
  { // 1: 2024 校园 · 蓝调黄昏 (参考图 2 柔和氛围)
    wall: 'campus',
    skyTop: '#2a3d7a', skyBottom: '#5a70ad', skyHorizon: '#8a95c4',
    fog: '#384a7d', fogDensity: 0.013,
    hemiSky: '#a8b8f0', hemiGround: '#32344a', hemiI: 0.92,
    lamp: '#ffbe73', lampI: 26, coneOpacity: 0.045,
    rimColor: '#b0c4ff', rimI: 0.52,
    wetness: 0.58, exposure: 1.0,
    bloomStrength: 0.14,
    lampStyle: 'retro',
  },
  { // 2: 2025 城市 · 暖灯秋夜
    wall: 'panel',
    skyTop: '#1a1b2c', skyBottom: '#3f3649', skyHorizon: '#7d5642',
    fog: '#26202b', fogDensity: 0.016,
    hemiSky: '#c49d7e', hemiGround: '#2e221b', hemiI: 0.78,
    lamp: '#ffb05c', lampI: 30, coneOpacity: 0.05,
    rimColor: '#ffd29e', rimI: 0.6,
    wetness: 0.75, exposure: 1.01,
    bloomStrength: 0.15,
    lampStyle: 'modern',
  },
  { // 3: 2026 此刻 · 暗夜混凝土
    wall: 'concrete',
    skyTop: '#07111c', skyBottom: '#11293b', skyHorizon: '#1c4054',
    fog: '#0b1924', fogDensity: 0.019,
    hemiSky: '#6894b0', hemiGround: '#101820', hemiI: 0.68,
    lamp: '#d9f0ff', lampI: 32, coneOpacity: 0.055,
    rimColor: '#76d6ff', rimI: 0.65,
    wetness: 0.85, exposure: 1.0,
    bloomStrength: 0.16,
    lampStyle: 'modern',
  },
];
