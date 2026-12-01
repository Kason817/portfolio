import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CONFIG, THEMES } from './config.js';
import { loadCharacterModel, Walker } from './character.js';
import { StreetLifeManager } from './props.js';
import { AtmosphereLayer } from './skyline.js';
import {
  loadPBRTextures, makeWetRoadTextures,
  makePosterTexture, makePaperNormal, makePosterMaterialMaps, makeSoftShadowTexture,
  makeGlowTexture, makeIvyTextures, makeNightStreetEnv,
  makeGlassBlockTexture, makeConcreteFormworkOverlay, makeCampusBayOverlay, makeRibbedTransomTexture,
  makeBusStopArrowTexture, makeBusStopGroundMarkingTexture,
} from './textures.js';

const mod = (a, n) => ((a % n) + n) % n;
const wrapRange = (x, hi, T) => hi - T + mod(x - (hi - T), T);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * 舞台引擎：
 *  - 第 0 段：满印街头海报拼贴引入墙(参考图 1)，随后依次进入 2024 / 2025 / 2026
 *  - 柔和自然路灯(零过曝刺眼)+ 精致建筑背景(带女儿墙、窗框、百叶、管道、水塔，参考图 2)
 *  - 自适应 A3 竖版与宽连板展板比例
 *  - 星标代表作(starred)前小人自动刹停、转向屏幕思考 2.8s 再继续走
 */
export class Stage {
  constructor({ canvas, data, onSegmentChange, onHover, onPosterClick, onStarPause, manager }) {
    this.canvas = canvas;
    this.data = data;
    this.manager = manager;
    this.cb = { onSegmentChange, onHover, onPosterClick, onStarPause };

    this.o = 0;
    this.paused = false;
    this.boost = 0;
    this.tween = null;
    this.activeIndex = -1;
    this.segs = [];
    this.lampPosts = [];
    this.busVideos = [];
    this.busStopGltf = null;
    this._busStopLoader = new GLTFLoader();
    this._busStopLoader.setMeshoptDecoder(MeshoptDecoder);
    this._setupWeChatVideoUnlock();
    this.pointer = new THREE.Vector2(9, 9);
    this.parallax = new THREE.Vector2();
    this.hovered = null;
    this.interactive = true;
    this.lastSpeed = 0;
    this._skyDirty = '';

    // 星标作品停步状态
    this.starState = null;       // { item, timer, pf }
    this.visitedStars = new Set();

    this.isMobileGPU = window.innerWidth <= 820 || /Android|iPhone|iPad|iPod|Mobile|MicroMessenger/i.test(navigator.userAgent);
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    // 桌面端开启单盏轻量 512px 柔影（主角走过路灯拉出真实移动影子）；移动端自动关闭保持省电 60fps
    r.shadowMap.enabled = !this.isMobileGPU;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    // AgX 电影级色调映射：暖光过渡柔润不死白，海报色彩层次更扎实
    r.toneMapping = THREE.AgXToneMapping;
    r.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#263252', 0.015);
    // 定制夜街电影级 IBL 环境光（深蓝夜空 + 暖琥珀街灯反光，告别塑料白棚感）
    this.scene.environment = makeNightStreetEnv(r);
    this.scene.environmentIntensity = 0.56;

    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1, 0.1, 70);
    this.camera.position.set(0, CONFIG.camera.y, CONFIG.camera.dist);

    this.raycaster = new THREE.Raycaster();
    this.hoverTimer = 0;
    this.pointerMoved = false;
    this.clock = new THREE.Clock();
    this.maxAniso = Math.min(8, r.capabilities.getMaxAnisotropy());

    this.paperNormal = makePaperNormal();
    this.posterMaps = makePosterMaterialMaps();
    this.shadowTex = makeSoftShadowTexture();
    this.glowTex = makeGlowTexture();
    this.ivyTex = makeIvyTextures();
    this.glassBlockTex = makeGlassBlockTexture();
    this.concreteFormTex = makeConcreteFormworkOverlay();
    this.campusBayTex = makeCampusBayOverlay();
    this.ribbedTransomTex = makeRibbedTransomTexture();

    this.themeNow = {
      skyTop: new THREE.Color(), skyBottom: new THREE.Color(), skyHorizon: new THREE.Color(),
      fog: new THREE.Color(), hemiSky: new THREE.Color(), hemiGround: new THREE.Color(),
      lamp: new THREE.Color(), rimColor: new THREE.Color(),
      fogDensity: 0.015, hemiI: 0.85, lampI: 28, coneOpacity: 0.045, rimI: 0.55,
      wetness: 0.65, exposure: 1.0, bloomStrength: 0.14,
    };
    this.themes = THEMES.map((t) => ({
      ...t,
      skyTop: new THREE.Color(t.skyTop), skyBottom: new THREE.Color(t.skyBottom), skyHorizon: new THREE.Color(t.skyHorizon),
      fog: new THREE.Color(t.fog), hemiSky: new THREE.Color(t.hemiSky), hemiGround: new THREE.Color(t.hemiGround),
      lamp: new THREE.Color(t.lamp), rimColor: new THREE.Color(t.rimColor),
    }));

