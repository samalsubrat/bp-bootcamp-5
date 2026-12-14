// Treasure Delve: Neon Heist. The 3D city block (WebGL via three.js, vendored in ./vendor, no network).
// Presentation only. app.js hands it the board layout and each state the server has CONFIRMED; this
// module animates towards that state and never decides, predicts or sends a move. Picking a tile only
// reports which tile was touched; app.js decides whether that is a move to request.
//
// Theme mapping: walls = neon towers, floor = wet asphalt, treasures = gems in glass display cases,
// exit portal = the getaway car (it starts up when every gem is taken), player = a heister with a lantern.
import * as THREE from './vendor/three.module.js';

const DIR_YAW = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 };
const DIR_VEC = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] };
const TILE_T = 0.14;
const NEON = [0xff3e9a, 0x22e4ff, 0x9b5cff, 0xffc94d];
const C = { pink: 0xff3e9a, cyan: 0x22e4ff, purple: 0x9b5cff, gold: 0xffc94d, lantern: 0xffd9a0, hint: 0xffd23f };
const GEM_COLORS = { 10: '#34d399', 20: '#60a5fa', 30: '#c084fc', 50: '#fb7185' };
const gemColor = (value) => GEM_COLORS[value] ?? '#f5c451';

const hash = (x, y, s = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return n - Math.floor(n);
};
const damp = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));
const dampAngle = (current, target, rate, dt) => {
  const diff = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + diff * (1 - Math.exp(-rate * dt));
};
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const rng = (seed) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

// --- Procedural textures (canvas, generated once) ----------------------------------------------------
function canvasTexture(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(c);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function speckle(g, w, h, count, light, dark, random = Math.random) {
  for (let i = 0; i < count; i += 1) {
    const s = 1 + random() * 2.2;
    g.fillStyle = random() < 0.5 ? light : dark;
    g.fillRect(random() * w, random() * h, s, s);
  }
}

const asphaltTexture = () => canvasTexture(128, 128, (g, n) => {
  g.fillStyle = '#4a4762';
  g.fillRect(0, 0, n, n);
  speckle(g, n, n, 1400, 'rgba(255,255,255,0.07)', 'rgba(0,0,0,0.22)');
  const stain = g.createRadialGradient(n * 0.65, n * 0.4, 2, n * 0.65, n * 0.4, n * 0.35);
  stain.addColorStop(0, 'rgba(0,0,0,0.28)');
  stain.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = stain;
  g.fillRect(0, 0, n, n);
  g.strokeStyle = 'rgba(190,180,220,0.35)'; // curb
  g.lineWidth = 7;
  g.strokeRect(3.5, 3.5, n - 7, n - 7);
  g.strokeStyle = 'rgba(0,0,0,0.5)';
  g.lineWidth = 2;
  g.strokeRect(8, 8, n - 16, n - 16);
});

/** Tower facade: a window grid with some windows lit. Returns the colour map and a matching glow map. */
function facadeTextures(seed) {
  const random = rng(seed * 9301 + 49297);
  const bases = ['#211c33', '#1c2233', '#2a1d2e', '#182432'];
  const lights = ['#ffd38a', '#7fe9ff', '#ff8ad8', '#ffe9b8'];
  const base = bases[seed % bases.length];
  const cols = 4;
  const rows = 8;
  const lit = [];
  for (let i = 0; i < cols * rows; i += 1) lit.push(random() < 0.42 ? lights[Math.floor(random() * lights.length)] : null);
  const draw = (glow) => (g, w, h) => {
    g.fillStyle = glow ? '#000' : base;
    g.fillRect(0, 0, w, h);
    if (!glow) speckle(g, w, h, 500, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.2)', random);
    const cw = w / cols;
    const ch = h / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const color = lit[r * cols + c];
        const x = c * cw + cw * 0.18;
        const y = r * ch + ch * 0.2;
        if (color) {
          g.fillStyle = color;
          g.fillRect(x, y, cw * 0.64, ch * 0.56);
        } else if (!glow) {
          const glass = g.createLinearGradient(x, y, x + cw * 0.64, y + ch * 0.56);
          glass.addColorStop(0, '#2c2f52');
          glass.addColorStop(1, '#0c0b16');
          g.fillStyle = glass;
          g.fillRect(x, y, cw * 0.64, ch * 0.56);
        }
      }
    }
    if (!glow) {
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let r = 1; r < rows; r += 1) g.fillRect(0, r * ch - 1, w, 2);
    }
  };
  return { map: canvasTexture(128, 256, draw(false)), glow: canvasTexture(128, 256, draw(true)) };
}

const roofTexture = () => canvasTexture(128, 128, (g, n) => {
  g.fillStyle = '#5a5470';
  g.fillRect(0, 0, n, n);
  speckle(g, n, n, 1200, 'rgba(255,255,255,0.1)', 'rgba(0,0,0,0.2)');
  g.strokeStyle = 'rgba(0,0,0,0.45)';
  g.lineWidth = 8;
  g.strokeRect(4, 4, n - 8, n - 8);
});

const sandTexture = () => canvasTexture(128, 128, (g, n) => {
  g.fillStyle = '#e6cfa6';
  g.fillRect(0, 0, n, n);
  speckle(g, n, n, 2200, 'rgba(255,250,235,0.35)', 'rgba(120,90,60,0.15)');
});

const seawallTexture = () => canvasTexture(128, 128, (g, n) => {
  g.fillStyle = '#3b3550';
  g.fillRect(0, 0, n, n);
  for (let r = 0; r < 4; r += 1) {
    for (let c = -1; c < 3; c += 1) {
      const x = c * (n / 2) + (r % 2 ? n / 4 : 0);
      const v = 58 + Math.floor(Math.random() * 18);
      g.fillStyle = `rgb(${v + 8},${v},${v + 20})`;
      g.fillRect(x + 2, r * (n / 4) + 2, n / 2 - 4, n / 4 - 4);
    }
  }
  speckle(g, n, n, 600, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.2)');
});

const glowTexture = () => canvasTexture(64, 64, (g, n) => {
  const grad = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, n, n);
});

const beamTexture = () => canvasTexture(16, 128, (g, w, h) => {
  const grad = g.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0, 'rgba(255,255,255,0.9)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
});

