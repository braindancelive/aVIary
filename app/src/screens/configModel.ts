import {parse as parseJsonc, parseTree} from 'jsonc-parser'
import {parse, normal, humanize, type Binding} from './bindings.ts'

export type Role='user-config'|'keybindings'|'profile'|'gameplay'|'save-data'|'cache'|'metadata'|'source-code'|'launcher'|'unknown'
export type Format='ini'|'toml'|'json'|'jsonc'|'tsv'|'lua'|'unknown'
export type Evidence='install-path'|'install-directory'|'module-name'|'integration-profile'|'unmanaged-component'|'standalone-config'|'ambiguous'
export type Confidence='verified'|'documented'|'inferred'|'unknown'
export type Reload='live'|'restart'|'unknown'
export type Capability='configurable'|'settings'|'controls'|'partial'|'source-controls'|'profile'|'in-game'|'none'|'attention'

export interface OwnerInput {
 key:string
 id?:string
 name:string
 enabled:boolean
 installed:boolean
 foreign?:boolean
 source?:string
 version?:string
 description?:string
 howToUse?:string
 files?:{path:string}[]
 declared?:string[]
}
export interface Report {files:[string,string,string,boolean,string][]; skipped:number; backup?:string}
export interface ModelOptions {modsDir?:string}

export interface HomesteadProfile {version:string; cells:string[]; line:number; start:number; raw:string}
export interface Setting {
 id:string
 modId:string
 modName:string
 sourcePath:string
 fileId:string
 field:string
 path?:string[]
 label:string
 section?:string
 category:string
 type:'boolean'|'number'|'string'|'enum'|'keybind'|'unknown'
 value:string|number|boolean
 raw:string
 quote?:string
 options?:string[]
 min?:number
 max?:number
 step?:number
 integer?:boolean
 line:number
 start:number
 column?:number
 offset?:number
 format:Format
 editable:boolean
 readOnlyReason?:string
 confidence:Confidence
 description?:string
 reload:Reload
}
export interface FileModel {
 path:string
 rel:string
 modId:string
 modName:string
 enabled:boolean
 format:Format
 role:Role
 evidence:Evidence
 confidence:Confidence
 id:string
 source:string
 settingsEditable:boolean
 bindingsEditable:boolean
 editable:boolean
 why?:string
 reload:Reload
 profile?:HomesteadProfile
 bindings:Binding[]
 settings:Setting[]
}
export interface ModModel {
 id:string
 key:string
 name:string
 enabled:boolean
 installed:boolean
 foreign:boolean
 source?:string
 version?:string
 description?:string
 howToUse?:string
 declared:string[]
 ownedFiles:string[]
 evidence:Evidence[]
 components:{ext:string; count:number}[]
 files:FileModel[]
 bindings:Binding[]
 settings:Setting[]
 editableSettings:number
 editableBindings:number
 readOnlySettings:number
 readOnlyBindings:number
 capability:Capability
 status:string
 explanation:string
 reload:Reload
 profile?:HomesteadProfile
}
export interface Model {mods:ModModel[];files:FileModel[];bindings:Binding[];settings:Setting[];ignored:number}

const CONFIG_ROLES:Role[]=['user-config','keybindings','profile']
const norm=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'')
const fileName=(p:string)=>p.replace(/\\/g,'/').split('/').pop()||''
const stripExt=(name:string)=>name.replace(/\.[^.]+$/,'')

export function relativePath(path:string,modsDir?:string):string {
 const p=path.replace(/\\/g,'/'), pl=p.toLowerCase()
 if(modsDir){
  const m=modsDir.replace(/\\/g,'/').replace(/\/+$/,''), ml=m.toLowerCase()
  if(pl.startsWith(ml+'/')) return 'mods/'+p.slice(m.length+1)
  if(pl===ml) return 'mods/'
  const base=m.replace(/\/mods$/i,''), basel=base.toLowerCase()
  if(base!==m&&base){
   // Two layouts exist in the wild: <exe>/mods and <game>/mods with the executable in <game>/bin.
   if(/\/bin$/i.test(base)){
    if(pl.startsWith(basel+'/')) return 'exe/'+p.slice(base.length+1)
   }else{
    const binl=(base+'/bin').toLowerCase()
    if(pl.startsWith(binl+'/')) return 'exe/'+p.slice(base.length+5)
    if(pl.startsWith(basel+'/')) return 'game/'+p.slice(base.length+1)
   }
  }
 }
 if(pl.startsWith('{mods}/')) return 'mods/'+p.slice(7)
 if(pl.startsWith('{exe}/')) return 'exe/'+p.slice(6)
 for(const [mark,label] of [['/appdata/local/','local'],['/appdata/roaming/','roaming'],['/documents/','documents']] as const){
  const i=pl.indexOf(mark)
  if(i>=0) return 'external/'+label+'/'+p.slice(i+mark.length)
 }
 const i=pl.lastIndexOf('/bin/')
 if(i>=0){
  const inside=p.slice(i+5)
  return inside.toLowerCase().startsWith('mods/')?'mods/'+inside.slice(5):'exe/'+inside
 }
 const d=pl.lastIndexOf('/data/')
 if(d>=0) return 'game/data/'+p.slice(d+6)
 return 'external/'+p.replace(/^\/+/,'')
}
function placeholderRel(p:string){
 const q=p.replace(/\\/g,'/')
 if(q.startsWith('{mods}/')) return 'mods/'+q.slice(7)
 if(q.startsWith('{exe}/')) return 'exe/'+q.slice(6)
 return relativePath(q)
}

const DISPLAY:Record<string,string>={
 truekeys:'TrueKeys',adultenterprise:'AdultEnterprise',vistancer:'VIStancer',realgaragesvi:'Real Garages VI',realgarages:'Real Garages VI',
 vicecam:'ViceCam',vicegarage:'ViceGarage',vicegarageapp:'ViceGarage',cooldownmanagerv3:'Cooldown Manager v3',nativeinput:'Native Input',
 modmee:'Modmee',vicehustling:'VICEHUSTLING',homestead:'Homestead',vise:'VISE',viceliving:'Vice Living',persistentcars:'Persistent Cars',dynamicweatherseasons:'Dynamic Weather & Seasons'
}
export function displayName(token:string){
 const key=norm(token)
 if(DISPLAY[key]) return DISPLAY[key]
 const words=token.replace(/\.[^.]+$/,'').replace(/[-_]+/g,' ').replace(/([a-z0-9])([A-Z])/g,'$1 $2').trim().split(/\s+/).filter(Boolean)
 return words.map(w=>w.length<=3&&w===w.toUpperCase()?w:w[0].toUpperCase()+w.slice(1)).join(' ')||token
}

function jsonDialect(source:string):{format:'json'|'jsonc'|'unknown';value?:unknown} {
 const clean=source.replace(/^\uFEFF/,'')
 try{return {format:'json',value:JSON.parse(clean)}}catch{}
 const errors:{error:number;offset:number;length:number}[]=[]
 const value=parseJsonc(clean,errors,{allowTrailingComma:true})
 if(errors.length===0&&value!==undefined) return {format:'jsonc',value}
 return {format:'unknown'}
}

