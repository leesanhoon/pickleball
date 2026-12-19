// node tools/shots.js <baseUrl> <outDir> — chụp menu, giao bóng, giữa pha, bỏ nhỏ, kết thúc (1920x1080) + tự chơi hết trận
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const base = process.argv[2], out = process.argv[3];
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  const errs = [];
  const pg = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto(base + '?manual=1', { timeout: 90000 }); await pg.evaluate(() => document.fonts.ready); await pg.waitForFunction(() => GFX3.ready(), null, { timeout: 60000 });
  await pg.evaluate(() => game.step(240, true)); await pg.screenshot({ path: out + '/menu.png', timeout: 180000 });
  await pg.goto(base + '?manual=1&scene=play&seed=5', { timeout: 90000 }); await pg.evaluate(() => document.fonts.ready); await pg.waitForFunction(() => GFX3.ready(), null, { timeout: 60000 });
  await pg.evaluate(() => { const ap = GFX3.project(-1.6, 0, -4.8); game.mouse = { x: ap.x, y: ap.y }; game.step(40, true); });
  await pg.screenshot({ path: out + '/serve.png', timeout: 180000 });
  // bot đơn giản trong trang: nhấn khi bóng gần tới chỗ đỡ
  await pg.evaluate(() => {
    game.autoplay = function (sim) {
      const p = sim.players[0], pl = p.plan, o = sim.players[1], inp = { mx: 0, mz: 0, act: null, aim: { x: -Math.sign(o.x || 1) * 1.8, z: 4.5 } };
      if (sim.phase === 'serve' && sim.serveTeam === 0 && Math.abs(sim.meter - 0.7) < 0.03 && sim.phaseT > 0.6) inp.act = 'serve';
      if (sim.phase === 'rally' && pl && sim.lastTeam === 1 && !pl.out && pl.t - sim.t < 0.14 && pl.t - sim.t > 0.08) { inp.act = Math.abs(p.z) < 3.2 ? 'dink' : 'drive'; if (inp.act === 'dink') inp.aim.z = 1.2; }
      return inp;
    };
  });
  for (const k of ['rally', 'dink']) {
    const r = await pg.evaluate((k) => {
      for (let i = 0; i < 60 * 120; i++) {
        game.step(1, i % 8 === 0); const s = game.sim, p = s.players[0];
        if (s.phase !== 'rally') continue;
        if (k === 'rally' && s.lastTeam === 1 && s.hitNo >= 3 && p.plan && p.plan.t - s.t < 0.5 && p.plan.t - s.t > 0.35) break;
        if (k === 'dink' && s.lastKind === 'dink' && s.lastTeam === 0 && s.t - s.lastHitT > 0.25) break;
      }
      game.step(1, true); return game.sim.score.join('-') + ' hit' + game.sim.hitNo;
    }, k);
    console.log(k, r);
    await pg.screenshot({ path: out + '/' + k + '.png', timeout: 180000 });
  }
  const r2 = await pg.evaluate(() => { for (let i = 0; i < 60 * 900 && game.scene === 'play'; i++) game.step(1, false); game.step(90, true); return { scene: game.scene, scores: game.sim.gameScores, winner: game.sim.winner, info: GFX3.info() }; });
  console.log('end', JSON.stringify(r2));
  await pg.screenshot({ path: out + '/over.png', timeout: 180000 });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