const shirtTexture = () => canvasTexture(128, 128, (g, n) => {
  g.fillStyle = '#ff4fa3';
  g.fillRect(0, 0, n, n);
  for (let i = 0; i < 18; i += 1) { // palm leaves and hibiscus flowers
    const x = Math.random() * n;
    const y = Math.random() * n;
    g.save();
    g.translate(x, y);
    g.rotate(Math.random() * Math.PI);
    g.fillStyle = i % 3 ? '#16c7b6' : '#fff2c2';
    g.beginPath();
    if (i % 3) g.ellipse(0, 0, 14, 4, 0, 0, Math.PI * 2);
    else for (let k = 0; k < 5; k += 1) g.ellipse(Math.cos(k * 1.256) * 4, Math.sin(k * 1.256) * 4, 4, 2.4, k * 1.256, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
});

const SIGN_WORDS = ['HOTEL', '24/7', 'BAR', 'CASH', 'OPEN', 'PAWN', 'CLUB', 'TACOS', 'MOTEL', 'DINER', 'LIQUOR', 'SURF'];
function signTexture(word, color) {
  return canvasTexture(256, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = 'italic 900 62px Impact, "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.shadowColor = color;
    g.shadowBlur = 18;
    g.lineWidth = 5;
    g.strokeStyle = color;
    g.strokeText(word, w / 2, h / 2 + 4);
    g.shadowBlur = 6;
    g.fillStyle = '#ffffff';
    g.fillText(word, w / 2, h / 2 + 4);
  });
}

// --- Shapes ------------------------------------------------------------------------------------------
/** A brilliant-cut gem: a flat-shaded crown and pavilion. */
function makeGem(color) {
  const group = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color, emissive: color, emissiveIntensity: 0.45, metalness: 0.1, roughness: 0.05,
    clearcoat: 1, clearcoatRoughness: 0.05, flatShading: true, envMapIntensity: 1.6,
  });
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.08, 10), mat);
  crown.position.y = 0.04;
  const pavilion = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.24, 10), mat);
  pavilion.rotation.x = Math.PI;
  pavilion.position.y = -0.12;
  crown.castShadow = pavilion.castShadow = true;
  const spin = new THREE.Group();
  spin.add(crown, pavilion);
  group.add(spin);
  return { group, spin, mat };
}

/** The heister: legs, torso in a loud shirt, arms, head, shades and a lantern in one hand. */
function makeCharacter(tex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = new THREE.MeshStandardMaterial({ color: 0xc98d6b, roughness: 0.6 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2b3150, roughness: 0.8 });
  const shirt = new THREE.MeshStandardMaterial({ map: tex.shirt, roughness: 0.7 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15131c, roughness: 0.4, metalness: 0.3 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0xf4f4f8, roughness: 0.5 });
  const mesh = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; return m; };

  const limb = (radius, length, mat, x, y, footMat) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = mesh(new THREE.CapsuleGeometry(radius, length, 4, 10), mat);
    m.position.y = -(length / 2 + radius * 0.6);
    pivot.add(m);
    if (footMat) {
      const foot = mesh(new THREE.BoxGeometry(radius * 2.2, radius * 1.3, radius * 3.4), footMat);
      foot.position.set(0, -(length + radius * 1.4), radius * 0.6);
      pivot.add(foot);
    }
    body.add(pivot);
    return pivot;
  };
  const legL = limb(0.042, 0.15, pants, -0.05, 0.24, shoe);
  const legR = limb(0.042, 0.15, pants, 0.05, 0.24, shoe);
  const torso = mesh(new THREE.CapsuleGeometry(0.085, 0.14, 4, 14), shirt);
  torso.position.y = 0.36;
  torso.scale.z = 0.72;
  body.add(torso);
  const armL = limb(0.03, 0.14, skin, -0.115, 0.44);
  const armR = limb(0.03, 0.14, skin, 0.115, 0.44);
  for (const arm of [armL, armR]) {
    const sleeve = mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.07, 10), shirt);
    sleeve.position.y = -0.02;
    arm.add(sleeve);
  }
  const head = mesh(new THREE.SphereGeometry(0.075, 18, 14), skin);
  head.position.y = 0.6;
  const hair = mesh(new THREE.SphereGeometry(0.079, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.1), dark);
  hair.position.y = 0.612;
  const shades = mesh(new THREE.BoxGeometry(0.13, 0.03, 0.03), new THREE.MeshPhysicalMaterial({ color: 0x0a0a12, metalness: 0.9, roughness: 0.05, clearcoat: 1 }), false);
  shades.position.set(0, 0.61, 0.066);
  body.add(head, hair, shades);

  // Lantern in the right hand: a small cage with a warm bulb.
  const lantern = new THREE.Group();
  const cage = mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.07, 8, 1, true), new THREE.MeshStandardMaterial({ color: 0x3a3226, metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide, wireframe: true }), false);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff0c4, toneMapped: false }));
  lantern.add(cage, bulb);
  lantern.position.set(0, -0.25, 0.03);
  armR.add(lantern);
  return { root, body, legL, legR, armL, armR, bulb, materials: [skin, pants, shirt, dark, shoe] };
}

/** The getaway car: a low pink coupe with glass cabin, spoiler, wheels, lights and underglow. */
function makeCar(tex) {
  const group = new THREE.Group();
  const car = new THREE.Group();
  group.add(car);
  const paint = new THREE.MeshPhysicalMaterial({ color: 0xff2e88, metalness: 0.55, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x140d26, metalness: 0.9, roughness: 0.04, clearcoat: 1, envMapIntensity: 2 });
  const black = new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.6 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdadde8, metalness: 1, roughness: 0.15 });
  const add = (geo, mat, x, y, z, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; car.add(m); return m; };
  add(new THREE.BoxGeometry(0.84, 0.13, 0.42), paint, 0, 0.14, 0);
  const hood = add(new THREE.BoxGeometry(0.26, 0.06, 0.4), paint, 0.29, 0.2, 0);
  hood.rotation.z = -0.18;
  add(new THREE.BoxGeometry(0.38, 0.12, 0.36), glass, -0.06, 0.26, 0);
  add(new THREE.BoxGeometry(0.3, 0.02, 0.34), paint, -0.07, 0.325, 0);
  add(new THREE.BoxGeometry(0.05, 0.02, 0.44), paint, -0.41, 0.28, 0);
  add(new THREE.BoxGeometry(0.02, 0.06, 0.02), black, -0.41, 0.24, 0.16);
  add(new THREE.BoxGeometry(0.02, 0.06, 0.02), black, -0.41, 0.24, -0.16);
  add(new THREE.BoxGeometry(0.05, 0.03, 0.4), chrome, 0.43, 0.1, 0);
  const wheels = [];
  for (const [x, z] of [[0.27, 0.2], [-0.27, 0.2], [0.27, -0.2], [-0.27, -0.2]]) {
    const wheel = new THREE.Group();
    wheel.position.set(x, 0.075, z);
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 18), black);
    tyre.rotation.x = Math.PI / 2;
    tyre.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.062, 10), chrome);
    rim.rotation.x = Math.PI / 2;
    wheel.add(tyre, rim);
    car.add(wheel);
    wheels.push(wheel);
  }
  const head = new THREE.MeshBasicMaterial({ color: 0x555566, toneMapped: false });
  const tail = new THREE.MeshBasicMaterial({ color: 0x441018, toneMapped: false });
  for (const z of [0.13, -0.13]) {
    add(new THREE.BoxGeometry(0.02, 0.035, 0.09), head, 0.425, 0.17, z, false);
    add(new THREE.BoxGeometry(0.02, 0.03, 0.1), tail, -0.425, 0.17, z, false);
  }
  const under = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshBasicMaterial({
    map: tex.glow, color: C.cyan, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  under.rotation.x = -Math.PI / 2;
  under.position.y = 0.012;
  group.add(under);
  const beams = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.3, 24, 1, true), new THREE.MeshBasicMaterial({
    map: tex.beam, color: 0xfff3d6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  beams.rotation.z = Math.PI / 2;
  beams.position.set(1.06, 0.16, 0);
  car.add(beams);
  return { group, car, wheels, head, tail, under, beams, paint };
}

/** A palm tree: a curved trunk and drooping fronds. */
function makePalm(height, lean, random) {
  const group = new THREE.Group();
  const top = new THREE.Vector3(lean, height, lean * 0.3);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(lean * 0.1, height * 0.6, 0), top);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.045, 7, false), new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 }));
  trunk.castShadow = true;
  group.add(trunk);
  const frondGeo = new THREE.PlaneGeometry(0.62, 0.15, 8, 1);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i) + 0.31; // 0 at the trunk, 0.62 at the tip
    pos.setX(i, x);
    pos.setY(i, pos.getY(i) * (1 - x / 0.7)); // taper
    pos.setZ(i, -0.55 * x * x); // droop
  }
  frondGeo.computeVertexNormals();
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1f8a54, roughness: 0.7, side: THREE.DoubleSide });
  const n = 8;
  for (let i = 0; i < n; i += 1) {
    const frond = new THREE.Mesh(frondGeo, leafMat);
    frond.position.copy(top);
    frond.rotation.set(-Math.PI / 2 + 0.25, (i / n) * Math.PI * 2 + random() * 0.3, 0, 'YXZ');
    frond.castShadow = true;
    group.add(frond);
  }
  return group;
}

