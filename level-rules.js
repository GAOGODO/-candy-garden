(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CandyLevels = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const rhythm = ['轻松', '轻松', '普通', '普通', '小挑战', '舒缓', '进阶', '进阶', '困难', '章末挑战'];
  const movesOffset = [0, 0, -1, -1, 0, 2, 0, -1, -1, 0];
  const colorOffset = [0, 1, 3, 5, 0, -8, 4, 7, 10, 0];
  const iceOffset = [-2, -2, 0, 0, 0, -4, 2, 2, 2, 0];
  const colorTargets = [30, 36, 40, 44, 48], iceTargets = [10, 14, 18, 22, 26];
  const colorMoves = [25, 24, 24, 24, 24];
  const iceMoves = [15, 15, 14, 13, 13];
  // Later chapters add collectibles rather than squeezing both quantity and
  // travel time at once. The chapter finale still has the tighter allowance.
  const collectMoves = [25, 22, 24, 24, 24];
  const collectTargets = [3, 6, 7, 8, 9];
  const cells = Array.from({length:64}, (_, i) => i);
  const coordinates = i => [Math.floor(i / 8), i % 8];
  const distances = {
    center: i => { const [r,c]=coordinates(i); return Math.abs(r-3.5)+Math.abs(c-3.5); },
    corners: i => { const [r,c]=coordinates(i); return Math.min(r,7-r)+Math.min(c,7-c); },
    edges: i => { const [r,c]=coordinates(i); return Math.min(r,7-r,c,7-c); },
    horizontal: i => { const [r,c]=coordinates(i); return Math.abs(r-3.5)*8+Math.abs(c-3.5); },
    vertical: i => { const [r,c]=coordinates(i); return Math.abs(c-3.5)*8+Math.abs(r-3.5); }
  };
  const iceLayouts = {9:'corners',12:'center',18:'horizontal',21:'vertical',24:'corners',27:'edges',30:'edges',33:'center',36:'center',39:'corners',42:'center',48:'vertical'};
  const layoutNames = { center:'从中央向外解冻', corners:'照顾四角的冰块', edges:'沿边缘打开通路', horizontal:'用竖糖穿过横向冰带', vertical:'用横糖穿过纵向冰带' };
  function iceCells(shape, count) {
    // Interleave equally distant cells across all quadrants instead of clustering
    // a partial outer ring at one edge.
    const rank = i => { const [r,c]=coordinates(i); return (r<4?0:2)+(c<4?0:1); };
    return [...cells].sort((a,b) => distances[shape](a)-distances[shape](b) ||
      (Math.min(a,63-a)%4)-(Math.min(b,63-b)%4) || rank(a)-rank(b) || a-b).slice(0,count).sort((a,b)=>a-b);
  }
  function adjust(base) {
    const phase=(base.id-1)%10, chapter=base.chapterIndex;
    const config={...base,ice:[...base.ice],starScores:[...base.starScores],rhythm:phase+1,difficulty:rhythm[phase],rulesVersion:2};
    if(base.type==='color') {
      config.moves=Math.max(18,colorMoves[chapter]+movesOffset[phase]);
      config.target=colorTargets[chapter]+colorOffset[phase];
      config.strategy=phase===5?'宽裕步数，练习连锁':phase>=6?'先造特殊糖，再集中收集目标糖':'围绕目标颜色安排交换';
    } else if(base.type==='ice') {
      config.moves=base.id===30?10:Math.max(12,iceMoves[chapter]+movesOffset[phase]);
      config.target=base.id===30?24:Math.max(6,iceTargets[chapter]+iceOffset[phase]);
      config.iceLayout=iceLayouts[base.id] || 'center';
      config.ice=iceCells(config.iceLayout,config.target);
      config.strategy=layoutNames[config.iceLayout];
    } else {
      config.moves=collectMoves[chapter]-(phase===9?(chapter===1?1:2):0);
      config.moves=Math.max(18,config.moves);
      config.target=collectTargets[chapter]+(phase===9?1:0);
      config.collectStart=phase===9?[4,2,5,1,6][chapter]:[11,13,10,14,9][chapter];
      const column=config.collectStart%8;
      config.collectColumns=phase===9?[column,(column+3)%8,(column+5)%8]:[column,column===7?6:column+1];
      config.strategy=phase===9?'兼顾三条落点通道，及时清空小熊糖下方':'先造竖糖，集中打开两条小熊糖通路';
    }
    config.openingTemplate=base.id%5===0?'stripe-path':null;
    return config;
  }
  function hasMatch(board) {
    for(let i=0;i<64;i++) if((i%8<6 && board[i]===board[i+1] && board[i]===board[i+2]) ||
      (i<48 && board[i]===board[i+8] && board[i]===board[i+16])) return true;
    return false;
  }
  function openingColors(config, random=Math.random) {
    if(!config.openingTemplate)return null;
    // Each challenge has a stable layout with a visible four-candy setup. Only
    // its color palette varies, so the strategic route survives random starts.
    let seed=(0x9e3779b9 ^ config.id*1087)>>>0;
    const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    const col=config.type==='collect'?config.collectStart%8:1;
    const neighbor=col===7?col-1:col+1;
    const center=5*8+col;
    let board;
    for(let attempt=0;attempt<300;attempt++) {
      board=[];
      for(let i=0;i<64;i++) {
        const options=Array.from({length:config.colors},(_,c)=>c).filter(c=>
          !(i%8>1 && board[i-1]===c && board[i-2]===c) && !(i>15 && board[i-8]===c && board[i-16]===c));
        board.push(options[Math.floor(next()*options.length)]);
      }
      // A one-step vertical four match creates a stripe under the collectible.
      for(const row of [3,4,6])board[row*8+col]=0;
      board[center]=1;board[5*8+neighbor]=0;
      // Bound the line at four and prevent an accidental L/T intersection.
      // The opening teaches a vertical stripe, never a random bomb/rainbow.
      board[2*8+col]=2;board[7*8+col]=2;
      for(const side of [col-1,col+1])if(side>=0&&side<8&&side!==neighbor)board[5*8+side]=2;
      if(!hasMatch(board))break;
    }
    const palette=Array.from({length:config.colors},(_,i)=>i);
    for(let i=palette.length-1;i>0;i--) { const j=Math.floor(random()*(i+1));[palette[i],palette[j]]=[palette[j],palette[i]]; }
    return board.map(color=>palette[color]);
  }
  return {adjust,openingColors,iceCells,rhythm:[...rhythm]};
});
