'use strict';
// Deterministic search produces replayable witnesses. It proves a legal path for
// sampled seeds, not a human win rate or that every random refill is solvable.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const C=require('../engine.js');
const OUTPUT=path.resolve(__dirname,'../.runtime/level-balance-report.json');
function rng(seed) {
  let state=seed>>>0;
  const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  random.state=()=>state;random.restore=value=>{state=value>>>0;};return random;
}
function clone(game) {
  const copy=Object.create(C.Game.prototype);
  for(const key of Object.keys(game)) {
    if(key==='random')continue;
    const value=game[key];copy[key]=value instanceof Set?new Set(value):value&&typeof value==='object'?structuredClone(value):value;
  }
  copy.random=rng(game.random.state());return copy;
}
function moves(game) {
  const result=[];
  for(let a=0;a<64;a++)for(const b of [a+1,a+8]) {
    if(b>=64||!game.canSwap(a,b))continue;
    if(game.isCombo(a,b)){result.push([a,b]);continue;}
    [game.board[a],game.board[b]]=[game.board[b],game.board[a]];
    const legal=C.findMatches(game.board).length>0;
    [game.board[a],game.board[b]]=[game.board[b],game.board[a]];
    if(legal)result.push([a,b]);
  }
  return result;
}
function value(game) {
  if(game.state==='won')return 1e8+game.moves*1000;
  if(game.state==='lost')return -1e8+game.progress*1000;
  const power={row:28,col:34,bomb:30,rainbow:70};
  const specials=game.board.reduce((sum,t)=>sum+(power[t.special]||0),0);
  let objective=game.progress*1000;
  if(game.config.type==='collect') {
    objective+=game.board.reduce((sum,t,i)=>sum+(t.special==='star'?Math.pow(Math.floor(i/8)+1,2)*12:0),0);
    objective+=game.spawned*35;
  }
  return objective+specials+game.score*.003+game.moves*2;
}
function candidates(game) {
  return moves(game).map(pair=>{const next=clone(game);assert.equal(next.swap(...pair).valid,true);return {pair,next,value:value(next)};})
    .sort((a,b)=>b.value-a.value);
}
function solve(id,seed,{depth=1}={}) {
  let game=new C.Game(id,rng(seed),{randomDrops:false});
  const actions=[];
  while(game.state==='playing') {
    const options=candidates(game);assert.ok(options.length,`level ${id}: no legal move`);
    let selected=options[0];
    if(depth>1 && selected.next.state!=='won') {
      // The bounded two-ply branch follows the strongest immediate alternatives.
      let best=-Infinity;
      for(const candidate of options.slice(0,6)) {
        const future=candidate.next.state==='playing'?candidates(candidate.next)[0]?.value??candidate.value:candidate.value;
        const score=future+candidate.value*.06;
        if(score>best){best=score;selected=candidate;}
      }
    }
    actions.push(selected.pair);game=selected.next;
  }
  return {id,seed,depth,won:game.state==='won',movesUsed:actions.length,movesLeft:game.moves,progress:game.progress,target:game.config.target,actions,used:game.used};
}
function replay(witness) {
  const game=new C.Game(witness.id,rng(witness.seed),{randomDrops:false});
  for(const pair of witness.actions)assert.equal(game.swap(...pair).valid,true);
  assert.equal(game.state,'won');assert.deepEqual(game.used,{hammer:0,shuffle:0,moves:0});
  assert.equal(game.moves,witness.movesLeft);assert.equal(game.progress,witness.progress);
  return true;
}
async function main() {
  assert.equal(C.levelConfig(10).openingTemplate,'stripe-path','engine must integrate level-rules.js first');
  const challenges=Array.from({length:10},(_,i)=>(i+1)*5), attempts=[],witnesses=[];
  const levels=process.argv.includes('--all')?Array.from({length:50},(_,i)=>i+1):challenges;
  const sample=process.argv.includes('--sample');
  for(const id of levels) {
    let witness;
    for(let attempt=0;attempt<(sample?8:12);attempt++) {
      const seed=id*1000+attempt+1,depth=sample?2:attempt<6?1:2;
      const result=solve(id,seed,{depth});attempts.push({...result,actions:undefined});
      if(result.won){replay(result);if(!witness){witness=result;witnesses.push(witness);}if(!sample)break;}
    }
    const outcomes=attempts.filter(a=>a.id===id);
    console.log(`Level ${id}: ${witness?`${witness.movesUsed} / ${C.levelConfig(id).moves} legal swaps, seed ${witness.seed}`:'NO WITNESS'}; ${outcomes.filter(a=>a.won).length}/${outcomes.length} searched seeds won`);
  }
  const report={generatedAt:new Date().toISOString(),method:'Deterministic bounded search of real Game.swap transitions; refill RNG is visible to the search. All winning paths are independently replayed with random inventory drops disabled and zero inventory use.',scope:'A fixed-seed algorithm sample and reproducible legal no-inventory routes. This is not a human win rate, nor a guarantee for all random sequences.',fixedSample:sample,levels,attempts,witnesses,missing:levels.filter(id=>!witnesses.some(w=>w.id===id)),configurations:Array.from({length:50},(_,i)=>C.levelConfig(i+1))};
  fs.mkdirSync(path.dirname(OUTPUT),{recursive:true});fs.writeFileSync(OUTPUT,JSON.stringify(report,null,2));
  assert.deepEqual(report.missing,[],'Every sampled level must have a verified no-inventory solution');
  console.log(`Verified ${witnesses.length} replayable no-inventory wins. Report: ${OUTPUT}`);
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={rng,clone,moves,solve,replay};
