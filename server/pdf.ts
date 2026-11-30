import PDFDocument from 'pdfkit'
import {createRequire} from 'node:module'
import {existsSync} from 'node:fs'
import type {CaseDetail} from '../shared/clinical.ts'
import {fields, fieldNames} from '../shared/clinical.ts'
import {failure} from './providers.ts'

const require=createRequire(import.meta.url)
const devanagari=require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff')
const latin=require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-400-normal.woff')
const scripts=['Devanagari','Bengali','Gujarati','Gurmukhi','Kannada','Malayalam','Tamil','Telugu','Oriya','Arabic'] as const
const patterns=scripts.map(name=>({name,pattern:new RegExp('\\p{Script='+name+'}','u')}))
const runs=new RegExp(scripts.map(s=>'\\p{Script_Extensions='+s+'}+').join('|')+'|[\\s\\S]','gu')
function fontFor(s:string){
  const script=patterns.find(({pattern})=>pattern.test(s))?.name
  if(!script)return latin
  if(script==='Devanagari')return devanagari
  const system='/usr/share/fonts/truetype/noto/NotoSans'+script+'-Regular.ttf'
  if(existsSync(system))return system
  if(process.env.PDF_FONT_PATH && existsSync(process.env.PDF_FONT_PATH))return process.env.PDF_FONT_PATH
  throw failure(422,'Install a '+script+' font and set PDF_FONT_PATH to export this report.')
}
function paragraphs(doc:PDFKit.PDFDocument, value:string){
  for(const line of value.split(/\r?\n/)){
    const chunks:{font:string;text:string}[]=[]
    for(const match of line.matchAll(runs)){
      const font=fontFor(match[0])
      const last=chunks.at(-1)
      if(last?.font===font)last.text+=match[0]
      else chunks.push({font,text:match[0]})
    }
    if(!chunks.length)doc.moveDown()
    chunks.forEach((c,i)=>doc.font(c.font).text(c.text,{continued:i<chunks.length-1}))
  }
}
export async function renderPdf(c:CaseDetail):Promise<Buffer>{
  const report=c.report
  if(!report)throw failure(409,'Generate a draft before exporting a report.')
  const doc=new PDFDocument({size:'A4',margin:48,info:{Title:'Clinote - '+c.title}})
  const chunks:Buffer[]=[]
  const done=new Promise<Buffer>((resolve,reject)=>{
    doc.on('data',b=>chunks.push(b));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject)
  })
  doc.font('Helvetica-Bold').fontSize(19).fillColor('#166357').text('Clinote | Surgical report')
  doc.moveDown(0.5).fillColor('#172d30').fontSize(16)
  paragraphs(doc,c.title)
  doc.font('Helvetica').fontSize(10).text((c.demo?'Fictional demo | ':'')+(c.approved?'Approved':'Pending review')+' | Case '+c.id)
  doc.text((c.approved?'Approved ':'Created ')+(c.approved||c.created))
  for(const [heading,body] of [...fieldNames.map(k=>[fields[k],[report[k]].flat().join('\n')||'Not documented']),['Raw transcript',c.transcript]]){
    doc.moveDown()
    if(doc.y>doc.page.height-doc.page.margins.bottom-45)doc.addPage()
    doc.font('Helvetica-Bold').fontSize(11).text(heading)
    doc.fontSize(10);paragraphs(doc,body)
  }
  doc.end()
  return done
}

