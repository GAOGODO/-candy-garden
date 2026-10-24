const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const base=process.env.CANDY_URL||'http://192.168.2.39:5198/';
const out=path.join(__dirname,'..','.runtime');
async function profile(p){return p.evaluate(async()=>(await(await CandyProfiles(Candy,'candy-garden.profile.v1')).read()).profile);}
async function phase(p,value){await p.waitForFunction(value=>document.querySelector('.hero-match-board')?.dataset.demoPhase===value,value);}
async function running(p){return p.evaluate(()=>document.getAnimations().filter(a=>a.effect?.target?.closest('.hero-match-board')&&a.playState==='running').length);}
(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const errors=[],report=[];
 try{
  for(const[width,height]of[[390,752],[320,480],[1440,900]]){
   const context=await browser.newContext({viewport:{width,height},reducedMotion:'no-preference'});
   await context.addInitScript(()=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,settings:{sound:false,motion:true},seenSpecials:['row','col','bomb','rainbow','star','ice']})));
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base);await phase(page,'ready');
   const before=await profile(page),button=await page.locator('.start-button').boundingBox(),panel=await page.locator('.welcome-panel').boundingBox();
   await page.evaluate(()=>{window.qaHeroPhases=[];const board=document.querySelector('.hero-match-board');new MutationObserver(()=>{const phase=board.dataset.demoPhase;if(qaHeroPhases.at(-1)!==phase)qaHeroPhases.push(phase);}).observe(board,{attributes:true,attributeFilter:['data-demo-phase']});});
   assert.equal(await page.locator('.art-candy').count(),9);
   assert.equal(await page.locator('.ground-candy').count(),6);
   await phase(page,'match');
   const colors=await page.locator('.hero-piece').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.color)));
   assert.deepEqual(colors.slice(0,3),[0,0,0]);assert.equal(colors[5],3);
   await page.screenshot({path:path.join(out,`hero-match-${width}-${height}.png`)});
   await phase(page,'settled');
   assert.deepEqual(await page.locator('.hero-piece').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.color))),[1,5,0,4,2,3,1,5,3]);
   const seen=await page.evaluate(()=>qaHeroPhases);
   for(const expected of ['swap','match','clear','refill','settled'])assert.ok(seen.includes(expected),JSON.stringify(seen));
   assert.deepEqual(await page.locator('.start-button').boundingBox(),button);
   assert.deepEqual(await page.locator('.welcome-panel').boundingBox(),panel);
   assert.deepEqual(await profile(page),before,'演示不能修改金币、库存、星级或存档');
   const geometry=await page.locator('.art-candy').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect(),h=n.closest('.welcome-panel').getBoundingClientRect();return r.left>=h.left&&r.right<=h.right&&r.top>=h.top&&r.bottom<=h.bottom;}));
   assert.ok(geometry.every(Boolean));
   if(width===390){
    await phase(page,'ready');
    await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
    await phase(page,'match');assert.equal(await running(page),0);
    await page.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'));});await phase(page,'ready');
    await page.locator('[data-action=settings]').click();await phase(page,'match');assert.equal(await running(page),0);
    await page.locator('[data-action=toggle-motion]').click();await page.locator('.modal-close').click();await phase(page,'match');
    await page.waitForTimeout(750);assert.equal(await running(page),0);
    await page.screenshot({path:path.join(out,'hero-match-static.png')});
    await page.locator('[data-action=settings]').click();await page.locator('[data-action=toggle-motion]').click();await page.locator('.modal-close').click();await phase(page,'ready');
    await page.emulateMedia({reducedMotion:'reduce'});await phase(page,'match');assert.equal(await running(page),0);
    await page.emulateMedia({reducedMotion:'no-preference'});await phase(page,'ready');
   }
   await page.locator('.start-button').click();await page.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false');
   assert.equal(await page.locator('.hero-match-board').count(),0);assert.equal(await page.locator('.cell').count(),64);
   report.push({width,height,seen,matchingColors:colors.slice(0,3),fixedLayout:true,noProfileMutation:true});
   await context.close();
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'hero-match-report.json'),JSON.stringify(report,null,2));
  console.log('PASS: 首页交换、三连、消除补齐；九颗糖及六颗散糖、稳定布局、存档不变；隐藏/弹窗/设置/减少动态可停止，正常入场。');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
