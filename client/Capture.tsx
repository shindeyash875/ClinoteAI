import {useEffect,useRef,useState} from 'react'
import {message} from './api.ts'
interface Props {configured:boolean; busy:boolean; process:(clip:File)=>Promise<void>; notify:(s:string)=>void}
export function Capture({configured,busy,process,notify}:Props){
  const [clip,setClip]=useState<File|null>(null)
  const [url,setUrl]=useState('')
  const [seconds,setSeconds]=useState<number|null>(null)
  const [waiting,setWaiting]=useState(false)
  const recorder=useRef<MediaRecorder|null>(null)
  const microphone=useRef<MediaStream|null>(null)
  const mounted=useRef(true)
  const timer=useRef<ReturnType<typeof setInterval>|undefined>(undefined)
  useEffect(()=>{
    mounted.current=true
    return ()=>{
      mounted.current=false;clearInterval(timer.current)
      if(recorder.current?.state==='recording'){recorder.current.onstop=null;recorder.current.stop()}
      microphone.current?.getTracks().forEach(t=>t.stop())
    }
  },[])
  useEffect(()=>{
    const src=clip?URL.createObjectURL(clip):''
    setUrl(src)
    return ()=>{if(src)URL.revokeObjectURL(src)}
  },[clip])
  async function record(){
    if(recorder.current?.state==='recording'){recorder.current.stop();return}
    setWaiting(true)
    try{
      if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)throw Error('Use localhost or HTTPS with microphone access, or upload audio.')
      const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
      if(!mounted.current){mic.getTracks().forEach(t=>t.stop());return}
      microphone.current=mic
      const mimeType=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t))
      const rec=new MediaRecorder(mic,{mimeType,audioBitsPerSecond:32000})
      recorder.current=rec
      const parts:Blob[]=[]
      rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
      rec.onstop=()=>{
        mic.getTracks().forEach(t=>t.stop());clearInterval(timer.current)
        if(!mounted.current)return
        const ext=rec.mimeType.includes('mp4')?'m4a':rec.mimeType.includes('ogg')?'ogg':'webm'
        setClip(new File(parts,'dictation.'+ext,{type:rec.mimeType}));setSeconds(null)
      }
      rec.start(200);setClip(null);setSeconds(0)
      const start=Date.now()
      timer.current=setInterval(()=>{
        const elapsed=Math.floor((Date.now()-start)/1000);setSeconds(elapsed)
        if(elapsed>=29 && rec.state==='recording')rec.stop()
      },200)
    }catch(e){microphone.current?.getTracks().forEach(t=>t.stop());notify(message(e))}
    finally{if(mounted.current)setWaiting(false)}
  }
  return <section className="panel"><div className="eyebrow">CAPTURE</div><h2>Record surgical note</h2>
    <p>Record up to 29 seconds or upload a short audio file under 10 MB.</p>
    <div className="actions"><button className="primary" disabled={busy||waiting} onClick={record}>{seconds===null?'Start recording':'Stop recording · '+seconds+'s'}</button>
    <label className="button">Upload audio<input type="file" className="sr" accept="audio/*,.webm" disabled={busy||waiting||seconds!==null} onChange={e=>{
      const file=e.target.files?.[0]
      if(file && file.size<10*1024*1024)setClip(file)
      else if(file)notify('Choose a file smaller than 10 MB.')
    }}/></label></div>
    {clip&&url&&<><audio src={url} controls/><button className="primary" disabled={!configured||busy} onClick={()=>process(clip)}>{busy?'Processing…':'Transcribe & generate draft'}</button></>}
  </section>
}

