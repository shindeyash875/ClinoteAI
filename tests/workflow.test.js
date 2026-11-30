import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import http from 'node:http'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import {mkdtemp,rm,readFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {sampleTranscript} from '../shared/clinical.ts'
import {samples} from '../server/samples.ts'
import {validate} from '../server/providers.ts'
import {MongoClient} from 'mongodb'
const request=(method,body)=>({method,headers:{'content-type':'application/json'},body:JSON.stringify(body)})
async function workspace(t,live=false,providerEnv={}){
  const dir=await mkdtemp(join(tmpdir(),'clinote-test-'))
  const mongoUrl=new URL(process.env.TEST_DATABASE_URL||'mongodb://127.0.0.1:27017')
  mongoUrl.pathname='/clinote_test_'+randomUUID().replaceAll('-','')
  const databaseUrl=mongoUrl.toString()
  const fixture=process.env.CLINOTE_TEST_STORE==='fixture'
  let child
  async function stop(){
    if(!child||child.exitCode!==null||child.signalCode)return
    const ended=once(child,'exit')
    child.kill();await ended
  }
  t.after(async()=>{
    await stop()
    const client=new MongoClient(databaseUrl,{serverSelectionTimeoutMS:3000})
    try{if(!fixture)await client.db().dropDatabase()}finally{await client.close();await rm(dir,{recursive:true,force:true})}
  })
  async function start(){
    const socketPath=process.platform==='win32'?'//./pipe/clinote-'+randomUUID():join(dir,'server.sock')
    child=spawn(process.execPath,[...(fixture?['--import','./tests/collection.fixture.js']:[]),...(live?['--import','./tests/providers.fixture.js']:[]),'--input-type=module','-e',
      "import {app,client} from './server/index.ts';await client.connect();app.listen(process.env.TEST_SOCKET,()=>console.log('ready'))"],{
      env:{...process.env,...providerEnv,CLINOTE_TEST_DIR:dir,TEST_SOCKET:socketPath,DATABASE_URL:databaseUrl,GEMINI_API_KEY:live?'test':''},stdio:['ignore','pipe','inherit']
    })
    await Promise.race([once(child.stdout,'data',{signal:AbortSignal.timeout(60000)}),
      once(child,'exit').then(([code])=>{throw Error('Test API exited during startup (code '+code+').')})])
    return async(path,opts)=>{
      const input=new Request('http://localhost'+path,opts)
      const bytes=input.body?Buffer.from(await input.arrayBuffer()):null
      return new Promise((resolve,reject)=>{
        const req=http.request({socketPath,path,method:input.method,headers:Object.fromEntries(input.headers),agent:false},res=>{
          const parts=[]
          res.on('data',chunk=>parts.push(chunk))
          res.on('end',()=>resolve(new Response(Buffer.concat(parts),{status:res.statusCode,headers:res.headers})))
          res.on('error',reject)
        })
        req.on('error',reject)
        req.end(bytes)
      })
    }
  }
  return {get:await start(),restart:async()=>{await stop();return start()}}
}
test('offline demo saves edits, rejects stale updates, locks approval and persists after restart',async t=>{
  const w=await workspace(t)
  assert.match(await (await w.get('/')).text(),/Clinote/)
  assert.equal((await (await w.get('/api/config')).json()).configured,false)
  const make=await w.get('/api/cases',request('POST',{title:'Teaching case',demo:true}))
  assert.equal(make.status,201)
  const c=await make.json(), path='/api/cases/'+c.id
  assert.equal(c.transcript,sampleTranscript)
  assert.equal((await (await w.get(path+'/audio')).arrayBuffer()).byteLength,(await readFile('assets/sample.wav')).length)
  const body={revision:c.revision,report:{...c.report,procedure:'Edited procedure'}}
  const saved=await (await w.get(path+'/report',request('PUT',body))).json()
  assert.equal(saved.generated.procedure,c.report.procedure)
  assert.equal(saved.report.procedure,body.report.procedure)
  assert.equal((await w.get(path+'/report',request('PUT',body))).status,409)
  const approved=await (await w.get(path+'/approve',request('POST',{...body,revision:saved.revision}))).json()
  const pdf=await w.get(path+'/report.pdf')
  assert.equal(pdf.status,200)
  assert.match(pdf.headers.get('content-type'),/application\/pdf/)
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,5).toString(),'%PDF-')
  assert.ok(approved.approved)
  assert.equal(approved.report.status,'approved')
  assert.equal((await w.get(path+'/report',request('PUT',{...body,revision:approved.revision}))).status,409)
  const again=await w.restart()
  assert.equal((await (await again(path)).json()).approved,approved.approved)
  const blank=await (await again('/api/cases',request('POST',{title:'Short dictation'}))).json()
  assert.equal((await again('/api/cases/'+blank.id+'/notes/process',{method:'POST'})).status,503)
})
test('live flow retains source on invalid output and retries from transcript',async t=>{
  const {get}=await workspace(t,true)
  const c=await (await get('/api/cases',request('POST',{title:'Synthetic case'}))).json()
  const path='/api/cases/'+c.id
  const audio=await readFile('assets/sample.wav')
  const form=new FormData();form.set('audio',new Blob([audio],{type:'audio/wav'}),'test.wav')
  assert.equal((await get(path+'/notes/process',{method:'POST',body:form})).status,422)
  const partial=await (await get(path)).json()
  assert.equal(partial.transcript,sampleTranscript)
  assert.equal(partial.report,null)
  assert.equal(JSON.parse(partial.apiResponses.transcription.candidates[0].content.parts[0].text).transcript,sampleTranscript)
  assert.equal(JSON.parse(partial.apiResponses.report.candidates[0].content.parts[0].text).observations[0],'Invented detail')
  assert.deepEqual(Buffer.from(await (await get(path+'/audio')).arrayBuffer()),audio)
  const badRetry=await get(path+'/notes/process',request('POST',{audio:'wrong upload format'}))
  assert.equal(badRetry.status,415)
  assert.equal((await (await get(path)).json()).revision,partial.revision)
  const retry=await get(path+'/notes/process',{method:'POST'})
  assert.equal(retry.status,200)
  const draft=await retry.json()
  assert.equal(draft.report.status,'pending_review')
  assert.equal(JSON.parse(draft.apiResponses.report.candidates[0].content.parts[0].text).observations[0],draft.report.observations[0])
  assert.ok(draft.report.missingInformation.includes('Medications'))
  assert.equal((await get(path+'/notes/process',{method:'POST'})).status,409)
})

