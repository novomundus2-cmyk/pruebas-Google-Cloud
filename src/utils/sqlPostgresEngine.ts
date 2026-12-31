import type { ResearchBrief, StrategicNoteItem } from '../types/brief';

export type SqlDialectMode = 'postgresql' | 'ansi';

export type RelationalPresetQueryId =
  | 'swot_matrix_join'
  | 'human_bot_alignment'
  | 'facts_by_category'
  | 'pinned_notes_order'
  | 'competitor_benchmark';

export interface RelationalQueryResult {
  sql: string;
  columns: string[];
  rows: Array<Array<string | number | boolean>>;
  rowCount: number;
  usingSampleDataset: boolean;
}

/**
 * Strict ANSI SQL single-quote literal escaping (ISO/IEC 9075).
 * Strips NUL bytes and doubles every single quote to prevent SQL injection in generated scripts.
 */
export function escapeAnsiSqlLiteral(value: string | null | undefined, maxLen?: number): string {
  if (value === null || value === undefined) {
    return 'NULL';
  }
  const clean = String(value).replace(/\0/g, '');
  const bounded = typeof maxLen === 'number' ? clean.slice(0, maxLen) : clean;
  return `'${bounded.replace(/'/g, "''")}'`;
}

export function formatAnsiTimestampLiteral(isoString: string | undefined): string {
  const parsed = isoString ? new Date(isoString) : new Date();
  const safeIso = Number.isNaN(parsed.getTime())
    ? new Date().toISOString()
    : parsed.toISOString();
  return `TIMESTAMP WITH TIME ZONE ${escapeAnsiSqlLiteral(safeIso, 40)}`;
}

/**
 * Generates normalized 3NF DDL (CREATE TABLE + CHECK constraints + B-Tree indexes)
 * compatible with PostgreSQL 14-17 and ANSI SQL-2016.
 */
