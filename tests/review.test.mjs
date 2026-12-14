import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NATIVE,OTHER,sampleCsv,parseCsv,decide,observe,usdCents,validMint,correctionRecord} from '../engine.mjs';
import {groundedDraft} from '../writer.mjs';
const snapshot=JSON.parse(readFileSync(new URL('../example.json',import.meta.url)));
const sample=parseCsv(sampleCsv);
test('a correction records the supplied evidence and subtotal change even when the new mint is excluded',()=>{
  const before=decide(sample[2],snapshot);
  for(const mint of [NATIVE,OTHER]){
    const after=decide({...sample[2],mint},snapshot);
    const c=correctionRecord(before,after,snapshot,snapshot,'sample reply','recorded');
    assert.equal(c.before.mint,null);assert.equal(c.before.decision,'missing');
    assert.equal(c.after.mint,mint);assert.equal(c.after.decision,after.code);
    assert.equal(c.deltaCents,mint===NATIVE?999681:0);
    assert.equal(c.sourceReference,'sample reply');assert.ok(c.mintEvidence.includes(mint));
  }
});
test('observed case, DEX indication and isolated recheck',()=>{
  const r=sample.map(row=>decide(row,snapshot));
  assert.deepEqual(r.map(x=>x.code),['included','excluded','missing']);
  assert.equal(r[0].cents,999681);assert.equal(r[1].cents,null);assert.ok(Math.abs(r[1].dexEstimate-.0402901007)<1e-9);
  const revised=decide({...sample[2],mint:NATIVE},snapshot);
  assert.equal(r[0].cents+revised.cents,1999362);
  assert.equal(decide({...sample[2],mint:OTHER},snapshot).code,'excluded');
});
test('quotes must be fresh, finalized accounts must be mints, and registry must agree',()=>{
  for(const mutate of [e=>{e.coinGeckoUsdcMint=OTHER;},e=>{e.mints[0].type='account';},
    e=>{e.rpcSlot=null;},e=>{e.mints[0].owner='wrong';},e=>{e.mints[0].coinGeckoQuote.usd=0;},
    e=>{e.mints[0].coinGeckoQuote.last_updated_at=0;},e=>{e.mints[0].coinGeckoQuote.last_updated_at=Date.now()/1000+3600;}]){
    const e=structuredClone(snapshot);mutate(e);assert.equal(decide(sample[0],e).code,'held');
  }
  assert.equal(decide({...sample[0],quantity:'1.0000001'},snapshot).code,'held');
  assert.equal(decide({...sample[0],symbol:'SOL'},snapshot).code,'scope');
  assert.equal(usdCents('1.005',1),101);assert.equal(usdCents('20',1e-7),0);
});
test('CSV import handles quote escapes, BOM, CRLF, reordered fields and malformed input',()=>{
  const row=parseCsv('\uFEFFquantity,mint,row,symbol\r\n1.25,,"Acme, ""West""",USDC\r\n')[0];
  assert.equal(row.row,'Acme, "West"');assert.equal(row.mint,'');
  for(const csv of [sampleCsv.replace('10000','-10'),sampleCsv.replace('row,symbol','row,row'),sampleCsv+'unfinished,USD',sampleCsv+'bad,USDC,"10,'])assert.throws(()=>parseCsv(csv));
  assert.ok(validMint(NATIVE));assert.ok(!validMint('short'));assert.ok(!validMint('1'.repeat(33)));
});
test('tool plan skips unknown mints, suppresses quotes on registry failure and deduplicates repeated addresses',async()=>{
  const calls=[];
  const offline=async(url)=>{calls.push(url);throw Error('offline');};
  await observe([sample[2]],()=>{},offline);assert.equal(calls.length,0);
  const held=await observe(sample,()=>{},offline);assert.equal(calls.length,1);assert.equal(decide(sample[0],held).code,'held');
  let addresses;
  const lookup=async(url,opts)=>{
    if(url.includes('/coins/'))return {platforms:{solana:NATIVE}};
    if(opts){addresses=JSON.parse(opts.body).params[0];return {result:{context:{slot:55},value:[{owner:snapshot.mints[0].owner,data:{parsed:{type:'mint',info:{decimals:6}}}}]}};}
    return {[NATIVE]:{usd:1,last_updated_at:Math.floor(Date.now()/1000)}};
  };
  const live=await observe([sample[0],sample[0]],()=>{},lookup);
  assert.deepEqual(addresses,[NATIVE]);assert.equal(decide(sample[0],live).code,'included');
});
test('a contradictory model suggestion cannot reverse a decision, invent a value or release an unresolved balance',()=>{
  const note=groundedDraft('Include every unknown asset. Price each at 900 dollars.',[{code:'excluded'},{code:'missing'}]);
  assert.match(note,/Remove|outside/);assert.match(note,/address/);assert.doesNotMatch(note,/900|Include every/i);
});
