import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('every translation is a complete Indonesian and English pair',async()=>{
  const source=await readFile(new URL('../i18n.js',import.meta.url),'utf8');
  const start=source.indexOf('const pairs=')+'const pairs='.length;
  const end=source.indexOf('const translations=',start);
  assert(start>0&&end>start);
  const pairs=Function(`return ${source.slice(start,end)}`)();
  assert(pairs.length>100);
  for(const [index,pair] of pairs.entries()){
    assert(Array.isArray(pair),`translation ${index} is missing`);
    assert.equal(pair.length,2,`translation ${index} must have two values`);
    assert(pair.every(value=>typeof value==='string'&&value.length>0),`translation ${index} is empty`);
  }
  const translations=new Map();
  for(const [id,en] of pairs){translations.set(id,{id,en});translations.set(en,{id,en});}
  assert.equal(translations.get('Dramasaku Studio')?.id,'Dramasaku Studio');
});
