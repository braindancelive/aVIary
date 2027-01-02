import {parseTree,type Node} from 'jsonc-parser'
import type {Binding} from './bindings'
export function friendly(s:string){
 return s.replace(/^key(?=[A-Z_])/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]+/g,' ').replace(/^./,c=>c.toUpperCase())
}
export function identity(name:string){
 const base=name.replace(/\.(asi|dll|luau?)$/i,'')
 return /^(afterhoursrelay|afterhours)$/i.test(base)?'Afterhours':/^real_garages_shop_menu$/i.test(base)?'Real Garages VI':base
}
export function safeRole(path:string){
 if(/(?:^|\/)homestead-settings\.tsv$/i.test(path))return true
 return !/(?:^|[\/_. -])(?:saves?|state|setup|catalog|cache|vehicles?|parking|garages|presets?|ownership|properties|offers|inventory|progress|history|database|manifest|tokens?|credentials|secrets?|accounts?|sessions?)(?:[\/_. -]|$)/i.test(path)
}
export function settings(path:string,text:string,mod:string):Binding[]{
 const out:Binding[]=[]
 if(!safeRole(path)||/\.luau?$|\.tsv$|truekeys\.ini$/i.test(path))return out
 function add(scope:string,action:string,raw:string,line:number,start:number){
  if(/password|secret|license|token|apikey|private/i.test(scope+action)||out.length>=256)return
  out.push({scope,action,raw,path,mod,line,start,key:raw,format:'reference',toggle:true})
 }
 if(/\.json$/i.test(path)){
  const src=text.replace(/^\uFEFF/,'')
  function walk(n:Node,parents:string[]){
   if(parents.length>10||out.length>=256)return
   if(n.type==='object')for(const prop of n.children||[]){
    const [k,v]=prop.children||[]
    if(k&&v)walk(v,[...parents,k.value])
   }
   if(n.type==='boolean'&&parents.length){
    const pos=n.offset+text.length-src.length
    add(parents.slice(0,-1).join(' / ')||'General',parents.at(-1)!,String(n.value),text.slice(0,pos).split('\n').length,pos-text.lastIndexOf('\n',pos-1)-1)
   }
  }
  try{JSON.parse(src);const root=parseTree(src);if(root)walk(root,[])}catch{return []}
 }else{
  let scope='General'
  text.split('\n').forEach((line,i)=>{
   const head=line.match(/^\s*\[([^\]]+)\]/)
   if(head)scope=head[1]
   const m=line.trimEnd().match(/^(\s*([\w.-]+)\s*=\s*)(true|false)\s*(?:[#;].*)?$/i)
   if(m)add(scope,m[2],m[3],i+1,m[1].length)
  })
 }
 return out.filter(b=>out.filter(t=>t.scope===b.scope&&t.action===b.action).length===1)
}
export function flip(text:string,b:Binding){
 const lines=text.split('\n'),line=lines[b.line-1]
 if(!b.toggle||b.off||line?.slice(b.start,b.start+b.raw.length)!==b.raw)throw Error('Setting changed. Rescan.')
 let next=b.raw.toLowerCase()==='true'?'false':'true'
 if(b.raw===b.raw.toUpperCase())next=next.toUpperCase()
 else if(/[A-Z]/.test(b.raw[0]))next=friendly(next)
 lines[b.line-1]=line.slice(0,b.start)+next+line.slice(b.start+b.raw.length)
 return lines.join('\n')
}
