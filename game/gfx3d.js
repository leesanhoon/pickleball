// Pickleball 3D — dựng cảnh bằng three.js (không dùng file mô hình ngoài).
(function (root) {
  'use strict';
  var THREE = root.THREE, PB = root.PB;
  var Q = new URLSearchParams(location.search), CHEAP = Q.get('render') === 'cheap';
  var renderer, scene, camera, W = 800, H = 600;
  var ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2();
  var players = [], ballM, ballShadow, ringL, ringB, aimM, marker, trailM, trailBuf = [], kitchenGlow = [];
  var camPos = new THREE.Vector3(0, 4, 13), camLook = new THREE.Vector3(0, 0.5, 0), tmpV = new THREE.Vector3();
  var crowd = null, sun;

  // nhân vật chọn được (tên trung tính, chỉ gợi phong cách)
  var CHARS = [
    { id: 'rau', name: 'Râu Rậm', sub: 'Tộc trưởng sân bóng', skin: 0xeec29c, hair: 0x1b1410, shirt: 0xe23b3b, trim: 0xffffff, short: 0x1d1d22, beard: true, glasses: false, cap: false, paddle: 0xffd23f },
    { id: 'thay', name: 'Thầy Giáo', sub: 'Bỏ nhỏ như giảng bài', skin: 0xf6d2b0, hair: 0x111111, shirt: 0x2f6fe4, trim: 0xffffff, short: 0x1b2a55, beard: false, glasses: true, cap: false, paddle: 0x30c48d },
    { id: 'pew', name: 'Mũ Lưỡi Trai', sub: 'Đập bóng không thương tiếc', skin: 0xf9dcc4, hair: 0x2a1d16, shirt: 0x161616, trim: 0xffd23f, short: 0x2b2b2b, beard: false, glasses: false, cap: 0xffd23f, paddle: 0xff5a5a },
    { id: 'toc', name: 'Tóc Vàng', sub: 'Chạy nhanh, lốp bóng khéo', skin: 0xf6d2b0, hair: 0xd9b45a, shirt: 0x30c48d, trim: 0x0e3b2c, short: 0x0e3b2c, beard: false, glasses: false, cap: false, paddle: 0x2f6fe4, bun: true }
  ];

  function lam(c, o) { o = o || {}; o.color = c; return new THREE.MeshLambertMaterial(o); }
  function canvasTex(w, h, draw) {
    var c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c); t.anisotropy = 4; if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t;
  }

  function init(canvas) {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: !CHEAP && (window.devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, CHEAP ? 1 : 1.6));
    renderer.shadowMap.enabled = !CHEAP; renderer.shadowMap.type = THREE.PCFShadowMap;
    scene = new THREE.Scene();
    // trời chiều: nền gradient
    scene.background = canvasTex(4, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#2c4a86'); gr.addColorStop(0.45, '#6f8fc9'); gr.addColorStop(0.72, '#f3b27a'); gr.addColorStop(1, '#f7d6a6');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    scene.fog = new THREE.Fog(0xe9c39a, 40, 90);
    camera = new THREE.PerspectiveCamera(50, 1, 0.1, 220);
    scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x6b5a40, 1.5));
    sun = new THREE.DirectionalLight(0xfff0dc, 2.3);
    sun.position.set(-8, 16, 6); sun.castShadow = !CHEAP;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera; sc.left = -10; sc.right = 10; sc.top = 13; sc.bottom = -13; sc.near = 1; sc.far = 50;
    sun.shadow.bias = -0.0006; scene.add(sun);
    buildVenue(); buildCourt(); buildNet();
    players = [buildPlayer(CHARS[0], 0), buildPlayer(CHARS[1], 1)];
    buildBall(); buildRings();
    loadKenney();
  }
  function mk(C, team) { return (KM.ready && buildKenney(C, team)) || buildPlayer(C, team); }
  function setChars(a, b) {
    curA = a; curB = b;
    var old = players && players.map(function (v) { return v.face; });
    players.forEach(function (v) { scene.remove(v.g); scene.remove(v.sh); });
    players = [mk(CHARS[a] || CHARS[0], 0), mk(CHARS[b] || CHARS[1], 1)];
    if (old) players.forEach(function (v, i) { v.face = old[i]; });
  }

  // ---------- khu sân ----------
  function buildVenue() {
    var turf = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#3f8f5a'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 4000; i++) { g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '255,255,255' : '0,0,0') + ',' + (Math.random() * 0.05) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    });
    turf.wrapS = turf.wrapT = THREE.RepeatWrapping; turf.repeat.set(8, 8);
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshLambertMaterial({ map: turf }));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; floor.receiveShadow = true; scene.add(floor);
    // nền sân cứng màu xanh lá đậm quanh sân (vùng chạy)
    var apron = new THREE.Mesh(new THREE.PlaneGeometry(14, 24), lam(0x2f7a55));
    apron.rotation.x = -Math.PI / 2; apron.position.y = 0.0; apron.receiveShadow = true; scene.add(apron);
    // hàng rào lưới quanh sân
    var fenceTex = canvasTex(128, 128, function (g, w, h) {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(30,38,46,0.85)'; g.lineWidth = 2;
      for (var x = -h; x < w + h; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
    });
    fenceTex.wrapS = fenceTex.wrapT = THREE.RepeatWrapping;
    var fmat = new THREE.MeshLambertMaterial({ map: fenceTex, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide });
    var postMat = lam(0x2a3038);
    [[0, -12, 14, 0], [-7, 0, 24, Math.PI / 2], [7, 0, 24, Math.PI / 2]].forEach(function (f) {
      var t = fenceTex.clone(); t.needsUpdate = true; t.repeat.set(f[2] / 1.2, 3);
      var m = new THREE.Mesh(new THREE.PlaneGeometry(f[2], 3.2), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.25, side: THREE.DoubleSide }));
      m.position.set(f[0], 1.6, f[1]); m.rotation.y = f[3]; scene.add(m);
      for (var k = -f[2] / 2; k <= f[2] / 2 + 0.01; k += 3) {
        var p = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.3, 6), postMat);
        if (f[3]) p.position.set(f[0], 1.65, k); else p.position.set(k, 1.65, f[1]);
        scene.add(p);
      }
      // băng rôn trên hàng rào
    });
    // băng rôn chạy chữ ở cuối sân
    var ban = canvasTex(1024, 96, function (g, w, h) {
      var cols = ['#ffd23f', '#ff6b6b', '#7fd1ff', '#9cff57'], words = ['PICKLEBALL', 'KÈO ĐẤU CUỐI TUẦN', 'BỎ NHỎ VÀO BẾP', 'CỐ LÊN!'];
      for (var i = 0; i < 4; i++) { g.fillStyle = '#15202e'; g.fillRect(i * 256, 0, 256, h); g.fillStyle = cols[i]; var fs = 30; do { g.font = '800 ' + fs + 'px "Be Vietnam Pro",sans-serif'; fs -= 2; } while (g.measureText(words[i]).width > 226 && fs > 12); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(words[i], i * 256 + 128, h / 2 + 2); }
    });
    ban.wrapS = THREE.RepeatWrapping; ban.repeat.set(2, 1);
    var bm = new THREE.Mesh(new THREE.PlaneGeometry(12, 0.9), new THREE.MeshBasicMaterial({ map: ban, toneMapped: false }));
    bm.position.set(0, 0.7, -11.95); scene.add(bm); banner = ban;
    var bm2 = bm.clone(); bm2.material = bm.material.clone(); bm2.position.set(-6.95, 0.7, -4); bm2.rotation.y = Math.PI / 2; bm2.scale.x = 0.9; scene.add(bm2);
    var bm3 = bm2.clone(); bm3.position.x = 6.95; bm3.rotation.y = -Math.PI / 2; scene.add(bm3);
    // khán đài nhỏ hai bên + khán giả
    var standMat = lam(0x3a4558), stepMat = lam(0x4a566b);
    var nC = CHEAP ? 160 : 360, heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 8, 6), lam(0xffffff), nC), bodies = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.46, 0.3), lam(0xffffff), nC);
    var m = new THREE.Matrix4(), col = new THREE.Color(), k = 0, SK = [0xf6d2b0, 0xeec29c, 0xd9a57c, 0xf9dcc4, 0xc98f64];
    [-1, 1].forEach(function (sd) {
      for (var row = 0; row < 4; row++) {
        var x = sd * (8.2 + row * 1.0), hgt = 0.45 + row * 0.45;
        var st = new THREE.Mesh(new THREE.BoxGeometry(1.0, hgt, 20), row % 2 ? stepMat : standMat);
        st.position.set(x, hgt / 2, -1); st.receiveShadow = true; scene.add(st);
        for (var j = 0; j < 46 && k < nC; j++) {
          if (Math.random() < 0.3) continue;
          var z = -10.5 + j * 0.42 + (Math.random() - 0.5) * 0.1;
          m.makeTranslation(x, hgt + 0.25, z); bodies.setMatrixAt(k, m);
          m.makeTranslation(x, hgt + 0.68, z); heads.setMatrixAt(k, m);
          col.setHSL(Math.random(), 0.55, 0.45 + Math.random() * 0.2); bodies.setColorAt(k, col);
          col.setHex(SK[(Math.random() * SK.length) | 0]); heads.setColorAt(k, col); k++;
        }
      }
    });
    heads.count = bodies.count = k; heads.userData.base = []; scene.add(heads); scene.add(bodies);
    crowd = { heads: heads, n: k, m: m };
    // cây xa + cột đèn
    var trunk = lam(0x5a3d26), leaf = lam(0x2f6b3c), leaf2 = lam(0x3d7f45);
    for (var i = 0; i < 26; i++) {
      var a = i / 26 * Math.PI * 2, r = 26 + Math.random() * 10, tx = Math.cos(a) * r, tz = Math.sin(a) * r * 1.2;
      var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 2.5, 6), trunk); tr.position.set(tx, 1.25, tz); scene.add(tr);
      var lf = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random(), 8, 6), i % 2 ? leaf : leaf2); lf.position.set(tx, 3.6 + Math.random(), tz); scene.add(lf);
    }
    var lampMat = new THREE.MeshBasicMaterial({ color: 0xfff6dd });
    [[-7.4, -11.6], [7.4, -11.6], [-7.4, 11.6], [7.4, 11.6]].forEach(function (p) {
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 8), postMat); pole.position.set(p[0], 3.5, p[1]); scene.add(pole);
      var head = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.25, 0.5), lampMat); head.position.set(p[0] * 0.95, 7, p[1]); scene.add(head);
    });
  }
  var banner = null;
  function buildCourt() {
    // mặt sân: xanh dương, vùng bếp (non-volley zone) màu khác, vạch trắng 5 cm
    var PX = 80, w = Math.round(6.1 * PX), h = Math.round(13.41 * PX);
    var tex = canvasTex(w, h, function (g) {
      g.fillStyle = '#2a64b8'; g.fillRect(0, 0, w, h);
      var kz = 2.13 * PX, mid = h / 2;
      g.fillStyle = '#e8743b'; g.fillRect(0, mid - kz, w, kz * 2);
      for (var y = 0; y < h; y += 6) { g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.03) + ')'; g.fillRect(0, y, w, 3); }
      g.strokeStyle = '#ffffff'; g.lineWidth = 0.05 * PX;
      var lw = g.lineWidth / 2;
      g.strokeRect(lw, lw, w - 2 * lw, h - 2 * lw);
      g.beginPath(); g.moveTo(0, mid - kz); g.lineTo(w, mid - kz); g.moveTo(0, mid + kz); g.lineTo(w, mid + kz);
      g.moveTo(w / 2, 0); g.lineTo(w / 2, mid - kz); g.moveTo(w / 2, mid + kz); g.lineTo(w / 2, h); g.stroke();
      // chữ "BẾP" mờ trong vùng bếp
      g.fillStyle = 'rgba(255,255,255,0.16)'; g.font = '800 ' + (0.7 * PX) + 'px "Be Vietnam Pro",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(w / 2, mid + kz / 2); g.fillText('VÙNG BẾP', 0, 0); g.restore();
      g.save(); g.translate(w / 2, mid - kz / 2); g.rotate(Math.PI); g.fillText('VÙNG BẾP', 0, 0); g.restore();
    });
    tex.anisotropy = 8;
    var cm = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 13.41), new THREE.MeshLambertMaterial({ map: tex }));
    cm.rotation.x = -Math.PI / 2; cm.position.y = 0.004; cm.receiveShadow = true; scene.add(cm);
    // viền sáng vùng bếp: bật khi mình đứng trong bếp lúc bóng chưa nảy
    [1, -1].forEach(function (s) {
      var gm = new THREE.Mesh(new THREE.PlaneGeometry(6.1, 2.13), new THREE.MeshBasicMaterial({ color: 0xff3b3b, transparent: true, opacity: 0, depthWrite: false }));
      gm.rotation.x = -Math.PI / 2; gm.position.set(0, 0.008, s * 1.065); scene.add(gm); kitchenGlow.push(gm);
    });
  }
  function buildNet() {
    var netTex = canvasTex(256, 64, function (g, w, h) {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(16,16,20,0.92)'; g.lineWidth = 2;
      for (var x = 0; x <= w; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (var y = 0; y <= h; y += 6) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(14, 1.6);
    // lưới võng giữa: cao 0.914 ở cột, 0.864 ở giữa
    var geo = new THREE.PlaneGeometry(6.7, 0.8, 24, 1), pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) { var x = pos.getX(i), y = pos.getY(i); if (y > 0) pos.setY(i, PB.netH(x) - 0.4 - 0.0); else pos.setY(i, 0.08 - 0.4 + 0.0 + 0.0); }
    geo.translate(0, 0.4, 0); geo.computeVertexNormals();
    var net = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, alphaTest: 0.3 }));
    scene.add(net);
    var pts = []; for (var k = 0; k <= 24; k++) { var xx = -3.35 + k * 6.7 / 24; pts.push(new THREE.Vector3(xx, PB.netH(xx), 0)); }
    var tape = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.028, 6), lam(0xffffff)); scene.add(tape);
    [-3.35, 3.35].forEach(function (x) {
      var p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.97, 10), lam(0x20242c)); p.position.set(x, 0.485, 0); p.castShadow = true; scene.add(p);
      var foot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.6), lam(0x20242c)); foot.position.set(x, 0.03, 0); scene.add(foot);
    });
  }

  // ---------- nhân vật chibi ----------
  var GEO = {
    head: new THREE.SphereGeometry(0.42, 18, 14), hair: new THREE.SphereGeometry(0.44, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    torso: new THREE.CapsuleGeometry(0.3, 0.42, 4, 12), limb: new THREE.CapsuleGeometry(0.09, 0.42, 4, 8), leg: new THREE.CapsuleGeometry(0.11, 0.5, 4, 8),
    eye: new THREE.SphereGeometry(0.06, 8, 6), shoe: new THREE.BoxGeometry(0.2, 0.12, 0.32), shadow: new THREE.CircleGeometry(0.45, 20), hand: new THREE.SphereGeometry(0.1, 8, 6)
  };
  var VMAT = new THREE.MeshLambertMaterial({ vertexColors: true }), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
  function part(geo, col, x, y, z, sx, sy, sz, rx, ry, rz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    _m4.compose(new THREE.Vector3(x || 0, y || 0, z || 0), _q, new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    var g = (geo.index ? geo.toNonIndexed() : geo.clone()); g.applyMatrix4(_m4);
    var n = g.attributes.position.count, c = new Float32Array(n * 3), cc = new THREE.Color(col);
    for (var i = 0; i < n; i++) { c[i * 3] = cc.r; c[i * 3 + 1] = cc.g; c[i * 3 + 2] = cc.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    var keep = { position: 1, normal: 1, color: 1 }; for (var k in g.attributes) if (!keep[k]) g.deleteAttribute(k);
    return g;
  }
  function merged(parts) {
    var tot = 0, i; for (i = 0; i < parts.length; i++) tot += parts[i].attributes.position.count;
    var P = new Float32Array(tot * 3), N = new Float32Array(tot * 3), C = new Float32Array(tot * 3), o = 0;
    for (i = 0; i < parts.length; i++) { var g = parts[i]; P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
    var out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('color', new THREE.BufferAttribute(C, 3));
    out.computeBoundingSphere();
    var m = new THREE.Mesh(out, VMAT); m.castShadow = true; return m;
  }
  function buildPlayer(C, team) {
    var grp = new THREE.Group(), body = new THREE.Group(); grp.add(body);
    body.add(merged([part(GEO.torso, C.shirt, 0, 1.02, 0), part(new THREE.CylinderGeometry(0.3, 0.27, 0.26, 12), C.short, 0, 0.72, 0),
      part(new THREE.TorusGeometry(0.2, 0.03, 6, 16), C.trim, 0, 1.38, 0, 1, 1, 1, Math.PI / 2)]));
    var headG = new THREE.Group(); headG.position.y = 1.72; body.add(headG);
    var hp = [part(GEO.head, C.skin, 0, 0, 0, 1, 0.95, 0.95)];
    if (C.cap) { hp.push(part(new THREE.SphereGeometry(0.45, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), C.cap, 0, 0.05, 0)); hp.push(part(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16, 1, false, 0, Math.PI), C.cap, 0, 0.08, -0.32, 1, 1, 1.2, 0, Math.PI / 2)); }
    else hp.push(part(GEO.hair, C.hair, 0, 0.04, 0, 1, 1, 1, 0.25));
    if (C.bun) hp.push(part(new THREE.SphereGeometry(0.17, 10, 8), C.hair, 0, 0.32, 0.25));
    [-0.15, 0.15].forEach(function (x) { hp.push(part(GEO.eye, 0x161616, x, 0.02, -0.38, 1, 1.35, 0.6)); });
    [-0.26, 0.26].forEach(function (x) { hp.push(part(GEO.eye, 0xff9a9a, x, -0.1, -0.33, 1.1, 0.6, 0.4)); });
    if (C.beard) { hp.push(part(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), C.hair, 0, -0.06, -0.05, 1.05, 1, 1)); hp.push(part(new THREE.BoxGeometry(0.26, 0.05, 0.05), C.hair, 0, -0.1, -0.4)); }
    if (C.glasses) { [-0.15, 0.15].forEach(function (x) { hp.push(part(new THREE.TorusGeometry(0.1, 0.022, 6, 14), 0x111111, x, 0.02, -0.41)); }); hp.push(part(new THREE.BoxGeometry(0.1, 0.02, 0.02), 0x111111, 0, 0.04, -0.42)); }
    headG.add(merged(hp));
    function limb(x, y, parts) { var piv = new THREE.Group(); piv.position.set(x, y, 0); body.add(piv); piv.add(merged(parts)); return piv; }
    var armL = limb(-0.38, 1.3, [part(GEO.limb, C.skin, 0, -0.275, 0), part(new THREE.SphereGeometry(0.13, 10, 8), C.shirt, 0, 0, 0), part(GEO.hand, C.skin, 0, -0.62, 0)]);
    // tay phải cầm vợt: mặt vợt phẳng (dài 0.4, rộng 0.2)
    var armR = limb(0.38, 1.3, [part(GEO.limb, C.skin, 0, -0.275, 0), part(new THREE.SphereGeometry(0.13, 10, 8), C.shirt, 0, 0, 0), part(GEO.hand, C.skin, 0, -0.62, 0),
      part(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), 0x222222, 0, -0.74, 0),
      part(new THREE.CylinderGeometry(0.2, 0.2, 0.025, 20), C.paddle, 0, -1.0, 0, 0.95, 1, 1.25, Math.PI / 2),
      part(new THREE.TorusGeometry(0.2, 0.012, 6, 24), 0x161616, 0, -1.0, 0, 0.95, 1.25, 1)]);
    function leg(x) { return limb(x, 0.66, [part(GEO.leg, C.skin, 0, -0.31, 0), part(GEO.shoe, 0xffffff, 0, -0.7, -0.06), part(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 8), 0xffffff, 0, -0.58, 0)]); }
    var legL = leg(-0.15), legR = leg(0.15);
    var sh = new THREE.Mesh(GEO.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; scene.add(sh);
    scene.add(grp); grp.scale.setScalar(0.92);
    return { g: grp, body: body, head: headG, armL: armL, armR: armR, legL: legL, legR: legR, sh: sh, ph: Math.random() * 6, face: team === 0 ? 0 : Math.PI, C: C };
  }

  // ---------- nhân vật Kenney Mini Characters (CC0, có xương + động tác) ----------
  // Tải xong thì thay người dựng-bằng-khối; lỗi tải thì giữ người dựng-bằng-khối.
  var KFILE = { rau: 'male-b', thay: 'male-e', pew: 'male-c', toc: 'female-b' };
  // đổi màu ô trong bảng màu 512x512 (ô 32x128): 'cột,hàng' -> màu mới, riêng cho đầu/thân
  var KCOL = {
    rau: { head: { '11,3': 0x231812 }, body: { '9,2': 0xe23b3b, '11,2': 0x23232b } },
    thay: { head: { '13,3': 0x17171c }, body: { '9,3': 0x2f6fe4, '5,2': 0x1b2a55 } },
    pew: { head: { '11,2': 0xffd23f, '5,2': 0x1a1a1f }, body: { '11,2': 0x1c1c22, '5,2': 0xffd23f } },
    toc: { head: { '11,3': 0xf0cc62, '5,2': 0x30c48d }, body: { '5,2': 0x30c48d, '15,2': 0x0e3b2c } }
  };
  var KM = { ready: false, src: {}, tex: {}, img: null }, KS = 2.75, curA = 0, curB = 1;
  function loadKenney() {
    if (!THREE.GLTFLoader || !THREE.SkeletonUtils) return;
    var ids = Object.keys(KFILE), n = 0, L = new THREE.GLTFLoader(), img = new Image();
    img.onload = function () {
      KM.img = img;
      ids.forEach(function (id) {
        L.load('models/character-' + KFILE[id] + '.glb', function (g) {
          KM.src[id] = g;
          if (++n === ids.length) { KM.ready = true; setChars(curA, curB); }
        }, null, function (e) { console.warn('model', id, e && e.message); });
      });
    };
    img.src = 'models/Textures/colormap.png';
  }
  function kTex(id, part) {
    var key = id + part; if (KM.tex[key]) return KM.tex[key];
    var c = document.createElement('canvas'); c.width = c.height = 512;
    var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(KM.img, 0, 0);
    var map = (KCOL[id] || {})[part] || {};
    Object.keys(map).forEach(function (k) {
      var cx = +k.split(',')[0], cy = +k.split(',')[1], d = g.getImageData(cx * 32, cy * 128, 32, 128), a = d.data, i, s = 0;
      for (i = 0; i < a.length; i += 4) s += (a[i] + a[i + 1] + a[i + 2]) / 3;
      var mean = s / (a.length / 4) || 1, to = new THREE.Color(map[k]), R = to.r * 255, G = to.g * 255, B = to.b * 255;
      for (i = 0; i < a.length; i += 4) {
        var f = ((a[i] + a[i + 1] + a[i + 2]) / 3) / mean; // giữ độ sáng tối của ô gốc
        a[i] = Math.min(255, R * f); a[i + 1] = Math.min(255, G * f); a[i + 2] = Math.min(255, B * f);
      }
      g.putImageData(d, cx * 32, cy * 128);
    });
    var t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
    return (KM.tex[key] = t);
  }
  function buildPaddle(C) {
    var hand = 0.115, hl = 0.06, fl = 0.085, fw = 0.06; // vợt to hơn tỉ lệ thật cho dễ nhìn (kiểu chibi)
    // cổ tay: nhóm đặt ở bàn tay, vợt chĩa theo -x của cổ tay; xoay cổ tay để vợt dựng lên
    var wrist = new THREE.Group(); wrist.position.set(-hand, 0, 0);
    wrist.add(merged([
      part(new THREE.CylinderGeometry(0.014, 0.014, hl, 8), 0x202020, -hl / 2, 0, 0, 1, 1, 1, 0, 0, Math.PI / 2),
      part(new THREE.CylinderGeometry(1, 1, 0.012, 22), C.paddle, -hl - fl + 0.006, 0, 0, fl, 1, fw, Math.PI / 2),
      part(new THREE.TorusGeometry(1, 0.08, 5, 26), 0x161616, -hl - fl + 0.006, 0, 0, fl, fw, 0.18)
    ]));
    return wrist;
  }
  function buildKenney(C, team) {
    var src = KM.src[C.id]; if (!src) return null;
    var grp = new THREE.Group(), inner = new THREE.Group(), obj = THREE.SkeletonUtils.clone(src.scene);
    inner.scale.setScalar(KS); inner.rotation.y = Math.PI; // mẫu nhìn +z, người chơi nhìn -z
    grp.add(inner); inner.add(obj);
    var th = kTex(C.id, 'head'), tb = kTex(C.id, 'body');
    obj.traverse(function (o) {
      if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; o.material = new THREE.MeshLambertMaterial({ map: /head/.test(o.name) ? th : tb }); }
    });
    var bone = function (n) { var b = null; obj.traverse(function (o) { if (!b && o.name === n && !o.isMesh) b = o; }); return b; };
    var v = { k: true, g: grp, inner: inner, armR: bone('arm-right'), armL: bone('arm-left'), torso: bone('torso'), head: bone('head'),
      mixer: new THREE.AnimationMixer(obj), acts: {}, cur: null, ph: Math.random() * 6, face: team === 0 ? 0 : Math.PI, C: C,
      f: 0.45, s: -0.35, fl: 0, sl: 0.3, lean: 0, twist: 0, y: 0 };
    src.animations.forEach(function (cl) { v.acts[cl.name] = v.mixer.clipAction(cl); });
    v.rest = [v.armL, v.armR, v.torso].map(function (b) { return b ? b.quaternion.clone() : null; });
    if (v.armR) { v.wrist = buildPaddle(C); v.wrist.rotation.y = 1.3; v.armR.add(v.wrist); }
    if (C.glasses && v.head) {
      var gl = merged([-0.045, 0.045].map(function (x) { return part(new THREE.TorusGeometry(0.03, 0.006, 6, 14), 0x111111, x, 0.115, 0.118); })
        .concat([part(new THREE.BoxGeometry(0.03, 0.006, 0.006), 0x111111, 0, 0.117, 0.119)]));
      v.head.add(gl);
    }
    var sh = new THREE.Mesh(GEO.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }));
    sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; scene.add(sh); v.sh = sh;
    scene.add(grp); kPlay(v, 'idle');
    return v;
  }
  function kPlay(v, name, ts) {
    var a = v.acts[name]; if (!a) return;
    if (ts != null) a.timeScale = ts;
    if (v.cur === a) return;
    a.reset().play(); if (v.cur) a.crossFadeFrom(v.cur, 0.15, false); v.cur = a;
  }
  var _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _ex = new THREE.Vector3(1, 0, 0), _ey = new THREE.Vector3(0, 1, 0), _ez = new THREE.Vector3(0, 0, 1);
  // tay mẫu duỗi ngang (chữ T): hạ xuống (z), nâng ra trước (x), quét ngang (y)
  function aimArm(b, f, s, side) {
    if (!b) return;
    _qa.setFromAxisAngle(_ey, s);
    _qb.setFromAxisAngle(_ex, -f); _qa.multiply(_qb);
    _qb.setFromAxisAngle(_ez, side * Math.PI / 2); _qa.multiply(_qb);
    b.quaternion.copy(_qa);
  }
  function poseK(v, p, dt, t) {
    var k = Math.min(1, dt * 16), act = p.act, a = p.actT, fore = p.side >= 0, run = p.run > 0.6;
    var f = 0.95, s = -0.7, fl = 0.55, sl = 0.5, lean = 0.06, twist = 0, y = 0, clip = 'idle', ts = 1, leftOn = false, wy = 1.3;
    if (run) { clip = 'sprint'; ts = 0.55 + p.run * 0.16; lean = 0.12; f = 0.6; s = -0.5; }
    else if (p.run > 0.15) { clip = 'walk'; ts = 0.8; }
    else { y = -0.05; lean = 0.14; leftOn = true; } // khuỵu gối chờ bóng, hai tay đưa ra trước
    if (act === 'ready' && a < 0.4) { f = 0.7; s = fore ? -1.25 : 1.05; twist = fore ? -0.45 : 0.45; }
    if ((act === 'drive' || act === 'serve') && a < 0.35) {
      var q = Math.min(1, a / 0.14); f = lerp(0.5, 1.4, q); s = fore ? lerp(-1.4, 0.75, q) : lerp(1.15, -0.7, q);
      twist = fore ? lerp(-0.5, 0.45, q) : lerp(0.5, -0.45, q); lean = 0.22;
      if (act === 'serve') { f = lerp(-0.5, 1.6, q); s = -0.25; twist = lerp(-0.3, 0.2, q); }
    } else if (act === 'dink' && a < 0.4) { f = 0.85; s = -0.05; lean = 0.38; y = -0.12; wy = 0.55; }
    else if (act === 'lob' && a < 0.4) { f = lerp(0.1, 2.5, Math.min(1, a / 0.18)); s = -0.15; lean = -0.08; }
    else if (act === 'smash' && a < 0.45) { var q2 = Math.min(1, a / 0.16); f = lerp(3.05, 1.0, q2); s = -0.25; lean = lerp(-0.25, 0.4, q2); fl = 2.2; sl = 0.2; leftOn = true; y = q2 < 0.5 ? 0.1 : 0; }
    else if (act === 'hold') { f = 0.25; s = -0.45; fl = 0.95; sl = -0.25; leftOn = true; }
    else if (act === 'whiff' && a < 0.35) { f = 1.5; s = 0.7; twist = 0.35; }
    else if (act === 'cheer') { clip = 'jump'; ts = 0.9; f = 2.2 + Math.sin(t * 12 + v.ph) * 0.25; s = -1.25; fl = 2.2 + Math.sin(t * 12 + v.ph + 1) * 0.25; sl = 1.25; wy = 0.4; leftOn = true; lean = 0; }
    else if (act === 'sad') { clip = 'emote-no'; ts = 0.7; lean = 0.32; f = 0.15; s = -0.2; }
    kPlay(v, clip, ts);
    // clip nào không có kênh cho xương này thì xương giữ góc cũ -> đặt lại tư thế gốc trước
    [v.armL, v.armR, v.torso].forEach(function (b, i) { if (b) b.quaternion.copy(v.rest[i]); });
    v.mixer.update(dt);
    if (root.KRAW) return;
    v.f = lerp(v.f, f, k); v.s = lerp(v.s, s, k); v.lean = lerp(v.lean, lean, k); v.twist = lerp(v.twist, twist, k); v.y = lerp(v.y, y, k);
    if (v.wrist) v.wrist.rotation.y = lerp(v.wrist.rotation.y, wy, k);
    v.fl = lerp(v.fl, leftOn ? fl : 0, k); v.sl = lerp(v.sl, leftOn ? sl : 0, k);
    aimArm(v.armR, v.f, v.s, 1);
    if (leftOn || v.fl > 0.05) aimArm(v.armL, v.fl, v.sl, -1);
    if (v.torso) { _qa.setFromEuler(_e.set(v.lean, v.twist, 0)); v.torso.quaternion.multiply(_qa); }
    v.inner.position.y = v.y;
  }

  // ---------- bóng & vòng ----------
  function buildBall() {
    var tex = canvasTex(256, 128, function (g, w, h) {
      g.fillStyle = '#e8ff3a'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#5f6e10';
      for (var i = 0; i < 26; i++) { g.beginPath(); g.arc((i * 37) % w + 10, (i * 53) % h + 6, 5, 0, 7); g.fill(); }
    });
    ballM = new THREE.Mesh(new THREE.SphereGeometry(0.06, 20, 14), new THREE.MeshLambertMaterial({ map: tex, emissive: 0x333a00 }));
    ballM.castShadow = true; scene.add(ballM);
    ballShadow = new THREE.Mesh(GEO.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    ballShadow.rotation.x = -Math.PI / 2; ballShadow.position.y = 0.012; scene.add(ballShadow);
    var tg = new THREE.BufferGeometry(), N = 12; tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    trailM = new THREE.Points(tg, new THREE.PointsMaterial({ color: 0xf4ff9a, size: 0.12, transparent: true, opacity: 0.55, depthWrite: false }));
    trailM.frustumCulled = false; scene.add(trailM);
  }
  function ring(col, r1, r2) {
    var m = new THREE.Mesh(new THREE.RingGeometry(r1, r2, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = 0.015; m.visible = false; scene.add(m); return m;
  }
  function buildRings() {
    ringL = ring(0xffffff, 0.34, 0.44);
    ringB = ring(0xffffff, 0.08, 0.13);
    aimM = new THREE.Group();
    var ar = ring(0xff3b3b, 0.24, 0.32); ar.visible = true; scene.remove(ar); aimM.add(ar);
    var ad = ring(0xff3b3b, 0, 0.07); ad.visible = true; scene.remove(ad); aimM.add(ad);
    aimM.position.y = 0.018; aimM.visible = false; scene.add(aimM);
    marker = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    marker.rotation.x = Math.PI; scene.add(marker);
  }

  // ---------- tư thế ----------
  function lerp(a, b, k) { return a + (b - a) * k; }
  function pose(v, p, dt, t) {
    var k = Math.min(1, dt * 16), act = p.act, a = p.actT;
    var aL = 0, aR = 0.35, aLz = 0.15, aRz = -0.35, lL = 0, lR = 0, lean = 0.12, bodyY = 0, twist = 0;
    if (p.run > 0.6) {
      v.ph += dt * (7 + p.run * 1.4);
      var s = Math.sin(v.ph); lL = s * 0.8; lR = -s * 0.8; aL = -s * 0.6; lean = 0.2; bodyY = Math.abs(Math.cos(v.ph)) * 0.05;
    } else { var br = Math.sin(t * 2.6 + v.ph) * 0.03; lL = lR = 0.3; bodyY = -0.08 + br; aL = 0.4; }
    var fore = p.side >= 0; // thuận tay hay trái tay
    if (act === 'ready' && a < 0.4) { aR = 0.9; aRz = fore ? -0.9 : 0.6; twist = fore ? 0.4 : -0.4; }
    if ((act === 'drive' || act === 'serve') && a < 0.35) {
      var f = Math.min(1, a / 0.14); aR = lerp(0.6, 1.9, f); aRz = fore ? lerp(-1.1, 0.5, f) : lerp(0.8, -0.6, f); twist = (fore ? 1 : -1) * lerp(0.4, -0.35, f); lean = 0.25;
      if (act === 'serve') { aR = lerp(-0.3, 1.8, f); aRz = -0.2; twist = 0; }
    } else if (act === 'dink' && a < 0.4) { aR = 0.75; aRz = -0.15; lean = 0.42; bodyY = -0.18; lL = lR = 0.7; }
    else if (act === 'lob' && a < 0.4) { aR = lerp(0.2, 2.6, Math.min(1, a / 0.18)); aRz = -0.2; lean = -0.1; }
    else if (act === 'smash' && a < 0.45) { var f2 = Math.min(1, a / 0.16); aR = lerp(3.2, 1.2, f2); aRz = -0.2; lean = lerp(-0.25, 0.45, f2); aL = 2.4; }
    else if (act === 'hold') { aL = 0.9; aR = 0.2; aRz = -0.3; }
    else if (act === 'whiff' && a < 0.35) { aR = 1.6; aRz = 0.6; twist = -0.4; }
    else if (act === 'cheer') { aL = aR = 2.9 + Math.sin(t * 12 + v.ph) * 0.25; aLz = 0.5; aRz = -0.5; }
    else if (act === 'sad') { lean = 0.4; aL = aR = 0.1; bodyY = -0.05; }
    v.armL.rotation.x = lerp(v.armL.rotation.x, -aL, k); v.armR.rotation.x = lerp(v.armR.rotation.x, -aR, k);
    v.armL.rotation.z = lerp(v.armL.rotation.z, -aLz, k); v.armR.rotation.z = lerp(v.armR.rotation.z, aRz, k);
    v.legL.rotation.x = lerp(v.legL.rotation.x, lL, k); v.legR.rotation.x = lerp(v.legR.rotation.x, lR, k);
    v.body.rotation.x = lerp(v.body.rotation.x, -lean, k); v.body.rotation.y = lerp(v.body.rotation.y, twist, k);
    v.body.position.y = lerp(v.body.position.y, bodyY, k);
  }

  // ---------- khung hình ----------
  // st: { me: 0|-1, shake, hype, snap, aim: {x,z,on}, out: bool }
  function draw(sim, st, dt, t) {
    var i, p, v;
    if (banner) banner.offset.x = (t * 0.04) % 1;
    for (i = 0; i < 2; i++) {
      p = sim.players[i]; v = players[i];
      v.g.position.set(p.x, 0, p.z);
      var df = p.face - v.face; while (df > Math.PI) df -= Math.PI * 2; while (df < -Math.PI) df += Math.PI * 2;
      v.face += df * Math.min(1, dt * 10); v.g.rotation.y = v.face;
      if (v.k) poseK(v, p, dt, t); else pose(v, p, dt, t);
      v.sh.position.set(p.x, 0.012, p.z);
    }
    if (crowd && st.hype > 0.02 && (t * 30 | 0) % 2 === 0) {
      var hm = crowd.heads, m = crowd.m, amp = st.hype * 0.3;
      for (i = 0; i < crowd.n; i++) {
        hm.getMatrixAt(i, m); var y = m.elements[13], base = y - (hm.userData.base[i] || 0);
        var off = Math.max(0, Math.sin(t * 10 + i * 1.7)) * amp; hm.userData.base[i] = off; m.elements[13] = base + off; hm.setMatrixAt(i, m);
      }
      hm.instanceMatrix.needsUpdate = true;
    }
    var b = sim.ball;
    ballM.position.set(b.x, b.y, b.z); ballM.rotation.x = b.spin; ballM.rotation.z = b.spin * 0.4;
    ballShadow.position.set(b.x, 0.012, b.z); ballShadow.scale.setScalar(Math.max(0.08, 0.16 - b.y * 0.02));
    trailBuf.unshift(b.x, b.y, b.z); trailBuf.length = 36;
    var pos = trailM.geometry.attributes.position, spd = Math.hypot(b.vx, b.vy, b.vz);
    for (i = 0; i < 12; i++) pos.setXYZ(i, trailBuf[i * 3] != null ? trailBuf[i * 3] : b.x, trailBuf[i * 3 + 1] != null ? trailBuf[i * 3 + 1] : b.y, trailBuf[i * 3 + 2] != null ? trailBuf[i * 3 + 2] : b.z);
    pos.needsUpdate = true; trailM.visible = !b.held && spd > 9 && sim.phase === 'rally';
    // vòng chỉ chỗ đỡ của mình
    var me = st.me >= 0 ? sim.players[st.me] : null, pl = me && me.plan, show = me && pl && sim.phase === 'rally' && sim.lastTeam !== me.team && st.rings !== false;
    ringL.visible = ringB.visible = !!show;
    if (show) {
      var tl = Math.max(0, pl.t - sim.t), sc = 1 + Math.min(1.5, tl * 1.4);
      ringL.position.set(pl.x, 0.016, pl.z); ringL.scale.setScalar(sc);
      var near = Math.hypot(me.x - pl.x, me.z - pl.z) < 0.9;
      ringL.material.color.setHex(pl.out ? 0xff5a5a : near ? 0x6dff8a : 0xffffff);
      ringB.position.set(pl.bx, 0.017, pl.bz); ringB.material.color.setHex(pl.out ? 0xff5a5a : 0xffffff);
      ringB.visible = b.bounces === 0;
    }
    // vùng bếp đỏ lên khi mình đứng trong bếp mà bóng sắp tới chưa nảy
    var warn = me && sim.phase === 'rally' && sim.lastTeam !== me.team && b.bounces === 0 && Math.abs(me.z) < PB.KZ;
    kitchenGlow.forEach(function (g, gi) { var mine = me && (gi === 0) === (me.team === 0); g.material.opacity = lerp(g.material.opacity, warn && mine ? 0.28 + 0.1 * Math.sin(t * 12) : 0, Math.min(1, dt * 10)); });
    marker.visible = !!me && sim.phase === 'serve';
    if (me) { marker.position.set(me.x, 2.15 + Math.sin(t * 6) * 0.06, me.z); marker.rotation.y = t * 2; }
    var aim = st.aim; aimM.visible = !!aim;
    if (aim) { aimM.position.set(aim.x, 0.018, aim.z); aimM.rotation.y = t * 1.5; aimM.scale.setScalar(aim.on ? 1.3 + 0.1 * Math.sin(t * 12) : 1); }
    // máy quay sau lưng người chơi, hơi cao, nhìn về phía lưới; bám ngang theo người + bóng
    var F = me && me.team === 1 ? -1 : 1, c = me || { x: b.x * 0.5, z: 6 };
    var fx = c.x * F, fz = c.z * F;
    if (!me) { fx = Math.sin(t * 0.15) * 2; fz = 6.5; }
    var cz = Math.max(fz + 5.6, 10), cx = fx * 0.7 + (b.held ? 0 : b.x * F * 0.15), up = 4.1 + Math.max(0, b.y - 2) * 0.15;
    var lz = Math.min(fz - 5.5, -2), lx = fx * 0.45 + (b.held ? 0 : b.x * F * 0.2), ly = 0.2;
    if (sim.phase === 'serve' && me) { up = 4.6; cz = Math.max(fz + 6.2, 12); }
    if (st.over) { cz = 3.2; up = 6.5; cx = 9; lz = 0; lx = 0; ly = 0.3; }
    camPos.lerp(tmpV.set(cx * F, up, cz * F), Math.min(1, dt * 5));
    camLook.lerp(tmpV.set(lx * F, ly, lz * F), Math.min(1, dt * 5));
    if (st.snap) { camPos.set(cx * F, up, cz * F); camLook.set(lx * F, ly, lz * F); }
    if (st.cam) { camPos.set(st.cam[0], st.cam[1], st.cam[2]); camLook.set(st.cam[3], st.cam[4], st.cam[5]); } // dùng cho trang thử tư thế
    camera.position.copy(camPos);
    if (st.shake > 0) camera.position.add(tmpV.set((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake, 0));
    camera.lookAt(camLook);
    renderer.render(scene, camera);
  }
  // tự chỉnh độ nét theo tốc độ thật của máy (pace.js)
  var pace = null;
  function tickPace(dt) { if (!pace) pace = PACE({ get: function () { return renderer.getPixelRatio(); }, set: function (k) { renderer.setPixelRatio(k); } }); pace.tick(document.hidden ? 1 : dt); }
  function resize(w, h) {
    W = w; H = h; renderer.setSize(w, h, false);
    camera.aspect = w / h;
    var hf = 74 * Math.PI / 180, vf = 2 * Math.atan(Math.tan(hf / 2) / camera.aspect) * 180 / Math.PI;
    camera.fov = Math.max(42, Math.min(75, vf)); camera.updateProjectionMatrix();
  }
  function project(x, y, z) {
    tmpV.set(x, y, z).project(camera);
    return { x: (tmpV.x + 1) / 2 * W, y: (1 - tmpV.y) / 2 * H, vis: tmpV.z < 1 };
  }
  function unproject(sx, sy) {
    ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1); ray.setFromCamera(ndc, camera);
    var hit = ray.ray.intersectPlane(ground, tmpV); if (!hit) return null;
    return { x: hit.x, z: hit.z };
  }
  function info() { return renderer.info.render; }
  root.GFX3 = { init: init, pace: tickPace, draw: draw, resize: resize, project: project, unproject: unproject, info: info, CHARS: CHARS, setChars: setChars, ready: function () { return KM.ready; }, _p: function () { return players; }, _aim: aimArm };
})(window);
