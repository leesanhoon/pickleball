// node tools/mouse-check.js <url> — chơi bằng chuột thật (pg.mouse) trong rAF: giao bóng + đánh vài pha, đếm cú đánh của người
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(process.argv[2] + '?render=cheap&manual=1&seed=3', { timeout: 90000 });
  await pg.click('button[data-a=go]'); await pg.evaluate(() => game.step(1, true));
  // tua thời gian giả + bấm chuột khi cần (dựa trên trạng thái game)
  let hits = 0, serves = 0;
  for (let i = 0; i < 6000; i++) {
    const s = await pg.evaluate(() => { game.step(2, false); const s = game.sim, p = s.players[0], pl = p.plan;
      let click = null;
      if (s.phase === 'serve' && s.serveTeam === 0 && s.phaseT > 0.6 && Math.abs(s.meter - 0.7) < 0.06) click = 'L';
      if (s.phase === 'rally' && s.lastTeam === 1 && pl && !pl.out && pl.t - s.t < 0.2 && pl.t - s.t > 0.05 && p.buf <= 0) click = Math.abs(p.z) < 3 ? 'R' : 'L';
      const a = GFX3.project(-1.5, 0, -4.5); return { click, ax: a.x, ay: a.y, scene: game.scene }; });
    if (s.scene !== 'play') break;
    if (s.click) { await pg.mouse.move(s.ax, s.ay); await pg.mouse.down({ button: s.click === 'R' ? 'right' : 'left' }); await pg.mouse.up({ button: s.click === 'R' ? 'right' : 'left' }); }
    if (i % 40 === 0) await pg.evaluate(() => game.step(1, true));
  }
  const r = await pg.evaluate(() => ({ score: game.sim.score, stats: game.sim.stats[0], longest: game.sim.longest, t: game.sim.t.toFixed(1) }));
  console.log(JSON.stringify(r), 'errors', JSON.stringify(errs));
  await b.close();
})();