export function buildPostgresAnsiSchemaDdl(dialect: SqlDialectMode = 'postgresql'): string {
  const ifNotExists = dialect === 'postgresql' ? 'IF NOT EXISTS ' : '';
  return [
    `-- ============================================================================`,
    `-- VantageBrief Relational Schema (${dialect === 'postgresql' ? 'PostgreSQL 16 + ANSI SQL' : 'Strict ANSI SQL-2016 (ISO/IEC 9075)'})`,
    `-- Normalized 3NF Relational Model for Market Intelligence, SWOT & Bot Playbooks`,
    `-- ============================================================================`,
    ``,
    `CREATE TABLE ${ifNotExists}research_briefs (`,
    `  id VARCHAR(128) PRIMARY KEY,`,
    `  target_subject VARCHAR(140) NOT NULL,`,
    `  industry VARCHAR(140) NOT NULL,`,
    `  client_label VARCHAR(140),`,
    `  strategic_lens VARCHAR(40) NOT NULL,`,
    `  language CHAR(2) NOT NULL CHECK (language IN ('es', 'en')),`,
    `  title VARCHAR(240) NOT NULL,`,
    `  executive_summary TEXT NOT NULL,`,
    `  monetization_advisory TEXT NOT NULL,`,
    `  bot_system_prompt TEXT NOT NULL,`,
    `  created_at TIMESTAMP WITH TIME ZONE NOT NULL`,
    `);`,
    ``,
    `CREATE TABLE ${ifNotExists}brief_cited_facts (`,
    `  fact_id VARCHAR(160) PRIMARY KEY,`,
    `  brief_id VARCHAR(128) NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,`,
    `  ordinal INTEGER NOT NULL,`,
    `  category VARCHAR(80) NOT NULL,`,
    `  claim TEXT NOT NULL,`,
    `  evidence TEXT NOT NULL`,
    `);`,
    ``,
    `CREATE TABLE ${ifNotExists}brief_competitor_matrix (`,
    `  cell_id VARCHAR(160) PRIMARY KEY,`,
    `  brief_id VARCHAR(128) NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,`,
    `  dimension VARCHAR(160) NOT NULL,`,
    `  entity_name VARCHAR(140) NOT NULL,`,
    `  entity_value TEXT NOT NULL,`,
    `  strategic_takeaway TEXT NOT NULL`,
    `);`,
    ``,
    `CREATE TABLE ${ifNotExists}brief_swot_items (`,
    `  swot_id VARCHAR(160) PRIMARY KEY,`,
    `  brief_id VARCHAR(128) NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,`,
    `  quadrant VARCHAR(16) NOT NULL CHECK (quadrant IN ('STRENGTH', 'WEAKNESS', 'OPPORTUNITY', 'THREAT')),`,
    `  title VARCHAR(240) NOT NULL,`,
    `  detail TEXT NOT NULL,`,
    `  implication TEXT NOT NULL`,
    `);`,
    ``,
    `CREATE TABLE ${ifNotExists}brief_communication_rules (`,
    `  rule_id VARCHAR(160) PRIMARY KEY,`,
    `  brief_id VARCHAR(128) NOT NULL REFERENCES research_briefs(id) ON DELETE CASCADE,`,
    `  channel VARCHAR(16) NOT NULL CHECK (channel IN ('HUMAN_TEAM', 'AI_BOT')),`,
    `  scenario_or_intent TEXT NOT NULL,`,
    `  recommended_reply TEXT NOT NULL,`,
    `  proof_or_handoff TEXT NOT NULL`,
    `);`,
    ``,
    `CREATE TABLE ${ifNotExists}strategic_notes (`,
    `  id VARCHAR(128) PRIMARY KEY,`,
    `  owner_id VARCHAR(128) NOT NULL,`,
    `  tag VARCHAR(20) NOT NULL CHECK (tag IN ('swot', 'human-comms', 'bot-prompt', 'competitor', 'monetization')),`,
    `  title VARCHAR(160) NOT NULL,`,
    `  content TEXT NOT NULL,`,
    `  pinned BOOLEAN NOT NULL DEFAULT FALSE,`,
    `  brief_title VARCHAR(240) NOT NULL DEFAULT '',`,
    `  updated_at TIMESTAMP WITH TIME ZONE NOT NULL`,
    `);`,
    ``,
    `CREATE INDEX ${ifNotExists}idx_swot_brief_quadrant ON brief_swot_items (brief_id, quadrant);`,
    `CREATE INDEX ${ifNotExists}idx_facts_brief_category ON brief_cited_facts (brief_id, category);`,
    `CREATE INDEX ${ifNotExists}idx_comms_brief_channel ON brief_communication_rules (brief_id, channel);`,
    `CREATE INDEX ${ifNotExists}idx_notes_owner_pinned ON strategic_notes (owner_id, pinned, updated_at);`,
  ].join('\n');
}

/**
 * Compiles one or more ResearchBriefs and StrategicNotes into a transactional
 * PostgreSQL or strict ANSI SQL script (DDL + DML).
 */
