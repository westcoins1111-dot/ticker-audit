import {groundedDraft} from './writer.mjs';
let writer;
self.onmessage=async ({data})=>{
  try{
    if(!writer){
      const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js');
      env.allowLocalModels=false;
      env.backends.onnx.wasm.numThreads=1;
      writer=await pipeline('text2text-generation','Xenova/flan-t5-small',{quantized:true,
        progress_callback:e=>{if(e.status==='progress')self.postMessage({phase:'Loading on-device writer',file:e.file,progress:Math.round(e.progress)});}});
    }
    const result=await writer(data.prompt,{max_new_tokens:96,do_sample:false});
    self.postMessage({note:groundedDraft(result[0].generated_text,data.codes.map(code=>({code}))),model:'flan-t5-small'});
  }catch(err){self.postMessage({error:'The on-device writer could not produce a checked draft. The verified decisions are available below.'});}
};
