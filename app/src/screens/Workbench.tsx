import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { invoke } from '@tauri-apps/api/core'
import { open as pick } from '@tauri-apps/plugin-dialog'
import { api, toUiError } from '../api'
import { useInstalled, useBoot } from '../hooks/data'
import { useFlow, useToggles } from '../flow/context'
import { AddMod } from '../components/AddMod'
import { ModLists } from '../components/ModLists'
import './workbench.css'

type FileRow = [string,string,string]
export function Workbench({open}:{open:(key:string)=>void}) {
  const flow=useFlow(), toggles=useToggles()
  const data=useInstalled().data
  const active=useBoot().data?.active
  const scan=useQuery({queryKey:['modder-scan',active],queryFn:()=>invoke<[boolean,FileRow[]]>('modder_scan'),enabled:!!active,refetchInterval:10000})
  const [filter,setFilter]=useState('')
  const [log,setLog]=useState('')
  const [term,setTerm]=useState('')
  const [error,setError]=useState('')
  const [importing,setImport]=useState<{file?:string;into?:string}>()
  const [busy,setBusy]=useState(false)
  const rows=scan.data?.[1]??[]
  const locked=busy||!scan.data||!!scan.error||scan.data[0]||!!data?.state.safe_mode
  const mods=Object.values(data?.state.mods??{}).sort((a,b)=>a.name.localeCompare(b.name))
  const loose=data?.foreign??[]
  const matches=(s:string)=>s.toLowerCase().includes(filter.trim().toLowerCase())
  async function act(fn:()=>Promise<unknown>){
    setError('');setBusy(true)
    try {await fn()}catch(e){setError(toUiError(e).detail)}finally{setBusy(false)}
  }
  function logs(q:string){
    setTerm(q);document.getElementById('modder-log')?.scrollIntoView({block:'center'})
    void act(async()=>setLog(await invoke<string>('modder_log',{filter:q})||'No matching lines in recent logs.'))
  }
  function folder(key:string,path?:string){void act(()=>invoke('modder_folder',{key,path:path??null}))}
  function change(key:string,path:string,enabled:boolean){
    flow.run('Switching component',async()=>{
      await invoke('modder_switch',{key,path,enabled})
      await scan.refetch()
    })
  }
  function report(){
    void act(async()=>{
      const lines=[await api.diagnostics(),'Components',...rows.map(r=>r.join(' · ')),'Unmanaged',...loose.map(f=>f.path),'Repair',...(data?.repair.problems??[]).map(f=>f.kind+' '+f.path)]
      const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain'}))
      const link=document.createElement('a');link.download='aviary-modder.txt';link.href=url;link.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    })
  }
  const counts=rows.filter(r=>['Shared','Conflict','Missing'].includes(r[2]))
  return <div className="workbench">
    {importing && <AddMod {...importing} onClose={()=>setImport(undefined)} onOpen={open}/>}
    <section className="panel">
      <div className="eyebrow">{scan.data?.[0]?'Game running · changes locked':'Installed files'}</div>
      <h2>{mods.filter(m=>m.enabled).length} active mods · {loose.length} unmanaged files</h2>
      <div className="tools">
        <input aria-label="Filter mods and files" placeholder="Find a mod, script or plugin" value={filter} onChange={e=>setFilter(e.target.value)}/>
        <button className="btn-secondary" onClick={()=>void scan.refetch()}>Rescan</button>
        <button className="btn-secondary" onClick={report}>Export diagnostics</button>
        <button className="btn-secondary" onClick={()=>setImport({})}>Import build</button>
      </div>
      <p>Component switches last until a full re-enable or reinstall. Shared files are locked. Unmanaged files may belong to a manual install.</p>
      {counts.length>0&&<details><summary>{counts.length} file claims to review</summary>{counts.map(([k,p,s])=><p key={k+p}>{s} · {k} · {p}</p>)}</details>}
      {(error||scan.error)&&<p role="alert">{error||toUiError(scan.error).detail}</p>}
      <ModLists empty={!mods.length}/>
    </section>
    <section className="panel">
      <div className="tools"><strong id="modder-log">VISE log</strong><input placeholder="Filter by name or error" value={term} onChange={e=>setTerm(e.target.value)}/><button className="btn-secondary" onClick={()=>logs(term)}>Read latest</button></div>
      {log&&<pre>{log}</pre>}
    </section>
    <section className="panel">
    {mods.map(m=>{
      const files=rows.filter(r=>r[0]===m.key)
      if(!matches(m.name)&&!m.files.some(f=>matches(f.path)))return null
      const link='modder.build.'+active+'.'+m.key
      const file=localStorage.getItem(link)
      return <details key={m.key}>
        <summary>{m.name} · {m.version} <small>{m.enabled?'On':'Off'} · {files.length} components</small></summary>
        <p>Installed {m.installed_at} · {m.files.length} files</p>
        <div className="tools">
          {!m.installer&&<button className="btn-secondary" disabled={locked||toggles.pending.has(m.key)} onClick={()=>flow.setEnabled(m.key,m.name,!m.enabled)}>{m.enabled?'Disable mod':'Enable mod'}</button>}
          <button className="btn-secondary" onClick={()=>folder(m.key)}>Folder</button>
          <button className="btn-secondary" onClick={()=>logs(m.name)}>Log</button>
          <button className="btn-secondary" disabled={locked} onClick={()=>flow.restorePrevious(m.key,m.name)}>Rollback</button>
          <button className="btn-secondary" onClick={()=>void act(async()=>{
            const path=await pick({multiple:false,filters:[{name:'Build',extensions:['zip','luau','dll','asi']}]})
            if(path){localStorage.setItem(link,path);setImport({file:path,into:m.key.startsWith("local/")?m.key:undefined})}
          })}>Link local build</button>
          {file&&<button className="btn-secondary" title={file} onClick={()=>setImport({file,into:m.key.startsWith("local/")?m.key:undefined})}>Review linked build</button>}
        </div>
        {files.map(([,path,status])=><div className="tools component" key={path}>
          <button className="btn-ghost" onClick={()=>folder(m.key,path)}>{path}</button>
          <button className="btn-secondary" disabled={locked||!m.enabled||!['On','Off'].includes(status)} onClick={()=>change(m.key,path,status==='Off')}>{status==='On'?'Disable':status==='Off'?'Enable':status}</button>
        </div>)}
      </details>
    })}
    {loose.filter(f=>matches(f.path)).map(f=><div key={f.path} className="tools component"><span>{f.path}</span><button className="btn-secondary" disabled={locked||!!f.off_for} onClick={()=>toggles.setForeignEnabled(f.path,!f.enabled)}>{f.enabled?'Disable':'Enable'}</button></div>)}
    </section>
  </div>
}
