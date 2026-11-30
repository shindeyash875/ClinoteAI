import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {sampleReport,sampleTranscript} from '../shared/clinical.ts'
import {reportInstruction,transcribe,structure,validate} from '../server/providers.ts'

test('Gemini transcribes the supplied audio before structuring its transcript',async t=>{
  const sample=await readFile(new URL('../assets/sample.wav',import.meta.url))
  assert.equal(sample.subarray(0,4).toString(),'RIFF')
  const audio=new File([sample],'sample.wav',{type:'audio/wav'})
  let observations=sampleReport.observations
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    calls.push(url)
    assert.equal(new URL(url).hostname,'generativelanguage.googleapis.com')
    const body=JSON.parse(opts.body)
    const audioPart=body.contents[0].parts[0].inlineData
    if(audioPart){
      assert.equal(audioPart.mimeType,'audio/wav')
      assert.deepEqual(Buffer.from(audioPart.data,'base64'),sample)
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({transcript:sampleTranscript})}]}}]})
    }
    assert.equal(body.contents[0].parts[0].text,sampleTranscript)
    assert.equal(body.generationConfig.responseMimeType,'application/json')
    assert.deepEqual(body.generationConfig.responseJsonSchema.required,[
      'procedure','observations','medications','complications','postoperativeInstructions','missingInformation','uncertainInformation'
    ])
    assert.equal(body.generationConfig.responseJsonSchema.additionalProperties,false)
    assert.match(body.systemInstruction.parts[0].text,/each separate fact in its own array item/)
    assert.equal(body.systemInstruction.parts[0].text,reportInstruction)
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({...sampleReport,observations})}]}}]})
  })
  const transcript=await transcribe(audio)
  assert.equal(transcript,sampleTranscript)
  assert.deepEqual(await structure(transcript),sampleReport)
  observations=['A detail absent from the dictation']
  await assert.rejects(structure(transcript),{status:422})
  assert.equal(calls.length,3)
})
test('browser MIME types are normalized and silent or incomplete responses cannot create transcripts',async t=>{
  let mimeType,reply
  t.mock.method(globalThis,'fetch',async(_url,opts)=>{
    mimeType=JSON.parse(opts.body).contents[0].parts[0].inlineData.mimeType
    return Response.json({candidates:[reply]})
  })
  for(const [source,expected] of [['audio/webm;codecs=opus','audio/webm'],['audio/mp4;codecs=mp4a.40.2','audio/m4a'],['audio/ogg;codecs=opus','audio/ogg']]){
    reply={finishReason:'STOP',content:{parts:[{text:'{"transcript":""}'}]}}
    await assert.rejects(transcribe(new File(['sample'],'clip',{type:source})),{status:422})
    assert.equal(mimeType,expected)
  }
  reply={finishReason:'MAX_TOKENS',content:{parts:[{text:'{"transcript":"partial"}'}]}}
  await assert.rejects(transcribe(new File(['sample'],'clip.wav',{type:'audio/wav'})),{status:502})
})
test('review validation rejects malformed fields and records missing information',()=>{
  assert.throws(()=>validate({...sampleReport,observations:'bad type'}),{status:422})
  assert.deepEqual(validate({...sampleReport,missingInformation:[]}).missingInformation,['Medications','Postoperative instructions'])
})
test('model names accept the Google models prefix and 404 identifies the requested model',async t=>{
  const previous=process.env.GEMINI_MODEL
  t.after(()=>{
    if(previous===undefined)delete process.env.GEMINI_MODEL
    else process.env.GEMINI_MODEL=previous
  })
  process.env.GEMINI_MODEL='models/gemini-3.5-flash-lite'
  const recorded=[]
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent')
    return Response.json({error:{message:'Model unavailable'}},{status:404})
  })
  await assert.rejects(structure(sampleTranscript,async response=>{recorded.push(response)}),error=>{
    assert.equal(error.status,502)
    assert.match(error.message,/could not access model "gemini-3.5-flash-lite"/)
    assert.match(error.message,/GEMINI_MODEL/)
    return true
  })
  assert.deepEqual(recorded,[{httpStatus:404,error:{error:{message:'Model unavailable'}}}])
})

