import {fields, clinicalFields, sampleReport, sampleTranscript} from '../shared/clinical.ts'
import type {Report} from '../shared/clinical.ts'

function teachingCase(id:string, title:string, procedure:string, observations:string[], complications:string[], postoperativeInstructions:string[], uncertainInformation:string[]) {
  const report:Report = {procedure, observations, medications:[], complications, postoperativeInstructions,
    missingInformation:[], uncertainInformation, status:'pending_review'}
  report.missingInformation=clinicalFields.filter(key=>!report[key].length).map(key=>fields[key])
  const transcript=['Fictional teaching case.', 'Procedure: '+procedure+'.', ...observations,
    ...complications, ...postoperativeInstructions, ...uncertainInformation].join(' ')
  return {id,title,transcript,report,audio:id+'.wav'}
}

export const samples=[
  {id:'skin-lesion',title:'Skin lesion excision',transcript:sampleTranscript,report:sampleReport,audio:'sample.wav'},
  teachingCase('suture-removal','Suture removal','suture removal',
    ['Three sutures were removed from the left forearm.','The wound edges remained together.'],
    ['No bleeding was seen.'],[],[]),
  teachingCase('wound-review','Wound review','postoperative wound review',
    ['The dressing was dry.'],[],['A clinic review was documented for Friday.'],
    ['The date of the original procedure was unclear.']),
  teachingCase('drain-removal','Drain removal','drain removal',
    ['The drain tip was intact.'],['No immediate complications were observed.'],[],
    ['The last recorded drain volume was unclear.'])
]
