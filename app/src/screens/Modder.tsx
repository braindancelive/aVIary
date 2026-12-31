import { useFlow } from '../flow/context'
import { AddMod } from '../components/AddMod'
import { Workbench } from './Workbench'
import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { api, latestVersion, toUiError, type Catalog, type CatalogMod, type Installed, type SourceView } from '../api'
import { keys, modStatus } from '../hooks/data'

const storage = 'aviary.modder.watch.v1'
function readWatch(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storage) || '[]')
    if (Array.isArray(list)) return list.filter((v): v is string => typeof v === 'string')
  } catch { return [] }
  return []
}

export function useModder(installed: Installed | null | undefined, catalog?: Catalog) {
  const qc = useQueryClient()
  const sources = useQuery({ queryKey: keys.sources, queryFn: api.sources })
  const [watch, setWatch] = useState(readWatch)
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState<Record<string,string>>({})
  const working = useRef(false)
  const cursor = useRef(0)
  const repos = (sources.data || []).filter(s => s.kind === 'github' && s.enabled)
  const rows = repos.map(src => {
    const mod = catalog?.mods.find(m => m.source_id === src.id)
    const current = mod && installed?.state.mods[mod.key]
    return {src, mod, current, watched: watch.includes(src.id), update: !!mod && modStatus(mod,installed) === 'update'}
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
      const cat = await api.catalog(false)
      qc.setQueryData(keys.catalog,cat)
      const version = latestVersion(mod.entry)?.version
      note('Checked GitHub')
      if (watch.includes(src.id) && version && modStatus(mod,installed) === 'update') {
        await api.prefetchMod(mod.key,version)
        note('Downloaded ' + version + ' · Review before installing')
      }
    } catch (e) { note(toUiError(e).detail) }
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
    const timer = window.setInterval(()=>poll.current(), 180000)
    return () => window.clearInterval(timer)
  },[])
  return { rows, busy, notes, check, toggle, waiting: rows.filter(r=>r.watched && r.update).length, error:sources.error }
}

export function Modder({dev,open}:{dev:ReturnType<typeof useModder>;open:(key:string)=>void}) {
  const flow=useFlow()
  const ready=useQuery({queryKey:['modder-running'],queryFn:()=>invoke<[boolean,unknown]>('modder_scan').then(r=>!r[0]),refetchInterval:8000,enabled:dev.waiting>0,retry:false})
  const [archive,setArchive]=useState('')
  const [status,setStatus]=useState('')
  async function fetchBranch(id:string){
    setStatus('Downloading source…')
    try {
      setArchive(await invoke<string>('modder_archive',{id,branch}))
      setStatus('')
    } catch(e){setStatus(toUiError(e).detail)}
  }
  const [inventory,setInventory]=useState(true)
  const [branch,setBranch]=useState('main')
  return <div className="page settings">
    <span className="eyebrow">aVIary · Modder Edition</span>
    <h1>Modder</h1>
    <div style={{display:'flex',gap:12}}>
      <button className={inventory?'btn-primary':'btn-secondary'} onClick={()=>setInventory(true)}>Installed &amp; logs</button>
      <button className={!inventory?'btn-primary':'btn-secondary'} onClick={()=>setInventory(false)}>Release watch {dev.waiting||''}</button>
    </div>
    {inventory?<Workbench open={open}/>:<>
    <section className="panel">
      <h2>Release watch</h2>
      {archive && <AddMod file={archive} onOpen={open} onClose={()=>setArchive('')}/>}
      {status && <p role="status">{status}</p>}
      <label>Source branch <input value={branch} onChange={e=>setBranch(e.target.value)}/></label>
      <p>Source ZIPs may require compilation. Review the contents before importing.</p>
      <p>Watch checks one repository every three minutes, in rotation. New updates download to the cache. Close the game and review each update before installing.</p>
      <button className="btn-secondary" onClick={()=>void api.openModsFolder()}>Open mods folder</button>
    </section>
    {dev.error && <p role="alert">{toUiError(dev.error).detail}</p>}
    {!dev.rows.length && <section className="panel">Add a GitHub repository in My mods to get started.</section>}
    {dev.rows.map(({src,mod,current,watched,update})=>{
      const latest = mod && latestVersion(mod.entry)
      return <section className="panel" key={src.id}>
        <div className="eyebrow">{watched ? 'DEV · Watching' : 'GitHub'}{update ? ' · Update available' : ''}</div>
        <h2>{src.name}</h2>
        <p>Installed {current?.version || '—'}　 /　Latest {latest?.version || '—'} {latest?.released?.slice(0,10)}</p>
        <div style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}>
          <button className="btn-primary" disabled={!!dev.busy} onClick={()=>void dev.check(src)}>{dev.busy===src.id?'Checking…':'Force refresh'}</button>
          <label><input type="checkbox" checked={watched} disabled={!!dev.busy} onChange={()=>dev.toggle(src.id)}/> Watch</label>
          <label><input type="checkbox" checked={src.prereleases} disabled={!!dev.busy} onChange={()=>void dev.check(src,!src.prereleases)}/> Test builds</label>
          {current && watched && update && mod && latest && dev.notes[src.id]?.includes('Downloaded '+latest.version+' ·') && (ready.data&&!ready.error ? <button className="btn-primary" onClick={()=>flow.update(current.key,current.name,latest.version)}>Install staged build</button> : <span>Waiting for game to close</span>)}
          {current&&<button className="btn-secondary" onClick={()=>open(current.key)}>Review update</button>}
          {/^[a-zA-Z0-9_][a-zA-Z0-9._/-]*$/.test(branch)&&!branch.includes('..')&&<button className="btn-secondary" disabled={status==='Downloading source…'} onClick={()=>void fetchBranch(src.id)}>Review source ZIP</button>}
          {!current && mod && <button className="btn-secondary" onClick={()=>open(mod.key)}>Review versions</button>}
          <button className="btn-secondary" onClick={()=>void api.openLink('https://'+src.detail+'/releases')}>GitHub releases ↗</button>
        </div>
        <p role="status" style={{overflowWrap:'anywhere'}}>{dev.notes[src.id]}</p>
      </section>
    })}
    </>}
  </div>
}
