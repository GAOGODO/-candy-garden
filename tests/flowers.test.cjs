const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),F=require('../flowers.js');
test('50关使用规范植物名、学名、真实基本信息及带授权的对应照片',()=>{
 const names=new Set(),scientific=new Set(),hashes=new Set();let season=0;
 const seen=new Set();
 for(let id=1;id<=50;id++){
  const c=F.forLevel(id);assert.ok(!names.has(c.name));names.add(c.name);assert.ok(!scientific.has(c.scientific));scientific.add(c.scientific);assert.match(c.scientific,/^[A-Z][a-z]+ (?:× )?[a-z]+$/);assert.ok(c.seasonOrder>=season);season=c.seasonOrder;assert.ok(c.season);assert.ok(c.description.length>25);assert.ok(c.bloom&&c.habitat);
  assert.match(c.source,/^https:\/\//);assert.match(c.reference,/^https:\/\//);assert.ok(c.artist);assert.match(c.license,/^(CC|Public domain)/);assert.match(c.licenseUrl,/^https:\/\//);assert.match(c.photoSource,/^https:\/\//);
  const file=path.join(__dirname,'..',c.image);assert.ok(fs.existsSync(file));assert.ok(fs.statSync(file).size>1000);seen.add(c.image);hashes.add(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'));assert.equal(c.story,undefined);
 }
 assert.equal(seen.size,50);assert.equal(names.size,50);assert.equal(hashes.size,50);assert.equal(F.forLevel(1).name,'迎春花');assert.equal(F.forLevel(50).name,'蜡梅');for(const id of [0,51,1.2,null])assert.throws(()=>F.forLevel(id));
});
