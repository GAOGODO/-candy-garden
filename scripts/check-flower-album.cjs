const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const report={cases:[],errors:[]},key='candy-garden.profile.v1',out=path.join(__dirname,'..','.runtime');
async function profile(p){return p.evaluate(async key=>(await(await CandyProfiles(Candy,key)).read()).profile,key);}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let p;try{
 for(const [width,height,mode]of [[390,752,'mixed'],[320,480,'mixed'],[320,568,'empty'],[390,752,'all']]){
  const stars=mode==='empty'?{}:mode==='all'?Object.fromEntries(Array.from({length:50},(_,i)=>[i+1,i%3+1])):{1:3,2:2,15:1,50:3},count=Object.keys(stars).length;
  const c=await b.newContext({viewport:{width,height},reducedMotion:'reduce'});await c.addInitScript(({key,stars})=>localStorage.setItem(key,JSON.stringify({version:1,guide:true,lastLevel:6,stars,coins:2035,seenSpecials:['row','col','bomb','rainbow','star','ice']})),{key,stars});
  p=await c.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(process.env.CANDY_URL||'http://127.0.0.1:5197/');await p.locator('.journey-preview [data-action=levels]').click();const before=await profile(p),mapId=await p.locator('.level-path .current').getAttribute('data-id');
  const counter=p.locator('.flower-collection');assert.equal((await counter.innerText()).trim(),`花卡${count}/50`);assert.equal(await p.locator('.map-title-main .flower-collection').count(),1);assert.equal(await p.locator('.map-bottom .flower-collection').count(),0);assert.equal(await counter.locator('svg').count(),0);assert.equal(await counter.locator('b').innerText(),String(count));await counter.focus();await p.keyboard.press('Enter');await p.locator('.flower-album-modal').waitFor();
  assert.equal(await p.locator('.album-card').count(),50);assert.equal(await p.locator('.album-card.collected').count(),count);assert.equal(await p.locator('.album-card.unknown:disabled').count(),50-count);assert.equal(await p.locator('.album-card.unknown img').count(),0);
  assert.deepEqual(await p.locator('.album-card').evaluateAll(ns=>ns.map(n=>Number(n.dataset.id))),Array.from({length:50},(_,i)=>i+1));
  const fits=await p.locator('.flower-album-modal').evaluate(n=>{const r=n.getBoundingClientRect(),s=n.closest('.portrait-shell').getBoundingClientRect();return r.top>=s.top-1&&r.bottom<=s.bottom+1&&r.left>=s.left-1&&r.right<=s.right+1&&n.scrollHeight<=n.clientHeight+1;});assert.ok(fits);
  if(mode!=='empty'){
   await p.locator('.album-photo').evaluateAll(ns=>Promise.all(ns.filter(n=>{const r=n.getBoundingClientRect(),g=n.closest('.flower-album-grid').getBoundingClientRect();return r.bottom>g.top&&r.top<g.bottom;}).map(n=>n.decode())));
   await p.screenshot({path:path.join(out,`flower-album-${width}-${mode}.png`)});
   const last=p.locator('.album-card[data-id="50"]');await last.scrollIntoViewIfNeeded();const scroll=await p.locator('.flower-album-grid').evaluate(n=>n.scrollTop);assert.ok(scroll>0);await last.click();await p.locator('.flower-modal').waitFor();assert.equal(await p.locator('#modal-title').innerText(),'蜡梅');assert.equal(await p.locator('.flower-modal .modal-actions').count(),0);assert.equal(await p.locator('.modal').count(),1);
   await p.keyboard.press('Escape');await p.locator('.flower-album-modal').waitFor();assert.ok(Math.abs(await p.locator('.flower-album-grid').evaluate(n=>n.scrollTop)-scroll)<2);assert.equal(await p.locator('.album-card[data-id="50"]').evaluate(n=>document.activeElement===n),true);
   await p.locator('.album-card[data-id="1"]').click();assert.equal(await p.locator('#modal-title').innerText(),'迎春花');await p.locator('.flower-modal .modal-close').click();await p.locator('.flower-album-modal').waitFor();
  }else{await p.screenshot({path:path.join(out,`flower-album-${width}-${mode}.png`)});}
  await p.locator('.flower-album-modal .modal-close').click();await p.locator('.map-page').waitFor();assert.equal(await p.locator('.modal').count(),0);assert.equal(await counter.evaluate(n=>document.activeElement===n),true);assert.equal(await p.locator('.level-path .current').getAttribute('data-id'),mapId);assert.deepEqual(await profile(p),before);
  report.cases.push({width,height,mode,collected:count,slots:50,scrollAndFocusRestored:true,profileUnchanged:true});await c.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: flower collection opens all 50 slots, correct locked/collected states, detail return restores scroll/focus, empty/full albums and small-screen bounds.');
 }catch(e){report.error=e.stack;console.error(e.stack);process.exitCode=1;if(p&&!p.isClosed())await p.screenshot({path:path.join(out,'flower-album-failure.png')}).catch(()=>{});}finally{fs.writeFileSync(path.join(out,'flower-album-report.json'),JSON.stringify(report,null,2));await b.close();}})();
