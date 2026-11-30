import {useEffect,useState} from 'react'
import {fieldNames,fields} from '../shared/clinical.ts'
import type {CaseDetail,Field} from '../shared/clinical.ts'
import {Capture} from './Capture.tsx'
import {api,json,message} from './api.ts'

interface Props {value:CaseDetail; configured:boolean; update:(c:CaseDetail)=>void; notify:(s:string)=>void}
function values(c:CaseDetail){
  return Object.fromEntries(fieldNames.map(k=>[k,c.report?[c.report[k]].flat().join('\n'):''])) as Record<Field,string>
}
export function CaseView({value:c,configured,update,notify}:Props){
  const [edits,setEdits]=useState(()=>values(c))
  const [busy,setBusy]=useState(false)
  const [dirty,setDirty]=useState(false)
  useEffect(()=>{setEdits(values(c));setDirty(false)},[c])
  useEffect(()=>{
    const guard=(e:BeforeUnloadEvent)=>{if(dirty){e.preventDefault();e.returnValue=''}}
    window.addEventListener('beforeunload',guard);return ()=>window.removeEventListener('beforeunload',guard)
  },[dirty])
  const base='cases/'+c.id
  async function process(clip?:File){
    setBusy(true)
    try{
      const body=new FormData()
      if(clip)body.set('audio',clip)
      update(await api<CaseDetail>(base+'/notes/process',{method:'POST',body:clip?body:undefined}))
      notify('Draft ready for review.')
    }catch(e){
      try{update(await api<CaseDetail>(base))}catch{/* Keep the last loaded case when disconnected. */}
      notify(message(e))
    }finally{setBusy(false)}
  }
  async function save(approve:boolean){
    if(approve&&!window.confirm('Approve this report and lock it for further editing?'))return
    setBusy(true)
    const report=Object.fromEntries(fieldNames.map(k=>[k,k==='procedure'?edits[k].trim():edits[k].split('\n').map(item=>item.trim()).filter(Boolean)]))
    try{
      update(await api<CaseDetail>(base+(approve?'/approve':'/report'),json(approve?'POST':'PUT',{revision:c.revision,report})))
      notify(approve?'Report approved.':'Draft saved.')
    }catch(e){notify(message(e))}finally{setBusy(false)}
  }
  async function download(){
    setBusy(true)
    try{
      const r=await fetch('/api/'+base+'/report.pdf')
      if(!r.ok)throw Error((await r.json()).error)
      const url=URL.createObjectURL(await r.blob())
      const link=document.createElement('a');link.href=url;link.download='clinote-case-'+c.id+'.pdf';link.click()
      setTimeout(()=>URL.revokeObjectURL(url),10000)
    }catch(e){notify(message(e))}finally{setBusy(false)}
  }
  return <>
    <a href="#" className="back">← Case overview</a>
    <div className="heading"><div><div className="eyebrow">{c.demo?'FICTIONAL DEMO CASE':'SURGICAL CASE'}</div><h1>{c.title}</h1></div>
    <span className={'badge '+(c.approved?'green':'')}>{c.approved?'Approved':c.report?'In review':'Recording'}</span></div>
    {!configured&&!c.demo&&<p className="config">Add your Gemini API key to enable live processing.</p>}
    <div className="case-layout"><div>{!c.report&&<Capture configured={configured} busy={busy} process={process} notify={notify}/>}
      <section className="panel"><div className="eyebrow">SOURCE NOTE</div><h2>Dictation &amp; transcript</h2>
      {c.mime&&<audio src={'/api/'+base+'/audio?v='+c.revision} controls preload="metadata"/>}
      <p className="transcript">{c.transcript||'Your raw transcript will appear here after transcription.'}</p>
      {c.apiResponses && Object.entries(c.apiResponses).filter(([,response])=>response!==undefined).map(([step,response])=>
        <details key={step}><summary>{step==='transcription'?'Transcription':'Report'} API response</summary>
          <pre className="transcript" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(response,null,2)}</pre>
        </details>)}
      {c.mime&&!c.report&&<button disabled={busy||!configured} onClick={()=>process()}>{c.transcript?'Retry structured report':'Retry saved recording'}</button>}</section>
      {c.report&&<button disabled={busy||dirty} onClick={download} title={dirty?'Save edits before exporting':'Download the saved report'}>Download PDF</button>}
    </div>{c.report&&<section className="panel editor"><div className="eyebrow">CLINICIAN REVIEW</div><h2>Structured report</h2>
      {fieldNames.map(k=><label key={k} className={k==='missingInformation'||k==='uncertainInformation'?'flag':''}>{fields[k]}
        <textarea aria-label={fields[k]} rows={Math.min(8,Math.max(2,edits[k].split('\n').length))} readOnly={Boolean(c.approved)||busy} value={edits[k]} onChange={e=>{setEdits({...edits,[k]:e.target.value});setDirty(true)}}/></label>)}
      {c.approved?<p>Approved on {new Date(c.approved).toLocaleDateString()}</p>:<>
        <p className="muted">Use one item per line. Review missing and uncertain details before approval.</p>
        <div className="actions"><button disabled={busy} onClick={()=>save(false)}>Save draft</button><button className="primary" disabled={busy} onClick={()=>save(true)}>Approve report</button></div></>}
    </section>}</div>
  </>
}

