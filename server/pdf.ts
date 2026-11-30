import PDFDocument from 'pdfkit'
import { createRequire } from 'node:module'
import { existsSync } from 'node:fs'
import type { CaseDetail } from '../shared/clinical.ts'
import { fields, fieldNames } from '../shared/clinical.ts'
import { failure } from './providers.ts'

const require = createRequire(import.meta.url)
const devanagari = require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff')
const latin = require.resolve('@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-400-normal.woff')
const scripts = ['Devanagari', 'Bengali', 'Gujarati', 'Gurmukhi', 'Kannada', 'Malayalam', 'Tamil', 'Telugu', 'Oriya', 'Arabic'] as const
const patterns = scripts.map(name => ({ name, pattern: new RegExp('\\p{Script=' + name + '}', 'u') }))
const runs = new RegExp(scripts.map(s => '\\p{Script_Extensions=' + s + '}+').join('|') + '|[\\s\\S]', 'gu')

function fontFor(s: string) {
  const script = patterns.find(({ pattern }) => pattern.test(s))?.name
  if (!script) return latin
  if (script === 'Devanagari') return devanagari
  const system = '/usr/share/fonts/truetype/noto/NotoSans' + script + '-Regular.ttf'
  if (existsSync(system)) return system
  if (process.env.PDF_FONT_PATH && existsSync(process.env.PDF_FONT_PATH)) return process.env.PDF_FONT_PATH
  throw failure(422, 'Install a ' + script + ' font and set PDF_FONT_PATH to export this report.')
}

function paragraphs(doc: PDFKit.PDFDocument, value: string) {
  for (const line of value.split(/\r?\n/)) {
    const chunks: { font: string; text: string }[] = []
    for (const match of line.matchAll(runs)) {
      const font = fontFor(match[0])
      const last = chunks.at(-1)
      if (last?.font === font) last.text += match[0]
      else chunks.push({ font, text: match[0] })
    }
    if (!chunks.length) doc.moveDown(0.3)
    chunks.forEach((c, i) => doc.font(c.font).text(c.text, { continued: i < chunks.length - 1 }))
  }
}