const oceanShader = {
  uniforms: {
    uTime: { value: 0 }, uRadius: { value: 6 },
    uDeep: { value: new THREE.Color(0x0d1f4a) }, uShallow: { value: new THREE.Color(0x19c2c9) },
    uGlow: { value: new THREE.Color(0xff6aa8) }, uSun: { value: new THREE.Color(0xffa24d) },
  },
  vertexShader: 'varying vec3 vPos; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vPos = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
  fragmentShader: `uniform float uTime; uniform float uRadius; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uGlow; uniform vec3 uSun; varying vec3 vPos;
    void main(){
      float d = length(vPos.xz);
      float shore = smoothstep(uRadius + 2.2, uRadius + 0.2, d);
      float w = sin(vPos.x * 1.6 + uTime * 0.7) * 0.5 + sin(vPos.z * 2.1 - uTime * 0.9) * 0.5;
      float glint = smoothstep(0.965, 1.0, sin(vPos.z * 3.2 + vPos.x * 0.6 + w * 1.4 - uTime * 1.1)) * smoothstep(0.2, 0.9, sin(vPos.x * 0.9 + uTime * 0.3) * 0.5 + 0.5);
      float far = smoothstep(uRadius, uRadius * 3.0, -vPos.z);
      vec3 col = mix(uDeep, uShallow, shore * 0.75);
      col = mix(col, uSun * 0.55, far * 0.6);
      col += mix(uGlow, uSun, far) * glint * 0.16;
      float foam = smoothstep(uRadius + 0.75, uRadius + 0.35, d) * (0.5 + 0.5 * sin(d * 18.0 - uTime * 3.0));
      col += vec3(foam * 0.35);
      float alpha = 1.0 - smoothstep(uRadius * 1.15, uRadius * 2.4, length(vec2(vPos.x * 0.6, vPos.z)));
      gl_FragColor = vec4(col, alpha);
    }`,
};

