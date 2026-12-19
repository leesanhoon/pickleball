// node tools/sim-test.js [seeds] — bot người chơi (có độ trễ, sai thời điểm) đấu máy ở 3 mức.
require('../game/config.js');
const PB = require('../game/logic.js');
const N = +(process.argv[2] || 12);
function bot(sim, skill, st) {
  const p = sim.players[0], o = sim.players[1], pl = p.plan, inp = { mx: 0, mz: 0, act: null, aim: null };
  if (sim.phase === 'serve' && sim.serveTeam === 0 && sim.phaseT > 0.8) {
    // canh thanh lực: người giỏi bấm trong vùng xanh thường hơn
    const tgt = 0.71 + (Math.random() - 0.5) * (0.5 - skill * 0.4);
    if (Math.abs(sim.meter - tgt) < 0.03) { inp.act = 'serve'; inp.aim = { x: 1 + Math.random() * 1.6, z: 4 + Math.random() * 2 }; }
    return inp;
  }
  function go(x, z) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > 0.06) { const s = Math.min(1, d / 0.35); inp.mx = dx / d * s; inp.mz = dz / d * s; } }
  if (sim.phase !== 'rally') return inp;
  if (sim.lastTeam === 0) { const rp = sim.readyPos(p); if (Math.abs(o.z) > 5 || sim.hitNo < 3) p.atNet = p.lastShot === 'dink' || (sim.hitNo === 2 && skill > 0.4); go(rp.x, rp.z); return inp; }
  if (!pl) return inp;
  if (sim.t - sim.lastHitT > 0.42 - 0.25 * skill) go(pl.x, pl.z + 0.18);
  if (pl.out && Math.random() < 0.02 + skill * 0.1) st.leave = sim.lastHitT;
  if (st.leave === sim.lastHitT) return inp;
  if (st.for !== sim.lastHitT) { st.for = sim.lastHitT; st.at = pl.t - 0.12 + (Math.random() - 0.5) * (0.36 - skill * 0.26); const r = Math.random(); st.kind = Math.abs(p.z) < 3.2 && pl.y < 1.1 ? (r < 0.6 ? 'dink' : 'drive') : (Math.abs(o.z) < 3.5 && r < 0.3 + skill * 0.3 ? 'dink' : r < 0.06 ? 'lob' : 'drive'); }
  if (sim.t >= st.at && sim.t < st.at + 0.05) {
    inp.act = st.kind;
    const x = -Math.sign(o.x || 1) * (0.6 + Math.random() * (2.2 - (1 - skill) * 0.6));
    inp.aim = { x, z: st.kind === 'dink' ? 1 + Math.random() : 3.5 + Math.random() * 2.6 };
  }
  return inp;
}
const out = {};
for (const diff of ['easy', 'normal', 'hard']) for (const skill of [0.2, 0.5, 0.85]) {
  let wins = 0, pts = [0, 0], reasons = {}, mins = 0, rallies = 0, hits = 0, longest = 0;
  for (let s = 1; s <= N; s++) {
    const sim = new PB.Sim({ diff, seed: s * 977 + 13, humans: [0], assist: false }), st = {};
    let t = 0;
    while (sim.status !== 'over' && t < 60 * 60 * 40) {
      sim.step(1 / 60, { 0: bot(sim, skill, st) }); t++;
      for (const e of sim.events) if (e.type === 'point') { { const k = e.winner + ':' + e.reason + ':' + sim.lastTeam + sim.lastKind; reasons[k] = (reasons[k] || 0) + 1; } rallies++; hits += sim.hitNo; }
      sim.events.length = 0;
    }
    if (sim.winner === 0) wins++;
    longest = Math.max(longest, sim.longest);
    mins += t / 60 / 60; pts[0] += sim.gameScores[0] ? sim.gameScores[0][0] : 0; pts[1] += sim.gameScores[0] ? sim.gameScores[0][1] : 0;
  }
  console.log(`${diff.padEnd(6)} skill ${skill}: thắng ${wins}/${N}  điểm TB ${(pts[0] / N).toFixed(1)}-${(pts[1] / N).toFixed(1)}  ${(mins / N).toFixed(1)} phút/trận  ${(hits / rallies).toFixed(1)} chạm/pha  dài nhất ${longest}`);
  console.log('   ', Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + '=' + v).join(' '));
}
