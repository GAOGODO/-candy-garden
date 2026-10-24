const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = (process.env.CANDY_URL || 'http://192.168.2.39:5198/').replace(/\/+$/, '');
const out = path.join(__dirname, '..', '.runtime');
const key = 'candy-garden.profile.v1';
async function idle(page) { await page.waitForFunction(() => document.querySelector('#board')?.getAttribute('aria-busy') === 'false' && !document.querySelector('.modal')); }
async function profile(page) { return page.evaluate(async key => (await (await CandyProfiles(Candy,key)).read()).profile, key); }
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}) });
  const errors = [];
  try {
    for (const [width,height] of [[1440,900],[390,752],[320,480]]) {
      const context = await browser.newContext({ viewport: { width,height }, reducedMotion: 'reduce' });
      await context.addInitScript(() => localStorage.setItem('candy-garden.profile.v1', JSON.stringify({ version:1,guide:true,lastLevel:2,coins:1980,inventory:{hammer:2,shuffle:2,moves:2},seenSpecials:['row','col','bomb','rainbow','star','ice'] })));
      const page = await context.newPage(); page.on('pageerror',error=>errors.push(error.message));
      await page.goto(base); await page.locator('.home-page').waitFor();
      await page.evaluate(() => {
        const Original = Candy.Game;
        Candy.Game = class extends Original {
          constructor(id) {
            super(id,Math.random,{randomDrops:false}); window.qaGame = this; this.ice = new Set();
            this.board = Array.from({length:64},(_,i)=>this.tile((i%8+Math.floor(i/8)*2)%this.config.colors));
            for (const [i,color] of [[0,0],[1,1],[2,0],[3,0]]) this.board[i]=this.tile(color);
            for (const [i,drop] of [[10,'hammer'],[11,'shuffle'],[4,'moves']]) this.board[i]={...this.tile(-3),drop};
            let seed=34; this.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
          }
        };
      });
      await page.locator('.start-button').click(); await idle(page);
      assert.equal(await page.locator('.board-tool>.candy-tool').count(),3);
      assert.equal(await page.locator('.tool-tray .candy-tool').count(),3);
      assert.equal(await page.locator('.cell:has(.board-tool)>.sweet').count(),0);
      const art = await page.locator('.board-tool').evaluateAll(nodes=>nodes.map(node=>{
        const box=node.getBoundingClientRect(),svg=node.querySelector('svg').getBoundingClientRect();
        return {background:getComputedStyle(node).backgroundColor,cellBackground:getComputedStyle(node.parentElement).backgroundColor,
          svgWidth:svg.width,boxWidth:box.width,contained:svg.left>=box.left-1&&svg.right<=box.right+1};
      }));
      const normalBackgrounds = await page.locator('.cell:not(:has(.board-tool))').evaluateAll(nodes=>[...new Set(nodes.map(n=>getComputedStyle(n).backgroundColor))]);
      for (const item of art) { assert.equal(item.background,'rgba(0, 0, 0, 0)'); assert.ok(normalBackgrounds.includes(item.cellBackground)); assert.ok(item.contained&&item.svgWidth>15); }
      assert.equal(await page.locator('#app').evaluate(n=>n.scrollWidth>n.clientWidth),false);
      await page.screenshot({path:path.join(out,`tool-art-${width}-${height}.png`)});
      if (width===390) await page.locator('.board-wrap').screenshot({path:path.join(out,'tool-art-board.png')});
      for (const item of ['hammer','shuffle','moves']) {
        await page.locator(`.tool-button[data-item="${item}"]`).click();
        await page.locator(`.tool-emblem>.candy-tool-${item}`).waitFor();
        assert.equal(await page.locator('.tool-emblem').evaluate(n=>getComputedStyle(n).backgroundColor),'rgba(0, 0, 0, 0)');
        if (width===390) await page.screenshot({path:path.join(out,`tool-art-modal-${item}.png`)});
        await page.locator('.modal-close').click(); await idle(page);
      }
      const before = await profile(page);
      for (const i of [0,1]) await page.locator(`[data-cell="${i}"]`).click();
      await idle(page);
      const after = await profile(page);
      for (const item of ['hammer','shuffle','moves']) assert.equal(after.inventory[item],before.inventory[item]+1);
      await context.close();
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: 三种道具的棋盘/库存/弹窗共用糖果造型，无黄色底板；桌面、手机、短屏无溢出，领取库存不变。');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
