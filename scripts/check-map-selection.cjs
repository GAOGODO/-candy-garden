const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const report={cases:[],errors:[]},out=path.join(__dirname,'..','.runtime');
async function saved(p){return p.evaluate(async()=>(await(await CandyProfiles(Candy,'candy-garden.profile.v1')).read()).profile);}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});try{
 for(const [width,height]of [[390,752],[320,480]]){
  const c=await b.newContext({viewport:{width,height},reducedMotion:'reduce'});await c.addInitScript(()=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,lastLevel:6,coins:1755,stars:{1:3,2:3,3:3,4:3,5:3},inventory:{hammer:1,shuffle:2,moves:0},seenSpecials:['row','col','bomb','rainbow','star','ice']})));
  const p=await c.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(process.env.CANDY_URL||'http://127.0.0.1:5197/');await p.locator('.home-page').waitFor();
  await p.evaluate(()=>{const O=Candy.Game;window.qaStarts=0;Candy.Game=class extends O{constructor(...args){super(...args);window.qaStarts++;window.qaGame=this;}};});
  await p.locator('.journey-preview [data-action=levels]').click();const before=await saved(p);
  for(let chapter=0;chapter<5;chapter++){
   if(chapter)await p.locator('[data-action=chapter][data-delta="1"]').click();
   for(let id=chapter*10+1;id<=chapter*10+10;id++){
    await p.locator(`.level-path [data-id="${id}"]`).click();
    await require('./browser-actions.cjs').dismissMapFlower(p);assert.equal(await p.locator('.map-page').count(),1,'Selecting does not leave the map');assert.equal(await p.locator('.play-page,.level-modal').count(),0);assert.equal(await p.evaluate(()=>qaStarts),0);
    assert.equal(await p.locator('.map-bottom [data-action=start]').getAttribute('data-id'),String(id));assert.equal(await p.locator('.map-bottom [data-action=start]').innerText(),`挑战第 ${id} 关`);
    assert.equal(await p.locator('.level-path .current').getAttribute('data-id'),String(id));assert.equal(await p.locator('.level-path [aria-pressed=true]').count(),1);
   }
  }
  await p.locator('.level-path [data-id="49"]').focus();await p.keyboard.press('Enter');assert.equal(await p.locator('.map-bottom [data-action=start]').getAttribute('data-id'),'49');assert.equal(await p.evaluate(()=>qaStarts),0);
  assert.deepEqual(await saved(p),before,'Only selecting leaves save, energy, inventory and progression unchanged');
  for(let i=0;i<4;i++)await p.locator('[data-action=chapter][data-delta="-1"]').click();
  await p.locator('.level-path [data-id="5"]').click();await p.screenshot({path:path.join(out,`map-selection-${width}.png`)});
  await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false');
  assert.equal(await p.evaluate(()=>qaGame.config.id),5);assert.equal(await p.evaluate(()=>qaStarts),1);assert.equal((await saved(p)).lastLevel,5);
  assert.deepEqual((await saved(p)).inventory,before.inventory);assert.equal((await saved(p)).coins,before.coins);
  await p.locator('.challenge-button').click();await p.locator('[data-action=quit]').click();await p.locator('.map-page').waitFor();assert.equal(await p.locator('.level-path .current').getAttribute('data-id'),'5');
  await p.locator('.level-path [data-id="9"]').click();assert.equal(await p.evaluate(()=>qaStarts),1);await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await p.locator('#board').waitFor();assert.equal(await p.evaluate(()=>qaGame.config.id),9);assert.equal(await p.evaluate(()=>qaStarts),2);
  report.cases.push({width,height,selected:50,keyboard:true,noSelectionSideEffects:true,started:[5,9]});await c.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: all 50 map nodes select without entering, live CTA/highlight, keyboard, unchanged save and correct explicit entry/return.');
}catch(e){report.failure=e.stack;throw e;}finally{fs.writeFileSync(path.join(out,'map-selection-report.json'),JSON.stringify(report,null,2));await b.close();}})();
