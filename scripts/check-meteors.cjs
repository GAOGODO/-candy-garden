const {startGame}=require('./browser-actions.cjs');
// Real app regression. PLAYWRIGHT_MODULE / CHROME_PATH select an installed runtime.
// Only the engine's post-clear cascade loop is suppressed to isolate one wave;
// swaps, clear ranges, refill, UI input handling and app animation stay real.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.CANDY_URL || 'http://127.0.0.1:5197/';
const output = path.join(__dirname, '..', '.runtime');
const allTypes = ['row', 'col', 'bomb', 'rainbow', 'star', 'ice'];
fs.mkdirSync(output, { recursive: true });

async function prepare(page, scenario) {
  await page.evaluate(scenario => {
    const Original = Candy.Game;
    window.qaSwapCalls = 0;
    Candy.Game = class extends Original {
      constructor(id) {
        let seed = 179;
        super(id, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; });
        window.qaGame = this;
        this.config.target = 9999;
        this.board = Array.from({ length: 64 }, (_, i) => this.tile((i % 8 + Math.floor(i / 8) * 2) % this.config.colors));
        for (const [at, color] of [[0, 0], [1, 1], [2, 0], [3, 0]]) this.board[at] = this.tile(color);
        if (scenario === 'row') this.board[2].special = 'row';
        if (scenario === 'rainbow') { this.board[0] = this.tile(-2, 'rainbow'); this.board[1] = this.tile(2); }
        if(scenario.startsWith('rainbow-')) {this.board[0]=this.tile(-2,'rainbow');this.board[1]=this.tile(2,scenario.slice(8));}
        if (scenario === 'combo') {
          this.board[0].special = 'row'; this.board[1].special = 'col';
          this.board[9].special = 'bomb';
        }
        this.resolve = frames => {
          if (frames.some(frame => frame.kind === 'clear')) return false;
          const groups = Candy.findMatches(this.board);
          if (!groups.length) return false;
          this.combo = 1;
          this.clear(new Set(groups.flatMap(group => group.cells)), new Map(), frames,
            groups.map(group => ({ type: 'match', at: group.cells[0], cells: [...group.cells] })));
          this.fill(frames);
          return false;
        };
      }
      swap(a, b) {
        window.qaSwapCalls++;
        const result = super.swap(a, b);
        window.qaSwap = structuredClone(result);
        return result;
      }
    };
  }, scenario);
}

