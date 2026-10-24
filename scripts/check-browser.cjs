const {startGame}=require('./browser-actions.cjs');
// Optional browser check: PLAYWRIGHT_MODULE may point to an installed Playwright.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.CANDY_URL || 'http://127.0.0.1:5197/';
const key = 'candy-garden.profile.v1';
const output = path.join(__dirname, '..', '.runtime');
fs.mkdirSync(output, { recursive: true });
async function profile(page) {
  return page.evaluate(async key => (await (await CandyProfiles(Candy, key)).read()).profile, key);
}
async function seed(context, extra = {}) {
  await context.addInitScript(({ key, extra }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, guide: true, seenSpecials: ['row','col','bomb','rainbow','star','ice'], energy: 5, energyAt: Date.now(), unlocked: 1, ...extra }));
  }, { key, extra });
}
(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [], report = [];
  try {
    for (const [width, height, safe, top = 0] of [[1440, 900, 0], [390, 844, 0], [390, 752, 0], [390, 752, 34], [320, 568, 0], [430, 932, 0], [320, 568, 34, 20], [390, 667, 34, 20], [320, 480, 0]]) {
      const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
      await seed(context);
      const page = await context.newPage(); page.on('pageerror', e => errors.push(e.message));
      await page.goto(base); await page.locator('.welcome-panel').waitFor();
      if (safe || top) await page.addStyleTag({ content: `.page{padding-bottom:${safe}px!important;padding-top:${top}px!important}` });
      const metrics = await page.evaluate(() => {
        const rect = n => { const r = n.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
        const root = document.querySelector('#app');
        const cta = rect(document.querySelector('.start-button')), hero = rect(document.querySelector('.welcome-panel'));
        const tiles = [...document.querySelectorAll('.art-candy')].filter(n => n.getBoundingClientRect().width).map(rect);
        return { shell: rect(document.querySelector('.portrait-shell')), hero, cta,
          overlaps: tiles.filter(r => r.x < cta.right && r.right > cta.x && r.y < cta.bottom && r.bottom > cta.y).length,
          outside: tiles.filter(r => r.y < hero.y || r.bottom > hero.bottom || r.x < hero.x || r.right > hero.right).length,
          horizontal: root.scrollWidth > root.clientWidth,
          vertical: root.scrollHeight > root.clientHeight,
          outsideViewport: [...document.querySelectorAll('.home-page button,.home-page h1,.welcome-intro p,.start-note,.site-footer')].filter(n => n.getBoundingClientRect().width).filter(n => {const r=n.getBoundingClientRect(),s=document.querySelector('.portrait-shell').getBoundingClientRect();return r.top<s.top-1||r.bottom>s.bottom+1||r.left<s.left-1||r.right>s.right+1;}).map(n=>n.className) };
      });
      assert.equal(metrics.vertical, false, `Home scroll ${width}x${height}, safe=${safe}, top=${top}`); assert.deepEqual(metrics.outsideViewport, [], `Home clipped ${width}x${height}`);
      assert.equal(metrics.overlaps, 0); assert.equal(metrics.outside, 0,`Artwork outside hero ${width}x${height} safe=${safe} top=${top}: ${JSON.stringify(metrics)}`); assert.equal(metrics.horizontal, false);
      if (width > 560) assert.equal(metrics.shell.width, 390);
      await page.screenshot({ path: path.join(output, `fixed-home-${width}-${height}-${safe}.png`) });
      if (height < 568) { report.push({ width, height, safe, home: metrics }); await context.close(); continue; }
      await startGame(page,'.start-button');
      await page.locator('.board').waitFor();
      assert.equal(await page.locator('.cell').count(), 64);
      assert.equal((await profile(page)).energy, 5); assert.equal(await page.locator('#energy-value').innerText(), '∞');
      const game = await page.evaluate(() => {
        const root = document.querySelector('#app'), board = document.querySelector('.board').getBoundingClientRect();
        return { board: board.width, horizontal: root.scrollWidth > root.clientWidth, bottom: board.bottom, shellBottom: document.querySelector('.portrait-shell').getBoundingClientRect().bottom };
      });
      assert.equal(game.horizontal, false); assert.ok(game.board > 200); assert.ok(game.bottom <= game.shellBottom);
      report.push({ width, height, safe, home: metrics, game });
      await context.close();
    }

    const context = await browser.newContext({ viewport: { width: 390, height: 752 }, reducedMotion: 'reduce' });
    await seed(context);
    const a = await context.newPage(), b = await context.newPage();
    for (const p of [a, b]) { p.on('pageerror', e => errors.push(e.message)); await p.goto(base); await p.locator('.welcome-panel').waitFor(); }
    await a.locator('[data-action="daily"]').click(); await b.locator('[data-action="daily"]').click();
    const rewards = await Promise.all([a, b].map(page => page.evaluate(async key => {
      const s = await CandyProfiles(Candy, key); return (await s.update(p => Candy.claimDaily(p))).result;
    }, key)));
    assert.deepEqual(rewards.sort((a,b) => a-b), [0, 20]);
    await a.waitForFunction(() => document.querySelector('#coin-value').textContent === '20');
    assert.equal((await profile(a)).coins, 20, 'Concurrent claims award once');
    // Repeat the original failure: stale tab changes settings after another tab earns coins.
    if (await b.locator('[data-action="close"]').count()) await b.locator('[data-action="close"]').first().click();
    await b.locator('[data-action="settings"]').click();
    await b.locator('[data-action="toggle-sound"]').click();
    await b.waitForFunction(() => document.querySelector('[data-action="toggle-sound"]').getAttribute('aria-checked') === 'false');
    assert.equal((await profile(a)).coins, 20);
    // Two simultaneous purchases compete for 100 coins: only one hammer is affordable.
    await a.evaluate(async key => { const s = await CandyProfiles(Candy, key); await s.update(p => { p.coins = 100; }); }, key);
    for (const p of [a, b]) {
      if (await p.locator('[data-action="close"]').count()) await p.locator('[data-action="close"]').first().click();
      await p.waitForFunction(() => document.querySelector('#coin-value').textContent === '100');
      await p.locator('[data-action="shop"]').click();
    }
    const inventory = (await profile(a)).inventory.hammer;
    const purchases = await Promise.all([a, b].map(page => page.evaluate(async key => {
      const s = await CandyProfiles(Candy, key); return (await s.update(p => Candy.buy(p, 'hammer'))).result;
    }, key)));
    assert.equal(purchases.filter(Boolean).length, 1);
    await a.waitForFunction(() => document.querySelector('#coin-value').textContent === '0');
    assert.equal((await profile(a)).coins, 0); assert.equal((await profile(a)).inventory.hammer, inventory + 1);
    await b.close(); await a.reload(); await a.locator('.welcome-panel').waitFor();
    assert.equal((await profile(a)).inventory.hammer, inventory + 1);
    assert.equal((await profile(a)).settings.sound, false);
    // Reset in one tab invalidates an already running board in the other.
    const c = await context.newPage(); await c.goto(base); await c.locator('.welcome-panel').waitFor();
    await startGame(c,'[data-action="start"]'); await c.locator('.board').waitFor();
    await a.locator('[data-action="settings"]').click(); await a.locator('[data-action="reset"]').click();
    await a.locator('[data-action="confirm-reset"]').click();
    await c.locator('.welcome-panel').waitFor(); assert.equal((await profile(c)).energy, 5);
    await context.close();

    // Exercise the async resource paths through the actual game controls.
    const play = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    await seed(play, { coins: 500, unlocked: 50 });
    const gamePage = await play.newPage(); gamePage.on('pageerror', e => errors.push(e.message));
    await gamePage.goto(base); await gamePage.locator('.welcome-panel').waitFor();
    await gamePage.evaluate(() => { const O = Candy.Game; Candy.Game = class extends O { constructor(...args) { super(...args); window.qaGame = this; } }; });
    await startGame(gamePage,'[data-action="start"]'); await gamePage.locator('.board').waitFor();
    const moves = await gamePage.locator('#moves').innerText();
    await gamePage.locator('[data-action="item"][data-item="moves"]').click();
    await gamePage.locator('[data-action="buy-use"]').click();
    await gamePage.waitForFunction(n => document.querySelector('#moves').textContent === String(n + 5), Number(moves));
    assert.equal((await profile(gamePage)).coins, 350);
    assert.equal((await profile(gamePage)).inventory.moves, 0);
    await gamePage.waitForFunction(() => document.querySelector('#board').getAttribute('aria-busy') === 'false');
    await gamePage.locator('[data-action="item"][data-item="shuffle"]').click();
    await gamePage.locator('[data-action="use-item"]').click();
    await gamePage.waitForFunction(() => document.querySelector('#board').getAttribute('aria-busy') === 'false' && !document.querySelector('.modal'));
    assert.equal((await profile(gamePage)).inventory.shuffle, 0);
    const pair = await gamePage.evaluate(() => { qaGame.progress = qaGame.config.target; return qaGame.hint(); });
    for (const index of pair) await gamePage.locator(`[data-cell="${index}"]`).click();
    await gamePage.locator('.result-modal').waitFor();
    const won = await profile(gamePage); assert.equal(won.stars[50] > 0, true); assert.ok(won.coins > 350);
    await gamePage.reload(); await gamePage.locator('.welcome-panel').waitFor();
    assert.equal((await profile(gamePage)).coins, won.coins);
    await play.close();

    const guide = await browser.newContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
    await seed(guide, { guide: false });
    const first = await guide.newPage(); first.on('pageerror', e => errors.push(e.message));
    await first.goto(base); await first.locator('.welcome-panel').waitFor();
    await first.evaluate(() => { const O = Candy.Game; Candy.Game = class extends O { constructor(...args) { super(...args); window.qaGame = this; } }; });
    await startGame(first,'[data-action="start"]'); await first.locator('.guide-lit').first().waitFor();
    async function checkCoach(stage) {
      await first.locator(`#coach-root[data-step="${stage}"]:not([hidden])`).waitFor();
      assert.equal(await first.locator('.coach-ring').count(), stage === 1 ? 2 : 1);
      const geometry = await first.evaluate(() => {
        const rect = s => { const r=document.querySelector(s).getBoundingClientRect();return {top:r.top,bottom:r.bottom,left:r.left,right:r.right}; };
        const step=Number(document.querySelector('#guide').dataset.step), card=rect('#guide'),shell=rect('.portrait-shell');
        const selector=step===1?'.guide-lit':step===2?'.goal-focus':'.move-counter';
        const target=rect(selector);
        return {card,shell,overlap:card.left<target.right&&card.right>target.left&&card.top<target.bottom&&card.bottom>target.top};
      });
      assert.ok(geometry.card.top >= geometry.shell.top); assert.ok(geometry.card.bottom <= geometry.shell.bottom + 1);
      assert.equal(geometry.overlap,false, `Guide covers target at step ${stage}`);
      await first.screenshot({ path:path.join(output, `guide-step-${stage}.png`) });
    }
    await checkCoach(1); assert.equal(await first.locator('.coach-arrow').count(),1);
    // Pausing removes the spotlight; resuming restores its target geometry.
    await first.getByRole('button', { name:'地图，打开选关页',exact:true }).click();
    assert.equal(await first.locator('#coach-root').isVisible(),false);
    await first.getByRole('button', { name:'继续游戏',exact:false }).click(); await checkCoach(1);
    const hint = await first.evaluate(() => qaGame.hint());
    for (const index of hint) await first.locator(`[data-cell="${index}"]`).click();
    await first.locator('#guide[data-step="2"]').waitFor();
    await checkCoach(2);
    await first.getByRole('button', { name:'下一步',exact:true }).click(); await checkCoach(3);
    await first.getByRole('button', { name:'开始挑战',exact:true }).click();
    await first.locator('#guide').waitFor({state:'hidden'}); assert.equal((await profile(first)).guide,true);
    assert.equal(await first.locator('#coach-root').isVisible(),false);
    await first.getByRole('button', {name:'地图，打开选关页',exact:true}).click();
    await first.getByRole('button', {name:'进入地图',exact:true}).click(); await first.locator('.map-canvas').waitFor();
    assert.equal((await profile(first)).active,null); assert.equal((await profile(first)).energy,5);
    await first.locator('[data-action="settings"]').click();
    await first.getByRole('button',{name:'重看新手引导',exact:true}).click();
    await checkCoach(1); assert.equal((await profile(first)).guide,true);
    await first.locator('[data-action="skip-guide"]').click(); await first.locator('#guide').waitFor({state:'hidden'});
    assert.equal((await profile(first)).energy,5);
    await guide.close();

    const unlimited = await browser.newContext({viewport:{width:390,height:752},reducedMotion:'reduce'});
    await seed(unlimited,{energy:0,energyAt:Date.now()-86400000,guide:false});
    const free = await unlimited.newPage(); free.on('pageerror',e=>errors.push(e.message));
    await free.goto(base); await free.locator('.welcome-panel').waitFor();
    await free.locator('[data-action="energy"]').click();
    await free.getByRole('heading',{name:'测试期间无限体力'}).waitFor();
    assert.equal(await free.locator('#energy-countdown').count(),0);
    await free.getByRole('button',{name:'知道了',exact:true}).click();
    for (let i=0;i<7;i++) {
      await startGame(free,i > 0 ? '.level-path [data-id="1"]' : '.start-button'); await free.locator('.board').waitFor();
      if(i===0) { await free.locator('[data-action="skip-guide"]').click(); await free.locator('#guide').waitFor({state:'hidden'}); assert.equal(await free.locator('#coach-root').isVisible(),false); }
      await free.getByRole('button',{name:'地图，打开选关页',exact:true}).click();
      await free.getByRole('button',{name:'进入地图',exact:true}).click(); await free.locator('.map-canvas').waitFor();
    }
    const unchanged = await profile(free); assert.equal(unchanged.energy,0); assert.equal(unchanged.unlocked,1);
    assert.equal(unchanged.coins,0); assert.equal(await free.locator('#energy-value').innerText(),'∞');
    await unlimited.close();

    // Storage-denied browsers remain playable with an explicitly temporary save.
    const transient = await browser.newContext({ viewport: { width: 390, height: 752 } });
    await transient.addInitScript(() => Object.defineProperty(window, 'indexedDB', { get() { throw new Error('denied'); } }));
    const page = await transient.newPage(); page.on('pageerror', e => errors.push(e.message)); await page.goto(base);
    await page.locator('.welcome-panel').waitFor(); await startGame(page,'[data-action="start"]'); await page.locator('.board').waitFor();
    await transient.close();
    assert.deepEqual(errors, []);
    fs.writeFileSync(path.join(output, 'fix-regression-report.json'), JSON.stringify({ report, checks: ['concurrent claim', 'stale settings', 'concurrent purchase', 'reload', 'cross-tab reset', 'purchase and use', 'shuffle inventory', 'win settlement', 'three-step spotlights', 'guide pause and resume', 'guide replay and skip', 'zero-energy seven entries', 'storage denied'], errors }, null, 2));
    console.log('PASS: 9 viewport/safe-area cases; multi-tab storage; three-step spotlight, replay and skip; unlimited energy; game flow; storage fallback.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
