import {readFile,writeFile} from 'node:fs/promises';
import {sampleCsv,parseCsv,observe,decide} from './engine.mjs';
import {ollamaDraft} from './writer.mjs';

async function main(){
  const args=process.argv.slice(2), mode=args.find(a=>['--capture','--replay','--live'].includes(a))??'--replay';
  const i=args.indexOf('--csv');
  if(i>=0&&!args[i+1])throw Error('Specify the CSV path after --csv.');
  const rows=parseCsv(i>=0?await readFile(args[i+1],'utf8'):sampleCsv);
  const saved=new URL('./example.json',import.meta.url);
  const evidence=mode==='--replay'?JSON.parse(await readFile(saved,'utf8')):await observe(rows);
  if(mode==='--capture')await writeFile(saved,JSON.stringify(evidence,null,2)+'\n');
  const decisions=rows.map(r=>decide(r,evidence));
  const result={mode,observedAt:evidence.observedAt,rows:decisions,nativeUsdcSubtotalCents:decisions.reduce((a,r)=>a+(r.cents??0),0),evidence};
  if(args.includes('--ai'))result.draft=await ollamaDraft(decisions);
  console.log(JSON.stringify(result,null,2));
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
