import {DatabaseSync} from 'node:sqlite'
import {Binary} from 'mongodb'
import {resolve} from 'node:path'
import {database} from './store.ts'
import type {StoredCase} from './store.ts'
import type {Report} from '../shared/clinical.ts'

const path=resolve(process.argv[2]||'data/clinote.sqlite')
const source=new DatabaseSync(path,{readOnly:true})
const {client,cases}=database()
let inserted=0,skipped=0
try{
  await client.connect()
  for(const row of source.prepare('SELECT * FROM cases ORDER BY id').iterate()){
    const parse=(value:unknown):Report|null=>typeof value==='string'?JSON.parse(value):null
    const report=parse(row.report)
    const doc:StoredCase={
      _id:String(row.id),title:String(row.title),created:String(row.created),demo:Boolean(row.demo),
      revision:Number(row.revision),transcript:String(row.transcript??''),generated:parse(row.generated),
      report,hasDraft:Boolean(report),approved:typeof row.approved==='string'?row.approved:null,
      mime:typeof row.mime==='string'?row.mime:null
    }
    if(row.audio instanceof Uint8Array)doc.audio=new Binary(row.audio)
    const result=await cases.updateOne({_id:doc._id},{$setOnInsert:doc},{upsert:true})
    if(result.upsertedCount)inserted++;else skipped++
  }
  console.log('Imported '+inserted+' cases. Skipped '+skipped+' previously imported IDs.')
}finally{source.close();await client.close()}

