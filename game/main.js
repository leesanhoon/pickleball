// Pickleball 3D — vòng lặp, menu, điều khiển, HUD, âm thanh.
(function () {
  'use strict';
  var PB = window.PB, G3 = window.GFX3;
  var cv = document.getElementById('hud'), ctx = cv.getContext('2d'), gl = document.getElementById('gl'), ui = document.getElementById('ui');
  var Q = new URLSearchParams(location.search), MANUAL = Q.get('manual') === '1';
  var FONT = '"Be Vietnam Pro",sans-serif';
  var W = 800, H = 600, DPR = 1, U = 1;
  G3.init(gl);

  var store = (function () { try { return JSON.parse(localStorage.getItem('pickleball3d') || '{}'); } catch (e) { return {}; } })();
  function save() { try { localStorage.setItem('pickleball3d', JSON.stringify(store)); } catch (e) {} }
  store.opt = Object.assign({ diff: 'normal', scoring: 'rally', games: 1, me: 0, cpu: 1, assist: true }, store.opt || {});
  store.rec = store.rec || { easy: 0, normal: 0, hard: 0, rally: 0, plays: 0 };
  save();

  var game = { scene: 'menu', sim: null, me: 0, t: 0, keys: {}, pops: [], hype: 0, shake: 0, paused: false, endT: 0, snap: true, help: 0, mouse: null, banner: null, quip: null };
  window.game = game;
  function newDemo() { var s = new PB.Sim({ diff: 'hard', seed: (Math.random() * 1e6) | 0, humans: [] }); return s; }
  game.demo = newDemo();

  function resize() {
    W = window.innerWidth; H = window.innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    gl.style.width = W + 'px'; gl.style.height = H + 'px';
    G3.resize(W, H); U = Math.min(W / 1.6, H) / 420;
  }
  window.addEventListener('resize', resize); resize();

  // ---------- âm thanh ----------
  var AC = null;
  function audio() { if (AC || store.muted) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  function tone(f, d, type, vol, slide, delay) {
    if (!AC || store.muted) return; var t0 = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
    g.gain.setValueAtTime(vol || 0.1, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.03);
  }
  function noise(d, vol, freq, delay) {
    if (!AC || store.muted) return; var n = AC.sampleRate * d | 0, b = AC.createBuffer(1, n, AC.sampleRate), x = b.getChannelData(0);
    for (var i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900; f.Q.value = 0.7;
    g.gain.value = vol || 0.3; s.buffer = b; s.connect(f); f.connect(g); g.connect(AC.destination); s.start(AC.currentTime + (delay || 0));
  }
  // tiếng "póc" đặc trưng của bóng nhựa lỗ chạm vợt
  var SFX = {
    pop: function (big) { tone(big ? 520 : 760, 0.06, 'square', big ? 0.16 : 0.12, big ? 300 : 520); noise(0.04, big ? 0.4 : 0.25, 2600); },
    soft: function () { tone(900, 0.05, 'triangle', 0.1, 700); noise(0.03, 0.12, 3000); },
    bounce: function () { tone(300, 0.05, 'triangle', 0.08, 200); noise(0.03, 0.1, 1200); },
    net: function () { noise(0.12, 0.25, 500); },
    whistle: function () { tone(2600, 0.28, 'sine', 0.05); tone(2680, 0.28, 'sine', 0.035); },
    cheer: function (big) { noise(big ? 1.4 : 0.8, big ? 0.2 : 0.11, 1100); noise(big ? 1.2 : 0.7, 0.09, 2400, 0.1); },
    groan: function () { tone(200, 0.5, 'sawtooth', 0.03, 140); noise(0.5, 0.05, 500); },
    buzz: function () { tone(140, 0.3, 'square', 0.08, 110); },
    tick: function () { tone(880, 0.04, 'square', 0.04); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.25, 'triangle', 0.12, 0, i * 0.12); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.1, 0, i * 0.16); }); }
  };

  // ---------- điều khiển: WASD + chuột ----------
  var MOVE = { KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd', ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 'u', ArrowDown: 'd' };
  var pending = null;
  window.addEventListener('keydown', function (e) {
    if (e.target && e.target.tagName === 'INPUT') return;
    audio();
    if (MOVE[e.code]) { game.keys[MOVE[e.code]] = true; e.preventDefault(); }
    if (e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    press(e.code);
  });
  window.addEventListener('keyup', function (e) { if (MOVE[e.code]) game.keys[MOVE[e.code]] = false; });
  function press(code) {
    if (game.scene === 'play') {
      if (code === 'Escape' || code === 'KeyP') { game.paused = !game.paused; return; }
      if (game.paused) return;
      if (code === 'KeyH') game.help = game.help > 0 ? 0 : 99;
      if (code === 'Mouse0' || code === 'KeyJ') pending = 'drive';
      if (code === 'Mouse2' || code === 'KeyK') pending = 'dink';
      if (code === 'Space' || code === 'KeyL') pending = 'lob';
    }
    if (code === 'KeyN') { store.muted = !store.muted; save(); if (!store.muted) audio(); }
  }
  game.press = press;
  game.hold = function (code, on) { if (MOVE[code]) game.keys[MOVE[code]] = on; };

  var buttons = [];
  function hitBtn(p) { for (var i = buttons.length - 1; i >= 0; i--) { var b = buttons[i]; if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b; } return null; }
  cv.addEventListener('pointerdown', function (e) {
    audio(); e.preventDefault();
    var b = hitBtn({ x: e.clientX, y: e.clientY });
    if (b) { b.fn(); return; }
    game.mouse = { x: e.clientX, y: e.clientY };
    if (game.scene === 'play' && !game.paused) press(e.button === 2 ? 'Mouse2' : 'Mouse0');
  });
  cv.addEventListener('pointermove', function (e) { game.mouse = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('blur', function () { game.keys = {}; if (game.scene === 'play') game.paused = true; });

  function myPlayer() { return game.sim ? game.sim.players[game.me] : null; }
  // điểm chuột trên sân đối thủ (toạ độ luật, tính từ phía đối thủ: z dương = xa lưới)
  function mouseAim() {
    if (!game.mouse) return null;
    var p = G3.unproject(game.mouse.x, game.mouse.y); if (!p || p.z > -0.1) return null;
    return { x: Math.max(-3.4, Math.min(3.4, p.x)), z: Math.min(8.2, -p.z) };
  }
  function aimWorld() { var a = mouseAim(); return a ? { x: a.x, z: -a.z, on: true } : null; }
  function input() {
    var kx = (game.keys.r ? 1 : 0) - (game.keys.l ? 1 : 0), kz = (game.keys.d ? 1 : 0) - (game.keys.u ? 1 : 0);
    var a = mouseAim(), act = pending, sim = game.sim; pending = null;
    if (act && sim.phase === 'serve') act = 'serve';
    // máy chủ (trong sim) dùng toạ độ x thế giới; đổi x khi mình là đội 1 (không dùng ở v1)
    return { mx: kx, mz: kz, act: act, aim: a ? { x: a.x, z: a.z } : { x: 0, z: 4.5 } };
  }

  // ---------- bắt đầu trận ----------
  function startMatch() {
    var o = store.opt, seed = Q.get('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
    G3.setChars(o.me, o.cpu);
    game.sim = new PB.Sim({ diff: o.diff, scoring: o.scoring, games: o.games, seed: seed, humans: [0], assist: o.assist });
    game.me = 0; game.scene = 'play'; game.paused = false; game.pops = []; game.snap = true; game.hype = 0; game.banner = null; game.quip = null;
    game.help = store.rec.plays < 3 ? 99 : 0; store.rec.plays++; save();
    hideUI(); SFX.whistle();
  }
  game.start = function (opts) { if (opts) Object.assign(store.opt, opts); startMatch(); };

  // ---------- sự kiện ----------
  function charName(team) { var C = G3.CHARS[team === 0 ? store.opt.me : store.opt.cpu]; return C ? C.name : ''; }
  function pop(text, x, y, z, col, big) { var q = G3.project(x, y, z); game.pops.push({ text: text, x: q.x, y: q.y, t: 0, T: big ? 1.3 : 0.95, col: col || '#fff', big: big }); }
  var QUIPS = {
    win: ['Không có tuổi!', 'Đẳng cấp là mãi mãi!', 'Quá là căng!', 'Bỏ nhỏ như giảng bài!', 'Đỉnh của chóp!'],
    lose: ['Gỡ lại đi bạn ơi!', 'Lần này tính, lần sau thì không.', 'Ơ kìa…', 'Bình tĩnh, vẫn còn kèo!'],
    kitchen: ['Đứng trong bếp mà vô-lê là lỗi nhé!'], bounce: ['Hai cú đầu phải chờ bóng nảy!']
  };
  function quip(kind) { var a = QUIPS[kind]; if (!a) return; game.quip = { text: a[(Math.random() * a.length) | 0], t: 0 }; }
  function handle(ev, sim) {
    var me = game.me;
    if (ev.type === 'hit') {
      if (ev.kind === 'smash') { SFX.pop(true); game.shake = Math.max(game.shake, ev.team === me ? 0.08 : 0.12); if (ev.team === me) pop('ĐẬP!', ev.x, ev.y + 0.5, ev.z, '#ffd23f', true); }
      else if (ev.kind === 'dink') { SFX.soft(); if (ev.team === me) pop(ev.q > 0.8 ? 'BỎ NHỎ ĐẸP' : 'BỎ NHỎ', ev.x, ev.y + 0.6, ev.z, '#9cff57'); }
      else if (ev.kind === 'lob') { SFX.soft(); if (ev.team === me) pop('LỐP', ev.x, ev.y + 0.6, ev.z, '#7fd1ff'); }
      else { SFX.pop(); if (ev.team === me && ev.kind !== 'serve') pop(ev.q > 0.85 ? 'HOÀN HẢO' : ev.q > 0.6 ? 'TỐT' : ev.q > 0.35 ? 'TẠM' : 'HỤT ĐÀ', ev.x, ev.y + 0.7, ev.z, ev.q > 0.85 ? '#6dff8a' : ev.q > 0.6 ? '#ffffff' : ev.q > 0.35 ? '#ffd23f' : '#ff8a8a'); }
    }
    if (ev.type === 'serveMeter') pop(ev.quality === 'good' ? 'GIAO ĐẸP' : ev.quality === 'short' ? 'HƠI NGẮN' : 'HƠI DÀI', sim.players[me].x, 2.0, sim.players[me].z, ev.quality === 'good' ? '#6dff8a' : '#ffd23f');
    if (ev.type === 'bounce' && ev.n <= 2) SFX.bounce();
    if (ev.type === 'net') SFX.net();
    if (ev.type === 'whiff' && ev.team === me) { var p = sim.players[me]; pop('TRƯỢT', p.x, 2.0, p.z, '#ff9a9a'); }
    if (ev.type === 'point') {
      var good = ev.winner === me; SFX.whistle();
      setTimeout(function () { if (good) SFX.cheer(ev.reason === 'double'); else SFX.groan(); }, 140);
      if (ev.reason === 'kitchen' || ev.reason === 'bounce') SFX.buzz();
      game.hype = good ? 1 : 0.25;
      var title = ev.scored ? 'ĐIỂM CHO ' + charName(ev.winner).toUpperCase() : 'ĐỔI GIAO BÓNG';
      game.banner = { text: title, sub: (ev.reason === 'double' ? (ev.winner === me ? 'Đối thủ không đỡ kịp' : 'Bạn không đỡ kịp') : ev.text), col: good ? '#2f9e5a' : '#c94040', t: 0 };
      sim.players[ev.winner].act = 'cheer'; sim.players[ev.winner].actT = 0; sim.players[1 - ev.winner].act = 'sad'; sim.players[1 - ev.winner].actT = 0;
      if (ev.reason === 'kitchen' && ev.winner !== me) quip('kitchen');
      else if (ev.reason === 'bounce' && ev.winner !== me) quip('bounce');
      else if (Math.random() < 0.35) quip(good ? 'win' : 'lose');
      if (sim.longest > store.rec.rally) { store.rec.rally = sim.longest; save(); }
    }
    if (ev.type === 'game' && !ev.match) game.banner = { text: charName(ev.winner).toUpperCase() + ' THẮNG VÁN ' + (sim.gameNo + 1), sub: 'Ván ' + ev.games[0] + ' - ' + ev.games[1], col: ev.winner === me ? '#2f9e5a' : '#c94040', t: 0, big: true };
    if (ev.type === 'match') {
      game.scene = 'over'; game.endT = game.t;
      if (ev.winner === me) { SFX.win(); store.rec[sim.diff] = (store.rec[sim.diff] || 0) + 1; save(); } else SFX.lose();
      renderOverButtons();
    }
  }

  // ---------- cập nhật ----------
  function update(dt) {
    game.t += dt;
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 0.8);
    if (game.hype > 0) game.hype = Math.max(0, game.hype - dt * 0.4);
    for (var i = game.pops.length - 1; i >= 0; i--) { game.pops[i].t += dt; if (game.pops[i].t > game.pops[i].T) game.pops.splice(i, 1); }
    if (game.banner) { game.banner.t += dt; if (game.banner.t > (game.banner.big ? 2.6 : 1.7)) game.banner = null; }
    if (game.quip) { game.quip.t += dt; if (game.quip.t > 2.6) game.quip = null; }
    if (game.scene === 'menu') {
      var d = game.demo; d.step(dt, {}); d.events.length = 0;
      if (d.status === 'over' && d.t - d.lastHitT > 4) game.demo = newDemo();
      return;
    }
    var sim = game.sim; if (!sim) return;
    if (game.scene === 'play' && game.paused) return;
    var inp = {}; if (game.scene === 'play') inp[game.me] = game.autoplay ? game.autoplay(sim) : input();
    sim.step(dt, inp);
    for (var j = 0; j < sim.events.length; j++) handle(sim.events[j], sim);
    sim.events.length = 0;
  }

  // ---------- HUD ----------
  function txt(s, x, y, size, col, align, weight, stroke) {
    ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.16); ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
    ctx.fillStyle = col || '#fff'; ctx.fillText(s, x, y);
  }
  function rrect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  var FACES = [0, 1, 2, 3].map(function (i) { var im = new Image(); im.src = 'img/char-' + i + '.webp'; return im; });
  function drawScore(sim) {
    var w = Math.min(440 * U, W - 20), h = 50 * U, x = (W - w) / 2, y = 10 * U, cw = w * 0.4;
    rrect(x, y, w, h, 12 * U, 'rgba(10,16,28,0.88)');
    rrect(x + 4 * U, y + 4 * U, cw, h - 8 * U, 9 * U, '#1f4f99'); rrect(x + w - 4 * U - cw, y + 4 * U, cw, h - 8 * U, 9 * U, '#8f2f2f');
    // chân dung nhân vật ở hai đầu bảng điểm
    [[store.opt.me, x + 6 * U], [store.opt.cpu, x + w - 6 * U - (h - 12 * U)]].forEach(function (f) {
      var im = FACES[f[0]], s = h - 12 * U; if (im && im.complete && im.naturalWidth) ctx.drawImage(im, f[1], y + 6 * U, s, s);
    });
    txt(charName(0), x + 4 * U + cw * 0.5, y + h / 2, 12.5 * U, '#fff'); txt(charName(1), x + w - 4 * U - cw * 0.5, y + h / 2, 12.5 * U, '#fff');
    txt(String(sim.score[0]), x + 4 * U + cw * 0.88, y + h / 2, 24 * U, '#ffd23f'); txt(String(sim.score[1]), x + w - 4 * U - cw * 0.88, y + h / 2, 24 * U, '#ffd23f');
    txt(sim.bestOf > 1 ? 'VÁN ' + (sim.gameNo + 1) : 'TỚI 11', x + w / 2, y + h * 0.33, 10.5 * U, 'rgba(255,255,255,0.75)', 'center', 700);
    txt(sim.bestOf > 1 ? sim.games[0] + ' - ' + sim.games[1] : 'cách 2', x + w / 2, y + h * 0.68, 12 * U, '#fff', 'center', 700);
    // chấm vàng: ai đang giao
    var sx = sim.serveTeam === 0 ? x + 4 * U + cw + 9 * U : x + w - 4 * U - cw - 9 * U;
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(sx, y + h / 2, 4 * U, 0, 7); ctx.fill();
    // gọi điểm kiểu pickleball: điểm bên giao trước
    var call = sim.score[sim.serveTeam] + ' - ' + sim.score[1 - sim.serveTeam];
    txt((sim.serveTeam === game.me ? 'Bạn giao' : 'Máy giao') + ' • gọi điểm: ' + call + (sim.scoring === 'sideout' ? ' (chỉ bên giao ghi điểm)' : ''), W / 2, y + h + 12 * U, 10.5 * U, '#ffffff', 'center', 700, 'rgba(0,0,0,0.55)');
  }
  var HINT = {
    serve: 'Rê chuột chọn ô giao chéo sân • CLICK TRÁI khi kim vào vùng xanh',
    wait: 'Máy đang giao… chờ bóng NẢY rồi mới đánh',
    bounce: 'Phải để bóng nảy một lần (luật 2 lần nảy) • đánh khi bóng đã chạm sân',
    kitchen: 'Bạn đang trong VÙNG BẾP: chờ bóng nảy, hoặc lùi ra sau vạch để vô-lê',
    hit: 'CLICK TRÁI đánh mạnh • CLICK PHẢI bỏ nhỏ vào bếp • SPACE lốp bóng',
    smash: 'Bóng cao! CLICK TRÁI để ĐẬP',
    out: 'Bóng sắp ra ngoài — để bóng đi là được điểm',
    away: 'Về vị trí: bỏ nhỏ xong thì tiến lên sát vạch bếp'
  };
  function drawPlay(sim) {
    drawScore(sim);
    var me = myPlayer();
    if (sim.phase === 'serve' && sim.serveTeam === game.me) {
      var bw = Math.min(320 * U, W * 0.5), bh = 16 * U, bx = (W - bw) / 2, by = H - 96 * U;
      rrect(bx - 4, by - 4, bw + 8, bh + 8, 10, 'rgba(10,16,28,0.88)');
      [[0, 0.3, '#ff5a5a'], [0.3, 0.3, '#ffd23f'], [0.6, 0.22, '#6dff8a'], [0.82, 0.1, '#ffd23f'], [0.92, 0.08, '#ff5a5a']].forEach(function (z) { ctx.fillStyle = z[2]; ctx.fillRect(bx + bw * z[0], by, bw * z[1], bh); });
      ctx.fillStyle = '#fff'; ctx.fillRect(bx + bw * sim.meter - 3, by - 6, 6, bh + 12);
      txt('LỰC GIAO BÓNG (thấp tay, chéo sân)', W / 2, by - 15 * U, 11 * U, '#fff', 'center', 800, 'rgba(0,0,0,0.6)');
    }
    for (var i = 0; i < game.pops.length; i++) {
      var p = game.pops[i], k = p.t / p.T, sz = (p.big ? 28 : 18) * U * (k < 0.15 ? 0.6 + k / 0.15 * 0.4 : 1);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; txt(p.text, p.x, p.y - k * 36 * U, sz, p.col, 'center', 800, 'rgba(0,0,0,0.75)'); ctx.globalAlpha = 1;
    }
    if (game.banner) {
      var b = game.banner, T = b.big ? 2.6 : 1.7, a = Math.min(1, b.t * 5, (T - b.t) * 4), bh2 = (b.big ? 86 : 62) * U, y = H * 0.3;
      ctx.globalAlpha = Math.max(0, a);
      rrect(W / 2 - Math.min(W * 0.4, 360 * U), y - bh2 / 2, Math.min(W * 0.8, 720 * U), bh2, 14 * U, b.col);
      txt(b.text, W / 2, y - bh2 * 0.14, (b.big ? 30 : 22) * U, '#fff', 'center', 800);
      txt(b.sub || '', W / 2, y + bh2 * 0.26, 12.5 * U, '#ffffff', 'center', 700);
      ctx.globalAlpha = 1;
    }
    if (game.quip && game.scene === 'play') {
      var qa = Math.min(1, game.quip.t * 5, (2.6 - game.quip.t) * 4); ctx.globalAlpha = Math.max(0, qa);
      ctx.font = '800 ' + 14 * U + 'px ' + FONT; var qw = ctx.measureText('“' + game.quip.text + '”').width + 28 * U;
      rrect(W - qw - 16 * U, H * 0.5, qw, 34 * U, 17 * U, 'rgba(255,255,255,0.95)');
      txt('“' + game.quip.text + '”', W - qw / 2 - 16 * U, H * 0.5 + 17 * U, 14 * U, '#1a1306');
      txt('Bình luận viên', W - 16 * U, H * 0.5 - 10 * U, 10 * U, '#ffffff', 'right', 700, 'rgba(0,0,0,0.6)');
      ctx.globalAlpha = 1;
    }
    var hk = sim.hint(game.me), hs = HINT[hk] || '';
    if (hs && sim.phase !== 'dead') {
      var hy = H - 34 * U; ctx.font = '700 ' + 13 * U + 'px ' + FONT; var tw = Math.min(W - 20, ctx.measureText(hs).width + 30 * U);
      rrect((W - tw) / 2, hy - 15 * U, tw, 30 * U, 15 * U, hk === 'kitchen' || hk === 'bounce' ? 'rgba(120,20,20,0.88)' : 'rgba(10,16,28,0.8)');
      txt(hs, W / 2, hy, 13 * U, hk === 'smash' ? '#ffd23f' : '#fff', 'center', 700);
    }
    // nút tạm dừng
    var pz = 32 * U; rrect(W - pz - 10 * U, 10 * U, pz, pz, 9 * U, 'rgba(10,16,28,0.8)');
    ctx.fillStyle = '#fff'; ctx.fillRect(W - pz - 10 * U + pz * 0.33, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44); ctx.fillRect(W - pz - 10 * U + pz * 0.55, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44);
    buttons.push({ x: W - pz - 10 * U, y: 10 * U, w: pz, h: pz, fn: function () { game.paused = !game.paused; } });
    txt('Mức máy: ' + { easy: 'Dễ', normal: 'Vừa', hard: 'Khó' }[sim.diff] + (sim.assist ? ' • tự chạy tới bóng: bật' : ''), 14 * U, 22 * U, 10.5 * U, '#ffffff', 'left', 700, 'rgba(0,0,0,0.55)');
    if (game.help > 0 && sim.phase === 'serve') drawHelp();
    if (game.paused) drawPause();
  }
  function drawHelp() {
    var lines = [['Chuột trái', 'giao bóng / đánh mạnh (bóng cao tự thành ĐẬP)'], ['Chuột phải', 'bỏ nhỏ (dink) rơi vào vùng bếp đối thủ'], ['Space', 'lốp bóng qua đầu khi đối thủ lên lưới'], ['Rê chuột', 'chọn chỗ bóng rơi trên sân đối thủ'], ['WASD', 'tự chạy (không bấm thì nhân vật tự chạy tới bóng)'],
      ['Luật 2 lần nảy', 'cú giao và cú trả giao đều phải để bóng nảy'], ['Vùng bếp', 'ô cam sát lưới: đứng trong đó không được vô-lê'], ['Esc / H', 'tạm dừng / ẩn bảng này']];
    var w = Math.min(470 * U, W - 20), h = (lines.length * 19 + 46) * U, x = 12 * U, y = 84 * U;
    rrect(x, y, w, h, 12 * U, 'rgba(10,16,28,0.88)');
    txt('CÁCH CHƠI', x + 14 * U, y + 18 * U, 12 * U, '#ffd23f', 'left', 800);
    lines.forEach(function (l, i) { var yy = y + 42 * U + i * 19 * U; txt(l[0], x + 14 * U, yy, 10.5 * U, '#ffd23f', 'left', 800); txt(l[1], x + 128 * U, yy, 10.5 * U, '#fff', 'left', 600); });
  }
  function cbutton(x, y, w, h, label, fn, active) {
    rrect(x, y, w, h, 12, active ? '#ffd23f' : 'rgba(14,20,36,0.9)', active ? null : 'rgba(255,255,255,0.3)');
    txt(label, x + w / 2, y + h / 2, Math.min(h * 0.38, 18 * U), active ? '#1a1306' : '#fff');
    buttons.push({ x: x, y: y, w: w, h: h, fn: fn });
  }
  function drawPause() {
    ctx.fillStyle = 'rgba(8,10,20,0.72)'; ctx.fillRect(0, 0, W, H);
    txt('TẠM DỪNG', W / 2, H * 0.33, 32 * U, '#fff');
    var bw = Math.min(240 * U, W * 0.7), bh = 44 * U, y = H * 0.44;
    cbutton((W - bw) / 2, y, bw, bh, 'Chơi tiếp', function () { game.paused = false; }, true);
    cbutton((W - bw) / 2, y + bh + 12 * U, bw, bh, store.muted ? 'Bật tiếng' : 'Tắt tiếng', function () { store.muted = !store.muted; save(); audio(); });
    cbutton((W - bw) / 2, y + 2 * (bh + 12 * U), bw, bh, game.help > 0 ? 'Ẩn cách chơi' : 'Xem cách chơi', function () { game.help = game.help > 0 ? 0 : 99; });
    cbutton((W - bw) / 2, y + 3 * (bh + 12 * U) + 14 * U, bw, bh, 'Về màn chính', toMenu);
  }
  function drawOver(sim) {
    var won = sim.winner === game.me, k = Math.min(1, (game.t - game.endT) * 2);
    var w = Math.min(460 * U, W - 24), h = 270 * U, x = (W - w) / 2, y = H * 0.16;
    ctx.globalAlpha = k;
    rrect(x, y, w, h, 18 * U, 'rgba(12,18,32,0.95)', won ? '#ffd23f' : '#ff8a8a');
    txt(won ? 'CHIẾN THẮNG!' : 'THUA RỒI', W / 2, y + 38 * U, 30 * U, won ? '#ffd23f' : '#ff8a8a');
    txt(sim.gameScores.map(function (s) { return s[0] + ' - ' + s[1]; }).join('    '), W / 2, y + 78 * U, 24 * U, '#fff');
    var rows = [['Cú ăn điểm trực tiếp', 'winners'], ['Bỏ nhỏ', 'dinks'], ['Đập bóng', 'smashes'], ['Lỗi tự đánh hỏng', 'errors'], ['Lỗi vùng bếp', 'kitchen']];
    txt('Bạn', x + w - 120 * U, y + 108 * U, 11 * U, '#a9c7ff'); txt('Máy', x + w - 46 * U, y + 108 * U, 11 * U, '#ffb4b4');
    rows.forEach(function (r, i) {
      var yy = y + 130 * U + i * 22 * U;
      txt(r[0], x + 26 * U, yy, 12.5 * U, '#ffffff', 'left', 600);
      txt(String(sim.stats[0][r[1]]), x + w - 120 * U, yy, 14 * U, '#ffd23f'); txt(String(sim.stats[1][r[1]]), x + w - 46 * U, yy, 14 * U, '#ffd23f');
    });
    txt('Pha dài nhất: ' + sim.longest + ' chạm (kỷ lục của bạn: ' + store.rec.rally + ')', W / 2, y + h - 18 * U, 11.5 * U, '#ffffff', 'center', 600);
    ctx.globalAlpha = 1;
  }
  function renderOverButtons() {
    ui.innerHTML = '<div class="over-actions"><button class="primary" data-a="again">Đấu lại</button><button data-a="menu">Màn chính</button></div>';
    ui.className = 'over';
    ui.onclick = function (e) { var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (a === 'again') startMatch(); else if (a === 'menu') toMenu(); };
  }

  // ---------- màn chính (HTML) ----------
  function hideUI() { ui.innerHTML = ''; ui.className = 'hidden'; ui.onclick = null; }
  function charCard(C, i, sel, who) {
    var hex = function (n) { return '#' + ('000000' + n.toString(16)).slice(-6); };
    return '<button class="char' + (sel ? ' on' : '') + '" data-' + who + '="' + i + '" aria-pressed="' + sel + '">' +
      '<span class="face" style="--shirt:' + hex(C.shirt) + '"><img src="img/char-' + i + '.webp" alt="" width="64" height="64"></span>' +
      '<span class="cn">' + C.name + '</span><span class="cs">' + C.sub + '</span></button>';
  }
  function seg(key, opts) {
    return '<div class="seg" role="group">' + opts.map(function (o) { var on = String(store.opt[key]) === String(o[0]); return '<button data-set="' + key + '" data-v="' + o[0] + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + o[1] + '</button>'; }).join('') + '</div>';
  }
  function toMenu() {
    game.scene = 'menu'; game.sim = null; game.snap = true; game.paused = false; game.banner = null; game.quip = null;
    G3.setChars(store.opt.me, store.opt.cpu);
    var o = store.opt, r = store.rec;
    ui.className = 'menu';
    ui.innerHTML =
      '<div class="card">' +
      '<div class="head"><h2><img src="img/emblem.webp" alt="" width="58" height="58">PICKLEBALL <span>3D</span></h2><p class="sub">Kèo đấu 1-1 với máy ngay trên trình duyệt. Giao bóng chéo sân, chờ bóng nảy, bỏ nhỏ vào bếp và đập khi bóng bổng.</p></div>' +
      '<div class="block"><div class="lbl">Bạn chơi nhân vật</div><div class="chars">' + G3.CHARS.map(function (C, i) { return charCard(C, i, i === o.me, 'me'); }).join('') + '</div></div>' +
      '<div class="block"><div class="lbl">Đối thủ (máy)</div><div class="chars small">' + G3.CHARS.map(function (C, i) { return charCard(C, i, i === o.cpu, 'cpu'); }).join('') + '</div></div>' +
      '<div class="opts">' +
      '<div class="set"><span>Máy chơi mức</span>' + seg('diff', [['easy', 'Dễ'], ['normal', 'Vừa'], ['hard', 'Khó']]) + '</div>' +
      '<div class="set"><span>Thể thức</span>' + seg('games', [[1, '1 ván tới 11'], [3, '3 ván thắng 2']]) + '</div>' +
      '<div class="set"><span>Cách tính điểm</span>' + seg('scoring', [['rally', 'Pha nào cũng tính'], ['sideout', 'Chỉ bên giao ghi điểm']]) + '</div>' +
      '<div class="set"><span>Tự chạy tới bóng</span>' + seg('assist', [[true, 'Bật (dễ làm quen)'], [false, 'Tắt (tự chạy WASD)']]) + '</div>' +
      '</div>' +
      '<div class="row"><button class="primary big" data-a="go">Vào sân</button></div>' +
      '<p class="keys">Chuột trái đánh • chuột phải bỏ nhỏ • Space lốp • rê chuột chọn chỗ bóng rơi • WASD chạy • Esc tạm dừng</p>' +
      '<p class="rec">Đã thắng máy: Dễ ' + (r.easy || 0) + ' • Vừa ' + (r.normal || 0) + ' • Khó ' + (r.hard || 0) + ' &nbsp;|&nbsp; Pha dài nhất: ' + (r.rally || 0) + ' chạm</p>' +
      '<p class="note">Fan game làm cho vui, không liên kết với cá nhân hay công ty nào. Nhân vật là hình vẽ chibi chung chung.</p>' +
      '</div>';
    ui.onclick = function (e) {
      var el = e.target.closest ? e.target.closest('button') : e.target; if (!el) return; audio(); SFX.tick();
      var a = el.getAttribute('data-a'), sk = el.getAttribute('data-set'), cm = el.getAttribute('data-me'), cc = el.getAttribute('data-cpu');
      if (a === 'go') { startMatch(); return; }
      if (sk) { var v = el.getAttribute('data-v'); o[sk] = sk === 'games' ? +v : sk === 'assist' ? v === 'true' : v; }
      if (cm !== null) { o.me = +cm; if (o.cpu === o.me) o.cpu = (o.me + 1) % G3.CHARS.length; }
      if (cc !== null) { o.cpu = +cc; if (o.cpu === o.me) o.me = (o.cpu + 1) % G3.CHARS.length; }
      save(); toMenu();
    };
  }

  function render(dt) {
    buttons = [];
    var sim = game.scene === 'menu' ? game.demo : game.sim;
    var playing = game.scene === 'play' && !game.paused;
    var aim = null;
    if (playing) { var hk = sim.hint(game.me); if (hk !== 'wait' && hk !== 'away' && hk !== 'out') aim = aimWorld(); }
    G3.draw(sim, { me: game.scene === 'menu' ? -1 : game.me, shake: game.shake, hype: game.hype, snap: game.snap, aim: aim, over: game.scene === 'over' }, dt, game.t);
    cv.style.cursor = playing ? 'crosshair' : 'default'; game.snap = false;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
    if (game.scene === 'play') drawPlay(sim);
    else if (game.scene === 'over') { drawOver(sim); }
  }

  // ---------- vòng lặp ----------
  var DT = 1 / 60, last = 0;
  function frame(now) {
    var clk = window.GAME_CLOCK ? window.GAME_CLOCK.now() * 1000 : now;
    if (!last) last = clk;
    G3.pace((clk - last) / 1000); var d = Math.min(0.1, (clk - last) / 1000); last = clk;
    var n = Math.ceil(d / DT - 1e-6); if (n > 0) { var hh = d / n; for (var i = 0; i < n; i++) update(hh); }
    render(d);
    requestAnimationFrame(frame);
  }
  var pend = 0; game.step = function (n, draw) { n = n || 1; for (var i = 0; i < n; i++) update(DT); pend += n * DT; if (draw !== false) { render(Math.min(pend, 0.25)); pend = 0; } };
  game.store = store;

  toMenu();
  // màn chờ: tắt khi nhân vật 3D đã tải (tối đa 6 giây, lỗi tải vẫn chơi bằng người dựng khối)
  (function () {
    var el = document.getElementById('load'), t0 = Date.now();
    if (!el) return;
    if (MANUAL) { el.remove(); return; }
    (function chk() {
      if (G3.ready() || Date.now() - t0 > 6000) { el.classList.add('gone'); setTimeout(function () { el.remove(); }, 600); }
      else setTimeout(chk, 120);
    })();
  })();
  if (Q.get('scene') === 'play') startMatch();
  if (!MANUAL) requestAnimationFrame(frame); else render(DT);
})();
