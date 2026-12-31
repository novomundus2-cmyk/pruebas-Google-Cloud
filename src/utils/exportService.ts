import type { ResearchBrief, SwotItem } from '../types/brief';
import {
  compileBriefToMarkdown,
  formatCitationsInline,
  slugifyFilename,
} from './briefUtils';
import { compileWorkspaceToPostgresAnsiSql, type SqlDialectMode } from './sqlPostgresEngine';

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSqlScript(sqlText: string, filename: string): void {
  const blob = new Blob([sqlText], { type: 'application/sql;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

export function downloadBriefAsPostgresSql(
  brief: ResearchBrief,
  dialect: SqlDialectMode = 'postgresql',
): void {
  const sql = compileWorkspaceToPostgresAnsiSql([brief], [], dialect);
  const suffix = dialect === 'postgresql' ? 'postgres' : 'ansi';
  downloadSqlScript(sql, `${slugifyFilename(brief.title)}-${suffix}.sql`);
}

export function downloadBriefAsMarkdown(brief: ResearchBrief): void {
  const markdown = compileBriefToMarkdown(brief);
  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `${slugifyFilename(brief.title)}.md`);
}

export function downloadBotKnowledgePackJson(brief: ResearchBrief): void {
  const pack = {
    generatedAt: brief.createdAt,
    targetSubject: brief.targetSubject,
    industry: brief.industry,
    language: brief.language,
    botSystemPrompt: brief.communicationPlaybook.botSystemPrompt,
    guardrails: brief.communicationPlaybook.botGuardrails,
    groundedFaqKnowledgeBase: brief.communicationPlaybook.botFaqPairs,
    humanBattlecards: brief.communicationPlaybook.humanTalkTracks,
    verifiedSources: brief.sources,
  };
  const blob = new Blob([JSON.stringify(pack, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, `${slugifyFilename(brief.targetSubject)}-bot-human-playbook.json`);
}

export async function downloadBriefAsPdf(brief: ResearchBrief): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const isEs = brief.language === 'es';
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 46;
  const contentWidth = pageWidth - margin * 2;
  let cursorY = margin;

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageHeight - 52) {
      doc.addPage();
      cursorY = margin;
    }
  };

  const writeSectionTitle = (heading: string) => {
    ensureSpace(40);
    cursorY += 10;
    doc.setDrawColor(29, 78, 216);
    doc.setLineWidth(1);
    doc.line(margin, cursorY, margin + contentWidth, cursorY);
    cursorY += 16;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(heading, margin, cursorY);
    cursorY += 14;
  };

  const writeParagraph = (
    text: string,
    opts?: { bold?: boolean; size?: number; color?: [number, number, number]; indent?: number },
  ) => {
    const fontSize = opts?.size ?? 9.5;
    const indent = opts?.indent ?? 0;
    const lineHeight = fontSize * 1.42;
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const [r, g, b] = opts?.color ?? [51, 65, 85];
    doc.setTextColor(r, g, b);

    const lines: string[] = doc.splitTextToSize(text, contentWidth - indent);
    for (const line of lines) {
      ensureSpace(lineHeight + 2);
      doc.text(line, margin + indent, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 4;
  };

  // Header Band
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(29, 78, 216);
  doc.text(
    brief.clientLabel
      ? `VANTAGEBRIEF · ${isEs ? 'PREPARADO PARA' : 'PREPARED FOR'} ${brief.clientLabel.toUpperCase()}`
      : 'VANTAGEBRIEF · MARKET & COMMUNICATION INTELLIGENCE',
    margin,
    cursorY,
  );
  cursorY += 18;

  writeParagraph(brief.title, { bold: true, size: 17, color: [15, 23, 42] });
  writeParagraph(
    `${isEs ? 'Objetivo' : 'Target'}: ${brief.targetSubject}  ·  ${isEs ? 'Sector' : 'Industry'}: ${brief.industry}  ·  ${new Date(brief.createdAt).toISOString().slice(0, 10)}`,
    { size: 9, color: [100, 116, 139] },
  );

  // Executive Summary
  writeSectionTitle(isEs ? '1. Resumen Ejecutivo' : '1. Executive Summary');
  writeParagraph(brief.executiveSummary);
  if (brief.monetizationAdvisoryNote) {
    writeParagraph(
      `${isEs ? 'Oportunidad de Valor B2B' : 'Commercial Value Angle'}: ${brief.monetizationAdvisoryNote}`,
      { bold: true, size: 9.5, color: [29, 78, 216] },
    );
  }

  // Key Metrics & Cited Facts
  if (brief.keyMetrics.length > 0 || brief.citedFacts.length > 0) {
    writeSectionTitle(
      isEs ? '2. Métricas y Hechos Verificados' : '2. Verified Metrics & Cited Facts',
    );
    for (const m of brief.keyMetrics) {
      const cites = formatCitationsInline(m.citationIndices);
      writeParagraph(`• ${m.label}: ${m.value} — ${m.context}${cites ? ` ${cites}` : ''}`, {
        size: 9.5,
      });
    }
    for (const f of brief.citedFacts) {
      const cites = formatCitationsInline(f.citationIndices);
      writeParagraph(`• [${f.category}] ${f.claim}: ${f.evidence}${cites ? ` ${cites}` : ''}`, {
        size: 9.5,
      });
    }
  }

  // Recent News
  if (brief.recentNews.length > 0) {
    writeSectionTitle(isEs ? '3. Noticias y Señales Recientes' : '3. Recent News & Signals');
    for (const n of brief.recentNews) {
      const cites = formatCitationsInline(n.citationIndices);
      writeParagraph(
        `${n.date} · ${n.headline} (${n.sourceName} · ${n.impact})${cites ? ` ${cites}` : ''}`,
        { bold: true, size: 9.5, color: [15, 23, 42] },
      );
      writeParagraph(n.summary, { size: 9, indent: 10 });
    }
  }

  // Competitor Comparison Matrix
  if (brief.comparisonRows.length > 0) {
    writeSectionTitle(
      isEs ? '4. Matriz Comparativa de Competidores' : '4. Competitor Comparison Matrix',
    );
    for (const row of brief.comparisonRows) {
      writeParagraph(row.dimension, { bold: true, size: 10, color: [15, 23, 42] });
      for (const cell of row.cells) {
        writeParagraph(`- ${cell.entity}: ${cell.value}`, { size: 9, indent: 10 });
      }
      writeParagraph(
        `${isEs ? 'Conclusión' : 'Takeaway'}: ${row.strategicTakeaway}`,
        { size: 9, color: [29, 78, 216], indent: 10 },
      );
    }
  }

  // Automated SWOT Analysis
  writeSectionTitle(
    isEs ? '5. Análisis FODA / SWOT Automatizado' : '5. Automated SWOT Analysis',
  );
  const renderSwotBlock = (label: string, items: SwotItem[]) => {
    writeParagraph(label, { bold: true, size: 10.5, color: [15, 23, 42] });
    for (const item of items) {
      const cites = formatCitationsInline(item.citationIndices);
      writeParagraph(
        `• ${item.title}: ${item.detail}${cites ? ` ${cites}` : ''} (${item.implication})`,
        { size: 9, indent: 8 },
      );
    }
  };
  renderSwotBlock(isEs ? 'Fortalezas (Strengths)' : 'Strengths', brief.swot.strengths);
  renderSwotBlock(isEs ? 'Debilidades (Weaknesses)' : 'Weaknesses', brief.swot.weaknesses);
  renderSwotBlock(isEs ? 'Oportunidades (Opportunities)' : 'Opportunities', brief.swot.opportunities);
  renderSwotBlock(isEs ? 'Amenazas (Threats)' : 'Threats', brief.swot.threats);

  // Human & Bot Communication Playbook
  writeSectionTitle(
    isEs
      ? '6. Playbook de Comunicación Humana y de Bots'
      : '6. Human & Bot Communication Playbook',
  );
  writeParagraph(brief.communicationPlaybook.humanPositioningSummary, { bold: true, size: 9.5 });
  for (const track of brief.communicationPlaybook.humanTalkTracks) {
    writeParagraph(`• ${isEs ? 'Humano' : 'Human'} — ${track.scenario}`, {
      bold: true,
      size: 9,
      color: [15, 23, 42],
    });
    writeParagraph(`"${track.recommendedResponse}" (${track.proofPoint})`, {
      size: 9,
      indent: 10,
    });
  }
  writeParagraph(
    `${isEs ? 'Prompt Base para Bot' : 'Grounded Bot System Prompt'}: ${brief.communicationPlaybook.botSystemPrompt}`,
    { size: 9, color: [30, 41, 59] },
  );
  for (const faq of brief.communicationPlaybook.botFaqPairs) {
    writeParagraph(`• Bot FAQ — ${faq.userIntent}`, { bold: true, size: 9, color: [15, 23, 42] });
    writeParagraph(
      `${faq.groundedBotReply} [${isEs ? 'Escalado a humano' : 'Human Handoff'}: ${faq.escalationRule}]`,
      { size: 9, indent: 10 },
    );
  }

  // Sources
  if (brief.sources.length > 0) {
    writeSectionTitle(isEs ? '7. Fuentes Verificadas (Google Search)' : '7. Grounded Web Sources');
    for (const s of brief.sources) {
      writeParagraph(`[${s.index}] ${s.title} (${s.domain}) — ${s.url}`, {
        size: 8.5,
        color: [71, 85, 105],
      });
    }
  }

  // Page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `VantageBrief Intelligence Report  ·  ${p} / ${totalPages}`,
      margin,
      pageHeight - 24,
    );
  }

  doc.save(`${slugifyFilename(brief.title)}.pdf`);
}