export function compileWorkspaceToPostgresAnsiSql(
  briefs: ResearchBrief[],
  notes: StrategicNoteItem[] = [],
  dialect: SqlDialectMode = 'postgresql',
): string {
  const lines: string[] = [
    dialect === 'postgresql' ? 'BEGIN;' : 'START TRANSACTION;',
    '',
    buildPostgresAnsiSchemaDdl(dialect),
    '',
  ];

  const upsertBriefSuffix =
    dialect === 'postgresql'
      ? ' ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, executive_summary = EXCLUDED.executive_summary, monetization_advisory = EXCLUDED.monetization_advisory;'
      : ';';

  const doNothingSuffix = dialect === 'postgresql' ? ' ON CONFLICT DO NOTHING;' : ';';

  for (const brief of briefs) {
    const bId = escapeAnsiSqlLiteral(brief.id, 128);
    if (dialect === 'ansi') {
      lines.push(`DELETE FROM research_briefs WHERE id = ${bId};`);
    }

    lines.push(
      `INSERT INTO research_briefs (id, target_subject, industry, client_label, strategic_lens, language, title, executive_summary, monetization_advisory, bot_system_prompt, created_at) VALUES (` +
        [
          bId,
          escapeAnsiSqlLiteral(brief.targetSubject, 140),
          escapeAnsiSqlLiteral(brief.industry, 140),
          brief.clientLabel ? escapeAnsiSqlLiteral(brief.clientLabel, 140) : 'NULL',
          escapeAnsiSqlLiteral(brief.strategicLens, 40),
          escapeAnsiSqlLiteral(brief.language === 'en' ? 'en' : 'es', 2),
          escapeAnsiSqlLiteral(brief.title, 240),
          escapeAnsiSqlLiteral(brief.executiveSummary, 4000),
          escapeAnsiSqlLiteral(brief.monetizationAdvisoryNote ?? '', 2000),
          escapeAnsiSqlLiteral(brief.communicationPlaybook?.botSystemPrompt ?? '', 3000),
          formatAnsiTimestampLiteral(brief.createdAt),
        ].join(', ') +
        `)${upsertBriefSuffix}`,
    );

    brief.citedFacts.forEach((fact, idx) => {
      const factId = escapeAnsiSqlLiteral(`${brief.id}_f_${idx + 1}`, 160);
      lines.push(
        `INSERT INTO brief_cited_facts (fact_id, brief_id, ordinal, category, claim, evidence) VALUES (` +
          [
            factId,
            bId,
            String(idx + 1),
            escapeAnsiSqlLiteral(fact.category, 80),
            escapeAnsiSqlLiteral(fact.claim, 1000),
            escapeAnsiSqlLiteral(fact.evidence, 2000),
          ].join(', ') +
          `)${doNothingSuffix}`,
      );
    });

    brief.comparisonRows.forEach((row, rIdx) => {
      row.cells.forEach((cell, cIdx) => {
        const cellId = escapeAnsiSqlLiteral(`${brief.id}_m_${rIdx + 1}_${cIdx + 1}`, 160);
        lines.push(
          `INSERT INTO brief_competitor_matrix (cell_id, brief_id, dimension, entity_name, entity_value, strategic_takeaway) VALUES (` +
            [
              cellId,
              bId,
              escapeAnsiSqlLiteral(row.dimension, 160),
              escapeAnsiSqlLiteral(cell.entity, 140),
              escapeAnsiSqlLiteral(cell.value, 1000),
              escapeAnsiSqlLiteral(row.strategicTakeaway, 1000),
            ].join(', ') +
            `)${doNothingSuffix}`,
        );
      });
    });

    const swotGroups: Array<{
      quadrant: 'STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT';
      items: ResearchBrief['swot']['strengths'];
    }> = [
      { quadrant: 'STRENGTH', items: brief.swot.strengths },
      { quadrant: 'WEAKNESS', items: brief.swot.weaknesses },
      { quadrant: 'OPPORTUNITY', items: brief.swot.opportunities },
      { quadrant: 'THREAT', items: brief.swot.threats },
    ];

    for (const group of swotGroups) {
      group.items.forEach((item, idx) => {
        const swotId = escapeAnsiSqlLiteral(
          `${brief.id}_${group.quadrant.toLowerCase()}_${idx + 1}`,
          160,
        );
        lines.push(
          `INSERT INTO brief_swot_items (swot_id, brief_id, quadrant, title, detail, implication) VALUES (` +
            [
              swotId,
              bId,
              escapeAnsiSqlLiteral(group.quadrant, 16),
              escapeAnsiSqlLiteral(item.title, 240),
              escapeAnsiSqlLiteral(item.detail, 1500),
              escapeAnsiSqlLiteral(item.implication, 1000),
            ].join(', ') +
            `)${doNothingSuffix}`,
        );
      });
    }

    brief.communicationPlaybook?.humanTalkTracks.forEach((track, idx) => {
      const ruleId = escapeAnsiSqlLiteral(`${brief.id}_human_${idx + 1}`, 160);
      lines.push(
        `INSERT INTO brief_communication_rules (rule_id, brief_id, channel, scenario_or_intent, recommended_reply, proof_or_handoff) VALUES (` +
          [
            ruleId,
            bId,
            "'HUMAN_TEAM'",
            escapeAnsiSqlLiteral(track.scenario, 500),
            escapeAnsiSqlLiteral(track.recommendedResponse, 2000),
            escapeAnsiSqlLiteral(track.proofPoint, 1000),
          ].join(', ') +
          `)${doNothingSuffix}`,
      );
    });

    brief.communicationPlaybook?.botFaqPairs.forEach((faq, idx) => {
      const ruleId = escapeAnsiSqlLiteral(`${brief.id}_bot_${idx + 1}`, 160);
      lines.push(
        `INSERT INTO brief_communication_rules (rule_id, brief_id, channel, scenario_or_intent, recommended_reply, proof_or_handoff) VALUES (` +
          [
            ruleId,
            bId,
            "'AI_BOT'",
            escapeAnsiSqlLiteral(faq.userIntent, 500),
            escapeAnsiSqlLiteral(faq.groundedBotReply, 2000),
            escapeAnsiSqlLiteral(faq.escalationRule, 1000),
          ].join(', ') +
          `)${doNothingSuffix}`,
      );
    });

    lines.push('');
  }

  for (const note of notes) {
    const nId = escapeAnsiSqlLiteral(note.id, 128);
    if (dialect === 'ansi') {
      lines.push(`DELETE FROM strategic_notes WHERE id = ${nId};`);
    }
    const noteSuffix =
      dialect === 'postgresql'
        ? ' ON CONFLICT (id) DO UPDATE SET pinned = EXCLUDED.pinned, content = EXCLUDED.content, updated_at = EXCLUDED.updated_at;'
        : ';';

    lines.push(
      `INSERT INTO strategic_notes (id, owner_id, tag, title, content, pinned, brief_title, updated_at) VALUES (` +
        [
          nId,
          escapeAnsiSqlLiteral(note.ownerId, 128),
          escapeAnsiSqlLiteral(note.tag, 20),
          escapeAnsiSqlLiteral(note.title, 160),
          escapeAnsiSqlLiteral(note.content, 3000),
          note.pinned ? 'TRUE' : 'FALSE',
          escapeAnsiSqlLiteral(note.briefTitle ?? '', 240),
          formatAnsiTimestampLiteral(note.updatedAt),
        ].join(', ') +
        `)${noteSuffix}`,
    );
  }

  lines.push('', 'COMMIT;', '');
  return lines.join('\n');
}

