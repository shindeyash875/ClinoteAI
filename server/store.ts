import { MongoClient, Binary } from 'mongodb'
import type { CaseDetail } from '../shared/clinical.ts'

export type StoredCase = Omit<CaseDetail,'id'> & {_id:string; audio?:Binary}
export function database() {
  const client = new MongoClient(process.env.DATABASE_URL || 'mongodb://127.0.0.1:27017/clinote', { serverSelectionTimeoutMS:10000 })
  const cases = client.db().collection<StoredCase>('cases')
  return {client,cases}
}
export function publicCase(doc: StoredCase): CaseDetail {
  const {_id, audio, ...fields} = doc
  return {id:_id, ...fields}
}
