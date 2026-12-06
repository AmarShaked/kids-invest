// תיבה יומית בתלת-מימד (Three.js). נטען רק במסך התיבה.
// API: const view = await createChest3D(container, tier) → view.setTier(i), view.shake(), view.upgrade(i), view.open(), view.dispose()
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../vendor/RoundedBoxGeometry.js';
import { RoomEnvironment } from '../vendor/RoomEnvironment.js';

const W = 2.3; // רוחב התיבה
const D = 1.5; // עומק
const H = 1.25; // גובה הגוף
const R = D / 2; // רדיוס המכסה המעוגל

// ---------- טקסטורות שמציירים בקוד (בלי קבצי תמונה) ----------
function woodTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const g = c.getContext('2d');
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const y = (i * 512) / planks;
    const tone = 0.85 + Math.random() * 0.25;
    g.fillStyle = `rgb(${Math.round(150 * tone)},${Math.round(92 * tone)},${Math.round(48 * tone)})`;
    g.fillRect(0, y, 512, 512 / planks);
    // סיבי עץ
    for (let k = 0; k < 40; k++) {
      g.strokeStyle = `rgba(70,35,12,${0.08 + Math.random() * 0.15})`;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      const yy = y + Math.random() * (512 / planks);
      g.moveTo(0, yy);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, yy + Math.sin(x / 40 + k) * 3);
      g.stroke();
    }
    // חריץ בין הקרשים
    g.fillStyle = 'rgba(40,18,5,.75)';
    g.fillRect(0, y, 512, 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- חומרים לכל דרגה ----------
const TIERS = [
  { glow: 0xffa64d, rim: 0xffb36b }, // עץ
  { glow: 0xbfd8ff, rim: 0xdfe9ff }, // כסף
  { glow: 0xffd23f, rim: 0xffe48a }, // זהב
  { glow: 0xb794ff, rim: 0x7ee7ff }, // יהלום
];

function makeMaterials(wood) {
  return [
    { // עץ + ברזל
      body: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.75, metalness: 0 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x4a3b30, roughness: 0.45, metalness: 0.85 }),
      lock: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.3, metalness: 1 }),
    },
    { // כסף
      body: new THREE.MeshStandardMaterial({ color: 0xd7dee8, roughness: 0.22, metalness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x6b7a90, roughness: 0.3, metalness: 1 }),
      lock: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 1 }),
    },
    { // זהב
      body: new THREE.MeshStandardMaterial({ color: 0xffc531, roughness: 0.2, metalness: 1 }),
      trim: new THREE.MeshStandardMaterial({ color: 0xa8640c, roughness: 0.28, metalness: 1 }),
      lock: new THREE.MeshStandardMaterial({ color: 0xfff1b8, roughness: 0.12, metalness: 1 }),
    },
    { // יהלום: גביש צבעוני עם ברק קשת
      body: new THREE.MeshPhysicalMaterial({
        color: 0x3b82f6, metalness: 0.9, roughness: 0.16,
        iridescence: 0.7, iridescenceIOR: 1.8, iridescenceThicknessRange: [300, 900], clearcoat: 0.6, clearcoatRoughness: 0.08,
        envMapIntensity: 1.4, emissive: 0x4c1d95, emissiveIntensity: 0.35,
      }),
      trim: new THREE.MeshStandardMaterial({ color: 0x8b5cf6, roughness: 0.18, metalness: 1, emissive: 0x2e1065, emissiveIntensity: 0.35 }),
      lock: new THREE.MeshPhysicalMaterial({ color: 0xf0abfc, roughness: 0.05, metalness: 0.3, clearcoat: 1, emissive: 0x7c3aed, emissiveIntensity: 0.5 }),
    },
  ];
}