const DEMO_REFERENCE_BRIEF: ResearchBrief = {
  id: 'vb_demo_intercom',
  createdAt: '2026-12-30T18:00:00.000Z',
  language: 'es',
  targetSubject: 'Intercom Fin AI',
  competitors: ['Zendesk AI', 'Sierra AI'],
  industry: 'SaaS Comunicación y Atención Híbrida',
  strategicLens: 'communication-enablement',
  title: 'Referencia Relacional: Intercom Fin AI vs. Zendesk AI',
  executiveSummary:
    'Dataset relacional de demostración para probar consultas ANSI SQL y PostgreSQL sobre matrices SWOT, hechos citados y guiones humano-bot.',
  monetizationAdvisoryNote:
    'Consultoría de alineación conversacional B2B con retorno recurrente mensual.',
  keyMetrics: [],
  citedFacts: [
    {
      category: 'Precios SaaS',
      claim: 'Cobro de $0.99 por resolución verificada del agente IA',
      evidence: 'Modelo orientado a resultados frente a licencias fijas tradicionales.',
      citationIndices: [],
    },
    {
      category: 'Arquitectura',
      claim: 'Bandeja compartida con traspaso instantáneo bot a especialista humano',
      evidence: 'Conserva el historial completo sin obligar al cliente a repetir su consulta.',
      citationIndices: [],
    },
  ],
  recentNews: [],
  comparisonColumns: ['Intercom Fin AI', 'Zendesk AI'],
  comparisonRows: [
    {
      dimension: 'Modelo de cobro IA',
      cells: [
        { entity: 'Intercom Fin AI', value: '$0.99 / resolución confirmada' },
        { entity: 'Zendesk AI', value: 'Add-on por asiento + cuota de resoluciones' },
      ],
      strategicTakeaway: 'Menor barrera de entrada inicial en despliegues híbridos.',
    },
  ],
  swot: {
    strengths: [
      {
        title: 'Consola unificada para agentes humanos y bots',
        detail: 'Entrenamiento RAG y supervisión humana desde el mismo flujo.',
        implication: 'Posicionar ahorro de tiempo operativo en ventas.',
        citationIndices: [],
      },
    ],
    weaknesses: [
      {
        title: 'Variabilidad de gasto en picos estacionales',
        detail: 'El pago por resolución exige alertas de consumo.',
        implication: 'Incluir auditoría mensual de intenciones.',
        citationIndices: [],
      },
    ],
    opportunities: [
      {
        title: 'Servicio B2B de optimización de prompts y guiones',
        detail: 'Alta demanda empresarial para evitar contradicciones entre ventas y bots.',
        implication: 'Ofrecer retainer mensual de gobernanza conversacional.',
        citationIndices: [],
      },
    ],
    threats: [
      {
        title: 'Empaquetado agresivo en suites CRM corporativas',
        detail: 'Competidores incluyen bots básicos sin coste adicional inicial.',
        implication: 'Demostrar precisión con citas verificadas.',
        citationIndices: [],
      },
    ],
  },
  communicationPlaybook: {
    humanPositioningSummary: 'Combinar velocidad factual del bot con empatía humana.',
    toneGuidelines: ['Verificable, conciso y transparente'],
    humanTalkTracks: [
      {
        scenario: 'Objeción sobre pérdida de trato humano',
        recommendedResponse:
          'El bot atiende dudas repetitivas en 3 segundos y pasa a un asesor humano con todo el contexto ante cualquier caso sensible.',
        proofPoint: 'Traspaso contextual sin fricción.',
        citationIndices: [],
      },
    ],
    botSystemPrompt:
      'Responde solo con hechos verificados y transfiere a especialista humano ante negociación contractual.',
    botGuardrails: ['Prohibido inventar tarifas'],
    botFaqPairs: [
      {
        userIntent: '¿Puedo hablar con una persona real?',
        groundedBotReply:
          'Por supuesto, transfiero ahora mismo tu conversación con el resumen completo a un especialista.',
        escalationRule: 'Escalar en 1 turno cuando el cliente pide atención humana.',
        citationIndices: [],
      },
    ],
  },
  sources: [],
};

