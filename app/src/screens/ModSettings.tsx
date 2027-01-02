import {invoke} from '@tauri-apps/api/core'
import {useEffect,useState,useRef,lazy,Suspense} from 'react'
import type {Installed,Catalog} from '../api'
import {identity,settings,flip,friendly} from './preferences'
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
 const owners:Owner[]=Object.values(installed?.state.mods||{}).map(m=>({summary:catalog?.mods.find(c=>c.key===m.key)?.entry.summary?.en,name:m.name,enabled:m.enabled,files:m.files,declared:catalog?.mods.find(c=>c.key===m.key)?.entry.claims?.hotkeys||[]}))
 for(const m of installed?.foreign||[]){
  const name=identity(m.name)
  const parent=owners.find(o=>o.name.toLowerCase()===name.toLowerCase())
  if(parent)parent.files=[...parent.files,{path:m.path}]
  else owners.push({name,enabled:m.enabled,files:[{path:m.path}],declared:[],unmanaged:true})
 }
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
 const [board,setBoard]=useState(false)
 const [selected,select]=useState('')
 const [filter,setFilter]=useState('')
 const [search,setSearch]=useState('')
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
 const mods=owners.map(o=>{
  const items=all.filter(b=>b.mod===o.name)
  const prefs=(data?.prefs||[]).filter(b=>b.mod===o.name)
  const sources=(data?.sources||[]).filter(f=>f.mod===o.name)
  const editable=items.filter(b=>!reason(b)).length
  const flags=prefs.filter(b=>!b.off).length
  const game=/^(homestead|vice living|ostimgta)\b/i.test(o.name)
  const partial=items.length>editable||sources.some(f=>!items.some(b=>b.path===f.path)&&!prefs.some(b=>b.path===f.path))
  const status=partial&&editable+flags?'Partial support':editable+flags?'Configurable':game?'In-game settings':items.length?'Read only':sources.length?'Needs inspection':'No external settings found'
  return {...o,items,prefs,sources,editable,flags,status,game,partial}
 })
 const current=mods.find(m=>m.name===selected)
 const shown=mods.filter(m=>(!filter||({settings:m.flags,keys:m.items.length,partial:m.partial,game:m.game,none:!m.sources.length&&!m.items.length,attention:m.partial||m.unmanaged,off:!m.enabled} as Record<string,unknown>)[filter])&&[m.name,...m.items.flatMap(b=>[b.key,b.action]),...m.prefs.map(b=>b.action)].join(' ').toLowerCase().includes(search.trim().toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name))
 useEffect(()=>{if(chosen||message)panel.current?.scrollIntoView({block:'center'})},[chosen,message])
 async function original(b:Binding){
  const f=data?.nativeFiles?.get(b.path)
  const text=f?(await invoke<NativeReport>('modder_keys',{change:{id:f.id,line:0,old:'',new:'',open:true}})).files[0]?.[4]:data?.files.get(b.path)?.source
  if(text===undefined)throw Error('Missing file. Rescan.')
  if(!b.line)return {binding:{...b,line:1},text}
  const matches=(b.toggle?settings(b.path,text,b.mod):parse(b.path,text,b.mod)).filter(v=>v.action===b.action&&v.key===b.key&&v.scope===b.scope)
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
  if(f)await discover({id:f.id,line:0,old:'',new:'',document})
  else{
   const backup=await save(data!.files.get(b.path)!,document)
   setMessage('Saved and verified. Backup: '+backup)
   setData(await scan(roots,initial))
  }
  setUndo({b,before,after:document});setConfirm(false)
 }
 async function mutate(b:Binding,restore=false){
  setBusy(true);setMessage('')
  try{
   const {binding,text}=await original(restore?{...b,line:0}:b)
   if(restore&&text!==undo?.after)throw Error('The saved file has since changed. Restore cancelled.')
   await saveDoc(b,restore?undo!.before:flip(text,binding),text)
   if(restore)setUndo(undefined)
  }catch(e){setMessage((e as {detail?:string})?.detail||String(e))}
  finally{setBusy(false)}
 }
 function item(b:Binding,i:number){
  const why=reason(b)
  return <div key={i} className="item"><span className="tag">{b.key}</span><div><strong>{board?b.mod+' · ':''}{friendly(b.action)}</strong>
   <small>{b.path.endsWith('.tsv')?'Profile · '+b.path.split('/').at(-2):b.scope}{overlap(b.key)?' · Shared key':''}</small>
   {why&&<small className="warn">{why}</small>}</div>
   <div className="kline">{!!b.line&&<button disabled={busy} onClick={()=>void openFile(b)}>Open file</button>}
   {!why&&<button disabled={busy} onClick={()=>{setChosen(b);setCapture(true);setDest('');setMessage('')}}>Rebind</button>}</div></div>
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
 return <section className="km">
 <div className="kline"><div className="grow"><h2>Mod Settings</h2><p>{owners.length} inventory entries · {active.length} active bindings · {new Set(active.map(b=>b.key).filter(overlap)).size} shared keys</p></div>
 {roots.length>0&&<><button disabled={busy} onClick={()=>{setRoots([]);setData(undefined);setChosen(undefined);setMessage('');setKey('');setQuery('');setScope('');setShared(false)}}>Reset</button><button disabled={busy} onClick={()=>void run()}>Rescan</button></>}
 <button className="primary" disabled={busy} onClick={()=>void run(true)}>{busy?'Scanning…':native?'Rescan':roots.length?'+ Folder':'Scan game folder'}</button></div>
 <div className="kline"><button className={!board?'chosen':''} onClick={()=>{setBoard(false);select('');setChosen(undefined)}}>Installed Mods</button><button className={board?'chosen':''} onClick={()=>{setBoard(true);setChosen(undefined)}}>Keyboard & conflicts</button>
 {undo&&<><span className="grow"/><button disabled={busy} onClick={()=>confirm?void mutate(undo.b,true):setConfirm(true)}>{confirm?'Confirm restore':'Undo last save · '+undo.b.mod}</button>{confirm&&<button onClick={()=>setConfirm(false)}>Cancel</button>}</>}</div>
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
 {board?<><div className="kline"><button className="grow heading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?'▾':'▸'} Bindings{key?' · '+key:''} · {filtered.length}</button><button onClick={()=>{setQuery('');setShared(false);setScope('');setKey('')}}>Clear filters</button></div>
 {expanded&&<div className="klist">{filtered.map(item)}{!filtered.length&&<p>No matching bindings found.</p>}</div>}
 </>:current?<article className="profile">
 <div className="kline"><button onClick={()=>{select('');setChosen(undefined)}}>← All mods</button><h2 className="grow">{current.name}</h2><small>{current.status}</small></div>
 {current.summary&&<p>{current.summary}</p>}
 <strong>How it works</strong>
 <p>{/^homestead\b/i.test(current.name)?'Use Homestead → Settings → General for the menu key. Only named key rows can be rebound here. Check the profile before saving. ':current.game?'Check the in-game menu for additional settings. ':''}
 {current.sources.length?'Open file jumps to the detected setting. Close the game before edits and restart it to load changes. ':!current.game?'No supported configuration found. Controls may be built into the mod. ':''}
 {current.items.some(b=>/\.luau?$/i.test(b.path))&&'Script inputs are shown for conflict checks. Only the mod author can confirm an external override.'}</p>
 {!!current.prefs.length&&<><strong>Settings</strong>{current.prefs.map((b,i)=><div className="kline" key={i}><span className="grow">{friendly(b.action)} <small> · {b.scope}</small></span><button disabled={busy} onClick={()=>void openFile(b)}>Open file</button><button disabled={busy||b.off} role="switch" aria-checked={b.raw.toLowerCase()==='true'} onClick={()=>void mutate(b)}>{b.raw.toLowerCase()==='true'?'On':'Off'}</button></div>)}</>}
 {!!current.items.length&&<><strong>Controls</strong><div className="klist">{current.items.map(item)}</div></>}
 {current.sources.filter(f=>/\.tsv$/i.test(f.path)||(!current.items.some(b=>b.path===f.path)&&!current.prefs.some(b=>b.path===f.path))).map(f=><div key={f.path} className="kline"><small className="grow">{f.path.endsWith('.tsv')?'Profile · '+f.path.split('/').at(-2):'Manual settings · '+f.path.split('/').pop()}</small><button disabled={busy} onClick={()=>void openFile({mod:current.name,path:f.path,scope:'Profile',action:'Configuration',line:0,start:0,raw:'',key:'',format:'reference',off:f.off})}>{f.path.endsWith('.tsv')?'Inspect profile':'Open file'}</button></div>)}
 <details><summary>Advanced · sources and diagnostics</summary>
 {current.sources.map(f=><p key={f.path}>{f.path} · {f.off?'Disabled':f.path.split('.').pop()} · {current.unmanaged?'Local discovery':'Inventory match'}</p>)}
 {[...current.items,...current.prefs].map((b,i)=><p key={i}>{b.path}{b.line&&!/\.json$/i.test(b.path)?' · line '+b.line:''} · {b.action} = {b.raw} · {b.toggle?'Boolean':b.format}</p>)}
 {!current.sources.length&&current.files.map((f,i)=><p key={i}>{f.path}</p>)}</details>
 </article>:<>
 <div className="kline"><input type="search" aria-label="Search installed mods" className="grow" placeholder="Find a mod, setting or key" value={search} onChange={e=>setSearch(e.target.value)}/>
 <select aria-label="Support" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All mods</option><option value="settings">Editable settings</option><option value="keys">Known controls</option><option value="partial">Partial support</option><option value="game">In-game settings</option><option value="none">No configuration found</option><option value="attention">Needs attention</option><option value="off">Disabled</option></select></div>
 <div className="products">{shown.map(m=><button key={m.name} onClick={()=>select(m.name)}><span className="grow"><strong>{m.name}</strong><small>{m.unmanaged?'Local · ':''}{!m.enabled?'Disabled · ':''}{m.status}</small></span><small>{m.flags} settings · {m.editable} rebindable · {m.items.length} known keys</small><span>›</span></button>)}
 {!shown.length&&<p>No mods match this view.</p>}</div></>}
 <p>Shared keys may be intentional across contexts. Undetected keys can still be used by the game or compiled mods.</p>
 </section>
}
