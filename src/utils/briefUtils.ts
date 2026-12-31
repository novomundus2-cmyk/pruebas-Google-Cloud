import type {
  BriefGenerationInput,
  GroundedSource,
  ResearchBrief,
  SwotItem,
} from '../types/brief';

export interface ValidationResult {
  valid: boolean;
  error?: string;
  sanitizedSubject: string;
  parsedCompetitors: string[];
}

export function validateBriefInput(input: BriefGenerationInput): ValidationResult {
  const sanitizedSubject = (input.targetSubject ?? '').trim();
  if (!sanitizedSubject) {
    return {
      valid: false,
      error:
        input.language === 'es'
          ? 'Introduce una empresa, producto o sector para investigar.'
          : 'Enter a target company, product, or market topic to research.',
      sanitizedSubject: '',
      parsedCompetitors: [],
    };
  }

  if (sanitizedSubject.length < 2) {
    return {
      valid: false,
      error:
        input.language === 'es'
          ? 'El nombre o tema debe tener al menos 2 caracteres.'
          : 'The company or topic must be at least 2 characters long.',
      sanitizedSubject,
      parsedCompetitors: [],
    };
  }

  if (sanitizedSubject.length > 140) {
    return {
      valid: false,
      error:
        input.language === 'es'
          ? 'El tema no puede superar los 140 caracteres.'
          : 'Target topic must be 140 characters or fewer.',
      sanitizedSubject,
      parsedCompetitors: [],
    };
  }

  const parsedCompetitors = (input.competitorsInput ?? '')
    .split(/[,;\n]+/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item.toLowerCase() !== sanitizedSubject.toLowerCase())
    .slice(0, 4);

  return {
    valid: true,
    sanitizedSubject,
    parsedCompetitors,
  };
}

export function extractDomainFromUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'web-source';
  }
}