// ---------- בניית התיבה ----------
function buildChest(mats) {
  const chest = new THREE.Group();
  const parts = { body: [], trim: [], lock: [] };
  const add = (mesh, kind, parent = chest) => {
    mesh.castShadow = true;
    parts[kind].push(mesh);
    parent.add(mesh);
    return mesh;
  };

  // גוף
  const body = add(new THREE.Mesh(new RoundedBoxGeometry(W, H, D, 4, 0.08), mats.body), 'body');
  body.position.y = H / 2;
  // פנים כהה (נראה כשהמכסה נפתח)
  const inner = new THREE.Mesh(new THREE.BoxGeometry(W - 0.16, 0.02, D - 0.16), new THREE.MeshBasicMaterial({ color: 0x1a0f05 }));
  inner.position.y = H - 0.01;
  chest.add(inner);

  // פסי מתכת על הגוף (עוטפים מלפנים, מלמעלה ומאחור)
  for (const x of [-W * 0.32, W * 0.32]) {
    add(new THREE.Mesh(new RoundedBoxGeometry(0.2, H + 0.04, D + 0.06, 2, 0.03), mats.trim), 'trim').position.set(x, H / 2, 0);
  }
  // מסגרת תחתונה ועליונה
  add(new THREE.Mesh(new RoundedBoxGeometry(W + 0.06, 0.14, D + 0.06, 2, 0.04), mats.trim), 'trim').position.set(0, 0.07, 0);
  add(new THREE.Mesh(new RoundedBoxGeometry(W + 0.06, 0.1, D + 0.06, 2, 0.03), mats.trim), 'trim').position.set(0, H - 0.05, 0);

  // מכסה: חצי גליל, עם ציר בקצה האחורי העליון
  const hinge = new THREE.Group();
  hinge.position.set(0, H, -R);
  chest.add(hinge);
  const lidGroup = new THREE.Group();
  lidGroup.position.z = R; // מרכז המכסה מעל מרכז התיבה
  hinge.add(lidGroup);
  // חצי גליל: הציר לאורך X, הצד המעוגל למעלה
  const lidGeo = new THREE.CylinderGeometry(R, R, W, 40, 1, false, -Math.PI / 2, Math.PI);
  lidGeo.rotateZ(Math.PI / 2);
  add(new THREE.Mesh(lidGeo, mats.body), 'body', lidGroup);
  for (const x of [-W * 0.32, W * 0.32]) {
    const g = new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.2, 40, 1, false, -Math.PI / 2, Math.PI);
    g.rotateZ(Math.PI / 2);
    add(new THREE.Mesh(g, mats.trim), 'trim', lidGroup).position.x = x;
  }
  // שפת המכסה
  add(new THREE.Mesh(new RoundedBoxGeometry(W + 0.06, 0.1, D + 0.06, 2, 0.03), mats.trim), 'trim', lidGroup).position.y = 0.05;

  // מנעול מלפנים
  const lock = add(new THREE.Mesh(new RoundedBoxGeometry(0.52, 0.62, 0.18, 3, 0.07), mats.lock), 'lock');
  lock.position.set(0, H - 0.14, D / 2 + 0.07);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.05, 16), new THREE.MeshBasicMaterial({ color: 0x140a02 }));
  hole.rotation.x = Math.PI / 2;
  hole.position.set(0, H - 0.22, D / 2 + 0.17);
  chest.add(hole);

  // ניטים על פסי המתכת
  const rivetGeo = new THREE.SphereGeometry(0.04, 12, 8);
  for (const x of [-W * 0.32, W * 0.32]) {
    for (const y of [0.3, 0.62, 0.94]) add(new THREE.Mesh(rivetGeo, mats.lock), 'lock').position.set(x, y, D / 2 + 0.04);
  }

  // אבן חן על המנעול (זהב ויהלום) וגבישים על המכסה (יהלום)
  const gems = new THREE.Group();
  chest.add(gems);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11), new THREE.MeshPhysicalMaterial({ color: 0xff2d55, roughness: 0.05, metalness: 0.1, clearcoat: 1, emissive: 0x8a0020, emissiveIntensity: 0.6, flatShading: true }));
  gem.position.set(0, H - 0.04, D / 2 + 0.18);
  gem.scale.set(1, 1.2, 0.6);
  gems.add(gem);
  const crystals = new THREE.Group();
  lidGroup.add(crystals);
  const crystalMat = new THREE.MeshPhysicalMaterial({ color: 0xc4b5fd, roughness: 0.03, metalness: 0.1, clearcoat: 1, iridescence: 1, emissive: 0x7c3aed, emissiveIntensity: 0.7, flatShading: true });
  [[-0.62, 0.18, 1.5], [0, 0.26, 1.9], [0.62, 0.18, 1.5]].forEach(([x, s, h]) => {
    const c = new THREE.Mesh(new THREE.OctahedronGeometry(s), crystalMat);
    c.scale.y = h;
    c.position.set(x, R + s * h * 0.55, 0);
    crystals.add(c);
  });

  return { chest, hinge, lock, parts, gem, crystals };
}

