// node tools/load-check.js <url> <shot.png> — chụp màn chờ, đo thời gian tới khi nhân vật 3D tải xong
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.CHS });
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()); });
  const t0 = Date.now();
  await p.goto(process.argv[2], { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(300); console.log('at 300ms', await p.evaluate(() => { const e = document.getElementById('load'); if (!e) return 'no overlay'; const r = e.getBoundingClientRect(), s = getComputedStyle(e); return [r.width, r.height, s.opacity, s.backgroundImage.slice(0, 60), document.querySelector('#load img').complete].join(' | '); }));
  await p.waitForFunction(() => !document.getElementById('load'), null, { timeout: 30000 });
  console.log('load gone after', Date.now() - t0, 'ms; models ready', await p.evaluate(() => GFX3.ready()), 'errs', JSON.stringify(errs));
  await b.close();
})();
