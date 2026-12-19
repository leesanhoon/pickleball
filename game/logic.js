// Pickleball 3D — luật & mô phỏng đánh đơn 1-1 (không đụng DOM, chạy được trong node).
// Toạ độ (mét, sân thật): x ngang sân (-3.05..3.05), z dọc sân, lưới ở z=0, y hướng lên.
// Đội 0 (người chơi) ở z>0, đội 1 (máy) ở z<0.
// Luật đã làm: giao bóng thấp tay chéo sân, luật 2 lần nảy, vùng bếp (kitchen) cấm đánh vô-lê,
// chỉ bên giao được điểm (side-out) hoặc tính điểm mỗi pha, ván tới 11 cách 2.
(function (root) {
  'use strict';
  var TUNE = root.TUNE || {};
  function tv(k, d) { return TUNE[k] ? TUNE[k].value : d; }
  function RNG(seed) {
    var s = (seed >>> 0) || 1;
    return function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  }
  var CX = 3.05, CZ = 6.705, KZ = 2.13, POST = 3.35, R = 0.037, PDT = 1 / 60;
  // Mức máy: tốc độ chạy, phản xạ, độ chuẩn cú đánh, cách đánh
  var DIFF = {
    easy:   { speed: 4.0, react: 0.32,  q: 0.4,  qVar: 0.25, margin: 0.95, dropP: 0.12, dinkP: 0.45, leaveP: 0.4,  approach: 0.25, kitchenFault: 0.08, reach: 0.95, lobP: 0.04, speedUp: 0.25 },
    normal: { speed: 4.9, react: 0.2,  q: 0.6,  qVar: 0.2,  margin: 0.65, dropP: 0.4,  dinkP: 0.7,  leaveP: 0.75, approach: 0.7,  kitchenFault: 0.02, reach: 1.05, lobP: 0.07, speedUp: 0.35 },
    hard:   { speed: 5.0, react: 0.17, q: 0.66, qVar: 0.14, margin: 0.42, dropP: 0.6,  dinkP: 0.85, leaveP: 0.93, approach: 0.95, kitchenFault: 0,    reach: 1.12, lobP: 0.08, speedUp: 0.45 }
  };
  var REASON = {
    out: 'Bóng ra ngoài', net: 'Bóng không qua lưới', double: 'Không đỡ kịp',
    kitchen: 'Lỗi vùng bếp: đánh vô-lê khi đứng trong bếp', bounce: 'Lỗi 2 lần nảy: phải để bóng nảy',
    servefault: 'Giao bóng hỏng'
  };
  function sgn(team) { return team === 0 ? 1 : -1; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function netH(x) { var k = Math.min(1, Math.abs(x) / POST); return 0.864 + 0.05 * k * k; }

  // opts: { diff, scoring: 'sideout'|'rally', games: 1|3, seed, humans: [team...], assist }
  function Sim(opts) {
    opts = opts || {};
    this.diff = DIFF[opts.diff] ? opts.diff : 'normal';
    this.D = DIFF[this.diff];
    this.scoring = opts.scoring === 'sideout' ? 'sideout' : 'rally';
    this.bestOf = opts.games === 3 ? 3 : 1;
    this.target = 11;
    this.rng = RNG(opts.seed || 12345);
    this.g = tv('gravity', 9.8);
    this.assist = opts.assist !== false;
    this.t = 0; this.events = [];
    this.score = [0, 0]; this.games = [0, 0]; this.gameNo = 0; this.gameScores = [];
    this.players = [0, 1].map(function (team) {
      return { team: team, x: 0, z: sgn(team) * CZ, y: 0, vx: 0, vz: 0, face: team === 0 ? 0 : Math.PI, run: 0,
        act: '', actT: 9, side: 1, human: false, buf: 0, bufKind: '', aim: null, prevD: 9, plan: null, planFor: -1,
        atNet: false, leave: false, kfault: false, lastShot: '' };
    });
    var hs = opts.humans || [0];
    this.players.forEach(function (p) { p.human = hs.indexOf(p.team) >= 0; });
    this.ball = { x: 0, y: 1, z: 6, vx: 0, vy: 0, vz: 0, held: true, bounces: 0, spin: 0, smash: false };
    this.serveTeam = 0; this.hitNo = 0; this.lastTeam = -1; this.lastKind = ''; this.lastHitT = 0;
    this.status = 'play'; this.winner = -1; this.meter = 0; this.phase = 'serve'; this.phaseT = 0;
    this.lastPoint = null; this.dead = 0; this.longest = 0; this.gameOver = -1; this.matchDone = false;
    this.stats = [0, 1].map(function () { return { winners: 0, errors: 0, dinks: 0, smashes: 0, aces: 0, kitchen: 0, points: 0 }; });
    this.setupServe();
  }
  var P = Sim.prototype;
  P.ev = function (o) { o.t = this.t; this.events.push(o); };
  P.gauss = function () { var u = this.rng() || 1e-9, v = this.rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * v); };
  P.server = function () { return this.players[this.serveTeam]; };
  P.other = function (p) { return this.players[1 - p.team]; };
  // bên giao đứng ô phải khi điểm của mình chẵn (ô phải của đội 0 là x>0, của đội 1 là x<0)
  P.serveSide = function () {
    var s = this.score[this.serveTeam];
    return (s % 2 === 0 ? 1 : -1) * sgn(this.serveTeam);
  };
  P.inBox = function (x, z) {
    // ô nhận giao: chéo sân, ngoài vùng bếp (chạm vạch bếp = hỏng), vạch biên/cuối tính trong
    var rs = -this.serveSide(), zs = -sgn(this.serveTeam);
    return x * rs >= -0.001 && Math.abs(x) <= CX + R && z * zs > KZ && Math.abs(z) <= CZ + R;
  };
  P.inCourt = function (x, z) { return Math.abs(x) <= CX + R && Math.abs(z) <= CZ + R; };
  P.legalLanding = function (x, z, hitNo) { return (hitNo === 1) ? this.inBox(x, z) : this.inCourt(x, z); };

  P.setupServe = function () {
    var s = this.server(), r = this.other(s), side = this.serveSide();
    s.x = side * 1.45; s.z = sgn(s.team) * (CZ + 0.35);
    r.x = -side * 1.5; r.z = sgn(r.team) * (CZ + 0.15);
    this.players.forEach(function (p) { p.vx = p.vz = 0; p.face = p.team === 0 ? 0 : Math.PI; p.act = ''; p.actT = 9; p.buf = 0; p.plan = null; p.planFor = -1; p.atNet = false; p.leave = false; p.lastShot = ''; p.y = 0; });
    var b = this.ball; b.held = true; b.bounces = 0; b.vx = b.vy = b.vz = 0; b.smash = false;
    b.x = s.x + 0.35 * sgn(s.team); b.y = 0.7; b.z = s.z - 0.25 * sgn(s.team);
    this.hitNo = 0; this.lastTeam = -1; this.lastKind = ''; this.phase = 'serve'; this.phaseT = 0; this.meter = 0;
    s.act = 'hold'; s.actT = 0;
  };

  // ---------- quỹ đạo ----------
  // trả về {vx,vy,vz}: 'speed' = bay thẳng theo tốc độ, 'apex' = vồng tới độ cao đỉnh param; luôn qua lưới với khoảng hở clr
  P.solve = function (x0, y0, z0, tx, tz, mode, param, clr) {
    var g = this.g, dx = tx - x0, dz = tz - z0, dh = Math.hypot(dx, dz) || 0.01, v = null, i;
    function check(vx, vy, vz) {
      if ((z0 > 0) === (tz > 0) || Math.abs(vz) < 1e-6) return true;
      var tn = -z0 / vz; if (tn < 0) return true;
      var xn = x0 + vx * tn, yn = y0 + vy * tn - 0.5 * g * tn * tn;
      return yn >= netH(xn) + R + clr;
    }
    if (mode === 'speed') {
      var T = dh / param;
      for (i = 0; i < 30; i++) {
        var vy = (R - y0 + 0.5 * g * T * T) / T; v = { vx: dx / T, vy: vy, vz: dz / T };
        if (check(v.vx, v.vy, v.vz)) break; T *= 1.06;
      }
    } else {
      var H = Math.max(param, y0 + 0.05);
      for (i = 0; i < 40; i++) {
        var vy2 = Math.sqrt(2 * g * (H - y0)), T2 = vy2 / g + Math.sqrt(2 * Math.max(0.01, H - R) / g);
        v = { vx: dx / T2, vy: vy2, vz: dz / T2 };
        if (check(v.vx, v.vy, v.vz)) break; H += 0.08;
      }
    }
    return v;
  };
  // bay thử từ trạng thái bóng hiện tại: mẫu mỗi 1/60 s {t,x,y,z,b(số lần nảy)}
  P.predict = function (maxT) {
    var b = this.ball, x = b.x, y = b.y, z = b.z, vx = b.vx, vy = b.vy, vz = b.vz, n = 0, g = this.g, e = tv('bounce', 0.62), out = [], t = 0;
    for (var i = 0; i < maxT / PDT; i++) {
      var pz = z; x += vx * PDT; z += vz * PDT; y += vy * PDT - 0.5 * g * PDT * PDT; vy -= g * PDT; t += PDT;
      if ((pz > 0) !== (z > 0) && n === 0) { var k = pz / (pz - z), yn = y; if (yn < netH(x) + R) { out.net = true; break; } }
      if (y <= R && vy < 0) { y = R; vy = -vy * e; vx *= 0.82; vz *= 0.82; n++; }
      out.push({ t: t, x: x, y: y, z: z, b: n });
      if (n >= 2) break;
    }
    return out;
  };

  // ---------- chọn chỗ đỡ ----------
  // tìm điểm chạm hợp lệ cho người p (sau khi bóng nảy, hoặc vô-lê ngoài vùng bếp nếu được phép)
  P.planFor = function (p) {
    var pr = this.predict(3.2), side = sgn(p.team), must = this.hitNo <= 2, b1 = -1, b2 = pr.length, i;
    if (pr.net) return null;
    for (i = 0; i < pr.length; i++) { if (pr[i].b >= 1 && b1 < 0) b1 = i; if (pr[i].b >= 2) { b2 = i; break; } }
    if (b1 < 0) return null;
    var bp = pr[b1]; if (bp.z * side < 0) return null;
    var out = !this.legalLanding(bp.x, bp.z, this.hitNo);
    var speed = p.human ? tv('runSpeed', 5) : this.D.speed, lag = p.human ? 0.08 : 0.05;
    var nearNet = Math.abs(p.z) < 3.6, best = null, bestC = 1e9, fall = null, fallC = 1e9, s, need, c;
    if (!must && nearNet) {
      for (i = 0; i < b1; i++) {
        s = pr[i]; if (s.z * side < KZ + 0.25 || s.y < 0.45 || s.y > 1.7) continue;
        need = Math.hypot(s.x - p.x, s.z - p.z) / speed + lag; c = Math.hypot(s.x - p.x, s.z - p.z);
        if (need <= s.t && c < bestC) { best = { s: s, volley: true }; bestC = c; }
      }
    }
    if (!best) {
      for (i = b1 + 1; i < b2; i++) {
        s = pr[i]; if (s.y < 0.3 || s.y > 1.3) continue;
        need = Math.hypot(s.x - p.x, s.z - p.z) / speed + lag;
        var slack = s.t - need;
        c = Math.hypot(s.x - p.x, s.z - p.z) * 0.35 + Math.abs(s.y - 0.85) * 1.6 + (s.z * side > CZ + 2 ? 2 : 0) - Math.min(0.35, slack) * 2.5;
        if (slack >= 0.04) { if (c < bestC) { best = { s: s, volley: false }; bestC = c; } }
        else if (need - s.t < fallC) { fall = { s: s, volley: false }; fallC = need - s.t; }
      }
    }
    best = best || fall; if (!best) return null;
    return { x: best.s.x, y: best.s.y, z: best.s.z, t: this.t + best.s.t, volley: best.volley, bx: bp.x, bz: bp.z, out: out, hitNo: this.hitNo };
  };

  // ---------- đánh bóng ----------
  // kind: drive (đánh thường) | dink (bỏ nhỏ vào bếp) | lob (lốp sâu) | smash | serve
  P.strike = function (p, kind, aim, q) {
    var b = this.ball, os = -sgn(p.team), legal = true, reason = '';
    if (!b.held && b.bounces === 0) {
      if (this.hitNo <= 2) { legal = false; reason = 'bounce'; }
      else if (Math.abs(p.z) < KZ) { legal = false; reason = 'kitchen'; }
    }
    if (kind === 'drive' && b.y > 1.45 && Math.abs(p.z) < 5.2 && !b.held) kind = 'smash';
    var ax = aim ? aim.x : 0, az = aim ? Math.abs(aim.z) : 4.5, m = p.human ? 0.25 : this.D.margin, v;
    var x0 = b.x, y0 = Math.max(b.y, 0.15), z0 = b.z, dist;
    if (kind === 'serve') {
      // giao thấp tay: từ hông, vồng chéo sân
      ax = clamp(ax, 0.2, CX - 0.15) * -this.serveSide();
      az = clamp(az, KZ + 0.5, CZ + 1.6);
      dist = Math.hypot(ax - x0, az * os - z0);
      v = this.solve(x0, y0, z0, ax, az * os, 'apex', 1.55 + dist * 0.045, 0.12);
    } else if (kind === 'dink') {
      ax = clamp(ax, -CX + m * 0.6, CX - m * 0.6); az = clamp(az, 0.7, KZ - 0.2);
      dist = Math.hypot(ax - x0, az * os - z0);
      v = this.solve(x0, y0, z0, ax, az * os, 'apex', Math.max(y0 + 0.12, 1.1 + dist * 0.045), p.human ? 0.08 : 0.16);
    } else if (kind === 'lob') {
      ax = clamp(ax, -CX + m, CX - m); az = clamp(az, CZ - 1.9, CZ - 0.25 - m * 0.4);
      v = this.solve(x0, y0, z0, ax, az * os, 'apex', 5.2 + (Math.abs(z0) < 3 ? 0.4 : 0), 0.3);
    } else if (kind === 'smash') {
      ax = clamp(ax, -CX + m * 0.7, CX - m * 0.7); az = clamp(az, KZ + 0.3, CZ - 0.4 - m * 0.4);
      v = this.solve(x0, y0, z0, ax, az * os, 'speed', tv('smashSpeed', 18) * (0.85 + 0.15 * q), 0.03);
    } else {
      kind = 'drive';
      ax = clamp(ax, -CX + m, CX - m); az = clamp(az, KZ + 0.6, CZ - 0.25 - m * 0.5);
      var sp = tv('driveSpeed', 11.5) * (0.85 + 0.2 * q) * (y0 < 0.5 ? 0.82 : 1) * (Math.abs(z0) > 5 ? 0.92 : 1);
      v = this.solve(x0, y0, z0, ax, az * os, 'speed', sp, 0.1 + (1 - q) * 0.12);
    }
    // sai số theo chất lượng cú đánh
    var e = 1 - clamp(q, 0, 1), k = kind === 'dink' ? 0.75 : kind === 'smash' ? 1.15 : kind === 'serve' ? 0.6 : 1;
    var sf = 1 + this.gauss() * 0.075 * e * k, yaw = this.gauss() * 0.1 * e * k, h = Math.hypot(v.vx, v.vz) * sf, a = Math.atan2(v.vx, v.vz) + yaw;
    b.vx = Math.sin(a) * h; b.vz = Math.cos(a) * h; b.vy = v.vy + this.gauss() * 0.55 * e * k;
    b.held = false; b.bounces = 0; b.smash = kind === 'smash';
    this.hitNo++; this.lastTeam = p.team; this.lastKind = kind; this.lastHitT = this.t; this.longest = Math.max(this.longest, this.hitNo);
    p.act = kind; p.actT = 0; p.lastShot = kind; p.buf = 0; p.plan = null;
    p.side = ((b.x - p.x) * sgn(p.team) >= 0) ? 1 : -1;
    var o = this.other(p); o.plan = null; o.planFor = -1; o.leave = false; o.buf = 0;
    if (kind === 'dink') this.stats[p.team].dinks++;
    if (kind === 'smash') this.stats[p.team].smashes++;
    this.ev({ type: 'hit', team: p.team, kind: kind, q: q, x: b.x, y: b.y, z: b.z, human: p.human, volley: !legal ? false : (this.hitNo > 1 && b.bounces === 0 && !!this._volley) });
    if (!legal) { if (reason === 'kitchen') this.stats[p.team].kitchen++; this.endRally(1 - p.team, reason); }
  };

  // ---------- điểm số ----------
  P.endRally = function (winner, reason) {
    if (this.phase !== 'rally' && this.phase !== 'serve') return;
    var loser = 1 - winner, scored = false, sideout = false;
    if (reason === 'double') { this.stats[winner].winners++; if (this.hitNo === 1) this.stats[winner].aces++; }
    else this.stats[loser].errors++;
    if (this.scoring === 'rally') { this.score[winner]++; scored = true; sideout = winner !== this.serveTeam; this.serveTeam = winner; }
    else if (winner === this.serveTeam) { this.score[winner]++; scored = true; }
    else { sideout = true; this.serveTeam = winner; }
    if (scored) this.stats[winner].points++;
    this.phase = 'dead'; this.phaseT = 0;
    this.lastPoint = { winner: winner, reason: reason, scored: scored, sideout: sideout };
    this.ev({ type: 'point', winner: winner, reason: reason, text: REASON[reason] || '', scored: scored, sideout: sideout, score: this.score.slice(), x: this.ball.x, z: this.ball.z });
    var w = this.score[0] >= this.target && this.score[0] - this.score[1] >= 2 ? 0 : this.score[1] >= this.target && this.score[1] - this.score[0] >= 2 ? 1 : -1;
    if (w >= 0) {
      this.games[w]++; this.gameScores.push(this.score.slice());
      var need = (this.bestOf + 1) / 2, match = this.games[w] >= need;
      this.ev({ type: 'game', winner: w, games: this.games.slice(), match: match });
      this.gameOver = w; if (match) { this.winner = w; this.matchDone = true; }
    }
  };
  P.nextAfterDead = function () {
    if (this.matchDone) { this.status = 'over'; this.phase = 'over'; this.ev({ type: 'match', winner: this.winner }); return; }
    if (this.gameOver >= 0 && this.gameOver !== undefined) {
      this.serveTeam = 1 - this.gameOver; this.score = [0, 0]; this.gameNo++; this.gameOver = -1;
    }
    this.setupServe(); this.ev({ type: 'serveReady', team: this.serveTeam });
  };

  // ---------- gợi ý cho người chơi ----------
  P.mustBounce = function () { return !this.ball.held && this.hitNo <= 2 && this.ball.bounces === 0; };
  P.hint = function (team) {
    var p = this.players[team];
    if (this.phase === 'serve') return this.serveTeam === team ? 'serve' : 'wait';
    if (this.phase !== 'rally') return '';
    if (this.lastTeam === team) return 'away';
    if (p.plan && p.plan.out) return 'out';
    if (this.mustBounce()) return 'bounce';
    if (this.ball.bounces === 0 && Math.abs(p.z) < KZ) return 'kitchen';
    if (this.ball.y > 1.5 && Math.abs(p.z) < 5 && Math.hypot(this.ball.x - p.x, this.ball.z - p.z) < 3) return 'smash';
    return 'hit';
  };
  P.readyPos = function (p) {
    var side = sgn(p.team), b = this.ball, deep = CZ - 0.5;
    // bên giao phải đứng cuối sân chờ bóng trả về nảy; sau đó lên vạch bếp nếu đang chơi ở lưới
    var z = p.atNet ? KZ + 0.35 : deep;
    if (this.serveTeam === p.team && this.hitNo < 3) z = deep;
    return { x: clamp(b.x * 0.45, -1.8, 1.8), z: z * side };
  };

  // ---------- máy chơi ----------
  P.cpu = function (p) {
    var D = this.D, inp = { mx: 0, mz: 0, act: null, aim: null }, b = this.ball, o = this.other(p), self = this;
    function go(x, z, slow) { var dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > 0.06) { var s = Math.min(1, d / (slow || 0.35)); inp.mx = dx / d * s; inp.mz = dz / d * s; } }
    if (this.phase === 'serve') {
      if (this.serveTeam === p.team && this.phaseT > 1.25) {
        inp.act = 'serve';
        inp.aim = { x: 0.5 + this.rng() * (CX - 0.5 - D.margin * 0.6), z: KZ + 2.2 + this.rng() * (CZ - KZ - 2.6 - D.margin * 0.3) };
      }
      return inp;
    }
    if (this.phase !== 'rally') return inp;
    var incoming = this.lastTeam !== p.team && this.lastTeam >= 0;
    if (incoming) {
      if (p.planFor !== this.hitNo && this.t - this.lastHitT >= D.react) {
        p.plan = this.planFor(p); p.planFor = this.hitNo;
        p.leave = !!(p.plan && p.plan.out && this.rng() < D.leaveP);
        p.kfault = this.rng() < D.kitchenFault; p.cpuKind = null;
      }
      var pl = p.plan;
      if (pl && !p.leave) {
        go(pl.x - Math.sign(b.vx || 1) * 0.05, pl.z + sgn(p.team) * 0.18);
        if (this.t >= pl.t - 0.16) { if (!p.cpuKind) { p.cpuKind = this.cpuShot(p); p.cpuAimV = this.cpuAim(p, p.cpuKind); } inp.act = p.cpuKind; inp.aim = p.cpuAimV; }
      } else if (!pl) go(p.x, p.z);
    } else {
      var rp = this.readyPos(p); go(rp.x, rp.z, 0.4);
    }
    return inp;
  };
  P.cpuShot = function (p) {
    var D = this.D, b = this.ball, o = this.other(p), r = this.rng(), oAtNet = Math.abs(o.z) < 3.8, pl = p.plan, h = pl ? pl.y : b.y;
    if (h > 1.45 && Math.abs(p.z) < 5.2) return 'drive'; // thành đập
    if (Math.abs(p.z) < 3.4) {
      if (h < netH(0) + 0.15 && r < D.dinkP) return 'dink';
      return r < D.speedUp + 0.4 ? 'drive' : 'dink';
    }
    if (oAtNet) { if (r < D.dropP) return 'dink'; if (r < D.dropP + D.lobP) return 'lob'; return 'drive'; }
    if (this.hitNo === 1 && r < 0.6) return 'drive';
    return r < D.dropP * 0.6 ? 'dink' : r < D.dropP * 0.6 + D.lobP * 0.5 ? 'lob' : 'drive';
  };
  P.cpuAim = function (p, kind) {
    var o = this.other(p), r = this.rng(), D = this.D;
    // đánh về phía xa người chơi; thỉnh thoảng nhắm thẳng người
    var x = r < 0.22 ? o.x : -Math.sign(o.x || (this.rng() - 0.5)) * (0.8 + this.rng() * (CX - 0.8 - D.margin));
    var z = kind === 'dink' ? 0.9 + this.rng() * 1.0 : kind === 'lob' ? CZ - 1.2 : Math.abs(o.z) < 3.8 ? 3 + this.rng() * 2.5 : CZ - 1 - this.rng() * 2;
    return { x: x, z: z };
  };

  // ---------- vòng mô phỏng ----------
  // inputs[team] = { mx, mz (hướng thế giới -1..1), act: 'drive'|'dink'|'lob'|'serve'|null, aim: {x,z} }
  P.step = function (dt, inputs) {
    if (this.status === 'over') { this.t += dt; this.stepBall(dt, true); this.players.forEach(function (p) { p.actT += dt; }); return; }
    inputs = inputs || {};
    this.t += dt; this.phaseT += dt;
    var self = this, b = this.ball;
    var inp = this.players.map(function (p) { return p.human ? (inputs[p.team] || {}) : self.cpu(p); });
    this.meter = (this.phaseT * 2 / tv('meterPeriod', 1.4)) % 2; if (this.meter > 1) this.meter = 2 - this.meter;
    if (this.phase === 'dead') {
      this.stepBall(dt, true); this.movePlayers(dt, [{}, {}], true);
      if (this.phaseT > tv('deadTime', 1.9) + (this.gameOver >= 0 ? 1.2 : 0)) this.nextAfterDead();
      return;
    }
    if (this.phase === 'serve') {
      var s = this.server(), si = inp[s.team];
      this.players.forEach(function (p) { p.actT += dt; });
      if (si.act && this.phaseT > 0.5) {
        var m = s.human ? this.meter : 0.7, q, aim = si.aim || { x: 1.5, z: 4.5 };
        if (s.human) {
          // thanh lực: xanh 0.6..0.82 chuẩn; thấp quá -> ngắn (vào bếp/lưới), cao quá -> dài
          var dz = m < 0.6 ? -(0.6 - m) * 8.5 : m > 0.82 ? (m - 0.82) * 11 : 0;
          aim = { x: Math.abs(aim.x), z: Math.abs(aim.z) + dz }; q = m >= 0.6 && m <= 0.82 ? 0.92 : 0.7;
          if (aim.z < KZ + 0.5 && dz < 0) { // cố ý cho ngắn: bỏ kẹp để bóng có thể rơi vào bếp
            this._short = aim.z;
          } else this._short = null;
          this.ev({ type: 'serveMeter', m: m, quality: dz < 0 ? 'short' : dz > 0 ? 'long' : 'good' });
        } else q = clamp(this.D.q + 0.15 + (this.rng() - 0.5) * this.D.qVar, 0.2, 0.98);
        var b0 = this.ball; b0.x = s.x + 0.3 * sgn(s.team) * (s.x > 0 ? -1 : 1) * 0; b0.y = 0.55; b0.z = s.z - 0.35 * sgn(s.team);
        this.phase = 'rally'; this.phaseT = 0;
        this.strikeServe(s, aim, q);
      }
      return;
    }
    // rally
    this.movePlayers(dt, inp, false);
    this.stepBall(dt, false);
    if (this.phase !== 'rally') return;
    // kế hoạch đỡ của người chơi (để vẽ vòng chỉ chỗ và chạy hỗ trợ)
    this.players.forEach(function (p) {
      if (p.human && self.lastTeam !== p.team && self.lastTeam >= 0 && p.planFor !== self.hitNo) { p.plan = self.planFor(p); p.planFor = self.hitNo; }
    });
    for (var i = 0; i < 2; i++) this.tryHit(this.players[i], inp[i], dt);
  };
  P.strikeServe = function (s, aim, q) {
    if (this._short != null) {
      // giao ngắn: tự giải quỹ đạo tới điểm ngắn (có thể rơi vào bếp hoặc không qua lưới)
      var b = this.ball, os = -sgn(s.team), ax = clamp(Math.abs(aim.x), 0.2, CX - 0.15) * -this.serveSide(), az = Math.max(-0.6, this._short);
      var v = this.solve(b.x, b.y, b.z, ax, az * os, 'apex', 1.25 + Math.max(0, az) * 0.08, az > 0.3 ? -0.05 : -0.3);
      b.vx = v.vx; b.vy = v.vy; b.vz = v.vz; b.held = false; b.bounces = 0; b.smash = false;
      this.hitNo = 1; this.lastTeam = s.team; this.lastKind = 'serve'; this.lastHitT = this.t; s.act = 'serve'; s.actT = 0; s.lastShot = 'serve';
      this.ev({ type: 'hit', team: s.team, kind: 'serve', q: q, x: b.x, y: b.y, z: b.z, human: s.human });
      this._short = null; return;
    }
    this.strike(s, 'serve', aim, q);
  };
  P.movePlayers = function (dt, inp, idle) {
    var self = this, b = this.ball;
    this.players.forEach(function (p, i) {
      var c = inp[i] || {}, mx = c.mx || 0, mz = c.mz || 0, speed = p.human ? tv('runSpeed', 5) : self.D.speed;
      if (p.human && !idle && self.assist && !mx && !mz && self.phase === 'rally') {
        var tgt = null;
        if (self.lastTeam !== p.team && p.plan && !p.plan.out) tgt = { x: p.plan.x, z: p.plan.z + sgn(p.team) * 0.18 };
        else if (self.lastTeam === p.team) { p.atNet = p.atNet || p.lastShot === 'dink' || (self.hitNo === 2); tgt = self.readyPos(p); }
        if (tgt) { var dx = tgt.x - p.x, dz = tgt.z - p.z, d = Math.hypot(dx, dz); if (d > 0.08) { var s = Math.min(1, d / 0.4); mx = dx / d * s; mz = dz / d * s; } }
      }
      var l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
      var tvx = mx * speed, tvz = mz * speed, acc = 30 * dt;
      p.vx += clamp(tvx - p.vx, -acc, acc); p.vz += clamp(tvz - p.vz, -acc, acc);
      p.x += p.vx * dt; p.z += p.vz * dt;
      var side = sgn(p.team);
      p.x = clamp(p.x, -5.2, 5.2); p.z = side * clamp(p.z * side, 0.25, 10);
      p.run = Math.hypot(p.vx, p.vz);
      p.actT += dt;
      // nhìn về phía lưới, nghiêng theo bóng
      var want = p.team === 0 ? 0 : Math.PI;
      if (!b.held) want += clamp((b.x - p.x) * 0.12, -0.5, 0.5) * (p.team === 0 ? -1 : 1);
      p.face = want;
      // CPU lên lưới sau cú trả giao / bỏ nhỏ
      if (!p.human && self.lastTeam === p.team && !p.atNet) {
        if ((self.hitNo === 2 || p.lastShot === 'dink') && self.rng() < self.D.approach * dt * 3) p.atNet = true;
      }
      if (!p.human && p.atNet && p.plan && Math.abs(p.plan.z) > 4.8) p.atNet = false;
      if (p.human && p.atNet && Math.abs(p.z) > 5.2 && (mx || mz)) p.atNet = false;
    });
  };
  P.stepBall = function (dt, idle) {
    var b = this.ball; if (b.held) return;
    var g = this.g, e = tv('bounce', 0.62), pz = b.z;
    b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt - 0.5 * g * dt * dt; b.vy -= g * dt;
    b.spin += dt * Math.hypot(b.vx, b.vz) * 4;
    // qua lưới
    if ((pz > 0) !== (b.z > 0) && Math.abs(b.x) < POST + 0.1) {
      if (b.y < netH(b.x) + R && b.bounces === 0) {
        b.z = pz > 0 ? 0.05 : -0.05; b.vz *= -0.18; b.vx *= 0.3; b.vy = Math.min(b.vy, 0) * 0.3;
        this.ev({ type: 'net', x: b.x, y: b.y });
        if (!idle && this.phase === 'rally') this.endRally(1 - this.lastTeam, 'net');
        return;
      }
    }
    if (b.y <= R && b.vy < 0) {
      b.y = R; b.vy = -b.vy * e; b.vx *= 0.82; b.vz *= 0.82;
      if (Math.abs(b.vy) < 0.4) b.vy = 0;
      b.bounces++;
      this.ev({ type: 'bounce', x: b.x, z: b.z, n: b.bounces });
      if (idle || this.phase !== 'rally') return;
      var sideTeam = b.z > 0 ? 0 : 1;
      if (b.bounces === 1) {
        if (sideTeam === this.lastTeam) this.endRally(1 - this.lastTeam, 'net');
        else if (!this.legalLanding(b.x, b.z, this.hitNo)) this.endRally(1 - this.lastTeam, this.hitNo === 1 ? 'servefault' : 'out');
      } else if (b.bounces === 2) this.endRally(this.lastTeam, 'double');
    }
    if (b.y < -1 || Math.abs(b.z) > 30) { b.vx = b.vz = b.vy = 0; b.y = R; }
  };
  P.tryHit = function (p, c, dt) {
    var b = this.ball, reach = p.human ? tv('reach', 1.15) : this.D.reach;
    if (c && c.act && c.act !== 'serve' && p.buf <= 0) { p.buf = tv('swingWindow', 0.34); p.bufKind = c.act; p.aim = c.aim; p.prevD = 9; if (p.human) { p.act = 'ready'; p.actT = 0; } }
    else if (c && c.act && p.buf > 0) { p.bufKind = c.act; p.aim = c.aim || p.aim; }
    if (c && c.aim && p.buf > 0) p.aim = c.aim;
    if (p.buf <= 0) return;
    var d = Math.hypot(b.x - p.x, b.z - p.z);
    var canTeam = this.lastTeam !== p.team && this.lastTeam >= 0;
    var wait = this.mustBounce();
    // máy: không vô-lê trong bếp (trừ khi \"lỡ tay\")
    if (!p.human && b.bounces === 0 && Math.abs(p.z) < KZ && !p.kfault) wait = true;
    if (!wait) p.buf -= dt;
    var ok = canTeam && d <= reach && b.y > 0.05 && b.y < 2.5 && b.z * sgn(p.team) > -0.2;
    if (ok && !wait && (d > p.prevD + 1e-4 || d < 0.28 || p.buf <= dt)) {
      var spd = Math.hypot(b.vx, b.vy, b.vz), q;
      if (p.human) {
        q = 1 - Math.max(0, p.buf - 0.2) * 1.4 - 0.55 * Math.pow(d / reach, 2) - Math.max(0, spd - 12) * 0.025 - (b.y < 0.3 ? 0.25 : 0) - (b.y > 1.9 ? 0.12 : 0) - (p.bufKind === 'dink' && Math.abs(p.z) > 4.5 ? 0.12 : 0);
      } else {
        q = this.D.q + (this.rng() - 0.5) * 2 * this.D.qVar - Math.max(0, spd - 12) * 0.012 - (b.y < 0.3 ? 0.12 : 0) - Math.pow(d / reach, 2) * 0.2;
      }
      this._volley = b.bounces === 0;
      if (this._volley) this.ev({ type: 'volley', team: p.team });
      this.strike(p, p.bufKind, p.aim, clamp(q, 0.05, 1));
      return;
    }
    p.prevD = ok ? d : 9;
    if (p.buf <= 0) { p.buf = 0; if (p.human) { p.act = 'whiff'; p.actT = 0; this.ev({ type: 'whiff', team: p.team }); } }
  };

  var api = { Sim: Sim, DIFF: DIFF, REASON: REASON, CX: CX, CZ: CZ, KZ: KZ, POST: POST, R: R, netH: netH, sgn: sgn };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PB = api;
})(typeof window !== 'undefined' ? window : globalThis);