async function observe(page) {
 await page.evaluate(()=>{
  const original=CandyFeedback.timing;window.qaWaves=[];window.qaFallAt=null;
  CandyFeedback.timing=(frame,motion)=>{
   const plan=original(frame,motion),wave={plan,frame:structuredClone(frame),started:performance.now(),events:[],samples:[]};
   window.qaWave=wave;qaWaves.push(wave);
   if(plan.special && plan.travel)setTimeout(()=>{const before=qaSwapCalls;document.querySelector('[data-cell="0"]').click();document.querySelector('[data-cell="1"]').click();document.querySelector('.exit-button').click();wave.input={before,after:qaSwapCalls,modal:!!document.querySelector('.modal'),busy:document.querySelector('#board').getAttribute('aria-busy'),toolsDisabled:[...document.querySelectorAll('.tool-button')].every(n=>n.disabled)};},350);
   return plan;
  };
  const board=document.querySelector('#board');
  const sample=()=>{
   const wave=window.qaWave;if(!wave)return null;
   const overlay=document.querySelector('.candy-feedback-overlay'),matrix=overlay?.querySelector('.candy-fx-meteor>g')?.getCTM();
   const rect=board.closest('.board-wrap').getBoundingClientRect();
   return {bounds:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},at:performance.now()-wave.started,phase:board.dataset.phase,stage:board.dataset.stage,trigger:board.dataset.trigger,busy:board.getAttribute('aria-busy'),fx:overlay?.dataset.stage,meteorTypes:[...new Set([...(overlay?.querySelectorAll('[data-meteor]')||[])].map(n=>n.dataset.meteor))],starts:[...(overlay?.querySelectorAll('animateMotion')||[])].flatMap(n=>{try{return [n.getStartTime()];}catch{return [];}}),moving:overlay?.querySelectorAll('animateMotion').length||0,static:overlay?.querySelectorAll('.candy-fx-range').length||0,popping:board.querySelectorAll('.popping').length,
    original:wave.frame.removed.every(at=>board.querySelector(`[data-cell="${at}"]`).dataset.tileId===String(wave.frame.board[at]?.id)),
    priorGone:(wave.frame.removedBefore||[]).every(at=>!board.querySelector(`[data-cell="${at}"] .sweet`)),
    pendingAlive:(qaSwap.frames.find(f=>f.kind==='clear')?.effects||[]).filter(e=>['row','col','bomb','rainbow'].includes(e.type)&&!wave.frame.removedBefore?.includes(e.at)&&!wave.frame.removed.includes(e.at)).every(e=>!!board.querySelector(`[data-cell="${e.at}"] .sweet`)),
    point:matrix?{x:matrix.e,y:matrix.f}:null};
  };
  new MutationObserver(()=>{const state=sample();if(!state)return;const wave=qaWave;if(wave.events.at(-1)?.phase!==state.phase)wave.events.push(state);if(state.phase==='fall')qaFallAt=performance.now();}).observe(board,{childList:true,attributes:true,attributeFilter:['data-phase']});
  window.qaTimer=setInterval(()=>{const state=sample();if(state && state.phase!=='idle')qaWave.samples.push(state);},25);
 });
}

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});const report={cases:[],errors:[]};let page;
 try{
  for(const [scenario,motion] of [['row',true],['rainbow',true],['combo',true],['normal',true],['combo',false],['rainbow-row',true],['rainbow-col',true],['rainbow-bomb',true],['rainbow-row',false]]){
   const ctx=await browser.newContext({viewport:{width:390,height:752},reducedMotion:motion?'no-preference':'reduce'});
   await ctx.addInitScript(({allTypes})=>localStorage.setItem('candy-garden.profile.v1',JSON.stringify({version:1,guide:true,seenSpecials:allTypes,settings:{sound:false,motion:true}})),{allTypes});
   page=await ctx.newPage();page.on('pageerror',e=>report.errors.push(e.message));await page.goto(base);await page.locator('.home-page').waitFor();await prepare(page,scenario);await startGame(page,'.start-button');await page.waitForFunction(()=>document.querySelector('#board')?.getAttribute('aria-busy')==='false');await page.waitForTimeout(150);if(scenario==='combo') {await page.locator('[data-action=hint]').click();await page.waitForTimeout(150);}await observe(page);await page.evaluate(()=>{const r=document.querySelector('.board-wrap').getBoundingClientRect();window.qaStartBounds={x:r.x,y:r.y,width:r.width,height:r.height};});
   for(const at of [0,1])await page.locator(`[data-cell="${at}"]`).click();
   await page.waitForFunction(()=>window.qaWaves?.length>0);
   if((scenario==='rainbow'||scenario==='rainbow-row')&&motion){await page.waitForFunction(()=>document.querySelector('.candy-feedback-overlay')?.dataset.stage==='travel');await page.waitForTimeout(220);await page.screenshot({path:path.join(output,`meteor-travel-${scenario}.png`)});}
   await page.waitForFunction(()=>document.querySelector('#board')?.dataset.phase==='idle'&&document.querySelector('#board').getAttribute('aria-busy')==='false',null,{timeout:25000});
   const result=await page.evaluate(()=>{clearInterval(qaTimer);const raw=qaSwap.frames.find(f=>f.kind==='clear');const r=document.querySelector('.board-wrap').getBoundingClientRect();return {bounds:qaStartBounds,endBounds:{x:r.x,y:r.y,width:r.width,height:r.height},waves:qaWaves,fallAt:qaFallAt,expected:CandyFeedback.sequence(raw),raw,swapCalls:qaSwapCalls};});
   assert.equal(result.swapCalls,1);for(const bounds of [result.endBounds,...result.waves.flatMap(w=>w.samples.map(s=>s.bounds))])for(const k of ['x','y','width','height'])assert.ok(Math.abs(bounds[k]-result.bounds[k])<1,'Board outer bounds stay fixed through hints, preview, removal and refill: '+JSON.stringify({scenario,k,before:result.bounds,after:bounds}));
   assert.equal(result.waves.length,motion?result.expected.length:1,'Each real causal activation has one displayed stage');
   let total=0;
   for(let i=0;i<result.waves.length;i++){
    const wave=result.waves[i],clear=wave.events.find(e=>e.phase==='clear');assert.ok(clear,'Every stage reaches impact');
    assert.equal(clear.popping,wave.frame.removed.length);assert.ok(clear.at>=wave.plan.preview+wave.plan.travel-30&&clear.at<wave.plan.preview+wave.plan.travel+450);
    const end=i+1<result.waves.length?result.waves[i+1].started:result.fallAt;assert.ok(end-wave.started>=wave.plan.total-30,'The next effect waits for this effect to finish');total+=wave.plan.total;
    if(motion){assert.deepEqual([wave.frame.triggerType,wave.frame.activatedAt],[result.expected[i].triggerType,result.expected[i].activatedAt]);}
    if(wave.plan.special&&motion){
     const previews=wave.samples.filter(e=>e.phase==='preview');assert.ok(previews.length>5);assert.ok(previews.every(e=>e.original&&e.priorGone&&e.pendingAlive&&e.popping===0&&e.busy==='true'),'Original colors and pending specials survive until their own activation');
     const travel=previews.filter(e=>e.fx==='travel');assert.ok(travel.length>2&&travel.every(e=>e.moving>0));assert.notDeepEqual(travel[0].point,travel.at(-1).point);
     assert.deepEqual(wave.input,{before:1,after:1,modal:false,busy:'true',toolsDisabled:true});
    }
   }
   assert.ok(result.fallAt-result.waves[0].started>=total-40,'Refill waits for the entire causal chain');
   if(!motion)assert.equal(result.waves[0].plan.total,190);
   if(scenario==='row'&&motion)assert.deepEqual(result.waves.map(w=>w.frame.triggerType),['match','row']);
   if(scenario==='combo'&&motion)assert.deepEqual(result.waves.map(w=>w.frame.triggerType),['combo','bomb']);
   report.cases.push({scenario,motion,total,stages:result.waves.map(w=>({type:w.frame.triggerType,at:w.frame.activatedAt,causedBy:w.frame.causedBy,plan:w.plan,events:w.events.map(e=>({at:e.at,phase:e.phase}))})),bounds:result.bounds,endBounds:result.endBounds,fallAfter:result.fallAt-result.waves[0].started});await ctx.close();
  }
  assert.deepEqual(report.errors,[]);report.ok=true;console.log('PASS: simultaneous rainbow combinations and causal special stages, pending candies preserved, no resurrection, complete effects before refill, original target colors, input locks and reduced-motion fallback.');
 }catch(e){report.ok=false;report.error=e.stack;console.error(e.stack);process.exitCode=1;if(page&&!page.isClosed())await page.screenshot({path:path.join(output,'meteor-failure.png')}).catch(()=>{});}
 finally{fs.writeFileSync(path.join(output,'meteor-report.json'),JSON.stringify(report,null,2));await browser.close();}
})();

