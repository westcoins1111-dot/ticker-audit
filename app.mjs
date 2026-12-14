import {NATIVE,sampleCsv,parseCsv,decide,observe,labels,validMint,sources,quoteUrl,dexUrl,correctionRecord} from './engine.mjs';
import {brief,promptFor} from './writer.mjs';

const $=id=>document.getElementById(id);
const el=(tag,text='',className='')=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
const usd=cents=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const time=stamp=>new Date(stamp).toISOString().slice(0,19).replace('T',' ')+' UTC';
const link=(label,href)=>{const a=el('a',label);a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;};
let snapshot,notes,rows=[],results=[],evidence=[],selected=0,usingSample=false,mode='recorded',busy=false,job=0,worker=null,noteData=null;
const trail=[];
function event(action,detail){trail.push({at:new Date().toISOString(),action,detail});$('activity').textContent=action;}
function setBusy(value){busy=value;for(const id of ['live','export','import','generate'])$(id).disabled=value;}
function invalidateWriter(){job++;if(worker){worker.terminate();worker=null;}noteData=null;}
function updateNote(){
  invalidateWriter();
  const pattern=results.map(r=>r.code).join(',');
  if(usingSample && mode==='recorded' && ['included,excluded,missing','included,excluded,included'].includes(pattern)){
    const record=notes[pattern.endsWith('missing')?'original':'resolved'];
    noteData={...record,kind:'Recorded model draft'};
  }
  $('model').textContent=noteData?'Recorded AI · '+noteData.model:'Evidence summary';
  $('note').textContent=noteData?.text??brief(results);
  $('generate').disabled=busy;
  $('generate').textContent='Draft with on-device AI';
}
function render(){
  const sum=results.reduce((n,r)=>n+(r.cents??0),0);
  const count=code=>results.filter(r=>r.code===code).length;
  $('subtotal').textContent=usd(sum);
  $('qualified').textContent=count('included')+' of '+rows.length+' lines included';
  $('summary').textContent=[count('included')+' included',count('excluded')+' excluded',(count('missing')+count('held'))+' awaiting evidence',...(count('scope')?[count('scope')+' outside scope']:[])].join(' · ');
  $('batch').textContent=usingSample?'Sample treasury':'Imported treasury';
  $('mode').textContent=mode==='recorded'?'Recorded evidence':'Live checks';
  const stamps=[...new Set(evidence.map(e=>e.observedAt))].sort();
  $('observed').textContent=(stamps.length>1?'Latest row check · ':'Evidence as of ')+time(stamps.at(-1));
  $('rows').replaceChildren();
  for(const [i,r] of results.entries()){
    const tr=el('tr');if(i===selected)tr.className='selected';
    const name=el('button',r.row,'rowname');name.type='button';name.setAttribute('aria-pressed',String(i===selected));name.onclick=()=>{selected=i;render();};
    const c1=el('td');c1.append(name,el('small',r.mint?r.mint.slice(0,6)+'…'+r.mint.slice(-4):'No mint supplied'));
    const c2=el('td',Number(r.quantity).toLocaleString('en-US',{maximumFractionDigits:9}));c2.append(el('small',r.symbol));
    const c3=el('td');c3.append(el('span',labels[r.code],'tag '+r.code));tr.append(c1,c2,c3);$('rows').append(tr);
  }
  renderCase();
}
function renderCase(){
  const r=results[selected],e=evidence[selected],box=$('caseBody');
  box.replaceChildren();
  $('caseNo').textContent='Source line '+r.id+' / '+rows.length;
  $('caseName').textContent=r.code==='missing'?'Source request':r.row;
  box.append(el('p',r.reason));
  if(r.code==='missing'||(r.code==='held'&&(!validMint(r.mint)||!e.mints.some(x=>x.mint===r.mint)))){
    const f=el('form','','request'), label=el('label','Mint address from source');label.htmlFor='reply';
    const input=el('input');input.id='reply';input.autocomplete='off';input.spellcheck=false;input.placeholder='Solana mint address';
    const referenceLabel=el('label','Source reference (optional)');referenceLabel.htmlFor='sourceReference';
    const reference=el('input');reference.id='sourceReference';reference.maxLength=240;reference.placeholder='Document or email reference';
    const actions=el('div','','actions'), submit=el('button','Recheck line','primary');submit.type='submit';actions.append(submit);
    if(usingSample&&r.id===3){const sample=el('button','Use sample reply','link');sample.type='button';sample.onclick=()=>{input.value=NATIVE;reference.value='Fictional treasury reply for line 3';input.focus();};actions.append(sample);}
    const msg=el('p','','sub');msg.setAttribute('role','status');
    if(usingSample&&r.id===3)msg.textContent='Sample reply uses a fictional source record.';
    f.append(label,input,referenceLabel,reference,actions,msg);f.onsubmit=async ev=>{ev.preventDefault();if(busy)return;
      const address=input.value.trim();if(!validMint(address)){msg.textContent='Enter a valid 32-byte Solana address.';return;}
      await recheck(selected,address,reference.value.trim());
    };box.append(f);
  }
  const receipt=trail.findLast(item=>item.correction?.line===r.id);
  if(receipt){
    const c=receipt.correction, panel=el('section','','correction-receipt');
    panel.append(el('h3','Correction receipt'),el('p',labels[c.before.decision]+' → '+labels[c.after.decision]),
      el('strong',(c.deltaCents>0?'+':'')+usd(c.deltaCents)+' in subtotal'),
      el('p',(c.before.mint||'No mint supplied')+' → '+c.after.mint,'addr'),
      el('p',c.sourceReference||'Source reference omitted'),el('small',time(receipt.at)+' · '+c.mode+' evidence'));
    box.append(panel);
  }
  if(r.cents!==null)box.append(el('p','Included value · '+usd(r.cents)));
  if(r.dexEstimate!==null)box.append(el('p','Indicative DEX value · '+r.dexEstimate.toLocaleString('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:4})+' (excluded from subtotal)'));
  if(r.mint)box.append(el('p',r.mint,'addr'));
  const details=el('details'), heading=el('summary','Evidence and agent actions');
  const list=el('ol');const add=(label,href)=>{const li=el('li');li.append(href?link(label,href):document.createTextNode(label));list.append(li);};
  if(r.code==='missing')add('Requested an address instead of pricing by symbol.');
  if(r.steps.length){
    add('Circle’s native USDC mint',sources.circle);
    add('CoinGecko asset registry',sources.coin);
    add('Inspect mint on Solana Explorer','https://explorer.solana.com/address/'+encodeURIComponent(r.mint));
    if(e.rpcSlot)add('Mint check at finalized slot '+e.rpcSlot.toLocaleString('en-US'));
    const m=e.mints.find(x=>x.mint===r.mint);
    if(r.steps.includes('CoinGecko contract quote'))add('Exact-address CoinGecko quote'+(m?.coinGeckoQuote?' · $'+m.coinGeckoQuote.usd:''),quoteUrl(r.mint));
    if(m?.coinGeckoQuote?.last_updated_at)add('Quote time · '+time(m.coinGeckoQuote.last_updated_at*1000));
    if(r.steps.includes('GeckoTerminal secondary quote'))add('Inspect actual mint on GeckoTerminal',dexUrl(r.mint));
    for(const note of e.notes??[])add(note);
  }
  add('Observation · '+time(e.observedAt));details.append(heading,list);box.append(details);
}
async function recheck(i,mint,sourceReference){
  setBusy(true);invalidateWriter();
  try{
    const newRow={...rows[i],mint};
    const e=mode==='recorded'?snapshot:await observe([newRow],t=>event(t,'Source line '+newRow.id));
    const decision=decide(newRow,e);
    const correction=correctionRecord(results[i],decision,evidence[i],e,sourceReference,mode);
    rows[i]=newRow;evidence[i]=e;results[i]=decision;
    const action='Rechecked line '+newRow.id+' · '+labels[decision.code];
    trail.push({at:new Date().toISOString(),action,detail:decision.reason,correction});
    $('activity').textContent=action;
    render();updateNote();
  }finally{setBusy(false);}
}
async function start(list,live,sample,continueCase=false){
  invalidateWriter();setBusy(true);$('error').hidden=true;
  const nextEvents=[];
  try{
    const e=live?await observe(list,t=>{nextEvents.push({at:new Date().toISOString(),action:t,detail:'Provider lookup'});$('activity').textContent=t;}):snapshot;
    if(!continueCase)trail.length=0;
    trail.push(...nextEvents);
    rows=list;usingSample=sample;mode=live?'live':'recorded';evidence=list.map(()=>e);
    results=rows.map(r=>decide(r,e));
    selected=Math.max(0,results.findIndex(r=>r.code==='missing'));
    for(const r of results)event(labels[r.code],r.row+' — '+r.reason);
    event('Reviewed '+rows.length+' lines',mode+' evidence');render();updateNote();
  }catch(err){$('error').textContent=err.message;$('error').hidden=false;}
  finally{setBusy(false);}
}
$('import').onclick=()=>{$('csv').value=sampleCsv;$('importError').textContent='';$('dialog').showModal();};
$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;if(f.size>65000){$('importError').textContent='File exceeds 65 KB.';return;}$('csv').value=await f.text();};
$('restore').onclick=()=>{$('dialog').close();start(parseCsv(sampleCsv),false,true);};
$('run').onclick=()=>{try{const list=parseCsv($('csv').value);$('dialog').close();start(list,true,false);}catch(e){$('importError').textContent=e.message;}};
$('live').onclick=()=>start(rows.map(r=>({...r})),true,usingSample,true);
$('export').onclick=()=>{const observations=[...new Set(evidence)];const report={mode,scope:'Solana native USDC',subtotalCents:results.reduce((a,r)=>a+(r.cents??0),0),rows:results.map((r,i)=>({...r,observation:observations.indexOf(evidence[i])})),observations,trail,correction:noteData??{kind:'Evidence summary',text:brief(results)}};
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='ticker-audit-evidence.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
$('generate').onclick=()=>{
  const current=++job;$('generate').disabled=true;$('model').textContent='Starting local writer…';
  if(worker)worker.terminate();
  worker=new Worker(new URL('./model-worker.mjs',import.meta.url),{type:'module'});
  const finish=()=>{worker?.terminate();worker=null;$('generate').disabled=false;};
  worker.onerror=()=>{if(current!==job)return;$('model').textContent='Writer unavailable · evidence retained';finish();};
  worker.onmessage=({data})=>{if(current!==job)return;
    if(data.phase){$('model').textContent=data.phase+' · '+data.progress+'%';return;}
    if(data.note){noteData={kind:'On-device AI draft',model:data.model,text:data.note,generatedAt:new Date().toISOString()};$('note').textContent=data.note;$('model').textContent=data.model+' · on this device';event('Drafted correction','On-device model with evidence-constrained wording.');}
    else $('model').textContent='Writer unavailable · evidence retained';finish();
  };
  worker.postMessage({prompt:promptFor(results),codes:[...new Set(results.map(r=>r.code))]});
};
try{
  [snapshot,notes]=await Promise.all(['example.json','sample-notes.json'].map(async path=>{const r=await fetch(path);if(!r.ok)throw Error('Could not load the recorded example.');return r.json();}));
  await start(parseCsv(sampleCsv),false,true);
}catch(err){$('error').textContent=err.message;$('error').hidden=false;}
