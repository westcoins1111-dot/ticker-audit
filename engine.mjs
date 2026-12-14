export const NATIVE = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
export const OTHER = 'BnvJfp1GktXoGDUzt6Egej3BXfJ3etNbiaGXSX3zpump';
export const sampleCsv = 'row,symbol,quantity,mint\nOperating reserve,USDC,10000,' + NATIVE + '\nImported allocation,USDC,10000,' + OTHER + '\nUnlabeled deposit,USDC,10000,\n';
const programs = new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const digits = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function validMint(value) {
  if (!value || value.length < 32 || value.length > 44 || [...value].some(c=>!digits.includes(c))) return false;
  let n=0n;
  for (const c of value) n=n*58n+BigInt(digits.indexOf(c));
  return value.match(/^1*/)[0].length+(n ? Math.ceil(n.toString(16).length/2) : 0) === 32;
}
export function parseCsv(input) {
  if (input.length > 65000) throw Error('Please use a CSV smaller than 65 KB.');
  const cells=[], records=[];
  let field='', quoted=false, closed=false;
  const endField=()=>{cells.push(field.trim());field='';closed=false;};
  const endRow=()=>{endField();if(cells.some(Boolean))records.push(cells.splice(0));else cells.length=0;};
  const text=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  for(let i=0;i<text.length;i++) {
    const c=text[i];
    if (quoted) {
      if(c!=='"') field+=c;
      else if(text[i+1]==='"'){field+='"';i++;}
      else {quoted=false;closed=true;}
    } else if(c===',') endField();
    else if(c==='\n') endRow();
    else if(c==='"' && !field && !closed) quoted=true;
    else if(c==='"'||closed) throw Error('Unexpected quote or text after a quoted field.');
    else field+=c;
  }
  if(quoted) throw Error('An opening quote is missing its closing quote.');
  endRow();
  const headers=(records.shift()??[]).map(h=>h.toLowerCase()), keys=['row','symbol','quantity','mint'];
  if(headers.length!==4||!keys.every(k=>headers.includes(k)))throw Error('Use the four column headings row, symbol, quantity, mint.');
  if(!records.length||records.length>25)throw Error('Import between 1 and 25 rows.');
  return records.map((fields,i)=>{
    if(fields.length!==4)throw Error('Check the column count in data row '+(i+1)+'.');
    const row=Object.fromEntries(keys.map(k=>[k,fields[headers.indexOf(k)]]));
    if(!row.row||row.row.length>100||!row.symbol||row.symbol.length>30)throw Error('Give data row '+(i+1)+' a name and symbol.');
    if(!/^\d{1,10}(\.\d{1,9})?$/.test(row.quantity)||Number(row.quantity)<=0)throw Error('Use a positive decimal quantity in data row '+(i+1)+'.');
    return {...row,id:i+1};
  });
}
// Multiply decimal strings exactly, then round once. USD cents remain safe integers at our input bounds.
function fraction(value) {
  const [mantissa, exponent='0']=String(value).toLowerCase().split('e');
  const [whole,dec='']=mantissa.split('.');
  const shift=Number(exponent)-dec.length;
  return [BigInt(whole+dec)*10n**BigInt(Math.max(0,shift)),10n**BigInt(Math.max(0,-shift))];
}
export function usdCents(quantity,price) {
  const [q,dq]=fraction(quantity),[p,dp]=fraction(price),den=dq*dp;
  const result=Number((q*p*100n+den/2n)/den);
  return Number.isSafeInteger(result)?result:null;
}
export const labels={included:'Included',excluded:'Excluded',missing:'Needs mint',held:'Held',scope:'Out of scope'};
export function decide(row,e) {
  const found=e.mints.find(x=>x.mint===row.mint);
  const out={...row,asset:found?.name||null,cents:null,dexEstimate:null,code:'held',reason:'',steps:[]};
  const finish=(code,reason)=>({...out,code,reason});
  if(row.symbol.toUpperCase()!=='USDC')return finish('scope','This report reconciles native Solana USDC only.');
  if(!row.mint)return finish('missing','Supply the mint address from the source record.');
  if(!validMint(row.mint))return finish('held','The supplied mint address is malformed.');
  out.steps.push('CoinGecko asset registry','Finalized Solana mint');
  if(e.coinGeckoUsdcMint!==NATIVE)return finish('held','Issuer and CoinGecko identity could not be corroborated.');
  if(!Number.isSafeInteger(found?.slot??e.rpcSlot)||found?.type!=='mint'||!programs.has(found?.owner)||!Number.isInteger(found?.decimals))return finish('held','Finalized mint evidence is unavailable for this address.');
  const decimals=(row.quantity.replace(/0+$/,'').split('.')[1]||'').length;
  if(decimals>found.decimals)return finish('held','Quantity exceeds the precision supported by this mint.');
  out.steps.push('CoinGecko contract quote');
  if(row.mint!==NATIVE) {
    if(found.dexObservation?.usd>0){out.steps.push('GeckoTerminal secondary quote');out.dexEstimate=Number(row.quantity)*found.dexObservation.usd;}
    return finish('excluded','This address differs from Circle’s native Solana USDC mint.');
  }
  const q=found.coinGeckoQuote;
  const age=Date.parse(e.observedAt)/1000-q?.last_updated_at;
  if(!Number.isFinite(age)||age<0||age>900||!Number.isFinite(q?.usd)||q.usd<=0)return finish('held','A positive CoinGecko price within 15 minutes of this observation is required.');
  out.cents=usdCents(row.quantity,q.usd);
  if(out.cents===null)return finish('held','The dollar amount is out of range.');
  return finish('included','Finalized SPL mint and issuer address match. The contract quote is fresh.');
}
export const sources={
  circle:'https://developers.circle.com/stablecoins/usdc-contract-addresses',
  coin:'https://api.coingecko.com/api/v3/coins/usd-coin?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false',
  rpc:'https://solana-rpc.publicnode.com'
};
export const quoteUrl=mint=>'https://api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses='+encodeURIComponent(mint)+'&vs_currencies=usd&include_last_updated_at=true';
export const dexUrl=mint=>'https://api.geckoterminal.com/api/v2/networks/solana/tokens/'+encodeURIComponent(mint);