test('every catalog case opens with its matching recording, source, validated draft and PDF',async t=>{
  const {get}=await workspace(t)
  const config=await (await get('/api/config')).json()
  assert.deepEqual(config.samples,samples.map(({id,title})=>({id,title})))
  assert.ok(config.samples.length>=3)
  const ids=[]
  for(const sample of samples){
    const response=await get('/api/cases',request('POST',{demo:true,sampleId:sample.id}))
    assert.equal(response.status,201)
    const c=await response.json()
    ids.push(c.id)
    assert.equal(c.title,sample.title)
    assert.equal(c.transcript,sample.transcript)
    assert.deepEqual(c.generated,validate(sample.report,c.transcript))
    assert.deepEqual(c.report,c.generated)
    const base='/api/cases/'+c.id
    const clip=await get(base+'/audio')
    assert.match(clip.headers.get('content-type'),/audio\/wav/)
    assert.deepEqual(Buffer.from(await clip.arrayBuffer()),await readFile('assets/'+sample.audio))
    const pdf=await get(base+'/report.pdf')
    assert.equal(pdf.status,200)
    assert.match(pdf.headers.get('content-disposition'),new RegExp(c.id+'\\.pdf'))
  }
  const list=await (await get('/api/cases')).json()
  assert.deepEqual(list.map(c=>c.id).sort(),ids.sort())
  assert.ok(list.every(c=>c.demo && c.hasDraft && !('audio' in c)))
  assert.equal((await get('/api/cases',request('POST',{demo:true,sampleId:'missing'}))).status,400)
})

test('invalid cases, uploads, empty retries and premature exports return actionable errors',async t=>{
  const {get}=await workspace(t,true)
  for(const title of ['  ','x'.repeat(101)]){
    assert.equal((await get('/api/cases',request('POST',{title}))).status,400)
  }
  assert.equal((await get('/api/cases/missing')).status,404)
  const c=await (await get('/api/cases',request('POST',{title:'Blank case'}))).json()
  const base='/api/cases/'+c.id
  assert.equal((await get(base+'/report.pdf')).status,409)
  assert.equal((await get(base+'/audio')).status,404)
  assert.equal((await get(base+'/notes/process',{method:'POST'})).status,400)
  const form=new FormData()
  form.set('audio',new Blob(['example'],{type:'text/plain'}),'example.txt')
  assert.equal((await get(base+'/notes/process',{method:'POST',body:form})).status,415)
  const unchanged=await (await get(base)).json()
  assert.equal(unchanged.revision,0)
  assert.equal(unchanged.report,null)
})

test('a transcription error is saved with its audio and retry uses the saved recording',async t=>{
  const {get}=await workspace(t,true,{CLINOTE_TEST_QUOTA:'1'})
  const c=await (await get('/api/cases',request('POST',{title:'Quota recovery'}))).json()
  const base='/api/cases/'+c.id
  const form=new FormData()
  form.set('audio',new Blob([await readFile('assets/sample.wav')],{type:'audio/wav'}),'sample.wav')
  const failed=await get(base+'/notes/process',{method:'POST',body:form})
  assert.equal(failed.status,502)
  assert.match((await failed.json()).error,/quota/)
  const saved=await (await get(base)).json()
  assert.equal(saved.apiResponses.transcription.httpStatus,429)
  assert.equal(saved.transcript,'')
  assert.equal(saved.report,null)
  assert.equal((await get(base+'/audio')).status,200)
  // The report fixture rejects its first draft after a successful transcription.
  assert.equal((await get(base+'/notes/process',{method:'POST'})).status,422)
  const retry=await get(base+'/notes/process',{method:'POST'})
  assert.equal(retry.status,200)
  const final=await retry.json()
  assert.equal(final.transcript,sampleTranscript)
  assert.deepEqual(final.report,final.generated)
})

