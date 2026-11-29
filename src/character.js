import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { CONFIG } from './config.js';

const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * 9 骨骼自动绑定(含左右膝盖)：
 * 0: hips | 1: spine | 2: head(含头顶小猫) | 3: leftArm | 4: rightArm
 * 5: leftLeg | 6: leftKnee | 7: rightLeg | 8: rightKnee
 */
function rigMeshToSkinned(srcMesh) {
  const geo = srcMesh.geometry.clone();
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const minY = bb.min.y, maxY = bb.max.y, H = maxY - minY;
  const cx = (bb.min.x + bb.max.x) * 0.5;
  const cz = (bb.min.z + bb.max.z) * 0.5;

  const pos = geo.attributes.position;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const yHip = minY + H * 0.25;
  const yKnee = minY + H * 0.115;
  const yShoulder = minY + H * 0.43;
  const yNeck = minY + H * 0.49;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i) - cx;
    const y = pos.getY(i);
    const h = (y - minY) / H;

    const w = [0, 0, 0, 0, 0, 0, 0, 0, 0];

    if (h >= 0.47) {
      const tHead = smoothstep(0.47, 0.52, h);
      w[2] = tHead;
      w[1] = 1 - tHead;
    } else if (h >= 0.24) {
      const torsoToHip = smoothstep(0.24, 0.30, h);
      // 手臂外沿与裤子/躯干之间存在随高度变化的斜向空隙：
      // 裤袋在 h=0.24..0.30 最宽到 |x|≈0.25，而手臂外展在 |x|>0.30；
      // 随高度上移至腋下(h≈0.36)与肩线(h≈0.43)再平滑内收，彻底避免抬手/挥手拉扯裤子！
      const armTaper = smoothstep(0.28, 0.43, h);
      const rStart = 0.255 - 0.085 * armTaper;
      const lStart = 0.260 - 0.095 * armTaper;
      const armTopFade = 1 - smoothstep(0.43, 0.48, h);
      const wL = smoothstep(-lStart, -(lStart + 0.045), x) * smoothstep(0.27, 0.295, h) * armTopFade;
      const wR = smoothstep(rStart, rStart + 0.045, x) * smoothstep(0.235, 0.26, h) * armTopFade;
      const wArm = Math.min(1, wL + wR);
      const wBody = 1 - wArm;
      w[3] = wL;
      w[4] = wR;
      w[1] = wBody * torsoToHip;
      w[0] = wBody * (1 - torsoToHip);
    } else {
      const legBlend = 1 - smoothstep(0.19, 0.25, h);
      const sideR = smoothstep(-0.04, 0.04, x);
      const sideL = 1 - sideR;
      const kneeLower = 1 - smoothstep(0.095, 0.145, h);
      w[5] = legBlend * sideL * (1 - kneeLower);
      w[6] = legBlend * sideL * kneeLower;
      w[7] = legBlend * sideR * (1 - kneeLower);
      w[8] = legBlend * sideR * kneeLower;
      w[0] = 1 - legBlend;
    }

    const pairs = w.map((val, idx) => [idx, val]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = pairs.reduce((acc, p) => acc + p[1], 0) || 1;
    for (let k = 0; k < 4; k++) {
      skinIndices[i * 4 + k] = pairs[k][0];
      skinWeights[i * 4 + k] = pairs[k][1] / sum;
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));

  const hips = new THREE.Bone(); hips.name = 'hips'; hips.position.set(cx, yHip, cz);
  const spine = new THREE.Bone(); spine.name = 'spine'; spine.position.set(0, H * 0.11, 0);
  const head = new THREE.Bone(); head.name = 'head'; head.position.set(0, yNeck - (yHip + H * 0.11), 0);
  const leftArm = new THREE.Bone(); leftArm.name = 'leftArm'; leftArm.position.set(-0.19, yShoulder - (yHip + H * 0.11), 0.02);
  const rightArm = new THREE.Bone(); rightArm.name = 'rightArm'; rightArm.position.set(0.20, yShoulder - (yHip + H * 0.11), 0.02);
  const leftLeg = new THREE.Bone(); leftLeg.name = 'leftLeg'; leftLeg.position.set(-0.11, -H * 0.02, 0.02);
  const leftKnee = new THREE.Bone(); leftKnee.name = 'leftKnee'; leftKnee.position.set(0, yKnee - (yHip - H * 0.02), 0);
  const rightLeg = new THREE.Bone(); rightLeg.name = 'rightLeg'; rightLeg.position.set(0.11, -H * 0.02, 0.02);
  const rightKnee = new THREE.Bone(); rightKnee.name = 'rightKnee'; rightKnee.position.set(0, yKnee - (yHip - H * 0.02), 0);

  hips.add(spine, leftLeg, rightLeg);
  spine.add(head, leftArm, rightArm);
  leftLeg.add(leftKnee);
  rightLeg.add(rightKnee);

  const bones = [hips, spine, head, leftArm, rightArm, leftLeg, leftKnee, rightLeg, rightKnee];
  const skeleton = new THREE.Skeleton(bones);

  const mat = srcMesh.material.clone();
  mat.roughness = Math.min(0.74, (mat.roughness ?? 0.65));
  mat.envMapIntensity = 0.85;

  const skinned = new THREE.SkinnedMesh(geo, mat);
  skinned.add(hips);
  skinned.bind(skeleton);
  skinned.castShadow = true;
  skinned.receiveShadow = true;
  skinned.frustumCulled = false;

  return {
    mesh: skinned,
    bones: { hips, spine, head, leftArm, rightArm, leftLeg, leftKnee, rightLeg, rightKnee },
    baseHipY: yHip,
    geoBox: bb.clone(),
  };
}