// --- Particles ---------------------------------------------------------------------------------------
class Sparks {
  constructor(scene, texture, capacity = 600) {
    this.capacity = capacity;
    this.items = [];
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({
      size: 0.12, map: texture, vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(origin, color, count, { speed = 2.4, up = 1.8, gravity = 3.2, life = 0.9, spread = 0.12 } = {}) {
    const c = new THREE.Color(color);
    for (let i = 0; i < count; i += 1) {
      if (this.items.length >= this.capacity) this.items.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.items.push({
        x: origin.x + (Math.random() - 0.5) * spread, y: origin.y, z: origin.z + (Math.random() - 0.5) * spread,
        vx: Math.cos(a) * s, vy: up * (0.4 + Math.random()), vz: Math.sin(a) * s,
        g: gravity, age: 0, life: life * (0.6 + Math.random() * 0.6),
        c: Math.random() < 0.25 ? new THREE.Color(0xfff6d5) : c,
      });
    }
  }

  update(dt) {
    this.items = this.items.filter((p) => (p.age += dt) < p.life);
    let i = 0;
    for (const p of this.items) {
      p.vy -= p.g * dt;
      p.vx *= 0.97; p.vz *= 0.97;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const fade = 1 - p.age / p.life;
      this.pos.set([p.x, p.y, p.z], i * 3);
      this.col.set([p.c.r * fade, p.c.g * fade, p.c.b * fade], i * 3);
      i += 1;
    }
    this.geo.setDrawRange(0, i);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}

/** A sunset sky baked into an environment map, so wet asphalt, gems and paint reflect neon and sun. */
function sunsetEnvironment(renderer) {
  const env = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vP; void main(){
      float h = normalize(vP).y;
      vec3 top = vec3(0.10, 0.04, 0.28); vec3 mid = vec3(1.0, 0.24, 0.55); vec3 hor = vec3(1.0, 0.6, 0.25); vec3 low = vec3(0.05, 0.02, 0.1);
      vec3 c = h > 0.0 ? mix(hor, mix(mid, top, smoothstep(0.15, 0.7, h)), smoothstep(0.0, 0.15, h)) : mix(hor * 0.5, low, smoothstep(0.0, -0.3, h));
      gl_FragColor = vec4(c, 1.0);
    }`,
  }));
  env.add(sky);
  const panel = (color, x, y, z, w, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(0xff3e9a, 6, 2, 4, 3, 0.6);
  panel(0x22e4ff, -6, 1.5, 3, 3, 0.5);
  panel(0x9b5cff, 0, 3, 7, 4, 0.5);
  panel(0xffe2b0, -2, 1, -7, 5, 2);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0.03).texture;
  pmrem.dispose();
  return texture;
}

// --- The city block ----------------------------------------------------------------------------------
/**
 * Creates the 3D view inside `host`. Returns null when WebGL is unavailable (the page then keeps its
 * flat 2D board). Every method is safe to call before a board is set.
 */
export function createDungeon(host, { reducedMotion = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0); // the stage's CSS sunset shows through where the sea fades out
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.environment = sunsetEnvironment(renderer);
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  const tex = {
    asphalt: asphaltTexture(), roof: roofTexture(), sand: sandTexture(), seawall: seawallTexture(),
    glow: glowTexture(), beam: beamTexture(), shirt: shirtTexture(),
    facades: [0, 1, 2, 3, 4, 5].map((i) => facadeTextures(i + 1)),
  };

  // Lights: a low sunset sun throws long shadows; a pink-violet sky fills; the lantern is the warm key.
  const hemi = new THREE.HemisphereLight(0xff8ac4, 0x1a0b2e, 0.6);
  const sun = new THREE.DirectionalLight(0xff9a5a, 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  scene.add(hemi, sun, sun.target);
  // The lantern casts no shadow map of its own (a point-light shadow is six extra passes per frame);
  // the low sun provides the long shadows.
  const lantern = new THREE.PointLight(C.lantern, 0, 0, 1.6);
  const carLight = new THREE.PointLight(C.cyan, 0, 3, 1.6);
  const police = [new THREE.PointLight(0xff2040, 0, 9, 1.4), new THREE.PointLight(0x2050ff, 0, 9, 1.4)];
  scene.add(...police);

  const world = new THREE.Group();
  scene.add(world);
  const boardGroup = new THREE.Group();
  world.add(boardGroup);
  const sparks = new Sparks(scene, tex.glow);

  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.ShaderMaterial({
    ...oceanShader, uniforms: THREE.UniformsUtils.clone(oceanShader.uniforms), transparent: true, depthWrite: false,
  }));
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.95;
  ocean.renderOrder = -1;
  world.add(ocean);

  // Player, ghost, waypoint, hover marker: built once and reused across boards.
  const hero = makeCharacter(tex);
  hero.root.scale.setScalar(1.9);
  const heroGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.glow, color: 0xffc070, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  heroGlow.scale.setScalar(0.5);
  hero.armR.add(heroGlow);
  heroGlow.position.set(0, -0.25, 0.03);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.6, 32), new THREE.MeshBasicMaterial({
    map: tex.glow, color: 0xffb060, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.012;
  const heroHolder = new THREE.Group();
  heroHolder.add(hero.root, pool, lantern);
  lantern.position.set(0.1, 0.75, 0.15);
  world.add(heroHolder);
  heroHolder.visible = false;

  const ghost = new THREE.Group();
  const ghostOrb = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.glow, color: C.cyan, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  ghostOrb.scale.setScalar(0.55);
  ghostOrb.position.y = 0.35;
  ghost.add(ghostOrb);
  ghost.visible = false;
  world.add(ghost);

  // Waypoint: a tall gold light column on the suggested tile and a chevron pointing the way.
  const waypoint = new THREE.Group();
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 32, 1, true), new THREE.MeshBasicMaterial({
    map: tex.beam, color: C.hint, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  column.position.y = 1.1;
  const chevronMat = new THREE.MeshBasicMaterial({ color: C.hint, toneMapped: false });
  const chevron = new THREE.Group();
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 4), chevronMat);
  head.rotation.x = Math.PI / 2;
  head.position.z = 0.12;
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.05, 0.24), chevronMat);
  shaft.position.z = -0.08;
  chevron.add(head, shaft);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 40), new THREE.MeshBasicMaterial({ color: C.hint, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.014;
  waypoint.add(column, ring);
  waypoint.visible = chevron.visible = false;
  world.add(waypoint, chevron);

  const hover = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({
    color: 0xffd166, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  hover.rotation.x = -Math.PI / 2;
  hover.position.y = 0.013;
  world.add(hover);

  // Warm dust and drifting embers in the evening air.
  const dustCount = 180;
  const dustPos = new Float32Array(dustCount * 3);
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.05, map: tex.glow, color: 0xffb3d9, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  dust.frustumCulled = false;
  world.add(dust);

  // Per-board state.
  let board = null;
  let floorMesh = null;
  let floorTiles = [];
  let towers = [];          // { x, y, mesh, mats, h }
  let gems = new Map();     // treasure id -> gem parts
  let car = null;           // makeCar() + state
  let lights = [];          // neon flicker targets
  let route = null;
  const tileTint = new Map();

  const view = {
    active: true, sessionId: null, status: 'preview', facing: 'south',
    from: new THREE.Vector3(), to: new THREE.Vector3(), moveT: 1, walk: 0,
    bump: null, bumpT: 1, shake: 0,
    oil: 1, light: 0, lightTarget: 0, lit: 1, litTarget: 1, heat: 0, heatTarget: 0,
    open: 0, openTarget: 0, openFlash: 0, yaw: 0, fall: 0, fallTarget: 0, board: 0, boardTarget: 0,
    pointer: { x: 0, y: 0 }, time: 0, intro: reducedMotion ? 1 : 0,
    camTarget: new THREE.Vector3(), camDist: 10, camYaw: 0, camPitch: 0,
    winT: -1, hint: null, ghostTo: null,
  };

  const tileX = (x) => x - (board.width - 1) / 2;
  const tileZ = (y) => y - (board.height - 1) / 2;
  const tilePos = (x, y, h = 0) => new THREE.Vector3(tileX(x), h, tileZ(y));
  const shared = new Set(Object.values(tex).flatMap((t) => (Array.isArray(t) ? t.flatMap((f) => [f.map, f.glow]) : [t])));

  function disposeBoard() {
    for (const child of [...boardGroup.children]) {
      boardGroup.remove(child);
      child.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        for (const m of [].concat(o.material ?? [])) {
          if (m.map && !shared.has(m.map)) m.map.dispose();
          m.dispose();
        }
        if (o.isInstancedMesh) o.dispose();
      });
    }
    towers = [];
    gems = new Map();
    car = null;
    lights = [];
    route = null;
    tileTint.clear();
  }

  /** Builds the city block for a board layout. */
  function setBoard(next) {
    disposeBoard();
    board = next;
    const random = rng(board.width * 131 + board.height * 17 + board.walls.length * 7 + 3);
    const walls = new Set(board.walls.map((w) => `${w.x},${w.y}`));
    floorTiles = [];
    const wallTiles = [];
    for (let y = 0; y < board.height; y += 1) {
      for (let x = 0; x < board.width; x += 1) (walls.has(`${x},${y}`) ? wallTiles : floorTiles).push({ x, y });
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();

    // The island: a sandy rim on a seawall, rising out of the sea.
    const rim = 1.05;
    const iw = board.width + rim * 2;
    const ih = board.height + rim * 2;
    const islandGeo = new THREE.BoxGeometry(iw, 1.2, ih);
    const wall = new THREE.MeshStandardMaterial({ map: tex.seawall, roughness: 0.9 });
    const sand = new THREE.MeshStandardMaterial({ map: tex.sand, color: 0xc9b8c8, roughness: 0.95 });
    const island = new THREE.Mesh(islandGeo, [wall, wall, sand, wall, wall, wall]);
    island.position.y = -0.6 - TILE_T;
    island.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(board.width + 0.16, 0.06, board.height + 0.16), new THREE.MeshStandardMaterial({ color: 0x8c87a8, roughness: 0.6 }));
    curb.position.y = -TILE_T + 0.01;
    curb.receiveShadow = true;
    boardGroup.add(island, curb);

    // Palms along the back and the sides (none in front, where they would hide the board).
    const palms = [];
    const backZ = -(board.height / 2 + rim * 0.55);
    for (let x = -board.width / 2 - rim * 0.5; x <= board.width / 2 + rim * 0.5; x += 1.6 + random() * 0.8) palms.push([x, backZ]);
    for (let z = -board.height / 2 + 0.6; z <= 0.2; z += 1.9 + random() * 0.9) {
      palms.push([-(board.width / 2 + rim * 0.55), z], [board.width / 2 + rim * 0.55, z]);
    }
    const palmScale = Math.min(1, Math.max(0.5, Math.max(board.width, board.height) / 8));
    for (const [x, z] of palms) {
      const palm = makePalm(1.3 + random() * 0.9, (random() - 0.5) * 0.7, random);
      palm.scale.setScalar(palmScale);
      palm.position.set(x, -TILE_T, z);
      palm.rotation.y = random() * Math.PI * 2;
      boardGroup.add(palm);
    }

    // Wet asphalt (instanced). Low roughness plus the sunset environment map gives neon reflections.
    floorMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.97, TILE_T, 0.97),
      new THREE.MeshStandardMaterial({ map: tex.asphalt, roughness: 0.32, metalness: 0.12, envMapIntensity: 1.3 }),
      floorTiles.length,
    );
    floorTiles.forEach((t, i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.floor(hash(t.x, t.y, 4) * 4) * (Math.PI / 2));
      m.compose(p.set(tileX(t.x), -TILE_T / 2, tileZ(t.y)), q, s.set(1, 1, 1));
      floorMesh.setMatrixAt(i, m);
      const v = 0.85 + hash(t.x, t.y, 2) * 0.2;
      floorMesh.setColorAt(i, c.setRGB(v, v, v));
    });
    floorMesh.receiveShadow = true;
    boardGroup.add(floorMesh);

    // Towers: lit windows, a neon roof trim, rooftop units and some neon signs on the camera side.
    for (const t of wallTiles) {
      const back = board.height > 1 ? 1 - t.y / (board.height - 1) : 0.5;
      const h = 0.95 + hash(t.x, t.y, 5) * 0.55 + back * 0.55;
      const facade = tex.facades[Math.floor(hash(t.x, t.y, 6) * tex.facades.length)];
      const side = new THREE.MeshStandardMaterial({
        map: facade.map, emissiveMap: facade.glow, emissive: 0xffffff, emissiveIntensity: 1.25, roughness: 0.45, metalness: 0.35, envMapIntensity: 0.9,
      });
      const roof = new THREE.MeshStandardMaterial({ map: tex.roof, roughness: 0.85 });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.94, h, 0.94), [side, side, roof, side, side, side]);
      mesh.position.set(tileX(t.x), h / 2 - TILE_T, tileZ(t.y));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const neonColor = NEON[Math.floor(hash(t.x, t.y, 7) * NEON.length)];
      const trimMat = new THREE.MeshBasicMaterial({ color: neonColor, toneMapped: false });
      const group = new THREE.Group();
      group.add(mesh);
      const top = h - TILE_T;
      for (const [w, d, x, z] of [[0.96, 0.03, 0, 0.475], [0.96, 0.03, 0, -0.475], [0.03, 0.96, 0.475, 0], [0.03, 0.96, -0.475, 0]]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.035, d), trimMat);
        trim.position.set(tileX(t.x) + x, top + 0.005, tileZ(t.y) + z);
        group.add(trim);
      }
      const mats = [side, roof, trimMat];
      const tower = { x: t.x, y: t.y, mats, opacity: 1 };
      if (hash(t.x, t.y, 8) < 0.55) {
        const unit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.18), new THREE.MeshStandardMaterial({ color: 0x77738c, metalness: 0.6, roughness: 0.4 }));
        unit.position.set(tileX(t.x) + (hash(t.x, t.y, 9) - 0.5) * 0.4, top + 0.06, tileZ(t.y) + (hash(t.x, t.y, 10) - 0.5) * 0.4);
        unit.castShadow = true;
        group.add(unit);
        mats.push(unit.material);
      }
      const southOpen = t.y === board.height - 1 || !walls.has(`${t.x},${t.y + 1}`);
      if (southOpen && hash(t.x, t.y, 11) < 0.45) {
        const word = SIGN_WORDS[Math.floor(hash(t.x, t.y, 12) * SIGN_WORDS.length)];
        const color = ['#ff3e9a', '#22e4ff', '#b77bff', '#ffd23f'][Math.floor(hash(t.x, t.y, 13) * 4)];
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.32), new THREE.MeshBasicMaterial({
          map: signTexture(word, color), transparent: true, toneMapped: false, depthWrite: false,
        }));
        sign.position.set(tileX(t.x), Math.min(top - 0.2, 0.75 + hash(t.x, t.y, 14) * 0.4), tileZ(t.y) + 0.48);
        group.add(sign);
        lights.push({ mat: sign.material, tower, phase: hash(t.x, t.y, 15) * 50, flicker: hash(t.x, t.y, 16) < 0.3 });
      }
      boardGroup.add(group);
      towers.push(tower);
    }

    // Gems in glass display cases on white plinths.
    for (const t of board.treasures) {
      const color = new THREE.Color(gemColor(t.value));
      const gem = makeGem(color);
      gem.group.position.copy(tilePos(t.x, t.y, 0.62));
      gem.spin.scale.setScalar(1.25);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex.glow, color, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.scale.setScalar(0.9);
      gem.group.add(glow);
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.36, 20), new THREE.MeshStandardMaterial({ color: 0xf2eef8, roughness: 0.35, metalness: 0.1 }));
      plinth.position.copy(tilePos(t.x, t.y, 0.18));
      plinth.castShadow = true;
      plinth.receiveShadow = true;
      const caseMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.18, clearcoat: 1, envMapIntensity: 2, depthWrite: false,
      });
      const glassCase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.36), caseMat);
      glassCase.position.copy(tilePos(t.x, t.y, 0.57));
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(glassCase.geometry), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.8 }));
      edges.position.copy(glassCase.position);
      const floorGlow = new THREE.Mesh(new THREE.CircleGeometry(0.45, 24), new THREE.MeshBasicMaterial({
        map: tex.glow, color, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      floorGlow.rotation.x = -Math.PI / 2;
      floorGlow.position.copy(tilePos(t.x, t.y, 0.012));
      boardGroup.add(gem.group, plinth, glassCase, edges, floorGlow);
      gems.set(t.id, {
        ...gem, glow, floorGlow, glassCase, edges, x: t.x, y: t.y, value: t.value, color,
        hidden: false, collectT: -1, phase: hash(t.x, t.y, 3) * 6,
      });
    }

    // The getaway car on the exit tile, dark and locked until every gem is taken.
    {
      const made = makeCar(tex);
      made.group.position.copy(tilePos(board.exit.x, board.exit.y));
      made.group.rotation.y = board.exit.x >= board.width / 2 ? Math.PI : 0; // nose towards the open side
      made.group.add(carLight);
      carLight.position.set(0, 0.5, 0);
      const pad = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 4, 1), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0.3, depthWrite: false, toneMapped: false }));
      pad.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
      pad.position.y = 0.013;
      made.group.add(pad);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 3, 32, 1, true), new THREE.MeshBasicMaterial({
        map: tex.beam, color: C.cyan, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
      beacon.position.y = 1.5;
      made.group.add(beacon);
      const lock = new THREE.Group(); // a red hologram padlock
      const lockMat = new THREE.MeshBasicMaterial({ color: 0xff3355, transparent: true, opacity: 0.85, toneMapped: false });
      const lockBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.05), lockMat);
      const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 8, 20, Math.PI), lockMat);
      shackle.position.y = 0.065;
      lock.add(lockBody, shackle);
      lock.position.y = 0.72;
      made.group.add(lock);
      boardGroup.add(made.group);
      car = { ...made, pad, beacon, lock, lockMat, spin: 0, base: made.group.rotation.y };
    }

    // Sun shadow covers the island; the sun sits low in the west for long evening shadows.
    const span = Math.max(board.width, board.height) / 2 + rim + 1;
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 0.5, far: span * 8 });
    sun.shadow.camera.updateProjectionMatrix();
    sun.position.set(-span * 1.6, span * 1.25, -span * 0.7);
    ocean.material.uniforms.uRadius.value = Math.max(iw, ih) / 2;

    for (let i = 0; i < dustCount; i += 1) {
      dustPos.set([(random() - 0.5) * (iw + 1), random() * 2.6, (random() - 0.5) * (ih + 1)], i * 3);
    }
    dustGeo.attributes.position.needsUpdate = true;

    view.sessionId = null;
    view.hint = null;
    waypoint.visible = chevron.visible = false;
    ghost.visible = false;
    fit();
  }

  // --- State ---------------------------------------------------------------------------------------
  /**
   * Shows a confirmed state (or the preview when s is null). A new session snaps into place; later
   * states of the same session animate from what is on screen.
   */
  function setState(s, { sessionId = null, trail = new Set(), facing = 'south', oil = 1 } = {}) {
    if (!board) return;
    const snap = sessionId !== view.sessionId || reducedMotion;
    const prevStatus = view.status;
    view.sessionId = sessionId;
    view.status = s ? s.status : 'preview';
    view.facing = facing;
    view.oil = oil;

    heroHolder.visible = Boolean(s);
    if (s) {
      const target = tilePos(s.position.x, s.position.y);
      if (snap || target.distanceTo(view.to) < 1e-6) {
        view.from.copy(target);
        view.to.copy(target);
        view.moveT = 1;
        heroHolder.position.copy(target);
        if (snap) view.yaw = DIR_YAW[facing] ?? 0;
      } else {
        view.from.copy(heroHolder.position);
        view.to.copy(target);
        view.moveT = 0;
      }
    }

    const collected = new Set(s?.collected ?? []);
    for (const [id, gem] of gems) {
      const take = collected.has(id);
      if (take && !gem.hidden) {
        gem.hidden = true;
        if (snap) setGemVisible(gem, false); else gem.collectT = 0;
      } else if (!take && gem.hidden) {
        gem.hidden = false;
        gem.collectT = -1;
        setGemVisible(gem, true);
        gem.group.scale.setScalar(1);
      }
    }
    const open = s && board.treasures.every((t) => collected.has(t.id)) ? 1 : 0;
    if (open && !view.openTarget && !snap) view.openFlash = 1;
    view.openTarget = open;
    if (snap) view.open = open;

    const playing = view.status === 'playing';
    view.litTarget = view.status === 'preview' || view.status === 'won' ? 1 : 0.35;
    view.lightTarget = !s ? 0 : view.status === 'lost' ? 0.06 : view.status === 'won' ? 0.7 : 0.45 + 0.55 * oil;
    view.heatTarget = view.status === 'lost' ? 1 : playing ? Math.max(0, (0.3 - oil) / 0.3) : 0;
    view.fallTarget = view.status === 'lost' ? 1 : 0;
    view.boardTarget = view.status === 'won' ? 1 : 0;
    if (snap) {
      view.lit = view.litTarget; view.light = view.lightTarget; view.heat = view.heatTarget;
      view.fall = view.fallTarget; view.board = view.boardTarget;
      if (car) car.spin = 0;
    }
    if (!snap && prevStatus === 'playing' && view.status === 'won') view.winT = 0;
    if (!playing) clearHint();

    // Footprints: visited tiles get a faint warm sheen.
    if (floorMesh) {
      const c = new THREE.Color();
      floorTiles.forEach((t, i) => {
        const key = `${t.x},${t.y}`;
        const warm = trail.has(key) ? 1 : 0;
        if (tileTint.get(key) === warm) return;
        tileTint.set(key, warm);
        const v = 0.85 + hash(t.x, t.y, 2) * 0.2;
        floorMesh.setColorAt(i, warm ? c.setRGB(v * 1.25, v * 1.05, v * 0.9) : c.setRGB(v, v, v));
      });
      floorMesh.instanceColor.needsUpdate = true;
    }
  }

  function setGemVisible(gem, on) {
    gem.group.visible = gem.floorGlow.visible = gem.glassCase.visible = gem.edges.visible = on;
  }

  function bump(direction) {
    view.bump = DIR_VEC[direction] ?? null;
    view.bumpT = 0;
    if (!reducedMotion) view.shake = 0.2;
  }

  function burst(x, y, color, count = 40) {
    if (!board || reducedMotion) return;
    sparks.emit(tilePos(x, y, 0.6), color, count);
  }

  function showHint(direction, x, y) {
    if (!board) return;
    view.hint = { direction, at: tilePos(x, y) };
    chevron.rotation.set(0, DIR_YAW[direction] ?? 0, 0);
    waypoint.position.copy(tilePos(x, y));
    waypoint.visible = chevron.visible = true;
  }

  function clearHint() {
    view.hint = null;
    waypoint.visible = chevron.visible = false;
  }

  function showRoute(points) {
    clearRoute();
    if (!board || points.length < 2) return;
    const path = new THREE.CurvePath();
    for (let i = 1; i < points.length; i += 1) {
      path.add(new THREE.LineCurve3(tilePos(...points[i - 1], 0.06), tilePos(...points[i], 0.06)));
    }
    const geo = new THREE.TubeGeometry(path, (points.length - 1) * 6, 0.045, 8, false);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: C.pink, transparent: true, opacity: 0.9, toneMapped: false }));
    const total = geo.index.count;
    geo.setDrawRange(0, reducedMotion ? total : 0);
    boardGroup.add(mesh);
    route = { mesh, total, shown: reducedMotion ? total : 0, speed: total / ((points.length - 1) * 0.14) };
  }

  function clearRoute() {
    if (route) {
      boardGroup.remove(route.mesh);
      route.mesh.geometry.dispose();
      route.mesh.material.dispose();
      route = null;
    }
    ghost.visible = false;
    view.ghostTo = null;
  }

  function setGhost(x, y) {
    if (!board) return;
    const target = tilePos(x, y);
    if (!ghost.visible) ghost.position.copy(target);
    ghost.visible = true;
    view.ghostTo = target;
  }

  function setHover(tile, ok) {
    if (!board || !tile) { hover.userData.on = false; return; }
    hover.position.x = tileX(tile.x);
    hover.position.z = tileZ(tile.y);
    hover.material.color.set(ok ? 0xffd166 : 0x94a3b8);
    hover.userData.on = true;
  }

  // --- Picking and projection ----------------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function pick(clientX, clientY) {
    if (!board) return null;
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
    if (!hit) return null;
    const x = Math.round(hit.x + (board.width - 1) / 2);
    const y = Math.round(hit.z + (board.height - 1) / 2);
    return x >= 0 && y >= 0 && x < board.width && y < board.height ? { x, y } : null;
  }

  function project(x, y, h = 0.6) {
    if (!board) return null;
    const v = tilePos(x, y, h).applyMatrix4(world.matrixWorld).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  // --- Camera ----------------------------------------------------------------------------------------
  function fit() {
    const w = host.clientWidth || 1;
    const h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!board) return;
    const radius = 0.5 * Math.hypot(board.width, board.height) + 0.8;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    view.camDist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 0.8;
  }

  function updateCamera(dt) {
    const follow = board && heroHolder.visible && Math.max(board.width, board.height) > 5 ? 0.28 : 0;
    const goal = new THREE.Vector3().copy(heroHolder.position).multiplyScalar(follow);
    goal.z += 0.5;
    view.camTarget.x = damp(view.camTarget.x, goal.x, 3, dt);
    view.camTarget.z = damp(view.camTarget.z, goal.z, 3, dt);
    // Fly-in on load: from high and to the side, down to the play angle.
    if (view.intro < 1) view.intro = Math.min(1, view.intro + dt / 2.6);
    const k = ease(view.intro);
    const orbit = view.status === 'preview' && !reducedMotion ? Math.sin(view.time * 0.22) * 0.3 : 0;
    const winOrbit = view.status === 'won' && !reducedMotion ? Math.sin(view.time * 0.35) * 0.18 : 0;
    const yaw = (1 - k) * 1.3 + orbit + winOrbit + view.pointer.x * -0.12;
    const pitch = THREE.MathUtils.degToRad(56 + (1 - k) * 22) + view.pointer.y * 0.06;
    view.camYaw = damp(view.camYaw, yaw, 4, dt);
    view.camPitch = damp(view.camPitch || pitch, pitch, 4, dt);
    const d = view.camDist * (1 + (1 - k) * 1.1);
    camera.position.set(
      view.camTarget.x + Math.sin(view.camYaw) * Math.cos(view.camPitch) * d,
      Math.sin(view.camPitch) * d,
      view.camTarget.z + Math.cos(view.camYaw) * Math.cos(view.camPitch) * d,
    );
    if (view.shake > 0) {
      view.shake = Math.max(0, view.shake - dt);
      const a = view.shake * 0.5;
      camera.position.x += (Math.random() - 0.5) * a;
      camera.position.y += (Math.random() - 0.5) * a;
    }
    camera.lookAt(view.camTarget.x, 0, view.camTarget.z);
  }

  // --- Frame loop ------------------------------------------------------------------------------------
  // Automatic quality: if frames are slow (an old GPU, or software WebGL), drop the pixel ratio, then
  // shadows, then render every other frame. It never goes back up within a page view.
  const quality = { level: 0, slow: 0, skip: false, flip: false };
  function adapt(frameMs) {
    quality.slow = frameMs > 45 ? quality.slow + 1 : Math.max(0, quality.slow - 1);
    if (quality.slow < 20 || quality.level >= 3) return;
    quality.slow = 0;
    quality.level += 1;
    if (quality.level === 1) { renderer.setPixelRatio(1); fit(); }
    if (quality.level === 2) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; }); }
    if (quality.level === 3) quality.skip = true;
  }

  let raf = 0;
  let last = performance.now();
  function frame(now = performance.now()) {
    raf = requestAnimationFrame(frame);
    if (!view.active || document.hidden) { last = now; return; }
    if (quality.skip && (quality.flip = !quality.flip)) return;
    const frameMs = now - last;
    const dt = Math.min(Math.max(frameMs, 0) / 1000, 0.05);
    last = now;
    adapt(frameMs);
    view.time += dt;
    const t = view.time;
    const motion = reducedMotion ? 0 : 1;

    view.lit = damp(view.lit, view.litTarget, 3, dt);
    view.light = damp(view.light, view.lightTarget, 4, dt);
    view.open = damp(view.open, view.openTarget, 3, dt);
    view.heat = damp(view.heat, view.heatTarget, 3, dt);
    view.fall = damp(view.fall, view.fallTarget, 5, dt);
    hemi.intensity = 0.35 + 0.6 * view.lit;
    sun.intensity = 0.55 + 1.6 * view.lit;
    ocean.material.uniforms.uTime.value = t * motion;

    // The heister: walk between tiles, swing arms and legs, turn to face the way they go.
    if (heroHolder.visible) {
      let walking = 0;
      if (view.moveT < 1) {
        view.moveT = Math.min(1, view.moveT + dt / 0.2);
        heroHolder.position.lerpVectors(view.from, view.to, ease(view.moveT));
        heroHolder.position.y = Math.sin(Math.PI * view.moveT) * 0.06;
        walking = 1;
        view.walk += dt * 14;
      }
      let nudgeX = 0;
      let nudgeZ = 0;
      if (view.bump && view.bumpT < 1) {
        view.bumpT = Math.min(1, view.bumpT + dt / 0.3);
        const kk = Math.sin(Math.PI * view.bumpT) * 0.16;
        nudgeX = view.bump[0] * kk;
        nudgeZ = view.bump[1] * kk;
      }
      view.yaw = dampAngle(view.yaw, DIR_YAW[view.facing] ?? 0, 12, dt);
      hero.root.rotation.y = view.yaw;
      hero.root.position.set(nudgeX, 0, nudgeZ);
      const swing = walking ? Math.sin(view.walk) * 0.7 : Math.sin(t * 2) * 0.04 * motion;
      hero.legL.rotation.x = swing;
      hero.legR.rotation.x = -swing;
      hero.armL.rotation.x = -swing * 0.8;
      hero.armR.rotation.x = swing * 0.5 - 0.25;
      hero.body.position.y = Math.abs(Math.sin(view.walk)) * 0.02 * walking + Math.sin(t * 2.2) * 0.006 * motion;
      hero.root.rotation.x = -view.fall * 1.45; // a lost run: down they go
      hero.root.position.y = view.fall * 0.06;
      const flicker = 1 + (Math.sin(t * 13) * 0.04 + Math.sin(t * 7.3) * 0.05) * motion;
      lantern.intensity = 14 * view.light * flicker;
      lantern.distance = 4 + 8 * view.light;
      hero.bulb.material.color.setScalar(0.25 + 0.75 * Math.min(1, view.light * 1.4));
      heroGlow.material.opacity = 0.15 + 0.6 * view.light;
      pool.material.opacity = 0.08 + 0.38 * view.light;
      pool.scale.setScalar(0.6 + 0.9 * view.light);
      // Won: the heister climbs into the car.
      const inCar = view.status === 'won' ? 1 : 0;
      hero.root.scale.setScalar(damp(hero.root.scale.x, inCar ? 0.001 : 1.9, 6, dt));
    } else {
      lantern.intensity = 0;
    }

    // Gems: spin and bob in their cases; when taken the glass shatters and the gem flies up.
    for (const gem of gems.values()) {
      gem.spin.rotation.y = t * 1.3 + gem.phase;
      if (gem.collectT >= 0) {
        if (gem.collectT === 0) {
          gem.glassCase.visible = false;
          gem.edges.visible = false;
          sparks.emit(gem.glassCase.position, 0xdff6ff, 30, { speed: 2.2, up: 1.2, gravity: 5, life: 0.7, spread: 0.3 });
        }
        gem.collectT += dt;
        const kk = Math.min(1, gem.collectT / 0.6);
        gem.group.position.y = 0.62 + kk * 1.1;
        gem.group.scale.setScalar(kk < 0.35 ? 1 + kk : Math.max(0.001, 1.35 * (1 - (kk - 0.35) / 0.65)));
        gem.floorGlow.material.opacity = 0.45 * (1 - kk);
        if (kk >= 1) { gem.collectT = -1; setGemVisible(gem, false); }
      } else if (!gem.hidden) {
        gem.group.position.y = 0.62 + Math.sin(t * 2 + gem.phase) * 0.035 * motion;
        gem.glow.material.opacity = 0.5 + Math.sin(t * 3 + gem.phase) * 0.15 * motion;
      }
    }

    // The getaway car: dark until open; then lights, underglow and a guiding beacon. A win spins it out.
    if (car) {
      const o = view.open;
      car.head.color.setRGB(0.33 + 0.67 * o, 0.33 + 0.62 * o, 0.4 + 0.45 * o);
      car.tail.color.setRGB(0.27 + 0.73 * o, 0.06 + 0.1 * o, 0.1 + 0.1 * o);
      car.under.material.opacity = 0.75 * o * (0.85 + Math.sin(t * 6) * 0.15 * motion);
      car.beams.material.opacity = 0.22 * o;
      car.beacon.material.opacity = 0.5 * o * (1 - view.board);
      car.pad.material.opacity = 0.25 + 0.6 * o;
      car.lock.visible = o < 0.5;
      car.lock.position.y = 0.72 + Math.sin(t * 2.5) * 0.04 * motion;
      car.lock.rotation.y = t * 1.2;
      carLight.intensity = 2.4 * o;
      car.car.position.y = o > 0.5 ? Math.sin(t * 40) * 0.004 * motion : 0; // engine idle
      if (view.openFlash > 0) {
        if (view.openFlash === 1) sparks.emit(car.group.position.clone().setY(0.7), 0xff3355, 40, { speed: 2, up: 1.5 });
        view.openFlash = Math.max(0, view.openFlash - dt * 1.5);
        car.paint.emissive.setRGB(view.openFlash * 0.6, view.openFlash * 0.1, view.openFlash * 0.35);
      }
      if (view.winT >= 0) {
        view.winT += dt;
        if (view.winT > 0.45 && view.winT < 2.1) {
          car.spin += dt * 7 * Math.sin(Math.min(1, (view.winT - 0.45) / 1.65) * Math.PI);
          if (Math.random() < 0.6) sparks.emit(car.group.position.clone().setY(0.1), 0xd8d4e8, 2, { speed: 0.8, up: 0.6, gravity: -0.3, life: 1.4, spread: 0.6 });
          for (const w of car.wheels) w.rotation.z -= dt * 30;
        }
        if (view.winT < 0.06) sparks.emit(car.group.position.clone().setY(0.6), C.pink, 120, { speed: 3.6, up: 3.2 });
        if (view.winT > 2.6) view.winT = -1;
      }
      car.group.rotation.y = car.base + car.spin;
      if (o > 0.5 && !reducedMotion && Math.random() < dt * 8) {
        sparks.emit(car.group.position.clone().setY(0.05), C.cyan, 1, { speed: 0.3, up: 1.2, gravity: -0.5, life: 1.2, spread: 0.7 });
      }
    }

    // Towers: neon signs hum (a few flicker); towers in front of the heister fade so they never hide them.
    for (const l of lights) {
      const on = !l.flicker || Math.sin(t * 9 + l.phase) > -0.92 || !motion;
      l.mat.opacity = (on ? 0.95 : 0.25) * l.tower.opacity;
    }
    const hp = heroHolder.visible ? { x: Math.round(view.to.x + (board?.width - 1) / 2), y: Math.round(view.to.z + (board?.height - 1) / 2) } : null;
    for (const tower of towers) {
      const dy = hp ? tower.y - hp.y : 0;
      const hide = hp && dy > 0 && dy <= 2 && Math.abs(tower.x - hp.x) <= (dy === 1 ? 1 : 0);
      tower.opacity = damp(tower.opacity, hide ? 0.22 : 1, 8, dt);
      const solid = tower.opacity > 0.98;
      for (const mat of tower.mats) {
        mat.transparent = !solid;
        mat.opacity = solid ? 1 : tower.opacity;
        mat.depthWrite = solid;
      }
    }

    // Heat: police lights sweep the block as the lantern runs dry, and after a lost run.
    const heat = view.heat;
    for (let i = 0; i < police.length; i += 1) {
      const a = t * 2.4 + i * Math.PI;
      const r = board ? Math.max(board.width, board.height) * 0.6 : 3;
      police[i].position.set(Math.cos(a) * r, 1.6, Math.sin(a) * r);
      const strobe = (Math.sin(t * 16 + i * Math.PI) > 0 ? 1 : 0.15);
      police[i].intensity = heat * 9 * (motion ? strobe : 0.6);
    }

    if (view.hint) {
      const [dx, dz] = DIR_VEC[view.hint.direction] ?? [0, 0];
      const kk = Math.sin(t * 5) * 0.08 * motion;
      chevron.position.set(view.hint.at.x - dx * 0.3 + dx * kk, 1.05 + Math.abs(kk), view.hint.at.z - dz * 0.3 + dz * kk);
      ring.scale.setScalar(1 + Math.sin(t * 5) * 0.08 * motion);
      column.material.opacity = 0.7 + Math.sin(t * 4) * 0.15 * motion;
    }

    if (view.ghostTo) {
      ghost.position.x = damp(ghost.position.x, view.ghostTo.x, 18, dt);
      ghost.position.z = damp(ghost.position.z, view.ghostTo.z, 18, dt);
      ghostOrb.position.y = 0.35 + Math.sin(t * 4) * 0.05 * motion;
      if (!reducedMotion && Math.random() < 0.5) sparks.emit(ghost.position.clone().setY(0.3), C.cyan, 1, { speed: 0.2, up: 0.3, gravity: 0, life: 0.5, spread: 0.1 });
    }

    if (route && route.shown < route.total) {
      route.shown = Math.min(route.total, route.shown + route.speed * dt);
      route.mesh.geometry.setDrawRange(0, Math.floor(route.shown / 3) * 3);
    }

    hover.material.opacity = damp(hover.material.opacity, hover.userData.on ? 0.22 : 0, 12, dt);

    if (!reducedMotion) {
      for (let i = 0; i < dustCount; i += 1) {
        let y = dustPos[i * 3 + 1] + dt * 0.06;
        if (y > 2.6) y = 0;
        dustPos[i * 3 + 1] = y;
        dustPos[i * 3] += Math.sin(t * 0.5 + i) * dt * 0.03;
      }
      dustGeo.attributes.position.needsUpdate = true;
    }

    sparks.update(dt);
    updateCamera(dt);
    renderer.render(scene, camera);
  }

  new ResizeObserver(fit).observe(host);
  fit();
  raf = requestAnimationFrame(frame);

  return {
    canvas: renderer.domElement,
    setBoard,
    setState,
    bump,
    burst,
    showHint,
    clearHint,
    showRoute,
    clearRoute,
    setGhost,
    setHover,
    pick,
    project,
    setPointer(x, y) { view.pointer.x = x; view.pointer.y = y; },
    setActive(on) {
      view.active = on;
      if (on) { last = performance.now(); fit(); }
    },
    dispose() { cancelAnimationFrame(raf); renderer.dispose(); },
  };
}
