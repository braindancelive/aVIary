import {invoke} from '@tauri-apps/api/core'
import {useEffect,useState,useRef,lazy,Suspense} from 'react'
import type {Installed,Catalog} from '../api'
import {keys,edit,rows,parse,type Binding} from './bindings'
import {fromNative,type NativeReport,type Change,defaults,scan,save,type Folder,type Scan,type Owner} from './keyFiles'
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
export function ModSettings({installed,catalog}:{installed?:Installed|null;catalog?:Catalog}){
 const owners:Owner[]=Object.values(installed?.state.mods||{}).map(m=>({name:m.name,enabled:m.enabled,files:m.files,declared:catalog?.mods.find(c=>c.key===m.key)?.entry.claims?.hotkeys||[]}))
 for(const m of installed?.foreign||[])owners.push({name:m.name,enabled:m.enabled,files:[{path:m.path}],declared:[]})
 return <KeyPanel native key={installed?.mods_dir||'none'} initial={owners} where={installed?.mods_dir}/>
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
 const owners=data?.owners||initial
 const all=data?.list||defaults(initial,[])
 const active=all.filter(b=>!b.off)
 const counts=(k:string)=>active.filter(b=>b.key.toLowerCase()===k.toLowerCase())
 const overlap=(k:string)=>new Set(counts(k).map(b=>b.mod)).size>1
 const filtered=all.filter(b=>(disabled||!b.off)&&(!scope||b.scope===scope)&&(!shared||overlap(b.key))&&(!key||key===b.key)&&[b.path,b.action,b.mod,b.scope,b.key].join(' ').toLowerCase().includes(query.toLowerCase()))
 const groups=[...new Set([...owners.filter(o=>disabled||o.enabled).map(o=>o.name),...filtered.map(b=>b.mod)])]
 .map(name=>({name,items:filtered.filter(b=>b.mod===name)}))
 .filter(g=>g.items.length||(!scope&&!shared&&!key&&g.name.toLowerCase().includes(query.toLowerCase())))
 .sort((a,b)=>Number(!!b.items.length)-Number(!!a.items.length)||a.name.localeCompare(b.name))
 useEffect(()=>{if(chosen||message)panel.current?.scrollIntoView({block:'center'})},[chosen,message])
 async function original(b:Binding){
  const f=data?.nativeFiles?.get(b.path)
  const text=f?(await invoke<NativeReport>('modder_keys',{change:{id:f.id,line:0,old:'',new:'',open:true}})).files[0]?.[4]:data?.files.get(b.path)?.source
  if(text===undefined)throw Error('Missing file. Rescan.')
  const matches=parse(b.path,text,b.mod).filter(v=>v.action===b.action&&v.key===b.key&&v.scope===b.scope)
  const binding=/\.json$/i.test(b.path)?matches[0]:b
  if(!binding||(/\.json$/i.test(b.path)&&matches.length!==1))throw Error('Ambiguous or missing setting. Rescan.')
  return {binding:{...binding,off:b.off},text}
 }
 async function openFile(b:Binding){
  setBusy(true);setMessage('');setChosen(undefined)
  try{setDoc(await original(b))}catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 async function saveDoc(b:Binding,document:string){
  const f=data?.nativeFiles?.get(b.path)
  if(f)await discover({id:f.id,line:0,old:'',new:'',document})
  else{
   const backup=await save(data!.files.get(b.path)!,document)
   setMessage('Saved and verified. Backup: '+backup)
   setData(await scan(roots,initial))
  }
 }
 function item(b:Binding,i:number){
  const why=reason(b)
  return <div key={i} className="item"><span className="tag">{b.key}</span><div><strong>{b.mod}</strong> · {b.action}
   <small title={b.path}>{b.scope} · {b.path.split('/').pop()}{b.line&&!/\.json$/i.test(b.path)?' · '+b.line:''}</small>
   {why&&<small className="warn">{why}</small>}</div>
   <div className="kline">{!!b.line&&<button disabled={busy} onClick={()=>void openFile(b)}>Open file</button>}
   {!why&&<button disabled={busy} onClick={()=>{setChosen(b);setDest('');setMessage('')}}>Rebind</button>}</div></div>
 }
 function cap(k:string,span=1){
  const c=counts(k)
  return <button key={k} aria-label={k} style={{gridColumn:'span '+span}} disabled={busy} title={k+' • '+(c.map(b=>b.mod+' / '+b.scope+' / '+b.action).join('\n')||'No detected bindings')} className={'cap '+(overlap(k)?'shared':c.length?'used':'')+((chosen?dest:key)===k?' selected':'')} onClick={()=>choose(k)}>{labels[k]||k}{!!c.length&&<b>{c.length}</b>}</button>
 }
 async function discover(change?:Change){
  const report=await invoke<NativeReport>('modder_keys',{change:change||null})
  setData(fromNative(report,initial))
  if(report.backup)setMessage('Saved and verified. Backup: '+report.backup)
 }
 useEffect(()=>{if(native&&where)void run()},[native,where])
 async function run(add=false){
  setBusy(true);setMessage('');setChosen(undefined)
  try{
   if(native){await discover();return}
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
  const local=data.files.get(chosen.path)
  const s=data.nativeFiles?.get(chosen.path)||local
  if(!s)return
  setBusy(true)
  try{
   if(/\.json$/i.test(chosen.path)){
    const {binding,text}=await original(chosen)
    await saveDoc(chosen,edit(text,binding,dest,all))
   }else{
   const next=edit(s.source,chosen,dest,all)
   if('id' in s){
    const l=next.split('\n')[chosen.line-1]
    const len=chosen.raw.length+next.length-s.source.length
    await discover({id:s.id,line:chosen.line,old:chosen.raw,new:l.slice(chosen.start,chosen.start+len)})
   }else{
    const backup=await save(s,next)
    setMessage('Saved and verified. Backup: '+backup)
    setData(await scan(roots,initial))
   }
   }
   setExpanded(true);setChosen(undefined);setKey(dest);setQuery('');setScope('');setShared(false)
  }catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 function choose(k:string){if(chosen){setDest(k);setMessage('')}else{setExpanded(true);setKey(key===k?'':k);setQuery('');setShared(false);setScope('')}}
 const occupants=counts(dest)
 const collisions=chosen?.format==='truekeys'&&all.some(b=>b.path===chosen.path&&b.scope===chosen.scope&&b.key===dest)
 return <section className="km">
 <div className="kline"><div className="grow"><h2>Mod keybinds</h2><p>{owners.length} inventory entries · {active.length} active bindings · {new Set(active.map(b=>b.key).filter(overlap)).size} shared keys</p></div>
 {roots.length>0&&<><button disabled={busy} onClick={()=>{setRoots([]);setData(undefined);setChosen(undefined);setMessage('');setKey('');setQuery('');setScope('');setShared(false)}}>Reset</button><button disabled={busy} onClick={()=>void run()}>Rescan</button></>}
 <button className="primary" disabled={busy} onClick={()=>void run(true)}>{busy?'Scanning…':native?'Rescan':roots.length?'+ Folder':'Scan game folder'}</button></div>
 <p>{data?(native?'Automatic scan':roots.map(d=>d.name).join(' + '))+' · '+data.checked+' text files checked · '+data.missed+' skipped. Unmanaged files are assumed active.':native?(where?'Reading installed configs…':'Select a game in aVIary first.'):'Choose the game folder containing plugins, scripts and truekeys.ini. Add a save folder separately if needed.'} {where&&'Mods folder: '+where}</p>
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
 <div ref={panel}>
 {chosen&&<div className="editor"><strong>{chosen.mod} · {chosen.action}</strong><p>{chosen.path} · line {chosen.line} · {chosen.scope}</p>
 <div className="kline"><b>{chosen.key} →</b><select aria-label="New key" value={dest} onChange={e=>setDest(e.target.value)}><option value="">Select a key above</option>{keys.map(k=><option key={k}>{k}</option>)}</select><button disabled={busy} onClick={()=>setChosen(undefined)}>Cancel</button><button className="primary" disabled={busy||!dest||chosen.key===dest||collisions} onClick={()=>void apply()}>Back up &amp; save</button></div>
 {dest&&<p className={occupants.length?'warn':'mint'}>{collisions?'Already defined in this TrueKeys context. ':''}{occupants.length?occupants.map(o=>o.mod+' / '+o.scope+' / '+o.action).join(' · '):'No detected binding on this key.'}</p>}
 <small>Close the game first. {chosen.format==='truekeys'?'Moves the entire action group in this context. Inherited actions can change. Presets are separate.':'Check that the mod accepts the new key name.'} A backup is saved beside the original.</small></div>}
 {message&&<strong role="status">{message}</strong>}
 </div>
 {doc&&<Suspense fallback={<p>Loading editor…</p>}><ConfigEditor {...doc} close={()=>setDoc(undefined)} save={value=>saveDoc(doc.binding,value)}/></Suspense>}
 <div className="kline"><button className="grow heading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'▾':'▸'} Bindings{key?' · '+key:''} · {filtered.length}</button><button onClick={()=>{setQuery('');setShared(false);setScope('');setKey('')}}>Clear filters</button></div>
 {expanded&&<div className="klist">{filtered.map(item)}{!filtered.length&&<p>No matching bindings found.</p>}</div>}
 <details open className="modgroups"><summary>Mods · {groups.length}</summary>
 {groups.map(g=><details key={g.name}><summary>{g.name} <small>{g.items.length?g.items.length+' bindings':'No bindings detected'}</small></summary>
 <div className="klist">{g.items.map(item)}{!g.items.length&&<p>No supported settings detected for this mod.</p>}</div></details>)}</details>
 <p>Shared keys may be intentional across contexts. Undetected keys can still be used by the game or compiled mods.</p>
 </section>
}