let cachedRawMesh = null;
let cachedAnimatedScene = null;
let cachedAnimations = null;

export async function loadCharacterModel(manager) {
  const loader = new GLTFLoader(manager);
  loader.setMeshoptDecoder(MeshoptDecoder);
  try {
    const gltf = await loader.loadAsync(CONFIG.model);
    if (gltf.animations && gltf.animations.length > 0) {
      cachedAnimatedScene = gltf.scene.clone(true);
      cachedAnimations = gltf.animations;
      const model = gltf.scene;
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const s = CONFIG.characterHeight / size.y;
      model.scale.setScalar(s);
      box.setFromObject(model);
      const ctr = box.getCenter(new THREE.Vector3());
      model.position.set(-ctr.x, -box.min.y, -ctr.z);
      model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const mixer = new THREE.AnimationMixer(model);
      mixer.clipAction(gltf.animations[0]).play();
      return { holder: model, bones: null, baseHipY: 0, rigged: false, mixer };
    }

    let firstMesh = null;
    gltf.scene.traverse((o) => { if (!firstMesh && o.isMesh) firstMesh = o; });
    if (!firstMesh) throw new Error('No mesh in GLB');
    cachedRawMesh = firstMesh;

    const rigged = rigMeshToSkinned(firstMesh);
    const holder = new THREE.Group();
    holder.add(rigged.mesh);

    const bb = rigged.geoBox;
    const size = bb.getSize(new THREE.Vector3());
    const ctr = bb.getCenter(new THREE.Vector3());
    const s = CONFIG.characterHeight / size.y;
    holder.scale.setScalar(s);
    rigged.mesh.position.set(-ctr.x, -bb.min.y, -ctr.z);

    return { holder, bones: rigged.bones, baseHipY: rigged.baseHipY, rigged: true, mixer: null };
  } catch (e) {
    console.warn('[character] 模型加载失败，使用占位角色', e);
    const holder = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.35, 0.7, 6, 16),
      new THREE.MeshStandardMaterial({ color: '#cfc6b8', roughness: 0.6 }),
    );
    body.position.y = 0.75;
    holder.add(body);
    return { holder, bones: null, baseHipY: 0, rigged: false, mixer: null };
  }
}

/**
 * 复用已加载的 ip.glb 创建「关于」页 360° 展台专用角色实例（0 额外网络请求与体积）
 * 返回 dispose() 仅释放展台克隆的几何体与材质外壳，不销毁主舞台共享贴图。
 */