export async function createChest3D(container, initialTier = 0) {
  const canvas = document.createElement('canvas');
  canvas.className = 'chest3d';
  container.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const camBase = new THREE.Vector3(0, 2.5, 6.6);
  camera.position.copy(camBase);
  camera.lookAt(0, 0.95, 0);

  // תאורה
  scene.add(new THREE.HemisphereLight(0xffffff, 0x332244, 0.6));
  const key = new THREE.DirectionalLight(0xfff2dd, 2.4);
  key.position.set(3, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 3; key.shadow.camera.bottom = -3;
  key.shadow.radius = 6;
  scene.add(key);
  const rim = new THREE.PointLight(TIERS[initialTier].rim, 30, 12);
  rim.position.set(-2.5, 2.5, -2.5);
  scene.add(rim);
  const insideLight = new THREE.PointLight(TIERS[initialTier].glow, 0, 6);
  insideLight.position.set(0, 1.4, 0);
  scene.add(insideLight);

  // צל על "רצפה" שקופה
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10), new THREE.ShadowMaterial({ opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // הילה מאחורי התיבה
  const glowTex = glowTexture();
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: TIERS[initialTier].glow, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(6.5, 6.5, 1);
  halo.position.set(0, 1.1, -1.4);
  scene.add(halo);

  // ניצוצות מרחפים
  const SPARKS = 70;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkSeed = [];
  for (let i = 0; i < SPARKS; i++) {
    sparkSeed.push({ a: Math.random() * Math.PI * 2, r: 1.6 + Math.random() * 1.6, y: Math.random() * 3, s: 0.2 + Math.random() * 0.5 });
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  const sparkMat = new THREE.PointsMaterial({ map: glowTex, color: TIERS[initialTier].glow, size: 0.14, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(sparkGeo, sparkMat));

  // פיצוץ חלקיקים (בשדרוג)
  const BURST = 140;
  const burstPos = new Float32Array(BURST * 3);
  const burstVel = new Float32Array(BURST * 3);
  const burstGeo = new THREE.BufferGeometry();
  burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
  const burstMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffffff, size: 0.22, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  scene.add(new THREE.Points(burstGeo, burstMat));
  let burstLife = 0;

  // מטבעות שעפים כשהתיבה נפתחת
  const COINS = 28;
  const coinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.04, 28);
  const coinMat = new THREE.MeshStandardMaterial({ color: 0xffcf3f, metalness: 1, roughness: 0.25, emissive: 0x553300, emissiveIntensity: 0.3 });
  const coins = new THREE.InstancedMesh(coinGeo, coinMat, COINS);
  coins.visible = false;
  scene.add(coins);
  const coinState = [];
  const dummy = new THREE.Object3D();

  // קרן אור מתוך התיבה
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1.4, 0.75, 4.5, 40, 1, true),
    new THREE.MeshBasicMaterial({ color: TIERS[initialTier].glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  beam.position.y = H + 2.25;
  scene.add(beam);

  const mats = makeMaterials(woodTexture());
  const { chest, hinge, parts, gem, crystals } = buildChest(mats[initialTier]);
  const root = new THREE.Group();
  root.add(chest);
  chest.position.y = 0;
  scene.add(root);

  // ---------- מצב ואנימציה ----------
  let tier = initialTier;
  let shakeT = 0;
  let popT = 0;
  let camShake = 0;
  let opening = false;
  let lidAngle = 0;
  let lidTarget = 0;
  let lidVel = 0;
  let beamTarget = 0;
  const clock = new THREE.Clock();

  function applyTier(i) {
    tier = i;
    const m = mats[i];
    parts.body.forEach((mesh) => { mesh.material = m.body; });
    parts.trim.forEach((mesh) => { mesh.material = m.trim; });
    parts.lock.forEach((mesh) => { mesh.material = m.lock; });
    halo.material.color.setHex(TIERS[i].glow);
    sparkMat.color.setHex(TIERS[i].glow);
    rim.color.setHex(TIERS[i].rim);
    insideLight.color.setHex(TIERS[i].glow);
    beam.material.color.setHex(TIERS[i].glow);
    halo.scale.setScalar(6.5 + i * 0.6);
    gem.visible = i >= 2;
    gem.material.color.setHex(i === 3 ? 0x67e8f9 : 0xff2d55);
    gem.material.emissive.setHex(i === 3 ? 0x0e7490 : 0x8a0020);
    crystals.visible = i === 3;
  }
  applyTier(initialTier);

  function burst(color) {
    burstMat.color.setHex(color);
    for (let i = 0; i < BURST; i++) {
      burstPos.set([0, 0.9, 0.2], i * 3);
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = 2.5 + Math.random() * 3.5;
      burstVel.set([Math.sin(ph) * Math.cos(th) * sp, Math.abs(Math.cos(ph)) * sp * 0.9 + 1, Math.sin(ph) * Math.sin(th) * sp], i * 3);
    }
    burstGeo.attributes.position.needsUpdate = true;
    burstLife = 1;
  }

  function resize() {
    const w = container.clientWidth || 300;
    const h = container.clientHeight || 300;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // מסך צר: מתרחקים קצת כדי שהתיבה תיכנס
    camera.position.z = camBase.z * Math.max(1, 0.9 / camera.aspect);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let raf = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    const t = clock.elapsedTime;

    // ריחוף וסיבוב עדין
    const idle = opening ? 0.3 : 1;
    root.position.y = Math.sin(t * 2) * 0.07 * idle;
    root.rotation.y = Math.sin(t * 0.7) * 0.32 * idle + (opening ? 0 : 0);

    // לחיצה: "מעיכה" וקפיצה
    if (shakeT > 0) {
      shakeT = Math.max(0, shakeT - dt * 3.2);
      const k = Math.sin((1 - shakeT) * Math.PI * 3) * shakeT;
      chest.scale.set(1 + k * 0.12, 1 - k * 0.14, 1 + k * 0.12);
      chest.rotation.z = Math.sin((1 - shakeT) * Math.PI * 5) * shakeT * 0.12;
    } else {
      chest.scale.lerp(new THREE.Vector3(1, 1, 1), 0.2);
      chest.rotation.z *= 0.8;
    }
    // שדרוג: קפיצה גדולה + הבזק
    if (popT > 0) {
      popT = Math.max(0, popT - dt * 1.8);
      const s = 1 + Math.sin(popT * Math.PI) * 0.22;
      root.scale.setScalar(s);
      parts.body.forEach((m) => { if (m.material.emissive) m.material.emissiveIntensity = (tier === 3 ? 0.25 : 0) + popT * 1.2; });
    } else {
      root.scale.setScalar(1);
    }
    if (camShake > 0) {
      camShake = Math.max(0, camShake - dt * 2.5);
      camera.position.x = (Math.random() - 0.5) * camShake * 0.25;
      camera.position.y = camBase.y + (Math.random() - 0.5) * camShake * 0.25;
    } else {
      camera.position.x *= 0.85;
      camera.position.y += (camBase.y - camera.position.y) * 0.15;
    }

    // מכסה עם "קפיץ"
    const force = (lidTarget - lidAngle) * 60 - lidVel * 9;
    lidVel += force * dt;
    lidAngle += lidVel * dt;
    hinge.rotation.x = -lidAngle;

    // אור וקרן מתוך התיבה
    beam.material.opacity += (beamTarget * 0.32 - beam.material.opacity) * 0.08;
    beam.rotation.y += dt * 0.6;
    insideLight.intensity += (beamTarget * 40 - insideLight.intensity) * 0.1;

    // ניצוצות
    for (let i = 0; i < SPARKS; i++) {
      const s = sparkSeed[i];
      const a = s.a + t * s.s * 0.6;
      sparkPos.set([Math.cos(a) * s.r, ((s.y + t * s.s) % 3.2) + 0.1, Math.sin(a) * s.r * 0.6 - 0.3], i * 3);
    }
    sparkGeo.attributes.position.needsUpdate = true;
    halo.material.opacity = 0.7 + Math.sin(t * 2.4) * 0.15 + (opening ? 0.3 : 0);

    // פיצוץ
    if (burstLife > 0) {
      burstLife = Math.max(0, burstLife - dt * 0.9);
      for (let i = 0; i < BURST; i++) {
        burstVel[i * 3 + 1] -= 6 * dt;
        burstPos[i * 3] += burstVel[i * 3] * dt;
        burstPos[i * 3 + 1] += burstVel[i * 3 + 1] * dt;
        burstPos[i * 3 + 2] += burstVel[i * 3 + 2] * dt;
      }
      burstGeo.attributes.position.needsUpdate = true;
      burstMat.opacity = burstLife;
    }

    // מטבעות
    if (coins.visible) {
      coinState.forEach((c, i) => {
        c.v.y -= 7 * dt;
        c.p.addScaledVector(c.v, dt);
        if (c.p.y < 0.05) { c.p.y = 0.05; c.v.y *= -0.35; c.v.x *= 0.7; c.v.z *= 0.7; }
        c.r.x += c.w.x * dt; c.r.z += c.w.z * dt;
        dummy.position.copy(c.p);
        dummy.rotation.set(c.r.x, 0, c.r.z);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        coins.setMatrixAt(i, dummy.matrix);
      });
      coins.instanceMatrix.needsUpdate = true;
    }

    renderer.render(scene, camera);
  }
  frame();

  return {
    setTier: applyTier,
    shake() { shakeT = 1; },
    upgrade(i) {
      applyTier(i);
      popT = 1;
      camShake = 1;
      burst(TIERS[i].glow);
    },
    open() {
      opening = true;
      lidTarget = 1.95; // בערך 110 מעלות
      beamTarget = 1;
      camShake = 0.6;
      burst(TIERS[tier].glow);
      coins.visible = true;
      coinState.length = 0;
      for (let i = 0; i < COINS; i++) {
        coinState.push({
          p: new THREE.Vector3((Math.random() - 0.5) * 0.8, H + 0.1, (Math.random() - 0.5) * 0.5),
          v: new THREE.Vector3((Math.random() - 0.5) * 4, 4 + Math.random() * 3.5, 0.5 + Math.random() * 2.5),
          r: new THREE.Euler(Math.random() * 3, 0, Math.random() * 3),
          w: new THREE.Vector3(5 + Math.random() * 8, 0, 4 + Math.random() * 6),
        });
      }
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.dispose();
      pmrem.dispose();
      canvas.remove();
    },
  };
}
