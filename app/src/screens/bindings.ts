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
const alias:Record<string,string>={space:'Space',lbutton:'Mouse1',rbutton:'Mouse2',lcontrol:'LCtrl',rcontrol:'RCtrl',menu:'LAlt',escape:'Esc',return:'Enter',control:'LCtrl',ctrl:'LCtrl',shift:'LShift',alt:'LAlt',lmb:'Mouse1',rmb:'Mouse2',mbutton:'Mouse3',spacebar:'Space',del:'Delete',ins:'Insert',prior:'PageUp',next:'PageDown',capital:'CapsLock'}
export function normal(s:string){
 const n=s.toLowerCase().replace(/^vk_/,'').replace(/^numpad/,'num')
 return alias[n] || keys.find(k=>k.toLowerCase()===n)
}
const vk:Record<number,string>={1:'Mouse1',2:'Mouse2',4:'Mouse3',5:'Mouse4',6:'Mouse5',8:'Backspace',9:'Tab',13:'Enter',16:'LShift',17:'LCtrl',18:'LAlt',20:'CapsLock',27:'Esc',32:'Space',33:'PageUp',34:'PageDown',35:'End',36:'Home',37:'Left',38:'Up',39:'Right',40:'Down',45:'Insert',46:'Delete',160:'LShift',161:'RShift',162:'LCtrl',163:'RCtrl',164:'LAlt',165:'RAlt'}
for(let i=48;i<91;i++) if(i<58||i>64)vk[i]=String.fromCharCode(i)
for(let i=0;i<24;i++)vk[112+i]='F'+(i+1)
for(let i=0;i<10;i++)vk[96+i]='Num'+i
export type Binding={owner?:string;hint?:boolean;mod:string;key:string;action:string;scope:string;path:string;line:number;start:number;raw:string;format:'truekeys'|'named'|'vk'|'reference';off?:boolean}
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
     const raw=String(node.value), numeric=node.type==='number'
     const key=numeric?(node.value>6?vk[node.value]:undefined):normal(raw)
     if(!key)return
     const pos=source.length-clean.length+node.offset+(numeric?0:1)
     const line=source.slice(0,pos).split('\n').length
     const start=pos-source.lastIndexOf('\n',pos-1)-1
     const format=numeric?(/virtualkey|vkcode/i.test(chain.at(-1)||'')?'vk':'reference'):source.slice(pos,pos+raw.length)===raw?'named':'reference'
     out.push({mod,key,action:chain.join(' / '),scope:chain[0]||'Global',path,line,start,raw,format})
    }
   }
   if(root)visit(root,[])
   return out
  }catch{return []}
 }
 const tk=/(^|\/)truekeys\.ini$/i.test(path)
 const hs=/homestead-settings\.tsv$/i.test(path)
 const script=/\.(luau?|cpp|cs|rs|h|hpp)$/i.test(path)
 let scope='Global'
 source.split('\n').forEach((line,i)=>{
  const head=line.match(/^\s*\[([^\]:]+)/)
  if(head){scope=head[1].trim();return}
  if(/^\s*(#|;|--|\/\/)/.test(line))return
  function add(raw:string,action:string,start:number,format:Binding['format']){
   const key=/^(0x[\da-f]+|\d+)$/i.test(raw)&&format!=='truekeys'&&(format==='vk'||format==='reference')?vk[Number(raw)]:normal(raw)
   if(key)out.push({mod,key,action,scope,path,line:i+1,start,raw,format})
  }
  if(hs){
   const m=line.match(/^(\s*?(?:menu_?key|homestead_?key|open_?key|toggle_?key)\t)([A-Za-z]\w*)\s*$/i)
   if(m)add(m[2],m[1].trim(),m[1].length,'named')
   return
  }
  if(script){
   const code=line.split(/--|\/\//)[0]
   for(const hit of code.matchAll(/\b(?:is_?key_?(?:down|pressed|released)|key_?(?:pressed|down|released)|GetAsyncKeyState|GetKeyState)\s*\(\s*["']?((?:VK_)?[a-zA-Z0-9_]+)["']?\s*\)/gi))
    add(hit[1],'Script input',hit.index+hit[0].lastIndexOf(hit[1]),'reference')
   const constant=code.match(/\b([a-zA-Z_]\w*(?:_KEY|Key|Hotkey|_BIND)|KEY_\w+)\s*=\s*['"]?(0x[\da-f]+|VK_\w+|F\d{1,2}|[A-Z]|\d{2,3})\b/i)
   if(constant&&!noise.test(constant[1]))add(constant[2],constant[1],constant.index!+constant[0].lastIndexOf(constant[2]),'reference')
   return
  }
  if(tk){
   const hit=line.match(/^(\s*)(\w+)\s*=\s*([^#;\r]*)/)
   if(hit&&!/^(groups|options|mouse)$/i.test(scope))add(hit[2],hit[3].trim()||'Blocked by context',hit[1].length,/^native$/i.test(scope)||!hit[3].trim()?'reference':'truekeys')
   return
  }
  line=line.replace(/\r$/,"")
  const h=line.match(/^(\s*["']?([\w. -]+?)["']?\s*(?:=|:|\t)\s*["']?)([\w]+)(["']?\s*,?\s*(?:[#;].*)?)$/)
  if(!h)return
  const field=h[2].trim()
  if(!/(?:key(?:bind|code)?|hotkey|shortcut|binding|_bind|_vk)\d*$/i.test(field)&&!/^(?:key|hotkey|bind)(?:_|[A-Z])/.test(field)&&!/^(keys|keybinds|bindings|hotkeys|controls|keyboard|shortcuts|keybindings)$/i.test(scope))return
  if(noise.test(field)||/^(controls|keyboard)$/i.test(scope)&&/^\d+$/.test(h[3])&&!/key|bind/i.test(field))return
  const number=/^(0x[\da-f]+|\d{2,})$/i.test(h[3])
  const isVK=/^0x/i.test(h[3])||/vk|virtualkey/i.test(field)
  const readonly=/^(controls|keyboard)$/i.test(scope)&&number&&!isVK||!line.includes('=')||(number&&!isVK)
  add(h[3],field,h[1].length,readonly?'reference':number?'vk':'named')
 })
 return out
}
export function edit(source:string,b:Binding,to:string,all:Binding[]){
 if(b.off||b.format==='reference'||!keys.includes(to)||b.key===to)throw Error('Choose a different supported key.')
 if(b.format==='truekeys'&&all.some(a=>a.path===b.path&&a.scope===b.scope&&a.key===to))throw Error('TrueKeys already defines this key in '+b.scope+'. Choose another.')
 let value=to
 if(b.format==='vk'){
  const code=Object.keys(vk).find(k=>vk[+k]===to&&+k>18)
    ??Object.keys(vk).find(k=>vk[+k]===to)
  if(!code)throw Error('No verified Windows code for this key.')
  value=/^0x/i.test(b.raw)?'0x'+Number(code).toString(16).toUpperCase():code
 }else if(/^VK_/i.test(b.raw)){
  if(!/^([A-Z0-9]|F\d+)$/.test(to))throw Error('Use a letter, digit or function key for VK_ names.')
  value='VK_'+to
 }
 const lines=source.split('\n'),l=lines[b.line-1]
 if(!l||l.slice(b.start,b.start+b.raw.length)!==b.raw)throw Error('Source changed. Rescan.')
 lines[b.line-1]=l.slice(0,b.start)+value+l.slice(b.start+b.raw.length)
 return lines.join('\n')
}

export type Evidence={hints:Binding[];configs:string[];tag:string}
export function evidence(mod:string,tag:string,files:[string,string][]):Evidence{
 const hints:Binding[]=[],configs=new Set<string>()
 function record(b:Binding){
  if(hints.length<100&&!hints.some(h=>h.key===b.key&&h.action===b.action))
   hints.push({...b,path:tag+' / '+b.path,format:'reference',hint:true,line:0})
 }
 for(const [path,text] of files){
  if(!/\.md$/i.test(path)){
   const config=/\.(ini|cfg|toml|json|conf|tsv)$/i.test(path)
   const found=parse(path,text,mod)
   if(config&&found.length)configs.add(path.split('/').pop()!.toLowerCase())
   found.forEach(record)
   if(config)continue
  }
  for(const file of text.matchAll(/\b([\w.-]+\.(?:ini|toml|cfg|conf|json|tsv))\b/gi))configs.add(file[1].toLowerCase())
  if(!/\.md$/i.test(path))continue
  let controls=false
  for(const line of text.split('\n')){
   if(/^#/.test(line))controls=/keybind|controls|keyboard|hotkeys|shortcuts/i.test(line)
   const clean=line.replace(/[*\x60]/g,'').replace(/^\s*(?:[-+|]\s*)?/,'').trim()
   const hit=clean.match(/^(?:press\s+)?([A-Za-z0-9_]+)\s*(?:\||:|–|—|-|\s+to\s+)\s*([^|]{2,90})/i)
   const key=hit&&normal(hit[1])
   if(hit&&key&&(controls||/^press /i.test(clean)))record({mod,key,raw:hit[1],path,line:0,start:0,scope:'README',action:hit[2].trim(),format:'reference'})
  }
 }
 return {hints,configs:[...configs],tag}
}
