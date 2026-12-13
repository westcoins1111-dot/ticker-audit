export function brief(results) {
  const count=code=>results.filter(row=>row.code===code).length;
  const facts=[];
  if(count('included'))facts.push('Include only the verified native USDC lines at their observed CoinGecko prices.');
  if(count('excluded'))facts.push('Remove the different mint from the native USDC subtotal. Its ticker alone does not establish identity.');
  if(count('missing'))facts.push('Ask the bookkeeper for the missing Solana mint address from the original source record, then rerun that line.');
  if(count('held'))facts.push('Keep inconclusive rows out of the subtotal until the evidence is available.');
  if(count('scope'))facts.push('Send assets outside the native USDC scope for separate review.');
  return facts.join(' ');
}
export function promptFor(results) {
  return 'Restate the following audit actions as a short internal ledger note. Use direct imperatives. Preserve the facts. Refer to missing data only if the instructions mention it. Never write a letter or include placeholders, counts, prices or a greeting.\nActions: '+brief(results);
}
// A small model can reverse an accounting decision while paraphrasing it.
// Ground every clause in the eligible decision before exposing a draft.
const clauses={
  included:['Keep the verified native USDC in the subtotal at its CoinGecko price.','Carry forward the lines whose mint and price were verified.'],
  excluded:['Remove the different mint from the native USDC subtotal.','Keep the same-ticker asset on a separate line outside the native USDC subtotal.'],
  missing:['Request the missing Solana mint address from the source record, then recheck the line.','Ask the bookkeeper for the original mint address before including the unresolved balance.'],
  held:['Hold the inconclusive lines until the required evidence is available.','Keep unverified balances outside the subtotal pending review.'],
  scope:['Route other assets to a separate reconciliation.','Review lines outside the native USDC scope separately.']
};
export function groundedDraft(raw,results) {
  if(typeof raw!=='string'||!raw.trim())throw Error('The model returned an empty draft.');
  const words=s=>new Set(s.toLowerCase().match(/[a-z]+/g)??[]);
  const generated=words(raw);
  const codes=Object.keys(clauses).filter(code=>results.some(r=>r.code===code));
  const score=s=>{const w=words(s);return [...w].filter(t=>generated.has(t)).length/Math.sqrt(w.size);};
  return codes.map(code=>[...clauses[code]].sort((a,b)=>score(b)-score(a))[0]).join(' ');
}
export async function ollamaDraft(results) {
  const model=process.env.OLLAMA_MODEL||'qwen2.5:1.5b';
  const res=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(90000),
    body:JSON.stringify({model,stream:false,format:{type:'object',properties:{note:{type:'string'}},required:['note']},options:{temperature:0,seed:14,num_predict:180},messages:[
      {role:'system',content:'You edit work instructions for a bookkeeper. Reply as JSON with just the note field. A good note reads like this: Keep the verified reserve in the subtotal. Move the unrelated mint to separate review.'},
      {role:'user',content:promptFor(results)}]})});
  if(!res.ok)throw Error('Local writer unavailable. Start Ollama and install '+model+'.');
  const json=await res.json();
  return {model,text:groundedDraft(JSON.parse(json.message.content).note,results),generatedAt:new Date().toISOString()};
}
