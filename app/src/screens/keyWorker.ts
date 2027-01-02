import {evidence} from './bindings'
import {fromNative,type Owner,type NativeReport} from './keyFiles'

type Request = {bytes:ArrayBuffer;owners?:Owner[];mod?:string}
self.onmessage=async({data}:{data:Request})=>{
 try{
  const raw=JSON.parse(new TextDecoder().decode(data.bytes))
  if(data.mod!==undefined){
   self.postMessage({result:evidence(data.mod,raw[0],raw[1])})
  }else{
   const report:NativeReport=raw
   const scan=await fromNative(report,data.owners||[])
   // Originals stay on disk. Opening an editor fetches one file by fingerprint.
   scan.owners=[]
   self.postMessage({result:{scan,backup:report.backup}})
  }
 }catch(e){self.postMessage({error:String(e)})}
}
