import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { CONFIG } from './config.js';
import { makeSoftShadowTexture } from './textures.js';

function normalizeModel(root, targetHeight) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const ctr = box.getCenter(new THREE.Vector3());
  const s = targetHeight / (size.y || 1);
  const wrap = new THREE.Group();
  root.scale.setScalar(s);
  root.position.set(-ctr.x * s, -box.min.y * s, -ctr.z * s);
  root.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = false;
      o.receiveShadow = true;
      if (o.material) o.material.envMapIntensity = 0.75;
    }
  });
  wrap.add(root);
  return { wrap, size: size.multiplyScalar(s) };
}

function cloneWithTint(src, tintHex) {
  const cloned = src.clone(true);
  if (tintHex) {
    const tint = new THREE.Color(tintHex);
    cloned.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        o.material.color.multiply(tint);
      }
    });
  }
  return cloned;
}

/** 剥离 FlightRoot 的位移/旋转轨道，保留纯粹原地扇翅/张望骨骼动画 */
function stripRootMotion(clip) {
  if (!clip) return null;
  const c = clip.clone();
  c.tracks = c.tracks.filter((tr) => !/^FlightRoot\.(position|quaternion|rotation)/i.test(tr.name));
  return c;
}

// 4 种城市鸟类配置(树麻雀 + 白头鹎 + 白鹡鸰 + 珠颈斑鸠，按真实生物体型微调高度)
const BIRD_SPECIES = [
  { key: 'sparrow', url: 'assets/models/sparrow.glb',      height: 0.27 },
  { key: 'bulbul',  url: 'assets/models/bird_bulbul.glb',  height: 0.30 },
  { key: 'wagtail', url: 'assets/models/bird_wagtail.glb', height: 0.28 },
  { key: 'dove',    url: 'assets/models/bird_dove.glb',    height: 0.38 },
];

// 4 套多变电影感飞行航线(不同入画方向、不同落地点、不同离场方向，避免机械重复)
const FLIGHT_ROUTES = [
  { // 1) 左上高空俯冲 -> 小人左前方人行道 -> 右上高空离场
    inP0: [-9.8, 5.1, 1.5], inP1: [-5.6, 2.3, 0.6], land: [-3.4, 0, -0.22],
    outDir: 1, outHeight: 5.8,
  },
  { // 2) 右上高空斜切 -> 小人右后方路缘边 -> 左上前景离场
    inP0: [9.8, 5.2, 1.4], inP1: [5.4, 2.4, 0.7], land: [2.4, 0, 0.18],
    outDir: -1, outHeight: 5.9,
  },
  { // 3) 左侧低空掠过墙头 -> 靠墙人行道空地 -> 右上高空振翅飞走
    inP0: [-10.2, 4.3, -0.4], inP1: [-6.0, 2.8, -0.5], land: [-2.6, 0, -0.78],
    outDir: 1, outHeight: 6.1,
  },
  { // 4) 右上高空滑翔 -> 小人正前方较远处 -> 左上方高空掠过飞走
    inP0: [9.4, 5.6, 1.8], inP1: [2.6, 2.7, 0.8], land: [-4.2, 0, 0.08],
    outDir: -1, outHeight: 5.6,
  },
];

/**
 * 路边与墙头生灵总控：
 *  - 多鸟种生态：树麻雀 / 白头鹎 / 白鹡鸰 / 珠颈斑鸠随机轮换飞入停留，4 套多变航线与落地点
 *  - 墙头生灵：总览(麻雀)、2024 校园(白头鹎)、2025 红砖(珠颈斑鸠)在墙头蹦跳 + 墙头俯瞰小猫
 *  - 地面生灵与夜街道具：长椅+舔毛猫、地上目送猫、垃圾桶拟人、混凝土花槽、反光路桩、排水格栅
 */
export class StreetLifeManager {
  constructor(scene) {
    this.scene = scene;
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.assets = {};
    this.birdCatalog = {}; // key -> { gltf, fly, idle, height }
    this.flyingBirds = []; // 预建 4 种鸟的飞行实例，切换零卡顿
    this.activeBird = null;
    this.routeIdx = 0;
    this.birdCycleIdx = 0;
    this.instances = [];
    this.loaded = false;
    this.contactShadowTex = makeSoftShadowTexture();
  }

