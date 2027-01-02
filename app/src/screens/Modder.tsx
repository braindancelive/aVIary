import { ModSettings } from './ModSettings'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'
import { useFolderDrop } from '../hooks/drop'
import { Toggle } from '../components/Toggle'
import { useFlow } from '../flow/context'
import { AddMod } from '../components/AddMod'
import { Workbench } from './Workbench'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { api, latestVersion, toUiError, type Catalog, type CatalogMod, type Installed, type SourceView } from '../api'
import { keys, modStatus } from '../hooks/data'

function identity(name: string) {
  return name.trim().toLowerCase().replace(/[-_ ]larp$/, '').replace(/[^a-z0-9]/g, '')
}

const storage = 'aviary.modder.watch.v1'
function readWatch(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storage) || '[]')
    if (Array.isArray(list)) return list.filter((v): v is string => typeof v === 'string')
  } catch { return [] }
  return []
}

export function useModder(installed: Installed | null | undefined, catalog?: Catalog, enabled=true) {
  const qc = useQueryClient()
  const sources = useQuery({ queryKey: keys.sources, queryFn: api.sources, enabled })
  const [watch, setWatch] = useState(readWatch)
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState<Record<string,string>>({})
  const working = useRef(false)
  const cursor = useRef(0)
  const repos = (sources.data || []).filter(s => s.kind === 'github' && s.enabled)
  const rows = repos.map(src => {
    const mod = catalog?.mods.find(m => m.source_id === src.id)
    const current = mod && installed?.state.mods[mod.key]
    const id = identity(mod?.entry.id || src.name.split('/').pop() || '')
    const matches = (name:string, key:string) => !!id && (identity(name) === id || identity(key) === id)
    const locals = Object.values(installed?.state.mods || {}).filter(m => m.source === 'local' && (
      matches(m.name,m.id) || m.files.some(f=>{
        const file = f.path.split(/[\\/]/).pop()?.toLowerCase() || ''
        return /\.(asi|dll|luau)$/.test(file) && identity(file.split('.').slice(0,-1).join('.'))===id &&
          current?.files.some(g=>g.path.split(/[\\/]/).pop()?.toLowerCase()===file)
      })
    ))
    const localAdded = locals.length>0 || catalog?.mods.some(m=>m.source_id==='local' && matches(m.entry.name,m.entry.id))
    return {src, mod, current, locals, localAdded, watched: watch.includes(src.id), update: !!mod && modStatus(mod,installed) === 'update'}
  })
  function toggle(id: string) {
    const next = watch.includes(id) ? watch.filter(x => x !== id) : [...watch,id]
    localStorage.setItem(storage, JSON.stringify(next))
    setWatch(next)
  }
  async function check(src: SourceView, tests?: boolean) {
    if (working.current) return
    working.current = true
    setBusy(src.id)
    const note = (msg: string) => setNotes(old => ({...old, [src.id]: new Date().toLocaleTimeString() + ' · ' + msg}))
    try {
      if (tests !== undefined) qc.setQueryData(keys.sources, await api.setPrereleases(src.id,tests))
      const mod = await invoke<CatalogMod>('modder_refresh',{id:src.id})
      qc.setQueryData<Catalog>(keys.catalog, old => old && ({
        ...old,
        mods: [...old.mods.filter(item => item.source_id !== src.id), mod],
        problems: old.problems.filter(problem => problem.source_id !== src.id),
      }))
      const version = latestVersion(mod.entry)?.version
      note('GitHub confirmed ' + (version || 'no compatible release'))
      if (watch.includes(src.id) && version && modStatus(mod,installed) === 'update') {
        try { await invoke('modder_stage',{key:mod.key,version}) }
        catch(e) { note('GitHub confirmed ' + version + ' · Download failed: ' + toUiError(e).detail); return }
        note('Downloaded ' + version + ' · Review before installing')
      }
    } catch (e) { note('Refresh failed · Showing previous data · ' + toUiError(e).detail) }
    finally { working.current = false; setBusy('') }
  }
  const poll = useRef(()=>{})
  useEffect(() => {
    poll.current = () => {
      const active = rows.filter(r=>r.watched)
      if (!working.current && active.length) void check(active[cursor.current++ % active.length].src)
    }
  })
  useEffect(() => {
    if(!enabled)return
    const timer = window.setInterval(()=>poll.current(), 180000)
    return () => window.clearInterval(timer)
  },[enabled])
  return { installed, catalog, rows, busy, notes, check, toggle, waiting: rows.filter(r=>r.watched && r.update).length, error:sources.error }
}

