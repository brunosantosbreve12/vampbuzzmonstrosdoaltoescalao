/* =========================================================
   VAMPBUZZ 3D - cenário em 3D (Three.js)
   O jogo continua em game.js; este arquivo desenha o mundo 3D
   (chão, túmulos, árvores, névoa, luzes, morcegos e moedas)
   numa tela atrás dos personagens.
   ========================================================= */
(() => {
  'use strict';
  const W3 = { ok: false };
  window.World3D = W3;
  const T = window.THREE;
  const cvs = document.getElementById('world');
  if (!T || !cvs) return;

  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas: cvs, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { return; }
  if (!renderer || !renderer.getContext()) return;

  const MOBILE = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  let quality = MOBILE ? 1 : 2;               // 2 alta, 1 média, 0 baixa (ajusta sozinho)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const FOV = 45;
  const camera = new T.PerspectiveCamera(FOV, 16 / 9, 10, 12000);
  let vW = 960, vH = 540, camD = 652, cssW = 960, cssH = 540, dprIn = 1;

  // ---------- utilidades ----------
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }
  function canvasTex(w, h, draw, nearest = true) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    if (nearest) t.magFilter = T.NearestFilter;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  const glowTex = canvasTex(64, 64, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
  function glow(color, size, opacity) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(size, size, 1);
    return s;
  }

  // ---------- texturas ----------
  const skyTex = canvasTex(4, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#05000c'); gr.addColorStop(0.42, '#22053d'); gr.addColorStop(0.5, '#3a0a5c'); gr.addColorStop(1, '#1a0630');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, false);
  skyTex.wrapS = skyTex.wrapT = T.ClampToEdgeWrapping;
  scene.background = skyTex;
  scene.fog = new T.FogExp2('#2a0848', 0.00042);

  const dirtTex = canvasTex(64, 64, (g, w, h) => {
    const r = rng(7);
    g.fillStyle = '#24083c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = ['#2e0c4d', '#1a052c', '#331055', '#16331a'][Math.floor(r() * 4)];
      g.fillRect(Math.floor(r() * w), Math.floor(r() * h), 2 + Math.floor(r() * 3), 2);
    }
  });
  const cobbleTex = canvasTex(64, 64, (g, w, h) => {
    const r = rng(3);
    g.fillStyle = '#0c0216'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const sh = y % 2 ? 8 : 0;
      g.fillStyle = ['#3d1563', '#46196f', '#351158'][Math.floor(r() * 3)];
      g.fillRect(((x * 16 + sh) % w) + 1, y * 16 + 1, 14, 14);
      g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(((x * 16 + sh) % w) + 1, y * 16 + 1, 14, 3);
      if (r() < 0.3) { g.fillStyle = '#1f6b12'; g.fillRect(((x * 16 + sh) % w) + 12, y * 16 + 12, 4, 4); }
    }
  });
  const brickTex = canvasTex(64, 32, (g, w, h) => {
    g.fillStyle = '#1c0530'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 2; y++) for (let x = -1; x < 3; x++) {
      g.fillStyle = (x + y) % 2 ? '#4a1a75' : '#53207f';
      g.fillRect(x * 32 + (y ? 16 : 0) + 1, y * 16 + 1, 30, 14);
    }
  });
  const mistTex = canvasTex(256, 64, (g, w, h) => {
    const r = rng(11);
    for (let i = 0; i < 40; i++) {
      const x = r() * w, y = h * 0.35 + r() * h * 0.4, rad = 20 + r() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      for (const dx of [-w, 0, w]) g.fillRect(x - rad + dx, y - rad, rad * 2, rad * 2);
    }
  }, false);

  // ---------- materiais ----------
  const M = {
    ground: new T.MeshLambertMaterial({ map: dirtTex }),
    path: new T.MeshLambertMaterial({ map: cobbleTex }),
    stone: new T.MeshLambertMaterial({ color: '#ffffff' }),
    iron: new T.MeshLambertMaterial({ color: '#160320' }),
    wood: new T.MeshLambertMaterial({ color: '#1d0a24' }),
    grass: new T.MeshLambertMaterial({ color: '#1f5a14' }),
    plat: new T.MeshLambertMaterial({ map: brickTex }),
    moss: new T.MeshLambertMaterial({ color: '#226e15', emissive: '#061f03' }),
    lamp: new T.MeshBasicMaterial({ color: '#8dff6a' }),
    neon: new T.MeshBasicMaterial({ color: '#39ff14' }),
    dark: new T.MeshBasicMaterial({ color: '#05000a' }),
    castle: new T.MeshBasicMaterial({ color: '#160428', fog: false }),
    window: new T.MeshBasicMaterial({ color: '#39ff14', transparent: true, opacity: 0.55, fog: false }),
    batBody: new T.MeshLambertMaterial({ color: '#2b0a4a' }),
    batWing: new T.MeshLambertMaterial({ color: '#4a1a75', side: T.DoubleSide }),
    batFlash: new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide }),
    eye: new T.MeshBasicMaterial({ color: '#39ff14' }),
    fang: new T.MeshBasicMaterial({ color: '#ffffff' }),
    coin: new T.MeshStandardMaterial({ color: '#ffcc00', metalness: 0.4, roughness: 0.35, emissive: '#b07800' }),
    coinEdge: new T.MeshStandardMaterial({ color: '#ffe680', metalness: 0.3, roughness: 0.4, emissive: '#c89a10' }),
    shadow: new T.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45, depthWrite: false })
  };
  const GEO = {
    box: new T.BoxGeometry(1, 1, 1),
    cyl: new T.CylinderGeometry(0.6, 1, 1, 7),
    cylRound: new T.CylinderGeometry(1, 1, 1, 14, 1, false, 0, Math.PI),
    cone: new T.ConeGeometry(1, 1, 5),
    rock: new T.DodecahedronGeometry(1, 0),
    sphere: new T.SphereGeometry(1, 10, 8),
    circle: new T.CircleGeometry(1, 20)
  };
  GEO.cylRound.rotateX(Math.PI / 2);  // meia-lua (virada para a câmera) para o topo da lápide
  GEO.cylRound.rotateZ(Math.PI / 2);
  GEO.prism = new T.CylinderGeometry(1, 1, 1, 3);
  GEO.prism.rotateX(-Math.PI / 2);    // telhado triangular

  // ---------- luzes ----------
  const hemi = new T.HemisphereLight('#9a6ae0', '#12001f', 1.3);
  scene.add(hemi);
  const amb = new T.AmbientLight('#3a1a5a', 0.8);
  scene.add(amb);
  const moonLight = new T.DirectionalLight('#d8ffd0', 1.7);
  moonLight.castShadow = true;
  moonLight.shadow.bias = -0.0008;
  moonLight.shadow.normalBias = 1.5;
  scene.add(moonLight); scene.add(moonLight.target);
  function setShadowRes() {
    const res = quality >= 2 ? 2048 : 1024;
    moonLight.shadow.mapSize.set(res, res);
    if (moonLight.shadow.map) { moonLight.shadow.map.dispose(); moonLight.shadow.map = null; }
    renderer.shadowMap.enabled = quality > 0;
  }
  setShadowRes();
  const lampLights = [];
  for (let i = 0; i < 3; i++) {
    const l = new T.PointLight('#5aff3a', 260, 420, 1);
    scene.add(l); lampLights.push(l);
  }

  // ---------- céu: lua, estrelas, castelo distante ----------
  const moon = new T.Group();
  const moonBall = new T.Mesh(GEO.sphere, new T.MeshBasicMaterial({ color: '#e9ffd8', fog: false }));
  moonBall.scale.setScalar(150);
  moon.add(moonBall);
  for (const [x, y, r] of [[-45, 35, 32], [55, -40, 22], [20, 70, 14]]) {
    const cr = new T.Mesh(GEO.sphere, new T.MeshBasicMaterial({ color: '#c4e6b5', fog: false }));
    cr.scale.set(r, r, 6); cr.position.set(x, y, 148); moon.add(cr);
  }
  const moonGlow = glow('#c8ffbe', 900, 0.35); moon.add(moonGlow);
  scene.add(moon);

  const starGeo = new T.BufferGeometry();
  {
    const r = rng(5), pos = [];
    for (let i = 0; i < 500; i++) pos.push((r() - 0.5) * 16000, r() * 5000, 0);
    starGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  }
  const starMat = new T.PointsMaterial({ color: '#e6d2ff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false });
  const stars = new T.Points(starGeo, starMat);
  scene.add(stars);

  // castelo distante (silhueta com janelas verdes)
  const castle = new T.Group();
  {
    const r = rng(21);
    const boxes = [], cones = [], wins = [];
    for (let rep = -2; rep < 5; rep++) {
      const bx = rep * 2600;
      const towers = [[0, 520, 140], [260, 780, 170], [520, 420, 380], [980, 900, 150], [1240, 600, 220], [1560, 460, 520], [2180, 700, 160]];
      for (const [x, h, w] of towers) {
        boxes.push([bx + x + w / 2, h / 2, 0, w, h, 120]);
        if (w < 250) cones.push([bx + x + w / 2, h + w * 0.7, 0, w * 0.62, w * 1.4]);
        else for (let k = 0; k < w; k += 46) boxes.push([bx + x + k + 14, h + 14, 0, 28, 28, 120]);
        const nw = Math.floor(h / 160);
        for (let k = 0; k < nw; k++) if (r() < 0.75) wins.push([bx + x + w / 2 + (r() - 0.5) * w * 0.4, h - 90 - k * 150, 62, 18, 34]);
      }
    }
    const bm = new T.InstancedMesh(GEO.box, M.castle, boxes.length);
    const o = new T.Object3D();
    boxes.forEach((b, i) => { o.position.set(b[0], b[1], b[2]); o.scale.set(b[3], b[4], b[5]); o.rotation.set(0, 0, 0); o.updateMatrix(); bm.setMatrixAt(i, o.matrix); });
    castle.add(bm);
    const cm = new T.InstancedMesh(GEO.cone, M.castle, cones.length);
    cones.forEach((c, i) => { o.position.set(c[0], c[1], c[2]); o.scale.set(c[3], c[4], c[3]); o.updateMatrix(); cm.setMatrixAt(i, o.matrix); });
    castle.add(cm);
    const wm = new T.InstancedMesh(GEO.box, M.window, wins.length);
    wins.forEach((w, i) => { o.position.set(w[0], w[1], w[2]); o.scale.set(w[3], w[4], 2); o.updateMatrix(); wm.setMatrixAt(i, o.matrix); });
    castle.add(wm);
  }
  scene.add(castle);

  // ---------- fogos-fátuos (luzinhas verdes que flutuam devagar, sem piscar) ----------
  const wisps = [];
  {
    const r = rng(33);
    for (let i = 0; i < 12; i++) {
      const g = new T.Group();
      const core = new T.Mesh(GEO.sphere, M.lamp); core.scale.setScalar(3.5); g.add(core);
      g.add(glow('#39ff14', 46, 0.55));
      scene.add(g);
      wisps.push({ g, ox: r() * 2400, z: -120 - r() * 700, h: 40 + r() * 160, ph: r() * 6, sp: 0.3 + r() * 0.3 });
    }
  }

  // névoa rasteira
  const mists = [];
  for (const [z, op, sp] of [[-160, 0.28, 6], [-520, 0.3, -4], [-1000, 0.35, 3]]) {
    const t = mistTex.clone(); t.needsUpdate = true; t.repeat.set(14, 1);
    const m = new T.Mesh(new T.PlaneGeometry(14000, 220), new T.MeshBasicMaterial({ map: t, color: '#b07dff', transparent: true, opacity: op, depthWrite: false }));
    m.position.z = z; scene.add(m); mists.push({ m, t, sp });
  }

  // sombra do herói
  const heroShadow = new T.Mesh(GEO.circle, M.shadow);
  heroShadow.rotation.x = -Math.PI / 2; heroShadow.renderOrder = 2;
  scene.add(heroShadow);

  // =========================================================
  //  CENÁRIO DA FASE (gerado a partir do nível do jogo)
  // =========================================================
  let levelGroup = null, levelKey = null, lamps = [];
  const tmp = new T.Object3D(), tmpV = new T.Vector3(), tmpQ = new T.Quaternion(), UP = new T.Vector3(0, 1, 0);

  function batch(geo, mat, shadow = true) {
    const list = [];
    return {
      add(px, py, pz, sx, sy, sz, rx = 0, ry = 0, rz = 0, color = null) { list.push({ p: [px, py, pz], s: [sx, sy, sz], r: [rx, ry, rz], q: null, color }); },
      addQ(px, py, pz, sx, sy, sz, q, color = null) { list.push({ p: [px, py, pz], s: [sx, sy, sz], q: q.clone(), color }); },
      build(group) {
        if (!list.length) return;
        const im = new T.InstancedMesh(geo, mat, list.length);
        list.forEach((it, i) => {
          tmp.position.set(...it.p); tmp.scale.set(...it.s);
          if (it.q) tmp.quaternion.copy(it.q); else tmp.rotation.set(...it.r);
          tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix);
          if (it.color) im.setColorAt(i, new T.Color(it.color));
        });
        im.castShadow = shadow; im.receiveShadow = true;
        group.add(im);
      }
    };
  }

  function buildLevel(L, GROUND, key) {
    if (levelGroup) {
      scene.remove(levelGroup);
      levelGroup.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && o.userData.own) o.geometry.dispose(); });
    }
    levelGroup = new T.Group(); levelKey = key; lamps = [];
    const r = rng(1000 + (L.idx || 0) * 77);
    const gy = -GROUND;
    const x0 = -2600, x1 = L.width + 2600, len = x1 - x0;

    // chão
    const gGeo = new T.BoxGeometry(len, 60, 6000);
    const ground = new T.Mesh(gGeo, M.ground); ground.userData.own = true;
    const gt = dirtTex.clone(); gt.needsUpdate = true; gt.repeat.set(len / 96, 6000 / 96);
    ground.material = M.ground.clone(); ground.material.map = gt;
    ground.position.set(x0 + len / 2, gy - 30, -2200); ground.receiveShadow = true;
    levelGroup.add(ground);
    // caminho de pedras
    const pt = cobbleTex.clone(); pt.needsUpdate = true; pt.repeat.set(len / 64, 150 / 64);
    const pathM = M.path.clone(); pathM.map = pt;
    const path = new T.Mesh(new T.PlaneGeometry(len, 150), pathM); path.userData.own = true;
    path.rotation.x = -Math.PI / 2; path.position.set(x0 + len / 2, gy + 0.5, 0); path.receiveShadow = true;
    levelGroup.add(path);

    const stones = batch(GEO.box, M.stone), caps = batch(GEO.cylRound, M.stone);
    const iron = batch(GEO.box, M.iron), spikes = batch(GEO.cone, M.iron);
    const limbs = batch(GEO.cyl, M.wood), grass = batch(GEO.cone, M.grass, false);
    const rocks = batch(GEO.rock, M.stone), neon = batch(GEO.box, M.neon, false);
    const shade = () => ['#3a1460', '#43196e', '#2f1050', '#4a2a6a', '#352a4a'][Math.floor(r() * 5)];

    // meio-fio do caminho
    stones.add(x0 + len / 2, gy + 3, 78, len, 6, 8, 0, 0, 0, '#2a0b45');
    stones.add(x0 + len / 2, gy + 3, -78, len, 6, 8, 0, 0, 0, '#2a0b45');

    // cerca de ferro atrás do caminho
    for (let x = x0; x < x1; x += 28) {
      if (Math.floor(x / 700) % 3 === 1 && (x % 700) < 120) continue; // portões abertos
      iron.add(x, gy + 34, -135, 4, 68, 4);
      spikes.add(x, gy + 73, -135, 4, 10, 4);
    }
    for (const hy of [20, 56]) iron.add(x0 + len / 2, gy + hy, -135, len, 4, 3);

    // lápides em fileiras
    for (const zr of [-210, -330, -470, -640, -860, -1120, -1450]) {
      for (let x = x0 + r() * 100; x < x1; x += 70 + r() * 120) {
        if (r() < 0.25) continue;
        const z = zr + (r() - 0.5) * 60, s = 0.8 + r() * 0.6, tilt = (r() - 0.5) * 0.25, col = shade();
        const v = r();
        if (v < 0.55) { // lápide arredondada
          const w = 30 * s, h = 34 * s;
          stones.add(x, gy + h / 2, z, w, h, 9 * s, 0, 0, tilt * 0.5, col);
          caps.add(x, gy + h, z, w / 2, w / 2, 9 * s, 0, 0, tilt * 0.5, col);
          neon.add(x, gy + h * 0.7, z + 4.6 * s, 3 * s, h * 0.45, 1, 0, 0, 0);
          neon.add(x, gy + h * 0.78, z + 4.6 * s, 11 * s, 3 * s, 1, 0, 0, 0);
        } else if (v < 0.8) { // cruz
          stones.add(x, gy + 30 * s, z, 8 * s, 60 * s, 8 * s, 0, 0, tilt, col);
          stones.add(x - Math.sin(tilt) * 40 * s, gy + 42 * s, z, 30 * s, 8 * s, 8 * s, 0, 0, tilt, col);
        } else { // obelisco
          stones.add(x, gy + 6 * s, z, 30 * s, 12 * s, 30 * s, 0, 0, 0, col);
          stones.add(x, gy + 46 * s, z, 16 * s, 70 * s, 16 * s, 0, 0, 0, col);
          spikes.add(x, gy + 90 * s, z, 12 * s, 18 * s, 12 * s, 0, Math.PI / 4, 0);
        }
        stones.add(x, gy + 1, z + 14 * s, 34 * s, 2, 18 * s, 0, 0, 0, '#1a0630'); // terra do túmulo
      }
    }

    // árvores secas
    function limb(a, b, rad, depth) {
      tmpV.subVectors(b, a); const l = tmpV.length();
      tmpQ.setFromUnitVectors(UP, tmpV.clone().normalize());
      limbs.addQ((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, rad, l, rad, tmpQ);
      if (depth <= 0) return;
      const n = depth > 1 ? 2 : 2 + Math.floor(r() * 2);
      for (let i = 0; i < n; i++) {
        const dir = tmpV.clone().normalize();
        const ang = (i % 2 ? 1 : -1) * (0.5 + r() * 0.5), rot = new T.Euler((r() - 0.5) * 0.8, 0, ang);
        dir.applyEuler(rot).normalize();
        const c = b.clone().add(dir.multiplyScalar(l * (0.55 + r() * 0.2)));
        limb(b, c, rad * 0.6, depth - 1);
      }
    }
    for (let x = x0 + 200; x < x1; x += 380 + r() * 420) {
      const z = -230 - r() * 800, h = 150 + r() * 120;
      const a = new T.Vector3(x, gy - 5, z), b = new T.Vector3(x + (r() - 0.5) * 40, gy + h, z);
      limb(a, b, 9 + r() * 4, 3);
    }

    // mausoléus
    for (let x = x0 + 600 + r() * 400; x < x1; x += 1400 + r() * 900) {
      const z = -720 - r() * 300, g = new T.Group();
      g.position.set(x, gy, z);
      const base = new T.Mesh(GEO.box, M.stone); base.scale.set(190, 14, 150); base.position.y = 7; g.add(base);
      const body = new T.Mesh(GEO.box, M.stone); body.scale.set(160, 130, 120); body.position.y = 79; g.add(body);
      const roof = new T.Mesh(GEO.prism, M.stone); roof.scale.set(105, 50, 140); roof.position.set(0, 169, 0); g.add(roof);
      for (const cx of [-62, 62]) { const col = new T.Mesh(GEO.cyl, M.stone); col.scale.set(10, 130, 10); col.position.set(cx, 79, 66); g.add(col); }
      const door = new T.Mesh(GEO.box, M.dark); door.scale.set(56, 86, 4); door.position.set(0, 57, 61); g.add(door);
      const cr1 = new T.Mesh(GEO.box, M.neon); cr1.scale.set(6, 30, 2); cr1.position.set(0, 66, 64); g.add(cr1);
      const cr2 = new T.Mesh(GEO.box, M.neon); cr2.scale.set(20, 6, 2); cr2.position.set(0, 72, 64); g.add(cr2);
      const mm = new T.MeshLambertMaterial({ color: '#3d1563' });
      g.traverse(o => { if (o.isMesh && o.material === M.stone) { o.material = mm; o.castShadow = true; o.receiveShadow = true; } });
      levelGroup.add(g);
    }

    // postes com lanterna verde
    for (let x = x0 + 300; x < x1; x += 560) {
      const z = -100;
      iron.add(x, gy + 60, z, 6, 120, 6);
      iron.add(x, gy + 3, z, 20, 6, 20);
      iron.add(x, gy + 124, z, 20, 4, 20);
      spikes.add(x, gy + 140, z, 14, 14, 14, 0, Math.PI / 4, 0);
      const lamp = new T.Mesh(GEO.box, M.lamp); lamp.scale.set(12, 16, 12); lamp.position.set(x, gy + 114, z);
      levelGroup.add(lamp);
      const gl = glow('#39ff14', 110, 0.45); gl.position.set(x, gy + 114, z); levelGroup.add(gl);
      lamps.push({ x, y: gy + 114, z });
    }

    // grama e pedrinhas
    for (let i = 0; i < len / 7; i++) {
      const x = x0 + r() * len;
      let z = -100 - r() * 1600;
      if (r() < 0.3) z = 92 + r() * 700;
      const s = 3 + r() * 5;
      grass.add(x, gy + s, z, s * 0.7, s * 2.2, s * 0.7, (r() - 0.5) * 0.5, r() * 3, (r() - 0.5) * 0.5);
    }
    for (let i = 0; i < len / 90; i++) {
      const x = x0 + r() * len, z = r() < 0.5 ? 95 + r() * 500 : -110 - r() * 300, s = 3 + r() * 7;
      rocks.add(x, gy + s * 0.4, z, s * 1.3, s, s, r() * 3, r() * 3, r() * 3, shade());
    }

    // plataformas de pedra flutuantes
    for (const p of (L.plats || [])) {
      const g = new T.Group();
      const bt = brickTex.clone(); bt.needsUpdate = true; bt.repeat.set(p.w / 48, 1);
      const mat = M.plat.clone(); mat.map = bt;
      const slab = new T.Mesh(GEO.box, mat); slab.scale.set(p.w, 22, 84); slab.position.y = -11;
      slab.castShadow = slab.receiveShadow = true; g.add(slab);
      const moss = new T.Mesh(GEO.box, M.moss); moss.scale.set(p.w + 4, 5, 88); moss.position.y = -2;
      moss.castShadow = moss.receiveShadow = true; g.add(moss);
      for (let k = 8; k < p.w - 8; k += 18 + r() * 16) { // musgo pendurado
        const d = new T.Mesh(GEO.box, M.moss); const hh = 5 + r() * 10;
        d.scale.set(5, hh, 5); d.position.set(k - p.w / 2, -4 - hh / 2, 43); g.add(d);
      }
      // pedras soltas embaixo (flutuando)
      const rk = new T.Mesh(GEO.rock, mat); rk.scale.set(p.w * 0.18, 14, 30); rk.position.set((r() - 0.5) * p.w * 0.4, -30, 0); rk.castShadow = true; g.add(rk);
      g.position.set(p.x + p.w / 2, -p.y, 0);
      g.userData.plat = p; g.userData.baseY = p.y;
      levelGroup.add(g);
    }

    for (const b of [stones, caps, iron, spikes, limbs, grass, rocks, neon]) b.build(levelGroup);
    scene.add(levelGroup);
  }

  // =========================================================
  //  MORCEGOS 3D
  // =========================================================
  const wingShape = new T.Shape();
  wingShape.moveTo(0, 4); wingShape.lineTo(14, 12); wingShape.lineTo(30, 10); wingShape.lineTo(38, 0);
  wingShape.lineTo(31, -3); wingShape.lineTo(26, -10); wingShape.lineTo(19, -4); wingShape.lineTo(12, -11); wingShape.lineTo(6, -4); wingShape.lineTo(0, -6);
  const wingGeo = new T.ShapeGeometry(wingShape);
  function makeBat() {
    const g = new T.Group(), parts = [];
    const body = new T.Mesh(GEO.sphere, M.batBody); body.scale.set(9, 11, 8); g.add(body); parts.push(body);
    const head = new T.Mesh(GEO.sphere, M.batBody); head.scale.set(7.5, 7, 7); head.position.set(0, 11, 2); g.add(head); parts.push(head);
    for (const s of [-1, 1]) {
      const ear = new T.Mesh(GEO.cone, M.batBody); ear.scale.set(3, 9, 3); ear.position.set(s * 4.5, 19, 1); ear.rotation.z = -s * 0.25; g.add(ear); parts.push(ear);
      const eye = new T.Mesh(GEO.sphere, M.eye); eye.scale.setScalar(2.2); eye.position.set(s * 3, 12, 8); g.add(eye);
      const fang = new T.Mesh(GEO.cone, M.fang); fang.scale.set(1, 3.5, 1); fang.rotation.x = Math.PI; fang.position.set(s * 2, 6.5, 7.5); g.add(fang);
      const piv = new T.Group(); piv.position.set(s * 6, 4, 0); piv.scale.x = s;
      const wing = new T.Mesh(wingGeo, M.batWing); wing.castShadow = true; piv.add(wing); parts.push(wing);
      g.add(piv); g.userData[s < 0 ? 'wl' : 'wr'] = piv;
    }
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.userData.parts = parts;
    g.userData.prevX = null; g.userData.yaw = 0;
    scene.add(g);
    return g;
  }
  const batMeshes = new Map();
  function syncBats(list, getX, dt) {
    const seen = new Set();
    for (const e of list) {
      if (e.type !== 'bat' || e.active === false) continue;
      let g = batMeshes.get(e);
      if (!g) { g = makeBat(); batMeshes.set(e, g); }
      seen.add(e);
      const x = getX(e), y = e.yy !== undefined ? e.yy : e.y;
      g.position.set(x, -y, 0);
      const ud = g.userData;
      const dir = ud.prevX === null ? -1 : Math.sign(x - ud.prevX) || ud.dir || -1;
      ud.dir = dir; ud.prevX = x;
      ud.yaw += ((dir < 0 ? -0.45 : 0.45) - ud.yaw) * Math.min(1, dt * 6);
      g.rotation.set(0.15, ud.yaw, Math.sin(e.t * 3) * 0.08);
      const flap = Math.sin(e.t * 18);
      ud.wl.rotation.set(0, flap * 0.35, flap * 0.75);
      ud.wr.rotation.set(0, flap * 0.35, flap * 0.75);
      const fl = e.flash > 0;
      if (fl !== ud.fl) { ud.fl = fl; for (const p of ud.parts) p.material = fl ? M.batFlash : (p.geometry === wingGeo ? M.batWing : M.batBody); }
      g.scale.setScalar(e.dying ? 0.001 : 1.15);
    }
    for (const [e, g] of batMeshes) if (!seen.has(e)) { scene.remove(g); batMeshes.delete(e); }
  }

  // =========================================================
  //  MOEDAS 3D
  // =========================================================
  const coinGeo = new T.CylinderGeometry(11, 11, 3, 20); coinGeo.rotateX(Math.PI / 2);
  const coinInner = new T.CylinderGeometry(7, 7, 3.6, 16); coinInner.rotateX(Math.PI / 2);
  const coinMeshes = new Map();
  function syncCoins(list, time) {
    const seen = new Set();
    for (const p of list) {
      if (p.type !== 'coin') continue;
      let g = coinMeshes.get(p);
      if (!g) {
        g = new T.Group();
        const a = new T.Mesh(coinGeo, M.coin); a.castShadow = true; g.add(a);
        const b = new T.Mesh(coinInner, M.coinEdge); g.add(b);
        scene.add(g); coinMeshes.set(p, g);
      }
      seen.add(p);
      g.position.set(p.x, -(p.y + Math.sin(p.t * 3) * 4), 0);
      g.rotation.y = p.t * 3 + time * 0.5;
    }
    for (const [p, g] of coinMeshes) if (!seen.has(p)) { scene.remove(g); coinMeshes.delete(p); }
  }

  // =========================================================
  //  API usada pelo game.js
  // =========================================================
  W3.resize = (cw, ch, w, h, dpr) => {
    cssW = cw; cssH = ch; vW = w; vH = h; dprIn = dpr;
    camD = (vH / 2) / Math.tan(FOV / 2 * Math.PI / 180);
    camera.aspect = vW / vH; camera.updateProjectionMatrix();
    applyQuality();
  };
  function applyQuality() {
    const pr = Math.min(dprIn, quality >= 2 ? 2 : quality === 1 ? 1.5 : 1);
    renderer.setPixelRatio(pr);
    renderer.setSize(cssW, cssH, false);
    cvs.style.width = cssW + 'px'; cvs.style.height = cssH + 'px';
  }

  let visible = false, lastT = 0, slowFrames = 0, frames = 0;
  W3.hide = () => { if (visible) { cvs.style.visibility = 'hidden'; visible = false; } };

  W3.render = (v) => {
    const now = performance.now();
    const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0.016;
    lastT = now;
    // queda de desempenho: reduz a qualidade sozinho
    frames++; if (dt > 0.034) slowFrames++;
    if (frames >= 120) {
      if (slowFrames > 70 && quality > 0) { quality--; setShadowRes(); applyQuality(); }
      frames = 0; slowFrames = 0;
    }
    if (!visible) { cvs.style.visibility = 'visible'; visible = true; }

    const key = (v.L && v.L.key) || v.L;
    if (levelKey !== key || W3._g !== v.GROUND) { W3._g = v.GROUND; buildLevel(v.L, v.GROUND, key); }
    // plataformas acompanham mudanças de tamanho de tela
    const gy = -v.GROUND;

    const cx = v.camX + vW / 2 + (v.shake > 0 ? (Math.random() - 0.5) * 14 : 0);
    const cy = -vH / 2 + (v.shake > 0 ? (Math.random() - 0.5) * 14 : 0);
    camera.position.set(cx, cy, camD);
    camera.lookAt(cx, cy, 0);

    // lua e estrelas (bem longe)
    const mz = -5200, k = (camD - mz) / camD;
    const my = Math.max(120, v.GROUND - 360);
    moon.position.set(cx + vW * 0.28 * k, cy + (vH / 2 - my) * k, mz);
    stars.position.set(cx * 0.97, gy + 200, -6000);
    starMat.opacity = 0.7 + 0.1 * Math.sin(v.time * 0.6);
    castle.position.set(0, gy - 10, -3600);

    // sol da lua (sombras) acompanha a câmera
    moonLight.position.set(cx - 500, gy + 1100, 700);
    moonLight.target.position.set(cx, gy, -150);
    const sc = moonLight.shadow.camera, hw = vW * 0.9 + 300;
    sc.left = -hw; sc.right = hw; sc.top = 900; sc.bottom = -700; sc.near = 10; sc.far = 3500;
    sc.updateProjectionMatrix();

    // lanternas mais próximas ganham luz de verdade
    const near = lamps.slice().sort((a, b) => Math.abs(a.x - cx) - Math.abs(b.x - cx));
    lampLights.forEach((l, i) => { const p = near[i]; if (p) { l.visible = true; l.position.set(p.x, p.y, p.z + 20); } else l.visible = false; });

    // fogos-fátuos
    const span = vW + 1400;
    for (const w of wisps) {
      let x = w.ox + v.time * 14 * w.sp;
      x = ((x - cx + span / 2) % span + span) % span + cx - span / 2;
      w.g.position.set(x, gy + w.h + Math.sin(v.time * w.sp + w.ph) * 18, w.z + Math.cos(v.time * 0.4 * w.sp + w.ph) * 30);
    }
    for (const m of mists) { m.t.offset.x = (v.time * m.sp * 0.002) % 1; m.m.position.set(cx, gy + 40, m.m.position.z); }

    // sombra do herói
    if (v.shadow && v.shadow.show) {
      const sw = v.shadow.w;
      const lift = Math.max(0, v.shadow.surf - v.shadow.y);
      const s = Math.max(0.4, 1 - lift / 400);
      heroShadow.visible = true;
      heroShadow.scale.set(sw * 0.5 * s, 14 * s, 1);
      heroShadow.position.set(v.shadow.x, -v.shadow.surf + 1.2, 6);
      M.shadow.opacity = 0.5 * s;
    } else heroShadow.visible = false;

    syncBats(v.bats || [], v.batX || (e => e.x), dt);
    syncCoins(v.coins || [], v.time);

    renderer.render(scene, camera);
  };

  W3.ok = true;
})();