export function createShowcaseCharacter(targetHeight = 2.05) {
  if (cachedRawMesh) {
    const rigged = rigMeshToSkinned(cachedRawMesh);
    const holder = new THREE.Group();
    holder.add(rigged.mesh);

    const bb = rigged.geoBox;
    const size = bb.getSize(new THREE.Vector3());
    const ctr = bb.getCenter(new THREE.Vector3());
    const s = targetHeight / size.y;
    holder.scale.setScalar(s);
    rigged.mesh.position.set(-ctr.x, -bb.min.y, -ctr.z);

    // 展台初始归中站姿（抵消原静态模型迈步偏置，双脚自然并拢微展）
    const b = rigged.bones;
    b.leftLeg.rotation.x = 0.34;
    b.rightLeg.rotation.x = -0.32;
    b.leftArm.rotation.x = -0.08;
    b.rightArm.rotation.x = 0.08;

    return {
      holder,
      bones: b,
      baseHipY: rigged.baseHipY,
      mixer: null,
      dispose() {
        rigged.mesh.geometry?.dispose();
        rigged.mesh.material?.dispose();
      },
    };
  }

  if (cachedAnimatedScene) {
    const model = cachedAnimatedScene.clone(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const s = targetHeight / size.y;
    model.scale.setScalar(s);
    box.setFromObject(model);
    const ctr = box.getCenter(new THREE.Vector3());
    model.position.set(-ctr.x, -box.min.y, -ctr.z);
    const mixer = cachedAnimations?.length ? new THREE.AnimationMixer(model) : null;
    if (mixer) mixer.clipAction(cachedAnimations[0]).play();
    return {
      holder: model,
      bones: null,
      baseHipY: 0,
      mixer,
      dispose() {
        mixer?.stopAllAction();
      },
    };
  }

  return null;
}

/**
 * 精修步态与三段式表演控制器：
 *  1. Rest Pose 角度归中偏置：抵消原静态网格“左脚前伸、右脚后撤”的定格角，实现真正左右脚前后交错迈步！
 *  2. 三段式星标转身表演：头部先于身体转过来并微歪头 -> 身体延迟跟转 + 轻抬手打招呼 -> 结束时先转头看路再迈步
 */
export class Walker {
  constructor({ holder, bones, baseHipY, rigged, mixer }) {
    this.root = new THREE.Group();
    this.pivot = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(holder);
    this.pivot.rotation.y = CONFIG.characterYaw;

    this.hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, CONFIG.characterHeight, 0.95),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    this.hitBox.position.y = CONFIG.characterHeight * 0.5;
    this.hitBox.userData.isCharacter = true;
    this.root.add(this.hitBox);

    this.bones = bones;
    this.baseHipY = baseHipY;
    this.rigged = rigged;
    this.mixer = mixer;

    this.phase = 0;
    this.norm = 0;
    this.hopT = -1;
    this.t = 0;

    // 三段式转身独立通道：头部先行(headFace)、身体跟转(bodyFace)、手势延迟(handFace)
    this.thinking = false;
    this.headFace = 0;
    this.bodyFace = 0;
    this.handFace = 0;
  }

  hop() { if (this.hopT < 0) this.hopT = 0; }
  setThinking(flag) { this.thinking = !!flag; }

  update(dt, speed) {
    this.t += dt;
    const target = this.thinking ? 0 : Math.min(1, Math.abs(speed) / (CONFIG.baseSpeed * 0.75));
    this.norm += (target - this.norm) * Math.min(1, dt * 7);
    this.phase += (speed / CONFIG.strideLength) * Math.PI * dt;

    // 三段式错峰转身曲线：进入时 头快(7.5) -> 身中(3.8) -> 手慢(3.0)；退出时 手快收 -> 头先看路 -> 身再转回
    const want = this.thinking ? 1 : 0;
    const headRate = this.thinking ? 7.5 : 6.2;
    const bodyRate = this.thinking ? 3.8 : 4.2;
    const handRate = this.thinking ? 3.0 : 8.5;
    this.headFace += (want - this.headFace) * Math.min(1, dt * headRate);
    this.bodyFace += (want - this.bodyFace) * Math.min(1, dt * bodyRate);
    this.handFace += (want - this.handFace) * Math.min(1, dt * handRate);

    this.pivot.rotation.y = CONFIG.characterYaw * (1 - this.bodyFace) + 0.06 * this.bodyFace;

    if (this.mixer) {
      this.mixer.update(dt * (0.2 + 0.8 * this.norm));
      return;
    }

    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);
    const k = this.norm;
    const bf = this.bodyFace;
    const hf = this.headFace;
    const af = this.handFace;

    if (this.rigged && this.bones) {
      const b = this.bones;

      // 骨盆：双脚交错迈步时自然的微弱垂直重心起伏(每步 2 次)，零左右摇晃
      const stepBounce = -Math.abs(s) * 0.028 * k;
      const idleBreath = Math.sin(this.t * 1.8) * 0.007 * (1 - k);
      b.hips.position.y = this.baseHipY + stepBounce + idleBreath;
      b.hips.rotation.y = s * 0.07 * k;
      b.hips.rotation.z = 0;

      // 躯干微前倾 + 微微跟随反相扭转
      b.spine.rotation.x = 0.035 * k;
      b.spine.rotation.y = -s * 0.06 * k;

      // 头部先行转正效果：headLead = (headFace - bodyFace) 制造真实的“先转头再转身”错峰表演感
      const headLead = (hf - bf) * (-CONFIG.characterYaw * 0.72);
      const thinkTilt = Math.sin(this.t * 1.4 + 0.4) * 0.085 * af;
      const thinkNod = (Math.sin(this.t * 2.2) * 0.03 - 0.025) * hf;
      b.head.rotation.y = headLead + (-0.05 * Math.sin(this.t * 0.9)) * af;
      b.head.rotation.z = thinkTilt;
      b.head.rotation.x = -0.015 * k + thinkNod;

      // 【核心修复】双腿 Rest Pose 归中偏置：
      // 原静态网格左脚前伸约 +0.34 rad、右脚后撤约 -0.32 rad。
      // 这里先用反向偏置把双脚拉回到对称中立位(静止站立时双脚并拢)，再叠加 ±0.46 rad 大步幅实现真正左右脚前后交错！
      const leftNeutral = 0.34;
      const rightNeutral = -0.32;
      const strideAmp = 0.46 * k;
      b.leftLeg.rotation.x = leftNeutral + s * strideAmp;
      b.rightLeg.rotation.x = rightNeutral - s * strideAmp;

      // 膝盖在迈步腾空相位向后自然屈膝(落地撑地时伸直踩实)
      b.leftKnee.rotation.x = Math.max(0, c) * 0.42 * k;
      b.rightKnee.rotation.x = Math.max(0, -c) * 0.42 * k;

      // 双臂同样归中并反相自然摆动；思考阶段右手轻抬打招呼/托腮
      const armAmp = 0.38 * k;
      b.leftArm.rotation.x = -0.1 + (-s * armAmp);
      b.rightArm.rotation.x = 0.1 + (s * armAmp) - 0.52 * af;
      b.leftArm.rotation.z = -0.05 * k;
      b.rightArm.rotation.z = 0.05 * k + (0.22 + Math.sin(this.t * 4.5) * 0.08) * af;
    }

    // 点击小人欢快跳起挥手
    if (this.hopT >= 0) {
      this.hopT += dt / 0.8;
      const t = Math.min(1, this.hopT);
      this.root.position.y = Math.sin(t * Math.PI) * 0.36;
      if (this.bones) {
        const arc = Math.sin(t * Math.PI);
        const wave = Math.sin(t * Math.PI * 3) * arc;
        this.bones.rightArm.rotation.z = 0.68 * arc + wave * 0.22;
        this.bones.rightArm.rotation.x = 0.1 - 0.32 * arc;
      }
      if (this.hopT >= 1) {
        this.hopT = -1;
        this.root.position.y = 0;
      }
    }
  }
}
