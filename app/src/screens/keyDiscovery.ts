import {Channel,invoke} from '@tauri-apps/api/core'
import type {Change,Owner,Scan,NativeReport} from './keyFiles'
import type {Evidence} from './bindings'

type Local={scan:Scan;backup?:string}
type Status={progress?:number;scan?:Scan;reports:Record<string,Evidence>;error?:string}
type Listener=(s:Status)=>void
type Job={status:Status;listeners:Set<Listener>;finished:number}
const jobs=new Map<string,Job>()

// Each parser owns its byte buffer. Only compact results are cloned back.
function parse<T>(bytes:ArrayBuffer,params:{mod?:string;owners?:Owner[]}):Promise<T>{
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./keyWorker.ts',import.meta.url),{type:'module'})
  worker.onmessage=({data})=>{worker.terminate();if(data.error)reject(Error(data.error));else resolve(data.result)}
  worker.onerror=e=>{worker.terminate();reject(Error(e.message||'Key discovery worker failed'))}
  worker.onmessageerror=()=>{worker.terminate();reject(Error('Unreadable worker response'))}
  try{worker.postMessage({bytes,...params},[bytes])}catch(e){worker.terminate();reject(e)}
 })
}
function local(change:Change|null,channel=new Channel<number>()){
 return invoke<ArrayBuffer>('modder_keys',{change,progress:channel})
}
export async function readOriginal(id:string){
 const raw=await local({id,line:0,old:'',new:'',open:true})
 return (JSON.parse(new TextDecoder().decode(raw)) as NativeReport).files[0]?.[4]
}
function update(job:Job,patch:Partial<Status>){
 job.status={...job.status,...patch}
 for(const fn of job.listeners)fn(job.status)
}
export async function saveChange(id:string,owners:Owner[],change:Change){
 const bytes=await local(change)
 const result=await parse<Local>(bytes,{owners:owners.map(({art:_,...o})=>o)})
 const job=jobs.get(id)
 if(job)update(job,{scan:result.scan})
 return result
}
async function start(id:string,job:Job,owners:Owner[]){
 const channel=new Channel<number>()
 let last=0
 channel.onmessage=n=>{
  const progress=Math.floor(n/2)
  if(progress>last&&progress<50&&job.status.progress!==undefined&&job.status.progress<50){
   last=progress
   update(job,{progress})
  }
 }
 try{
  const bytes=await local(null,channel)
  const {scan}=await parse<Local>(bytes,{owners:owners.map(({art:_,...o})=>o)})
  update(job,{scan,progress:50})
  const mods=owners.filter(m=>m.id&&!m.unmanaged)
  let cursor=0,done=0
  const reports:Record<string,Evidence>={}
  async function check(){
   while(cursor<mods.length&&jobs.get(id)===job){
    const m=mods[cursor++]
    try{
     const bytes=await invoke<ArrayBuffer>('modder_key_repo',{key:m.id,version:m.version})
     reports[m.id!]=await parse<Evidence>(bytes,{mod:m.name})
    }catch{ /* Missing tag or offline. Local matches remain available. */ }
    const progress=50+Math.floor(++done*50/mods.length)
    if(progress!==job.status.progress)update(job,{progress})
   }
  }
  await Promise.all([check(),check()])
  update(job,{reports,progress:100})
  await new Promise(resolve=>setTimeout(resolve,300))
  update(job,{progress:undefined})
 }catch(e){update(job,{error:(e as {detail?:string})?.detail||String(e),progress:undefined})}
 finally{
  job.finished=Date.now()
  setTimeout(()=>{if(!job.listeners.size&&jobs.get(id)===job)jobs.delete(id)},120000)
 }
}
export function subscribe(id:string,owners:Owner[],fn:Listener,force=false){
 let job=jobs.get(id)
 if(!job||job.finished&&(force||job.status.error||Date.now()-job.finished>60000)){
  job={listeners:new Set(),status:{progress:0,reports:{},scan:job?.status.scan},finished:0}
  jobs.set(id,job)
  void start(id,job,owners)
 }
 job.listeners.add(fn)
 fn(job.status)
 return ()=>{job.listeners.delete(fn);if(!job.listeners.size&&job.finished&&Date.now()-job.finished>60000&&jobs.get(id)===job)jobs.delete(id)}
}