export function correctionRecord(before, after, previousEvidence, evidence, sourceReference, mode) {
  const state = (result, observation) => ({
    mint: result.mint || null,
    decision: result.code,
    includedCents: result.cents ?? 0,
    reason: result.reason,
    observedAt: observation.observedAt,
  });
  return {
    line: after.id, row: after.row, mode, sourceReference: sourceReference || null,
    before: state(before, previousEvidence), after: state(after, evidence),
    deltaCents: (after.cents ?? 0) - (before.cents ?? 0),
    mintEvidence: 'https://explorer.solana.com/address/' + encodeURIComponent(after.mint),
    quoteSource: after.steps.includes('CoinGecko contract quote') ? quoteUrl(after.mint) : null,
  };
}
async function request(url,options) {
  const response=await fetch(url,{...options,signal:AbortSignal.timeout(9000)});
  if(!response.ok)throw Error('HTTP '+response.status);
  return response.json();
}
export async function observe(rows,notify=()=>{},get=request) {
  const notes=[];
  async function tool(label,url,options) {
    notify(label);
    try{return await get(url,options);}
    catch(error){notes.push(label+' unavailable ('+error.message+').');return null;}
  }
  const mints=[...new Set(rows.filter(r=>r.symbol.toUpperCase()==='USDC'&&validMint(r.mint)).map(r=>r.mint))];
  const e={observedAt:new Date().toISOString(),sources,coinGeckoUsdcMint:null,rpcSlot:null,mints:[],notes};
  if(!mints.length)return e;
  const registry=await tool('Resolve USDC registry',sources.coin);
  e.coinGeckoUsdcMint=registry?.platforms?.solana??null;
  if(e.coinGeckoUsdcMint!==NATIVE)return e;
  const params=[mints,{encoding:'jsonParsed',commitment:'finalized'}];
  const options={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getMultipleAccounts',params})};
  let accounts=await tool('Read finalized mint accounts',sources.rpc,options);
  if(!accounts?.result?.value)accounts=await tool('Retry Solana RPC','https://api.mainnet-beta.solana.com',options);
  e.rpcSlot=accounts?.result?.context?.slot??null;
  for(const [i,mint] of mints.entries()) {
    const a=accounts?.result?.value?.[i], parsed=a?.data?.parsed;
    const record={mint,owner:a?.owner??null,type:parsed?.type??null,decimals:parsed?.info?.decimals??null,quoteSource:quoteUrl(mint),coinGeckoQuote:null,slot:e.rpcSlot};
    e.mints.push(record);
    if(record.type!=='mint'||!programs.has(record.owner))continue;
    const quotes=await tool('Request exact-mint price',record.quoteSource);
    record.coinGeckoQuote=quotes?.[mint]??null;
    if(mint===NATIVE){record.name='USD Coin';continue;}
    if(!record.coinGeckoQuote){
      const d=(await tool('Investigate alternate mint on GeckoTerminal',dexUrl(mint)))?.data?.attributes;
      if(d?.address===mint){record.name=d.name;if(Number.isFinite(Number(d.price_usd))&&Number(d.price_usd)>0)record.dexObservation={usd:Number(d.price_usd),source:dexUrl(mint)};}
    }
  }
  e.observedAt=new Date().toISOString();
  return e;
}
