type Citation = { quote: string; segmentId: string };
type Field = { key: string; value: string | boolean | null; citations: Citation[] };
type Segment = { id: string; seq: number; text: string; startMs: number | null; endMs: number | null };
type Case = { id: string; title: string; createdAt: string; state: string; mode: "live" | "demo"; currentRevision: number | null; captureContext: "postoperative" | "intraoperative" };

export type ReviewExportData = {
  case: Case;
  revision: number;
  status: "draft" | "approved";
  flags: { code: string; fieldKey: string }[];
  fields: Field[];
  segments: Segment[];
  additionalObservations?: { segmentId: string; quote: string; startChar: number }[];
};

function formatMs(ms: number | null): string {
  if (ms === null) return "Timing unmapped";
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function canExport(review: ReviewExportData): boolean {
  if (review.status === "approved") return true;
  window.alert("Approve this revision before exporting it.");
  return false;
}

export function exportNoteAsPdf(review: ReviewExportData) {
  if (!canExport(review)) return;
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    alert("Please allow popups to open the printable PDF view.");
    return;
  }

  const segmentsMap = new Map(review.segments.map((s) => [s.id, s]));
  const dateStr = new Date(review.case.createdAt).toLocaleString();

  const fieldsHtml = review.fields
    .map((field) => {
      const val =
        field.value === null
          ? "Not documented"
          : typeof field.value === "boolean"
          ? field.value
            ? "Yes"
            : "No"
          : String(field.value);

      const citationsHtml = field.citations
        .map((c) => {
          const seg = segmentsMap.get(c.segmentId);
          return `<div style="font-size: 11px; color: #0d9488; margin-top: 2px;">• Verbatim: “${escapeHtml(c.quote)}” (at ${formatMs(
            seg?.startMs ?? null
          )})</div>`;
        })
        .join("");

      return `
      <div style="margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px solid #e2e8f0;">
        <div style="font-size: 11px; text-transform: uppercase; font-weight: 700; color: #64748b; letter-spacing: 0.05em;">
          ${escapeHtml(field.key.replaceAll("_", " "))}
        </div>
        <div style="font-size: 14px; font-weight: 600; color: #0f172a; margin-top: 2px;">
          ${escapeHtml(val)}
        </div>
        ${citationsHtml}
      </div>
    `;
    })
    .join("");

  const observationsHtml = (review.additionalObservations ?? [])
    .map((obs) => {
      const seg = segmentsMap.get(obs.segmentId);
      return `<li style="margin-bottom: 6px;">“${escapeHtml(obs.quote)}” <span style="color: #0d9488; font-size: 11px;">(${formatMs(
        seg?.startMs ?? null
      )})</span></li>`;
    })
    .join("");

  printWindow.opener = null;
  printWindow.document.write(`
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>CliNote AI Operative Note - Case ${escapeHtml(review.case.id.slice(0, 8))}</title>
        <style>
          @page { size: A4; margin: 20mm; }
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            color: #0f172a;
            line-height: 1.5;
            background: #fff;
            margin: 0;
            padding: 20px;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0d9488;
            padding-bottom: 16px;
            margin-bottom: 24px;
          }
          .brand {
            font-size: 20px;
            font-weight: 800;
            color: #0f172a;
            letter-spacing: -0.02em;
          }
          .brand span { color: #0d9488; }
          .badge {
            display: inline-block;
            background: #f0fdfa;
            color: #0f766e;
            border: 1px solid #99f6e4;
            padding: 4px 10px;
            border-radius: 9999px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .meta-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 12px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 12px 16px;
            margin-bottom: 24px;
            font-size: 12px;
          }
          .section-title {
            font-size: 14px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            color: #0f172a;
            border-bottom: 1px solid #cbd5e1;
            padding-bottom: 6px;
            margin-bottom: 14px;
          }
          .signature-box {
            margin-top: 40px;
            border-top: 1px dashed #cbd5e1;
            padding-top: 16px;
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            color: #475569;
          }
          @media print {
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 16px; text-align: right;">
          <button onclick="window.print()" style="background: #0d9488; color: #fff; font-weight: 700; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer;">
            Print / Save as PDF
          </button>
        </div>

        <div class="header">
          <div>
            <div class="brand">CliNote <span>AI</span></div>
            <div style="font-size: 12px; color: #64748b; margin-top: 2px;">Clinical & Surgical Voice Grounding & Documentation System</div>
          </div>
          <div>
            <span class="badge">
              ${review.status === "approved" ? "Verified Operative Note" : "Gemini AI Draft Note"}
            </span>
          </div>
        </div>

        <div class="meta-grid">
          <div><strong>Case:</strong> ${escapeHtml(review.case.title)}</div>
          <div><strong>Case ID:</strong> ${escapeHtml(review.case.id)}</div>
          <div><strong>Revision:</strong> ${review.revision} (${review.status.toUpperCase()})</div>
          <div><strong>Capture Phase:</strong> ${escapeHtml(review.case.captureContext)}</div>
          <div><strong>Created:</strong> ${escapeHtml(dateStr)}</div>
          <div><strong>Source Clips:</strong> ${review.segments.length} verified excerpts</div>
        </div>

        <div class="section-title">Clinical Operative Summary</div>
        ${fieldsHtml}

        ${
          observationsHtml
            ? `
          <div class="section-title" style="margin-top: 20px;">Additional Observations</div>
          <ul style="font-size: 12px; color: #1e293b; padding-left: 20px;">
            ${observationsHtml}
          </ul>
        `
            : ""
        }

        <div class="signature-box">
          <div>
            Attested by Attending Clinician / Surgeon: _____________________________
          </div>
          <div>
            Date & Signature: __________________
          </div>
        </div>
      </body>
    </html>
  `);
  printWindow.document.close();
}

