export function friendly(s:string){
 return s.replace(/^key(?=[A-Z_])/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase())
}
export function identity(name:string){
 const base=name.replace(/\.(asi|dll|luau?)$/i,'')
 return /^(afterhoursrelay|afterhours)$/i.test(base)?'Afterhours':/^real_garages_shop_menu$/i.test(base)?'Real Garages VI':base
}
export function safeRole(path:string){
 if(/(?:^|\/)homestead-settings\.tsv$/i.test(path))return true
 const name=path.split('/').pop()||''
 return !/(?:^|\/)(?:saves?|cache|presets)\//i.test(path)&&
  !/^(?:vehicles|properties|inventory|garages|parking)\.json$/i.test(name)&&
  !/(?:^|[_. -])(?:saves?|state|catalog|cache|ownership|offers|progress|history|database|manifest|tokens?|credentials|secrets?|accounts?|sessions?)(?:[_. -]|$)/i.test(name)
}
export type Package={id?:string;name:string;files:{path:string}[];unmanaged?:boolean}
export function lookup(owners:Package[]){
 const norm=(s:string)=>identity(s).toLowerCase().replace(/[^a-z0-9]/g,'')
 const index=new Map<string,Set<Package>>()
 for(const o of owners.filter(o=>!o.unmanaged)){
  for(const name of [o.name,...o.files.map(f=>f.path.split(/[\\/]/).pop()||'').filter(n=>/\.(asi|dll|luau?|ini|toml|cfg|json)$/i.test(n)).map(n=>n.replace(/\.[^.]+$/,''))]){
   const k=norm(name)
   if(!k||/^(settings|config|main|init|bindings|controls|keys|common|index|plugin|mod)$/.test(k))continue
   if(!index.has(k))index.set(k,new Set())
   index.get(k)!.add(o)
  }
 }
 return (id:string,path:string)=>{
  if(id)return owners.find(o=>o.id===id)
  const parts=path.replaceAll('\\','/').split('/')
  const base=(parts.pop()||'').replace(/\.[^.]+$/,'')
  const k=norm(base)==='homesteadsettings'?'homestead':norm(base)
  const matches=index.get(k)||(/^(config|settings|controls|bindings|keys|hotkeys)$/.test(k)?index.get(norm(parts.at(-1)||'')):undefined)
  return matches?.size===1?[...matches][0]:undefined
 }
}
