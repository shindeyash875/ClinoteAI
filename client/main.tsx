import {useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import type {CaseSummary,CaseDetail} from '../shared/clinical.ts'
import {api,json,message} from './api.ts'
import {CaseView} from './CaseView.tsx'
import './style.css'

function Signal(){
  return <div className="signal" aria-hidden="true"><div className="signal-title"><span>DICTATION SIGNAL</span><span>AUDIO</span></div>
    <div className="bars">{Array.from({length:82},(_,i)=><span key={i} style={{height:9+57*(.25+.75*Math.abs(Math.sin(i*.145)))*(.18+.82*Math.abs(Math.sin(i*1.73)))*Math.sin(Math.PI*i/82)}}/>)}</div>
    <div className="ticks"><span>00:00</span><span>00:10</span><span>00:20</span></div></div>
}
function status(c:CaseSummary){return c.approved?'Approved':c.hasDraft?'In review':'Recording'}
const route=()=>location.hash.match(/^#case\/([a-f0-9]+)$/)?.[1]||''
function App(){
  const [id,setId]=useState(route),[list,setList]=useState<CaseSummary[]>([]),[current,setCurrent]=useState<CaseDetail|null>(null)
  const [configured,setConfigured]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('')
  const [filter,setFilter]=useState('All cases'),[title,setTitle]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const [samples,setSamples]=useState<{id:string;title:string}[]>([])
  const [sampleId,setSampleId]=useState('')
  useEffect(()=>{const navigate=()=>setId(route());window.addEventListener('hashchange',navigate);return ()=>window.removeEventListener('hashchange',navigate)},[])
  useEffect(()=>{
    let active=true
    setLoading(true);setError('')
    async function load(){
      const config=await api<{configured:boolean;samples:{id:string;title:string}[]}>('config')
      if(id){const value=await api<CaseDetail>('cases/'+id);if(active)setCurrent(value)}
      else{const value=await api<CaseSummary[]>('cases');if(active)setList(value)}
      if(active){setConfigured(config.configured);setSamples(config.samples)}
    }
    load().catch(e=>{if(active)setError(message(e))}).finally(()=>{if(active)setLoading(false)})
    return ()=>{active=false}
  },[id])
  useEffect(()=>{if(notice){const handle=setTimeout(()=>setNotice(''),6000);return ()=>clearTimeout(handle)}},[notice])
  async function create(demo:boolean){
    setBusy(true)
    try{const c=await api<CaseDetail>('cases',json('POST',demo?{demo:true,sampleId:sampleId||samples[0]?.id}:{title}));dialog.current?.close();setTitle('');location.hash='case/'+c.id}
    catch(e){setNotice(message(e))}finally{setBusy(false)}
  }
  const shown=list.filter(c=>filter==='All cases'||status(c)===filter)
  return <><header><div className="bar"><a href="#" className="brand"><img alt="" src="/mark.svg"/>Clinote</a><span className="divider"/><span className="brand-context">Clinical documentation</span><span className="right"><i/>Local workspace</span></div></header>
    <main>{loading?<p role="status">Loading workspace…</p>:error?<p role="alert">{error} <a href="#">Case overview</a></p>:id&&current&&current.id===id?
    <CaseView key={id} value={current} configured={configured} notify={setNotice} update={c=>{if(route()===c.id)setCurrent(c)}}/>:
    <><div className="heading"><div><div className="eyebrow">CLINICAL WORKSPACE</div><h1>Case overview</h1></div><span className="today">{new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</span></div>
    <section className="hero"><div><span className="hero-label">VOICE DOCUMENTATION</span><h2>From dictation to draft.</h2><p>Capture a surgical note, review the findings, and approve your report in one workspace.</p><button className="light" onClick={()=>dialog.current?.showModal()}>＋ New surgical case</button></div><Signal/></section>
    <div className="columns"><section className="panel"><div className="panel-head"><h2>Your cases <em>{list.length}</em></h2>
      <select aria-label="Filter cases by status" value={filter} onChange={e=>setFilter(e.target.value)}>{['All cases','Recording','In review','Approved'].map(v=><option key={v}>{v}</option>)}</select></div>
      {shown.length?shown.map(c=><a key={c.id} className="row" href={'#case/'+c.id}><span className="rowname"><b>{c.title}</b><small>{c.demo?'Demo case · ':''}{new Date(c.created).toLocaleDateString()}</small></span><span className={'badge '+(c.approved?'green':'')}>{status(c)}</span></a>):
      <div className="empty"><b>{list.length?'No matching cases':'No cases yet'}</b><small>{list.length?'Choose another status.':'Create a surgical case to start your first note.'}</small></div>}</section>
      <section className="panel demo"><h2>Sample cases</h2><label>Choose a fictional dictation
        <select value={sampleId||samples[0]?.id||''} onChange={e=>setSampleId(e.target.value)}>
          {samples.map(sample=><option key={sample.id} value={sample.id}>{sample.title}</option>)}
        </select></label><button disabled={busy||!samples.length} className="link" onClick={()=>create(true)}>Open demo case →</button></section></div>
      {!configured&&<p className="config"><strong>Demo mode</strong> Add your Gemini API key to enable live transcription and structured reports.</p>}</>}</main>
    <dialog ref={dialog}><form className="flex flex-col gap-2" onSubmit={e=>{e.preventDefault();void create(false)}}><h2>New surgical case</h2><label>Case title<input required maxLength={100} value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Teaching case 01"/></label><p className="text-sm leading-6">Use a fictional or de-identified teaching case.</p><div className="mt-3 flex flex-wrap gap-3"><button type="button" onClick={()=>dialog.current?.close()}>Cancel</button><button className="primary" disabled={busy}>Create case</button></div></form></dialog>
    {notice&&<aside id="toast" role="status">{notice}</aside>}</>
}
createRoot(document.getElementById('root')!).render(<App/>)

