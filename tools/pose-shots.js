// node tools/pose-shots.js <base> <out> — chụp lưới tư thế nhân vật
const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'], executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 960, height: 720 } }); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const list = (process.argv[4] || 'ready:0.1:side,drive:0.02:side,drive:0.1:side,dink:0.1:side,smash:0.03:side,smash:0.15:side,cheer:0.5:front,ready:0.1:back34').split(',');
  let i = 0;
  for (const it of list) { const [act, t, cam, c, side, run] = it.split(':');
    await pg.goto(`${process.argv[2]}/dev/pose.html?act=${act}&t=${t}&cam=${cam}&c=${c||0}&side=${side||1}&run=${run||0}`);
    await pg.waitForFunction(() => window.done, null, { timeout: 60000 });
    await pg.screenshot({ path: `${process.argv[3]}/p${i++}.png` }); }
  console.log('errors', JSON.stringify(errs)); await b.close();
})();