export function Modder({dev,open}:{dev:ReturnType<typeof useModder>;open:(key:string)=>void}) {
  const flow=useFlow()
  const ready=useQuery({queryKey:['modder-running'],queryFn:()=>invoke<[boolean,unknown]>('modder_scan').then(r=>!r[0]),refetchInterval:8000,enabled:dev.waiting>0,retry:false})
  const { t }=useTranslation()
  const [adding,setAdding]=useState<{file?:string;into?:string}|null>(null)
  useFolderDrop(true, file=>setAdding(old=>({...old,file})))
  const [status,setStatus]=useState('')
  async function fetchBranch(id:string){
    setStatus('Downloading source…')
    try {
      setAdding({file:await invoke<string>('modder_archive',{id,branch})})
      setStatus('')
    } catch(e){setStatus(toUiError(e).detail)}
  }
  const [tab,setTab]=useState<'logs'|'watch'|'settings'>('logs')
  const [branch,setBranch]=useState('main')
  return <div className="page settings">
    <span className="eyebrow">aVIary · Modder Edition</span>
    <div className="modder-controls" style={{justifyContent:'space-between'}}>
      <h1>Modder</h1>
      <button type="button" className="btn-primary" onClick={()=>setAdding({})}><Plus size={16}/>{t('addmod.title')}</button>
    </div>
    {adding && <AddMod file={adding.file} into={adding.into} onOpen={open} onClose={()=>setAdding(null)}/>}

    <div className="chips">
      <button className={tab==='logs'?'chip on':'chip'} onClick={()=>setTab('logs')}>Installed &amp; logs</button>
      <button className={tab==='watch'?'chip on':'chip'} onClick={()=>setTab('watch')}>Release watch {dev.waiting||''}</button>
      <button className={tab==='settings'?'chip on':'chip'} onClick={()=>setTab('settings')}>Mod Settings</button>
    </div>
    {tab==='settings'?<ModSettings inventory={bindings=><Workbench setImport={setAdding} bindings={bindings}/>} installed={dev.installed} catalog={dev.catalog}/>:tab==='logs'?<Workbench setImport={setAdding}/>:<>
    <section className="panel">
      <h2>Release watch</h2>
      {status && <p role="status">{status}</p>}
      <label>Source branch <input className="search" value={branch} onChange={e=>setBranch(e.target.value)}/></label>
      <p>Source ZIPs may require compilation. Review the contents before importing.</p>
      <p>Force refresh and Watch contact GitHub directly. Watch checks one repository every three minutes, in rotation. New updates download to the cache. Close the game and review each update before installing.</p>
      <button className="btn-secondary" onClick={()=>void api.openModsFolder()}>Open mods folder</button>
    </section>
    {dev.error && <p role="alert">{toUiError(dev.error).detail}</p>}
    {!dev.rows.length && <section className="panel">Add a GitHub repository in My mods to get started.</section>}
    {dev.rows.map(({src,mod,current,watched,update,locals,localAdded})=>{
      const latest = mod && latestVersion(mod.entry)
      return <section className="panel" key={src.id}>
        <div className={update?"badge works":watched?"badge accent":"badge"}>{watched ? 'DEV · Watching' : 'GitHub'}{update ? ' · Update available' : ''}</div>
        <h2>{src.name}</h2>
        {localAdded && <p role="status">Local file + GitHub · GitHub {current ? (current.enabled ? 'active' : 'disabled') : 'not installed'}
          {locals.length ? locals.map(l => <span key={l.key}> · Local {l.version} {l.enabled ? 'active' : 'disabled'}</span>) : ' · Local file added'}
          {current?.enabled && locals.some(l=>l.enabled) ? ' · Both active! Disable one in My Mods.' : ' · Only one copy can be active.'}</p>}
        <p>Installed {current?.version || '—'}　 /　Latest {latest?.version || '—'} {latest?.released?.slice(0,10)}</p>
        <div className="modder-controls">
          <button className="btn-primary" disabled={!!dev.busy} onClick={()=>void dev.check(src)}>{dev.busy===src.id?'Checking…':'Force refresh'}</button>
          <label><Toggle label={'Watch '+src.name} checked={watched} disabled={!!dev.busy} onChange={()=>dev.toggle(src.id)}/> Watch</label>
          <label><Toggle label={'Test builds for '+src.name} checked={src.prereleases} disabled={!!dev.busy} onChange={on=>void dev.check(src,on)}/> Test builds</label>
          {current && watched && update && mod && latest && dev.notes[src.id]?.includes('Downloaded '+latest.version+' ·') && (ready.data&&!ready.error ? <button className="btn-primary" onClick={()=>flow.update(current.key,current.name,latest.version)}>Install staged build</button> : <span>Waiting for game to close</span>)}
          {current&&<button className="btn-secondary" onClick={()=>open(current.key)}>Review update</button>}
          {/^[a-zA-Z0-9_][a-zA-Z0-9._/-]*$/.test(branch)&&!branch.includes('..')&&<button className="btn-secondary" disabled={status==='Downloading source…'} onClick={()=>void fetchBranch(src.id)}>Review source ZIP</button>}
          {!current && mod && <button className="btn-secondary" onClick={()=>open(mod.key)}>Review versions</button>}
          <button className="btn-link" onClick={()=>void api.openLink('https://'+src.detail+'/releases')}>GitHub releases ↗</button>
        </div>
        <p role="status" style={{overflowWrap:'anywhere'}}>{dev.notes[src.id]}</p>
      </section>
    })}
    </>}
  </div>
}
