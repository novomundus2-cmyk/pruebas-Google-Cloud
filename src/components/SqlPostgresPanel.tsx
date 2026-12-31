import React, { useMemo, useState } from 'react';
import { Check, Copy, Database, Download } from 'lucide-react';
import type {
  BriefLanguage,
  ResearchBrief,
  StrategicNoteItem,
} from '../types/brief';
import {
  buildPostgresAnsiSchemaDdl,
  compileWorkspaceToPostgresAnsiSql,
  executeRelationalPresetQuery,
  type RelationalPresetQueryId,
  type SqlDialectMode,
} from '../utils/sqlPostgresEngine';
import { downloadSqlScript } from '../utils/exportService';

interface SqlPostgresPanelProps {
  language: BriefLanguage;
  briefs: ResearchBrief[];
  notes: StrategicNoteItem[];
}

export const SqlPostgresPanel: React.FC<SqlPostgresPanelProps> = ({
  language,
  briefs,
  notes,
}) => {
  const isEs = language === 'es';
  const [dialect, setDialect] = useState<SqlDialectMode>('postgresql');
  const [activeQuery, setActiveQuery] = useState<RelationalPresetQueryId>('swot_matrix_join');
  const [swotQuadrantFilter, setSwotQuadrantFilter] = useState<
    'ALL' | 'STRENGTH' | 'WEAKNESS' | 'OPPORTUNITY' | 'THREAT'
  >('ALL');
  const [viewMode, setViewMode] = useState<'workbench' | 'ddl'>('workbench');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const queryResult = useMemo(
    () =>
      executeRelationalPresetQuery(
        activeQuery,
        briefs,
        notes,
        dialect,
        swotQuadrantFilter,
      ),
    [activeQuery, briefs, notes, dialect, swotQuadrantFilter],
  );

  const fullSqlScript = useMemo(
    () => compileWorkspaceToPostgresAnsiSql(briefs, notes, dialect),
    [briefs, notes, dialect],
  );

  const schemaDdl = useMemo(() => buildPostgresAnsiSchemaDdl(dialect), [dialect]);

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const presetButtons: Array<{ id: RelationalPresetQueryId; es: string; en: string }> = [
    {
      id: 'swot_matrix_join',
      es: 'JOIN Matriz SWOT',
      en: 'SWOT Matrix JOIN',
    },
    {
      id: 'human_bot_alignment',
      es: 'JOIN Humano + Bots',
      en: 'Human + Bot JOIN',
    },
    {
      id: 'facts_by_category',
      es: 'GROUP BY Hechos Citados',
      en: 'Cited Facts GROUP BY',
    },
    {
      id: 'competitor_benchmark',
      es: 'JOIN Comparativa',
      en: 'Competitor Matrix JOIN',
    },
    {
      id: 'pinned_notes_order',
      es: 'Notas Fijadas (FETCH FIRST)',
      en: 'Pinned Notes (ANSI FETCH)',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header, Dialect Switcher & .sql Export (Single-Elevation Card) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? 'Estudio Relacional PostgreSQL 16 y ANSI SQL (ISO/IEC 9075)'
                : 'PostgreSQL 16 & ANSI SQL (ISO/IEC 9075) Relational Studio'}
            </h1>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-3xl">
              {isEs
                ? 'Normaliza automáticamente tus informes de mercado, matrices SWOT, guiones humano-bot y notas estratégicas a tercera forma normal (3NF) con consultas ANSI SQL en memoria y exportación directa .sql lista para PostgreSQL, pgAdmin, DBeaver o Data Warehouses.'
                : 'Automatically normalizes your research briefs, SWOT matrices, human-bot playbooks, and strategic notes into 3NF tables with instant in-memory ANSI SQL queries and transactional .sql export for PostgreSQL.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              downloadSqlScript(
                fullSqlScript,
                dialect === 'postgresql'
                  ? 'vantagebrief-postgresql16.sql'
                  : 'vantagebrief-ansi-sql2016.sql',
              )
            }
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {dialect === 'postgresql'
                ? isEs
                  ? 'Descargar Script PostgreSQL (.sql)'
                  : 'Download PostgreSQL (.sql)'
                : isEs
                  ? 'Descargar Script ANSI SQL (.sql)'
                  : 'Download ANSI SQL (.sql)'}
            </span>
          </button>
        </div>

        {/* Dialect & View Mode Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {isEs ? 'Estándar SQL:' : 'SQL Standard:'}
            </span>
            <div
              className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
              role="group"
              aria-label="SQL dialect selector"
            >
              <button
                type="button"
                onClick={() => setDialect('postgresql')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dialect === 'postgresql'
                    ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                PostgreSQL 16 (UPSERT)
              </button>
              <button
                type="button"
                onClick={() => setDialect('ansi')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  dialect === 'ansi'
                    ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                ANSI SQL-2016 Estricto
              </button>
            </div>
          </div>

          <div
            className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'workbench'}
              onClick={() => setViewMode('workbench')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'workbench'
                  ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {isEs ? 'Consultas Analíticas SQL' : 'Analytical SQL Queries'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'ddl'}
              onClick={() => setViewMode('ddl')}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'ddl'
                  ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {isEs ? 'Esquema 3NF DDL + Inserts' : '3NF DDL & Inserts'}
            </button>
          </div>
        </div>
      </section>

      {viewMode === 'workbench' ? (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {presetButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setActiveQuery(btn.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeQuery === btn.id
                      ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {isEs ? btn.es : btn.en}
                </button>
              ))}
            </div>

            {activeQuery === 'swot_matrix_join' && (
              <select
                value={swotQuadrantFilter}
                onChange={(e) =>
                  setSwotQuadrantFilter(
                    e.target.value as
                      | 'ALL'
                      | 'STRENGTH'
                      | 'WEAKNESS'
                      | 'OPPORTUNITY'
                      | 'THREAT',
                  )
                }
                aria-label={isEs ? 'Filtrar cuadrante SWOT en SQL' : 'Filter SQL SWOT quadrant'}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-mono text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ALL">WHERE quadrant = ALL</option>
                <option value="STRENGTH">WHERE quadrant = &apos;STRENGTH&apos;</option>
                <option value="WEAKNESS">WHERE quadrant = &apos;WEAKNESS&apos;</option>
                <option value="OPPORTUNITY">WHERE quadrant = &apos;OPPORTUNITY&apos;</option>
                <option value="THREAT">WHERE quadrant = &apos;THREAT&apos;</option>
              </select>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {dialect === 'postgresql' ? 'PostgreSQL 16 / ANSI SQL' : 'ISO/IEC 9075 ANSI SQL'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {queryResult.rowCount} {isEs ? 'filas' : 'rows'}
                </span>
                {queryResult.usingSampleDataset && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {isEs
                        ? 'Mostrando dataset relacional de ejemplo (genera un informe para consultar tus propios datos)'
                        : 'Showing reference relational dataset (generate a brief to query your live data)'}
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleCopy('query_sql', queryResult.sql)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'query_sql' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>{isEs ? 'SQL copiado' : 'SQL copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isEs ? 'Copiar SELECT' : 'Copy SELECT'}</span>
                  </>
                )}
              </button>
            </div>

            <pre className="overflow-x-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {queryResult.sql}
            </pre>
          </div>

          {/* High-Density Relational Result Grid */}
          <div className="overflow-x-auto border-t border-slate-200 pt-4 dark:border-slate-800">
            {queryResult.rows.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                {isEs
                  ? '0 filas devueltas para esta consulta (añade una nota en Notas / Keep para poblar strategic_notes).'
                  : '0 rows returned for this query (create a note in Notes / Keep to populate strategic_notes).'}
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 font-mono text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    {queryResult.columns.map((col) => (
                      <th key={col} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {queryResult.rows.map((row, rIdx) => (
                    <tr
                      key={rIdx}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {row.map((cell, cIdx) => (
                        <td
                          key={cIdx}
                          className={`py-2.5 px-3 align-top text-slate-800 dark:text-slate-200 ${
                            typeof cell === 'number' || typeof cell === 'boolean'
                              ? 'font-mono tabular-nums'
                              : ''
                          }`}
                        >
                          {typeof cell === 'boolean' ? (cell ? 'TRUE' : 'FALSE') : String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {dialect === 'postgresql'
                  ? 'Esquema DDL + Transacción PostgreSQL 16'
                  : 'Esquema DDL + Transacción ANSI SQL-2016'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? '6 tablas normalizadas en 3NF con claves foráneas ON DELETE CASCADE, restricciones CHECK e índices B-Tree.'
                  : '6 normalized 3NF tables with ON DELETE CASCADE foreign keys, CHECK constraints, and B-Tree indexes.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                handleCopy('full_sql', briefs.length > 0 || notes.length > 0 ? fullSqlScript : schemaDdl)
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              {copiedKey === 'full_sql' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  <span>{isEs ? 'Script copiado' : 'Script copied'}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isEs ? 'Copiar DDL / SQL' : 'Copy DDL / SQL'}</span>
                </>
              )}
            </button>
          </div>

          <pre className="max-h-[460px] overflow-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
            {briefs.length > 0 || notes.length > 0 ? fullSqlScript : schemaDdl}
          </pre>
        </section>
      )}
    </div>
  );
};
