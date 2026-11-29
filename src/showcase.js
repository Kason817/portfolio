import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createShowcaseCharacter } from './character.js';
import { makeSoftShadowTexture } from './textures.js';

/**
 * 「关于 ABOUT」页 360° 3D IP 小人展台
 * - 直接复用已加载的 ip.glb（0 额外体积/网络请求）
 * - 支持水平 360° 拖拽旋转 + 惯性甩动 + 轻微俯仰视角 + 点击小人挥手互动 + 闲置慢速自转
 * - 无后处理管线，轻量化 60fps；关闭页面时完整 dispose 并释放 WebGL 上下文
 */
export function mountIPShowcase(container, { onInteract } = {}) {
  const char = createShowcaseCharacter(2.05);
  if (!char) return null;

  const canvas = document.createElement('canvas');
  canvas.className = 'about-3d-canvas';
  container.prepend(canvas);

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (err) {
    console.warn('[showcase] WebGL 初始化失败，回退静态图', err);
    canvas.remove();
    char.dispose();
    return null;
  }

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.34;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  camera.position.set(0, 1.38, 5.7);
  camera.lookAt(0, 1.02, 0);

  // 展厅柔光布光：正面平视主光 + 低位反光板补光（消除鼻下影）+ 冷调轮廓背光
  const hemi = new THREE.HemisphereLight('#d4e0ff', '#1e222e', 0.92);
  scene.add(hemi);

  const keyLight = new THREE.DirectionalLight('#fff4e6', 1.25);
  keyLight.position.set(2.4, 2.7, 3.8);
  scene.add(keyLight);

  const bounceLight = new THREE.DirectionalLight('#dce6fa', 0.62);
  bounceLight.position.set(-1.4, 0.3, 3.2);
  scene.add(bounceLight);

  const rimLight = new THREE.DirectionalLight('#9ec7ff', 1.05);
  rimLight.position.set(-2.5, 2.5, -3.4);
  scene.add(rimLight);

  // 旋转展台组（底座 + 接触软影 + 角色一起旋转）
  const turntable = new THREE.Group();
  scene.add(turntable);

  // 极简画廊圆形石材底座
  const plinthGeo = new THREE.CylinderGeometry(0.86, 0.94, 0.12, 48);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: '#171920',
    roughness: 0.72,
    metalness: 0.18,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.06;
  turntable.add(plinth);

  // 底座顶缘细金属装饰环
  const ringGeo = new THREE.RingGeometry(0.835, 0.86, 64);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  turntable.add(ring);

  // 底座外圈极微弱刻度弧线
  const outerRingGeo = new THREE.RingGeometry(1.06, 1.072, 72);
  const outerRingMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.1,
    side: THREE.DoubleSide,
  });
  const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRing.rotation.x = -Math.PI / 2;
  outerRing.position.y = -0.115;
  scene.add(outerRing);

  // 脚底柔影
  const shadowTex = makeSoftShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(1.25, 1.05);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    color: 0x000000,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.004;
  turntable.add(shadow);

  // 角色主体（略微朝左前方 3/4 构图面对右侧文字，更自然）
  const charPivot = new THREE.Group();
  charPivot.add(char.holder);
  turntable.add(charPivot);

  let yaw = 0.28;
  let targetYaw = 0.28;
  let yawVel = 0;
  let pitch = 0.04;
  let targetPitch = 0.04;

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let movedDist = 0;
  let idleDelay = 0;
  let hopT = -1;
  let t = 0;
  let lastNow = 0;
  let rafId = 0;
  let disposed = false;

  const resize = () => {
    if (disposed) return;
    const w = Math.max(200, container.clientWidth);
    const h = Math.max(260, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const onPointerDown = (e) => {
    dragging = true;
    movedDist = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    yawVel = 0;
    idleDelay = 2.6;
    container.classList.add('dragging');
    container.setPointerCapture(e.pointerId);
    onInteract?.();
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    movedDist += Math.hypot(dx, dy);

    const deltaYaw = dx * 0.0115;
    targetYaw += deltaYaw;
    yawVel = deltaYaw * 36;
    targetPitch = Math.max(-0.14, Math.min(0.24, targetPitch + dy * 0.0045));
    idleDelay = 2.6;
  };

  const onPointerUp = () => {
    if (!dragging) return;
    dragging = false;
    container.classList.remove('dragging');
    // 轻点（未拖拽）时触发小人欢快跳起挥手
    if (movedDist < 6 && hopT < 0) {
      hopT = 0;
    }
  };

  const onDblClick = () => {
    targetYaw = 0.28;
    targetPitch = 0.04;
    yawVel = 0;
    idleDelay = 1.6;
  };

  container.addEventListener('pointerdown', onPointerDown);
  container.addEventListener('pointermove', onPointerMove);
  container.addEventListener('pointerup', onPointerUp);
  container.addEventListener('pointercancel', onPointerUp);
  container.addEventListener('dblclick', onDblClick);

  const tick = (now) => {
    if (disposed) return;
    const dt = Math.min(0.05, (now - (lastNow || now)) / 1000);
    lastNow = now;
    t += dt;

    if (!dragging) {
      if (Math.abs(yawVel) > 0.002) {
        targetYaw += yawVel * dt;
        yawVel *= Math.exp(-4.8 * dt);
      } else {
        yawVel = 0;
        if (idleDelay > 0) {
          idleDelay -= dt;
        } else {
          // 闲置时优雅慢速自转
          targetYaw += 0.24 * dt;
        }
      }
      // 俯仰角松手后缓慢回落至舒适平视微俯角
      targetPitch += (0.04 - targetPitch) * Math.min(1, dt * 1.4);
    }

    yaw += (targetYaw - yaw) * Math.min(1, dt * 11);
    pitch += (targetPitch - pitch) * Math.min(1, dt * 9);

    turntable.rotation.y = yaw;
    camera.position.y = 1.38 + pitch * 1.9;
    camera.position.z = Math.cos(pitch * 0.65) * 5.7;
    camera.lookAt(0, 1.02, 0);

    // 细腻呼吸与轻点挥手动画
    if (char.mixer) {
      char.mixer.update(dt * 0.45);
    } else if (char.bones) {
      const b = char.bones;
      b.hips.position.y = char.baseHipY + Math.sin(t * 1.9) * 0.008;
      b.head.rotation.z = Math.sin(t * 1.1) * 0.045;
      b.head.rotation.y = Math.sin(t * 0.75) * 0.07;
      b.rightArm.rotation.z = 0.04;
      b.rightArm.rotation.x = 0.08;

      if (hopT >= 0) {
        hopT += dt / 0.85;
        const p = Math.min(1, hopT);
        const arc = Math.sin(p * Math.PI);
        charPivot.position.y = arc * 0.26;
        const wave = Math.sin(p * Math.PI * 3) * arc;
        b.rightArm.rotation.z = 0.68 * arc + wave * 0.22;
        b.rightArm.rotation.x = 0.08 - 0.32 * arc;
        if (hopT >= 1) {
          hopT = -1;
          charPivot.position.y = 0;
        }
      }
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);

  return {
    reset() {
      onDblClick();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', onPointerUp);
      container.removeEventListener('pointercancel', onPointerUp);
      container.removeEventListener('dblclick', onDblClick);
      char.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      outerRingGeo.dispose();
      outerRingMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      envRT.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