export async function renderPdf(c: CaseDetail): Promise<Buffer> {
  const report = c.report
  if (!report) throw failure(409, 'Generate a draft before exporting a report.')

  const isApproved = Boolean(c.approved)

  const doc = new PDFDocument({
    size: 'A4',
    margin: 48,
    info: {
      Title: 'Clinote AI — ' + c.title,
      Author: 'Clinote AI Clinical Documentation System',
      Subject: 'Surgical Operative Casebook',
      Creator: 'Clinote AI (Gemini)',
    },
  })

  const chunks: Buffer[] = []
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', b => chunks.push(b))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })

  const left = doc.page.margins.left
  const pageWidth = doc.page.width - left - doc.page.margins.right
  const right = left + pageWidth
  const pageHeight = doc.page.height

  // ─── Shared helper: add page-level chrome (decorative border + footer) ───
  function drawPageChrome(pageNum: number) {
    doc.save()

    // Thin outer border frame — editorial feel
    doc.roundedRect(20, 20, doc.page.width - 40, pageHeight - 40, 4)
       .strokeColor('#E2DDD1').lineWidth(0.6).stroke()

    // Top-left corner accent
    doc.roundedRect(20, 20, 60, 4, 0).fill('#38358E')

    // Bottom footer bar
    doc.rect(20, pageHeight - 36, doc.page.width - 40, 1).fill('#E2DDD1')

    // Footer text: left = brand, right = page number
    doc.font('Helvetica').fontSize(7).fillColor('#9CA3AF')
       .text(
         'Clinote AI  ·  Confidential Clinical Document  ·  Powered by Google Gemini',
         24,
         pageHeight - 28,
         { width: (doc.page.width - 48) * 0.72, align: 'left' }
       )
    doc.font('Helvetica').fontSize(7).fillColor('#9CA3AF')
       .text(
         'Page ' + pageNum,
         doc.page.width - 80,
         pageHeight - 28,
         { width: 56, align: 'right' }
       )

    doc.restore()
  }

  // ─── DRAFT watermark (diagonal, page 1 only — applied before content) ───
  if (!isApproved) {
    doc.save()
    doc.rotate(-48, { origin: [doc.page.width / 2, pageHeight / 2] })
    doc.font('Helvetica-Bold').fontSize(68).fillColor('#38358E').opacity(0.04)
       .text('DRAFT', doc.page.width / 2 - 100, pageHeight / 2 - 40)
    doc.restore()
  }

  drawPageChrome(1)

  // ═══════════════════════════════════════════════════════════════════
  // 1. BRAND HEADER
  // ═══════════════════════════════════════════════════════════════════
  const logoX = left
  const logoY = 42
  const logoSize = 36

  // Logo badge — indigo rounded rect with waveform bars
  doc.save()
  doc.roundedRect(logoX, logoY, logoSize, logoSize, 8).fill('#38358E')
  doc.fillColor('#FFFFFF')
  // 5-bar waveform (varying heights, vertically centred)
  const barDefs = [
    { x: logoX + 7,    h: 10, y0: logoY + 13 },
    { x: logoX + 11.5, h: 18, y0: logoY + 9  },
    { x: logoX + 16,   h: 24, y0: logoY + 6  },
    { x: logoX + 20.5, h: 16, y0: logoY + 10 },
    { x: logoX + 25,   h: 10, y0: logoY + 13 },
  ]
  for (const b of barDefs) {
    doc.roundedRect(b.x, b.y0, 2.8, b.h, 1.4).fill('#FFFFFF')
  }
  doc.restore()

  // Brand name — large, bold, indigo
  doc.font('Helvetica-Bold').fontSize(22).fillColor('#1E1B4B')
     .text('Clinote AI', logoX + 46, logoY + 2)
  // Sub-tagline
  doc.font('Helvetica').fontSize(7).fillColor('#6366F1')
     .text('SURGICAL CASEBOOK  ·  STRUCTURED OPERATIVE RECORD', logoX + 47, logoY + 25)

  // Status badge — top right
  const badgeText = isApproved ? '✓  OFFICIALLY APPROVED' : '⟳  DRAFT FOR REVIEW'
  const badgeW = isApproved ? 134 : 118
  const badgeH = 22
  const badgeX = right - badgeW
  const badgeY = logoY + 5

  doc.save()
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 11)
     .fillAndStroke(isApproved ? '#DCFCE7' : '#FEF3C7', isApproved ? '#86EFAC' : '#FDE68A')
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor(isApproved ? '#166534' : '#92400E')
     .text(badgeText, badgeX, badgeY + 6.5, { width: badgeW, align: 'center' })
  doc.restore()

  // Divider rule below header
  doc.strokeColor('#C7C5F0').lineWidth(1.5).moveTo(left, 90).lineTo(right, 90).stroke()
  doc.strokeColor('#E2DDD1').lineWidth(0.5).moveTo(left, 92).lineTo(right, 92).stroke()

  // ═══════════════════════════════════════════════════════════════════
  // 2. CASE TITLE & METADATA CARD
  // ═══════════════════════════════════════════════════════════════════
  const cardY = 102
  const cardH = 86

  doc.save()
  // Card shadow layer
  doc.roundedRect(left + 2, cardY + 3, pageWidth, cardH, 8).fill('#ECEAE0')
  // Card face
  doc.roundedRect(left, cardY, pageWidth, cardH, 8).fillAndStroke('#FBF9F4', '#E2DDD1')
  // Left accent stripe
  doc.roundedRect(left, cardY, 5, cardH, 2.5).fill('#38358E')
  doc.restore()

  // Case title
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#1E293B')
     .text(c.title, left + 18, cardY + 14, { width: pageWidth - 32 })

  // 3-column metadata row
  const metaY = cardY + 50
  const colW3 = (pageWidth - 36) / 3

  const metaCols = [
    {
      label: 'CASE REFERENCE',
      value: c.id.slice(0, 12).toUpperCase(),
      valueFont: 'Courier',
      x: left + 18,
    },
    {
      label: isApproved ? 'APPROVED ON' : 'DOCUMENTED ON',
      value: new Date(c.approved || c.created).toLocaleDateString(undefined, {
        year: 'numeric', month: 'long', day: 'numeric',
      }),
      valueFont: 'Helvetica',
      x: left + 18 + colW3,
    },
    {
      label: 'SYNTHESIS ENGINE',
      value: 'Google Gemini  ·  Rev. ' + c.revision,
      valueFont: 'Helvetica',
      x: left + 18 + colW3 * 2,
    },
  ]

  for (const col of metaCols) {
    doc.font('Helvetica-Bold').fontSize(7).fillColor('#64748B').text(col.label, col.x, metaY)
    doc.font(col.valueFont).fontSize(9).fillColor(col.label === 'SYNTHESIS ENGINE' ? '#38358E' : '#0F172A')
       .text(col.value, col.x, metaY + 11, { width: colW3 - 8 })
  }

  doc.y = cardY + cardH + 20

  // ─── Page overflow helper ───────────────────────────────────────────
  let pageNum = 1
  function ensurePageSpace(needed: number) {
    if (doc.y + needed > pageHeight - doc.page.margins.bottom - 48) {
      doc.addPage()
      pageNum++
      drawPageChrome(pageNum)
      if (!isApproved) {
        doc.save()
        doc.rotate(-48, { origin: [doc.page.width / 2, pageHeight / 2] })
        doc.font('Helvetica-Bold').fontSize(68).fillColor('#38358E').opacity(0.04)
           .text('DRAFT', doc.page.width / 2 - 100, pageHeight / 2 - 40)
        doc.restore()
      }
      doc.y = doc.page.margins.top + 18
    }
  }

  // ═══════════════════════════════════════════════════════════════════
  // 3. SECTION HEADER helper
  // ═══════════════════════════════════════════════════════════════════
  function drawSectionPill(label: string, isSpecial: boolean, blockY: number) {
    const pillW = isSpecial ? 160 : 140
    doc.save()
    doc.roundedRect(left, blockY, pillW, 18, 4)
       .fill(isSpecial ? '#FEF3C7' : '#ECEBFA')
    doc.font('Helvetica-Bold').fontSize(7.5)
       .fillColor(isSpecial ? '#92400E' : '#38358E')
       .text(label, left + 9, blockY + 5)
    doc.restore()
  }

  // ═══════════════════════════════════════════════════════════════════
  // 4. STRUCTURED CLINICAL FIELDS
  // ═══════════════════════════════════════════════════════════════════
  for (const k of fieldNames) {
    const heading = fields[k].toUpperCase()
    const rawVal = [report[k]].flat().filter(Boolean)
    const body = rawVal.length ? rawVal.join('\n') : 'None documented'
    const isSpecial = k === 'missingInformation' || k === 'uncertainInformation'

    ensurePageSpace(64)

    const blockY = doc.y
    drawSectionPill(heading, isSpecial, blockY)
    doc.y = blockY + 24

    if (k === 'procedure') {
      doc.font('Helvetica-Bold').fontSize(12).fillColor('#0F172A')
      paragraphs(doc, body)
    } else if (rawVal.length > 0) {
      doc.font('Helvetica').fontSize(9.5)
      for (const item of rawVal) {
        ensurePageSpace(18)
        doc.fillColor('#38358E').text('•  ', { continued: true })
        doc.fillColor('#1F2937')
        paragraphs(doc, item)
      }
    } else {
      doc.font('Helvetica-Oblique').fontSize(9).fillColor('#94A3B8')
      paragraphs(doc, 'None documented')
    }

    doc.moveDown(0.65)
  }

  // ═══════════════════════════════════════════════════════════════════
  // 5. VERBATIM DICTATION TRANSCRIPT
  // ═══════════════════════════════════════════════════════════════════
  ensurePageSpace(110)
  doc.moveDown(0.4)

  const tsecY = doc.y
  drawSectionPill('VERBATIM DICTATION TRANSCRIPT — SOURCE GROUNDING', false, tsecY)
  doc.y = tsecY + 24

  // Transcript box with left accent bar
  const transcriptText = c.transcript || 'No audio transcript captured.'
  const transcriptLines = transcriptText.split(/\r?\n/).length
  const estimatedH = Math.min(180, Math.max(52, transcriptLines * 14 + 24))

  const tboxY = doc.y
  doc.save()
  // Box background
  doc.roundedRect(left, tboxY, pageWidth, estimatedH, 6).fillAndStroke('#F8F7F2', '#E2DDD1')
  // Left accent bar
  doc.roundedRect(left, tboxY, 4, estimatedH, 2).fill('#C7C5F0')
  doc.restore()

  doc.font('Helvetica-Oblique').fontSize(9).fillColor('#334155')
  doc.text(transcriptText, left + 14, tboxY + 10, { width: pageWidth - 24, lineGap: 2 })

  // Move past box
  if (doc.y < tboxY + estimatedH) {
    doc.y = tboxY + estimatedH
  }
  doc.moveDown(1.2)

  // ═══════════════════════════════════════════════════════════════════
  // 6. SIGNATURE & ATTESTATION BLOCK
  // ═══════════════════════════════════════════════════════════════════
  ensurePageSpace(130)
  doc.moveDown(0.3)

  const sigSectionY = doc.y

  // Double-rule separator
  doc.strokeColor('#C7C5F0').lineWidth(1.5).moveTo(left, sigSectionY).lineTo(right, sigSectionY).stroke()
  doc.strokeColor('#E2DDD1').lineWidth(0.5).moveTo(left, sigSectionY + 2.5).lineTo(right, sigSectionY + 2.5).stroke()

  const sigContentY = sigSectionY + 14
  const halfW = (pageWidth - 28) / 2

  // ── LEFT: Clinical Attestation ──
  doc.save()
  doc.roundedRect(left, sigContentY, halfW, 90, 6).fillAndStroke('#F8F7F2', '#E2DDD1')
  // Top accent bar
  doc.roundedRect(left, sigContentY, halfW, 4, 2).fill('#38358E')
  doc.restore()

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#38358E')
     .text('CLINICAL ATTESTATION', left + 10, sigContentY + 12)
  doc.font('Helvetica').fontSize(7.5).fillColor('#475569')
     .text(
       'This report was generated from authentic surgical dictation, processed via Google Gemini structured schema extraction, and grounded against the source audio transcript.',
       left + 10, sigContentY + 23,
       { width: halfW - 20, lineGap: 1.5 }
     )
  doc.font('Courier').fontSize(6.5).fillColor('#94A3B8')
     .text('ID: ' + c.id.slice(0, 20).toUpperCase() + ' · CLINOTE SECURE CASEBOOK', left + 10, sigContentY + 68)

  // ── RIGHT: Attending Surgeon Sign-off ──
  const sigRightX = left + halfW + 28
  const sigRightW = halfW

  doc.save()
  doc.roundedRect(sigRightX, sigContentY, sigRightW, 90, 6).fillAndStroke('#F8F7F2', '#E2DDD1')
  doc.roundedRect(sigRightX, sigContentY, sigRightW, 4, 2).fill(isApproved ? '#166534' : '#92400E')
  doc.restore()

  doc.font('Helvetica-Bold').fontSize(8).fillColor('#1E293B')
     .text('ATTENDING SURGEON SIGN-OFF', sigRightX + 10, sigContentY + 12)

  // Signature line
  const sigLineY = sigContentY + 48
  doc.strokeColor('#0F172A').lineWidth(0.8)
     .moveTo(sigRightX + 10, sigLineY).lineTo(sigRightX + sigRightW - 10, sigLineY).stroke()

  if (isApproved) {
    doc.font('Helvetica-BoldOblique').fontSize(12).fillColor('#15803D')
       .text('Electronically Approved & Signed', sigRightX + 10, sigLineY - 16, { width: sigRightW - 20 })
  }

  doc.font('Helvetica').fontSize(7).fillColor('#64748B')
     .text('Signature / Reviewing Physician Stamp', sigRightX + 10, sigLineY + 5)
  doc.font('Helvetica-Bold').fontSize(7.5).fillColor('#0F172A')
     .text(
       'Status: ' + (isApproved ? '✓ VERIFIED CLINICAL RECORD' : '⟳ PENDING REVIEW'),
       sigRightX + 10, sigLineY + 17
     )

  // ── Approval date stamp if approved ──
  if (isApproved) {
    const approvalDateStr = new Date(c.approved!).toLocaleDateString(undefined, {
      year: 'numeric', month: 'long', day: 'numeric',
    })
    doc.font('Helvetica').fontSize(7).fillColor('#64748B')
       .text('Approved: ' + approvalDateStr, sigRightX + 10, sigLineY + 30)
  }

  doc.end()
  return done
}
