import express from 'express'
import type {ErrorRequestHandler,Request} from 'express'
import {Binary,ObjectId} from 'mongodb'
import {readFile} from 'node:fs/promises'
import {gzipSync,gunzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {database,publicCase} from './store.ts'
import type {StoredCase} from './store.ts'
import {fields} from '../shared/clinical.ts'
import {samples} from './samples.ts'
import {failure,structure,transcribe,validate} from './providers.ts'
import {renderPdf} from './pdf.ts'

const {client,cases}=database()
export {client}
export const app=express()
const configured=()=>Boolean(process.env.GEMINI_API_KEY?.trim())
const busy=new Set<string>()
const maxAudio=10*1024*1024
app.disable('x-powered-by')
app.use('/api',(req,res,next)=>{
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
  if(req.headers.origin && !['GET','HEAD'].includes(req.method) && new URL(req.headers.origin).host!==req.headers.host)
    throw failure(403,'Cross-origin request blocked.')
  next()
})
app.use(express.json({limit:'256kb'}))
app.get('/api/config',(_req,res)=>{res.json({configured:configured(),fields,samples:samples.map(({id,title})=>({id,title}))})})
app.get('/api/cases',async(_req,res)=>{
  const rows=await cases.find({},{projection:{title:1,created:1,demo:1,approved:1,hasDraft:1}}).sort({created:-1,_id:-1}).toArray()
  res.json(rows.map(({_id,...row})=>({id:_id,...row})))
})
app.post('/api/cases',async(req,res)=>{
  const demo=req.body?.demo===true
  const sample=demo?samples.find(s=>s.id===(req.body.sampleId??samples[0].id)):undefined
  if(demo && !sample)throw failure(400,'Choose an available sample case.')
  const title=typeof req.body?.title==='string'?req.body.title.trim():sample?.title??''
  if(!title||title.length>100)throw failure(400,'Enter a case title of 1–100 characters.')
  const doc:StoredCase={_id:new ObjectId().toHexString(),title,created:new Date().toISOString(),demo,revision:0,
    approved:null,transcript:sample?.transcript??'',generated:sample?.report??null,report:sample?.report??null,
    hasDraft:demo,mime:demo?'audio/wav':null}
  if(sample)doc.audio=new Binary(gzipSync(await readFile(new URL('../assets/'+sample.audio,import.meta.url))))
  await cases.insertOne(doc)
  res.status(201).json(publicCase(doc))
})
async function get(id:string,audio=false){
  const doc=await cases.findOne({_id:id},{projection:audio?{}:{audio:0}})
  if(!doc)throw failure(404,'Case not found.')
  return doc
}
app.get('/api/cases/:id',async(req,res)=>{res.json(publicCase(await get(req.params.id)))})
app.get('/api/cases/:id/audio',async(req,res)=>{
  const c=await get(req.params.id,true)
  if(!c.audio || !c.mime)throw failure(404,'No recording for this case.')
  res.type(c.mime).send(gunzipSync(c.audio.buffer))
})
app.get('/api/cases/:id/report.pdf',async(req,res)=>{
  const c=publicCase(await get(req.params.id))
  const bytes=await renderPdf(c)
  res.attachment('clinote-case-'+c.id+'.pdf').send(bytes)
})
async function uploaded(req:Request):Promise<File|null>{
  if(!req.is('multipart/form-data')){
    if(Number(req.headers['content-length'])>0 || req.headers['transfer-encoding'])
      throw failure(415,'Send audio as multipart form data, or send an empty request to retry the saved source.')
    return null
  }
  let form:FormData
  try{form=await new Response(new Uint8Array(req.body),{headers:{'content-type':req.headers['content-type']!}}).formData()}
  catch{throw failure(400,'Invalid multipart upload.')}
  const file=form.get('audio')
  if(!(file instanceof File)||!file.size)throw failure(400,'Choose an audio file.')
  if(file.size>=maxAudio)throw failure(413,'Choose a file smaller than 10 MB.')
  if(!/^(audio\/(webm|ogg|opus|mpeg|mp3|mp4|m4a|x-m4a|aac|wav|x-wav|wave|flac|x-flac|aiff|x-aiff)|video\/(webm|mp4))(;|$)/i.test(file.type))
    throw failure(415,'Choose a supported audio recording.')
  return file
}
app.post('/api/cases/:id/notes/process',express.raw({type:'multipart/form-data',limit:maxAudio+65536}),async(req,res)=>{
  const id=req.params.id
  if(!configured())throw failure(503,'Set GEMINI_API_KEY and restart Clinote to process audio.')
  if(busy.has(id))throw failure(409,'This case is processing.')
  busy.add(id)
  try{
    const c=await get(id,true)
    if(c.hasDraft)throw failure(409,'This case already has a draft.')
    let revision=c.revision
    async function checkpoint(values:Partial<Omit<StoredCase,'_id'>>){
      const result=await cases.updateOne({_id:id,revision,hasDraft:false},{$set:values,$inc:{revision:1}})
      if(!result.modifiedCount)throw failure(409,'Case changed. Reload before retrying.')
      revision++
    }
    let transcript=c.transcript
    let file=await uploaded(req)
    const apiResponses=file?{}:{...c.apiResponses}
    if(file){
      await checkpoint({mime:file.type,audio:new Binary(gzipSync(Buffer.from(await file.arrayBuffer()))),transcript:'',apiResponses:{}})
      transcript=''
    }
    if(!transcript){
      if(!file && c.audio && c.mime){
        const ext=c.mime.split(';')[0].split('/')[1].replace('x-','')
        file=new File([new Uint8Array(gunzipSync(c.audio.buffer))],'dictation.'+ext,{type:c.mime})
      }
      if(!file)throw failure(400,'Record or upload audio first.')
      transcript=await transcribe(file,async response=>{
        apiResponses.transcription=response
        await checkpoint({apiResponses:{...apiResponses}})
      })
      await checkpoint({transcript})
    }
    const draft=await structure(transcript,async response=>{
      apiResponses.report=response
      await checkpoint({apiResponses:{...apiResponses}})
    })
    await checkpoint({generated:draft,report:draft,hasDraft:true})
    res.json(publicCase(await get(id)))
  }finally{busy.delete(id)}
})
async function review(id:string,body:{revision?:unknown;report?:unknown}|undefined,approve:boolean){
  if(!body||typeof body.revision!=='number'||!Number.isInteger(body.revision))throw failure(400,'A case revision is required.')
  const report=validate(body.report)
  if(approve)report.status='approved'
  const saved=await cases.findOneAndUpdate({_id:id,approved:null,hasDraft:true,revision:body.revision},
    {$set:{report,approved:approve?new Date().toISOString():null},$inc:{revision:1}},{returnDocument:'after',projection:{audio:0}})
  if(!saved){await get(id);throw failure(409,'Case changed or is locked. Reload before saving.')}
  return publicCase(saved)
}
app.put('/api/cases/:id/report',async(req,res)=>{res.json(await review(req.params.id,req.body,false))})
app.post('/api/cases/:id/approve',async(req,res)=>{res.json(await review(req.params.id,req.body,true))})
app.use('/api',(_req,res)=>{res.status(404).json({error:'Resource not found.'})})
app.use(express.static(resolve('dist')))
const errors:ErrorRequestHandler=(err,_req,res,_next)=>{
  const status=typeof err.status==='number'?err.status:500
  res.status(status).json({error:status===500?'Unable to complete the request.':err.type==='entity.too.large'?'Upload is too large.':err.message})
}
app.use(errors)
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  await client.connect()
  const server=app.listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Clinote is listening on port '+(process.env.PORT||3000)))
  const stop=()=>server.close(()=>{void client.close()})
  process.once('SIGTERM',stop);process.once('SIGINT',stop)
}