export function deduplicateGroundedSources(
  rawAnnotations: Array<{ url?: string; title?: string }>,
): GroundedSource[] {
  const seen = new Map<string, GroundedSource>();
  for (const item of rawAnnotations) {
    const cleanUrl = (item.url ?? '').trim();
    if (!cleanUrl || (!cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://'))) {
      continue;
    }
    if (!seen.has(cleanUrl)) {
      const domain = extractDomainFromUrl(cleanUrl);
      const nextIndex = seen.size + 1;
      const cleanTitle = (item.title ?? '').trim() || domain;
      seen.set(cleanUrl, {
        index: nextIndex,
        title: cleanTitle,
        url: cleanUrl,
        domain,
      });
    }
  }
  return Array.from(seen.values());
}

export function clampCitationIndices(indices: unknown, maxSourceCount: number): number[] {
  if (!Array.isArray(indices) || maxSourceCount <= 0) {
    return [];
  }
  const unique = new Set<number>();
  for (const raw of indices) {
    const num = typeof raw === 'number' ? Math.trunc(raw) : Number.parseInt(String(raw), 10);
    if (Number.isInteger(num) && num >= 1 && num <= maxSourceCount) {
      unique.add(num);
    }
  }
  return Array.from(unique).sort((a, b) => a - b);
}

export function formatCitationsInline(indices: number[]): string {
  if (!indices || indices.length === 0) return '';
  return indices.map((idx) => `[${idx}]`).join('');
}

function formatSwotListMarkdown(heading: string, items: SwotItem[]): string {
  const lines: string[] = [`### ${heading}`];
  if (!items || items.length === 0) {
    lines.push('- _No items recorded._');
    return lines.join('\n');
  }
  for (const item of items) {
    const cites = formatCitationsInline(item.citationIndices);
    const citeSuffix = cites ? ` ${cites}` : '';
    lines.push(`- **${item.title}**: ${item.detail}${citeSuffix}`);
    if (item.implication) {
      lines.push(`  - _Implication_: ${item.implication}`);
    }
  }
  return lines.join('\n');
}

export function compileBriefToMarkdown(brief: ResearchBrief): string {
  const isEs = brief.language === 'es';
  const sections: string[] = [];

  sections.push(`# ${brief.title}`);
  const metaParts = [
    `${isEs ? 'Objetivo' : 'Target'}: ${brief.targetSubject}`,
    `${isEs ? 'Sector' : 'Industry'}: ${brief.industry}`,
    `${isEs ? 'Fecha' : 'Generated'}: ${new Date(brief.createdAt).toISOString().slice(0, 10)}`,
  ];
  if (brief.clientLabel) {
    metaParts.push(`${isEs ? 'Preparado para' : 'Prepared for'}: ${brief.clientLabel}`);
  }
  sections.push(metaParts.join(' · '));

  sections.push(`## ${isEs ? 'Resumen Ejecutivo' : 'Executive Summary'}\n\n${brief.executiveSummary}`);

  if (brief.monetizationAdvisoryNote) {
    sections.push(
      `## ${isEs ? 'Ángulo de Valor Comercial y Comunicación' : 'Commercial & Communication Value Angle'}\n\n${brief.monetizationAdvisoryNote}`,
    );
  }

  if (brief.keyMetrics.length > 0) {
    const metricLines = brief.keyMetrics.map((m) => {
      const cites = formatCitationsInline(m.citationIndices);
      return `- **${m.label}**: ${m.value} — ${m.context}${cites ? ` ${cites}` : ''}`;
    });
    sections.push(`## ${isEs ? 'Métricas Clave Verificadas' : 'Verified Key Metrics'}\n\n${metricLines.join('\n')}`);
  }

  if (brief.citedFacts.length > 0) {
    const factLines = brief.citedFacts.map((f) => {
      const cites = formatCitationsInline(f.citationIndices);
      return `- **[${f.category}] ${f.claim}** — ${f.evidence}${cites ? ` ${cites}` : ''}`;
    });
    sections.push(`## ${isEs ? 'Hechos Citados (Google Search)' : 'Cited Market Facts (Google Search)'}\n\n${factLines.join('\n')}`);
  }

  if (brief.recentNews.length > 0) {
    const newsLines = brief.recentNews.map((n) => {
      const cites = formatCitationsInline(n.citationIndices);
      return `- **${n.date} · ${n.headline}** (${n.sourceName} · ${n.impact}): ${n.summary}${cites ? ` ${cites}` : ''}`;
    });
    sections.push(`## ${isEs ? 'Noticias y Señales Recientes' : 'Recent News & Signals'}\n\n${newsLines.join('\n')}`);
  }

  if (brief.comparisonColumns.length > 0 && brief.comparisonRows.length > 0) {
    const cols = brief.comparisonColumns;
    const headerRow = `| ${isEs ? 'Dimensión' : 'Dimension'} | ${cols.map((c) => c.replace(/\|/g, '/')).join(' | ')} | ${isEs ? 'Conclusión Estratégica' : 'Strategic Takeaway'} |`;
    const dividerRow = `| --- | ${cols.map(() => '---').join(' | ')} | --- |`;
    const bodyRows = brief.comparisonRows.map((row) => {
      const cellMap = new Map(row.cells.map((c) => [c.entity.toLowerCase(), c.value]));
      const values = cols.map((col, idx) => {
        const direct = cellMap.get(col.toLowerCase()) ?? row.cells[idx]?.value ?? '—';
        return direct.replace(/\|/g, '/').replace(/\n/g, ' ');
      });
      return `| **${row.dimension.replace(/\|/g, '/')}** | ${values.join(' | ')} | ${row.strategicTakeaway.replace(/\|/g, '/')} |`;
    });
    sections.push(
      `## ${isEs ? 'Tabla Comparativa de Competidores' : 'Competitor Comparison Matrix'}\n\n${[
        headerRow,
        dividerRow,
        ...bodyRows,
      ].join('\n')}`,
    );
  }

  sections.push(
    [
      `## ${isEs ? 'Análisis FODA / SWOT Automatizado' : 'Automated SWOT Analysis'}`,
      formatSwotListMarkdown(isEs ? 'Fortalezas (Strengths)' : 'Strengths', brief.swot.strengths),
      formatSwotListMarkdown(isEs ? 'Debilidades (Weaknesses)' : 'Weaknesses', brief.swot.weaknesses),
      formatSwotListMarkdown(isEs ? 'Oportunidades (Opportunities)' : 'Opportunities', brief.swot.opportunities),
      formatSwotListMarkdown(isEs ? 'Amenazas (Threats)' : 'Threats', brief.swot.threats),
    ].join('\n\n'),
  );

  const pb = brief.communicationPlaybook;
  if (pb) {
    const humanLines = pb.humanTalkTracks.map((t) => {
      const cites = formatCitationsInline(t.citationIndices);
      return `- **${t.scenario}**\n  - _${isEs ? 'Respuesta humana recomendada' : 'Recommended human response'}_: "${t.recommendedResponse}"\n  - _${isEs ? 'Prueba verificada' : 'Verified proof'}_: ${t.proofPoint}${cites ? ` ${cites}` : ''}`;
    });
    const botFaqLines = pb.botFaqPairs.map((faq) => {
      const cites = formatCitationsInline(faq.citationIndices);
      return `- **${isEs ? 'Intención del usuario' : 'User intent'}**: ${faq.userIntent}\n  - _${isEs ? 'Respuesta verificada del bot' : 'Grounded bot reply'}_: ${faq.groundedBotReply}${cites ? ` ${cites}` : ''}\n  - _${isEs ? 'Regla de escalado a humano' : 'Human handoff trigger'}_: ${faq.escalationRule}`;
    });

    sections.push(
      [
        `## ${isEs ? 'Playbook de Comunicación Humana y de Bots' : 'Human & Bot Communication Playbook'}`,
        `### ${isEs ? '1. Guía para Equipos Humanos (Ventas, Soporte y Liderazgo)' : '1. Human Team Positioning & Battlecards'}\n\n${pb.humanPositioningSummary}\n\n${humanLines.join('\n')}`,
        `### ${isEs ? '2. Prompt de Sistema y Conocimiento Verificado para Bots' : '2. Conversational Bot System Prompt & Grounded Knowledge'}\n\n\`\`\`text\n${pb.botSystemPrompt}\n\`\`\`\n\n#### ${isEs ? 'Guardarraíles del Bot' : 'Bot Safety & Accuracy Guardrails'}\n${pb.botGuardrails.map((g) => `- ${g}`).join('\n')}\n\n#### ${isEs ? 'Respuestas FAQ Verificadas y Escalado Híbrido' : 'Grounded Bot FAQs & Human Escalation'}\n${botFaqLines.join('\n')}`,
      ].join('\n\n'),
    );
  }

  if (brief.sources.length > 0) {
    const sourceLines = brief.sources.map(
      (s) => `${s.index}. [${s.title}](${s.url}) (${s.domain})`,
    );
    sections.push(`## ${isEs ? 'Fuentes Citadas' : 'Cited Web Sources'}\n\n${sourceLines.join('\n')}`);
  }

  return sections.join('\n\n') + '\n';
}

export function slugifyFilename(text: string): string {
  const clean = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean.slice(0, 60) || 'market-research-brief';
}

export interface SlidesDeckRequestPayload {
  title: string;
  batchRequests: Array<Record<string, unknown>>;
}

export function buildGoogleSlidesRequests(brief: ResearchBrief): SlidesDeckRequestPayload {
  const isEs = brief.language === 'es';
  const slidesData: Array<{ id: string; heading: string; body: string }> = [
    {
      id: 'vb_slide_exec_1',
      heading: `${brief.title}`,
      body: `${isEs ? 'Objetivo' : 'Target'}: ${brief.targetSubject} · ${brief.industry}\n\n${brief.executiveSummary}\n\n${brief.monetizationAdvisoryNote}`,
    },
    {
      id: 'vb_slide_facts_2',
      heading: isEs ? 'Hechos Citados y Métricas Clave' : 'Cited Facts & Key Market Metrics',
      body: [
        ...brief.keyMetrics.slice(0, 3).map((m) => `• ${m.label}: ${m.value} (${m.context})`),
        '',
        ...brief.citedFacts.slice(0, 4).map((f) => `• [${f.category}] ${f.claim} — ${f.evidence}`),
      ]
        .filter((_, idx, arr) => !(idx === 0 && arr[0] === ''))
        .join('\n'),
    },
    {
      id: 'vb_slide_news_3',
      heading: isEs ? 'Noticias y Señales Competitivas Recientes' : 'Recent News & Competitive Signals',
      body: brief.recentNews
        .slice(0, 5)
        .map((n) => `• ${n.date} | ${n.headline} (${n.sourceName}): ${n.summary}`)
        .join('\n\n'),
    },
    {
      id: 'vb_slide_comp_4',
      heading: isEs ? 'Matriz Comparativa de Competidores' : 'Competitor Comparison Matrix',
      body: brief.comparisonRows
        .slice(0, 5)
        .map((row) => {
          const summaryCells = row.cells.map((c) => `${c.entity}: ${c.value}`).join(' | ');
          return `• ${row.dimension} -> ${summaryCells}\n  ${isEs ? 'Clave' : 'Edge'}: ${row.strategicTakeaway}`;
        })
        .join('\n\n'),
    },
    {
      id: 'vb_slide_swot_5',
      heading: isEs ? 'Análisis FODA / SWOT Automatizado' : 'Automated SWOT Matrix',
      body: [
        `${isEs ? 'FORTALEZAS' : 'STRENGTHS'}: ${brief.swot.strengths.slice(0, 2).map((s) => s.title).join('; ')}`,
        `${isEs ? 'DEBILIDADES' : 'WEAKNESSES'}: ${brief.swot.weaknesses.slice(0, 2).map((s) => s.title).join('; ')}`,
        `${isEs ? 'OPORTUNIDADES' : 'OPPORTUNITIES'}: ${brief.swot.opportunities.slice(0, 2).map((s) => s.title).join('; ')}`,
        `${isEs ? 'AMENAZAS' : 'THREATS'}: ${brief.swot.threats.slice(0, 2).map((s) => s.title).join('; ')}`,
      ].join('\n\n'),
    },
    {
      id: 'vb_slide_comm_6',
      heading: isEs
        ? 'Playbook de Comunicación Humana y de Bots'
        : 'Human & Bot Communication Playbook',
      body: [
        `${isEs ? 'Equipos Humanos' : 'Human Teams'}: ${brief.communicationPlaybook.humanPositioningSummary}`,
        '',
        ...brief.communicationPlaybook.humanTalkTracks
          .slice(0, 2)
          .map((t) => `• ${t.scenario}: "${t.recommendedResponse}"`),
        '',
        `${isEs ? 'Guardarraíles para Bots' : 'Bot Guardrails'}: ${brief.communicationPlaybook.botGuardrails.slice(0, 3).join(' | ')}`,
      ].join('\n'),
    },
  ];

  const batchRequests: Array<Record<string, unknown>> = [];

  slidesData.forEach((slide, idx) => {
    const titleBoxId = `${slide.id}_title`;
    const bodyBoxId = `${slide.id}_body`;
    batchRequests.push({
      createSlide: {
        objectId: slide.id,
        insertionIndex: idx,
        slideLayoutReference: {
          predefinedLayout: 'TITLE_AND_BODY',
        },
        placeholderIdMappings: [
          {
            layoutPlaceholder: { type: 'TITLE', index: 0 },
            objectId: titleBoxId,
          },
          {
            layoutPlaceholder: { type: 'BODY', index: 0 },
            objectId: bodyBoxId,
          },
        ],
      },
    });
    batchRequests.push({
      insertText: {
        objectId: titleBoxId,
        insertionIndex: 0,
        text: slide.heading.slice(0, 180),
      },
    });
    batchRequests.push({
      insertText: {
        objectId: bodyBoxId,
        insertionIndex: 0,
        text: (slide.body || '—').slice(0, 1400),
      },
    });
  });

  return {
    title: brief.clientLabel ? `${brief.title} — ${brief.clientLabel}` : brief.title,
    batchRequests,
  };
}
