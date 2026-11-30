export const fields = {
  procedure: 'Procedure', observations: 'Observations', medications: 'Medications',
  complications: 'Complications', postoperativeInstructions: 'Postoperative instructions',
  missingInformation: 'Missing information', uncertainInformation: 'Uncertain information'
} as const
export type Field = keyof typeof fields
export const fieldNames = Object.keys(fields) as Field[]
export const clinicalFields = fieldNames.filter(key => key !== 'missingInformation' && key !== 'uncertainInformation')
export type Report = {procedure:string; status:'pending_review'|'approved'} & Record<Exclude<Field,'procedure'>,string[]>
export interface CaseSummary {
  id:string
  title:string
  created:string
  demo:boolean
  approved:string|null
  hasDraft:boolean
}
export interface CaseDetail extends CaseSummary {
  revision:number
  transcript:string
  generated:Report|null
  report:Report|null
  mime:string|null
  apiResponses?: {
    transcription?: unknown
    report?: unknown
  }
}
export const sampleTranscript = 'Fictional teaching case. Procedure: skin lesion excision. The specimen was sent for histology. No immediate complications were observed. Medication details were unclear.'
export const sampleReport: Report = {
  procedure: 'skin lesion excision', observations: ['The specimen was sent for histology.'],
  medications: [], complications: ['No immediate complications were observed.'],
  postoperativeInstructions: [], missingInformation: ['Medications', 'Postoperative instructions'],
  uncertainInformation: ['Medication details were unclear.'], status: 'pending_review'
}

