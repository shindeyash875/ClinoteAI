import {sampleReport,sampleTranscript} from '../shared/clinical.ts'
let calls=0
let audioCalls=0
globalThis.fetch=async(url,opts)=>{
  if (url.includes('generativelanguage')){
    const part=JSON.parse(opts.body).contents[0].parts[0]
    if(part.inlineData?.data){
      if(process.env.CLINOTE_TEST_QUOTA==='1' && ++audioCalls===1)
        return Response.json({error:{message:'Test quota exhausted'}},{status:429})
      return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({transcript:sampleTranscript})}]}}]})
    }
    const report={...sampleReport}
    if(++calls===1)report.observations=['Invented detail']
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(report)}]}}]})
  }
  throw Error('Unexpected service')
}
