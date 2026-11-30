import {BSON,Collection,MongoClient} from 'mongodb'
import {existsSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {mock} from 'node:test'

const dir=process.env.CLINOTE_TEST_DIR
if(!dir)throw new Error('An isolated fixture directory is required.')
const pathFor=id=>join(dir,id+'.bson')
function read(query){
  const path=pathFor(query._id)
  if(!existsSync(path))return null
  const doc=BSON.deserialize(readFileSync(path))
  return Object.entries(query).every(([key,value])=>doc[key]===value)?doc:null
}
function project(doc,options){
  const projection=options?.projection
  if(!doc || !projection || !Object.keys(projection).length)return doc
  if(Object.values(projection).includes(1)){
    return Object.fromEntries(Object.entries(doc).filter(([key])=>key==='_id'||projection[key]))
  }
  for(const key of Object.keys(projection))delete doc[key]
  return doc
}
function save(doc){writeFileSync(pathFor(doc._id),BSON.serialize(doc))}
function update(query,changes){
  const doc=read(query)
  if(!doc)return null
  Object.assign(doc,changes.$set)
  for(const [key,increment] of Object.entries(changes.$inc??{}))doc[key]+=increment
  save(doc)
  return doc
}
MongoClient.prototype.connect = async function(){return this}
Collection.prototype.insertOne = async doc=>{save(doc);return {insertedId:doc._id}}
Collection.prototype.findOne = async(query,options)=>project(read(query),options)
Collection.prototype.updateOne = async(query,changes)=>({modifiedCount:update(query,changes)?1:0})
Collection.prototype.findOneAndUpdate = async(query,changes,options)=>project(update(query,changes),options)
Collection.prototype.find = (_query,options)=>({
  sort:()=>({toArray:async()=>readdirSync(dir).filter(name=>name.endsWith('.bson'))
    .map(name=>project(BSON.deserialize(readFileSync(join(dir,name))),options))
    .sort((a,b)=>b.created.localeCompare(a.created)||b._id.localeCompare(a._id))})
})
try {
  mock.method(MongoClient.prototype,'connect',MongoClient.prototype.connect)
  mock.method(Collection.prototype,'insertOne',Collection.prototype.insertOne)
  mock.method(Collection.prototype,'findOne',Collection.prototype.findOne)
  mock.method(Collection.prototype,'updateOne',Collection.prototype.updateOne)
  mock.method(Collection.prototype,'findOneAndUpdate',Collection.prototype.findOneAndUpdate)
  mock.method(Collection.prototype,'find',Collection.prototype.find)
} catch {}