    this.buildStatic();
    this.atmosphere = new AtmosphereLayer(this.scene);
    this.streetLife = new StreetLifeManager(this.scene);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  async init() {
    // 首屏关键资产全并发加载：3D 墙面与总览海报 + 主角 IP + 首屏地面/墙体 PBR + 植被箱/路桩，大幅提速且零闪变
    const [, charData] = await Promise.all([
      this.buildSegments(),
      loadCharacterModel(this.manager),
      this._staticPBRReady || Promise.resolve(),
      this.streetLife.preloadCoreProps(),
    ]);
    this.walker = new Walker(charData);
    this.walker.root.position.set(0, 0, 0.02);
    this.scene.add(this.walker.root);

    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.35, 0.85),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: 0.52, depthWrite: false, color: 0x000000 }),
    );
    blob.rotation.x = -Math.PI / 2; blob.position.set(0, 0.012, 0.02);
    this.scene.add(blob);

    this.updateWorld(0);
    // 先把预加载好的植被箱/路桩/排水格栅立刻上场，再后台并发加载鸟类/小猫/长椅/垃圾桶拟人
    this.streetLife.loadAll(this.segs, this.lampPosts);
    this.renderer.setAnimationLoop(() => this.tick());
  }

  /** 数据更新(由隐藏管理面板修改后调用)，无缝重建墙面 */
  async reloadData(newData) {
    this.data = newData;
    this.visitedStars.clear();
    this.starState = null;
    this.walker?.setThinking(false);
    await this.buildSegments();
    this.o = mod(this.o, this.T);
    this.activeIndex = -1;
    this.updateWorld(0);
  }

  buildStatic() {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x303038, 0.88);
    this.scene.add(this.hemi);

    // 平视正面柔光 + 低位柔和反光板补光（提高整体漫反射通透度，告别暗处死黑）
    this.rimLight = new THREE.DirectionalLight('#fff2e6', 0.66);
    this.rimLight.position.set(1.2, 1.55, 5.4);
    this.frontFill = new THREE.DirectionalLight('#e8f0ff', 0.80);
    this.frontFill.position.set(-1.3, 1.15, 5.2);
    this.scene.add(this.rimLight, this.frontFill);

    // 柔和宽角路灯光源：压低直射热点防白底海报过曝，同时保持自然光影过渡与桌面端单灯柔影
    this.spotLights = [0, 1].map((idx) => {
      const sp = new THREE.SpotLight('#ffbe73', 16, 15.5, 1.02, 1.0, 1.15);
      if (idx === 0 && !this.isMobileGPU) {
        sp.castShadow = true;
        sp.shadow.mapSize.set(512, 512);
        sp.shadow.bias = -0.0008;
        sp.shadow.normalBias = 0.03;
        sp.shadow.radius = 3.2;
        sp.shadow.camera.near = 0.6;
        sp.shadow.camera.far = 12.5;
      }
      this.scene.add(sp, sp.target);
      return sp;
    });

    // 窄人行道(接入 Poly Haven 真实石板 PBR：Color + Normal + Roughness)
    const sw = loadPBRTextures('sidewalk', this.manager, this.maxAniso);
    this.sidewalkTex = sw.map; this.sidewalkNorm = sw.normalMap; this.sidewalkRough = sw.roughnessMap;
    for (const t of [this.sidewalkTex, this.sidewalkNorm, this.sidewalkRough]) t.repeat.set(16, 1.0);
    const walk = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 2.3),
      new THREE.MeshStandardMaterial({
        map: this.sidewalkTex, normalMap: this.sidewalkNorm, roughnessMap: this.sidewalkRough,
        normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.78, metalness: 0.04,
      }),
    );
    walk.rotation.x = -Math.PI / 2; walk.position.set(0, 0, -0.6); walk.receiveShadow = true;

    // 路缘石接入真实混凝土 PBR 贴图(彻底告别纯色方块感)
    this.trimPBR = loadPBRTextures('concrete', this.manager, this.maxAniso);
    const kerbMap = this.trimPBR.map.clone(); kerbMap.needsUpdate = true; kerbMap.repeat.set(22, 0.3);
    const kerbNor = this.trimPBR.normalMap.clone(); kerbNor.needsUpdate = true; kerbNor.repeat.set(22, 0.3);
    const kerb = new THREE.Mesh(
      new THREE.BoxGeometry(38, 0.14, 0.18),
      new THREE.MeshStandardMaterial({
        color: '#808592', map: kerbMap, normalMap: kerbNor,
        normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.72,
      }),
    );
    kerb.position.set(0, -0.055, 0.62); kerb.receiveShadow = true;
    this.scene.add(walk, kerb);

    // 移动端自动降为 512x256 倒影省电防发烫，桌面端保持高清 1024x512 + 隔帧刷新
    this.reflector = new Reflector(new THREE.PlaneGeometry(36, 7.0), {
      clipBias: 0.003,
      textureWidth: this.isMobileGPU ? 512 : 1024,
      textureHeight: this.isMobileGPU ? 256 : 512,
      color: 0xb0bccd,
    });
    const origBeforeRender = this.reflector.onBeforeRender;
    let refFrame = 0;
    this.reflector.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
      if (refFrame++ % 2 !== 0) return;
      origBeforeRender.call(this.reflector, renderer, scene, camera, geometry, material, group);
    };
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, -0.135, 4.21);
    this.scene.add(this.reflector);

    // 雨后湿润沥青 + 局部积水水滩组合(干沥青实心不透倒影，仅水滩处倒映街景)
    const wet = makeWetRoadTextures();
    const asp = loadPBRTextures('asphalt', this.manager, this.maxAniso);
    this.roadTex = asp.map; this.roadAlpha = wet.alphaMap; this.roadNorm = asp.normalMap; this.roadRough = asp.roughnessMap;
    for (const t of [this.roadTex, this.roadNorm, this.roadRough]) t.repeat.set(14, 2.5);
    this.roadAlpha.repeat.set(3.2, 1.3);
    this.roadOverlayMat = new THREE.MeshStandardMaterial({
      color: '#5a606c',
      map: this.roadTex, alphaMap: this.roadAlpha, normalMap: this.roadNorm, roughnessMap: this.roadRough,
      normalScale: new THREE.Vector2(0.95, 0.95), transparent: true, opacity: 0.96,
      roughness: 0.42, metalness: 0.1,
    });
    const roadOverlay = new THREE.Mesh(new THREE.PlaneGeometry(36, 7.0), this.roadOverlayMat);
    roadOverlay.rotation.x = -Math.PI / 2;
    roadOverlay.position.set(0, -0.125, 4.21);
    roadOverlay.receiveShadow = true;
    this.scene.add(roadOverlay);

    // 墙根与人行道交界处的雨后返潮阴角 AO 带（让整条街墙体与地面严丝合缝扎根在一起）
    const baseAO = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 0.72),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex, color: 0x050609, transparent: true, opacity: 0.42, depthWrite: false,
      }),
    );
    baseAO.rotation.x = -Math.PI / 2;
    baseAO.position.set(0, 0.006, CONFIG.wallZ + 0.3);
    this.scene.add(baseAO);

    this._staticPBRReady = Promise.all([sw.ready, this.trimPBR.ready, asp.ready]);
  }

  /** 柔和路灯(无刺眼光污染) */
  makeLampPost(style = 'modern') {
    const g = new THREE.Group();
    const h = CONFIG.lampHeight;
    const metal = new THREE.MeshStandardMaterial({ color: '#262b35', roughness: 0.48, metalness: 0.6 });

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.068, h, 10), metal);
    pole.position.y = h / 2;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.5, 10), metal);
    base.position.y = 0.25;
    // 路灯底座贴地接触软影 + 雨后石板路暖光湿润反光斑
    const lampAO = new THREE.Mesh(
      new THREE.PlaneGeometry(0.68, 0.68),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, color: 0x040508, transparent: true, opacity: 0.56, depthWrite: false }),
    );
    lampAO.rotation.x = -Math.PI / 2;
    lampAO.position.set(0, 0.007, 0);

    const wetPoolMat = new THREE.MeshBasicMaterial({
      map: this.glowTex, color: '#ffbe73', transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const wetPool = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 1.75), wetPoolMat);
    wetPool.rotation.x = -Math.PI / 2;
    wetPool.position.set(0, 0.011, 0.25);
    g.add(pole, base, lampAO, wetPool);

    let bulbX = 0.18, bulbY = h - 0.05;
    if (style === 'retro') {
      const arm = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.034, 8, 14, Math.PI), metal);
      arm.position.set(0.28, h, 0);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.14, 16, 1, false), metal);
      shade.position.set(0.56, h - 0.02, 0);
      g.add(arm, shade);
      bulbX = 0.56; bulbY = h - 0.09;
    } else {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.22), metal);
      head.position.set(0.18, h, 0);
      g.add(head);
    }

    const bulbMat = new THREE.MeshStandardMaterial({
      color: '#fff6e8', emissive: '#ffdfaa', emissiveIntensity: 1.35, roughness: 0.25,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), bulbMat);
    bulb.scale.set(1.35, 0.5, 1.0);
    bulb.position.set(bulbX, bulbY, 0);
    g.add(bulb);

    // 极柔和紧凑光晕(不遮挡海报与文字)
    const glowMat = new THREE.SpriteMaterial({
      map: this.glowTex, color: '#ffd9a0', transparent: true, opacity: 0.28,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(bulbX, bulbY - 0.03, 0.04);
    glow.scale.set(0.62, 0.62, 1);
    g.add(glow);

    // 极克制体积光锥
    const len = h + 0.2;
    const coneGeo = new THREE.ConeGeometry(1.75, len, 24, 1, true);
    coneGeo.translate(0, -len / 2, 0);
    const coneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color('#ffd9a0') }, uI: { value: 0.045 }, uLen: { value: len } },
      vertexShader: 'varying float vH; varying vec3 vN; uniform float uLen; void main(){ vH = -position.y/uLen; vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: 'varying float vH; varying vec3 vN; uniform vec3 uColor; uniform float uI; void main(){ float edge = pow(abs(vN.z),1.8); float a = (1.0-vH)*(1.0-vH)*uI*(0.25+0.75*edge); gl_FragColor = vec4(uColor, a);} ',
    });
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(bulbX, bulbY - 0.02, 0);
    cone.rotation.x = -0.15;
    g.add(cone);

    return { group: g, bulbMat, glowMat, coneMat, wetPoolMat, bulbOffset: new THREE.Vector3(bulbX, bulbY, 0) };
  }

  /** 保留墙头枝叶前景剪影，远景建筑已升级为 AtmosphereLayer 的 2.5D 电影级视差全景层 */
  buildSkylineForSegment(L, si) {
    // 远景天际线现由 AtmosphereLayer 统一呈现，旧的 2D 漂浮枝叶片已由真实 3D 墙后行道树替代
    return new THREE.Group();
  }

  async loadImage(url, timeoutMs = 8000) {
    if (!url) return null;
    const tex = await Promise.race([
      new Promise((res) => {
        new THREE.TextureLoader(this.manager).load(url, res, undefined, () => res(null));
      }),
      new Promise((res) => setTimeout(() => res(null), timeoutMs)),
    ]);
    if (!tex) return null;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAniso;
    return tex;
  }

  async prepareSegmentsData() {
    const out = [];
    let seedCounter = 1;

    // --- 第 0 段：总览街头满贴海报墙（对齐参考图 1：横平竖直两排紧密成组、微高低错落与墙面留白呼吸） ---
    const introPool = [];
    for (const p of (this.data.introWall || [])) {
      introPool.push({ title: p.title || '海报墙作品', year: '总览', category: p.category || '海报', desc: p.desc || '', src: p.src, seed: seedCounter++, featured: false, isIntro: true });
    }
    for (const y of this.data.years) {
      for (const w of y.works) {
        if (w.poster) introPool.push({ ...w, year: y.year, src: w.poster, seed: seedCounter++, featured: true, isIntro: true });
      }
    }
    // 铺设 18 张竖版/微方海报（9 列 × 上下 2 排），按 3~4 列成组并留出路灯与墙面呼吸间隙
    while (introPool.length < 18) {
      introPool.push({
        title: `海报墙 · 作品 ${String(introPool.length + 1).padStart(2, '0')}`,
        year: '总览', category: '海报', desc: '平面视觉与街头海报实验系列。',
        src: null, seed: seedCounter++, featured: false, isIntro: true, shape: 'portrait',
      });
    }
    await Promise.all(introPool.map(async (it) => {
      let tex = it.src ? await this.loadImage(it.src) : null;
      if (!tex) tex = makePosterTexture(it.seed, it.shape || 'portrait');
      it.tex = tex;
      const img = tex.image;
      it.aspect = img && img.width ? img.width / img.height : 0.707;
    }));
    out.push({
      key: 'intro', label: '总览', year: '总览', isIntro: true,
      headline: ['用设计，', '记录走过的每一年。'],
      items: introPool,
    });

    // --- 第 1~3 段：2024 / 2025 / 2026 年份墙 ---
    const defaultShapes = ['portrait', 'portrait', 'landscape', 'portrait'];
    let hasBusStop = false;
    for (let yi = 0; yi < this.data.years.length; yi++) {
      const y = this.data.years[yi];
      const items = [];
      for (const w of y.works) {
        const wallImgs = (Array.isArray(w.posters) && w.posters.length) ? w.posters : [w.poster || null];
        const isVideoWork = !!(w.isVideo || w.video);
        if (isVideoWork) {
          hasBusStop = true;
          items.push({
            id: w.id, title: w.title, year: y.year, category: w.category, desc: w.desc,
            src: wallImgs[0] || null, posters: wallImgs.filter(Boolean), pages: w.pages || [],
            isVideo: true, isBusStop: true, video: w.video || null, busTags: w.busTags || '',
            starred: !!w.starred,
            groupId: w.id || `${y.year}-${seedCounter}`,
            panelIdx: 0, panelCount: 1,
            seed: seedCounter++, featured: true,
          });
        } else {
          const midPanel = Math.floor((wallImgs.length - 1) / 2);
          wallImgs.forEach((pSrc, pi) => {
            items.push({
              id: w.id, title: w.title, year: y.year, category: w.category, desc: w.desc,
              src: pSrc, posters: wallImgs.filter(Boolean), pages: w.pages || [],
              // 多连板作品若设为星标，仅在中间展板触发一次停步思考，不重复触发
              starred: !!w.starred && pi === midPanel,
              groupId: w.id || `${y.year}-${seedCounter}`,
              panelIdx: pi,
              panelCount: wallImgs.length,
              seed: seedCounter++, featured: true,
            });
          });
        }
      }
      for (const e of (y.extras || [])) {
        items.push({
          title: e.title || `${y.year} · 展板`, year: y.year, category: e.category || '展板',
          desc: e.desc || '', src: e.src, pages: [], starred: false,
          seed: seedCounter++, featured: false,
        });
      }
      let filler = 0;
      while (items.length < CONFIG.minItemsPerYear) {
        items.push({
          title: `${y.year} · A3 展板 ${String(++filler).padStart(2, '0')}`,
          year: y.year, category: '海报', desc: '年度平面与展陈设计档案。',
          src: null, pages: [], starred: false, seed: seedCounter++, featured: false, placeholder: true,
        });
      }
      await Promise.all(items.map(async (it, k) => {
        if (it.isBusStop) {
          // 公交站视频作品：上传了左侧海报才加载图片，未上传则保留模型内置复古站牌
          it.tex = it.src ? await this.loadImage(it.src) : null;
          it.aspect = 4.64 / 3.05;
          return;
        }
        const shape = it.src ? 'custom' : defaultShapes[(yi + k) % defaultShapes.length];
        it.shape = shape;
        let tex = it.src ? await this.loadImage(it.src) : null;
        if (!tex) tex = makePosterTexture(it.seed, shape === 'custom' ? 'portrait' : shape);
        it.tex = tex;
        const img = tex.image;
        // 真实读取上传图片的宽高比(A3 竖版约 0.707，宽连板如 2.0~3.2 全部自适应)
        it.aspect = img && img.width ? img.width / img.height : 0.707;
      }));
      out.push({
        key: String(y.year), label: String(y.year), year: y.year, isIntro: false,
        headline: y.headline || [`${y.year}。`, '持续创作中。'],
        items,
      });
    }
    if (hasBusStop) await this.loadBusStopModel();
    return out;
  }

  async loadBusStopModel() {
    if (this.busStopGltf) return this.busStopGltf;
    try {
      this.busStopGltf = await this._busStopLoader.loadAsync('assets/models/bus_stop.glb');
    } catch (e) {
      console.warn('[scene] bus_stop.glb load failed', e);
      this.busStopGltf = null;
    }
    return this.busStopGltf;
  }

  /** 微信（iOS/安卓）与移动端视频预热解锁：在 WeixinJSBridgeReady 或首次触屏时统一解锁公交站视频播放权限 */
  _setupWeChatVideoUnlock() {
    if (this._wxUnlockBound) return;
    this._wxUnlockBound = true;
    const unlockAll = () => {
      if (!this.busVideos.length) return;
      for (const bv of this.busVideos) {
        if (bv.unlocked) continue;
        try {
          const pr = bv.vid.play();
          if (pr && typeof pr.then === 'function') {
            pr.then(() => {
              bv.unlocked = true;
              if (!bv.playing) bv.vid.pause();
            }).catch(() => {});
          } else {
            bv.unlocked = true;
            if (!bv.playing) bv.vid.pause();
          }
        } catch {}
      }
    };
    this._unlockBusVideos = unlockAll;
    const onWxReady = () => {
      if (window.WeixinJSBridge?.invoke) {
        try { window.WeixinJSBridge.invoke('getNetworkType', {}, unlockAll); } catch { unlockAll(); }
      } else {
        unlockAll();
      }
    };
    document.addEventListener('WeixinJSBridgeReady', onWxReady, false);
    const onGesture = () => {
      unlockAll();
      if (this.busVideos.length && this.busVideos.every((b) => b.unlocked)) {
        window.removeEventListener('touchstart', onGesture, true);
        window.removeEventListener('pointerdown', onGesture, true);
      }
    };
    window.addEventListener('touchstart', onGesture, { capture: true, passive: true });
    window.addEventListener('pointerdown', onGesture, { capture: true, passive: true });
  }

  _getBusVideoHost() {
    let host = document.getElementById('busVideoHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'busVideoHost';
      // 必须保持在视口内非 display:none（2px 极微透明），iOS 微信 WKWebView 才会持续硬件解码视频帧
      host.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.001;pointer-events:none;overflow:hidden;z-index:-1;';
      document.body.appendChild(host);
    }
    return host;
  }

  disposeBusVideos() {
    for (const bv of this.busVideos) {
      try {
        bv.vid.pause();
        bv.vid.removeAttribute('src');
        bv.vid.load();
        bv.vid.remove();
      } catch {}
      bv.vTex?.dispose();
    }
    this.busVideos = [];
  }

  async buildSegments() {
    const segDefs = await this.prepareSegmentsData();
    this.disposeBusVideos();
    for (const s of this.segs) { this.scene.remove(s.group); s.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    for (const lp of this.lampPosts) this.scene.remove(lp.group);
    this.segs = []; this.lampPosts = []; this.posterMeshes = []; this.propCats = [];

    const wallTexCache = {};
    let P = 0;
    const gapRand = (i) => CONFIG.posterGap[0] + (((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1) * (CONFIG.posterGap[1] - CONFIG.posterGap[0]);

    segDefs.forEach((def, si) => {
      const theme = this.themes[si % this.themes.length];
      const group = new THREE.Group();
      const items = def.items;
      let L = 0;

      if (def.isIntro) {
        // 对齐参考图 1：横平竖直两排紧密贴墙（零贴歪），每 4 列成一组、组间留出水泥墙与路灯呼吸感，
        // 组内列与列紧贴或轻微压边（1~3cm），上下排高低自然微错落，墙顶与墙脚保留完整清水混凝土空间
        const hash = (n) => (((Math.sin(n * 127.1 + 311.7) * 43758.5453) % 1) + 1) % 1;
        const cols = Math.ceil(items.length / 2);
        let u = 1.25;
        for (let c = 0; c < cols; c++) {
          const topIdx = c * 2;
          const botIdx = c * 2 + 1;
          const topIt = items[topIdx];
          const botIt = items[botIdx];

          const colBaseW = 0.88 + (hash(c * 7 + 1) - 0.5) * 0.14;
          const ySplit = 1.84 + (hash(c * 7 + 2) - 0.5) * 0.14; // 上下排分界微错落
          const vGap = 0.035 + hash(c * 7 + 3) * 0.03;

          if (topIt) {
            const asp = Math.min(1.15, Math.max(0.62, topIt.aspect || 0.707));
            const w = colBaseW;
            const h = Math.min(1.26, Math.max(0.94, w / asp));
            topIt.w = w; topIt.h = h;
            topIt.u = u + w / 2;
            topIt.customY = ySplit + vGap / 2 + h / 2;
            topIt.customZOff = (c % 2) * 0.004;
            topIt.collage = true;
          }
          if (botIt) {
            const asp = Math.min(1.15, Math.max(0.62, botIt.aspect || 0.707));
            const w = colBaseW * (0.96 + hash(c * 7 + 4) * 0.07);
            const h = Math.min(1.24, Math.max(0.92, w / asp));
            botIt.w = w; botIt.h = h;
            botIt.u = u + w / 2 + (hash(c * 7 + 5) - 0.5) * 0.04;
            botIt.customY = ySplit - vGap / 2 - h / 2;
            botIt.customZOff = ((c + 1) % 2) * 0.004 + 0.002;
            botIt.collage = true;
          }

          // 每 4 列形成一个视觉海报群组，组间留出呼吸间距（0.62），组内紧密拼贴（-0.02 ~ +0.05 微压边或细缝）
          const isGroupEnd = (c + 1) % 4 === 0 && c < cols - 1;
          const hGap = isGroupEnd ? 0.62 : (-0.015 + hash(c * 7 + 6) * 0.065);
          u += colBaseW + hGap;
        }
        L = u + 1.3;
      } else {
        // 年份展示墙：自适应 A3 竖版与宽连板比例，支持同一作品 2~3 张多连板紧挨成组排布，以及贴墙公交站视频作品！
        let u = 2.0;
        items.forEach((it, k) => {
          if (it.isBusStop) {
            if (k > 0) u += 0.4;
            const w = 5.25;
            const h = 3.05;
            it.w = w; it.h = h;
            it.u = u + w / 2;
            u += w + 1.25;
            return;
          }
          const asp = it.aspect || 0.707;
          const isMulti = (it.panelCount || 1) > 1;
          let h, w;
          if (asp >= 1.25) {
            // 横版/宽连板展板：按视觉舒适高度展开，最宽支持 4.6 单位(适配两连/三连板)
            h = asp > 2.2 ? 1.85 : 2.08;
            w = Math.min(4.6, h * asp);
            h = w / asp;
          } else {
            // A3 竖版或方版：同一作品多连板保持等高齐平，星标代表作略微大气
            h = isMulti ? 2.38 : (it.starred ? 2.55 : (it.featured ? 2.4 : 2.22));
            w = h * asp;
          }
          it.w = w; it.h = h;
          it.u = u + w / 2;
          if (isMulti) it.customY = CONFIG.posterY;
          const next = items[k + 1];
          const sameWork = next && it.groupId && next.groupId === it.groupId;
          // 同作品连板之间仅留 0.14 紧凑展陈缝隙；不同作品之间保持正常呼吸间距
          u += w + (sameWork ? 0.14 : gapRand(it.seed + k));
        });
        L = u + 1.6;
      }

      // Poly Haven 真实扫描 PBR 墙体(清水混凝土 / 复古红砖 / 校园抹灰)
      if (!wallTexCache[theme.wall]) wallTexCache[theme.wall] = loadPBRTextures(theme.wall, this.manager, this.maxAniso);
      const baseWT = wallTexCache[theme.wall];
      const tile = theme.wall === 'panel' ? 2.6 : 3.4;
      const cloneT = (src) => { const t = src.clone(); t.needsUpdate = true; t.repeat.set(L / tile, CONFIG.wallH / tile); t.anisotropy = this.maxAniso; return t; };
      const tint = theme.wall === 'campus' ? '#c8cee0' : theme.wall === 'concrete' ? '#8c9ba6' : '#e6ccb8';
      const wallMat = new THREE.MeshStandardMaterial({
        color: tint,
        map: cloneT(baseWT.map),
        normalMap: cloneT(baseWT.normalMap),
        roughnessMap: cloneT(baseWT.roughnessMap),
        normalScale: new THREE.Vector2(1.15, 1.15),
        roughness: 0.92,
        metalness: 0.02,
      });
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(L, CONFIG.wallH), wallMat);
      wall.position.set(-L / 2, CONFIG.wallH / 2, CONFIG.wallZ);
      wall.receiveShadow = true;
      group.add(wall);

      // 墙顶压顶石 / 踢脚线 / 分段立柱全部接入真实混凝土 PBR 贴图，不再显得纯色虚假
      const mkTrimMat = (tintHex, rx, ry) => {
        const m = this.trimPBR.map.clone(); m.needsUpdate = true; m.repeat.set(rx, ry); m.anisotropy = this.maxAniso;
        const n = this.trimPBR.normalMap.clone(); n.needsUpdate = true; n.repeat.set(rx, ry); n.anisotropy = this.maxAniso;
        const ro = this.trimPBR.roughnessMap.clone(); ro.needsUpdate = true; ro.repeat.set(rx, ry);
        return new THREE.MeshStandardMaterial({ color: tintHex, map: m, normalMap: n, roughnessMap: ro, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.88 });
      };
      const capColor = theme.wall === 'panel' ? '#b0947d' : theme.wall === 'campus' ? '#9ea5ba' : '#65727d';
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L, 0.2, 0.42), mkTrimMat(capColor, L / 2.2, 0.25));
      cap.position.set(-L / 2, CONFIG.wallH + 0.06, CONFIG.wallZ + 0.08); cap.receiveShadow = true;
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(L, 0.3, 0.16), mkTrimMat('#4d525c', L / 2.2, 0.3));
      plinth.position.set(-L / 2, 0.15, CONFIG.wallZ + 0.08); plinth.receiveShadow = true;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.62, CONFIG.wallH + 0.26, 0.6), mkTrimMat(capColor, 0.45, 2.1));
      pillar.position.set(-L, (CONFIG.wallH + 0.26) / 2, CONFIG.wallZ + 0.14); pillar.receiveShadow = true;
      group.add(cap, plinth, pillar);

      group.add(this.buildSkylineForSegment(L, si));

      // 挂海报 & 贴墙公交站视频展位
      const segObj = { P, L, items, group, theme, index: si, label: def.label, headline: def.headline, isIntro: def.isIntro };
      items.forEach((it, k) => {
        if (it.isBusStop) {
          const bs = this.makeBusStop(it, segObj);
          const pz = CONFIG.wallZ + 0.01;
          bs.position.set(-it.u, 0, pz);
          bs.userData.baseZ = pz;
          group.add(bs);
          return;
        }
        const p = this.makePoster(it, k, theme.wall);
        const py = it.customY ?? (CONFIG.posterY + ((k % 3) - 1) * 0.04);
        const pz = CONFIG.wallZ + 0.022 + (it.customZOff || 0);
        p.position.set(-it.u, py, pz);
        p.userData.baseZ = pz;
        group.add(p);
      });

      // 2024 / 2025 / 2026 各段专属建筑立面与氛围细化（全部避让海报区域）
      if (theme.wall === 'campus' && !def.isIntro) {
        this.addCampusWallDetails(group, L);
      } else if (theme.wall === 'panel') {
        this.addBrickWallIvy(group, L, items);
      } else if (theme.wall === 'concrete' && !def.isIntro) {
        this.addConcreteWallDetails(group, L);
      }

      this.scene.add(group);
      this.segs.push(segObj);
      P += L;
    });
    this.T = P;

    // 收集所有公交站的世界坐标区间，让路灯自动避让公交站与右侧独立站牌（绝不穿顶棚）
    const busZones = [];
    for (const s of this.segs) {
      for (const it of s.items) {
        if (it.isBusStop) busZones.push({ min: s.P + it.u - 3.05, max: s.P + it.u + 3.15, mid: s.P + it.u });
      }
    }

    // 固定在世界里的路灯
    const count = Math.max(4, Math.round(this.T / CONFIG.lampSpacing));
    const step = this.T / count;
    for (let i = 0; i < count; i++) {
      let u = i * step + 1.8;
      for (const bz of busZones) {
        if (u > bz.min && u < bz.max) {
          u = u >= bz.mid ? bz.max + 0.35 : bz.min - 0.35;
        }
      }
      u = mod(u, this.T);
      const segIdx = this.segs.findIndex((s) => u >= s.P && u < s.P + s.L);
      const style = this.themes[Math.max(0, segIdx) % this.themes.length].lampStyle;
      const lp = this.makeLampPost(style);
      lp.u = u;
      lp.group.position.set(0, 0, CONFIG.lampZ);
      this.scene.add(lp.group);
      this.lampPosts.push(lp);
    }
    // 全程仅点缀 2 盏极简暖光下照壁灯（自动挑选远离路灯且避开全部海报的空白墙面，营造柔和微光氛围）
    this.addWallSconces();

    // 若自定义道具模型已加载，则自动重新挂载到重建后的各年份路段(避让路灯防遮挡)
    if (this.streetLife?.loaded) this.streetLife.populateSegments(this.segs, this.lampPosts);
  }

  /** 创建一盏极简哑光黑下照壁灯（带暖金柔光晕 + 短距低开销 PointLight 照亮墙面质感） */
  makeWallSconce() {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.45, metalness: 0.65 });

    // 墙面圆底座 + 短支架
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.025, 14), metal);
    base.rotation.x = Math.PI / 2;
    base.position.set(0, 0, 0.012);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.11), metal);
    arm.position.set(0, 0.01, 0.065);

    // 穹顶圆柱下照灯罩
    const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.082, 0.12, 16, 1, false), metal);
    hood.position.set(0, -0.02, 0.125);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.065, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), metal);
    cap.position.set(0, 0.04, 0.125);

    // 暖金发光灯底（克制柔和不刺眼）
    const bulb = new THREE.Mesh(
      new THREE.CircleGeometry(0.068, 14),
      new THREE.MeshBasicMaterial({ color: '#f0cb88' }),
    );
    bulb.rotation.x = Math.PI / 2;
    bulb.position.set(0, -0.081, 0.125);

    // 洒在墙面上的柔和下照扇形光斑
    const wash = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 1.65),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: '#f2b163',
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    wash.position.set(0, -0.68, 0.018);

    // 紧邻灯罩下方的微弱暖光柔晕
    const halo = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.52),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: '#f5cc84',
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    halo.position.set(0, -0.14, 0.03);

    // 短距极柔和氛围点光源
    const pt = new THREE.PointLight('#f5b466', 0.95, 2.6, 2.0);
    pt.position.set(0, -0.18, 0.28);

    g.add(base, arm, hood, cap, bulb, wash, halo, pt);
    return g;
  }

  /** 在整条街的 2024 / 2025 两段空白墙面各挑 1 处（远离路灯且不碰海报）挂载壁灯 */
  addWallSconces() {
    const lampUs = this.lampPosts.map((lp) => lp.u);
    const targetSegs = [1, 2]; // 仅 2024 与 2025 各放 1 盏（全程共 2 盏）
    for (const si of targetSegs) {
      const seg = this.segs[si];
      if (!seg || !seg.items?.length) continue;
      const L = seg.L;
      const sorted = [...seg.items].sort((a, b) => a.u - b.u);
      // 收集本段所有可放壁灯的空白墙面候选点（作品空隙 + 段尾留白）
      const candidates = [];
      for (let i = 0; i < sorted.length - 1; i++) {
        const gStart = sorted[i].u + sorted[i].w / 2 + 0.25;
        const gEnd = sorted[i + 1].u - sorted[i + 1].w / 2 - 0.25;
        if (gEnd - gStart >= 0.45) candidates.push((gStart + gEnd) / 2);
      }
      const tailStart = sorted[sorted.length - 1].u + sorted[sorted.length - 1].w / 2 + 0.32;
      if (L - tailStart >= 0.55) candidates.push(Math.min(L - 0.55, tailStart + 0.28));

      if (!candidates.length) continue;
      // 选择距离所有路灯最远的那个空白位置
      let bestU = candidates[0], bestDist = -1;
      for (const u of candidates) {
        const worldU = seg.P + u;
        const minLampD = lampUs.reduce((m, lu) => Math.min(m, Math.abs(worldU - lu)), 99);
        if (minLampD > bestDist) { bestDist = minLampD; bestU = u; }
      }
      // 确保至少离最近路灯有 2.0 以上距离
      if (bestDist < 1.8) continue;

      const sconce = this.makeWallSconce();
      sconce.position.set(-bestU, 2.58, CONFIG.wallZ + 0.01);
      seg.group.add(sconce);
    }
  }

  /** 2024 校园蓝调墙细节（参考图 1）：建筑竖向分格缝 + 左侧暖光玻璃砖竖窗 + 右上探出枝叶 */
  addCampusWallDetails(group, L) {
    // 1. 建筑竖向石材/抹灰分格缝叠加层
    const bayTex = this.campusBayTex.clone();
    bayTex.needsUpdate = true;
    bayTex.repeat.set(Math.max(2, L / 2.6), 1);
    const bayMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(L, CONFIG.wallH),
      new THREE.MeshBasicMaterial({ map: bayTex, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    bayMesh.position.set(-L / 2, CONFIG.wallH / 2, CONFIG.wallZ + 0.004);
    group.add(bayMesh);

    // 2. 顶部压顶石下方深色建筑凹槽线条（增强层次与顶部阴影感）
    const reveal = new THREE.Mesh(
      new THREE.BoxGeometry(L, 0.06, 0.06),
      new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.9 }),
    );
    reveal.position.set(-L / 2, CONFIG.wallH - 0.05, CONFIG.wallZ + 0.03);
    group.add(reveal);

    // 3. 左侧磨砂玻璃砖暖光竖窗（位于海报起点 u=2.0 左侧安全区 u=0.82）
    const winU = 0.82, winW = 0.56, winH = 2.68, winY = 1.66;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#242220', roughness: 0.55, metalness: 0.35 });
    const recess = new THREE.Mesh(new THREE.BoxGeometry(winW + 0.14, winH + 0.14, 0.09), frameMat);
    recess.position.set(-winU, winY, CONFIG.wallZ + 0.025);
    const glass = new THREE.Mesh(
      new THREE.PlaneGeometry(winW, winH),
      new THREE.MeshBasicMaterial({ map: this.glassBlockTex }),
    );
    glass.position.set(-winU, winY, CONFIG.wallZ + 0.072);
    // 暖光漫反射光晕（洒在相邻墙面与下方人行道，无额外光源开销）
    const glowWash = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 3.2),
      new THREE.MeshBasicMaterial({
        map: this.glowTex, color: '#ffbe68', transparent: true, opacity: 0.28,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    glowWash.position.set(-winU, winY - 0.15, CONFIG.wallZ + 0.085);
    group.add(recess, glass, glowWash);
  }

  /** 2026 暗夜清水混凝土墙细节：安藤风模板拼缝与对拉螺栓孔 + 工业金属暗门与暖光竖灯带 */
  addConcreteWallDetails(group, L) {
    // 1. 清水混凝土模板拼缝 + 2x2 对拉螺栓孔叠加层
    const formTex = this.concreteFormTex.clone();
    formTex.needsUpdate = true;
    formTex.repeat.set(Math.max(2, L / 2.8), 1.35);
    const formMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(L, CONFIG.wallH),
      new THREE.MeshBasicMaterial({ map: formTex, transparent: true, opacity: 0.92, depthWrite: false }),
    );
    formMesh.position.set(-L / 2, CONFIG.wallH / 2, CONFIG.wallZ + 0.005);
    group.add(formMesh);

    // 2. 段首凹嵌式工业金属暗门 + 竖向暖光灯带
    const doorU = 0.84, doorW = 0.84, doorH = 2.66, doorY = 1.48;
    const frameMat = new THREE.MeshStandardMaterial({ color: '#14181f', roughness: 0.65, metalness: 0.45 });
    const leafMat = new THREE.MeshStandardMaterial({ color: '#232830', roughness: 0.52, metalness: 0.55 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.16, doorH + 0.12, 0.11), frameMat);
    frame.position.set(-doorU, doorY, CONFIG.wallZ + 0.025);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH - 0.06, 0.06), leafMat);
    leaf.position.set(-doorU, doorY - 0.02, CONFIG.wallZ + 0.055);
    for (let li = 0; li < 4; li++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(doorW * 0.66, 0.025, 0.03), frameMat);
      slat.position.set(-doorU, 0.42 + li * 0.065, CONFIG.wallZ + 0.088);
      group.add(slat);
    }
    const slit = new THREE.Mesh(
      new THREE.BoxGeometry(0.032, 0.92, 0.03),
      new THREE.MeshBasicMaterial({ color: '#ffd08a' }),
    );
    slit.position.set(-(doorU + doorW * 0.43), doorY + 0.34, CONFIG.wallZ + 0.095);
    const slitGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 2.2),
      new THREE.MeshBasicMaterial({
        map: this.glowTex, color: '#ffae52', transparent: true, opacity: 0.32,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    slitGlow.position.set(-(doorU + doorW * 0.46), doorY + 0.25, CONFIG.wallZ + 0.105);
    group.add(frame, leaf, slit, slitGlow);
  }

  /** 2025 复古红砖墙专属爬山虎：双层立体叶丛 + 砖墙真实投影，只挂在压顶石、空隙与立柱旁，绝不遮挡海报 */
  addBrickWallIvy(group, L, items) {
    const makeCurvedGeo = (w, h, uPos, liftMul = 1) => {
      const geo = new THREE.PlaneGeometry(w, h, 4, 5);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const nx = pos.getX(i) / (w / 2);
        const ny = pos.getY(i) / (h / 2);
        const topLip = Math.max(0, ny - 0.55) * 0.16 * liftMul;
        const tipLift = Math.max(0, -ny - 0.35) * 0.08 * liftMul;
        const ripple = Math.sin(nx * 2.6 + uPos) * 0.022 * liftMul;
        pos.setZ(i, topLip + tipLift + ripple);
      }
      geo.computeVertexNormals();
      return geo;
    };

    const makeCluster = (tex, w, h, uPos, topY, zOff = 0.055, flipX = false, thick = false) => {
      // 1. 投射在红砖墙面上的真实剪影柔影（向右下微偏移，匹配高处路灯受光方向）
      const shadowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 1.03, h * 1.03),
        new THREE.MeshBasicMaterial({
          map: tex, color: '#050404', transparent: true, opacity: 0.46, depthWrite: false,
        }),
      );
      if (flipX) shadowMesh.scale.x = -1;
      shadowMesh.position.set(-uPos - 0.045, topY - h / 2 - 0.085, CONFIG.wallZ + 0.012);
      group.add(shadowMesh);

      // 2. 厚重处增加一层暗部底叶（制造前后重叠的 3D 植物体积感）
      if (thick) {
        const backMesh = new THREE.Mesh(
          makeCurvedGeo(w * 0.98, h * 0.97, uPos + 1.3, 0.7),
          new THREE.MeshStandardMaterial({
            map: tex, color: '#6b7562', alphaTest: 0.32, roughness: 0.78, side: THREE.DoubleSide,
          }),
        );
        if (flipX) backMesh.scale.x = -1;
        backMesh.position.set(-uPos + 0.03, topY - h / 2 - 0.02, CONFIG.wallZ + Math.max(0.025, zOff - 0.024));
        group.add(backMesh);
      }

      // 3. 前景受光主叶丛
      const frontMesh = new THREE.Mesh(
        makeCurvedGeo(w, h, uPos, 1.0),
        new THREE.MeshStandardMaterial({
          map: tex, alphaTest: 0.32, roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide,
        }),
      );
      if (flipX) frontMesh.scale.x = -1;
      frontMesh.position.set(-uPos, topY - h / 2, CONFIG.wallZ + zOff);
      frontMesh.receiveShadow = true;
      group.add(frontMesh);
    };

    // 1. 收集所有海报的横向安全区，找出作品之间的红砖空隙
    const sorted = [...items].sort((a, b) => a.u - b.u);
    const gaps = [];
    if (sorted.length) {
      const leftEdge = sorted[0].u - sorted[0].w / 2;
      if (leftEdge > 0.7) gaps.push({ start: 0.15, end: leftEdge - 0.1 });
      for (let i = 0; i < sorted.length - 1; i++) {
        const gStart = sorted[i].u + sorted[i].w / 2 + 0.08;
        const gEnd = sorted[i + 1].u - sorted[i + 1].w / 2 - 0.08;
        if (gEnd - gStart >= 0.62) gaps.push({ start: gStart, end: gEnd });
      }
      const rightStart = sorted[sorted.length - 1].u + sorted[sorted.length - 1].w / 2 + 0.08;
      if (L - rightStart > 0.7) gaps.push({ start: rightStart, end: L - 0.35 });
    }

    // 2. 在红砖空隙处垂挂双层立体爬山虎藤帘（带砖墙投影，完全不碰海报）
    gaps.forEach((gap, gi) => {
      const gw = gap.end - gap.start;
      const centerU = (gap.start + gap.end) / 2;
      const vineW = Math.min(1.65, Math.max(0.85, gw * 1.08));
      const vineH = 1.45 + (gi % 2) * 0.45;
      const tex = gi % 2 === 0 ? this.ivyTex.drapeA : this.ivyTex.drapeB;
      makeCluster(tex, vineW, vineH, centerU, CONFIG.wallH + 0.12, 0.068, gi % 2 === 1, true);
    });

    // 3. 墙头压顶石沿线点缀浅垂绿藤（同样带投影）
    const topStops = Math.max(3, Math.floor(L / 4.2));
    for (let i = 0; i < topStops; i++) {
      const u = 1.6 + (i + 0.4) * ((L - 3.2) / topStops);
      if (gaps.some((g) => Math.abs((g.start + g.end) / 2 - u) < 1.1)) continue;
      const tex = i % 2 === 0 ? this.ivyTex.drapeB : this.ivyTex.drapeA;
      makeCluster(tex, 1.55, 0.68, u, CONFIG.wallH + 0.14, 0.068, i % 2 === 0, false);
    }

    // 4. 最右侧分段混凝土立柱顶部斜攀一簇双层爬山虎
    makeCluster(this.ivyTex.corner, 1.35, 1.55, L - 0.52, CONFIG.wallH + 0.16, 0.25, false, true);
  }

  /** 路边趣味环境道具：木条铸铁长椅、街头垃圾桶、路边蹲坐晃尾巴小猫(后续也可直接替换为你的 GLB 模型) */
  addStreetProps(group, L, si) {
    this.propCats ||= [];
    const iron = new THREE.MeshStandardMaterial({ color: '#23262e', roughness: 0.48, metalness: 0.68 });
    const wood = new THREE.MeshStandardMaterial({ color: '#6b472d', roughness: 0.78 });

    // 街头圆柱垃圾桶(靠墙边，不挡海报与小人)
    const makeBin = () => {
      const b = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.18, 0.66, 14), iron);
      body.position.y = 0.33;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 14), new THREE.MeshStandardMaterial({ color: '#3b414d', roughness: 0.4, metalness: 0.75 }));
      rim.position.y = 0.68;
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: '#090a0d' }));
      slot.position.set(0, 0.52, 0.18);
      b.add(body, rim, slot);
      return b;
    };

    // 复古木条长椅(贴墙根放置)
    const makeBench = () => {
      const bn = new THREE.Group();
      for (const lx of [-0.62, 0.62]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.42), iron);
        leg.position.set(lx, 0.21, 0);
        const backPost = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.05), iron);
        backPost.position.set(lx, 0.58, -0.18);
        backPost.rotation.x = -0.14;
        bn.add(leg, backPost);
      }
      for (const sz of [-0.12, 0, 0.12]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.1), wood);
        slat.position.set(0, 0.43, sz);
        bn.add(slat);
      }
      for (const sy of [0.58, 0.72]) {
        const bslat = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.09, 0.035), wood);
        bslat.position.set(0, sy, -0.2);
        bslat.rotation.x = -0.14;
        bn.add(bslat);
      }
      return bn;
    };

    // 路边蹲坐的趣味小猫(会轻轻晃动尾巴，后续可一键换你的 3D 舔毛小猫 GLB)
    const makeCat = (furHex = '#d8cec4') => {
      const cat = new THREE.Group();
      const fur = new THREE.MeshStandardMaterial({ color: furHex, roughness: 0.82 });
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), fur);
      body.scale.set(1.0, 1.15, 1.25); body.position.set(0, 0.18, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 12, 10), fur);
      head.position.set(0.06, 0.36, 0.06);
      for (const ex of [-0.065, 0.065]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.08, 4), fur);
        ear.position.set(0.06 + ex, 0.47, 0.06);
        cat.add(ear);
      }
      const tailPivot = new THREE.Group();
      tailPivot.position.set(-0.04, 0.12, -0.14);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.22, 4, 8), fur);
      tail.position.set(0, 0.1, -0.06); tail.rotation.x = -0.5;
      tailPivot.add(tail);
      cat.add(body, head, tailPivot);
      this.propCats.push({ tail: tailPivot, phase: si * 1.9 + Math.random() * 3 });
      return cat;
    };

    const zWall = CONFIG.wallZ + 0.42;
    if (si === 0) {
      const bin = makeBin(); bin.position.set(-1.1, 0, zWall); group.add(bin);
    } else if (si === 1) {
      const bench = makeBench(); bench.position.set(-L * 0.42, 0, zWall); group.add(bench);
      const cat = makeCat('#ddd2c8'); cat.position.set(-L * 0.42 + 0.48, 0.44, zWall + 0.02); group.add(cat);
    } else if (si === 2) {
      const bin = makeBin(); bin.position.set(-1.3, 0, zWall); group.add(bin);
      const cat = makeCat('#e0a96d'); cat.position.set(-L * 0.68, 0, zWall + 0.15); group.add(cat);
    } else {
      const bench = makeBench(); bench.position.set(-L * 0.55, 0, zWall); group.add(bench);
      const bin = makeBin(); bin.position.set(-L * 0.55 - 1.15, 0, zWall); group.add(bin);
    }
  }

  /** 构建贴墙公交站视频展位（复用 D 款炭黑钢公交站 GLB，左侧支持自定义海报覆盖、右侧支持纯粹动态视频屏） */
  makeBusStop(it, segObj) {
    const g = new THREE.Group();
    g.userData = { item: it, lift: 0, noLift: true };

    if (this.busStopGltf?.scene) {
      const model = this.busStopGltf.scene.clone(true);
      model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = false;
        o.receiveShadow = true;
        if (o.material) {
          const matName = o.material.name || '';
          // 1. 左侧站牌/海报灯箱：未上传自定义图则保留内置复古蓝白站牌；上传了则完整替换
          if (o.name === 'Stop_Sign_Print' || matName === 'Route_Sign_Blue_White_Print') {
            if (it.tex) {
              const pTex = it.tex.clone();
              pTex.flipY = false; // glTF UV 原点在左上角
              pTex.colorSpace = THREE.SRGBColorSpace;
              pTex.anisotropy = this.maxAniso;
              pTex.needsUpdate = true;
              o.material = new THREE.MeshStandardMaterial({
                map: pTex,
                color: '#ffffff',
                roughness: 0.62,
                metalness: 0.02,
                envMapIntensity: 0.45,
              });
            }
          } else if (o.name === 'Video_Surface' || matName === 'VIDEO_REPLACE_THIS_MATERIAL') {
            // 2. 右侧 16:9 视频广告屏：纯粹动态视频画面 + 柔和夜街灯箱自发光
            if (it.video) {
              const vid = document.createElement('video');
              vid.src = it.video;
              vid.muted = true;
              vid.defaultMuted = true;
              vid.loop = true;
              vid.autoplay = true;
              vid.playsInline = true;
              vid.setAttribute('muted', '');
              vid.setAttribute('autoplay', '');
              vid.setAttribute('playsinline', '');
              vid.setAttribute('webkit-playsinline', 'true');
              vid.setAttribute('x5-playsinline', 'true');
              vid.setAttribute('x5-video-player-type', 'h5');
              vid.crossOrigin = 'anonymous';
              vid.preload = 'auto';
              this._getBusVideoHost().appendChild(vid);

              const vTex = new THREE.VideoTexture(vid);
              vTex.flipY = false; // glTF UV 原点在左上角
              vTex.colorSpace = THREE.SRGBColorSpace;
              vTex.minFilter = THREE.LinearFilter;
              vTex.magFilter = THREE.LinearFilter;
              vTex.generateMipmaps = false;

              o.material = new THREE.MeshStandardMaterial({
                map: vTex,
                color: '#cfd4dc',
                emissiveMap: vTex,
                emissive: new THREE.Color('#ffffff'),
                emissiveIntensity: 0.54,
                roughness: 0.30,
                metalness: 0.04,
                envMapIntensity: 0.28,
              });
              this.busVideos.push({ vid, vTex, seg: segObj, u: it.u, playing: false, unlocked: false });
              if (window.WeixinJSBridge?.invoke) {
                try { window.WeixinJSBridge.invoke('getNetworkType', {}, () => this._unlockBusVideos?.()); } catch {}
              }
            } else {
              // 暂未上传视频时保留模型默认深色灯箱屏，微调柔和背光
              o.material = o.material.clone();
              o.material.roughness = 0.35;
              o.material.envMapIntensity = 0.5;
            }
          } else if (matName === 'Warm_White_Light_Diffuser') {
            // 顶部双条形暖光灯带保持柔和自发光
            o.material = o.material.clone();
            o.material.emissive = new THREE.Color('#ffdfb0');
            o.material.emissiveIntensity = 1.65;
          } else {
            o.material = o.material.clone();
            o.material.envMapIntensity = 0.72;
          }
        }
      });
      g.add(model);
    }

    // 共享炭黑粉涂钢、不锈钢与深胡桃木材质（与 D 款公交站 100% 统一质感）
    const steelMat = new THREE.MeshStandardMaterial({ color: '#262b31', roughness: 0.52, metalness: 0.68, envMapIntensity: 0.72 });
    const clipMat = new THREE.MeshStandardMaterial({ color: '#8d949c', roughness: 0.38, metalness: 0.82, envMapIntensity: 0.8 });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#5c4332', roughness: 0.68, metalness: 0.04, envMapIntensity: 0.45 });

    // 1) 右侧视频屏正下方：同风格炭黑钢 + 温润木条候车长凳（进深仅 0.42m，绝不挡路）
    const bench = new THREE.Group();
    bench.position.set(0.66, 0, 0.23);
    const legXs = [-0.88, 0, 0.88];
    for (const lx of legXs) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, 0.32), steelMat);
      leg.position.set(lx, 0.21, 0);
      leg.receiveShadow = true;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.36), steelMat);
      foot.position.set(lx, 0.01, 0);
      bench.add(leg, foot);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.045, 0.05), steelMat);
    beam.position.set(0, 0.39, -0.06);
    bench.add(beam);
    // 4 条实木座板（带呼吸缝隙）
    for (let si = 0; si < 4; si++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.032, 0.072), woodMat);
      slat.position.set(0, 0.44, -0.125 + si * 0.084);
      slat.receiveShadow = true;
      bench.add(slat);
    }
    // 后靠背细钢横梁（贴墙侧，不占前景纵深）
    const backRail = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.04, 0.028), steelMat);
    backRail.position.set(0, 0.68, -0.16);
    bench.add(backRail);
    for (const lx of [-0.88, 0.88]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.28, 0.035), steelMat);
      post.position.set(lx, 0.56, -0.16);
      bench.add(post);
    }
    const benchAO = new THREE.Mesh(
      new THREE.PlaneGeometry(2.26, 0.58),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, color: 0x040508, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    benchAO.rotation.x = -Math.PI / 2;
    benchAO.position.set(0, 0.009, 0.02);
    bench.add(benchAO);
    g.add(bench);

    // 2) 右侧对称烟灰窄挡风玻璃（与左侧 Left_Wind_Glass_Return 对称呼应，形成完整候车亭包裹感）
    const rGlass = new THREE.Group();
    rGlass.position.set(2.188, 0, 0);
    const chLead = new THREE.Mesh(new THREE.BoxGeometry(0.032, 2.40, 0.036), steelMat);
    chLead.position.set(0, 1.43, 0.36);
    const chWall = new THREE.Mesh(new THREE.BoxGeometry(0.032, 2.40, 0.036), steelMat);
    chWall.position.set(0, 1.43, 0.09);
    const chTop = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.30), steelMat);
    chTop.position.set(0, 2.62, 0.225);
    const chBot = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.036, 0.30), steelMat);
    chBot.position.set(0, 0.245, 0.225);
    const glassPane = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 2.34, 0.255),
      new THREE.MeshStandardMaterial({
        color: '#2c3540', roughness: 0.14, metalness: 0.12,
        transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.1,
      }),
    );
    glassPane.position.set(0, 1.43, 0.225);
    rGlass.add(chLead, chWall, chTop, chBot, glassPane);
    for (const cy of [0.38, 1.18, 1.98, 2.48]) {
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.055, 0.042), clipMat);
      clamp.position.set(0, cy, 0.28);
      rGlass.add(clamp);
    }
    g.add(rGlass);

    // 3) 右侧外缘：同风格炭黑钢动态箭头路牌立柱（侧挂卡箍零穿模；首牌年份 + 独立路牌标签逗号分隔自动向下逐块叠挂）
    const yrKey = String(it.year || segObj?.label || '2026');
    const rawTags = String(it.busTags || '')
      .split(/[,，]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const bladeTexts = [yrKey, ...(rawTags.length ? rawTags : ['视频作品'])].slice(0, 6);
    this.busArrowTexCache ||= {};

    const pole = new THREE.Group();
    pole.position.set(2.48, 0, 0.34);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 2.58, 14), steelMat);
    shaft.position.y = 1.29;
    const baseFlange = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 0.045, 16), steelMat);
    baseFlange.position.y = 0.022;
    const capBall = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), clipMat);
    capBall.position.y = 2.59;

    const makeArrowBlade = (bw, bh, tex, yPos, emissiveI = 0.14) => {
      const bladeG = new THREE.Group();
      bladeG.position.set(0, yPos, 0);
      // 不锈钢抱箍卡扣（套在立柱上，再引出侧挂箭头牌，真实路牌结构零穿模）
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, bh * 0.62, 14), clipMat);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(0.055, bh * 0.48, 0.032), steelMat);
      neck.position.set(0.045, 0, 0);

      // 立体箭头钢板背框
      const tip = bh * 0.42;
      const depth = 0.024;
      const shape = new THREE.Shape();
      shape.moveTo(0, -bh / 2);
      shape.lineTo(bw - tip, -bh / 2);
      shape.lineTo(bw, 0);
      shape.lineTo(bw - tip, bh / 2);
      shape.lineTo(0, bh / 2);
      shape.closePath();
      const bodyGeo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
      const body = new THREE.Mesh(bodyGeo, steelMat);
      body.position.set(0.06, 0, -depth / 2);

      // 正反两面箭头贴图面板（精确对齐箭头轮廓与 UV）
      const faceGeo = new THREE.ShapeGeometry(shape);
      const posAttr = faceGeo.attributes.position;
      const uvAttr = faceGeo.attributes.uv;
      for (let i = 0; i < posAttr.count; i++) {
        uvAttr.setXY(i, posAttr.getX(i) / bw, (posAttr.getY(i) + bh / 2) / bh);
      }
      uvAttr.needsUpdate = true;
      const faceMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: emissiveI,
        roughness: 0.44,
        metalness: 0.06,
      });
      const frontFace = new THREE.Mesh(faceGeo, faceMat);
      frontFace.position.set(0.06, 0, depth / 2 + 0.002);
      const backFace = new THREE.Mesh(faceGeo, faceMat);
      backFace.rotation.y = Math.PI;
      backFace.position.set(0.06 + bw, 0, -depth / 2 - 0.002);

      bladeG.add(collar, neck, body, frontFace, backFace);
      return bladeG;
    };

    const bh = 0.21;
    const stepY = 0.275;
    bladeTexts.forEach((label, bi) => {
      const isYear = bi === 0;
      const cacheKey = `${isYear ? 'Y' : (bi % 2)}:${label}`;
      if (!this.busArrowTexCache[cacheKey]) {
        this.busArrowTexCache[cacheKey] = makeBusStopArrowTexture(label, { isYear, variant: bi - 1 });
      }
      const { tex, aspect } = this.busArrowTexCache[cacheKey];
      const bw = Math.min(0.96, Math.max(0.56, bh * aspect));
      const blade = makeArrowBlade(bw, bh, tex, 2.36 - bi * stepY, isYear ? 0.16 : 0.12);
      pole.add(blade);
    });
    const poleAO = new THREE.Mesh(
      new THREE.PlaneGeometry(0.44, 0.44),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, color: 0x040508, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    poleAO.rotation.x = -Math.PI / 2;
    poleAO.position.y = 0.009;
    pole.add(shaft, baseFlange, capBall, poleAO);
    g.add(pole);

    // 4) 地面磨损候车区标线（BUS STOP · 候车区，克制低透明度自然融入石板人行道）
    if (!this.busMarkTex) this.busMarkTex = makeBusStopGroundMarkingTexture();
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(4.35, 0.72),
      new THREE.MeshBasicMaterial({
        map: this.busMarkTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0.05, 0.011, 0.86);
    g.add(mark);

    // 5) 雨棚双灯带零开销暖光氛围晕（墙面柔光洗墙 + 地面暖色落地光斑，不新增实时光源）
    for (const gx of [-0.85, 0.85]) {
      const floorPool = new THREE.Mesh(
        new THREE.PlaneGeometry(2.35, 1.35),
        new THREE.MeshBasicMaterial({
          map: this.glowTex, color: '#ffcf94', transparent: true, opacity: 0.16,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      floorPool.rotation.x = -Math.PI / 2;
      floorPool.position.set(gx, 0.013, 0.42);
      g.add(floorPool);

      const wallWash = new THREE.Mesh(
        new THREE.PlaneGeometry(2.1, 1.45),
        new THREE.MeshBasicMaterial({
          map: this.glowTex, color: '#ffd9a8', transparent: true, opacity: 0.12,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }),
      );
      wallWash.position.set(gx, 2.25, 0.024);
      g.add(wallWash);
    }

    // 底部贴地接触 AO 软影（消除钢柱悬浮感）
    const ao = new THREE.Mesh(
      new THREE.PlaneGeometry(4.9, 0.92),
      new THREE.MeshBasicMaterial({
        map: this.shadowTex, color: 0x040508, transparent: true, opacity: 0.52, depthWrite: false,
      }),
    );
    ao.rotation.x = -Math.PI / 2;
    ao.position.set(0, 0.008, 0.28);
    g.add(ao);

    // 隐形点击/悬停检测面（覆盖整个站牌与视频屏，hover 弹出「查看 VIEW」，点击进入大屏有声播放器）
    const hitPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(4.56, 2.75),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    hitPlane.position.set(0, 1.52, 0.38);
    hitPlane.userData.poster = g;
    g.add(hitPlane);
    this.posterMeshes.push(hitPlane);
    return g;
  }

  makePoster(it, k, wallType = 'concrete') {
    const g = new THREE.Group();
    const w = it.w, h = it.h;
    const seed = (it.seed || 1) + k * 13;
    const isCollage = !!it.collage;

    // 接触投影（柔和贴墙）
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.06, h * 1.05),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, opacity: isCollage ? 0.36 : 0.46, depthWrite: false, color: 0x000000 }),
    );
    sh.position.set(0.028, -0.036, -0.008);

    // 细分纸张网格：克制的微翘边 + 浆糊自然微鼓 + 红砖墙横缝微起伏
    const geo = new THREE.PlaneGeometry(w, h, 14, 18);
    geo.setAttribute('uv1', geo.attributes.uv);
    const pos = geo.attributes.position;
    const ph = seed * 1.73;
    const cCurl = [
      0.25 + (((Math.sin(seed * 11.3) * 43758.5) % 1) + 1) % 1 * 0.65,
      0.25 + (((Math.sin(seed * 23.7) * 43758.5) % 1) + 1) % 1 * 0.65,
      0.35 + (((Math.sin(seed * 37.1) * 43758.5) % 1) + 1) % 1 * 0.75,
      0.35 + (((Math.sin(seed * 53.9) * 43758.5) % 1) + 1) % 1 * 0.75,
    ];
    const b1x = Math.sin(ph) * 0.42, b1y = Math.cos(ph * 0.8) * 0.42;
    const b2x = Math.cos(ph * 1.3) * 0.46, b2y = Math.sin(ph * 1.1) * 0.46;
    const curlAmp = isCollage ? 0.022 : (wallType === 'panel' ? 0.032 : 0.026);

    for (let i = 0; i < pos.count; i++) {
      const nx = pos.getX(i) / (w / 2), ny = pos.getY(i) / (h / 2);
      const ci = (ny > 0 ? 0 : 2) + (nx > 0 ? 0 : 1);
      const corner = Math.pow(Math.abs(nx), 4.6) * Math.pow(Math.abs(ny), 4.6);
      let z = curlAmp * corner * cCurl[ci];
      // 纸面柔和波纹
      z += 0.006 * Math.sin(nx * 3.1 + ph) * Math.cos(ny * 2.5 + ph * 0.7);
      // 局部浆糊湿贴微气泡
      const d1 = (nx - b1x) ** 2 + (ny - b1y) ** 2;
      const d2 = (nx - b2x) ** 2 + (ny - b2y) ** 2;
      z += 0.0075 * Math.exp(-d1 * 7.5) + 0.0055 * Math.exp(-d2 * 9.0);
      // 2025 红砖墙：纸面顺着横向砖缝产生细微凹凸起伏
      if (wallType === 'panel' && !isCollage) {
        z += 0.0035 * Math.sin(ny * Math.PI * 8.5 + ph * 0.3);
      }
      pos.setZ(i, z);
    }
    geo.computeVertexNormals();

    // 按墙体类型匹配专属法线；每组仅偶尔 1~2 张（约 20%）带极轻微边缘磨损，其余保持干净直边！
    const maps = this.posterMaps;
    const normalMap = isCollage
      ? maps.normals.collage
      : (wallType === 'panel' ? maps.normals.brick : wallType === 'campus' ? maps.normals.campus : maps.normals.concrete);
    const normalScale = isCollage
      ? 0.92
      : (wallType === 'panel' ? 1.22 : wallType === 'campus' ? 0.72 : 0.82);

    const hasSubtleWear = isCollage ? (k % 5 === 1) : (k % 4 === 2);
    const wearPool = hasSubtleWear ? maps.wear.subtle : maps.wear.clean;
    const wear = wearPool[seed % wearPool.length];

    const is2024Campus = wallType === 'campus' && !isCollage;
    // 真实印刷纸在夜街里的物理反射率约 0.85（用微收敛纸底色防止白底展板在路灯下过曝失色）
    const matOpts = {
      color: is2024Campus ? '#d8d4cc' : (wallType === 'panel' && !isCollage ? '#e2ddd4' : '#e6e3dc'),
      map: it.tex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: it.tex,
      emissiveIntensity: 0.05,
      normalMap,
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughness: 1.0,
      roughnessMap: wear.roughnessMap,
      aoMap: wear.aoMap,
      aoMapIntensity: isCollage ? 0.28 : (wallType === 'panel' ? 0.32 : 0.22),
      metalness: 0.0,
    };
    if (wear.alphaMap) {
      matOpts.alphaMap = wear.alphaMap;
      matOpts.alphaTest = 0.48;
    }

    const mat = new THREE.MeshStandardMaterial(matOpts);
    // 针对所有正式作品展板做极克制的印刷色彩保真（2024 白底展板再略多压一档高光、提饱和度，彻底防发白过曝）
    if (!isCollage) {
      const sat = is2024Campus ? '1.30' : '1.14';
      const con = is2024Campus ? '1.18' : '1.08';
      const hiSoft = is2024Campus ? '0.90' : '0.95';
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 _c = diffuseColor.rgb;
          _c = clamp((_c - 0.5) * ${con} + 0.5, 0.0, 1.0);
          float _l = dot(_c, vec3(0.2126, 0.7152, 0.0722));
          _c = clamp(mix(vec3(_l), _c, ${sat}), 0.0, 1.0);
          diffuseColor.rgb = _c * ${hiSoft};`,
        );
      };
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.userData.poster = g;
    g.userData = { item: it, lift: 0, mesh };
    g.add(sh, mesh);

    // 全部海报横平竖直（零贴歪）
    g.rotation.z = 0;

    // 差异化粘贴胶带（年份展示墙）
    if (!isCollage) {
      const tapeColor = wallType === 'panel' ? '#c8a574' : wallType === 'campus' ? '#e8d9a8' : '#262a33';
      const tapeOpacity = wallType === 'concrete' ? 0.82 : 0.7;
      const tapeMat = new THREE.MeshStandardMaterial({ color: tapeColor, transparent: true, opacity: tapeOpacity, roughness: 0.48 });
      for (const s of [-1, 1]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.076, 0.008), tapeMat);
        t.position.set(s * (w / 2 - 0.09), h / 2 - 0.045, 0.014);
        t.rotation.z = s * 0.66;
        g.add(t);
      }
    }

    this.posterMeshes.push(mesh);
    return g;
  }

  dwellFactor(o) {
    let f = 1;
    for (const s of this.segs) {
      if (s.isIntro) continue;
      for (const it of s.items) {
        if (!it.featured) continue;
        const pf = s.P + it.u;
        const d = Math.abs(mod(o - pf + this.T / 2, this.T) - this.T / 2);
        f = Math.min(f, 1 - CONFIG.dwellSlow * (1 - smooth(0, CONFIG.dwellRadius, d)));
      }
    }
    return f;
  }

  setPaused(p) {
    this.paused = p;
    if (p && this.starState) {
      this.starState = null;
      this.walker?.setThinking(false);
      this.cb.onStarPause?.(null);
    }
  }
  addBoost(v) {
    if (Math.abs(v) > 0.02 && this.starState) {
      this.starState = null;
      this.walker?.setThinking(false);
      this.cb.onStarPause?.(null);
    }
    this.boost = THREE.MathUtils.clamp(this.boost + v, -3.5, 5);
  }

  jumpToSegment(i) {
    const s = this.segs[i];
    if (!s) return;
    if (this.starState) {
      this.starState = null;
      this.walker?.setThinking(false);
      this.cb.onStarPause?.(null);
    }
    this.visitedStars.clear();
    const target = s.P + (s.isIntro ? 2.2 : 2.6);
    let delta = mod(target - this.o, this.T);
    if (delta < 2.2) delta += this.T;
    this.tween = { from: this.o, to: this.o + delta, t: 0, dur: Math.min(2.6, 1.1 + delta / 22) };
  }

  updateWorld(dt) {
    const o = this.o;
    for (const s of this.segs) {
      const left = wrapRange(o - s.P - s.L, 9, this.T);
      s.group.position.x = left + s.L;
    }

    this.sidewalkTex.offset.x = -o / 2.38;
    this.sidewalkNorm.offset.x = -o / 2.38;
    this.sidewalkRough.offset.x = -o / 2.38;
    this.roadTex.offset.x = -o / 2.57;
    this.roadNorm.offset.x = -o / 2.57;
    this.roadRough.offset.x = -o / 2.57;
    this.roadAlpha.offset.x = -o / 11.2;
    // 路边小猫轻轻晃尾巴
    if (this.propCats) {
      const tNow = performance.now() * 0.0024;
      for (const c of this.propCats) c.tail.rotation.z = Math.sin(tNow + c.phase) * 0.32;
    }

    // 公交站视频视距懒播放：仅进入镜头视野才播，走出视野或打开内页/大屏时立刻暂停省电
    if (this.busVideos.length) {
      const overlayOpen = document.body.classList.contains('page-open')
        || document.getElementById('viewer')?.classList.contains('open')
        || document.hidden;
      for (const bv of this.busVideos) {
        const sx = bv.seg.group.position.x - bv.u;
        const shouldPlay = !overlayOpen && Math.abs(sx) < 7.8;
        if (shouldPlay && !bv.playing) {
          bv.playing = true;
          const pr = bv.vid.play();
          if (pr && pr.then) {
            pr.then(() => { bv.unlocked = true; }).catch(() => { bv.playing = false; });
          }
        } else if (!shouldPlay && bv.playing) {
          bv.playing = false;
          bv.vid.pause();
        }
        if (bv.playing && bv.vid.readyState >= 2) {
          bv.vTex.needsUpdate = true;
        }
      }
    }

    const om = mod(o, this.T);
    let idx = this.segs.findIndex((s) => om >= s.P && om < s.P + s.L);
    if (idx < 0) idx = 0;
    if (idx !== this.activeIndex) {
      this.activeIndex = idx;
      this.cb.onSegmentChange?.(idx, this.segs[idx]);
    }
    const cur = this.segs[idx];
    const next = this.segs[(idx + 1) % this.segs.length];
    const prev = this.segs[(idx + this.segs.length - 1) % this.segs.length];
    const toEnd = cur.P + cur.L - om;
    const fromStart = om - cur.P;
    const ZONE = 4.2;
    let a = cur.theme, b = cur.theme, t = 0;
    if (toEnd < ZONE) { a = cur.theme; b = next.theme; t = lerp(0, 0.5, smooth(0, 1, 1 - toEnd / ZONE)); }
    else if (fromStart < ZONE) { a = prev.theme; b = cur.theme; t = lerp(0.5, 1, smooth(0, 1, fromStart / ZONE)); }

    const th = this.themeNow;
    for (const k of ['skyTop', 'skyBottom', 'skyHorizon', 'fog', 'hemiSky', 'hemiGround', 'lamp', 'rimColor']) {
      th[k].copy(a[k]).lerp(b[k], t);
    }
    th.fogDensity = lerp(a.fogDensity, b.fogDensity, t);
    th.hemiI = lerp(a.hemiI, b.hemiI, t);
    th.lampI = lerp(a.lampI, b.lampI, t);
    th.coneOpacity = lerp(a.coneOpacity, b.coneOpacity, t);
    th.rimI = lerp(a.rimI, b.rimI, t);
    th.wetness = lerp(a.wetness, b.wetness, t);
    th.exposure = lerp(a.exposure, b.exposure, t);
    th.bloomStrength = lerp(a.bloomStrength, b.bloomStrength, t);

    this.scene.fog.color.copy(th.fog);
    this.scene.fog.density = th.fogDensity;
    this.hemi.color.copy(th.hemiSky); this.hemi.groundColor.copy(th.hemiGround); this.hemi.intensity = th.hemiI * 1.54;
    this.rimLight.color.copy(th.rimColor).lerp(new THREE.Color('#ffffff'), 0.45);
    this.rimLight.intensity = th.rimI * 0.96;
    this.roadOverlayMat.opacity = lerp(0.98, 0.94, th.wetness);
    // 提高整体柔和漫反射光比，配合收敛后的路灯峰值，让整条街明亮通透且白底展板不过曝
    this.renderer.toneMappingExposure = th.exposure * 1.25;

    const ranked = [];
    for (const lp of this.lampPosts) {
      const sx = wrapRange(o - lp.u, 12, this.T);
      lp.group.position.x = sx;
      lp.coneMat.uniforms.uColor.value.copy(th.lamp);
      lp.coneMat.uniforms.uI.value = th.coneOpacity;
      lp.glowMat.color.copy(th.lamp);
      lp.bulbMat.emissive.copy(th.lamp);
      if (lp.wetPoolMat) lp.wetPoolMat.color.copy(th.lamp);
      ranked.push({ lp, sx, dist: Math.abs(sx) });
    }
    ranked.sort((p, q) => p.dist - q.dist);
    for (let i = 0; i < this.spotLights.length; i++) {
      const sp = this.spotLights[i];
      const r = ranked[i];
      if (!r) { sp.intensity = 0; continue; }
      const fade = 1 - smooth(6.2, 11.2, r.dist);
      sp.color.copy(th.lamp);
      // 压低路灯局部直射峰值（0.58x），避免把白底展板打爆过曝，光影更柔顺自然
      sp.intensity = th.lampI * 0.58 * fade;
      const bx = r.sx + r.lp.bulbOffset.x;
      const by = r.lp.bulbOffset.y - 0.08;
      sp.position.set(bx, by, CONFIG.lampZ + 0.14);
      sp.target.position.set(bx, 1.35, CONFIG.wallZ + 0.15);
    }

    const skyKey = th.skyTop.getHexString() + th.skyBottom.getHexString() + th.skyHorizon.getHexString();
    if (skyKey !== this._skyDirty) {
      this._skyDirty = skyKey;
      const sky = document.getElementById('sky');
      sky.style.setProperty('--top', '#' + th.skyTop.getHexString());
      sky.style.setProperty('--mid', '#' + th.skyBottom.getHexString());
      sky.style.setProperty('--bottom', '#' + th.skyHorizon.getHexString());
    }
    this.progressInfo = { om, T: this.T, idx, segs: this.segs.map((s) => ({ P: s.P, L: s.L })) };
  }

  /** 检测是否走到了星标代表作正前方 */
  checkStarStop() {
    if (this.paused || this.tween || this.starState || Math.abs(this.boost) > 0.25) return;
    const om = mod(this.o, this.T);
    for (const s of this.segs) {
      if (s.isIntro) continue;
      for (const it of s.items) {
        if (!it.starred) continue;
        const key = it.id || it.title;
        if (this.visitedStars.has(key)) continue;
        const pf = s.P + it.u;
        const d = Math.abs(om - pf);
        if (d < 0.24) {
          this.visitedStars.add(key);
          this.starState = { item: it, timer: CONFIG.starPauseSeconds };
          this.walker?.setThinking(true);
          this.cb.onStarPause?.(it);
          return;
        }
      }
    }
  }

  tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    let speed = 0;

    if (this.tween) {
      const tw = this.tween;
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      const prevO = this.o;
      this.o = lerp(tw.from, tw.to, easeInOut(k));
      speed = (this.o - prevO) / Math.max(dt, 1e-4);
      if (k >= 1) { this.tween = null; this.o = mod(this.o, this.T); }
    } else if (this.starState) {
      // 在星标代表作前停下思考
      speed = 0;
      this.starState.timer -= dt;
      if (this.starState.timer <= 0) {
        this.starState = null;
        this.walker?.setThinking(false);
        this.cb.onStarPause?.(null);
      }
    } else {
      const dwell = this.dwellFactor(this.o);
      speed = this.paused ? 0 : CONFIG.baseSpeed * dwell + this.boost;
      this.boost *= Math.exp(-dt * 2.4);
      const prevO = this.o;
      this.o += speed * dt;
      if (this.o >= this.T) {
        this.o -= this.T;
        this.visitedStars.clear(); // 新一轮循环，星标停步重新生效
      }
      if (this.o < 0) this.o += this.T;
      if (Math.abs(this.o - prevO) > 0) this.checkStarStop();
    }

    this.lastSpeed = lerp(this.lastSpeed, speed, Math.min(1, dt * 8));
    this.updateWorld(dt);
    this.atmosphere?.update(dt, this.o, Math.max(0, this.activeIndex), this.themeNow.lamp);
    this.walker?.update(dt, this.lastSpeed);
    this.streetLife?.update(dt, this.lastSpeed);

    this.parallax.lerp(this.pointer.x > 5 ? new THREE.Vector2() : this.pointer, Math.min(1, dt * 3));
    this.camera.position.x = this.parallax.x * 0.2;
    this.camera.position.y = CONFIG.camera.y + this.parallax.y * 0.08;
    this.camera.lookAt(this.parallax.x * 0.06, CONFIG.camera.lookY, 0);

    this.updateHover(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updateHover(dt) {
    this.hoverTimer += dt;
    if (this.pointerMoved || this.hoverTimer >= 0.065) {
      this.hoverTimer = 0;
      this.pointerMoved = false;
      let hit = null;
      if (this.interactive && this.pointer.x < 5) {
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const targets = this.walker ? [...this.posterMeshes, this.walker.hitBox] : this.posterMeshes;
        const hits = this.raycaster.intersectObjects(targets, false);
        if (hits.length) {
          const o = hits[0].object;
          if (o.userData.isCharacter) hit = { type: 'character' };
          else if (o.userData.poster) hit = { type: 'poster', group: o.userData.poster };
        }
      }
      const hg = hit?.type === 'poster' ? hit.group : null;
      if (hg !== this.hovered || hit?.type !== this._lastHitType) {
        this.hovered = hg;
        this._lastHitType = hit?.type;
        this.cb.onHover?.(hit ? (hit.type === 'poster' ? { type: 'poster', item: hg.userData.item } : { type: 'character' }) : null);
      }
      this.hit = hit;
    }
    for (const s of this.segs) for (const g of s.group.children) {
      if (!g.userData?.item || g.userData.noLift) continue;
      const target = g === this.hovered ? 1 : 0;
      if (Math.abs(target - g.userData.lift) < 0.002) continue;
      g.userData.lift += (target - g.userData.lift) * Math.min(1, dt * 10);
      const l = g.userData.lift;
      g.scale.setScalar(1 + 0.03 * l);
      g.position.z = g.userData.baseZ + 0.1 * l;
    }
  }

  setPointer(x, y) {
    this.pointer.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.pointerMoved = true;
  }
  pickAt(x, y) {
    const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = this.walker ? [...this.posterMeshes, this.walker.hitBox] : this.posterMeshes;
    const hits = this.raycaster.intersectObjects(targets, false);
    if (!hits.length) return null;
    const o = hits[0].object;
    if (o.userData.isCharacter) return { type: 'character' };
    if (o.userData.poster) return { type: 'poster', group: o.userData.poster };
    return null;
  }

  clickAt(touchX, touchY) {
    // 桌面端沿用悬停已算好的 this.hit（零改动）；仅手机端触控点击时即时按落点做一次射线检测
    const targetHit = (touchX != null && touchY != null) ? this.pickAt(touchX, touchY) : this.hit;
    if (!targetHit) return;
    if (targetHit.type === 'poster') this.cb.onPosterClick?.(targetHit.group.userData.item);
    else this.walker?.hop();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    const aspect = w / Math.max(1, h);
    this.camera.aspect = aspect;
    const c = CONFIG.camera;
    // 手机竖屏拉近取景（minVisibleWidth 从 8.6 收到 5.2，小人与海报放大约 1.6 倍）；矮横屏微调视野更舒展
    const visW = aspect < 0.82 ? 5.2 : (h <= 520 && aspect > 1.35 ? 7.8 : c.minVisibleWidth);
    const fovW = 2 * Math.atan(visW / 2 / (aspect * c.dist)) * 180 / Math.PI;
    this.camera.fov = Math.max(c.fov, fovW);
    this.camera.updateProjectionMatrix();
  }
}
