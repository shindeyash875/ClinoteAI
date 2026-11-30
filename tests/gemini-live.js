import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {transcribe,structure} from '../server/providers.ts'
import {sampleTranscript} from '../shared/clinical.ts'

// A real, opt-in provider check using only the bundled fictional recording.
if(!process.env.GEMINI_API_KEY?.trim()){
  console.error('Set GEMINI_API_KEY for the live test.')
  process.exit(1)
}
let transcript=sampleTranscript
try{
  const wav=await readFile(new URL('../assets/sample.wav',import.meta.url))
  transcript=await transcribe(new File([wav],'sample.wav',{type:'audio/wav'}))
  assert.match(transcript,/excision/i,'Expected the dictated procedure in the transcript.')
  console.log('Live Gemini transcription passed.')
}catch(error){
  console.error(error.message)
  process.exitCode=1
  transcript=sampleTranscript
  console.log('Checking report generation with the known fictional transcript.')
}
try{
  const report=await structure(transcript)
  assert.match(report.procedure,/excision/i,'Expected the dictated procedure in the draft.')
  assert.equal(report.status,'pending_review')
  console.log('Live Gemini structured output passed.')
}catch(error){
  console.error(error.message)
  process.exitCode=1
}
