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
export type Binding={mod:string;key:string;action:string;scope:string;path:string;line:number;start:number;raw:string;format:'truekeys'|'named'|'vk'|'reference';off?:boolean}
export function parse(path:string,source:string,mod:string):Binding[]{
 const out:Binding[]=[]
 if(/\.json$/i.test(path)){
  try{
   const visit=(v:unknown,chain:string[],depth:number)=>{
    if(depth>15||out.length>1024)return
    if(v&&typeof v==='object'){
     for(const [k,val] of Object.entries(v))visit(val,[...chain,k],depth+1)
     return
    }
    const action=chain.join(' / ')
    if(!/(?:key(?:code|bind|s)?|binding|shortcut|hotkey|controls)/i.test(action)||/token|api.?key|password|private|secret|license/i.test(action))return
    const raw=String(v)
    const key=typeof v==='number'?vk[v]:normal(raw)
    if(key)out.push({mod,key,action,scope:chain[0]||'Global',path,line:0,start:0,raw,format:'reference'})
   }
   visit(JSON.parse(source.replace(/^\uFEFF/,'')),[],0)
   return out
  }catch{ /* partial or commented JSON uses the line reader */ }
 }
 const tk=/(^|\/)truekeys\.ini$/i.test(path)
 const hs=/homestead-settings\.tsv$/i.test(path)
 const script=/\.lua[u]?$/i.test(path)
 let scope='Global'
 source.split('\n').forEach((line,i)=>{
  const head=line.match(/^\s*\[([^\]:]+)/)
  if(head){scope=head[1].trim();return}
  if(/^\s*(#|;|--|\/\/)/.test(line))return
  function add(raw:string,action:string,start:number,format:Binding['format']){
   const key=/^(0x[\da-f]+|\d+)$/i.test(raw)&&format!=='truekeys'&&(format==='vk'||format==='reference')?vk[Number(raw)]:normal(raw)
   if(key)out.push({mod,key,action,scope,path,line:i+1,start,raw,format})
  }
  if(script){
   for(const hit of line.matchAll(/\b(?:is_key_down|is_key_pressed|key_down|key_pressed)\s*\(\s*(0x[\da-f]+|\d+)\s*\)/gi))
    add(hit[1],'Script input',hit.index,'reference')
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
  if(!/(?:key(?:bind|code)?|hotkey|shortcut|binding)\d*$/i.test(field)&&!/^(?:key|hotkey|bind)(?:_|[A-Z])/.test(field)&&!/^(keys|keybinds|bindings|hotkeys)$/i.test(scope))return
  if(/monkey|turkey|api.?key|private|secret|license|token|password/i.test(field))return
  const number=/^(0x[\da-f]+|\d{2,})$/i.test(h[3])
  const isVK=/^0x/i.test(h[3])||/vk|virtualkey/i.test(field)
  const readonly=!line.includes('=')||/^[0-9]$/.test(h[3])&&!h[1].match(/["']/)||hs||/\.json$/i.test(path)||(number&&!isVK)
  add(h[3],field,h[1].length,readonly?'reference':number?'vk':'named')
 })
 return out
}
export function edit(source:string,b:Binding,to:string,all:Binding[]){
 if(b.format==='reference'||!keys.includes(to)||b.key===to)throw Error('Choose a different supported key.')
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
