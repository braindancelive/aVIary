import {useEffect,useRef,useState} from 'react'
import {basicSetup} from 'codemirror'
import {EditorView} from '@codemirror/view'
import {EditorState} from '@codemirror/state'
import {StreamLanguage} from '@codemirror/language'
import {lua} from '@codemirror/legacy-modes/mode/lua'
import {properties} from '@codemirror/legacy-modes/mode/properties'
import {json} from '@codemirror/lang-json'
import {oneDark} from '@codemirror/theme-one-dark'
import type {Binding} from './bindings'

export default function ConfigEditor({binding:b,text,save,close,readOnly=false,readOnlyNote}:{binding:Binding;text:string;save:(value:string)=>Promise<void>;close:()=>void;readOnly?:boolean;readOnlyNote?:string}){
 const dialog=useRef<HTMLDialogElement>(null)
 const host=useRef<HTMLDivElement>(null)
 const editor=useRef<EditorView|null>(null)
 const [dirty,setDirty]=useState(false)
 const [discard,setDiscard]=useState(false)
 const [pending,setPending]=useState(false)
 const [error,setError]=useState('')
 const script=/\.luau?$/i.test(b.path),isJson=/\.json$/i.test(b.path)
 const readonly=script||!!b.off||readOnly
 const note=script?'Read only - This is executable script code.':readOnly&&readOnlyNote?readOnlyNote:b.off?'Read only - Mod disabled.':'Close the game before saving. A backup is kept beside the file.'
 useEffect(()=>{
  const el=dialog.current!
  el.showModal()
  const eol=text.includes('\r\n')?'\r\n':'\n'
  const state=EditorState.create({doc:text,extensions:[basicSetup,oneDark,EditorState.lineSeparator.of(eol),
   EditorState.readOnly.of(readonly),EditorView.editable.of(!readonly),
   isJson?json():StreamLanguage.define(script?lua:properties),
   EditorView.updateListener.of(u=>{if(u.docChanged){setDirty(!u.state.doc.eq(state.doc));setDiscard(false);setError('')}})]})
  const view=new EditorView({state,parent:host.current!})
  editor.current=view
  const line=state.doc.line(Math.min(state.doc.lines,Math.max(1,b.line)))
  const anchor=Math.min(line.to,line.from+b.start)
  view.dispatch({selection:{anchor,head:Math.min(line.to,anchor+b.raw.length)},effects:EditorView.scrollIntoView(anchor,{y:'center'})})
  view.focus()
  return ()=>{view.destroy();el.close()}
 },[b,text,readonly,isJson,script])
 function exit(){if(!pending){if(dirty&&!discard)setDiscard(true);else close()}}
 async function write(){
  setPending(true)
  try{
   const next=editor.current!.state.sliceDoc()
   if(isJson)JSON.parse(next.replace(/^\uFEFF/,''))
   await save(next)
   close()
  }catch(e){setError((e as {detail?:string})?.detail||String(e));setPending(false)}
 }
 return <dialog className="configDialog" ref={dialog} onCancel={e=>{e.preventDefault();if(!dirty)exit();else setDiscard(true)}}>
 <div className="kline"><b className="grow">{b.mod} · {b.action}</b><button disabled={pending} onClick={exit}>{discard?'Discard changes':'Close'}</button></div>
 <p>{b.path} · line {b.line}</p>
 <div inert={pending} ref={host}/>
 {error&&<p role="alert" className="warn">{error}</p>}
 <div className="kline"><small className="grow">{note} - Ctrl+F to search</small>
 {discard&&<button onClick={()=>setDiscard(false)}>Keep editing</button>}
 {!readonly&&<button className="primary" disabled={!dirty||pending} onClick={()=>void write()}>{pending?'Saving…':'Back up & save'}</button>}</div>
 </dialog>
}
