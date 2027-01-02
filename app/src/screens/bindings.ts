import {parseTree} from 'jsonc-parser'
const noise=/monkey|turkey|api.?key|private|secret|license|token|password|(?:waits?|timeout|delay|cooldown|duration|enabled|repeat|interval|pressed|count|held|state|debounce)(?:_?ms)?$/i
export const rows=[
 'Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12',
 'Tilde 1 2 3 4 5 6 7 8 9 0 Minus Equals Backspace',
 'Tab Q W E R T Y U I O P LBracket RBracket Backslash',
 'CapsLock A S D F G H J K L Semicolon Quote Enter',
 'LShift Z X C V B N M Comma Period Slash RShift',
 'LCtrl LAlt Space RAlt RCtrl Left Up Down Right',
 'Insert Home PageUp Delete End PageDown Mouse1 Mouse2 Mouse3 Mouse4 Mouse5 WheelUp WheelDown',
 'Num0 Num1 Num2 Num3 Num4 Num5 Num6 Num7 Num8 Num9'
].map(r=>r.split(' '))
export const keys=[...rows.flat(),...Array.from({length:12},(_,i)=>'F'+(13+i))]
const alias:Record<string,string>={
 space:'Space',spacebar:'Space',lbutton:'Mouse1',rbutton:'Mouse2',mbutton:'Mouse3',lmb:'Mouse1',rmb:'Mouse2',mmb:'Mouse3',m1:'Mouse1',m2:'Mouse2',m3:'Mouse3',m4:'Mouse4',m5:'Mouse5',
 lcontrol:'LCtrl',rcontrol:'RCtrl',menu:'LAlt',escape:'Esc',return:'Enter',control:'LCtrl',ctrl:'LCtrl',shift:'LShift',alt:'LAlt',
 bksp:'Backspace',del:'Delete',ins:'Insert',prior:'PageUp',next:'PageDown',pgup:'PageUp',pgdn:'PageDown',capital:'CapsLock',
 '[':'LBracket',']':'RBracket','\\':'Backslash',';':'Semicolon',"'":'Quote',',':'Comma','.':'Period','/':'Slash','-':'Minus','=':'Equals','`':'Tilde',
 up:'Up',down:'Down',left:'Left',right:'Right',enter:'Enter',tab:'Tab',home:'Home',end:'End',wheelup:'WheelUp',wheeldown:'WheelDown'
}
const modifierAlias:Record<string,string>={ctrl:'Ctrl',control:'Ctrl',lctrl:'Ctrl',rctrl:'Ctrl',shift:'Shift',lshift:'Shift',rshift:'Shift',alt:'Alt',lalt:'Alt',ralt:'Alt',win:'Win',meta:'Win',super:'Win'}
/** Normalise a key name or chord (Ctrl+F7, Alt+E) for comparisons. Returns undefined for values that are not keys. */
export function normal(s:string):string|undefined{
 if(typeof s!=='string')return undefined
 const t=s.trim()
 if(!t)return undefined
 if(t.includes('+')){
  const parts=t.split('+').map(p=>p.trim()).filter(Boolean)
  if(parts.length<2)return undefined
  const last=parts.pop()!
  const key=normal(last)
  if(!key)return undefined
  const mods=parts.map(p=>modifierAlias[p.toLowerCase()])
  if(mods.some(m=>!m))return undefined
  const order=['Ctrl','Shift','Alt','Win']
  const unique=[...new Set(mods as string[])].sort((a,b)=>order.indexOf(a)-order.indexOf(b))
  return [...unique,key].join('+')
 }
 const n=t.toLowerCase().replace(/^vk_/,'').replace(/^numpad/,'num')
 return alias[n]||keys.find(k=>k.toLowerCase()===n)
}
const vk:Record<number,string>={1:'Mouse1',2:'Mouse2',4:'Mouse3',5:'Mouse4',6:'Mouse5',8:'Backspace',9:'Tab',13:'Enter',16:'LShift',17:'LCtrl',18:'LAlt',19:'Pause',20:'CapsLock',27:'Esc',32:'Space',33:'PageUp',34:'PageDown',35:'End',36:'Home',37:'Left',38:'Up',39:'Right',40:'Down',45:'Insert',46:'Delete',160:'LShift',161:'RShift',162:'LCtrl',163:'RCtrl',164:'LAlt',165:'RAlt',186:'Semicolon',187:'Equals',188:'Comma',189:'Minus',190:'Period',191:'Slash',192:'Tilde',219:'LBracket',220:'Backslash',221:'RBracket',222:'Quote'}
for(let i=48;i<91;i++) if(i<58||i>64)vk[i]=String.fromCharCode(i)
for(let i=0;i<24;i++)vk[112+i]='F'+(i+1)
for(let i=0;i<10;i++)vk[96+i]='Num'+i
for(let i=96;i<=105;i++)vk[i]='Num'+(i-96)
export type BindingFormat='truekeys'|'named'|'vk'|'reference'
export type Binding={
 mod:string
 modId?:string
 key:string
 /** The raw value for values that are not a single key (for example Alt+E or Backspace, F10). */
 display?:string
 action:string
 scope:string
 path:string
 line:number
 start:number
 raw:string
 format:BindingFormat
 off?:boolean
 editable?:boolean
 accept?:'letter-digit'|'persistent'
 column?:number
 why?:string
}
const keyFileName=/^(intimacy-keys|keys|keybinds|hotkeys|persistentcars)\.ini$/i
const notAKey=/^(preset|controller_swap_modifiers|enabled|mode|language|log|sensitivity|deadzone|.*pad.*)$/i
export function parse(path:string,source:string,mod:string):Binding[]{
 const out:Binding[]=[]
 if(/\.json$/i.test(path)){
  try{
   const clean=source.replace(/^\uFEFF/,'')
   JSON.parse(clean)
   const root=parseTree(clean)
   const visit=(node:NonNullable<typeof root>,chain:string[])=>{
    if(chain.length>15||out.length>=1024)return
    if(node.type==='object'){
     for(const prop of node.children||[]){
      const [k,v]=prop.children||[]
      if(k&&v&&!noise.test(k.value))visit(v,[...chain,k.value])
     }
    }else if(node.type==='array'){
     node.children?.forEach((v,i)=>visit(v,[...chain,String(i)]))
    }else{
     if(!chain.some(k=>/^(controls|keys|bindings|hotkeys|shortcuts|keybinds|keyboard)$/i.test(k)||/(?:key|keycode|keybind|binding|shortcut)\d*$/i.test(k)||/^key(?:_|[A-Z])/.test(k)))return
     const raw=String(node.value),numeric=node.type==='number'
     const key=numeric?(node.value>6?vk[node.value]:undefined):normal(raw)
     if(!key)return
     const pos=source.length-clean.length+node.offset+(numeric?0:1)
     const line=source.slice(0,pos).split('\n').length
     const start=pos-source.lastIndexOf('\n',pos-1)-1
     const format=numeric?(/virtualkey|vkcode/i.test(chain.at(-1)||'')?'vk':'reference'):source.slice(pos,pos+raw.length)===raw?'named':'reference'
     out.push({mod,key,action:chain.join(' / '),scope:chain[0]||'Global',path,line,start,raw,format,editable:format!=='reference'})
    }
   }
   if(root)visit(root,[])
   return out
  }catch{return []}
 }
 const tk=/(^|\/)truekeys\.ini$/i.test(path)
 const hs=/homestead-settings\.tsv$/i.test(path)
 const script=/\.lua[u]?$/i.test(path)
 const fileName=path.split('/').pop()||''
 const keyFile=keyFileName.test(fileName)
 const persistent=/^persistentcars\.ini$/i.test(fileName)
 let scope='Global'
 for(const [i,rawLine] of source.split('\n').entries()){
  const line=rawLine.replace(/\r$/,'')
  const head=line.match(/^\s*\[([^\]:]+)/)
  if(head){scope=head[1].trim();continue}
  if(/^\s*(#|;|--|\/\/)/.test(line))continue
  function add(value:string,action:string,start:number,format:Binding['format'],accept?:'letter-digit'|'persistent'){
   const trimmed=value.trim()
   if(!trimmed)return
   const multi=trimmed.includes(',')
   const chord=trimmed.includes('+')
   const single=multi?trimmed.split(',')[0].trim():trimmed
   let key=normal(single)
   if(!key&&!multi&&!chord&&/^(0x[\da-f]+|\d+)$/i.test(single)&&format!=='truekeys'&&(format==='vk'||format==='reference'))key=vk[Number(single)]
   if(!key)return
   const complex=multi||chord
   const actual=complex?'reference':format
   out.push({mod,key,action,scope,path,line:i+1,start,raw:complex?trimmed:trimmed,format:actual,
    editable:actual!=='reference',...(complex?{display:trimmed,why:'Combination or alternate keys · edit the file manually'}:{}),...(accept?{accept}:{})})
  }
  if(script){
   for(const hit of line.matchAll(/\b(?:is_key_down|is_key_pressed|key_down|key_pressed)\s*\(\s*(0x[\da-f]+|\d+)\s*\)/gi))
    add(hit[1],'Script input',hit.index+hit[0].indexOf(hit[1]),'reference')
   continue
  }
  if(tk){
   const hit=line.match(/^(\s*)(\w+)\s*=\s*([^#;\r]*)/)
   if(hit&&!/^(groups|options|mouse)$/i.test(scope))add(hit[2],hit[3].trim()||'Blocked by context',hit[1].length,/^native$/i.test(scope)||!hit[3].trim()?'reference':'truekeys')
   continue
  }
  if(hs){
   const hit=line.match(/^(\s*)([\w. -]+?)\s*(?:=|\t)\s*([^\t#;\r]+)/)
   if(hit)add(hit[3],hit[2].trim(),line.indexOf(hit[3],hit[1].length+hit[2].length),'reference')
   continue
  }
  const h=line.match(/^(\s*["']?([\w. -]+?)["']?\s*(?:=|:|\t)\s*)(.*)$/)
  if(!h)continue
  const field=h[2].trim()
  const isKeyField=/(?:key(?:bind|code)?|hotkey|shortcut|binding)\d*$/i.test(field)||/^(?:key|hotkey|bind)(?:_|[A-Z])/.test(field)||/^(keys|keybinds|bindings|hotkeys)$/i.test(scope)
  if(!isKeyField&&!(keyFile&&/^[a-z][a-z0-9_]*$/i.test(field)&&!notAKey.test(field)))continue
  if(noise.test(field))continue
  let rest=h[3]
  const comment=rest.search(/\s[;#]/)
  if(comment>=0)rest=rest.slice(0,comment)
  rest=rest.trim()
  if(!rest)continue
  let quote=''
  if((rest[0]==='"'&&rest.endsWith('"')&&rest.length>1)||(rest[0]==="'"&&rest.endsWith("'")&&rest.length>1)){quote=rest[0];rest=rest.slice(1,-1)}
  if(!rest)continue
  const rawStart=h[1].length+(quote?1:0)
  const isset=line.includes('=')
  const single=!rest.includes(',')&&!rest.includes('+')
  const isNumeric=single&&/^(0x[\da-f]+|\d{1,3})$/i.test(rest)
  const isVK=/^0x/i.test(rest)||/vk|virtualkey/i.test(field)
  const vkMapped=isNumeric&&vk[/^0x/i.test(rest)?Number(rest):Number(rest)]!==undefined
  const readOnlyScope=/^(groups|options|mouse|native)$/i.test(scope)
  const format:Binding['format']=!isset||readOnlyScope?'reference':isNumeric?(vkMapped&&(isVK||/^keys?$/i.test(scope))?'vk':'reference'):single?'named':'reference'
  add(rest,field,rawStart,format,persistent&&format==='named'?'persistent':undefined)
 }
 return out
}
/** Best-effort human label for a field name. */
export function humanize(field:string){
 const s=field.replace(/[._-]+/g,' ').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/\s+/g,' ').trim()
 return s?s[0].toUpperCase()+s.slice(1):field
}
/** Persistent Cars stores a fixed vocabulary of key names (BKSP, PGUP, NUM0 ...), not our canonical names. */
const PERSISTENT:Record<string,string>={
 Backspace:'BKSP',PageUp:'PGUP',PageDown:'PGDN',Enter:'ENTER',Esc:'ESC',Space:'SPACE',Tab:'TAB',
 Delete:'DEL',Insert:'INS',Up:'UP',Down:'DOWN',Left:'LEFT',Right:'RIGHT',Home:'HOME',End:'END',
 Mouse1:'LMB',Mouse2:'RMB',Mouse3:'MMB',Mouse4:'M4',Mouse5:'M5',
 ...Object.fromEntries(Array.from({length:10},(_,i)=>['Num'+i,'NUM'+i])),
 ...Object.fromEntries(Array.from({length:12},(_,i)=>['F'+(i+1),'F'+(i+1)])),
 ...Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('').map(k=>[k,k]))
}
/** Whether this binding's documented file format accepts a key. UI capture uses this before saving. */
export function keyAccepted(b:Binding,to:string):boolean{
 if(b.off||b.format==='reference'||b.editable===false||!to||b.key===to)return false
 if(b.accept==='letter-digit')return /^[A-Z0-9]$/.test(to)
 if(b.accept==='persistent')return !!PERSISTENT[to]
 if(/^VK_/i.test(b.raw)&&!/^([A-Z0-9]|F\d+)$/.test(to))return false
 if(to.includes('+'))return b.raw.includes('+')&&!!normal(to)
 return keys.includes(to)
}
export function edit(source:string,b:Binding,to:string,all:Binding[]){
 if(b.off)throw Error('Mod is disabled.')
 if(b.format==='reference'||b.editable===false)throw Error(b.why||'This binding is read-only. Edit the file instead.')
 if(b.key===to)throw Error('Choose a different supported key.')
 if(!keyAccepted(b,to)){
  if(b.accept==='letter-digit')throw Error('This setting accepts one letter or digit.')
  if(b.accept==='persistent')throw Error('Persistent Cars accepts a letter, digit, F1-F12, arrows, Enter, Backspace, Space, Tab, Esc, Insert, Delete, Home, End, PgUp, PgDn, Num0-Num9 or mouse buttons.')
  if(/^VK_/i.test(b.raw))throw Error('Use a letter, digit or function key for VK_ names.')
  if(to.includes('+'))throw Error('This file does not store modifier combinations. Choose a single key.')
  throw Error('Choose a different supported key.')
 }
 if(b.format==='truekeys'&&all.some(a=>a.path===b.path&&a.scope===b.scope&&a.key===to))throw Error('TrueKeys already defines this key in '+b.scope+'. Choose another.')
 let value=to
 if(b.accept==='persistent'){
  value=PERSISTENT[to]!
 }else if(b.format==='vk'){
  const code=Object.keys(vk).find(k=>vk[+k]===to&&+k>18)??Object.keys(vk).find(k=>vk[+k]===to)
  if(!code)throw Error('No verified Windows code for this key.')
  value=/^0x/i.test(b.raw)?'0x'+Number(code).toString(16).toUpperCase():code
 }else if(/^VK_/i.test(b.raw)){
  value='VK_'+to
 }else if(to.includes('+')){
  value=normal(to)!
 }
 const lines=source.split('\n'),l=lines[b.line-1]
 if(!l||l.slice(b.start,b.start+b.raw.length)!==b.raw)throw Error('Source changed. Rescan.')
 lines[b.line-1]=l.slice(0,b.start)+value+l.slice(b.start+b.raw.length)
 return lines.join('\n')
}
export function bindingReason(b:Binding){
 if(b.off)return 'Mod disabled'
 if(b.why)return b.why
 if(b.format!=='reference')return ''
 if(!b.line)return b.path
 if(/\.lua[u]?$/i.test(b.path))return 'Defined in script code · read-only for now'
 if(/truekeys\.ini$/i.test(b.path))return 'Native or blocked mapping · use TrueKeys'
 if(/^\d+$/.test(b.raw))return 'Unverified numeric key code · edit the file manually'
 if(/\.tsv$/i.test(b.path))return 'Profile field · edit the file manually'
 return 'Custom format · edit the file manually'
}
