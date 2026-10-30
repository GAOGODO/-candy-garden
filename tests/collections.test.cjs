const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const data=require('../collections-data.js'),seeds=require('../scripts/collection-seeds.cjs');
test('动物谱、树谱各50种真实独立物种，照片本地可用且保留CC署名来源',()=>{
 const hashes=new Set(),scientific=new Set();
 for(const category of ['animals','trees']){
  assert.equal(data[category].length,50);assert.equal(new Set(data[category].map(t=>t.name)).size,50);
  for(const [i,entry] of data[category].entries()){
   assert.equal(entry.id,i+1);assert.equal(entry.name,seeds[category][category==='trees'?entry.legacyId-1:i][0]);assert.ok(!scientific.has(entry.scientific));scientific.add(entry.scientific);
   for(const field of ['description','habitat','scientific','artist','attribution'])assert.ok(entry[field],`${category} ${i+1} ${field}`);
   assert.match(entry.source,/^https:\/\/www\.inaturalist\.org\/taxa\/\d+$/);assert.match(entry.license,/^CC/);assert.match(entry.photoSource,/^https:\/\//);assert.match(entry.licenseUrl,/^https:\/\/creativecommons\.org\//);
   const bytes=fs.readFileSync(path.join(__dirname,'..',entry.image));assert.ok(bytes.length>1000);assert.ok(bytes[0]===0xff&&bytes[1]===0xd8,'JPEG photo '+entry.image);const hash=crypto.createHash('sha256').update(bytes).digest('hex');assert.ok(!hashes.has(hash),entry.image);hashes.add(hash);
  }
 }
 assert.equal(hashes.size,100);
});

const C=require('../engine.js'),Flowers=require('../flowers.js');
test('花谱和树谱各50关按春夏秋冬单调排序，动物顺序不变',()=>{
 for(const entries of [Flowers.flowers,data.trees]){assert.equal(entries.length,50);let last=0;for(const entry of entries){assert.ok(entry.seasonOrder>=last);assert.ok(['春季','夏季','秋季','冬季'].includes(entry.season));last=entry.seasonOrder;}assert.equal(new Set(entries.map(e=>e.season)).size,4);}
 assert.equal(new Set(data.trees.map(e=>e.legacyId)).size,50);assert.equal(data.trees[0].name,'杏');assert.equal(data.animals[0].name,'大熊猫');
});
test('树谱重排按物种迁移旧收藏一次，不改变星级、解锁、库存或花动物收藏',()=>{
 const oldIds=[1,19,50],legacy={version:1,unlocked:7,lastLevel:7,coins:1210,stars:{1:3,6:2},inventory:{hammer:0,shuffle:7,moves:4},collections:{flowers:[1,6],animals:[2],trees:oldIds},selectedCollection:'trees'};
 const p=C.normalizeProfile(legacy);assert.equal(p.collectionOrderVersion,2);assert.deepEqual(p.collections.trees.map(id=>data.trees[id-1].legacyId).sort((a,b)=>a-b),oldIds);assert.equal(p.unlocked,7);assert.equal(p.coins,1210);assert.deepEqual(p.stars,legacy.stars);assert.deepEqual(p.inventory,legacy.inventory);assert.deepEqual(p.collections.flowers,[1,6]);assert.deepEqual(p.collections.animals,[2]);const again=C.normalizeProfile(JSON.parse(JSON.stringify(p)));assert.deepEqual(again.collections,p.collections);C.normalizeCollections(again);assert.deepEqual(again.collections,p.collections);
});