function exportFieldText(value: Field["value"]): string {
  if (value === null) return "Not documented";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return value;
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const joined = line ? line + " " + word : word;
      if (ctx.measureText(joined).width <= maxWidth) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const character of word) {
        if (line && ctx.measureText(line + character).width > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function exportNoteAsImage(review: ReviewExportData) {
  if (!canExport(review)) return;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const width = 1200;
  const padding = 60;
  const contentWidth = width - padding * 2;

  const segmentsMap = new Map(review.segments.map((s) => [s.id, s]));
  const fields = review.fields;

  const columnWidth = (contentWidth - 20) / 2;
  const lineHeight = 18;
  ctx.font = "bold 13px -apple-system, sans-serif";
  const fieldLines = fields.map((field) => wrapText(ctx, exportFieldText(field.value), columnWidth - 28));
  const rowHeights = Array.from({ length: Math.ceil(fields.length / 2) }, (_, row) => (
    54 + lineHeight * Math.max(fieldLines[row * 2].length, fieldLines[row * 2 + 1]?.length ?? 0)
  ));
  const rowOffsets = rowHeights.map((_, row) => rowHeights.slice(0, row).reduce((sum, height) => sum + height, 0));
  const observations = (review.additionalObservations ?? []).map((observation) =>
    wrapText(ctx, observation.quote + " (" + formatMs(segmentsMap.get(observation.segmentId)?.startMs ?? null) + ")", contentWidth - 28),
  );
  const observationHeight = observations.length
    ? 44 + observations.reduce((sum, lines) => sum + lines.length * lineHeight + 8, 0)
    : 0;
  const fieldsEnd = padding + 195 + rowHeights.reduce((sum, height) => sum + height, 0);
  const totalHeight = fieldsEnd + observationHeight + 90;

  // Set retina 2x dimensions
  canvas.width = width * 2;
  canvas.height = totalHeight * 2;
  ctx.scale(2, 2);

  // Background gradient: surgical dark slate
  const bgGrad = ctx.createLinearGradient(0, 0, width, totalHeight);
  bgGrad.addColorStop(0, "#081317");
  bgGrad.addColorStop(0.5, "#0b1e24");
  bgGrad.addColorStop(1, "#07151a");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, totalHeight);

  // Outer border with subtle glow
  ctx.strokeStyle = "rgba(45, 212, 191, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 20, width - 40, totalHeight - 40);

  // Top header brand icon
  ctx.fillStyle = "#14b8a6";
  ctx.beginPath();
  ctx.roundRect(padding, padding, 44, 44, 10);
  ctx.fill();

  ctx.fillStyle = "#042f2e";
  ctx.font = "bold 20px -apple-system, sans-serif";
  ctx.fillText("CN", padding + 8, padding + 30);

  // Brand Name
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px -apple-system, sans-serif";
  ctx.fillText("CliNote", padding + 56, padding + 30);

  ctx.fillStyle = "#2dd4bf";
  ctx.fillText("AI", padding + 152, padding + 30);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px -apple-system, sans-serif";
  ctx.fillText("Evidence-Grounded Clinical Note · Gemini Clinical Model", padding + 56, padding + 48);

  // Status Badge Pill
  const statusText = review.status === "approved" ? "APPROVED OPERATIVE NOTE" : "GEMINI AI DRAFT (REVISION " + review.revision + ")";
  ctx.font = "bold 11px -apple-system, sans-serif";
  const badgeWidth = ctx.measureText(statusText).width + 24;
  const badgeX = width - padding - badgeWidth;

  ctx.fillStyle = review.status === "approved" ? "rgba(16, 185, 129, 0.2)" : "rgba(245, 158, 11, 0.2)";
  ctx.strokeStyle = review.status === "approved" ? "#10b981" : "#f59e0b";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(badgeX, padding + 8, badgeWidth, 28, 14);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = review.status === "approved" ? "#34d399" : "#fbbf24";
  ctx.fillText(statusText, badgeX + 12, padding + 26);

  // Divider line
  ctx.strokeStyle = "rgba(45, 212, 191, 0.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding, padding + 75);
  ctx.lineTo(width - padding, padding + 75);
  ctx.stroke();

  // Case Metadata Banner
  ctx.fillStyle = "rgba(13, 31, 38, 0.8)";
  ctx.beginPath();
  ctx.roundRect(padding, padding + 90, contentWidth, 75, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(45, 212, 191, 0.2)";
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 16px -apple-system, sans-serif";
  ctx.fillText(review.case.title, padding + 20, padding + 122);

  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px -apple-system, sans-serif";
  ctx.fillText(
    `Case ID: ${review.case.id.slice(0, 16)}…  |  Capture: ${review.case.captureContext}  |  Source Clips: ${review.segments.length}`,
    padding + 20,
    padding + 146
  );

  // Fields Table (2 columns)
  const startY = padding + 195;

  fields.forEach((field, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = padding + col * (columnWidth + 20);
    const y = startY + rowOffsets[row];

    // Card background
    ctx.fillStyle = "rgba(10, 25, 31, 0.65)";
    ctx.beginPath();
    ctx.roundRect(x, y, columnWidth, rowHeights[row] - 12, 8);
    ctx.fill();
    ctx.strokeStyle = "rgba(45, 212, 191, 0.15)";
    ctx.stroke();

    // Field Label
    ctx.fillStyle = "#2dd4bf";
    ctx.font = "bold 11px -apple-system, sans-serif";
    ctx.fillText(field.key.replaceAll("_", " ").toUpperCase(), x + 14, y + 20);

    // Field Value
    ctx.fillStyle = field.value === null ? "#64748b" : "#f8fafc";
    ctx.font = "bold 13px -apple-system, sans-serif";
    fieldLines[index].forEach((line, lineIndex) => {
      ctx.fillText(line, x + 14, y + 42 + lineIndex * lineHeight);
    });

    // Citation badge if available
    if (field.citations.length > 0) {
      const cit = field.citations[0];
      const seg = segmentsMap.get(cit.segmentId);
      if (seg?.startMs !== null && seg?.startMs !== undefined) {
        ctx.fillStyle = "#14b8a6";
        ctx.font = "10px monospace";
        const timeBadge = "▶ " + formatMs(seg.startMs);
        ctx.fillText(timeBadge, x + columnWidth - 65, y + 20);
      }
    }
  });

  if (observations.length) {
    let observationY = fieldsEnd + 18;
    ctx.fillStyle = "#2dd4bf";
    ctx.font = "bold 13px -apple-system, sans-serif";
    ctx.fillText("ADDITIONAL OBSERVATIONS", padding + 14, observationY);
    observationY += 24;
    ctx.fillStyle = "#f8fafc";
    for (const lines of observations) {
      for (const line of lines) {
        ctx.fillText(line, padding + 14, observationY);
        observationY += lineHeight;
      }
      observationY += 8;
    }
  }

  // Footer seal
  const footerY = totalHeight - 60;
  ctx.strokeStyle = "rgba(45, 212, 191, 0.2)";
  ctx.beginPath();
  ctx.moveTo(padding, footerY);
  ctx.lineTo(width - padding, footerY);
  ctx.stroke();

  ctx.fillStyle = "#64748b";
  ctx.font = "11px -apple-system, sans-serif";
  ctx.fillText("Deterministic Evidence Grounding · Verified Audio Synchronization · CliNote AI", padding, footerY + 28);

  ctx.fillStyle = "#2dd4bf";
  ctx.font = "11px monospace";
  ctx.fillText(`TIMESTAMP: ${new Date().toISOString()}`, width - padding - 220, footerY + 28);

  // Trigger download as PNG
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clinote-operative-note-rev${review.revision}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, "image/png");
}
