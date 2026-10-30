// Download reusable photos once; gameplay never depends on a remote image request.
const fs=require('node:fs'),path=require('node:path');
const seeds=require('./collection-seeds.cjs'),root=path.resolve(__dirname,'..');
const cache=path.join(root,'.runtime','collection-data.json');
const result=fs.existsSync(cache)?JSON.parse(fs.readFileSync(cache,'utf8')):{animals:[],trees:[]};
const delay=ms=>new Promise(r=>setTimeout(r,ms));
let nextApiAt=0;
async function json(url){for(let n=0;n<4;n++){try{const time=Math.max(Date.now(),nextApiAt);nextApiAt=time+1100;await delay(Math.max(0,time-Date.now()));const r=await fetch(url,{signal:AbortSignal.timeout(25000)});if(!r.ok)throw Error(`HTTP ${r.status}`);return await r.json();}catch(e){if(n===3)throw e;await delay(2000*(n+1));}}}
async function photoBytes(url){for(let n=0;n<4;n++){try{const r=await fetch(url,{signal:AbortSignal.timeout(30000)});if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))throw Error('Photo unavailable');return Buffer.from(await r.arrayBuffer());}catch(e){if(n===3)throw e;await delay(1500*(n+1));}}}
(async()=>{
 const tasks=Object.entries(seeds).flatMap(([type,items])=>items.map((_,i)=>({type,i})));
 await Promise.all(Array.from({length:3},async()=>{while(tasks.length){const {type,i}=tasks.shift();
  const [name,scientific,description,habitat]=seeds[type][i],image=`${type==='animals'?'animal':'tree'}-${String(i+1).padStart(2,'0')}.jpg`;
  if(result[type][i] && fs.existsSync(path.join(root,image))){Object.assign(result[type][i],{name,description,habitat});continue;}
  const data=await json(`https://api.inaturalist.org/v1/taxa/autocomplete?q=${encodeURIComponent(scientific)}&rank=species&per_page=30`);
  const taxon=data.results.find(t=>t.name===scientific) || data.results.find(t=>t.matched_term===scientific);
  if(!taxon)throw Error(`No exact taxon: ${scientific}`);
  let photo=taxon.default_photo;
  if(!photo?.license_code){const full=await json(`https://api.inaturalist.org/v1/taxa/${taxon.id}`);photo=full.results[0]?.taxon_photos?.map(p=>p.photo).find(p=>p.license_code);}
  if(!photo?.license_code || !/^cc/.test(photo.license_code))throw Error(`No reusable photo: ${scientific}`);
  const url=photo.medium_url || photo.url.replace('/square.','/medium.');
  fs.writeFileSync(path.join(root,image),await photoBytes(url));
  result[type][i]={id:i+1,name,scientific:taxon.name,description,habitat,image,source:`https://www.inaturalist.org/taxa/${taxon.id}`,reference:taxon.wikipedia_url || `https://www.inaturalist.org/taxa/${taxon.id}`,photoSource:`https://www.inaturalist.org/photos/${photo.id}`,artist:photo.attribution_name || photo.attribution,license:photo.license_code.toUpperCase(),licenseUrl:photo.license_code==='cc0'?'https://creativecommons.org/publicdomain/zero/1.0/':`https://creativecommons.org/licenses/${photo.license_code.replace(/^cc-/,'')}/4.0/`,attribution:photo.attribution};
  fs.writeFileSync(cache,JSON.stringify(result,null,2));console.log(`${type} ${i+1}/50 ${name}`);await delay(1100);
 }}));
 fs.writeFileSync(path.join(root,'collections-data.js'),`(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CandyCollections=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){return ${JSON.stringify(result,null,2)};});\n`);
 fs.writeFileSync(path.join(root,'COLLECTION-SOURCES.md'),'# 动物谱与树谱资料、图片来源\n\n名称与分类经 iNaturalist 物种数据核对，简介为简短原创识别笔记。照片按条目所列 CC 许可使用；未修改原图。\n\n'+Object.entries(result).map(([type,items])=>`## ${type==='animals'?'动物谱':'树谱'}\n\n`+items.map(t=>`- ${t.id}. ${t.name}（${t.scientific}）：[分类资料](${t.source})；[原始照片](${t.photoSource})；${t.attribution}。`).join('\n')).join('\n\n'));
 console.log('Saved 100 collection entries and local photos.');
})().catch(e=>{console.error(e);process.exitCode=1;});
