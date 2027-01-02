import {invoke} from '@tauri-apps/api/core'
import {useEffect,useRef,useState,lazy,Suspense} from 'react'
import type {Installed,Catalog} from '../api'
import {keys,rows,edit,parse,normal,humanize,keyAccepted,type Binding} from './bindings'
import {buildModel,ownersFrom,serializeSetting,replaceSettingInSource,findJsonSettingSpan,type Model,type ModModel,type FileModel,type Setting} from './configModel'
import type {NativeReport} from './keyFiles'
import './ModSettings.css'

const ConfigEditor=lazy(()=>import('./ConfigEditor'))

type NativeChange={id:string;line:number;old:string;new:string;open?:boolean;document?:string;kind?:'setting';column?:number}
type DetailTab='overview'|'settings'|'controls'|'how'|'advanced'
type Filter='all'|'settings'|'controls'|'partial'|'in-game'|'attention'|'none'
const FILTERS:{id:Filter;label:string}[]=[
 {id:'all',label:'All'},{id:'settings',label:'Settings available'},{id:'controls',label:'Keybindings'},
 {id:'partial',label:'Partial'},{id:'in-game',label:'In-game'},{id:'none',label:'No config found'},{id:'attention',label:'Needs attention'}
]
const CATEGORY_ORDER=['General','Gameplay','Interface','Audio','Camera','Vehicles','Keybindings','Advanced']
const labels:Record<string,string>={Left:'\u2190',Up:'\u2191',Down:'\u2193',Right:'\u2192',PageUp:'PgUp',PageDown:'PgDn',Insert:'Ins',Delete:'Del',Tilde:'~',Minus:'-',Equals:'=',LBracket:'[',RBracket:']',Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',CapsLock:'Caps',LShift:'Shift',RShift:'Shift',LCtrl:'Ctrl',RCtrl:'Ctrl',LAlt:'Alt',RAlt:'Alt',Backspace:'\u232b'}

function uiError(e:unknown){
 const detail=(e as {detail?:string})?.detail
 return typeof detail==='string'?detail:String(e)
}
function defaultMod(model:Model){
 return model.mods.find(m=>m.installed&&m.capability!=='none')||model.mods.find(m=>m.capability!=='none')||model.mods[0]
}
function defaultTab(mod:ModModel):DetailTab{
 if(mod.editableSettings>0)return 'settings'
 if(mod.editableBindings>0)return 'controls'
 return 'overview'
}
function capClass(capability:string){
 if(['configurable','settings','controls'].includes(capability))return 'good'
 if(['partial','source-controls','profile'].includes(capability))return 'amber'
 if(capability==='in-game')return 'blue'
 if(capability==='attention')return 'red'
 return 'grey'
}
function evidenceText(evidence:string){
 const map:Record<string,string>={
  'install-path':'Listed by aVIary install records for this mod.',
  'install-directory':'Found in a folder owned by this mod\'s install record.',
  'module-name':'Matched by module name. Ownership is inferred.',
  'integration-profile':'Found at a known integration location for this mod.',
  'standalone-config':'Standalone configuration file with no installed mod entry.',
  'unmanaged-component':'Configuration found on disk, but not in aVIary install records.',
  ambiguous:'Could belong to more than one installed mod.'
 }
 return map[evidence]||evidence
}
function reloadText(file?:FileModel){
 if(!file||file.reload==='unknown')return 'Reload behaviour is not documented. Restart the game after saving to be safe.'
 if(file.reload==='live')return 'File comments say changes are read while the game runs. Close the game before saving, then verify in-game.'
 return 'File comments say to close or restart the game after saving.'
}
function sourceBadge(b:Binding){
 if(!b.line){
  if(b.path==='aVIary catalogue')return 'Catalogue claim'
  return 'In-game setting'
 }
 if(/\.lua[u]?$/i.test(b.path))return 'Script - read-only'
 if(/truekeys\.ini$/i.test(b.path))return 'TrueKeys'
 if(/\.tsv$/i.test(b.path))return 'TSV'
 return (b.path.split('.').pop()||'file').toUpperCase()
}
function bindingReason(b:Binding){
 if(b.off)return 'Mod disabled'
 if(b.why)return b.why
 if(b.format!=='reference')return ''
 if(!b.line)return b.path
 if(/\.lua[u]?$/i.test(b.path))return 'Declared in script code - read-only for now'
 if(/truekeys\.ini$/i.test(b.path))return 'Native or blocked mapping - change it in TrueKeys'
 if(/^\d+$/.test(b.raw))return 'Unverified numeric key code - open the file to edit it manually'
 if(/\.tsv$/i.test(b.path))return 'Profile or TSV field - use Open file to edit it manually'
 return 'Custom format - open the file to edit it manually'
}
function actionLabel(b:Binding){
 if(/^(Script input|Declared shortcut|Homestead key)/i.test(b.action))return b.action
 return humanize(b.action)
}
function boolCurrent(s:Setting){
 if(s.options&&s.options.length>=2)return s.raw.trim().toLowerCase()===s.options[0]!.toLowerCase()
 return String(s.value).toLowerCase()==='true'||s.raw.trim().toLowerCase()==='true'
}
function settingCurrent(s:Setting):string|boolean{
 if(s.type==='boolean')return boolCurrent(s)
 return String(s.value)
}
function settingText(s:Setting){return s.type==='boolean'?'On / off':String(s.value)}
function captureKey(e:KeyboardEvent):string|undefined{
 const c=e.code
 if(/^Key[A-Z]$/.test(c))return c.slice(3)
 if(/^Digit[0-9]$/.test(c))return c.slice(5)
 if(/^F(?:[1-9]|1[0-9]|2[0-4])$/.test(c))return c
 if(/^Numpad[0-9]$/.test(c))return 'Num'+c.slice(6)
 const map:Record<string,string>={
  Backquote:'Tilde',Minus:'Minus',Equal:'Equals',BracketLeft:'LBracket',BracketRight:'RBracket',Backslash:'Backslash',
  Semicolon:'Semicolon',Quote:'Quote',Comma:'Comma',Period:'Period',Slash:'Slash',Space:'Space',Tab:'Tab',Enter:'Enter',
  Backspace:'Backspace',CapsLock:'CapsLock',Escape:'Esc',ArrowUp:'Up',ArrowDown:'Down',ArrowLeft:'Left',ArrowRight:'Right',
  Insert:'Insert',Delete:'Delete',Home:'Home',End:'End',PageUp:'PageUp',PageDown:'PageDown',ShiftLeft:'LShift',ShiftRight:'RShift',
  ControlLeft:'LCtrl',ControlRight:'RCtrl',AltLeft:'LAlt',AltRight:'RAlt'
 }
 return map[c]
}
function captureHint(b:Binding){
 if(b.accept==='letter-digit')return 'This field accepts one letter or digit.'
 if(b.accept==='persistent')return 'Persistent Cars accepts letters, digits, F1-F12, arrows, Enter, Backspace, Space, Tab, Esc, Insert, Delete, Home, End, PgUp, PgDn, Num0-Num9 or mouse buttons. Use the selector for mouse buttons.'
 if(/^VK_/i.test(b.raw))return 'This VK_ field accepts a letter, digit or F-key name.'
 return 'This file does not accept that key or modifier combination.'
}

export function ModSettings({installed,catalog}:{installed?:Installed|null;catalog?:Catalog}){
 const [report,setReport]=useState<NativeReport|null>(null)
 const [model,setModel]=useState<Model|null>(null)
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')
 const [view,setView]=useState<'mods'|'keys'>('mods')
 const [selected,setSelected]=useState('')
 const [tab,setTab]=useState<DetailTab>('overview')
 const [query,setQuery]=useState('')
 const [filter,setFilter]=useState<Filter>('all')
 const [drafts,setDrafts]=useState<Record<string,string|boolean>>({})
 const [settingsQuery,setSettingsQuery]=useState('')
 const [rebind,setRebind]=useState<{binding:Binding;modId:string}|null>(null)
 const [dest,setDest]=useState('')
 const [captureError,setCaptureError]=useState('')
 const [doc,setDoc]=useState<{binding:Binding;text:string;readOnly?:boolean;reason?:string}|null>(null)
 const [busyAction,setBusyAction]=useState(false)
 const [device,setDevice]=useState('Keyboard')
 const [mapKey,setMapKey]=useState('')
 const captureRef=useRef<HTMLDivElement>(null)
 const loadError=useRef('')

 async function load(change?:NativeChange):Promise<boolean>{
  setBusy(true); if(!change)setLoading(true); setError(''); loadError.current=''
  try{
   const nextReport=await invoke<NativeReport>('modder_keys',{change:change||null})
   const nextModel=buildModel(nextReport,ownersFrom(installed,catalog),{modsDir:installed?.mods_dir})
   setReport(nextReport); setModel(nextModel)
   if(!change){
    setDrafts({}); setMessage('')
    let pick=selected&&nextModel.mods.some(m=>m.id===selected)?selected:''
    if(!pick){const first=defaultMod(nextModel); if(first){pick=first.id; setTab(defaultTab(first))}}
    setSelected(pick)
   }
   if(nextReport.backup)setMessage('Saved and verified by reading the file back. Backup: '+nextReport.backup)
   return true
  }catch(e){
   const msg=uiError(e); loadError.current=msg; setError(msg); return false
  }finally{setBusy(false); setLoading(false)}
 }

 useEffect(()=>{void load()},[installed?.mods_dir])
 // If package metadata arrives after the first scan, rebuild declared references without rescanning files.
 useEffect(()=>{
  if(report)setModel(buildModel(report,ownersFrom(installed,catalog),{modsDir:installed?.mods_dir}))
 },[installed,catalog])

 useEffect(()=>{
  if(!rebind)return
  captureRef.current?.focus()
  const b=rebind.binding
  const onKey=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null
   if(target&&/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))return
   e.preventDefault(); e.stopPropagation()
   if(e.repeat)return
   if(e.code==='Escape'){
    setRebind(null); setDest(''); setCaptureError('')
    return
   }
   if(/^(Shift|Control|Alt|Meta)(Left|Right)$/.test(e.code))return
   const base=captureKey(e)
   if(!base){setCaptureError('That key is not in the supported table. Use the selector below.'); return}
   const chord=b.raw.includes('+')
   const mods:string[]=[]
   if(e.ctrlKey)mods.push('Ctrl')
   if(e.altKey)mods.push('Alt')
   if(chord&&e.shiftKey)mods.push('Shift')
   if(e.metaKey)mods.push('Win')
   if(mods.length&&!chord){setDest(''); setCaptureError(captureHint(b)); return}
   const candidate=mods.length?[...mods,base].join('+'):base
   if(!keyAccepted(b,candidate)){setDest(''); setCaptureError(captureHint(b)); return}
   setDest(candidate); setCaptureError('')
  }
  window.addEventListener('keydown',onKey,true)
  return ()=>window.removeEventListener('keydown',onKey,true)
 },[rebind])

 const selectedMod=model?.mods.find(m=>m.id===selected)
 const allBindings=model?.bindings||[]
 const activeBindings=allBindings.filter(b=>!b.off)

 function selectMod(id:string){
  const mod=model?.mods.find(m=>m.id===id)
  if(!mod)return
  setSelected(id); setTab(defaultTab(mod)); setDrafts({}); setSettingsQuery(''); setRebind(null); setDest(''); setCaptureError(''); setError(''); setMessage('')
 }
 function conflictsFor(b:Binding){
  const k=normal(b.key); if(!k)return [] as Binding[]
  return activeBindings.filter(a=>a.path!==b.path||a.line!==b.line||a.modId!==b.modId).filter(a=>normal(a.key)===k)
 }
 function proposedConflicts(){
  if(!rebind||!dest)return [] as Binding[]
  const k=normal(dest); if(!k)return [] as Binding[]
  const chosen=rebind.binding
  return activeBindings.filter(a=>!(a.path===chosen.path&&a.line===chosen.line&&a.modId===chosen.modId)).filter(a=>normal(a.key)===k)
 }
 async function readFull(file:FileModel){
  const r=await invoke<NativeReport>('modder_keys',{change:{id:file.id,line:0,old:'',new:'',open:true}})
  const text=r.files[0]?.[4]
  if(text===undefined)throw Error('The source file could not be opened. Rescan first.')
  return text
 }
 function readOnlyReason(file:FileModel){
  if(!file.enabled)return 'Read only - mod disabled.'
  if(file.role==='source-code')return 'Read only - executable script code. aVIary does not rewrite scripts.'
  if(file.format==='jsonc')return 'Read only - JSON with comments is kept read-only so comments and trailing commas are not stripped.'
  if(file.format==='unknown')return 'Read only - this file could not be parsed with a safe adapter.'
  return undefined
 }
 async function openFile(file:FileModel,line=1,raw='',start=0){
  setBusyAction(true); setError('')
  try{
   const text=await readFull(file)
   const binding:Binding={mod:file.modName,modId:file.modId,key:'',action:file.rel.split('/').pop()||'File',scope:file.role,path:file.path,line,start,raw,format:'named'}
   setDoc({binding,text,readOnly:!!readOnlyReason(file),reason:readOnlyReason(file)})
  }catch(e){setError(uiError(e))}
  finally{setBusyAction(false)}
 }
 async function openFileForBinding(b:Binding,mod:ModModel){
  const file=mod.files.find(f=>f.path===b.path)
  if(!file){setError('No source file is known for this reference.'); return}
  await openFile(file,b.line,b.raw,b.start)
 }
 async function openFileForSetting(s:Setting,mod:ModModel){
  const file=mod.files.find(f=>f.id===s.fileId)
  if(!file){setError('No source file is known for this setting.'); return}
  setBusyAction(true); setError('')
  try{
   const text=await readFull(file)
   const span=s.format==='json'?findJsonSettingSpan(text,s.path||[]):{line:s.line,start:s.start,raw:s.raw}
   const binding:Binding={mod:mod.name,modId:mod.id,key:'',action:s.label,scope:s.category,path:file.path,line:span.line,start:span.start,raw:span.raw,format:'named'}
   setDoc({binding,text,readOnly:!!readOnlyReason(file),reason:readOnlyReason(file)})
  }catch(e){setError(uiError(e))}
  finally{setBusyAction(false)}
 }
 async function openProfile(mod:ModModel){
  const file=mod.files.find(f=>f.profile)
  if(!file||!mod.profile)return
  await openFile(file,mod.profile.line,mod.profile.raw,mod.profile.start)
 }
 async function saveDocument(binding:Binding,document:string){
  const file=model?.files.find(f=>f.path===binding.path)
  if(!file)throw Error('The file is no longer present. Rescan.')
  const ok=await load({id:file.id,line:0,old:'',new:'',document})
  if(!ok)throw Error(loadError.current||'Save failed. Check the message above Rescan.')
  setDrafts({}); setDoc(null)
 }
 async function applySetting(s:Setting,mod:ModModel,draft:string|boolean){
  setBusyAction(true); setError(''); setMessage('')
  try{
   const {raw}=serializeSetting(s,draft)
   if(raw===s.raw){setDrafts(old=>{const next={...old}; delete next[s.id]; return next}); return}
   const file=mod.files.find(f=>f.id===s.fileId)
   if(!file)throw Error('The file is no longer present. Rescan.')
   let ok=false
   if(s.format==='json'){
    const full=await readFull(file)
    const span=findJsonSettingSpan(full,s.path||[])
    if(span.raw!==s.raw)throw Error('The file changed. Rescan before editing.')
    const next=replaceSettingInSource(full,{...s,offset:span.offset,raw:span.raw,line:span.line,start:span.start},raw)
    ok=await load({id:file.id,line:0,old:'',new:'',document:next})
   }else{
    ok=await load({id:file.id,line:s.line,old:s.raw,new:raw,kind:'setting',column:s.column})
   }
   setDrafts(old=>{if(!ok)return old; const next={...old}; delete next[s.id]; return next})
  }catch(e){setError(uiError(e))}
  finally{setBusyAction(false)}
 }
 async function applyBinding(){
  if(!rebind||!dest||!model)return
  const b=rebind.binding
  const mod=model.mods.find(m=>m.id===rebind.modId)
  if(!mod)return
  if(!keyAccepted(b,dest)){setCaptureError(captureHint(b)); return}
  setBusyAction(true); setError(''); setMessage('')
  try{
   const file=mod.files.find(f=>f.path===b.path)
   if(!file)throw Error('The source file is no longer present. Rescan.')
   let ok=false
   if(file.format==='json'){
    const full=await readFull(file)
    const matches=parse(b.path,full,b.mod).filter(v=>v.action===b.action&&v.key===b.key&&v.scope===b.scope)
    if(matches.length!==1)throw Error('The binding changed in the file. Rescan before rebinding.')
    const next=edit(full,matches[0],dest,allBindings)
    ok=await load({id:file.id,line:0,old:'',new:'',document:next})
   }else{
    const next=edit(file.source,b,dest,allBindings)
    const nextLine=next.split('\n')[b.line-1]||''
    const len=b.raw.length+(next.length-file.source.length)
    const newRaw=nextLine.slice(b.start,b.start+len)
    if(file.format==='tsv')ok=await load({id:file.id,line:b.line,old:b.raw,new:newRaw,kind:'setting',column:b.column})
    else ok=await load({id:file.id,line:b.line,old:b.raw,new:newRaw})
   }
   if(ok){setRebind(null); setDest(''); setCaptureError('')}
  }catch(e){setError(uiError(e))}
  finally{setBusyAction(false)}
 }
 function startRebind(b:Binding,mod:ModModel){
  setError(''); setMessage(''); setDest(''); setCaptureError('')
  setRebind({binding:b,modId:mod.id})
 }

 const mods=model?.mods||[]
 const counts:Record<Filter,number>={
  all:mods.length,
  settings:mods.filter(m=>m.editableSettings>0).length,
  controls:mods.filter(m=>m.bindings.length>0).length,
  partial:mods.filter(m=>m.capability==='partial').length,
  'in-game':mods.filter(m=>m.capability==='in-game').length,
  none:mods.filter(m=>m.capability==='none').length,
  attention:mods.filter(m=>m.capability==='attention').length
 }
 const q=query.trim().toLowerCase()
 const filteredMods=mods.filter(m=>{
  const pass=filter==='all'||(filter==='settings'&&m.editableSettings>0)||(filter==='controls'&&m.bindings.length>0)||
   (filter==='partial'&&m.capability==='partial')||(filter==='in-game'&&m.capability==='in-game')||
   (filter==='none'&&m.capability==='none')||(filter==='attention'&&m.capability==='attention')
  if(!pass)return false
  if(!q)return true
  return [m.name,m.id,m.source||'',m.description||'',m.howToUse||'',m.status,...m.files.map(f=>f.rel),...m.bindings.map(b=>b.key+' '+b.action)].join(' ').toLowerCase().includes(q)
 })
 const stats=model?{
  settings:model.mods.reduce((n,m)=>n+m.editableSettings,0),
  controls:model.mods.reduce((n,m)=>n+m.editableBindings,0)
 }:null

 function cap(k:string,span=1){
  const c=activeBindings.filter(b=>normal(b.key)===normal(k))
  const shared=new Set(c.map(b=>b.modId||b.mod)).size>1
  return <button key={k} aria-label={k} style={{gridColumn:'span '+span}} disabled={busy} title={k+' - '+(c.map(b=>b.mod+' / '+b.scope+' / '+actionLabel(b)).join('\n')||'No detected bindings')} className={'cap '+(shared?'shared':c.length?'used':'')+(mapKey===k?' selected':'')} onClick={()=>setMapKey(mapKey===k?'':k)}>{labels[k]||k}{!!c.length&&<b>{c.length}</b>}</button>
 }

 const detailBody=selectedMod&&(
  <>
   <div className="detail-head">
    <div>
     <h2>{selectedMod.name}</h2>
     <div className="badges"><span className={'badge2 '+capClass(selectedMod.capability)}>{selectedMod.status}</span>
      {selectedMod.installed?(selectedMod.enabled?<span className="badge2 grey">Installed</span>:<span className="badge2 red">Disabled</span>):<span className="badge2 grey">Not in install records</span>}
     </div>
    </div>
    <div className="kline">
     {selectedMod.editableSettings>0&&<button onClick={()=>setTab('settings')}>Settings ({selectedMod.editableSettings})</button>}
     {selectedMod.bindings.length>0&&<button onClick={()=>setTab('controls')}>Controls ({selectedMod.bindings.length})</button>}
    </div>
   </div>
   <div className="tabs" role="tablist" aria-label="Mod details">
    {(['overview','settings','controls','how','advanced'] as DetailTab[]).map(t=>
     <button key={t} role="tab" aria-selected={tab===t} className={tab===t?'chosen':''} onClick={()=>{setTab(t); setRebind(null); setDest(''); setCaptureError('')}}>
      {t==='overview'?'Overview':t==='settings'?`Settings${selectedMod.settings.length?' ('+selectedMod.settings.length+')':''}`:t==='controls'?`Controls${selectedMod.bindings.length?' ('+selectedMod.bindings.length+')':''}`:t==='how'?'How it works':'Advanced'}
     </button>
    )}
   </div>
   {tab==='overview'&&<div className="pane overview">
    <p className="lead">{selectedMod.description||selectedMod.explanation}</p>
    {selectedMod.description&&<p>{selectedMod.explanation}</p>}
    {selectedMod.howToUse&&<div className="callout"><strong>Using it</strong><p>{selectedMod.howToUse}</p></div>}
    {selectedMod.profile&&<div className="callout amber"><strong>Homestead profile found</strong><p>Homestead keeps profile settings in <code>homestead-settings.tsv</code> in the save folder. Values are shown for inspection only because the compact row has no published field names.</p><button onClick={()=>void openProfile(selectedMod)} disabled={busyAction}>Open profile file</button></div>}
    <div className="quick">
     <div><strong>{selectedMod.editableSettings}</strong><span>editable settings</span></div>
     <div><strong>{selectedMod.editableBindings}</strong><span>editable controls</span></div>
     <div><strong>{selectedMod.readOnlySettings+selectedMod.readOnlyBindings}</strong><span>read-only items</span></div>
     <div><strong>{selectedMod.files.length}</strong><span>related files</span></div>
    </div>
    <p className="muted">{reloadText(selectedMod.files.find(f=>['user-config','keybindings','profile'].includes(f.role)&&f.reload!=='unknown'))}</p>
   </div>}
   {tab==='settings'&&<div className="pane">
    {selectedMod.profile&&<div className="callout amber"><strong>Homestead profile - read-only positional values</strong><p>Found format {selectedMod.profile.version} with {selectedMod.profile.cells.length} values: <code>{selectedMod.profile.cells.join(' | ')}</code></p><small>Field meanings for this compact row are not published. Change these in Homestead's in-game settings or open the file as a last resort.</small><div className="kline"><button onClick={()=>void openProfile(selectedMod)} disabled={busyAction}>Open profile file</button></div></div>}
    {selectedMod.settings.length>0&&<div className="kline"><input className="grow" type="search" placeholder="Find a setting or category" aria-label="Find a setting" value={settingsQuery} onChange={e=>setSettingsQuery(e.target.value)}/></div>}
    {selectedMod.settings.length===0&&!selectedMod.profile&&<div className="empty"><strong>No editable settings were discovered for this mod.</strong><p>{selectedMod.explanation}</p></div>}
    {(()=>{
     const sq=settingsQuery.trim().toLowerCase()
     const shown=selectedMod.settings.filter(s=>!sq||[s.label,s.field,s.category,s.description||''].join(' ').toLowerCase().includes(sq))
     const cats=[...new Set(shown.map(s=>s.category))].sort((a,b)=>{
      const ia=CATEGORY_ORDER.indexOf(a),ib=CATEGORY_ORDER.indexOf(b); return (ia<0?99:ia)-(ib<0?99:ib)||a.localeCompare(b)
     })
     if(selectedMod.settings.length>0&&!shown.length)return <p className="muted">No settings match this search.</p>
     return cats.map(cat=><section className="cat" key={cat}>
      <h3>{cat}</h3>
      {shown.filter(s=>s.category===cat).map(s=>{
       const current=settingCurrent(s)
       const draft=drafts[s.id]
       const dirty=draft!==undefined
       return <div className={'setting'+(s.editable?'':' readonly')} key={s.id}>
        <div className="setting-main">
         <div className="setting-label"><strong>{s.label}</strong>
          {s.confidence!=='documented'&&<span className="pill" title="Type inferred from the file value. Check the result in-game.">{s.confidence}</span>}
          <span className="pill" title={reloadText(selectedMod.files.find(f=>f.id===s.fileId))}>{s.reload==='live'?'live reload':s.reload==='restart'?'restart':'reload unknown'}</span>
         </div>
         {s.description&&<p className="desc">{s.description}</p>}
         {!s.editable&&<small className="warn">{s.readOnlyReason||'Read-only value.'}</small>}
        </div>
        <div className="setting-control">
         {s.editable&&s.type==='boolean'&&<label className="switch"><input type="checkbox" checked={typeof draft==='boolean'?draft:current as boolean} disabled={busyAction} onChange={e=>setDrafts({...drafts,[s.id]:e.target.checked})}/><span>{((typeof draft==='boolean'?draft:current)as boolean)?(s.options?.[0]||'On'):(s.options?.[1]||'Off')}</span></label>}
         {s.editable&&s.type==='enum'&&<select aria-label={s.label} value={String(draft??current)} disabled={busyAction} onChange={e=>setDrafts({...drafts,[s.id]:e.target.value})}>{(s.options||[]).map(o=><option key={o} value={o}>{o}</option>)}</select>}
         {s.editable&&s.type==='number'&&<input aria-label={s.label} type="number" value={String(draft??current)} min={s.min} max={s.max} step={s.step??(s.integer?1:'any')} disabled={busyAction} onChange={e=>setDrafts({...drafts,[s.id]:e.target.value})}/>}
         {s.editable&&s.type==='string'&&<input aria-label={s.label} type="text" value={String(draft??current)} maxLength={300} disabled={busyAction} onChange={e=>setDrafts({...drafts,[s.id]:e.target.value})}/>}
         {!s.editable&&<><output className="rovalue">{s.type==='boolean'?(boolCurrent(s)?'On':'Off'):settingText(s)}</output><button disabled={busyAction} onClick={()=>void openFileForSetting(s,selectedMod)}>Open file</button></>}
         {s.editable&&dirty&&<><button className="primary" disabled={busyAction} onClick={()=>void applySetting(s,selectedMod,draft)}>Back up &amp; save</button><button disabled={busyAction} onClick={()=>setDrafts(old=>{const next={...old}; delete next[s.id]; return next})}>Cancel</button></>}
        </div>
        <details className="kadv"><summary>Advanced</summary><p>{s.sourcePath} - line {s.line} - field <code>{s.field}</code> - {s.format.toUpperCase()} parser - confidence {s.confidence}</p></details>
       </div>
      })}
     </section>)
    })()}
   </div>}
   {tab==='controls'&&<div className="pane">
    {rebind&&rebind.modId===selectedMod.id&&<div className="rebind" ref={captureRef} tabIndex={-1}>
     <strong>Rebind {actionLabel(rebind.binding)}</strong>
     <p>Press the new key now. The capture box uses the key table this mod accepts. Press Escape to cancel, or use the selector.</p>
     <div className="proposed"><span>Current <kbd>{rebind.binding.display||rebind.binding.key}</kbd></span><span className="arrow">to</span><span>Proposed <kbd>{dest||'...'}</kbd></span></div>
     {captureError&&<p className="warn" role="alert">{captureError}</p>}
     <div className="kline">
      <select aria-label="Choose a key" value={dest} onChange={e=>{setDest(e.target.value); setCaptureError('')}}>
       <option value="">Choose a key</option>
       {keys.filter(k=>keyAccepted(rebind.binding,k)).map(k=><option key={k} value={k}>{k}</option>)}
      </select>
      <button disabled={busyAction} onClick={()=>{setRebind(null); setDest(''); setCaptureError('')}}>Cancel</button>
      <button className="primary" disabled={busyAction||!dest||dest===rebind.binding.key} onClick={()=>void applyBinding()}>Back up &amp; save</button>
     </div>
     {dest&&proposedConflicts().length>0&&<p className="warn">Also used by: {proposedConflicts().map(c=>c.mod+' / '+c.scope+' / '+actionLabel(c)).join(' | ')}. Shared keys can be intentional in different contexts. Saving will not change those bindings.</p>}
     {(!rebind.binding.accept&&!rebind.binding.raw.includes('+'))&&<small>This format accepts single keys only. Combinations and mouse buttons stay in Open file.</small>}
     <small>{reloadText(selectedMod.files.find(f=>f.path===rebind.binding.path))}</small>
    </div>}
    {selectedMod.bindings.length===0&&<div className="empty"><strong>No keybindings were discovered for this mod.</strong><p>{selectedMod.explanation} The mod may manage controls in-game or inside compiled code, so this is not proof that it has none.</p></div>}
    {selectedMod.bindings.map((b,i)=>{
     const file=selectedMod.files.find(f=>f.path===b.path)
     const editable=!b.off&&b.format!=='reference'&&b.editable!==false&&b.line>0
     const why=bindingReason(b)
     const conflicts=conflictsFor(b)
     const tb=trueFlag(conflicts,b)
     return <div className="binding" key={b.modId+':'+b.path+':'+b.line+':'+i}>
      <span className="keycap">{b.display||b.key}</span>
      <div className="binding-main">
       <div><strong>{actionLabel(b)}</strong> <span className="pill">{sourceBadge(b)}</span> {b.off&&<span className="pill redpill">disabled</span>}</div>
       <small>{b.scope}{file&&file.reload!=='unknown'?' - '+(file.reload==='live'?'live reload':'restart required'):''}</small>
       {why&&<small className="warn">{why}</small>}
       {tb&&<small className="warn">Shared with: {conflicts.map(c=>c.mod+' / '+c.scope+' / '+actionLabel(c)).join(' | ')}</small>}
       <details className="kadv"><summary>Source &amp; details</summary><p>{b.line?`${b.path} - line ${b.line}`:b.path}</p><p>{file?`${file.role} - ${file.format.toUpperCase()} - ownership: ${evidenceText(file.evidence)}`:'Reference: no settings file is attached.'}</p><p>{b.line?reloadText(file):'Stored by the mod or listed as a reference. Edit it in the source named above.'}</p></details>
      </div>
      <div className="kline">
       {editable&&<button className={rebind&&rebind.binding.path===b.path&&rebind.binding.line===b.line?'chosen':''} disabled={busyAction} onClick={()=>startRebind(b,selectedMod)}>Rebind</button>}
       {b.line>0&&<button disabled={busyAction} onClick={()=>void openFileForBinding(b,selectedMod)}>Open file</button>}
      </div>
     </div>
    })}
   </div>}
   {tab==='how'&&<div className="pane how">
    <p className="lead">{selectedMod.explanation}</p>
    {selectedMod.howToUse&&<div className="callout"><strong>How to use this mod</strong><p>{selectedMod.howToUse}</p></div>}
    <ul className="facts">
     <li><strong>Capability:</strong> {selectedMod.status}</li>
     <li><strong>Evidence:</strong> {selectedMod.evidence.length?selectedMod.evidence.map(evidenceText).join(' '):'No external configuration was attached to this entry.'}</li>
     <li><strong>Reload:</strong> {reloadText(selectedMod.files.find(f=>['user-config','keybindings','profile'].includes(f.role)&&f.reload!=='unknown'))}</li>
     {selectedMod.files.some(f=>f.role==='source-code'&&f.bindings.length>0)&&<li><strong>Script controls:</strong> Some controls are declared in Lua/Luau source. They are shown for reference only. aVIary does not rewrite executable scripts because a mod update can overwrite them and there is no format-preserving script write path yet.</li>}
     {selectedMod.foreign&&<li><strong>Ownership:</strong> This is a hand-placed or foreign component, not a managed install record.</li>}
     {!selectedMod.installed&&!selectedMod.foreign&&<li><strong>Ownership:</strong> This configuration was found on disk but is not listed in aVIary install records. It is kept separate rather than merged with a similar name.</li>}
    </ul>
   </div>}
   {tab==='advanced'&&<div className="pane advanced">
    <p className="muted">Technical evidence, files and limits. Edits always write a timestamped backup beside the file and verify the result by reading it back.</p>
    <div className="advgrid">
     <div><span>Status</span><strong>{selectedMod.status}</strong></div>
     <div><span>Grouping evidence</span><strong>{selectedMod.evidence.join(', ')||'none'}</strong></div>
     <div><span>Install record files</span><strong>{selectedMod.ownedFiles.length}</strong></div>
     <div><span>Related files scanned</span><strong>{selectedMod.files.length}</strong></div>
    </div>
    {selectedMod.files.length===0&&<p>No configuration, source or data files were attached to this entry.</p>}
    {selectedMod.files.map(f=><div className="filecard" key={f.id}>
     <div className="filehead"><code>{f.rel}</code><span className={'pill'+(f.role==='gameplay'||f.role==='save-data'?' amberpill':'')}>{f.role}</span><span className="pill">{f.format}</span></div>
     <p>{f.why||`${f.settings.length} settings, ${f.bindings.length} bindings - ${evidenceText(f.evidence)}`}</p>
     <div className="kline">
      <small>Lines {f.settings.length+f.bindings.length} - reload {f.reload} - confidence {f.confidence}</small>
      <span className="grow"/>
      {(['user-config','keybindings','profile','source-code'].includes(f.role)||f.format==='jsonc'||f.format==='unknown')&&<button disabled={busyAction} onClick={()=>void openFile(f,Math.max(1,f.profile?.line||1),f.profile?.raw||'',f.profile?.start||0)}>Open {readOnlyReason(f)?'read-only':''}</button>}
     </div>
     {f.why&&<small className="warn">{f.why}</small>}
    </div>)}
    <details className="kadv"><summary>Scan summary and skipped items</summary><p>{report?`${report.files.length} files scanned, ${report.skipped} skipped, ${model?.ignored||0} gameplay, cache or launcher files kept out of the editor.`:'No scan report yet.'}</p><p>Unknown files, compiled .asi/.dll binaries and comments or content that look like credentials are never edited as text.</p></details>
   </div>}
  </>
 )

 return <section className="km ms">
 <header className="mshead">
  <div className="grow">
   <h2>Mod Settings</h2>
   <p>{loading?'Scanning installed mods and known configuration locations...':model?`${model.mods.length} mods - ${stats?.settings||0} editable settings - ${stats?.controls||0} editable controls`:'Scan the active installation to discover settings.'}</p>
  </div>
  <div className="kline viewswitch">
   <button className={view==='mods'?'primary':''} onClick={()=>setView('mods')}>Installed Mods</button>
   <button className={view==='keys'?'primary':''} onClick={()=>{setView('keys'); setMapKey('')}}>Key map</button>
   <button disabled={busy} onClick={()=>void load()}>{busy?'Scanning...':'Rescan'}</button>
  </div>
 </header>
 <p className="muted">{report?`${report.files.length} text files checked - ${report.skipped} skipped.${installed?.mods_dir?' Mods folder: '+installed.mods_dir:''}`:'Select a game installation first. Known game folders and targeted AppData locations are checked automatically.'}</p>
 {error&&<p role="alert" className="warn">{error}</p>}
 {message&&<p role="status" className="mint">{message}</p>}
 {view==='keys'?<div className="pane keymap">
  <div className="kline"><strong>Key map</strong><small className="grow">Secondary overview across all active mods. Select a key to see every mod that uses it.</small><span className="legend"><i className="dot used"/>one mod<i className="dot shared"/>multiple mods</span></div>
  <div className="kline">{['Keyboard','Numpad','Mouse','F13-F24'].map(d=><button key={d} className={device===d?'chosen':''} onClick={()=>setDevice(d)}>{d}</button>)}</div>
  <div className="board">{device==='Keyboard'?<div className="physical">
   <div>{rows.slice(0,6).map((r,i)=><div className="kr" key={i}>{r.slice(0,i===5?5:undefined).map((k,j)=>cap(k,i===0?(j===0?8:[4,8].includes(j)?6:4):i===5?[8,7,30,7,8][j]:j===0?[0,4,6,7,9][i]:j===r.length-1?[0,8,6,9,11][i]:4))}</div>)}</div>
   <div className="navkeys">{rows[6].slice(0,6).map(k=>cap(k))}<span/><span/><span/><span/>{cap('Up')}<span/>{['Left','Down','Right'].map(k=>cap(k))}</div>
  </div>:device==='Numpad'?<div className="pad">{[7,8,9,4,5,6,1,2,3,0].map(n=>cap('Num'+n,n?1:3))}</div>:
  <div className="otherkeys">{(device==='Mouse'?rows[6].slice(6):keys.slice(-12)).map(k=>cap(k))}</div>}</div>
  {mapKey&&<div className="mapdetails">
   <h3>{mapKey} - {activeBindings.filter(b=>normal(b.key)===normal(mapKey)).length} binding(s)</h3>
   {activeBindings.filter(b=>normal(b.key)===normal(mapKey)).map((b,i)=><div className="binding" key={i}>
    <span className="keycap">{b.display||b.key}</span>
    <div className="binding-main"><strong>{b.mod} - {actionLabel(b)}</strong><small>{b.scope} - {sourceBadge(b)}</small></div>
    <button disabled={!b.modId||!model?.mods.some(m=>m.id===b.modId)} onClick={()=>{if(!b.modId)return; selectMod(b.modId); setTab('controls'); setView('mods')}}>Open mod</button>
   </div>)}
  </div>}
  {!mapKey&&<p className="muted">No key selected. Colours show single-mod use and shared keys. Not finding a key here only means aVIary did not detect it.</p>}
 </div>:
 <div className="mssplit">
  <aside className="mslist">
   <div className="kline"><h3 className="grow">Installed Mods</h3><small>{filteredMods.length} of {mods.length}</small></div>
   <input type="search" placeholder="Search mods, settings or keys" aria-label="Search mods" value={query} onChange={e=>setQuery(e.target.value)}/>
   <div className="filters" role="group" aria-label="Filter mods">
    {FILTERS.map(f=><button key={f.id} className={filter===f.id?'chosen':''} onClick={()=>setFilter(f.id)}>{f.label}<b>{counts[f.id]}</b></button>)}
   </div>
   <div className="modlist" role="list">
    {filteredMods.map(m=><button role="listitem" key={m.id} className={'modrow'+(selected===m.id?' chosen':'')} onClick={()=>selectMod(m.id)}>
     <div className="modrow-head"><strong>{m.name}</strong><span className={'badge2 '+capClass(m.capability)}>{m.status}</span></div>
     <small className="modmeta">{m.installed?(m.enabled?'Managed install':'Managed install - disabled'):m.foreign?'Foreign component':'Not in install records'}</small>
     {m.description&&<small className="moddesc">{m.description}</small>}
     <div className="modcounts">
      {m.editableSettings>0&&<span>{m.editableSettings} settings</span>}
      {m.editableBindings>0&&<span>{m.editableBindings} controls</span>}
      {(m.readOnlySettings>0||m.readOnlyBindings>0||m.profile)&&<span className="ambertext">read-only fields</span>}
      {m.bindings.some(b=>b.line===0)&&<span>reference</span>}
     </div>
    </button>)}
    {!filteredMods.length&&<p className="empty">{loading?'Scanning...':'No mods match this search and filter.'}</p>}
   </div>
  </aside>
  <div className="msdetail">
   {selectedMod?detailBody:<div className="empty big"><strong>{loading?'Scanning...':'Choose a mod from Installed Mods'}</strong><p>{loading?'Configuration files are matched to installed mods.':model&&mods.length===0?'No mods or configuration files were found.':'Select a mod to see its settings, controls and how they work.'}</p></div>}
  </div>
 </div>}
 {doc&&<Suspense fallback={<p>Loading editor...</p>}><ConfigEditor binding={doc.binding} text={doc.text} readOnly={doc.readOnly} readOnlyNote={doc.reason} close={()=>setDoc(null)} save={value=>saveDocument(doc.binding,value)}/></Suspense>}
 </section>
}

function trueFlag(list:Binding[],b:Binding){
 return list.length>0&&list.some(a=>a.key.toLowerCase()!==b.key.toLowerCase()||a.path!==b.path||a.line!==b.line||a.modId!==b.modId)
}
