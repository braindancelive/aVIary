import {readOriginal,saveChange,subscribe} from './keyDiscovery'
import {useEffect,useMemo,useState,useRef,lazy,Suspense} from 'react'
import type {Installed,Catalog} from '../api'
import {ModArt,ModImage} from '../components/Visuals'
import {ChevronDown,ChevronRight} from 'lucide-react'
import {friendly} from './preferences'
import {type Evidence,keys,edit,rows,parse,type Binding} from './bindings'
import {defaults,scan,save,type Folder,type Scan,type Owner} from './keyFiles'
import './ModSettings.css'

const ConfigEditor=lazy(()=>import('./ConfigEditor'))
const labels:Record<string,string>={Left:'←',Up:'↑',Down:'↓',Right:'→',PageUp:'PgUp',PageDown:'PgDn',Insert:'Ins',Delete:'Del',Tilde:'~',Minus:'-',Equals:'=',LBracket:'[',RBracket:']',Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',CapsLock:'Caps',LShift:'Shift',RShift:'Shift',LCtrl:'Ctrl',RCtrl:'Ctrl',LAlt:'Alt',RAlt:'Alt',Backspace:'⌫'}
function reason(b:Binding){
 if(b.off)return 'Mod disabled'
 if(b.format!=='reference')return ''
 if(!b.line)return 'Default only · no settings file found'
 if(/\.luau?$/i.test(b.path))return 'Defined in script code'
 if(/truekeys\.ini$/i.test(b.path))return 'Native or blocked mapping · use TrueKeys'
 if(/^\d+$/.test(b.raw))return 'Unverified numeric key code · edit manually'
 return 'Custom format · edit manually'
}
function Batch<T>({values,render}:{values:T[];render:(v:T,i:number)=>React.ReactNode}){
 const [limit,setLimit]=useState(24)
 return <>{values.slice(0,limit).map(render)}{values.length>limit&&<button onClick={()=>setLimit(n=>n+60)}>Show more · {values.length-limit} remaining</button>}</>
}
export function ModSettings({installed,catalog}:{installed?:Installed|null;catalog?:Catalog}){
 const owners=useMemo(()=>{
 const owners:Owner[]=Object.values(installed?.state.mods||{}).sort((a,b)=>a.name.localeCompare(b.name)).map(m=>{
  const entry=catalog?.mods.find(c=>c.key===m.key)?.entry
  return {id:m.key,version:m.version,name:m.name,enabled:m.enabled,files:m.files,declared:entry?.claims?.hotkeys||[],
   art:entry?<ModImage entry={entry} className="card-img"/>:<ModArt entry={{name:m.name,homepage:'',category:[],kind:m.kind,images:[]}}/>}
 })
 for(const m of installed?.foreign||[])owners.push({name:m.name,enabled:m.enabled,files:[{path:m.path}],declared:[],unmanaged:true})
 return owners
 },[installed,catalog])
 return <KeyPanel native key={JSON.stringify([installed?.mods_dir,Object.values(installed?.state.mods||{}).map(m=>[m.key,m.enabled,m.version])])} initial={owners} where={installed?.mods_dir}/>
}
export function KeyPanel({initial,where,native=false}:{initial:Owner[];where?:string;native?:boolean}){
 const [roots,setRoots]=useState<Folder[]>([])
 const [data,setData]=useState<Scan>()
 const [message,setMessage]=useState('')
 const [query,setQuery]=useState('')
 const [scope,setScope]=useState('')
 const [key,setKey]=useState('')
 const [shared,setShared]=useState(false)
 const [disabled,setDisabled]=useState(false)
 const [device,setDevice]=useState('Keyboard')
 const [expanded,setExpanded]=useState(true)
 const [doc,setDoc]=useState<{binding:Binding;text:string}>()
 const panel=useRef<HTMLDivElement>(null)
 const [busy,setBusy]=useState(false)
 const [chosen,setChosen]=useState<Binding>()
 const [dest,setDest]=useState('')
 const [search,setSearch]=useState('')
 const [progress,setProgress]=useState<number>()
 const [reports,setReports]=useState<Record<string,Evidence>>({})
 const [other,setOther]=useState(false)
 const unsubscribe=useRef<()=>void>(()=>{})
 const percent=useRef<HTMLSpanElement>(null)
 const latest=useRef(0)
 const jobId=JSON.stringify([where,initial.map(m=>[m.id,m.version,m.enabled,m.name,m.files.length])])
 const packages=initial.filter(o=>o.id&&!o.unmanaged)
 const configOwners=useMemo(()=>{
  const index=new Map<string,Owner|null>()
  for(const m of packages)for(const leaf of reports[m.id!]?.configs||[])index.set(leaf,index.has(leaf)?null:m)
  return index
 },[reports,initial])
 function associate(path:string){
  const leaf=path.split('/').pop()!.toLowerCase()
  if(/^(config|settings|controls|keys|bindings|hotkeys)\./i.test(leaf))return
  if(progress!=null&&progress<100)return
  return configOwners.get(leaf)
 }
 const all=useMemo(()=>(data?.list||defaults(initial,[])).map(b=>{
  const m=b.owner?undefined:associate(b.path)
  return m?{...b,owner:m.id,mod:m.name,off:b.off||!m.enabled}:b
 }),[data,reports,initial,progress===100||progress==null])
 const {active,byKey,sharedKeys,byFile,byOwner}=useMemo(()=>{
  const active=all.filter(b=>!b.off&&!b.hint)
  function group(items:Binding[],get:(b:Binding)=>string){
   const map=new Map<string,Binding[]>()
   for(const b of items){
    const value=get(b)
    if(!map.has(value))map.set(value,[])
    map.get(value)!.push(b)
   }
   return map
  }
  const byKey=group(active,b=>b.key.toLowerCase())
  const sharedKeys=new Set([...byKey].filter(([,items])=>new Set(items.map(b=>b.owner||b.mod)).size>1).map(([k])=>k))
  return {active,byKey,sharedKeys,byFile:group(all,b=>b.path),byOwner:group(all,b=>b.owner||'')}
 },[all])
 const counts=(k:string)=>byKey.get(k.toLowerCase())||[]
 const overlap=(k:string)=>sharedKeys.has(k.toLowerCase())
 const filtered=useMemo(()=>all.filter(b=>!b.hint&&(disabled||!b.off)&&(!scope||b.scope===scope)&&(!shared||overlap(b.key))&&(!key||key===b.key)&&(!query||[b.path,b.action,b.mod,b.scope,b.key].join(' ').toLowerCase().includes(query.toLowerCase()))),[all,disabled,scope,shared,key,query])
 const [board,setBoard]=useState(true)
 const [undo,setUndo]=useState<{b:Binding;before:string;after:string}>()
 const [confirm,setConfirm]=useState(false)
 const [capture,setCapture]=useState(false)
 useEffect(()=>{
  if(!capture||!chosen)return
  function input(e:KeyboardEvent){
   e.preventDefault();e.stopImmediatePropagation()
   if(e.repeat)return
   if(e.key==='Escape'){setCapture(false);setChosen(undefined);return}
   const aliases:Record<string,string>={Space:'Space',Backquote:'Tilde',BracketLeft:'LBracket',BracketRight:'RBracket',ControlLeft:'LCtrl',ControlRight:'RCtrl',ShiftLeft:'LShift',ShiftRight:'RShift',AltLeft:'LAlt',AltRight:'RAlt'}
   const k=aliases[e.code]||e.code.replace(/^(Key|Digit|Arrow)/,'').replace(/^Numpad/,'Num')
   if(!keys.includes(k)||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey){setMessage('This adapter accepts a single key. Use the selector for standalone modifiers.');return}
   setDest(k);setCapture(false);setMessage('')
  }
  window.addEventListener('keydown',input,true)
  return ()=>window.removeEventListener('keydown',input,true)
 },[capture,chosen])
 const sources=useMemo(()=>(data?.sources||[]).map(f=>({...f,owner:f.owner||associate(f.path)?.id})),[all,data])
 const fileIndex=useMemo(()=>new Map(sources.map(f=>[f.path,f])),[sources])
 function fileList(paths:string[],owner?:Owner){
  return <div className="key-files"><Batch values={[...new Set(paths)]} render={path=>{
   const source=fileIndex.get(path)
   const found=byFile.get(path)||[]
   const b=found[0]||{mod:owner?.name||'Local',path,line:0,start:0,raw:'',key:'',scope:'File',action:'Configuration',format:'reference' as const,off:source?.off||owner?.enabled===false}
   return <div key={path}><span title={path}>{path}</span>{found.length>0&&<small>{[...new Set(found.map(t=>t.key))].join(' · ')}</small>}{source&&<button disabled={busy} onClick={()=>void openFile(b)}>Open file</button>}</div>
  }}/></div>
 }
 const inventoryPaths=useMemo(()=>{
  const map=new Map<string,string[]>()
  for(const f of sources)if(f.owner){
   if(!map.has(f.owner))map.set(f.owner,[])
   map.get(f.owner)!.push(f.path)
  }
  for(const m of packages){
  const paths=map.get(m.id!)||[]
  const known=new Set(paths.map(p=>p.toLowerCase()))
  for(const f of m.files){
   const relative=f.path.replaceAll('\\','/').replace(/^[^:]+:\/?/,'')
   if(!known.has(relative.toLowerCase())&&!known.has(f.path.toLowerCase()))paths.push(f.path)
  }
   map.set(m.id!,paths)
  }
  return map
 },[sources,initial])
 function modRow(m:Owner){
  const id=m.id!
  const owned=byOwner.get(id)||[]
  const found=owned.filter(b=>!b.hint)
  const hints=[...owned.filter(b=>b.hint),...reports[id]?.hints||[]].filter(h=>!found.some(b=>b.key===h.key||b.action.toLowerCase()===h.action.toLowerCase()))
  const chips=[...new Set(found.map(b=>b.key))]
  const paths=inventoryPaths.get(id)||[]
  if(search&&![m.name,...paths,...found.flatMap(b=>[b.key,b.action,friendly(b.action)])].join(' ').toLowerCase().includes(search.toLowerCase().trim()))return null
  return <BindingRow key={id} m={m} loading={progress!=null} found={found} hints={hints} chips={chips} paths={paths} render={item} files={()=>fileList(paths,m)}/>
 }
 const loose=[...sources.filter(f=>!f.owner).map(f=>f.path),...initial.filter(m=>m.unmanaged).flatMap(m=>m.files.map(f=>f.path))]
 useEffect(()=>{if(chosen||message)panel.current?.scrollIntoView({block:'center'})},[chosen,message])
 async function original(b:Binding){
  const f=data?.nativeFiles?.get(b.path)
  const text=f?await readOriginal(f.id):data?.files.get(b.path)?.source
  if(text===undefined)throw Error('Missing file. Rescan.')
  if(!b.line)return {binding:{...b,line:1},text}
  const matches=parse(b.path,text,b.mod).filter(v=>v.action===b.action&&v.key===b.key&&v.scope===b.scope)
  const binding=/\.json$/i.test(b.path)?matches[0]:b
  if(!binding||(/\.(json|tsv)$/i.test(b.path)&&matches.length!==1))throw Error('Ambiguous or missing setting. Rescan.')
  return {binding:{...binding,off:b.off},text}
 }
 async function openFile(b:Binding){
  setBusy(true);setMessage('');setChosen(undefined)
  try{setDoc(await original(b))}catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 async function saveDoc(b:Binding,document:string,prior?:string){
  const before=prior??(await original(b)).text
  const f=data?.nativeFiles?.get(b.path)
  if(f){
   const result=await saveChange(jobId,initial,{id:f.id,line:0,old:'',new:'',document})
   setData(result.scan)
   if(result.backup)setMessage('Saved and verified. Backup: '+result.backup)
  }
  else{
   const backup=await save(data!.files.get(b.path)!,document)
   setMessage('Saved and verified. Backup: '+backup)
   setData(await scan(roots,initial))
  }
  setUndo({b,before,after:document});setConfirm(false)
 }
 async function restore(){
  if(!undo)return
  setBusy(true);setMessage('')
  try{
   const {text}=await original({...undo.b,line:0})
   if(text!==undo.after)throw Error('The saved file has since changed. Restore cancelled.')
   await saveDoc(undo.b,undo.before,text)
   setUndo(undefined)
  }catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 function item(b:Binding,i:number,showName=false){
  const why=reason(b)
  return <div key={i} className="item"><span className="tag">{b.key}</span><div><strong>{showName?b.mod+' · ':''}{friendly(b.action)}</strong>
   <small>{b.path.endsWith('.tsv')?'Profile · '+b.path.split('/').at(-2):b.scope}{overlap(b.key)?' · Shared key':''}</small>
   {why&&<small className="warn">{why}</small>}</div>
   <div className="kline">{!!b.line&&<button disabled={busy} onClick={()=>void openFile(b)}>Open file</button>}
   {!why&&<button disabled={busy} onClick={()=>{setChosen(b);setCapture(true);setDest('');setMessage('')}}>Rebind</button>}</div></div>
 }
 function cap(k:string,span=1){
  const c=counts(k)
  return <button key={k} aria-label={k} style={{gridColumn:'span '+span}} disabled={busy} title={k+' • '+(c.slice(0,30).map(b=>b.mod+' / '+b.scope+' / '+b.action).join('\n')||'No detected bindings')} className={'cap '+(overlap(k)?'shared':c.length?'used':'')+((chosen?dest:key)===k?' selected':'')} onClick={()=>choose(k)}>{labels[k]||k}{!!c.length&&<b>{c.length}</b>}</button>
 }
 function connect(force=false){
  unsubscribe.current()
  setChosen(undefined);setMessage('')
  unsubscribe.current=subscribe(jobId,initial,status=>{
   latest.current=status.progress??0
   if(percent.current)percent.current.textContent=String(latest.current)
   setProgress(status.progress==null?undefined:status.progress===100?100:0)
   if(status.scan)setData(status.scan)
   setReports(status.reports)
   if(status.error)setMessage(status.error)
  },force)
 }
 useEffect(()=>{
  if(native&&where)connect()
  return ()=>unsubscribe.current()
 },[native,jobId])
 async function run(add=false){
  if(native){connect(true);return}
  setBusy(true);setMessage('');setChosen(undefined)
  try{
   let dirs=roots
   if(add){
    const picker=(window as any).showDirectoryPicker
    if(!picker)throw Error('Folder picker unavailable. Open the companion HTML in Chrome or Edge.')
    const next:Folder=await (window as any).showDirectoryPicker({mode:'readwrite'})
    for(const dir of roots)if(await dir.isSameEntry(next)||await dir.resolve(next)!==null||await next.resolve(dir)!==null)throw Error('Folders overlap. Rescan or reset before choosing a parent folder.')
    dirs=[...roots,next]
   }
   setData(await scan(dirs,initial));setRoots(dirs)
  }catch(e){if((e as Error).name!=='AbortError')setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 async function apply(){
  if(!chosen||!dest||!data)return
  setBusy(true)
  try{
   const {binding,text}=await original(chosen)
   await saveDoc(chosen,edit(text,binding,dest,all),text)
   setExpanded(true);setChosen(undefined);setKey(board?dest:'');setQuery('');setScope('');setShared(false)
  }catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 function choose(k:string){if(chosen){setCapture(false);setDest(k);setMessage('')}else{setExpanded(true);setKey(key===k?'':k);setQuery('');setShared(false);setScope('')}}
 const occupants=counts(dest)
 const collisions=chosen?.format==='truekeys'&&all.some(b=>b.path===chosen.path&&b.scope===chosen.scope&&b.key===dest)
 return <><section className="panel km">
 <div className="kline"><div className="grow"><h2>Mod keybinds</h2><p>{active.length} active bindings · {sharedKeys.size} shared keys</p></div>
 {roots.length>0&&<><button disabled={busy} onClick={()=>{setRoots([]);setData(undefined);setChosen(undefined);setMessage('');setKey('');setQuery('');setScope('');setShared(false)}}>Reset</button><button disabled={busy} onClick={()=>void run()}>Rescan</button></>}
 <button className="primary" disabled={busy||progress!=null} onClick={()=>void run(true)}>{progress!=null?<>Loading <span ref={percent}>{latest.current}</span>%</>:busy?'Working…':native?'Rescan':roots.length?'+ Folder':'Scan game folder'}</button></div>
 <div className="kline"><button aria-expanded={board} onClick={()=>setBoard(!board)}>{board?'▾':'▸'} Keyboard &amp; conflicts</button>
 {undo&&<><span className="grow"/><button disabled={busy} onClick={()=>confirm?void restore():setConfirm(true)}>{confirm?'Confirm restore':'Undo last save · '+undo.b.mod}</button>{confirm&&<button onClick={()=>setConfirm(false)}>Cancel</button>}</>}</div>
 <details><summary>Scan diagnostics</summary> <p>{data?(native?'Automatic scan':roots.map(d=>d.name).join(' + '))+' · '+data.checked+' text files checked · '+data.missed+' skipped. Unmanaged files are assumed active.':native?(where?'Reading installed configs…':'Select a game in aVIary first.'):'Choose the game folder containing plugins, scripts and truekeys.ini. Add a save folder separately if needed.'} {where&&'Mods folder: '+where}</p>
</details>
 {board&&<>
 <div className="kline"><input className="grow" type="search" placeholder="Find a mod, action or key" aria-label="Search" value={query} onChange={e=>{setQuery(e.target.value);setKey('')}}/>
 <select aria-label="Context" value={scope} onChange={e=>setScope(e.target.value)}><option value="">All contexts</option>{[...new Set(all.map(b=>b.scope))].sort().map(v=><option key={v}>{v}</option>)}</select>
 <button className={shared?'chosen':''} onClick={()=>{setShared(!shared);setKey('')}}>Shared keys</button>
 <button onClick={()=>setDisabled(!disabled)}>{disabled?'Hide disabled':'Show disabled'}</button></div>
 <div className="kline">{['Keyboard','Numpad','Mouse','F13–F24'].map(d=><button key={d} className={device===d?'chosen':''} onClick={()=>setDevice(d)}>{d}</button>)}<span className="grow"/><small className="mint">● One mod</small><small className="warn">● Multiple mods</small></div>
 <div className="board">{device==='Keyboard'?<div className="physical">
 <div>{rows.slice(0,6).map((r,i)=><div className="kr" key={i}>{r.slice(0,i===5?5:undefined).map((k,j)=>cap(k,
 i===0?(j===0?8:[4,8].includes(j)?6:4):i===5?[8,7,30,7,8][j]:j===0?[0,4,6,7,9][i]:j===r.length-1?[0,8,6,9,11][i]:4))}</div>)}</div>
 <div className="navkeys">{rows[6].slice(0,6).map(k=>cap(k))}<span/><span/><span/><span/>{cap('Up')}<span/>{['Left','Down','Right'].map(k=>cap(k))}</div></div>:
 device==='Numpad'?<div className="pad">{[7,8,9,4,5,6,1,2,3,0].map(n=>cap('Num'+n,n?1:3))}</div>:
 <div className="otherkeys">{(device==='Mouse'?rows[6].slice(6):keys.slice(-12)).map(k=>cap(k))}</div>}</div>
 </>}
 <div ref={panel}>
 {chosen&&<div className="editor"><strong>{chosen.mod} · {chosen.action}</strong><p>{capture?'Press a single key · Esc cancels':chosen.scope}</p>
 <div className="kline"><b>{chosen.key} →</b><select aria-label="New key" value={dest} onChange={e=>{setCapture(false);setDest(e.target.value)}}><option value="">Select a key</option>{keys.map(k=><option key={k}>{k}</option>)}</select><button disabled={busy} onClick={()=>setChosen(undefined)}>Cancel</button><button className="primary" disabled={busy||!dest||chosen.key===dest||collisions} onClick={()=>void apply()}>Back up &amp; save</button></div>
 {dest&&<p className={occupants.length?'warn':'mint'}>{collisions?'Already defined in this TrueKeys context. ':''}{occupants.length?occupants.map(o=>o.mod+' / '+o.scope+' / '+o.action).join(' · '):'No detected binding on this key.'}</p>}
 <small>Close the game first. {chosen.format==='truekeys'?'Moves the entire action group in this context. Inherited actions can change. Presets are separate.':'Check that the mod accepts the new key name.'} A backup is saved beside the original.</small></div>}
 {message&&<strong role="status">{message}</strong>}
 </div>
 {doc&&<Suspense fallback={<p>Loading editor…</p>}><ConfigEditor {...doc} close={()=>setDoc(undefined)} save={value=>saveDoc(doc.binding,value,doc.text)}/></Suspense>}
 {board&&<><div className="kline"><button className="grow heading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'▾':'▸'} Bindings{key?' · '+key:''} · {filtered.length}</button><button onClick={()=>{setQuery('');setShared(false);setScope('');setKey('')}}>Clear filters</button></div>
 {expanded&&<div className="klist"><Batch values={filtered} render={(b,i)=>item(b,i,true)}/>{!filtered.length&&<p>No matching bindings found.</p>}</div>}
 </>}
 </section>
 <div className="workbench bind-inventory">
 <div className="tools"><strong>Installed mods</strong><input type="search" className="search" aria-label="Find a mod, action or key" placeholder="Find a mod, action or key" value={search} onChange={e=>setSearch(e.target.value)}/></div>
 <section className="mod-list">{packages.map(modRow)}</section>
 {!!loose.length&&<details className="km row-controls" onToggle={e=>setOther(e.currentTarget.open)}><summary>Other files · {new Set(loose).size}</summary>{other&&fileList(loose)}</details>}
 </div>
 </>
}

function BindingRow({m,loading,found,hints,chips,paths,render,files}:{
 m:Owner;loading:boolean;found:Binding[];hints:Binding[];chips:string[];paths:string[]
 render:(b:Binding,i:number)=>React.ReactNode;files:()=>React.ReactNode
}){
 const [expanded,setExpanded]=useState(false)
  return <div className={'wb-mod'+(expanded?' expanded':'')}>
   <button type="button" className={'mod-row bind-row'+(m.enabled?'':' off')} aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>
    <span className="row-thumb">{m.art}</span><span className="mod-row-main"><strong>{m.name}</strong><span className="muted small">{m.version}</span></span>
    <span className="key-chips">{chips.length?<>{chips.slice(0,5).map(k=><kbd key={k}>{k}</kbd>)}{chips.length>5&&<small>+{chips.length-5}</small>}</>:<small>{loading?'…':hints.length?'Defaults only':'No keys found'}</small>}</span>
    {expanded?<ChevronDown size={18}/>:<ChevronRight size={18}/>}
   </button>
   {expanded&&<div className="km row-controls wb-body">
    {found.length?<div className="klist"><Batch values={found} render={(b,i)=>render(b,i)}/></div>:<p>{loading?'Checking sources…':'No local binding verified.'}</p>}
    {!!hints.length&&<details><summary>Unverified defaults · {hints.length}</summary>{hints.map((b,i)=><p key={i}>{b.key} · {friendly(b.action)} · {b.path}</p>)}</details>}
    {!!paths.length&&<details open><summary>Files · {paths.length}</summary>{files()}</details>}
   </div>}
  </div>
 }
