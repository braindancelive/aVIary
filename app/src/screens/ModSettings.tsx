import {invoke} from '@tauri-apps/api/core'
import {useEffect,useState} from 'react'
import type {Installed,Catalog} from '../api'
import {keys,edit,rows,type Binding} from './bindings'
import {fromNative,type NativeReport,type Change,defaults,scan,save,type Folder,type Scan,type Owner} from './keyFiles'
import './ModSettings.css'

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
 const [extra,setExtra]=useState(false)
 const [busy,setBusy]=useState(false)
 const [chosen,setChosen]=useState<Binding>()
 const [dest,setDest]=useState('')
 const owners=data?.owners||initial
 const all=data?.list||defaults(initial,[])
 const active=all.filter(b=>!b.off)
 const counts=(k:string)=>active.filter(b=>b.key.toLowerCase()===k.toLowerCase())
 const overlap=(k:string)=>new Set(counts(k).map(b=>b.mod)).size>1
 const filtered=all.filter(b=>(disabled||!b.off)&&(!scope||b.scope===scope)&&(!shared||overlap(b.key))&&(!key||key===b.key)&&[b.path,b.action,b.mod,b.scope,b.key].join(' ').toLowerCase().includes(query.toLowerCase()))
 const list=key?filtered:filtered.slice(0,200)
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
   setChosen(undefined);setKey(dest);setQuery('');setScope('');setShared(false)
  }catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 function choose(k:string){if(chosen){setDest(k);setMessage('')}else{setKey(key===k?'':k);setQuery('');setShared(false);setScope('')}}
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
 <div className="board">{(extra?[...rows,keys.slice(-12)]:rows).map((r,i)=><div className="kr" key={i}>{r.map(k=>{
  const c=counts(k)
  return <button key={k} disabled={busy} title={k+' • '+(c.map(b=>b.mod+' / '+b.scope+' / '+b.action).join('\n')||'No detected bindings')} className={'cap '+(overlap(k)?'shared':c.length?'used':'')+((chosen?dest:key)===k?' selected':'')} style={{flexGrow:k==='Space'?5:k.length>4?1.55:1}} onClick={()=>choose(k)}>{k}{!!c.length&&<b>{c.length}</b>}</button>
 })}</div>)}</div>
 <div className="kline"><small className="mint">● One mod</small><small className="warn">● Multiple mods</small><small className="grow">All active contexts · shared keys may be intentional</small><button onClick={()=>setExtra(!extra)}>F13–F24</button></div>
 {chosen&&<div className="editor"><strong>{chosen.mod} · {chosen.action}</strong><p>{chosen.path} · line {chosen.line} · {chosen.scope}</p>
 <div className="kline"><b>{chosen.key} →</b><select aria-label="New key" value={dest} onChange={e=>setDest(e.target.value)}><option value="">Select a key above</option>{keys.map(k=><option key={k}>{k}</option>)}</select><button disabled={busy} onClick={()=>setChosen(undefined)}>Cancel</button><button className="primary" disabled={busy||!dest||chosen.key===dest||collisions} onClick={()=>void apply()}>Back up &amp; save</button></div>
 {dest&&<p className={occupants.length?'warn':'mint'}>{collisions?'Already defined in this TrueKeys context. ':''}{occupants.length?occupants.map(o=>o.mod+' / '+o.scope+' / '+o.action).join(' · '):'No detected binding on this key.'}</p>}
 <small>Close the game first. {chosen.format==='truekeys'?'Moves the entire action group in this context. Inherited actions can change. Presets are separate.':'Check that the mod accepts the new key name.'} A backup is saved beside the original.</small></div>}
 {message&&<strong role="status">{message}</strong>}
 <div className="kline"><b className="grow">{key||'Bindings'} · {filtered.length}</b><button onClick={()=>{setQuery('');setShared(false);setScope('');setKey('')}}>Clear filters</button></div>
 <div className="klist">{list.map((b,i)=><div key={i} className="item"><span className="tag">{b.key}</span><div><strong>{b.mod}{b.off?' · Off':''}</strong> · {b.action}<small>{b.scope} / {b.path}{b.line?' · '+b.line:''}</small></div>{b.off||b.format==='reference'?<small>Reference</small>:<button disabled={busy} onClick={()=>{setChosen(b);setDest('');setMessage('')}}>Rebind</button>}</div>)}
 {!filtered.length&&<p>No matching bindings. Missing entries may use internal controls or unsupported files.</p>}
 {list.length<filtered.length&&<small>Showing the first 200. Narrow the search for more.</small>}</div>
 <details><summary>Inventory &amp; coverage · {owners.length}</summary><div className="inventory">{owners.map((o,i)=><div key={i}><span>{o.name}{!o.enabled?' · Off':''}</span><small>{all.filter(b=>b.mod===o.name).length||'No detected'} bindings</small></div>)}</div></details>
 <p>References are read-only. Registry defaults may differ from saved keys. A blank key can still be used by the game or a compiled mod.</p>
 </section>
}