/**
 * Executes deterministic in-memory ANSI SQL / PostgreSQL analytical preset queries
 * over the user's normalized research briefs and strategic notes in O(N) time.
 */
export function executeRelationalPresetQuery(
  queryId: RelationalPresetQueryId,
  briefs: ResearchBrief[],
  notes: StrategicNoteItem[],
  dialect: SqlDialectMode = 'postgresql',
  filterQuadrant: 'ALL' | 'STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT' = 'ALL',
): RelationalQueryResult {
  const usingSampleDataset = briefs.length === 0;
  const activeBriefs = usingSampleDataset ? [DEMO_REFERENCE_BRIEF] : briefs;

  if (queryId === 'swot_matrix_join') {
    const whereClause =
      filterQuadrant === 'ALL'
        ? ''
        : `\nWHERE s.quadrant = ${escapeAnsiSqlLiteral(filterQuadrant, 16)}`;
    const sql = [
      `SELECT`,
      `  b.target_subject,`,
      `  s.quadrant,`,
      `  s.title,`,
      `  s.implication`,
      `FROM brief_swot_items AS s`,
      `INNER JOIN research_briefs AS b`,
      `  ON b.id = s.brief_id${whereClause}`,
      `ORDER BY b.created_at DESC, s.quadrant ASC;`,
    ].join('\n');

    const rows: Array<Array<string | number | boolean>> = [];
    for (const b of activeBriefs) {
      const pairs: Array<['STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT', ResearchBrief['swot']['strengths']]> = [
        ['STRENGTH', b.swot.strengths],
        ['WEAKNESS', b.swot.weaknesses],
        ['OPPORTUNITY', b.swot.opportunities],
        ['THREAT', b.swot.threats],
      ];
      for (const [quad, list] of pairs) {
        if (filterQuadrant !== 'ALL' && quad !== filterQuadrant) continue;
        for (const item of list) {
          rows.push([b.targetSubject, quad, item.title, item.implication]);
        }
      }
    }

    return {
      sql,
      columns: ['target_subject', 'quadrant', 'title', 'implication'],
      rows,
      rowCount: rows.length,
      usingSampleDataset,
    };
  }

  if (queryId === 'human_bot_alignment') {
    const sql = [
      `SELECT`,
      `  b.target_subject,`,
      `  c.channel,`,
      `  c.scenario_or_intent,`,
      `  c.proof_or_handoff`,
      `FROM brief_communication_rules AS c`,
      `INNER JOIN research_briefs AS b`,
      `  ON b.id = c.brief_id`,
      `ORDER BY c.channel ASC, b.target_subject ASC;`,
    ].join('\n');

    const rows: Array<Array<string | number | boolean>> = [];
    for (const b of activeBriefs) {
      for (const t of b.communicationPlaybook?.humanTalkTracks ?? []) {
        rows.push([b.targetSubject, 'HUMAN_TEAM', t.scenario, t.proofPoint]);
      }
      for (const f of b.communicationPlaybook?.botFaqPairs ?? []) {
        rows.push([b.targetSubject, 'AI_BOT', f.userIntent, f.escalationRule]);
      }
    }

    return {
      sql,
      columns: ['target_subject', 'channel', 'scenario_or_intent', 'proof_or_handoff'],
      rows,
      rowCount: rows.length,
      usingSampleDataset,
    };
  }

  if (queryId === 'facts_by_category') {
    const sql = [
      `SELECT`,
      `  f.category,`,
      `  COUNT(*) AS total_facts,`,
      `  MIN(b.target_subject) AS sample_subject`,
      `FROM brief_cited_facts AS f`,
      `INNER JOIN research_briefs AS b`,
      `  ON b.id = f.brief_id`,
      `GROUP BY f.category`,
      `ORDER BY total_facts DESC, f.category ASC;`,
    ].join('\n');

    const grouped = new Map<string, { count: number; minSubject: string }>();
    for (const b of activeBriefs) {
      for (const f of b.citedFacts) {
        const key = f.category || 'General';
        const cur = grouped.get(key);
        if (!cur) {
          grouped.set(key, { count: 1, minSubject: b.targetSubject });
        } else {
          cur.count += 1;
          if (b.targetSubject.localeCompare(cur.minSubject) < 0) {
            cur.minSubject = b.targetSubject;
          }
        }
      }
    }

    const rows = Array.from(grouped.entries())
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .map(([cat, info]) => [cat, info.count, info.minSubject]);

    return {
      sql,
      columns: ['category', 'total_facts', 'sample_subject'],
      rows,
      rowCount: rows.length,
      usingSampleDataset,
    };
  }

  if (queryId === 'pinned_notes_order') {
    const coalesceExpr =
      dialect === 'postgresql'
        ? `COALESCE(NULLIF(n.brief_title, ''), 'Standalone')`
        : `CASE WHEN n.brief_title = '' THEN 'Standalone' ELSE n.brief_title END`;
    const sql = [
      `SELECT`,
      `  n.tag,`,
      `  n.title,`,
      `  n.pinned,`,
      `  ${coalesceExpr} AS source_brief`,
      `FROM strategic_notes AS n`,
      `ORDER BY n.pinned DESC, n.updated_at DESC`,
      `FETCH FIRST 40 ROWS ONLY;`,
    ].join('\n');

    const rows = [...notes]
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      })
      .slice(0, 40)
      .map((n) => [n.tag, n.title, n.pinned, n.briefTitle || 'Standalone']);

    return {
      sql,
      columns: ['tag', 'title', 'pinned', 'source_brief'],
      rows,
      rowCount: rows.length,
      usingSampleDataset: false,
    };
  }

  // competitor_benchmark
  const sql = [
    `SELECT`,
    `  b.target_subject,`,
    `  m.dimension,`,
    `  m.entity_name,`,
    `  m.entity_value`,
    `FROM brief_competitor_matrix AS m`,
    `INNER JOIN research_briefs AS b`,
    `  ON b.id = m.brief_id`,
    `ORDER BY m.dimension ASC, m.entity_name ASC;`,
  ].join('\n');

  const rows: Array<Array<string | number | boolean>> = [];
  for (const b of activeBriefs) {
    for (const r of b.comparisonRows) {
      for (const c of r.cells) {
        rows.push([b.targetSubject, r.dimension, c.entity, c.value]);
      }
    }
  }

  return {
    sql,
    columns: ['target_subject', 'dimension', 'entity_name', 'entity_value'],
    rows,
    rowCount: rows.length,
    usingSampleDataset,
  };
}
