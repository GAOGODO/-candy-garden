const {startGame,openFlower}=require('./browser-actions.cjs');
// Optional focused regression: use PLAYWRIGHT_MODULE / CHROME_PATH for local runtimes.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = process.env.CANDY_URL || 'http://127.0.0.1:5197/';
const key = 'candy-garden.profile.v1';
const allTypes = ['row', 'col', 'bomb', 'rainbow', 'star', 'ice'];
const output = path.join(__dirname, '..', '.runtime');
const normalBoardWidths = new Map();
fs.mkdirSync(output, { recursive: true });

async function saved(page) {
  return page.evaluate(async key => (await (await CandyProfiles(Candy, key)).read()).profile, key);
}
async function seed(context, extra = {}) {
  await context.addInitScript(({ key, extra, allTypes }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ version: 1, guide: true,
      seenSpecials: allTypes, energy: 5, energyAt: Date.now(), unlocked: 1, ...extra }));
  }, { key, extra, allTypes });
}
async function instrument(page, tutorial = false) {
  await page.evaluate(tutorial => {
    const Original = Candy.Game;
    Candy.Game = class extends Original {
      constructor(id) {
        let seed = id * 97 + 14;
        super(id, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; });
        window.qaGame = this;
        if (tutorial && id === 1) {
          this.board = Array.from({ length: 64 }, (_, i) => this.tile((i % 8 + Math.floor(i / 8) * 2) % this.config.colors));
          for (const [at, color] of [[0, 0], [1, 1], [2, 0], [3, 0]]) this.board[at] = this.tile(color);
          this.board[56].special = 'row'; this.board[57].special = 'bomb'; this.config.target = 9999;
        }
      }
    };
  }, tutorial);
}
async function stable(page) {
  await page.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false' && !document.querySelector('.modal'));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}
async function exchangeHint(page) {
  const pair = await page.evaluate(() => qaGame.hint());
  assert.ok(pair, 'A playable swap must exist');
  for (const index of pair) await page.locator(`[data-cell="${index}"]`).click();
}
async function gameGeometry(page, label, expectGuide) {
  await stable(page);
  // The ResizeObserver adjusts the board and header allocation over several frames.
  await page.waitForTimeout(400);
  const geometry = await page.evaluate(() => {
    const rect = n => { const r = n.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
    const shell = rect(document.querySelector('.portrait-shell')), app = document.querySelector('#app');
    const guide = document.querySelector('#guide'), hasGuide = !guide.hidden;
    const required = ['.site-header', '.board-top', '.mobile-goal', '.mobile-goal-note', '.board-wrap', '.board-caption', '.tool-tray', '.tool-button'];
    if (hasGuide) required.push('#guide', '#guide p', '#guide button');
    const outside = required.flatMap(selector => [...document.querySelectorAll(selector)].map(node => ({ selector, ...rect(node) })))
      .filter(r => r.width && r.height && (r.top < shell.top - 1 || r.bottom > shell.bottom + 1 || r.left < shell.left - 1 || r.right > shell.right + 1));
    const tools = [...document.querySelectorAll('.tool-button')].map(node => ({ item: node.dataset.item, ...rect(node) }));
    const page = document.querySelector('.play-page'), layout = document.querySelector('.game-layout');
    const pageStyle = getComputedStyle(page), layoutStyle = getComputedStyle(layout);
    const pagePadding = { top: parseFloat(pageStyle.paddingTop) || 0, bottom: parseFloat(pageStyle.paddingBottom) || 0 };
    const toolBottom = rect(page).bottom - pagePadding.bottom - (parseFloat(layoutStyle.paddingBottom) || 0);
    return { shell, board: rect(document.querySelector('.board-wrap')), caption: rect(document.querySelector('.board-caption')), tray: rect(document.querySelector('.tool-tray')), guide: hasGuide ? rect(guide) : null, tools, outside,
      pagePadding, toolBottom,
      horizontal: app.scrollWidth > app.clientWidth + 1, vertical: app.scrollHeight > app.clientHeight + 1,
      guideTextClipped: hasGuide && [...guide.querySelectorAll('p,button')].some(n => n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) };
  });
  assert.equal(geometry.horizontal, false, `${label}: horizontal overflow`);
  assert.equal(geometry.vertical, false, `${label}: game must not scroll`);
  assert.deepEqual(geometry.outside, [], `${label}: all game information must remain in the shell`);
  assert.equal(geometry.tools.length, 3);
  assert.ok(geometry.tools.every(tool => tool.width > 40 && tool.height >= 40), `${label}: three usable tool buttons`);
  assert.ok(geometry.board.width >= 140, `${label}: board remains visible`);
  assert.ok(geometry.caption.top - geometry.board.bottom <= 12, `${label}: no large blank space below the board`);
  assert.ok(geometry.tray.top >= geometry.caption.bottom - 1, `${label}: tools do not overlap the caption`);
  assert.ok(Math.abs(geometry.tray.bottom - geometry.toolBottom) <= 4, `${label}: tools must stay at the safe bottom edge, without blank space underneath (expected ${geometry.toolBottom}, actual ${geometry.tray.bottom})`);
  assert.equal(Boolean(geometry.guide), expectGuide, `${label}: guide visibility`);
  if (expectGuide) {
    assert.ok(geometry.guide.top>=geometry.shell.top && geometry.guide.bottom<=geometry.shell.bottom, `${label}: nearby instruction stays within the shell`);
    assert.equal(geometry.guideTextClipped, false, `${label}: instruction copy/actions must fit`);
  }
  const key = [geometry.shell.width, geometry.shell.height, geometry.pagePadding.top, geometry.pagePadding.bottom].join('/');
  const baseline = normalBoardWidths.get(key);
  if (baseline === undefined) normalBoardWidths.set(key, geometry.board);
  else for(const field of ['left','top','width','height']) assert.ok(Math.abs(geometry.board[field] - baseline[field]) <= 2, `${label}: floating guidance preserves board ${field} (${baseline[field]} → ${geometry.board[field]})`);
  return geometry;
}
async function startHome(page) {
  await startGame(page,'.home-action [data-action="start"]');
  await page.locator('#board').waitFor(); await stable(page);
}
async function quit(page, next = 'levels') {
  if (next === 'home') await page.locator('.exit-button[data-action="home"]').click();
  else await page.locator('[aria-label="地图，打开选关页"]').click();
  await page.locator(`[data-action="quit"][data-next="${next}"]`).click();
  await page.locator(next === 'home' ? '.home-page' : '.map-page').waitFor();
}
async function startMapLevel(page, id) {
  await page.locator(`.level-path [data-action="level"][data-id="${id}"]`).click();await require('./browser-actions.cjs').dismissMapFlower(page);await page.locator('.map-bottom [data-action=start]').click();
  await page.locator('#board').waitFor(); await stable(page);
}
async function use(page, item) {
  await page.locator(`.tool-button[data-item="${item}"]`).click();
  await page.locator(`.modal [data-action="use-item"][data-item="${item}"]`).click();
  if (item === 'hammer') {
    const index = await page.evaluate(() => qaGame.board.findIndex(tile => tile?.special !== 'star'));
    await page.locator(`[data-cell="${index}"]`).click();

  }
  await stable(page);
}

(async () => {
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [], report = { viewports: [], guide: {}, progression: {} };
  let activePage;
  const observe = page => { activePage = page; page.on('pageerror', error => errors.push(error.message)); };
  try {
    const cases = [
      { width: 320, height: 568, top: 20, bottom: 34 },
      { width: 390, height: 752, top: 0, bottom: 0 },
      { width: 1440, height: 900, top: 0, bottom: 0 },
      { width: 320, height: 480, top: 0, bottom: 0 }
    ];
    for (const item of cases) {
      const context = await browser.newContext({ viewport: { width: item.width, height: item.height }, reducedMotion: 'reduce' });
      await seed(context);
      const page = await context.newPage(); observe(page);
      await page.goto(base); await page.locator('.home-page').waitFor();
      if (item.top || item.bottom) await page.addStyleTag({ content: `.page{padding-top:${item.top}px!important;padding-bottom:${item.bottom}px!important}` });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const home = await page.evaluate(() => {
        const rect = selector => { const r = document.querySelector(selector).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }; };
        const shell = rect('.portrait-shell'), root = document.querySelector('#app');
        const selectors = ['.site-header', '.welcome-panel', '.hero-artwork', '.journey-preview', '.daily-checkin', '.home-action', '.start-note', '.site-footer'];
        const outside = selectors.map(selector => ({ selector, ...rect(selector) })).filter(r => r.top < shell.top - 1 || r.bottom > shell.bottom + 1 || r.left < shell.left - 1 || r.right > shell.right + 1);
        return { shell, hero: rect('.welcome-panel'), art: rect('.hero-artwork'), journey: rect('.journey-preview'), daily: rect('.daily-checkin'), action: rect('.home-action'), outside,
          horizontal: root.scrollWidth > root.clientWidth + 1, vertical: root.scrollHeight > root.clientHeight + 1 };
      });
      const label = `${item.width}×${item.height}, safe=${item.top}/${item.bottom}`;
      assert.equal(home.horizontal, false, `${label}: home horizontal overflow`);
      assert.equal(home.vertical, false, `${label}: home must not scroll`);
      assert.deepEqual(home.outside, [], `${label}: home contents must fit`);
      assert.ok(home.hero.bottom <= home.journey.top + 1, `${label}: journey follows artwork`);
      assert.ok(home.daily.top >= home.art.bottom - 1, `${label}: check-in follows the artwork`);
      assert.ok(home.daily.bottom <= home.journey.top + 1, `${label}: check-in stays above the journey`);
      assert.ok(home.journey.bottom <= home.action.top + 1, `${label}: start button follows the journey at the bottom`);
      if (item.width > 560) assert.deepEqual([home.shell.width, home.shell.height], [390, 720]);
      const entry = { ...item, home };
      await page.screenshot({ path: path.join(output, `experience-home-${item.width}-${item.height}.png`) });
      if (item.height >= 568) {
        await instrument(page); await startHome(page);
        entry.game = await gameGeometry(page, label, false);
      }
      report.viewports.push(entry); await context.close();
    }

    // The tutorial floats at the top, then queues first-time discoveries individually.
    const guideContext = await browser.newContext({ viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
    await seed(guideContext, { guide: false, seenSpecials: [] });
    const guide = await guideContext.newPage(); observe(guide);
    await guide.goto(base); await guide.locator('.home-page').waitFor();
    await guide.addStyleTag({ content: '.page{padding-top:20px!important;padding-bottom:34px!important}' });
    await instrument(guide, true); await startHome(guide);
    await guide.locator('#guide[data-step="1"]').waitFor();
    report.guide.steps = [await gameGeometry(guide, 'tutorial step 1', true)];
    assert.equal(await guide.locator('[data-action="dismiss-discovery"]').count(), 0, 'Discovery waits behind the tutorial');
    const pair = await guide.locator('.guide-lit').evaluateAll(nodes => nodes.map(node => Number(node.dataset.cell)));
    assert.equal(pair.length, 2);
    for (const index of pair) await guide.locator(`[data-cell="${index}"]`).click();
    await guide.locator('#guide[data-step="2"]').waitFor(); await stable(guide);
    for (const step of [2, 3]) {
      await guide.locator(`#guide[data-step="${step}"]`).waitFor();
      report.guide.steps.push(await gameGeometry(guide, `tutorial step ${step}`, true));
      assert.equal(await guide.locator('[data-action="dismiss-discovery"]').count(), 0);
      await guide.locator('#guide [data-action="guide-next"]').click();
    }
    await guide.locator('[data-action="dismiss-discovery"]').waitFor();
    const discoveries = [];
    for (let count = 0; count < allTypes.length; count++) {
      const button = guide.locator('[data-action="dismiss-discovery"]');
      if (!await button.count()) break;
      const title=await guide.locator('#guide .guide-heading>b').innerText(); discoveries.push(title);
      await gameGeometry(guide, `discovery ${count + 1}`, true);
      await button.click();
      await guide.waitForFunction(previous => !document.querySelector('[data-action="dismiss-discovery"]') || document.querySelector('#guide .guide-heading>b').textContent !== previous, title);
      await stable(guide);
    }
    await guide.locator('#guide').waitFor({ state: 'hidden' });
    report.guide.restoredBoard = await gameGeometry(guide, 'tutorial and discoveries dismissed', false);
    assert.equal(discoveries[0], '认识横条纹糖'); assert.equal(discoveries[1], '认识炸弹糖');
    assert.equal(new Set(discoveries).size, discoveries.length, 'Each special is explained once');
    const afterGuide = await saved(guide);
    assert.equal(afterGuide.guide, true); assert.ok(afterGuide.seenSpecials.includes('row')); assert.ok(afterGuide.seenSpecials.includes('bomb'));
    report.guide.discoveries = discoveries;
    await quit(guide);
    await guide.locator('[data-action="settings"]').click(); await guide.locator('[data-action="replay-guide"]').click();
    await guide.locator('#guide[data-step="1"]').waitFor();
    await guide.locator('[data-action="skip-guide"]').click();
    await guide.locator('#guide').waitFor({ state: 'hidden' });
    assert.equal(await guide.locator('[data-action="dismiss-discovery"]').count(), 0, 'Previously seen specials do not repeat on replay');
    await gameGeometry(guide, 'tutorial replay skipped', false);
    // Create a new type during a real exchange; its fall frame must queue a lesson after resolution.
    await guide.evaluate(() => {
      const original=qaGame.swap.bind(qaGame);
      qaGame.swap=function(a,b) {
        const outcome=original(a,b);
        if(outcome.valid) {
          const at=this.board.findIndex(tile=>!tile.special);
          this.board[at]=this.tile(-2,'rainbow');
          outcome.frames.push(this.snapshot('fall',{created:[{type:'rainbow',at}]}));
        }
        return outcome;
      };
    });
    await exchangeHint(guide); await guide.locator('[data-action="dismiss-discovery"]').waitFor();
    assert.equal(await guide.locator('#guide .guide-heading>b').innerText(),'认识彩虹糖');
    await guide.locator('[data-action="dismiss-discovery"]').click(); await guide.locator('#guide').waitFor({state:'hidden'});
    await gameGeometry(guide, 'new rainbow lesson dismissed', false);
    assert.ok((await saved(guide)).seenSpecials.includes('rainbow'));
    await exchangeHint(guide); await stable(guide);
    assert.equal(await guide.locator('[data-action="dismiss-discovery"]').count(),0,'Newly created but already seen type does not repeat');
    report.guide.newCandyAfterResolution=true;
    await quit(guide, 'home');
    await guide.locator('[data-action="help"]').click();
    await guide.locator('.modal-actions [data-action="candy-help"]').click();
    await guide.locator('[data-action="candy-help"][data-type="rainbow"]').click();
    await guide.locator('.candy-reference h3').filter({ hasText: '彩虹糖' }).waitFor();
    report.guide.replayAndHelp = true;
    await guideContext.close();

    // Test access is temporary; every game uses real rewards, stocks and the authoritative save.
    const progressionContext = await browser.newContext({ viewport: { width: 390, height: 752 }, reducedMotion: 'reduce' });
    await seed(progressionContext, { coins: 321, unlocked: 3, stars: { 1: 3, 2: 2 }, inventory: { hammer: 7, shuffle: 4, moves: 2 } });
    const progress = await progressionContext.newPage(); observe(progress);
    await progress.goto(base); await progress.locator('.home-page').waitFor(); await instrument(progress);
    assert.equal(await progress.locator('[data-action="mode"],.trial-badge').count(), 0, 'No standalone trial mode or badge');
    await progress.locator('.journey-preview [data-action="levels"]').click();
    assert.equal(await progress.locator('[data-action="mode"]').count(), 0, 'Map has no mode switch');
    const selectable = [];
    for (let chapter = 0; chapter < 5; chapter++) {
      if (chapter) await progress.locator('[data-action="chapter"][data-delta="1"]').click();
      const nodes = await progress.locator('.level-path [data-action="level"]').evaluateAll(nodes => nodes.map(node => ({ id: Number(node.dataset.id), locked: node.getAttribute('aria-disabled') })));
      assert.equal(nodes.length, 10); assert.ok(nodes.every(node => node.locked === 'false'));
      assert.equal(await progress.locator('.level-path .node-lock').count(), 0, 'Temporary open access shows no lock icons');
      selectable.push(...nodes.map(node=>node.id));
    }
    assert.deepEqual(selectable, Array.from({ length: 50 }, (_, i) => i + 1));
    assert.equal((await saved(progress)).unlocked, 3, 'Browsing all levels does not overwrite the formal frontier');
    await startMapLevel(progress, 41);
    let profile = await saved(progress);
    assert.equal(profile.lastLevel, 41); assert.equal(profile.unlocked, 3);
    assert.equal(await progress.locator('.trial-badge,[data-action="mode"]').count(), 0);
    const initialMoves = await progress.evaluate(() => qaGame.moves);
    for (const item of ['moves', 'shuffle', 'hammer']) await use(progress, item);
    assert.equal(await progress.evaluate(() => qaGame.moves), initialMoves + 5);
    assert.deepEqual(await progress.evaluate(() => qaGame.used), { hammer: 1, shuffle: 1, moves: 1 });
    profile = await saved(progress);
    assert.deepEqual(profile.inventory, { hammer: 6, shuffle: 3, moves: 1 });
    assert.equal(profile.coins, 321, 'Using stocked tools consumes stock without a purchase');
    await quit(progress, 'home');
    assert.equal(await progress.locator('.home-action [data-action="start"]').getAttribute('data-id'), '41', 'Quit remembers the selected level');
    await startHome(progress);
    for (const [item, stock] of [['hammer', 6], ['shuffle', 3], ['moves', 1]]) {
      assert.match(await progress.locator(`.tool-button[data-item="${item}"]`).getAttribute('aria-label'), new RegExp(`库存 ${stock}`));
    }
    assert.deepEqual(await progress.evaluate(() => qaGame.used), { hammer: 0, shuffle: 0, moves: 0 }, 'Per-game limits reset, inventories do not replenish');
    await progress.evaluate(() => { qaGame.progress = qaGame.config.target; });
    await exchangeHint(progress); await progress.locator('.result-modal').waitFor();
    assert.equal(await progress.evaluate(() => qaGame.state), 'won');
    profile = await saved(progress);
    const outcome = await progress.evaluate(() => ({ stars: qaGame.stars, reward: qaGame.config.reward + qaGame.comboCoins }));
    assert.equal(profile.coins, 321 + outcome.reward, 'Skipped-level win pays real coins');
    assert.equal(profile.stars[41], outcome.stars, 'Skipped-level win saves real earned stars');
    assert.equal(profile.unlocked, 3, 'Skipped win does not cross an unplayed gap');
    assert.equal(profile.lastLevel, 42, 'Win points continue at the next level');
    assert.deepEqual(profile.inventory, { hammer: 6, shuffle: 3, moves: 1 });
    const earnedCoins = profile.coins;
    await openFlower(progress); await progress.locator('[data-action="result-map"]').click();
    await progress.locator('.map-heading [data-action="home"]').click();
    assert.equal(await progress.locator('.home-action [data-action="start"]').getAttribute('data-id'), '42');
    await progress.reload(); await progress.locator('.home-page').waitFor(); await instrument(progress);
    assert.equal(await progress.locator('.home-action [data-action="start"]').getAttribute('data-id'), '42', 'Continue level survives reload');
    assert.equal((await saved(progress)).coins, earnedCoins);
    assert.equal((await saved(progress)).stars[41], outcome.stars);
    await startHome(progress);
    assert.equal(await progress.evaluate(() => qaGame.config.id), 42);
    for (const [item, stock] of [['hammer', 6], ['shuffle', 3], ['moves', 1]]) {
      assert.match(await progress.locator(`.tool-button[data-item="${item}"]`).getAttribute('aria-label'), new RegExp(`库存 ${stock}`));
    }
    await use(progress, 'moves');
    assert.deepEqual((await saved(progress)).inventory, { hammer: 6, shuffle: 3, moves: 0 }, 'Next game consumes the remaining real item');
    await progress.evaluate(() => { qaGame.moves = 1; qaGame.progress = 0; qaGame.config.target = 9999; });
    await exchangeHint(progress); await progress.locator('.result-modal').waitFor();
    assert.equal(await progress.evaluate(() => qaGame.state), 'lost');
    assert.equal((await saved(progress)).lastLevel, 42, 'Failure keeps the selected level');
    await startGame(progress,'[data-action="retry"]'); await stable(progress);
    assert.equal(await progress.evaluate(() => qaGame.config.id), 42);
    assert.deepEqual(await progress.evaluate(() => qaGame.used), { hammer: 0, shuffle: 0, moves: 0 });
    assert.deepEqual((await saved(progress)).inventory, { hammer: 6, shuffle: 3, moves: 0 }, 'Retry never replenishes actual stock');
    await quit(progress); assert.equal((await saved(progress)).unlocked, 3);
    report.progression = { selectableLevels: selectable.length, temporaryAccess: true, formalFrontierPreserved: true,
      realRewardsAndStars: true, realInventoryConsumption: true, selectedLevelAndNextPersist: true, winLossRetryQuit: true };
    await progressionContext.close();
    assert.deepEqual(errors, [], 'No browser runtime errors');
    report.ok = true;
    console.log('PASS: single-screen layout, check-in below artwork, nearby floating guidance/discoveries, temporary access to all 50 real levels, earned rewards and persistent inventories.');
  } catch (error) {
    report.ok = false; report.error = error.stack; report.browserErrors = errors;
    if (activePage && !activePage.isClosed()) await activePage.screenshot({ path: path.join(output, 'experience-failure.png') }).catch(() => {});
    console.error(error.stack); process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(output, 'experience-report.json'), JSON.stringify(report, null, 2));
    await browser.close();
  }
})();