  /** 给地面/墙面道具附加零开销贴地接触软阴影（模拟全局光 AO，消除漂浮感） */
  attachContactShadow(parent, w, d, opacity = 0.52, y = 0.008) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        color: 0x040508,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = y;
    parent.add(sh);
  }

  /** 首屏前预加载近景静物（植被花槽/路桩/排水格栅），避免进场后凭空弹出 */
  async preloadCoreProps() {
    const load = (url) => this.loader.loadAsync(url).catch((e) => { console.warn('[props] skip', url, e); return null; });
    const [planterGltf, bollardGltf, drainGltf] = await Promise.race([
      Promise.all([
        load('assets/models/planter.glb'),
        load('assets/models/bollard.glb'),
        load('assets/models/drain.glb'),
      ]),
      new Promise((res) => setTimeout(() => res([null, null, null]), 5500)),
    ]);
    if (planterGltf) this.assets.planter = normalizeModel(planterGltf.scene, 0.48).wrap;
    if (bollardGltf) this.assets.bollard = normalizeModel(bollardGltf.scene, 0.72).wrap;
    if (drainGltf) this.assets.drain = normalizeModel(drainGltf.scene, 0.048).wrap;
  }

  async loadAll(segs, lampPosts = []) {
    // 若首屏已预加载花槽/路桩/排水格栅，先立刻挂上舞台
    if (this.assets.planter || this.assets.bollard || this.assets.drain) {
      this.populateSegments(segs, lampPosts);
    }
    const load = (url) => this.loader.loadAsync(url).catch((e) => { console.warn('[props] skip', url, e); return null; });
    const [catGltf, benchGltf, bin1Gltf, bin2Gltf, planterGltf, bollardGltf, drainGltf, ginkgoGltf, camphorGltf, planeGltf, shadeGltf, ...birdGltfs] = await Promise.all([
      load('assets/models/cat.glb'),
      load('assets/models/bench.glb'),
      load('assets/models/bin_1.glb'),
      load('assets/models/bin_2.glb'),
      this.assets.planter ? Promise.resolve(null) : load('assets/models/planter.glb'),
      this.assets.bollard ? Promise.resolve(null) : load('assets/models/bollard.glb'),
      this.assets.drain ? Promise.resolve(null) : load('assets/models/drain.glb'),
      load('assets/models/tree_ginkgo.glb'),
      load('assets/models/tree_camphor.glb'),
      load('assets/models/tree_plane.glb'),
      load('assets/models/tree_shade.glb'),
      ...BIRD_SPECIES.map((s) => load(s.url)),
    ]);

    BIRD_SPECIES.forEach((sp, i) => {
      const gltf = birdGltfs[i];
      if (!gltf) return;
      const rawFly = gltf.animations.find((a) => /fly/i.test(a.name)) || gltf.animations[0];
      const rawIdle = gltf.animations.find((a) => /perch|idle/i.test(a.name)) || gltf.animations[1] || rawFly;
      this.birdCatalog[sp.key] = {
        key: sp.key,
        gltf,
        height: sp.height,
        fly: stripRootMotion(rawFly),
        idle: stripRootMotion(rawIdle),
      };
    });

    this.initFlyingBirdPool();

    if (catGltf) this.assets.cat = normalizeModel(catGltf.scene, 0.56).wrap;
    if (benchGltf) this.assets.bench = normalizeModel(benchGltf.scene, 0.86);
    if (bin1Gltf) this.assets.bin1 = normalizeModel(bin1Gltf.scene, 1.85).wrap;
    if (bin2Gltf) this.assets.bin2 = normalizeModel(bin2Gltf.scene, 1.02).wrap;
    if (planterGltf) this.assets.planter = normalizeModel(planterGltf.scene, 0.48).wrap;
    if (bollardGltf) this.assets.bollard = normalizeModel(bollardGltf.scene, 0.72).wrap;
    if (drainGltf) this.assets.drain = normalizeModel(drainGltf.scene, 0.048).wrap;
    // 墙后探头行道树（树干与下冠完全置于墙后安全距离，仅顶部枝冠从墙头上方自然探出，绝不穿墙）
    if (ginkgoGltf) this.assets.treeGinkgo = normalizeModel(ginkgoGltf.scene, 5.05).wrap;
    if (camphorGltf) this.assets.treeCamphor = normalizeModel(camphorGltf.scene, 4.95).wrap;
    if (planeGltf) this.assets.treePlane = normalizeModel(planeGltf.scene, 5.15).wrap;
    if (shadeGltf) this.assets.treeShade = normalizeModel(shadeGltf.scene, 5.25).wrap;

    this.loaded = true;
    this.populateSegments(segs, lampPosts);
  }

  /** 为每种已加载的城市鸟预建 1 个飞行实例，轮换飞入零卡顿 */
  initFlyingBirdPool() {
    this.flyingBirds = [];
    for (const spec of Object.values(this.birdCatalog)) {
      const root = SkeletonUtils.clone(spec.gltf.scene);
      const { wrap } = normalizeModel(root, spec.height);
      const holder = new THREE.Group();
      holder.add(wrap);
      holder.visible = false;
      this.scene.add(holder);

      const mixer = new THREE.AnimationMixer(root);
      const flyAct = spec.fly ? mixer.clipAction(spec.fly) : null;
      const idleAct = spec.idle ? mixer.clipAction(spec.idle) : null;
      if (flyAct) { flyAct.timeScale = 1.15; flyAct.play(); }
      this.flyingBirds.push({ key: spec.key, holder, wrap, mixer, flyAct, idleAct });
    }
    this.flightState = {
      state: 'wait', timer: 2.6, t: 0,
      p0: new THREE.Vector3(), p1: new THREE.Vector3(), p2: new THREE.Vector3(),
      prevPos: new THREE.Vector3(),
      hopTimer: 1.5, targetYaw: 0.4, outDir: 1, outHeight: 5.8,
    };
  }

  makeWallBird(speciesKey) {
    const spec = this.birdCatalog[speciesKey] || Object.values(this.birdCatalog)[0];
    if (!spec) return null;
    const root = SkeletonUtils.clone(spec.gltf.scene);
    const { wrap } = normalizeModel(root, spec.height * 0.96);
    const mixer = new THREE.AnimationMixer(root);
    if (spec.idle) {
      const act = mixer.clipAction(spec.idle);
      act.timeScale = 0.85;
      act.play();
    }
    return { wrap, mixer };
  }

  playBirdAnim(bird, which) {
    if (!bird || !bird.flyAct || !bird.idleAct) return;
    if (which === 'fly') {
      bird.idleAct.fadeOut(0.18);
      bird.flyAct.reset().fadeIn(0.18).play();
    } else {
      bird.flyAct.fadeOut(0.22);
      bird.idleAct.reset().fadeIn(0.22).play();
    }
  }

  avoidLamps(seg, preferredLocalX, lampUs, minGap = 1.85) {
    let localX = preferredLocalX;
    const busZones = (seg.items || [])
      .filter((it) => it.isBusStop)
      .map((it) => ({ min: it.u - 3.15, max: it.u + 3.25, mid: it.u }));
    for (let tries = 0; tries < 6; tries++) {
      const localU = -localX;
      const bz = busZones.find((z) => localU > z.min && localU < z.max);
      if (bz) {
        const targetU = localU >= bz.mid ? bz.max + 0.5 : bz.min - 0.5;
        localX = THREE.MathUtils.clamp(-targetU, -seg.L + 1.8, -1.8);
        continue;
      }
      const worldU = seg.P - localX;
      const hit = lampUs.find((lu) => Math.abs(lu - worldU) < minGap);
      if (!hit) break;
      const shift = worldU >= hit ? 2.15 : -2.15;
      localX = THREE.MathUtils.clamp(localX - shift, -seg.L + 1.8, -1.8);
    }
    return localX;
  }

  populateSegments(segs, lampPosts = []) {
    for (const inst of this.instances) inst.obj.parent?.remove(inst.obj);
    this.instances = [];
    if (!this.loaded || !segs?.length) return;

    const lampUs = lampPosts.map((lp) => lp.u);
    const zWall = CONFIG.wallZ + 0.48;
    const zWalk = -0.62;
    const wallTopY = CONFIG.wallH + 0.16;
    const wallTopZ = CONFIG.wallZ + 0.12;

    segs.forEach((seg, si) => {
      const L = seg.L;
      const g = seg.group;

      // 1) 躺在地上的垃圾桶人(2025) & 银色等高垃圾桶人(2026 仅 1 次)
      if (si === 2 && this.assets.bin2) {
        const obj = this.assets.bin2.clone(true);
        obj.position.set(this.avoidLamps(seg, -1.6, lampUs, 1.3), 0, zWall + 0.08);
        obj.rotation.y = -0.18;
        this.attachContactShadow(obj, 1.15, 0.95, 0.56);
        g.add(obj);
        this.instances.push({ obj, seg, kind: 'static' });
      }
      if (si === 3 && this.assets.bin1) {
        const obj = this.assets.bin1.clone(true);
        obj.position.set(this.avoidLamps(seg, -L * 0.68, lampUs, 1.4), 0, zWall + 0.14);
        obj.rotation.y = 0.22;
        this.attachContactShadow(obj, 0.95, 0.88, 0.54);
        g.add(obj);
        this.instances.push({ obj, seg, kind: 'static' });
      }

      // 2) 长椅 + 长椅舔毛猫(自动避让路灯杆)
      if ((si === 1 || si === 3) && this.assets.bench) {
        const bench = this.assets.bench.wrap.clone(true);
        const bx = this.avoidLamps(seg, si === 1 ? -L * 0.44 : -L * 0.34, lampUs, 1.95);
        bench.position.set(bx, 0, zWall + 0.1);
        this.attachContactShadow(bench, 1.85, 0.82, 0.62);
        g.add(bench);
        this.instances.push({ obj: bench, seg, kind: 'static' });

        if (this.assets.cat) {
          const tint = si === 1 ? null : '#b5c2d4';
          const cat = cloneWithTint(this.assets.cat, tint);
          const seatY = this.assets.bench.size.y * 0.48;
          cat.position.set(bx + 0.34, seatY, zWall + 0.14);
          cat.rotation.y = -0.35;
          this.attachContactShadow(cat, 0.44, 0.38, 0.44, 0.006);
          g.add(cat);
          this.instances.push({ obj: cat, seg, kind: 'groomCat', baseY: seatY, phase: si * 2.3 });
        }
      }

      // 3) 地上目送小人的坐姿猫
      if ((si === 1 || si === 2) && this.assets.cat) {
        const tint = si === 1 ? '#f5c28b' : '#b8a596';
        const cat = cloneWithTint(this.assets.cat, tint);
        const baseX = si === 1 ? -L * 0.78 : -L * 0.56;
        cat.position.set(baseX, 0, zWalk);
        cat.rotation.y = -0.35;
        this.attachContactShadow(cat, 0.52, 0.46, 0.5);
        g.add(cat);
        this.instances.push({ obj: cat, seg, kind: 'watchCat', curYaw: -0.35, phase: si * 3.1 });
      }

      // 4) 墙头坐着看风景的小猫
      if ((si === 1 || si === 2) && this.assets.cat) {
        const tint = si === 1 ? '#e8d8c8' : '#f2bc82';
        const cat = cloneWithTint(this.assets.cat, tint);
        cat.scale.setScalar(0.92);
        const wx = si === 1 ? -L * 0.24 : -L * 0.74;
        cat.position.set(wx, wallTopY, wallTopZ);
        cat.rotation.y = 0.25;
        g.add(cat);
        this.instances.push({ obj: cat, seg, kind: 'wallCat', curYaw: 0.25, phase: si * 1.7 });
      }

      // 5) 墙头蹦跳小鸟：每段换不同鸟种！总览(树麻雀) / 2024 校园(白头鹎) / 2025 红砖(珠颈斑鸠)
      const wallSpecies = ['sparrow', 'bulbul', 'dove'][si];
      if (wallSpecies && Object.keys(this.birdCatalog).length) {
        const wb = this.makeWallBird(wallSpecies);
        if (wb) {
          const bx = si === 0 ? -L * 0.32 : si === 1 ? -L * 0.62 : -L * 0.28;
          wb.wrap.position.set(bx, wallTopY, wallTopZ + 0.04);
          wb.wrap.rotation.y = 0.45;
          g.add(wb.wrap);
          this.instances.push({
            obj: wb.wrap, seg, kind: 'wallBird', mixer: wb.mixer,
            baseX: bx, baseY: wallTopY, offsetX: 0, dir: 1,
            waitTimer: 1.5 + si * 0.9, hopStep: 0, hopT: 0, targetYaw: 0.45,
          });
        }
      }

      // 6) 夜街细节道具组：混凝土花槽 + 反光路桩 + 铸铁排水格栅（均带贴地接触软影）
      if (this.assets.planter && (si === 0 || si === 1 || si === 2)) {
        const px = this.avoidLamps(seg, si === 0 ? -L * 0.65 : si === 1 ? -L * 0.16 : -L * 0.82, lampUs, 1.6);
        const planter = this.assets.planter.clone(true);
        planter.position.set(px, 0, zWall - 0.02);
        this.attachContactShadow(planter, 1.24, 0.62, 0.58);
        g.add(planter);
        this.instances.push({ obj: planter, seg, kind: 'static' });
      }
      if (this.assets.bollard) {
        const positions = si === 0 ? [-L * 0.28, -L * 0.78] : si === 2 ? [-L * 0.35, -L * 0.85] : [-L * 0.58];
        for (const bpos of positions) {
          const bollard = this.assets.bollard.clone(true);
          bollard.position.set(bpos, 0, 0.48);
          this.attachContactShadow(bollard, 0.44, 0.44, 0.52);
          g.add(bollard);
          this.instances.push({ obj: bollard, seg, kind: 'static' });
        }
      }
      if (this.assets.drain) {
        const dPositions = [-L * 0.22, -L * 0.72];
        for (const dpos of dPositions) {
          const drain = this.assets.drain.clone(true);
          drain.position.set(dpos, -0.128, 0.88);
          g.add(drain);
          this.instances.push({ obj: drain, seg, kind: 'static' });
        }
      }

      // 7) 墙后克制探头的定制 3D 行道树（Z 退至墙后安全深度，绝不穿墙面；含 2 棵新建林荫树）
      const treeSpecsBySeg = [
        [{ key: 'treePlane',   x: -L * 0.72, y: 0.9,  z: CONFIG.wallZ - 2.45, yaw: 0.4,  tiltZ: 0.02 }],
        [
          { key: 'treeShade',   x: -L * 0.28, y: 0.76, z: CONFIG.wallZ - 2.58, yaw: 0.8,  tiltZ: 0.015 },
          { key: 'treeCamphor', x: -L * 0.82, y: 0.94, z: CONFIG.wallZ - 2.42, yaw: -0.6, tiltZ: -0.015 },
        ],
        [{ key: 'treeGinkgo',  x: -L * 0.62, y: 0.92, z: CONFIG.wallZ - 2.42, yaw: 1.1,  tiltZ: 0.015 }],
        [
          { key: 'treePlane',   x: -L * 0.28, y: 0.9,  z: CONFIG.wallZ - 2.48, yaw: -1.4, tiltZ: -0.02 },
          { key: 'treeShade',   x: -L * 0.74, y: 0.78, z: CONFIG.wallZ - 2.6,  yaw: -0.9, tiltZ: -0.015 },
        ],
      ];
      for (const ts of (treeSpecsBySeg[si] || [])) {
        if (!this.assets[ts.key]) continue;
        const tree = this.assets[ts.key].clone(true);
        tree.position.set(ts.x, ts.y, ts.z);
        tree.rotation.set(0, ts.yaw, ts.tiltZ);
        g.add(tree);
        this.instances.push({ obj: tree, seg, kind: 'tree', baseTiltZ: ts.tiltZ, phase: si * 1.9 + ts.yaw });
      }
    });
  }

  sampleQuad(p0, p1, p2, t, out) {
    const u = 1 - t;
    out.set(
      u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
      u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
    );
  }

  lerpAngle(cur, target, alpha) {
    const diff = ((target - cur + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
    return cur + diff * alpha;
  }

  birdYawFromDir(dx, dz) {
    return Math.atan2(dx, dz) + Math.PI / 2;
  }

  update(dt, worldSpeed) {
    const now = performance.now() * 0.001;

    // 1) 多鸟种轮换飞入停留系统(4 种鸟 × 4 套多变航线与落地点，嘴尖精准朝向飞行方向)
    const fs = this.flightState;
    if (fs && this.flyingBirds.length) {
      if (fs.state === 'wait') {
        fs.timer -= dt;
        if (fs.timer <= 0) {
          // 轮换下一只不同种类的城市鸟 + 下一条不同航线(叠加微随机偏移)
          const bird = this.flyingBirds[this.birdCycleIdx++ % this.flyingBirds.length];
          const route = FLIGHT_ROUTES[this.routeIdx++ % FLIGHT_ROUTES.length];
          this.activeBird = bird;

          fs.state = 'flyIn';
          fs.t = 0;
          fs.outDir = route.outDir;
          fs.outHeight = route.outHeight;
          const jitterX = (Math.random() - 0.5) * 0.9;
          const jitterZ = (Math.random() - 0.5) * 0.25;
          fs.p0.set(...route.inP0);
          fs.p1.set(route.inP1[0] + jitterX * 0.5, route.inP1[1], route.inP1[2]);
          fs.p2.set(route.land[0] + jitterX, 0, route.land[2] + jitterZ);

          bird.holder.visible = true;
          bird.holder.position.copy(fs.p0);
          fs.prevPos.copy(fs.p0);
          bird.wrap.rotation.set(0, this.birdYawFromDir(fs.p1.x - fs.p0.x, fs.p1.z - fs.p0.z), 0);
          this.playBirdAnim(bird, 'fly');
        }
      } else if (this.activeBird) {
        const bird = this.activeBird;
        bird.mixer.update(dt);

        if (fs.state === 'flyIn') {
          fs.t += dt / 3.7;
          const k = Math.min(1, fs.t);
          const e = 1 - Math.pow(1 - k, 2.2);
          fs.prevPos.copy(bird.holder.position);
          this.sampleQuad(fs.p0, fs.p1, fs.p2, e, bird.holder.position);
          const dx = bird.holder.position.x - fs.prevPos.x;
          const dy = bird.holder.position.y - fs.prevPos.y;
          const dz = bird.holder.position.z - fs.prevPos.z;
          if (Math.hypot(dx, dz) > 0.0002) {
            bird.wrap.rotation.y = this.lerpAngle(bird.wrap.rotation.y, this.birdYawFromDir(dx, dz), Math.min(1, dt * 8));
            bird.wrap.rotation.z = THREE.MathUtils.clamp(dy * 1.1, -0.28, 0.28);
          }
          if (k >= 1) {
            fs.state = 'perch';
            fs.timer = 4.6 + Math.random() * 2.8;
            fs.hopTimer = 1.4;
            bird.holder.position.y = 0;
            bird.wrap.rotation.z = 0;
            fs.targetYaw = bird.wrap.rotation.y;
            this.playBirdAnim(bird, 'idle');
          }
        } else if (fs.state === 'perch') {
          bird.holder.position.x += worldSpeed * dt;
          fs.timer -= dt;
          fs.hopTimer -= dt;
          if (fs.hopTimer <= 0) {
            fs.hopTimer = 1.4 + Math.random() * 1.5;
            fs.targetYaw = (Math.random() - 0.5) * 1.8;
          }
          bird.wrap.rotation.y = this.lerpAngle(bird.wrap.rotation.y, fs.targetYaw, Math.min(1, dt * 4.5));
          const hopPhase = Math.max(0, 1 - fs.hopTimer * 4.5);
          bird.holder.position.y = Math.sin(hopPhase * Math.PI) * 0.05;

          if (fs.timer <= 0 || Math.abs(bird.holder.position.x) < 1.75 || bird.holder.position.x > 6.2) {
            fs.state = 'flyOut';
            fs.t = 0;
            fs.p0.copy(bird.holder.position);
            const dir = fs.outDir;
            fs.p1.set(fs.p0.x + dir * 2.8, 2.5, 1.3);
            fs.p2.set(dir * 10.8, fs.outHeight, 2.1);
            fs.prevPos.copy(fs.p0);
            this.playBirdAnim(bird, 'fly');
          }
        } else if (fs.state === 'flyOut') {
          fs.t += dt / 3.5;
          const k = Math.min(1, fs.t);
          const e = k * k * (2.2 - 1.2 * k);
          fs.prevPos.copy(bird.holder.position);
          this.sampleQuad(fs.p0, fs.p1, fs.p2, e, bird.holder.position);
          const dx = bird.holder.position.x - fs.prevPos.x;
          const dy = bird.holder.position.y - fs.prevPos.y;
          const dz = bird.holder.position.z - fs.prevPos.z;
          if (Math.hypot(dx, dz) > 0.0002) {
            bird.wrap.rotation.y = this.lerpAngle(bird.wrap.rotation.y, this.birdYawFromDir(dx, dz), Math.min(1, dt * 10));
            bird.wrap.rotation.z = THREE.MathUtils.clamp(-dy * 1.1, -0.34, 0.25);
          }
          if (k >= 1) {
            bird.holder.visible = false;
            this.activeBird = null;
            fs.state = 'wait';
            fs.timer = 5.5 + Math.random() * 4.5;
          }
        }
      }
    }

    // 2) 更新路段与墙头所有生灵道具
    for (const inst of this.instances) {
      const worldX = inst.seg.group.position.x + inst.obj.position.x;
      const inView = Math.abs(worldX) < 11.5;
      inst.obj.visible = inView;
      if (!inView) continue;

      if (inst.kind === 'groomCat') {
        const cyc = (now + inst.phase) % 5.2;
        if (cyc < 2.4) {
          const env = Math.sin((cyc / 2.4) * Math.PI);
          const lick = Math.sin(cyc * 14.0) * 0.055 * env;
          inst.obj.rotation.x = 0.22 * env + lick;
          inst.obj.rotation.z = 0.08 * env + Math.cos(cyc * 7.0) * 0.025 * env;
          inst.obj.scale.set(1 + 0.015 * env, 1 - 0.025 * env, 1 + 0.015 * env);
        } else {
          inst.obj.rotation.x *= 0.88;
          inst.obj.rotation.z *= 0.88;
          inst.obj.scale.set(1, 1 + Math.sin(now * 2.2 + inst.phase) * 0.012, 1);
        }
      } else if (inst.kind === 'watchCat') {
        const dist = Math.abs(worldX);
        const wantYaw = dist < 3.6 ? Math.atan2(-worldX, 0.64) : -0.35 + Math.sin(now * 1.1 + inst.phase) * 0.14;
        inst.curYaw += (wantYaw - inst.curYaw) * Math.min(1, dt * 3.8);
        inst.obj.rotation.y = inst.curYaw;
        inst.obj.scale.set(1, 1 + Math.sin(now * 2.0 + inst.phase) * 0.014, 1);
      } else if (inst.kind === 'wallCat') {
        const dist = Math.abs(worldX);
        const wantYaw = dist < 4.5 ? Math.atan2(-worldX, 2.2) : 0.25 + Math.sin(now * 0.8 + inst.phase) * 0.18;
        inst.curYaw += (wantYaw - inst.curYaw) * Math.min(1, dt * 2.8);
        inst.obj.rotation.y = inst.curYaw;
        inst.obj.rotation.x = dist < 3.8 ? 0.12 : 0.03;
      } else if (inst.kind === 'wallBird') {
        inst.mixer.update(dt);
        if (inst.hopStep > 0) {
          inst.hopT += dt / 0.34;
          const k = Math.min(1, inst.hopT);
          inst.obj.position.y = inst.baseY + Math.sin(k * Math.PI) * 0.13;
          inst.offsetX += inst.dir * 0.22 * (dt / 0.34);
          inst.obj.position.x = inst.baseX + inst.offsetX;
          if (k >= 1) {
            inst.obj.position.y = inst.baseY;
            inst.hopT = 0;
            inst.hopStep--;
            if (inst.hopStep === 0) {
              inst.waitTimer = 2.6 + Math.random() * 2.2;
              inst.targetYaw = (Math.random() - 0.5) * 1.4;
            }
          }
        } else {
          inst.waitTimer -= dt;
          if (inst.waitTimer <= 0) {
            inst.dir = inst.offsetX > 0.4 ? -1 : inst.offsetX < -0.4 ? 1 : (Math.random() > 0.5 ? 1 : -1);
            inst.targetYaw = inst.dir > 0 ? Math.PI * 0.38 : -Math.PI * 0.38;
            inst.hopStep = 2;
            inst.hopT = 0;
          }
        }
        inst.obj.rotation.y = this.lerpAngle(inst.obj.rotation.y, inst.targetYaw, Math.min(1, dt * 6));
      } else if (inst.kind === 'tree') {
        inst.obj.rotation.z = inst.baseTiltZ + Math.sin(now * 0.65 + inst.phase) * 0.011;
      }
    }
  }
}
