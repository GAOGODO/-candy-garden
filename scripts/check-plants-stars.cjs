const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{openFlower}=require('./browser-actions.cjs');
const out=path.join(__dirname,'..','.runtime'),report={cases:[],errors:[]};
async function idle(p){await p.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false'&&!document.querySelector('.modal'));}
async function fixtureWin(p,score){await p.evaluate(score=>{
 qaGame.randomDrops=false;qaGame.board=Array.from({length:64},(_,i)=>qaGame.tile((i%8+Math.floor(i/8)*2)%qaGame.config.colors));for(const [at,color]of [[0,0],[1,1],[2,0],[3,0]])qaGame.board[at]=qaGame.tile(color);
 let seed=34;qaGame.random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};qaGame.score=score;qaGame.moves=1;qaGame.config.target=0;window.qaFills=[];
},score);for(const i of [0,1])await p.locator(`[data-cell="${i}"]`).click();await p.locator('.result-modal[data-entrance=complete]').waitFor();}
(async()=>{const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});let p;try{
 for(const [width,height,motion]of [[390,752,true],[320,480,true],[320,480,false]]){
  const ctx=await b.newContext({viewport:{width,height},reducedMotion:motion?'no-preference':'reduce'});await ctx.addInitScript(()=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,lastLevel:1,seenSpecials:['row','col','bomb','rainbow','star','ice']})));
  p=await ctx.newPage();p.on('pageerror',e=>report.errors.push(e.message));await p.goto(process.env.CANDY_URL||'http://127.0.0.1:5197/');await p.locator('.home-page').waitFor();
  await p.evaluate(()=>{const O=Candy.Game;Candy.Game=class extends O{constructor(...args){super(...args);window.qaGame=this;}};const animate=Element.prototype.animate;Element.prototype.animate=function(frames,options){const a=animate.call(this,frames,options);if(this.matches('.star-color')){a.pause();a.currentTime=0;window.qaFills.push({a,options});}return a;};});
  await p.locator('.start-button').click();await idle(p);const starCases=[];
  for(const [score,stars]of [[1000,1],[15000,2],[24000,3]]){
   await fixtureWin(p,score);assert.equal(await p.evaluate(()=>qaGame.stars),stars);assert.equal(await p.locator('.settlement-star[data-earned=true]').count(),stars);
   if(motion){
    const plan=await p.evaluate(()=>qaFills.map(x=>({duration:x.options.duration,delay:x.options.delay})));assert.deepEqual(plan,Array.from({length:stars},(_,i)=>({duration:320,delay:100+i*360})));
    const clips=await p.evaluate(()=>[...document.querySelectorAll('.star-color')].map(n=>parseFloat(getComputedStyle(n).clipPath.replace('inset(',''))));assert.ok(clips.every(n=>n===100),'All three begin without gold');
    for(let filled=1;filled<=stars;filled++){
     const state=await p.evaluate(time=>{for(const x of qaFills)x.a.currentTime=time;return [...document.querySelectorAll('.star-color')].map(n=>parseFloat(getComputedStyle(n).clipPath.replace('inset(','')));},100+(filled-1)*360+320);
     assert.ok(state.slice(0,filled).every(n=>n===0));assert.ok(state.slice(filled).every(n=>n===100),'Unreached stars stay empty');
     if(width===390&&stars===3)await p.screenshot({path:path.join(out,`rating-fill-${filled}.png`)});
    }
    await p.evaluate(()=>{for(const x of qaFills)x.a.play();});await p.waitForFunction(()=>document.querySelector('.result-stars')?.dataset.phase==='complete');
   }else{assert.equal(await p.evaluate(()=>qaFills.length),0);assert.equal(await p.locator('.result-stars').getAttribute('data-phase'),'complete');}
   const before=await p.evaluate(()=>qaFills.length);await openFlower(p);await p.locator('.flower-photo').evaluate(n=>n.decode());
   await p.locator('.flower-modal .modal-close').click();assert.equal(await p.evaluate(()=>qaFills.length),before,'Same settlement never replays its fill');assert.equal(await p.locator('.result-stars').getAttribute('data-phase'),'complete');
   starCases.push({stars,score:await p.evaluate(()=>qaGame.score)});
   if(stars<3){await openFlower(p);await p.locator('[data-action=result-map]').click();await p.locator('.level-path [data-id="1"]').click();await require('./browser-actions.cjs').dismissMapFlower(p);await p.locator('.map-bottom [data-action=start]').click();await idle(p);}
  }
  const plantCases=[];
  for(let id=1;id<=50;id++){
   await p.evaluate(id=>{qaGame.config.id=id;},id);await openFlower(p);const flower=await p.evaluate(id=>CandyFlowers.forLevel(id),id);
   assert.equal(await p.locator('#modal-title').innerText(),flower.name);assert.equal(await p.locator('.flower-scientific').innerText(),flower.scientific);assert.ok((await p.locator('.flower-story').innerText()).length>25);assert.equal(await p.locator('.flower-facts dt').count(),2);
   await p.locator('.flower-photo').evaluate(n=>n.decode());assert.equal(await p.locator('.flower-photo').evaluate(n=>n.naturalWidth>0),true);
   const fits=await p.locator('.flower-modal').evaluate(n=>{const r=n.getBoundingClientRect(),s=n.closest('.portrait-shell').getBoundingClientRect();return r.top>=s.top-1&&r.bottom<=s.bottom+1&&n.scrollHeight<=n.clientHeight+1;});assert.ok(fits,`Plant ${id} fits ${width}x${height}`);
   if([1,3,10].includes(id))await p.screenshot({path:path.join(out,`plant-card-${id}-${width}-${motion}.png`)});
   await p.locator('.flower-sources summary').click();assert.equal(await p.locator('.flower-sources[open] a').count(),4);assert.ok((await p.locator('.flower-sources').innerText()).includes(flower.artist),`Plant ${id} author: ${JSON.stringify(flower.artist)}; rendered: ${await p.locator('.flower-sources').innerText()}`);
   for(const href of await p.locator('.flower-sources a').evaluateAll(ns=>ns.map(n=>n.href)))assert.match(href,/^https:\/\//);
   plantCases.push(flower.name);await p.locator('.flower-modal .modal-close').click();
  }
  report.cases.push({width,height,motion,stars:starCases,plants:plantCases});await ctx.close();
 }
 assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: new 1/2/3-star cutoffs, ordered one-time color fills, reduced motion, fifty real plant profiles, photos, source credits and small-screen layouts.');
}catch(e){report.ok=false;report.error=e.stack;console.error(e);process.exitCode=1;if(p&&!p.isClosed())await p.screenshot({path:path.join(out,'plants-stars-failure.png')}).catch(()=>{});}finally{fs.writeFileSync(path.join(out,'plants-stars-report.json'),JSON.stringify(report,null,2));await b.close();}})();
