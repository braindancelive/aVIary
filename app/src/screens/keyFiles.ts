import {identity,settings,safeRole} from './preferences'
import {normal,parse, type Binding} from './bindings'
export type Owner={summary?:string;unmanaged?:boolean;name:string;enabled:boolean;files:{path:string}[];declared:string[]}
export type Folder=FileSystemDirectoryHandle & {values():AsyncIterableIterator<FileSystemDirectoryHandle|FileSystemFileHandle>}
export type Source={handle:FileSystemFileHandle;folder:Folder;source:string}
export type Scan={prefs?:Binding[];sources?:{mod:string;path:string;off:boolean}[];nativeFiles?:Map<string,{source:string;id:string}>;list:Binding[];files:Map<string,Source>;owners:Owner[];missed:number;checked:number}
export function defaults(owners:Owner[],list:Binding[]){
 const refs:Binding[]=[]
 for(const m of owners){
  const found=list.filter(b=>b.mod===m.name)
  const hs=/^homestead\b/i.test(m.name)
  if(hs&&!found.length)refs.push({mod:m.name,action:'Open menu · Settings → General → Homestead key',scope:'On foot',path:'Documented default',key:'H',raw:'H',start:0,line:0,format:'reference',off:!m.enabled})
  for(const raw of m.declared){
   const key=normal(raw)||raw
   if(found.some(b=>b.key.toLowerCase()===key.toLowerCase())||hs&&key==='H')continue
   refs.push({mod:m.name,key,action:'Declared shortcut',scope:'Registry',raw:key,line:0,start:0,path:'aVIary catalogue',format:'reference',off:!m.enabled})
  }
 }
 return refs
}
export async function read(handle:FileSystemFileHandle){
 const f=await handle.getFile()
 if(f.size>1048576)throw Error('Large file')
 const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await f.arrayBuffer())
 if(s.includes('\0'))throw Error('Binary file')
 return s
}
export async function scan(roots:Folder[],initial:Owner[]):Promise<Scan>{
 const list:Binding[]=[],files=new Map<string,Source>(),owners=[...initial]
 let missed=0,checked=0
 const norm=(x:string)=>x.toLowerCase().replace(/[^a-z0-9]/g,'')
 const paths=initial.flatMap(o=>o.files.map(f=>({o,p:f.path.toLowerCase().replaceAll('\\','/').replace(/^.*?:\/?/,'')}))).filter(t=>t.p)
 async function walk(dir:Folder,prefix:string,depth:number){
  if(depth>10){missed++;return}
  try{
   for await(const h of dir.values()){
    const n=h.name,path=prefix+'/'+n
    if(h.kind==='directory'){
     if(!/^(\.git|node_modules|textures|cache|screenshots|logs|backups|\.data|\.aviary|\.key-backups)$/i.test(n))await walk(h as Folder,path,depth+1)
     continue
    }
    const plugin=/\.(asi|dll|luau?)$/i.test(n)
    if(!plugin&&!/\.(ini|cfg|toml|json|conf)$/i.test(n)&&!/^homestead-settings\.tsv$/i.test(n))continue
    const base=n.replace(/\.[^.]+$/,'')
    const p=path.toLowerCase()
    const exact=paths.filter(t=>p.endsWith('/'+t.p))
    const guess=/^truekeys\.ini$/i.test(n)?'TrueKeys':/^homestead-settings.tsv$/i.test(n)?'Homestead':/^(config|settings|bindings|hotkeys|keys)$/i.test(base)?dir.name:base
    const match=exact.length===1?exact[0].o:owners.find(o=>norm(o.name)===norm(guess))
    const mod=match?.name||guess
    if(!match&&plugin)owners.push({name:mod,enabled:true,declared:[],files:[{path}]})
    if(/\.(asi|dll)$/i.test(n))continue
    try{
     const source=await read(h)
     checked++
     const binds=parse(path,source,mod)
     if(!binds.length)continue
     if(!owners.some(o=>o.name===mod))owners.push({name:mod,enabled:true,declared:[],files:[{path}]})
     files.set(path,{source,folder:dir,handle:h})
     list.push(...binds.map(b=>({...b,off:match?.enabled===false})))
    }catch{missed++}
   }
  }catch{missed++}
 }
 for(const [i,d] of roots.entries())await walk(d as Folder,(i+1)+'/'+d.name,0)
 return {list:[...list,...defaults(owners,list)],files,owners,missed,checked}
}
export async function save(s:Source,next:string){
 if(await read(s.handle)!==s.source)throw Error('File changed outside aVIary. Rescan first.')
 const backup=s.handle.name+'.'+Date.now()+'.bak'
 const bh=await s.folder.getFileHandle(backup,{create:true})
 async function write(h:FileSystemFileHandle,text:string){
  const w=await h.createWritable()
  try{await w.write(text);await w.close()}catch(e){await w.abort().catch(()=>{});throw e}
  if(await read(h)!==text)throw Error('Verification failed. Check '+backup)
 }
 await write(bh,s.source)
 if(await read(s.handle)!==s.source)throw Error('File changed during backup. Rescan.')
 await write(s.handle,next)
 return backup
}

export type Change={id:string;line:number;old:string;new:string;open?:boolean;document?:string}
export type NativeReport={files:[string,string,string,boolean,string][];backup?:string;skipped:number}
export function fromNative(report:NativeReport,initial:Owner[]):Scan{
 const prefs:Binding[]=[],sources:{mod:string;path:string;off:boolean}[]=[]
 const owners=[...initial],list:Binding[]=[],nativeFiles=new Map<string,{source:string;id:string}>()
 const norm=(x:string)=>x.toLowerCase().replace(/[^a-z0-9]/g,'')
 for(const [path,name,id,on,source] of report.files){
  const parts=path.split('/')
  const base=(parts.at(-1)||'').replace(/\.[^.]+$/,'')
  const guess=/\/ViceSuite\/ViceCam\//i.test(path)?'ViceCam':/^homestead-settings$/i.test(base)?'Homestead':/^truekeys$/i.test(base)?'TrueKeys':/^(config|settings|bindings|hotkeys|keys)$/i.test(base)?parts.at(-2)||base:base
  const script=/\.luau?$/i.test(path),profile=/homestead-settings\.tsv$/i.test(path)
  if(!script&&!safeRole(path))continue
  const label=identity(name||guess)
  const candidates=owners.filter(o=>norm(o.name)===norm(label))
  const match=candidates.length===1?candidates[0]:undefined
  const mod=match?.name||label
  const binds=parse(path,source,mod)
  const json=/\.json$/i.test(path)
  const config=!json||/settings|prefs|preferences|config|controls|bindings/i.test(base)||norm(guess)===norm(name)&&!!name
  const flags=config?settings(path,source,mod):[]
  if(!match&&!name&&!profile&&!binds.length&&!/ViceSuite\/ViceCam/i.test(path))continue
  if(!binds.length&&!flags.length&&!profile&&(!config||script||!match))continue
  const off=!on||match?.enabled===false
  if(!match&&!candidates.length)owners.push({name:mod,enabled:on,declared:[],files:[{path}],unmanaged:true})
  sources.push({mod,path,off})
  prefs.push(...flags.map(b=>({...b,off})))
  nativeFiles.set(path,{source,id})
  list.push(...binds.map(b=>({...b,off:!on||match?.enabled===false})))
 }
 return {prefs,sources,list:[...list,...defaults(owners,list)],files:new Map(),nativeFiles,owners,missed:report.skipped,checked:report.files.length}
}