export function reloadHint(source:string):Reload {
 const s=source.toLowerCase()
 if(/hot[- ]?reload|reloads? (automatically|live|while|on)|reloaded|read again (whenever|while)|while (the game|it) runs|picks it up while|live reload|changes take effect|read again whenever it changes|save to reload/.test(s)) return 'live'
 if(/restart|start the game|when the game starts|as it starts|at startup|close the game|game closed|before (you )?(start|play)/.test(s)) return 'restart'
 return 'unknown'
}

function formatOf(source:string,name:string):Format {
 const f=name.toLowerCase()
 if(/\.lua[u]?$/.test(f)) return 'lua'
 if(f.endsWith('.json')||f.endsWith('.jsonc')) return jsonDialect(source).format
 if(f.endsWith('.tsv')) return 'tsv'
 if(f.endsWith('.toml')) return 'toml'
 if(/\.(ini|cfg|conf)$/.test(f)) return 'ini'
 return 'unknown'
}

export function classifyRole(rel:string,name:string,format:Format):Role {
 const l=rel.toLowerCase(), f=name.toLowerCase(), stem=stripExt(f)
 if(/^external\/.*\/lmb\.toml$/.test(l)||/^(game|exe)\/lmb\.toml$/.test(l)) return 'launcher'
 if(/^exe\/scripts\/examples\//.test(l)) return 'metadata'
 if(/adultenterprise\.library\/|\.backup\/|\.update-rollback\/|settings-backup\//.test(l)) return 'metadata'
 if(/^exe\/(docs|legal|licenses)\//.test(l)) return 'metadata'
 if(f==='truekeys.ini'||f==='intimacy-keys.ini'||f==='native-bindings.ini'||f==='persistentcars.ini') return 'keybindings'
 if(f==='homestead-settings.tsv') return 'profile'
 if(f==='homestead-offers.tsv') return 'user-config'
 if(/^homestead-.*\.tsv$/.test(f)||f==='equus_vi_stable.tsv'||f==='autodrives.csv') return 'gameplay'
 if(['crime.ini','businesses.ini','dealer.ini','homes.ini','economy-state.ini','welcome.ini','needs.ini'].includes(f)) return 'gameplay'
 if(/^(game|exe)\/(mods|character-swap|intimacy-keys|salon-plus)\.ini$/.test(l)) return 'user-config'
 if(/(report|dump|skeleton|history|cache|\.bak|\.running|\.log)/.test(f)) return 'cache'
 if(/(^|[-_.])(state|save)([-_.]|$)/.test(stem)&&!/(settings|config|options|preferences|bindings|keys|saved)/.test(f)) return 'save-data'
 if(format==='lua') return 'source-code'
 if(format==='jsonc') return /^(game|exe|external)\//.test(l)||/config|settings|preferences|options|bindings|keys|hotkeys/.test(stem)?'user-config':'metadata'
 if(format==='json') return /(^|_|-)(config|settings|preferences|options|bindings|keys|hotkeys)($|_|-)/.test(stem)||/^(vicecam|config|settings|bindings|keys)$/.test(stem)?'user-config':'metadata'
 if(format==='tsv') return /settings|config|preferences|options|offers/.test(stem)?'user-config':'gameplay'
 if(format==='toml'||format==='ini') return 'user-config'
 if(format==='unknown') return 'unknown'
 return 'unknown'
}

interface RuleTarget {id:string;name:string;standalone?:boolean}
function profileTarget(rel:string,name:string):RuleTarget|undefined {
 const l=rel.toLowerCase(), f=name.toLowerCase()
 const shallow=/^(game|exe)\/([^/]+)$/
 if(f==='homestead-settings.tsv'||f==='homestead-offers.tsv'||/^(game|exe)\/data\/homestead-/.test(l)) return {id:'homestead',name:'Homestead'}
 if(l.endsWith('plugins/addon-packs/settings.ini')) return {id:'vi-interiors',name:'VI Interiors'}
 if(f==='truekeys.ini') return {id:'truekeys',name:'TrueKeys'}
 if(l==='exe/vise.ini'||l==='game/vise.ini') return {id:'vise',name:'VISE'}
 if(f==='real-garages-vi.ini'||/\/scripts\/lib\/real_garages_/.test(l)) return {id:'real-garages-vi',name:'Real Garages VI'}
 if(f==='vistancer.ini') return {id:'vistancer',name:'VIStancer'}
 if(f==='adultenterprise.ini'||f==='adultenterprise.manifest.json') return {id:'adult-enterprise',name:'AdultEnterprise'}
 if(l.includes('vicesuite/vicecam/')||l.includes('/vicecam/')||f==='vicecam.ini'||f==='vicecam.json') return {id:'vicecam',name:'ViceCam'}
 if(/^exe\/scripts\/vicegarage_app\//.test(l)) return {id:'vicegarage',name:'ViceGarage'}
 if(/^external\/(local|roaming)\/vise\/(manager-settings|custom_menu)\.json$/.test(l)) return {id:'vise-manager',name:'VISE Manager',standalone:true}
 if(/^(game|exe)\/mods\.ini$/.test(l)) return {id:'mod-settings',name:'In-game Mod Settings',standalone:true}
 if(/^(game|exe)\/character-swap\.ini$/.test(l)) return {id:'character-swap',name:'Character Swap',standalone:true}
 if(/^(game|exe)\/intimacy-keys\.ini$/.test(l)) return {id:'intimacy-keys',name:'Intimacy Keybinds',standalone:true}
 if(/^(game|exe)\/salon-plus\.ini$/.test(l)) return {id:'salon-plus',name:'Salon Plus',standalone:true}
 void shallow
 return undefined
}

function moduleToken(rel:string):{token:string;lib?:boolean}|undefined {
 const l=rel.toLowerCase()
 if(l.startsWith('external/')){
  const parts=rel.split('/')
  const zone=(parts[2]||'').toLowerCase()
  if(zone==='larp'&&(parts[3]==='mods'||parts[3]==='data')&&parts[4]) return {token:stripExt(parts[4])}
  return {token:parts[2]?stripExt(parts[2]):stripExt(l.split('/').pop()||'')}
 }
 const parts=rel.split('/')
 if(parts.length<2) return undefined
 const zone=parts[0].toLowerCase()
 if(zone==='game'){
  if(parts[1]?.toLowerCase()==='data'&&parts[2]) return {token:stripExt(parts[2])}
  return parts.length>=3?{token:parts[1]}:{token:stripExt(parts[1]||'')}
 }
 if(zone==='mods'){
  if(parts.length>=3) return {token:parts[1]}
  return parts[1]?{token:stripExt(parts[1])}:undefined
 }
 if(zone==='exe'){
  if(parts.length<2) return undefined
  const dir=(parts[1]||'').toLowerCase()
  if(['plugins','scripts','mods','link','addon-packs'].includes(dir)){
   if(parts.length<3) return undefined
   const inner=parts[2]
   if(inner.startsWith('.')||dir==='link'||inner.toLowerCase()==='lib') return {token:stripExt(inner),lib:inner.toLowerCase()==='lib'}
   return {token:ls(parts,3)?inner:stripExt(inner)}
  }
  if(parts.length===2) return {token:stripExt(parts[1])}
  return {token:stripExt(parts[parts.length-1])}
 }
 return undefined
}
const ls=(parts:string[],index:number)=>parts.length>index

interface Identity extends OwnerInput {key:string;id:string;installed:boolean;foreign:boolean;declared:string[];ownedFiles:string[];evidence:Evidence[];files:FileModel[];bindings:Binding[];settings:Setting[]}
function ownerTokens(o:{key?:string;id?:string;name?:string}){
 const out=new Set<string>()
 for(const s of [o.key,o.id,o.name]) if(s){const n=norm(s);if(n)out.add(n);if(s.includes('/')){const n2=norm(s.split('/').pop()||'');if(n2)out.add(n2)}}
 return out
}

function inferCategory(text:string){
 const s=text.toLowerCase()
 if(/key|bind|hotkey|shortcut|input|control/.test(s)) return 'Keybindings'
 if(/audio|sound|music|voice|volume|radio/.test(s)) return 'Audio'
 if(/camera|look|sensitiv|fov|zoom/.test(s)) return 'Camera'
 if(/vehicle|car|drive|wheel|plane|boat|aero|paint/.test(s)) return 'Vehicles'
 if(/ui|hud|interface|display|menu|language|theme|map|icon|prompt|notif|log/.test(s)) return 'Interface'
 if(/gameplay|game|player|economy|difficulty|world|weather|season|police|crime|npc|price|money|health|damage|spawn|parking/.test(s)) return 'Gameplay'
 if(/advanced|debug|experimental/.test(s)) return 'Advanced'
 return 'General'
}
function parseBoolPair(raw:string):{options:string[];value:boolean}|undefined {
 const m=raw.match(/^(yes|no|on|off|true|false)$/i)
 if(!m) return undefined
 const low=m[1].toLowerCase()
 const upper=raw[0]===raw[0].toUpperCase()&&raw[0]!==raw[0].toLowerCase()
 const word=(w:string)=>upper?w[0].toUpperCase()+w.slice(1):w
 const truthy=['yes','on','true'].includes(low)
 const family=low==='yes'||low==='no'?'yes-no':low==='on'||low==='off'?'on-off':'true-false'
 const [t,f]=family==='yes-no'?['yes','no']:family==='on-off'?['on','off']:['true','false']
 // Always true-token first so typed controls can map true/false to the file's own words.
 return {options:[word(t),word(f)],value:truthy}
}
function numericSetting(raw:string,type:'number'|'string'|'boolean'|'enum'|'unknown',options?:string[]):Pick<Setting,'type'|'value'|'options'|'integer'> {
 if(options) return {type,value:raw,options}
 if(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) return {type:'number',value:Number(raw),integer:!raw.includes('.')}
 if(type==='boolean'){const b=parseBoolPair(raw);if(b)return {type:'boolean',value:b.value,options:b.options}}
 return {type:type==='enum'?'string':type,value:raw}
}
function stripInlineComment(rest:string,allowSemi:boolean):string {
 let quote=''
 for(let i=0;i<rest.length;i++){
  const c=rest[i]
  if(quote){if(c===quote&&rest[i-1]!=='\\')quote='';continue}
  if(c==='"'||c==="'"){quote=c;continue}
  if(c==='#') return rest.slice(0,i)
  if(c===';'&&allowSemi&&(i===0||/\s/.test(rest[i-1]))) return rest.slice(0,i)
 }
 return rest
}
function commentAbove(lines:string[],index:number):string|undefined {
 for(let j=index-1;j>=Math.max(0,index-3);j--){
  const t=lines[j].replace(/^\uFEFF/,'').trim()
  if(!t) return undefined
  if(!/^(#|;|\/\/)/.test(t)) return undefined
  const text=t.replace(/^(#|;|\/\/)+\s*/,'').trim()
  if(text.length<6||text.length>220) continue
  if(/^(todo|note|example|e\.g\.)/i.test(text)) continue
  if(/password|secret|token|api.?key|license/i.test(text)) continue
  return text
 }
 return undefined
}

function descriptorFor(rel:string,name:string,field:string):Partial<Setting>&{accept?:'letter-digit'}|undefined {
 const l=rel.toLowerCase(), f=name.toLowerCase(), k=field.toLowerCase()
 if(l.endsWith('plugins/addon-packs/settings.ini')){
  const map:Record<string,Partial<Setting>>={
   map_markers:{label:'Interiors on the map',description:'Show a door on the map at every interior (1 = on, 0 = off).',type:'boolean',options:['1','0'],category:'Interface'},
   map_markers_within:{label:'Map marker distance',description:'How near an interior has to be for its map marker (file comment gives the default: 10).',type:'number',min:0,step:1,integer:true,category:'Interface'},
   people:{label:'People in interiors',description:'People in the interiors (1 = on, 0 = off).',type:'boolean',options:['1','0'],category:'Gameplay'},
   log:{label:'Log detail',description:'What goes in addon-packs.log: normal, or full for more detail when looking for a fault.',type:'enum',options:['normal','full'],category:'Advanced'}
  }
  if(map[k]) return {...map[k],confidence:'documented',reload:'restart'}
 }
 if(f==='homestead-offers.tsv'){
  return {type:'boolean',options:['1','0'],category:'Gameplay',confidence:'documented',reload:'restart',description:'Offer this property for sale (0 = hide, 1 = offer). Close the game first.'}
 }
 void k
 return undefined
}

/* ---------- INI / TOML settings ---------- */
export function parseLineSettings(source:string,format:'ini'|'toml',rel:string,name:string,modId:string,modName:string,fileId:string,skipLines:Set<number>,reload:Reload):Setting[] {
 const out:Setting[]=[]
 const lines=source.split('\n')
 let section=''
 for(let i=0;i<lines.length;i++){
  const rawLine=lines[i].replace(/\r$/,'')
  const bom=rawLine.charCodeAt(0)===0xFEFF?1:0
  const line=rawLine.slice(bom)
  const trimmed=line.trim()
  if(!trimmed) continue
  if(/^(#|;|\/\/)/.test(trimmed)) continue
  const head=trimmed.match(/^\[\[?([^\]]+)\]\]?/)
  if(head){section=head[1].trim();continue}
  if(skipLines.has(i+1)) continue
  const delim=line.indexOf('=')
  if(delim<=0) continue
  const left=line.slice(0,delim)
  const field=left.trim()
  if(!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(field)) continue
  if(/^(?:car_[0-9a-f]+|seen\.|order\.|week\.|idx\.)/i.test(field)||/^0x[0-9a-f]{6,}$/i.test(field)) continue
  if(/password|secret|token|api.?key|license|private.?key/i.test(field)) continue
  const right=line.slice(delim+1)
  const lead=right.length-right.trimStart().length
  const body=stripInlineComment(right.slice(lead),format==='ini').trimEnd()
  if(!body||body.length>512) continue
  const start=bom+delim+1+lead
  if(rawLine.slice(start,start+body.length)!==body) continue
  if(format==='toml'&&/^[[{]/.test(body)) continue
  const desc=descriptorFor(rel,name,field)
  const keyLike=!desc&&(/^(?:key(?:[A-Z0-9_]|$)|hotkey(?:[A-Z0-9_]|$)|shortcut(?:[A-Z0-9_]|$)|binding(?:[A-Z0-9_]|$))/.test(field)||/(?:Key|Hotkey|Shortcut|Binding)\d*$/.test(field)||/_(?:key|hotkey|shortcut|binding)\d*$/i.test(field))
  const fieldKey=section?`${section}.${field}`:field
  let quote=''
  let inner=body
  if(body.length>=2&&((body[0]==='"'&&body.endsWith('"'))||(body[0]==="'"&&body.endsWith("'")))){quote=body[0];inner=body.slice(1,-1)}
  let inferred:Pick<Setting,'type'|'value'|'options'|'integer'>
  if(quote) inferred={type:'string',value:inner}
  else if(format==='toml'&&/^(true|false)$/.test(inner)) inferred={type:'boolean',value:inner==='true',options:['true','false']}
  else {
   const b=parseBoolPair(inner)
   if(b) inferred={type:'boolean',value:b.value,options:b.options}
   else inferred=numericSetting(inner,'string')
  }
  const d=desc||{}
  const type=d.type||inferred.type
  let options=d.options||inferred.options
  let value=d.options?d.options.find(v=>v.toLowerCase()===inner.toLowerCase())??inferred.value:inferred.value
  if(type==='boolean'&&d.options){value=d.options.find(v=>v.toLowerCase()===inner.toLowerCase())??d.options[0]!}
  if(type==='enum'&&d.options){const found=d.options.find(v=>v.toLowerCase()===inner.toLowerCase());if(!found) continue;value=found}
  const label=d.label||humanize(field)
  const category=d.category||inferCategory(`${section} ${field}`)
  const comment=commentAbove(lines,i)
  const setting:Setting={
   id:`${fileId}:${fieldKey}`,modId,modName,sourcePath:'',fileId,field:fieldKey,label,section:section||undefined,category,type,
   value:value as string|number|boolean,raw:body,quote:quote||undefined,options,min:d.min,max:d.max,step:d.step,integer:d.integer??inferred.integer,
   line:i+1,start,format,editable:!keyLike,confidence:d.confidence||'inferred',description:d.description||comment,reload:d.reload||reload,
   ...(keyLike?{readOnlyReason:'Key value not in the supported capture table - use Open file to edit it directly.'}:{})
  }
  if((type==='number')&&((setting.min!==undefined&&Number(value)<setting.min)||(setting.max!==undefined&&Number(value)>setting.max))){/* still display; validation applies on edit */}
  out.push(setting)
  if(out.length>=600) break
 }
 return out
}

/* ---------- JSON settings ---------- */
function isJsonBindingPath(chain:string[]){
 return chain.some(k=>/^(controls|keys|bindings|hotkeys|shortcuts|keybinds|keyboard)$/i.test(k)||/(?:key|keycode|keybind|binding|shortcut)\d*$/i.test(k)||/^key(?:_|[A-Z])/.test(k))
}
function jsonNodeRaw(clean:string,node:{offset:number;length?:number}){return clean.slice(node.offset,node.offset+(node.length??0))}
export function parseJsonSettings(source:string,modId:string,modName:string,rel:string,name:string,fileId:string,reload:Reload):Setting[] {
 const clean=source.replace(/^\uFEFF/,'')
 try{JSON.parse(clean)}catch{return []}
 const root=parseTree(clean)
 if(!root) return []
 const out:Setting[]=[]
 const visit=(node:any,chain:string[])=>{
  if(out.length>=400||chain.length>12) return
  if(node.type==='object'){
   for(const prop of node.children||[]){
    const [k,v]=prop.children||[]
    if(!k||!v) continue
    const key=String(k.value)
    if(/password|secret|token|api.?key|license|private.?key/i.test(key)) continue
    if(/^\$schema$/.test(key)) continue
    visit(v,[...chain,key])
   }
  }else if(node.type==='array'){
   return
  }else{
   if(!chain.length||node.type==='null') return
   if(isJsonBindingPath(chain)) return
   const last=chain[chain.length-1]
   if(/^(version|id|hash|uuid)$/i.test(last)&&chain.length===1) return
   const raw=jsonNodeRaw(clean,node)
   if(!raw||raw.length>512) return
   const type=node.type==='boolean'?'boolean':node.type==='number'?'number':'string'
   const value=node.value as string|number|boolean
   const offsetClean=node.offset
   const line=source.slice(0,offsetClean).split('\n').length
   const before=source.slice(0,offsetClean)
   const start=offsetClean-(before.lastIndexOf('\n')+1)
   const field=chain.join('.')
   const d=descriptorFor(rel,name,last)||{}
   const setting:Setting={
    id:`${fileId}:${field}`,modId,modName,sourcePath:'',fileId,field,path:chain,label:d.label||humanize(last),category:d.category||inferCategory(chain.join(' ')),type:d.type||type,
    value:d.options?d.options.find(o=>String(o).toLowerCase()===String(value).toLowerCase())??value:value,raw,options:d.options,min:d.min,max:d.max,step:d.step,
    line,start,offset:offsetClean,format:'json',editable:raw.length<=300,confidence:d.confidence||(type==='string'?'inferred':'documented'),
    description:d.description,reload:d.reload||reload
   }
   out.push(setting)
  }
 }
 visit(root,[])
 return out
}

/* ---------- TSV settings ---------- */
function tsvRows(source:string){
 const lines=source.split('\n'),rows:{line:number;lineText:string;cells:{start:number;raw:string}[]}[]=[]
 for(let i=0;i<lines.length;i++){
  const text=lines[i].replace(/\r$/,'')
  const t=text.trim()
  if(!t||t.startsWith('#')) continue
  const cells:{start:number;raw:string}[]=[];let start=0
  while(true){
   const tab=text.indexOf('\t',start)
   if(tab<0){cells.push({start,raw:text.slice(start)});break}
   cells.push({start,raw:text.slice(start,tab)});start=tab+1
  }
  rows.push({line:i+1,lineText:text,cells})
 }
 return {lines,rows}
}
export interface TsvResult {settings:Setting[];bindings:Binding[];profile?:HomesteadProfile;why?:string;editable:boolean}
export function parseTsvSettings(source:string,rel:string,name:string,mod:{id:string;name:string},fileId:string,enabled:boolean,reload:Reload):TsvResult {
 const f=name.toLowerCase()
 const {rows}=tsvRows(source)
 const keyCol=/(?:^|_)(?:key|hotkey|shortcut|bind|binding)(?:bind)?$|(?:Key|Hotkey|Shortcut|Binding|Keybind)$/
 const makeBinding=(raw:string,label:string,line:number,start:number,col:number,accept?:'letter-digit',scope='Profile'):Binding|undefined=>{
  const trimmed=raw.trim();if(!trimmed) return undefined
  const complex=trimmed.includes(',')||trimmed.includes('+')
  const single=complex?trimmed.split(/[,+]/)[0].trim():trimmed
  const key=normal(single);if(!key) return undefined
  return {mod:mod.name,modId:mod.id,key,raw:trimmed,...(complex?{display:trimmed,why:'Combination or alternate keys · edit the file manually'}:{}),action:label,scope,path:rel,line,start:start+(raw.length-raw.trimStart().length),format:complex?'reference':'named',editable:!complex&&enabled,off:!enabled,accept,column:col,why:complex?'Combination or alternate keys · edit the file manually':undefined}
 }
 // Homestead positional profile (v1/v2): compact numeric row, field meanings are not published in the guide.
 if(f==='homestead-settings.tsv'&&rows.length===1&&rows[0].cells.length>=2&&rows[0].cells.every(c=>/^-?\d+(?:\.\d+)?$/.test(c.raw))){
  const row=rows[0]
  return {settings:[],bindings:[],editable:false,why:'Compact positional profile row · aVIary shows the file but does not guess what each position means. Use the bundled editor or Homestead in-game settings.',profile:{version:(source.match(/#\s*homestead settings\s+(\d+)/i)||[])[1]||'?',cells:row.cells.map(c=>c.raw),line:row.line,start:row.cells[0].start,raw:row.lineText}}
 }
 if(f==='homestead-offers.tsv'){
  const settings:Setting[]=[]
  for(const row of rows){
   if(row.cells.length<2) continue
   const id=row.cells[0].raw,raw=row.cells[1].raw
   if(!/^[0-9a-f]{4,32}$/i.test(id)||!/^[01]$/.test(raw)) continue
   settings.push({id:`${fileId}:${id}`,modId:mod.id,modName:mod.name,sourcePath:'',fileId,field:id,label:`Property ${id}`,category:'Gameplay',type:'boolean',value:raw==='1',raw,options:['1','0'],line:row.line,start:row.cells[1].start,column:1,format:'tsv',editable:enabled,confidence:'documented',description:'Offer this property for sale (0 = hide, 1 = offer). Close the game first.',reload:'restart'})
  }
  return {settings,bindings:[],editable:true,why:settings.length?undefined:'No offer rows found.'}
 }
 const makeSetting=(field:string,raw:string,line:number,start:number,column:number,scopeLabel:string):Setting|undefined=>{
  if(!raw||raw.length>300||/[#;\r\n]/.test(raw)) return undefined
  const desc=descriptorFor(rel,f,field)
  let type:Setting['type']='string',value:string|number|boolean=raw,options:string[]|undefined,integer:boolean|undefined
  if(desc?.type){type=desc.type;options=desc.options;if(options){value=options.find(o=>o.toLowerCase()===raw.toLowerCase())??raw}else if(type==='boolean'){const b=parseBoolPair(raw);if(b){value=b.value;options=b.options}}}
  else{
   const b=parseBoolPair(raw)
   if(b){type='boolean';value=b.value;options=b.options}
   else if(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)){type='number';value=Number(raw);integer=!raw.includes('.')}
  }
  return {id:`${fileId}:${scopeLabel}:${field}`,modId:mod.id,modName:mod.name,sourcePath:'',fileId,field,label:desc?.label||humanize(field),category:desc?.category||inferCategory(`${scopeLabel} ${field}`),type,value,raw,options,min:desc?.min,max:desc?.max,step:desc?.step,integer:desc?.integer??integer,line,start,column,format:'tsv',editable:enabled&&raw.length<=200,confidence:desc?.confidence||'inferred',description:desc?.description,reload:desc?.reload||reload}
 }
 const settings:Setting[]=[],bindings:Binding[]=[]
 const headerLike=(cells:{raw:string}[])=>cells.length>=2&&cells.every(c=>/^[A-Za-z_][\w .-]*$/.test(c.raw.trim()))
 if(rows.length>=2&&headerLike(rows[0].cells)&&rows[1].cells.length===rows[0].cells.length){
  const headers=rows[0].cells.map(c=>c.raw.trim()),data=rows[1]
  for(let c=0;c<headers.length;c++){
   const field=headers[c],cell=data.cells[c]
   if(keyCol.test(field)){const b=makeBinding(cell.raw,humanize(field),data.line,cell.start,c,f==='homestead-settings.tsv'?'letter-digit':undefined);if(b)bindings.push(b);continue}
   const s=makeSetting(field,cell.raw,data.line,cell.start,c,'TSV');if(s)settings.push(s)
  }
  return {settings,bindings,editable:true,why:rows.length>2?`${rows.length-2} further data row(s) are not shown as settings.`:undefined}
 }
 if(rows.length&&rows.every(r=>r.cells.length===2)){
  for(const row of rows){
   const field=row.cells[0].raw.trim(),cell=row.cells[1]
   if(!/^[A-Za-z_][\w .-]*$/.test(field)||!cell.raw) continue
   if(keyCol.test(field)){const b=makeBinding(cell.raw,humanize(field),row.line,cell.start,1,f==='homestead-settings.tsv'?'letter-digit':undefined);if(b)bindings.push(b);continue}
   const s=makeSetting(field,cell.raw,row.line,cell.start,1,'TSV');if(s)settings.push(s)
  }
  return {settings,bindings,editable:true}
 }
 return {settings:[],bindings:[],editable:false,why:'TSV layout not recognised · open the file to inspect it.'}
}

/* ---------- build the normalised mod-centric model ---------- */
export function buildModel(report:Report,owners:OwnerInput[],opts:ModelOptions={}):Model {
 const identities=new Map<string,Identity>()
 const addIdentity=(raw:OwnerInput,forcedId?:string,evidence?:Evidence)=>{
  const id=forcedId||raw.key||`installed:${norm(raw.name)}`
  let m=identities.get(id)
  if(!m){
   m={...raw,key:raw.key||id,id,installed:raw.installed,foreign:!!raw.foreign,declared:raw.declared||[],ownedFiles:(raw.files||[]).map(f=>f.path),evidence:evidence?[evidence]:[],files:[],bindings:[],settings:[]}
   identities.set(id,m)
  }
  if(evidence&&!m.evidence.includes(evidence)) m.evidence.push(evidence)
  return m
 }
 for(const o of owners) addIdentity(o)
 const installed:Identity[]=[...identities.values()]
 // directory prefixes owned by installed inventories
 const prefixes=new Map<string,Set<string>>()
 // Only a mod's own package folder counts as shared directory evidence, never a container such as exe/plugins/.
 const packagePrefix=(rel:string)=>{
  const parts=rel.split('/')
  if(parts[0]==='mods'&&parts.length>=3) return 'mods/'+parts[1].toLowerCase()+'/'
  if(parts[0]==='exe'&&(parts[1]==='plugins'||parts[1]==='scripts')&&parts.length>=4) return ('exe/'+parts[1]+'/'+parts[2]).toLowerCase()+'/'
  return undefined
 }
 for(const o of installed){
  for(const file of o.ownedFiles){
   const pre=packagePrefix(placeholderRel(file))
   if(!pre) continue
   let set=prefixes.get(pre);if(!set){set=new Set();prefixes.set(pre,set)}
   set.add(o.id)
  }
 }
 const ownerByName=new Map<string,Identity>()
 for(const o of installed){for(const n of [o.name,o.key,o.id]) if(n) ownerByName.set(norm(n),o)}
 const findInstalledByTarget=(t:RuleTarget)=>{const n=norm(t.id),n2=norm(t.name);for(const o of installed){if(!o.installed) continue;const toks=ownerTokens(o);if(toks.has(n)||toks.has(n2)) return o}return undefined}
 const findInstalledByToken=(token:string)=>{const n=norm(token);const hits=installed.filter(o=>o.installed&&ownerTokens(o).has(n));return hits}
 const ignored={count:0}
 const allFiles:FileModel[]=[]
 for(const [rawPath,reportOwner,fingerprint,,source] of report.files){
  const path=rawPath.replace(/\\/g,'/')
  const name=fileName(path),rel=relativePath(path,opts.modsDir)
  const relLower=rel.toLowerCase()
  const format=formatOf(source,name)
  let role:Role
  if(relLower.startsWith('external/')&&(relLower.includes('/vicesuite/vicecam/')||relLower.includes('/vicecam/'))){
   role=/key|bind|hotkey|shortcut/i.test(name)?'keybindings':/\.(ini|json|toml|cfg|conf)$/i.test(name)?'user-config':'unknown'
  }else role=classifyRole(rel,name,format)
  if(!CONFIG_ROLES.includes(role)&&role!=='source-code'&&role!=='unknown'){ignored.count++;continue}
  let ident:Identity|undefined
  let evidence:Evidence='unmanaged-component'
  let confidence:Confidence='inferred'
  if(reportOwner){
   ident=ownerByName.get(norm(reportOwner))
   if(!ident){ident=addIdentity({key:`installed:${norm(reportOwner)}`,name:reportOwner,enabled:true,installed:false,files:[],declared:[]},undefined,'install-path')}
   evidence='install-path';confidence='verified'
  }
  if(!ident){
   // 1) a directory owned by exactly one installed/unmanaged inventory
   const parts=rel.split('/')
   let foundPrefix=''
   for(let n=parts.length-1;n>=2;n--){
    const pre=parts.slice(0,n).join('/').toLowerCase()+'/'
    const set=prefixes.get(pre)
    if(set&&set.size===1){foundPrefix=pre;break}
   }
   if(foundPrefix){const id=prefixes.get(foundPrefix)!.values().next().value as string;ident=identities.get(id);if(ident){evidence='install-directory';confidence='verified'}}
  }
  if(!ident){
   const target=profileTarget(rel,name)
   if(target){
    if(target.standalone){
     ident=addIdentity({key:`standalone:${target.id}`,name:target.name,enabled:true,installed:false,files:[],declared:[]},`standalone:${target.id}`,'standalone-config');evidence='standalone-config';confidence='documented'
    }else{
     const hit=findInstalledByTarget(target)
     if(hit){ident=hit;evidence='integration-profile';confidence='documented'}
     else{ident=addIdentity({key:`unmanaged:${target.id}`,name:target.name,enabled:true,installed:false,files:[],declared:[]},`unmanaged:${target.id}`,'unmanaged-component');evidence='unmanaged-component';confidence='documented'}
    }
   }
  }
  if(!ident){
   const tok=moduleToken(rel)
   if(tok&&tok.token){
    const hits=findInstalledByToken(tok.token)
    if(hits.length===1){ident=hits[0];evidence='module-name';confidence='inferred'}
    else if(hits.length>1){ident=addIdentity({key:`unmanaged:${norm(tok.token)}`,name:displayName(tok.token),enabled:true,installed:false,files:[],declared:[]},`unmanaged:${norm(tok.token)}`,'ambiguous');evidence='ambiguous';confidence='unknown'}
    else if(tok.lib&&!relLower.includes('real_garages_')){ignored.count++;continue}
    else if(CONFIG_ROLES.includes(role)||role==='source-code'){
     ident=addIdentity({key:`unmanaged:${norm(tok.token)}`,name:displayName(tok.token),enabled:true,installed:false,files:[],declared:[]},`unmanaged:${norm(tok.token)}`,'unmanaged-component');evidence='unmanaged-component';confidence='inferred'
    }else{ignored.count++;continue}
   }else if(CONFIG_ROLES.includes(role)||role==='source-code'){
    const stem=stripExt(name)
    ident=addIdentity({key:`standalone:${norm(stem)}`,name:displayName(stem),enabled:true,installed:false,files:[],declared:[]},`standalone:${norm(stem)}`,'standalone-config');evidence='standalone-config';confidence='inferred'
   }else{ignored.count++;continue}
  }
  const enabled=ident.installed||ident.foreign?ident.enabled:true
  const reload=CONFIG_ROLES.includes(role)||role==='source-code'?reloadHint(source):'unknown'
  const file:FileModel={path,rel,modId:ident.id,modName:ident.name,enabled,format,role,evidence,confidence,id:fingerprint,source,settingsEditable:false,bindingsEditable:false,editable:false,reload,bindings:[],settings:[]}
  const active=CONFIG_ROLES.includes(role)
  if(active&&format!=='unknown'&&format!=='jsonc'){
   let binds:Binding[]=format==='tsv'?[]:parse(path,source,ident.name).map(b=>({...b,modId:ident.id,mod:ident.name,off:!enabled}))
   // custom bindings from structured TSV schemas
   if(format==='tsv'){
    const tsv=parseTsvSettings(source,rel,name,{id:ident.id,name:ident.name},fingerprint,enabled,reload)
    if(tsv.profile) file.profile=tsv.profile
    if(tsv.why) file.why=tsv.why
    binds=[...binds,...tsv.bindings.map(b=>({...b,path,modId:ident!.id,mod:ident!.name,off:!enabled}))]
    file.settings=tsv.settings.map(s=>({...s,sourcePath:path}))
    file.editable=tsv.editable
    if(tsv.profile&&!tsv.editable){file.editable=false;file.why=tsv.why;file.role='profile'}
   }
   if(format==='ini'||format==='toml'){
    const skip=new Set(binds.filter(b=>b.line>0).map(b=>b.line))
    file.settings=parseLineSettings(source,format,rel,name,ident.id,ident.name,fingerprint,skip,reload).map(s=>({...s,sourcePath:path}))
    file.editable=true
   }
   if(format==='json'){
    file.settings=parseJsonSettings(source,ident.id,ident.name,rel,name,fingerprint,reload).map(s=>({...s,sourcePath:path}))
    file.editable=true
   }
   file.bindings=binds
   if(!enabled) file.settings=file.settings.map(s=>({...s,editable:false,readOnlyReason:s.readOnlyReason||'Mod is disabled. Enable it in Installed Mods before editing.'}))
   file.settingsEditable=file.settings.some(s=>s.editable)
   file.bindingsEditable=file.bindings.some(b=>b.editable&&!b.off)
   for(const s of file.settings) if(!s.editable&&!s.readOnlyReason) s.readOnlyReason='Read-only value · open the file to edit it.'
  }else if(active&&format==='jsonc'){
   file.editable=false;file.why='JSONC / JSON with comments or trailing commas · kept read-only so comments are not stripped. Use Open file to edit it in the bundled editor.'
  }else if(active&&format==='unknown'){
   file.editable=false;file.why='File could not be parsed as JSON or another supported format · inspect it before editing.'
  }else if(role==='source-code'){
   file.bindings=parse(path,source,ident.name).map(b=>({...b,modId:ident.id,mod:ident.name,off:!enabled}))
   file.bindingsEditable=false
   if(file.bindings.length===0){ignored.count++;continue}
  }
  file.settings=file.settings.map(s=>({...s,modName:ident!.name}))
  file.bindings=file.bindings.map(b=>({...b,mod:ident!.name,modId:ident!.id}))
  ident.files.push(file)
  ident.bindings.push(...file.bindings)
  ident.settings.push(...file.settings)
  allFiles.push(file)
 }
 // review defaults and catalogue references
 const mods:ModModel[]=[]
 for(const ident of identities.values()){
  const installedIdentity=ident.installed
  const hasHomesteadName=norm(ident.name)==='homestead'||norm(ident.key)==='homestead'||norm(ident.id)==='homestead'
  const fileBindings=ident.bindings
  const hasKeyField=fileBindings.some(b=>b.line>0&&(b.format!=='reference'||b.accept))
  if((installedIdentity||ident.files.length)&&hasHomesteadName&&!hasKeyField){
   ident.bindings.push({mod:ident.name,modId:ident.id,key:'H',raw:'H',action:'Homestead key · Settings → General',scope:'In-game',path:'Documented default (Homestead README)',line:0,start:0,format:'reference',off:!ident.enabled,why:'Stored in-game: Homestead menu → Settings → General → Homestead key (default H)'})
  }
  for(const raw of ident.declared){
   const key=normal(raw)
   if(!key) continue
   if(ident.bindings.some(b=>b.key.toLowerCase()===key.toLowerCase())) continue
   if(hasHomesteadName&&key==='H') continue
   ident.bindings.push({mod:ident.name,modId:ident.id,key,raw:key,action:'Declared shortcut',scope:'Catalogue',path:'aVIary catalogue',line:0,start:0,format:'reference',off:!ident.enabled,why:'Listed in the aVIary catalogue · no settings file found for this shortcut'})
  }
  const configFiles=ident.files.filter(f=>CONFIG_ROLES.includes(f.role)||f.role==='source-code'||f.role==='unknown')
  // drop unmanaged entries that are only gameplay/data noise
  if(!ident.installed&&!ident.foreign){
   const useful=ident.files.some(f=>CONFIG_ROLES.includes(f.role)||(f.role==='source-code'&&f.bindings.length>0))
   if(!useful) continue
  }
  const settings=ident.settings
  const bindings=ident.bindings
  const editableSettings=settings.filter(s=>s.editable).length
  const editableBindings=bindings.filter(b=>b.editable!==false&&b.format!=='reference'&&!b.off).length
  const readOnlySettings=settings.filter(s=>!s.editable).length
  const readOnlyBindings=bindings.filter(b=>b.format==='reference'&&b.line>0&&!b.why?.startsWith('Stored in-game')&&!b.why?.startsWith('Listed in the aVIary catalogue')).length
  const profileFile=ident.files.find(f=>f.profile)
  const profile=profileFile?.profile
  const hasSourceControls=ident.files.some(f=>f.role==='source-code'&&f.bindings.some(b=>b.format==='reference'&&b.line>0))
  const unsupported=ident.files.some(f=>CONFIG_ROLES.includes(f.role)&&f.format!=='unknown'&&!f.editable&&!f.profile&&f.settings.length===0&&f.bindings.length===0)
  const broken=ident.files.some(f=>(f.role==='user-config'||f.role==='keybindings')&&(f.format==='jsonc'||f.format==='unknown'||f.why?.startsWith('TSV layout')||f.why?.startsWith('File could not')))
  const hasEditable=editableSettings+editableBindings>0
  const hasReadOnly=readOnlySettings>0||readOnlyBindings>0||!!profile||broken
  // A disabled mod keeps its discovered controls/settings listed, but edits are blocked until it is enabled.
  const canSettings=settings.some(s=>s.editable||s.readOnlyReason?.startsWith('Mod is disabled'))
  const canBindings=bindings.some(b=>b.format!=='reference'&&b.editable!==false&&!b.why?.startsWith('Stored in-game')&&!b.why?.startsWith('Listed in the aVIary catalogue'))
  let capability:Capability
  if(!ident.enabled&&(canSettings||canBindings)) capability=canSettings&&canBindings?'configurable':canSettings?'settings':'controls'
  else if(hasEditable&&hasReadOnly) capability='partial'
  else if(hasEditable) capability=editableSettings>0&&editableBindings>0?'configurable':editableSettings>0?'settings':'controls'
  else if(hasSourceControls) capability='source-controls'
  else if(profile) capability='profile'
  else if(broken||unsupported) capability='attention'
  else if(ident.howToUse) capability='in-game'
  else capability='none'
  const labels:Record<Capability,string>={
   configurable:'Settings & controls',settings:'Settings available',controls:'Controls available',partial:'Partial support',
   'source-controls':'Source-defined controls · read-only',profile:'Profile detected · read-only fields',attention:'Needs inspection',
   'in-game':'In-game configuration',none:'No external settings found'
  }
  const reload=capability==='configurable'||capability==='settings'||capability==='controls'?dominantReload(ident.files):configFiles.find(f=>f.reload!=='unknown')?.reload||'unknown'
  const explanation=explainMod(ident,capability,profile)
  const counts=new Map<string,number>()
  for(const p of ident.ownedFiles){const ext=(p.match(/\.[^./\\]+$/)?.[0]||'file').toLowerCase();counts.set(ext,(counts.get(ext)||0)+1)}
  const components=[...counts.entries()].map(([ext,count])=>({ext,count})).sort((a,b)=>b.count-a.count)
  mods.push({id:ident.id,key:ident.key,name:ident.name,enabled:ident.enabled,installed:ident.installed,foreign:ident.foreign,source:ident.source,version:ident.version,description:ident.description,howToUse:ident.howToUse,declared:ident.declared||[],ownedFiles:ident.ownedFiles,evidence:ident.evidence,components,files:ident.files,bindings,settings,editableSettings,editableBindings,readOnlySettings,readOnlyBindings,capability,status:labels[capability],explanation,reload,profile})
 }
 mods.sort((a,b)=>Number(b.installed)-Number(a.installed)||Number(b.enabled)-Number(a.enabled)||a.name.localeCompare(b.name))
 return {mods,files:allFiles,bindings:mods.flatMap(m=>m.bindings),settings:mods.flatMap(m=>m.settings),ignored:ignored.count}
}
function dominantReload(files:FileModel[]):Reload {
 const live=files.filter(f=>CONFIG_ROLES.includes(f.role)&&f.reload==='live').length
 const restart=files.filter(f=>CONFIG_ROLES.includes(f.role)&&f.reload==='restart').length
 if(live&&!restart) return 'live'
 if(restart&&!live) return 'restart'
 return 'unknown'
}
function explainMod(ident:Identity,capability:Capability,profile?:HomesteadProfile):string {
 const parts:string[]=[]
 const disabled=!ident.enabled?'This mod is disabled. Enable it in Installed Mods before editing its files. ':''
 const configs=ident.files.filter(f=>CONFIG_ROLES.includes(f.role)&&f.format!=='unknown')
 const formats=[...new Set(configs.filter(f=>f.role==='user-config'||f.role==='keybindings').map(f=>f.format.toUpperCase()))]
 if(formats.length) parts.push(`Settings are read from ${formats.join(' / ')} file${formats.length>1?'s':''}.`)
 if(ident.files.some(f=>f.role==='keybindings')) parts.push('Controls are stored in keybinding file(s).')
 if(profile) parts.push(`Homestead keeps profile settings in homestead-settings.tsv in the save folder (format ${profile.version}). The values form one compact positional row, so aVIary does not guess field meanings.`)
 if(ident.files.some(f=>f.role==='source-code'&&f.bindings.some(b=>b.line>0))) parts.push('Some controls are declared in Lua/Luau source code. They are shown read-only; aVIary does not rewrite scripts.')
 if(ident.files.some(f=>f.format==='jsonc')) parts.push('A JSONC file was found. It stays read-only so comments and trailing commas are not stripped.')
 const hint=dominantReload(ident.files)
 if(hint==='live') parts.push('File comments say changes load while the game is running; verify in-game and close the game before saving.')
 else if(hint==='restart') parts.push('File comments say to close or restart the game after changing these files.')
 if(!parts.length){
  if(ident.howToUse) return disabled+`No external settings file was found for ${ident.name}. The listing describes using it in-game: ${ident.howToUse}`
  if(ident.installed) return disabled+`No supported external settings or controls were found for ${ident.name}. It may keep settings in-game or inside its compiled code.`
  return disabled+'No recognised settings were found in this file.'
 }
 if(capability==='profile') parts.push('Profile values are shown for inspection only; change them in-game or in the bundled editor.')
 return disabled+parts.join(' ')
}

/* ---------- editing helpers ---------- */
export function serializeSetting(setting:Setting,input:string|number|boolean):{raw:string;value:string|number|boolean} {
 let raw:string
 if(setting.format==='json'&&(setting.type==='string'||setting.type==='enum')){
  const s=String(input)
  if(!s||s.length>300||/[\r\n\0]/.test(s)) throw Error('Enter a value without line breaks (1-300 characters).')
  if(setting.type==='enum'){
   const opts=setting.options||[]
   if(!opts.some(o=>o.toLowerCase()===s.toLowerCase())) throw Error('Choose one of: '+opts.join(', '))
  }
  raw=JSON.stringify(s)
  if(raw.length>512) throw Error('Value is too long.')
  return {raw,value:s}
 }
 if(setting.type==='boolean'){
  const opts=setting.options||['true','false']
  const chosen=typeof input==='boolean'?(input?opts[0]:opts[1]):opts.find(o=>o.toLowerCase()===String(input).toLowerCase())
  if(!chosen) throw Error('Choose one of: '+opts.join(', '))
  raw=chosen
 }else if(setting.type==='enum'){
  const opts=setting.options||[]
  const chosen=opts.find(o=>o.toLowerCase()===String(input).toLowerCase())
  if(!chosen) throw Error('Choose one of: '+opts.join(', '))
  raw=chosen
 }else if(setting.type==='number'){
  const s=String(input).trim()
  if(!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) throw Error('Enter a number.')
  const n=Number(s)
  if(!Number.isFinite(n)) throw Error('Enter a finite number.')
  if(setting.integer&&!Number.isInteger(n)) throw Error('Enter a whole number.')
  if(setting.min!==undefined&&n<setting.min) throw Error(`Value must be at least ${setting.min}.`)
  if(setting.max!==undefined&&n>setting.max) throw Error(`Value must be at most ${setting.max}.`)
  raw=String(n)
 }else{
  const s=String(input)
  if(!s||s.length>300||/[\r\n\0]/.test(s)) throw Error('Enter a value without line breaks (1–300 characters).')
  if(s.trim()!==s) throw Error('Remove leading or trailing spaces.')
  if(setting.quote==='"'){if(/["\\]/.test(s)) throw Error('Quotes and backslashes are not supported in this value.')}
  if(setting.quote==="'"){if(s.includes("'")) throw Error('Apostrophes are not supported in this value.')}
  if(!setting.quote&&/[#;]/.test(s)) throw Error('Comments and semicolons are not supported in an unquoted value.')
  raw=setting.quote?setting.quote+s+setting.quote:s
 }
 if(raw===''||raw.length>512||/[\r\n\0\t]/.test(raw)) throw Error('Value is not a safe single-line setting.')
 return {raw,value:setting.type==='number'?Number(raw):setting.type==='boolean'?setting.options?raw:raw.toLowerCase()==='true':setting.options?raw:setting.quote?raw.slice(1,-1):raw}
}
export function findJsonSettingSpan(source:string,path:string[]):{raw:string;offset:number;line:number;start:number}{
 const clean=source.replace(/^\uFEFF/,'')
 JSON.parse(clean)
 const root=parseTree(clean)
 if(!root) throw Error('JSON could not be parsed.')
 let node:any=root,chain:string[]=[]
 for(const part of path){
  if(node?.type==='object'){
   const props=node.children||[];let next:any
   for(const prop of props){const [k,v]=prop.children||[];if(k&&String(k.value)===part){next=v;break}}
   if(!next) throw Error('Setting not found in the current file. Rescan.')
   node=next;chain=[...chain,part]
  }else throw Error('Setting path changed. Rescan.')
 }
 if(!node||node.type==='object'||node.type==='array') throw Error('Only scalar JSON settings can be edited here.')
 const offset=source.length-clean.length+node.offset
 const raw=clean.slice(node.offset,node.offset+node.length)
 const before=source.slice(0,offset)
 return {raw,offset,line:source.slice(0,offset).split('\n').length,start:offset-(before.lastIndexOf('\n')+1)}
}
export function replaceSettingInSource(source:string,setting:Setting,raw:string){
 if(setting.format==='json'){
  if(setting.offset===undefined) throw Error('Missing JSON position. Rescan.')
  if(source.slice(setting.offset,setting.offset+setting.raw.length)!==setting.raw) throw Error('Source changed. Rescan.')
  const next=source.slice(0,setting.offset)+raw+source.slice(setting.offset+setting.raw.length)
  JSON.parse(next.replace(/^\uFEFF/,''))
  return next
 }
 const lines=source.split('\n'),l=lines[setting.line-1]
 if(!l||l.slice(setting.start,setting.start+setting.raw.length)!==setting.raw) throw Error('Source changed. Rescan.')
 if(setting.format==='tsv'){
  if(/[\r\n\t\0]/.test(raw)) throw Error('TSV values cannot contain tabs or line breaks.')
  const before=l.slice(0,setting.start),after=l.slice(setting.start+setting.raw.length)
  if(setting.column!==undefined){
   if(before.split('\t').length-1!==setting.column) throw Error('TSV column changed. Rescan.')
   if(!(after===''||after.startsWith('\t')||after.startsWith('\r'))) throw Error('TSV row changed. Rescan.')
  }
 }
 lines[setting.line-1]=l.slice(0,setting.start)+raw+l.slice(setting.start+setting.raw.length)
 return lines.join('\n')
}
export function ownersFrom(installed:any,catalog?:any):OwnerInput[]{
 const out:OwnerInput[]=[]
 const text=(v:any)=>{if(!v)return undefined;if(typeof v==='string')return v;return v.en??v['en-US']??Object.values(v).find(x=>typeof x==='string') as string|undefined}
 for(const m of Object.values<any>(installed?.state?.mods||{})){
  const entry=catalog?.mods?.find((c:any)=>c.key===m.key)?.entry
  out.push({key:m.key,id:m.id,name:m.name,enabled:!!m.enabled,installed:true,source:m.source,version:m.version,description:text(entry?.description)||text(m.how_to_use),howToUse:text(entry?.how_to_use)||text(m.how_to_use),files:m.files||[],declared:entry?.claims?.hotkeys||[]})
 }
 for(const m of installed?.foreign||[]){
  if(!m?.path) continue
  out.push({key:`foreign:${norm(m.path)}`,id:`foreign:${norm(m.path)}`,name:m.name||displayName(stripExt(fileName(m.path))),enabled:!!m.enabled,installed:false,foreign:true,files:[{path:m.path}],declared:[]})
 }
 return out
}
