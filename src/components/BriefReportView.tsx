import React, { useCallback, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Presentation,
  Search,
  Share2,
  StickyNote,
} from 'lucide-react';
import type { GroundedSource, ResearchBrief, SwotItem } from '../types/brief';
import {
  downloadBotKnowledgePackJson,
  downloadBriefAsMarkdown,
  downloadBriefAsPdf,
  downloadBriefAsPostgresSql,
} from '../utils/exportService';

interface BriefReportViewProps {
  brief: ResearchBrief;
  canExportWorkspace: boolean;
  onExportSlides?: () => Promise<void>;
  onExportSheets?: () => Promise<void>;
  onSaveToNotes?: (brief: ResearchBrief) => Promise<void>;
  isExportingSlides?: boolean;
  isExportingSheets?: boolean;
  lastSlidesUrl?: string | null;
  lastSheetsUrl?: string | null;
}

type SectionFilter = 'all' | 'facts' | 'comparison' | 'swot' | 'comms' | 'news';
type CommsChannelFilter = 'both' | 'human' | 'bot';

const CitationLinks = React.memo<{
  indices: number[];
  sourceMap: ReadonlyMap<number, GroundedSource>;
}>(({ indices, sourceMap }) => {
  if (!indices || indices.length === 0 || sourceMap.size === 0) return null;
  return (
    <span className="ml-1.5 inline-flex flex-wrap items-center gap-1 font-mono text-[11px] tabular-nums">
      {indices.map((idx) => {
        const src = sourceMap.get(idx);
        if (!src) return null;
        return (
          <a
            key={idx}
            href={src.url}
            target="_blank"
            rel="noopener noreferrer"
            title={`${src.title} (${src.domain})`}
            className="text-blue-600 hover:text-blue-800 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
          >
            [{idx}]
          </a>
        );
      })}
    </span>
  );
});

export const BriefReportView: React.FC<BriefReportViewProps> = React.memo(({
  brief,
  canExportWorkspace,
  onExportSlides,
  onExportSheets,
  onSaveToNotes,
  isExportingSlides = false,
  isExportingSheets = false,
  lastSlidesUrl,
  lastSheetsUrl,
}) => {
  const isEs = brief.language === 'es';
  const [activeSection, setActiveSection] = useState<SectionFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [factCategory, setFactCategory] = useState<string>('ALL');
  const [commsFilter, setCommsFilter] = useState<CommsChannelFilter>('both');
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [isSharing, setIsSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [savedNoteDone, setSavedNoteDone] = useState(false);

  const sourceMap = useMemo(
    () => new Map(brief.sources.map((s) => [s.index, s])),
    [brief.sources],
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const factCategories = useMemo(() => {
    const set = new Set<string>();
    for (const f of brief.citedFacts) {
      if (f.category) set.add(f.category);
    }
    return ['ALL', ...Array.from(set)];
  }, [brief.citedFacts]);

  const filteredFacts = useMemo(() => {
    return brief.citedFacts.filter((f) => {
      const catOk = factCategory === 'ALL' || f.category === factCategory;
      if (!catOk) return false;
      if (!normalizedQuery) return true;
      return (
        f.claim.toLowerCase().includes(normalizedQuery) ||
        f.evidence.toLowerCase().includes(normalizedQuery) ||
        f.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [brief.citedFacts, factCategory, normalizedQuery]);

  const filteredNews = useMemo(() => {
    if (!normalizedQuery) return brief.recentNews;
    return brief.recentNews.filter(
      (n) =>
        n.headline.toLowerCase().includes(normalizedQuery) ||
        n.summary.toLowerCase().includes(normalizedQuery) ||
        n.sourceName.toLowerCase().includes(normalizedQuery),
    );
  }, [brief.recentNews, normalizedQuery]);

  const filterSwotItems = useCallback(
    (items: SwotItem[]) => {
      if (!normalizedQuery) return items;
      return items.filter(
        (i) =>
          i.title.toLowerCase().includes(normalizedQuery) ||
          i.detail.toLowerCase().includes(normalizedQuery) ||
          i.implication.toLowerCase().includes(normalizedQuery),
      );
    },
    [normalizedQuery],
  );

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = value;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    }
  };

  const handleCreateShareLink = async () => {
    setIsSharing(true);
    setShareError(null);
    try {
      const res = await fetch('/api/shares', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brief }),
      });
      const data = await res.json();
      if (!res.ok || !data.shareId) {
        throw new Error(data?.error || 'Could not generate shareable link.');
      }
      const fullUrl = `${window.location.origin}/?share=${encodeURIComponent(data.shareId)}`;
      setShareUrl(fullUrl);
      await handleCopyText('share_url', fullUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch (err) {
      setShareError(err instanceof Error ? err.message : 'Share link error.');
    } finally {
      setIsSharing(false);
    }
  };

  const showFacts = activeSection === 'all' || activeSection === 'facts';
  const showComparison = activeSection === 'all' || activeSection === 'comparison';
  const showSwot = activeSection === 'all' || activeSection === 'swot';
  const showComms = activeSection === 'all' || activeSection === 'comms';
  const showNews = activeSection === 'all' || activeSection === 'news';

  return (
    <article className="space-y-8">
      {/* Report Header & Export Action Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-medium text-blue-600 dark:text-blue-400">{brief.industry}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {new Date(brief.createdAt).toISOString().slice(0, 10)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {brief.sources.length} {isEs ? 'fuentes web citadas' : 'cited web sources'}
            </span>
            {brief.clientLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700 dark:text-slate-200">
                  {isEs ? 'Cliente' : 'Client'}: {brief.clientLabel}
                </span>
              </>
            )}
          </div>

          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {brief.title}
          </h1>
        </div>

        {/* Export & Sharing Controls */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => downloadBriefAsPdf(brief)}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEs ? 'Descargar PDF' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadBriefAsMarkdown(brief)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEs ? 'Descargar Markdown' : 'Download Markdown'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadBotKnowledgePackJson(brief)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEs ? 'Pack JSON Bot/Humano' : 'Bot & Human JSON'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadBriefAsPostgresSql(brief, 'postgresql')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <Database className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEs ? 'SQL Postgres / ANSI' : 'Postgres / ANSI .sql'}</span>
          </button>

          {onSaveToNotes && (
            <button
              type="button"
              onClick={async () => {
                await onSaveToNotes(brief);
                setSavedNoteDone(true);
                setTimeout(() => setSavedNoteDone(false), 2500);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
            >
              {savedNoteDone ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <StickyNote className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {savedNoteDone
                  ? isEs
                    ? 'Guardado en Notas'
                    : 'Saved to Notes'
                  : isEs
                    ? 'Guardar en Notas / Keep'
                    : 'Save to Notes / Keep'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={handleCreateShareLink}
            disabled={isSharing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
          >
            {shareCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {isSharing
                ? isEs
                  ? 'Generando enlace...'
                  : 'Creating link...'
                : shareCopied
                  ? isEs
                    ? 'Enlace copiado'
                    : 'Share link copied'
                  : isEs
                    ? 'Compartir enlace web'
                    : 'Share web link'}
            </span>
          </button>

          {canExportWorkspace && onExportSlides && (
            <button
              type="button"
              onClick={onExportSlides}
              disabled={isExportingSlides}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200 dark:hover:bg-blue-900/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
            >
              <Presentation className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isExportingSlides
                  ? isEs
                    ? 'Creando Google Slides...'
                    : 'Creating Google Slides...'
                  : isEs
                    ? 'Exportar a Google Slides'
                    : 'Export to Google Slides'}
              </span>
            </button>
          )}

          {canExportWorkspace && onExportSheets && (
            <button
              type="button"
              onClick={onExportSheets}
              disabled={isExportingSheets}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px] disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isExportingSheets
                  ? isEs
                    ? 'Creando Google Sheets...'
                    : 'Creating Google Sheet...'
                  : isEs
                    ? 'Exportar a Google Sheets'
                    : 'Export to Google Sheets'}
              </span>
            </button>
          )}
        </div>

        {/* Share / Workspace Export Status Links */}
        {(shareUrl || shareError || lastSlidesUrl || lastSheetsUrl) && (
          <div className="space-y-2 border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
            {shareUrl && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-200">
                <span className="truncate font-mono">{shareUrl}</span>
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap shrink-0"
                >
                  <span>{isEs ? 'Abrir vista pública' : 'Open shared brief'}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
            {shareError && (
              <p className="text-red-600 dark:text-red-400" role="alert">
                {shareError}
              </p>
            )}
            {lastSlidesUrl && (
              <div className="flex items-center justify-between gap-2 text-blue-700 dark:text-blue-300">
                <span>
                  {isEs
                    ? 'Presentación ejecutiva de 6 diapositivas creada en Google Slides.'
                    : '6-slide executive presentation created in Google Slides.'}
                </span>
                <a
                  href={lastSlidesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold hover:underline whitespace-nowrap shrink-0"
                >
                  <span>{isEs ? 'Abrir Google Slides' : 'Open Google Slides'}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
            {lastSheetsUrl && (
              <div className="flex items-center justify-between gap-2 text-emerald-700 dark:text-emerald-300">
                <span>
                  {isEs
                    ? 'Matriz comparativa, SWOT y FAQs exportadas a Google Sheets.'
                    : 'Comparison matrix, SWOT & bot FAQs exported to Google Sheets.'}
                </span>
                <a
                  href={lastSheetsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold hover:underline whitespace-nowrap shrink-0"
                >
                  <span>{isEs ? 'Abrir Google Sheets' : 'Open Google Sheets'}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>
        )}

        {/* Executive Summary & Commercial Value Advisory */}
        <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEs ? 'Resumen Ejecutivo' : 'Executive Summary'}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300 max-w-4xl">
              {brief.executiveSummary}
            </p>
          </div>

          {brief.monetizationAdvisoryNote && (
            <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                {isEs
                  ? 'Ángulo de Valor Comercial y Mejora Comunicativa'
                  : 'Commercial Value & Communication Opportunity'}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-300 max-w-4xl">
                {brief.monetizationAdvisoryNote}
              </p>
            </div>
          )}

          {/* Key Grounded Metrics Strip */}
          {brief.keyMetrics.length > 0 && (
            <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
              {brief.keyMetrics.map((m, idx) => (
                <div key={idx} className="space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{m.label}</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {m.value}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {m.context}
                    <CitationLinks indices={m.citationIndices} sourceMap={sourceMap} />
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section Filter Tabs & Search Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
          role="tablist"
          aria-label={isEs ? 'Secciones del informe' : 'Brief sections'}
        >
          {(
            [
              { id: 'all', label: isEs ? 'Todo el informe' : 'Full Brief' },
              { id: 'facts', label: isEs ? 'Hechos Citados' : 'Cited Facts' },
              { id: 'comparison', label: isEs ? 'Comparativa' : 'Comparison' },
              { id: 'swot', label: 'SWOT / FODA' },
              { id: 'comms', label: isEs ? 'Humano y Bots' : 'Human & Bots' },
              { id: 'news', label: isEs ? 'Noticias y Fuentes' : 'News & Sources' },
            ] as Array<{ id: SectionFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSection === tab.id}
              onClick={() => setActiveSection(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[34px] ${
                activeSection === tab.id
                  ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isEs ? 'Filtrar hallazgos, SWOT, FAQs...' : 'Filter facts, SWOT, FAQs...'}
            aria-label={isEs ? 'Filtrar contenido del informe' : 'Filter brief content'}
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[36px]"
          />
        </div>
      </div>

      {/* 1. Cited Market Facts */}
      {showFacts && (
        <section id="report-facts" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs
                  ? '01. Hechos Citados Verificados (Google Search)'
                  : '01. Grounded & Cited Market Facts'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Afirmaciones clave vinculadas directamente a fuentes web indexadas.'
                  : 'Factual claims backed by live Google Search citations.'}
              </p>
            </div>

            {factCategories.length > 2 && (
              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                {factCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFactCategory(cat)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      factCategory === cat
                        ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                  >
                    {cat === 'ALL' ? (isEs ? 'Todas' : 'All') : cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {filteredFacts.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {isEs
                ? 'Ningún hecho coincide con el filtro actual.'
                : 'No cited facts match your current filter.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredFacts.map((fact, idx) => (
                <div key={idx} className="py-3.5 first:pt-1 last:pb-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{fact.category}</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {fact.claim}
                    <CitationLinks indices={fact.citationIndices} sourceMap={sourceMap} />
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {fact.evidence}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. High-Density Competitor Comparison Matrix */}
      {showComparison && brief.comparisonRows.length > 0 && (
        <section id="report-matrix" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? '02. Matriz Comparativa de Competidores'
                : '02. Multi-Competitor Comparison Matrix'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs
                ? `Comparación directa entre ${brief.comparisonColumns.join(', ')}.`
                : `Side-by-side benchmark across ${brief.comparisonColumns.join(', ')}.`}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-3 pr-4 font-semibold whitespace-nowrap">
                    {isEs ? 'Dimensión' : 'Dimension'}
                  </th>
                  {brief.comparisonColumns.map((col, idx) => (
                    <th
                      key={idx}
                      className={`py-3 px-4 font-semibold whitespace-nowrap ${
                        idx === 0 ? 'text-blue-700 dark:text-blue-400' : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {col}
                    </th>
                  ))}
                  <th className="py-3 pl-4 font-semibold whitespace-nowrap">
                    {isEs ? 'Lectura Estratégica' : 'Strategic Takeaway'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {brief.comparisonRows.map((row, rIdx) => {
                  const map = new Map(row.cells.map((c) => [c.entity.toLowerCase(), c.value]));
                  return (
                    <tr
                      key={rIdx}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 pr-4 align-top font-semibold text-slate-900 dark:text-slate-100">
                        {row.dimension}
                      </td>
                      {brief.comparisonColumns.map((col, cIdx) => {
                        const val =
                          map.get(col.toLowerCase()) ?? row.cells[cIdx]?.value ?? '—';
                        return (
                          <td
                            key={cIdx}
                            className="py-3 px-4 align-top leading-relaxed text-slate-700 dark:text-slate-300"
                          >
                            {val}
                          </td>
                        );
                      })}
                      <td className="py-3 pl-4 align-top leading-relaxed font-medium text-slate-800 dark:text-slate-200">
                        {row.strategicTakeaway}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. Automated 4-Quadrant SWOT Analysis Matrix */}
      {showSwot && (
        <section id="report-swot" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? '03. Análisis FODA / SWOT Automatizado'
                : '03. Automated SWOT Analysis Matrix'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs
                ? 'Sintetizado a partir de hechos verificados en Google Search, noticias recientes y brechas frente a competidores.'
                : 'Synthesized directly from gathered Google Search facts, recent news catalysts, and competitor positioning.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-px bg-slate-200 sm:grid-cols-2 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {(
              [
                {
                  key: 'strengths',
                  heading: isEs ? 'Fortalezas (Strengths)' : 'Strengths (Internal)',
                  code: 'S',
                  accent: 'text-emerald-700 dark:text-emerald-400',
                  items: filterSwotItems(brief.swot.strengths),
                },
                {
                  key: 'weaknesses',
                  heading: isEs ? 'Debilidades (Weaknesses)' : 'Weaknesses (Internal)',
                  code: 'W',
                  accent: 'text-amber-700 dark:text-amber-400',
                  items: filterSwotItems(brief.swot.weaknesses),
                },
                {
                  key: 'opportunities',
                  heading: isEs ? 'Oportunidades (Opportunities)' : 'Opportunities (External)',
                  code: 'O',
                  accent: 'text-blue-700 dark:text-blue-400',
                  items: filterSwotItems(brief.swot.opportunities),
                },
                {
                  key: 'threats',
                  heading: isEs ? 'Amenazas (Threats)' : 'Threats (External)',
                  code: 'T',
                  accent: 'text-red-700 dark:text-red-400',
                  items: filterSwotItems(brief.swot.threats),
                },
              ] as const
            ).map((quad) => (
              <div key={quad.key} className="bg-white p-5 dark:bg-slate-900 space-y-3">
                <div className="flex items-baseline justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
                  <h3 className={`text-sm font-bold ${quad.accent}`}>{quad.heading}</h3>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {quad.code} · {quad.items.length}
                  </span>
                </div>

                {quad.items.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    {isEs ? 'Sin elementos para el filtro actual.' : 'No items match current filter.'}
                  </p>
                ) : (
                  <ul className="space-y-3.5">
                    {quad.items.map((item, idx) => (
                      <li key={idx} className="space-y-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                          <CitationLinks indices={item.citationIndices} sourceMap={sourceMap} />
                        </p>
                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.detail}
                        </p>
                        {item.implication && (
                          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {isEs ? 'Acción recomendada' : 'Strategic action'}: {item.implication}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 4. Enterprise Human & Bot Communication Playbook */}
      {showComms && brief.communicationPlaybook && (
        <section id="report-comms" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs
                  ? '04. Playbook de Comunicación Humana y de Bots'
                  : '04. Human & Conversational Bot Communication Playbook'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Alinea a tus equipos comerciales/soporte con tus agentes IA usando exactamente la misma evidencia verificada.'
                  : 'Align human sales & support teams with customer-facing bots using verified competitive evidence.'}
              </p>
            </div>

            <div
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800 self-start"
              role="group"
              aria-label="Communication channel filter"
            >
              {(
                [
                  { id: 'both', label: isEs ? 'Humano + Bots' : 'Human + Bots' },
                  { id: 'human', label: isEs ? 'Equipos Humanos' : 'Human Teams' },
                  { id: 'bot', label: isEs ? 'Bots e IA' : 'Bots & Agents' },
                ] as Array<{ id: CommsChannelFilter; label: string }>
              ).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setCommsFilter(ch.id)}
                  className={`rounded px-3 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    commsFilter === ch.id
                      ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {ch.label}
                </button>
              ))}
            </div>
          </div>

          {(commsFilter === 'both' || commsFilter === 'human') && (
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isEs
                    ? 'A. Comunicación Humana (Ventas, Soporte Ejecutivo y Liderazgo)'
                    : 'A. Human Team Battlecards (Sales, CX & Executive Messaging)'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {brief.communicationPlaybook.humanPositioningSummary}
                </p>
                {brief.communicationPlaybook.toneGuidelines.length > 0 && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {isEs ? 'Tono recomendado' : 'Tone principles'}:{' '}
                    {brief.communicationPlaybook.toneGuidelines.join(' · ')}
                  </p>
                )}
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {brief.communicationPlaybook.humanTalkTracks.map((track, idx) => {
                  const copyId = `human_${idx}`;
                  return (
                    <div key={idx} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {track.scenario}
                          <CitationLinks indices={track.citationIndices} sourceMap={sourceMap} />
                        </p>
                        <button
                          type="button"
                          onClick={() => handleCopyText(copyId, track.recommendedResponse)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800 dark:text-blue-400 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedKey === copyId ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isEs ? 'Copiado' : 'Copied'}</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isEs ? 'Copiar guion' : 'Copy script'}</span>
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                        “{track.recommendedResponse}”
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isEs ? 'Respaldo factual' : 'Verified proof point'}: {track.proofPoint}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(commsFilter === 'both' || commsFilter === 'bot') && (
            <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {isEs
                      ? 'B. Comunicación de Bots y Agentes IA (Prompt Verificado, Guardarraíles y Escalado)'
                      : 'B. Conversational Bot System Prompt, Guardrails & Human Escalation'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEs
                      ? 'Listo para pegar en tu chatbot web, WhatsApp Business, Intercom, Zendesk o agente RAG.'
                      : 'Ready to paste into your web chatbot, WhatsApp assistant, Intercom, Zendesk, or RAG agent.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleCopyText('bot_prompt', brief.communicationPlaybook.botSystemPrompt)
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 self-start"
                >
                  {copiedKey === 'bot_prompt' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span>{isEs ? 'Prompt copiado' : 'Prompt copied'}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isEs ? 'Copiar System Prompt' : 'Copy System Prompt'}</span>
                    </>
                  )}
                </button>
              </div>

              <pre className="overflow-x-auto rounded-lg bg-slate-100/80 p-4 font-mono text-xs leading-relaxed text-slate-800 whitespace-pre-wrap dark:bg-slate-950 dark:text-slate-200">
                {brief.communicationPlaybook.botSystemPrompt}
              </pre>

              {brief.communicationPlaybook.botGuardrails.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {isEs
                      ? 'Guardarraíles contra alucinaciones del bot'
                      : 'Bot Accuracy & Compliance Guardrails'}
                  </p>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {brief.communicationPlaybook.botGuardrails.map((g, idx) => (
                      <li key={idx}>• {g}</li>
                    ))}
                  </ul>
                </div>
              )}

              {brief.communicationPlaybook.botFaqPairs.length > 0 && (
                <div className="divide-y divide-slate-200 border-t border-slate-200 pt-3 dark:divide-slate-800 dark:border-slate-800">
                  {brief.communicationPlaybook.botFaqPairs.map((faq, idx) => (
                    <div key={idx} className="py-3 first:pt-1 last:pb-0 space-y-1">
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {isEs ? 'Pregunta / Intención' : 'User Intent'}: {faq.userIntent}
                        <CitationLinks indices={faq.citationIndices} sourceMap={sourceMap} />
                      </p>
                      <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                        {isEs ? 'Respuesta del Bot' : 'Grounded Bot Reply'}: {faq.groundedBotReply}
                      </p>
                      <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        {isEs ? 'Traspaso a especialista humano' : 'Human handoff rule'}:{' '}
                        {faq.escalationRule}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* 5. Recent News & Grounded Web Sources Bibliography */}
      {showNews && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs ? '05. Noticias y Señales Recientes' : '05. Recent News & Signals'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Eventos recientes que impactan posicionamiento y conversaciones con clientes.'
                  : 'Recent market events shaping positioning and customer conversations.'}
              </p>
            </div>

            {filteredNews.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isEs ? 'Sin noticias para el filtro actual.' : 'No news items match current filter.'}
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredNews.map((news, idx) => (
                  <div key={idx} className="py-3.5 first:pt-1 last:pb-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">{news.date}</span>
                      <span aria-hidden="true">·</span>
                      <span>{news.sourceName}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          news.impact === 'Positive'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : news.impact === 'Watch'
                              ? 'font-medium text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }
                      >
                        {news.impact}
                      </span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {news.headline}
                      <CitationLinks indices={news.citationIndices} sourceMap={sourceMap} />
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                      {news.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs ? '06. Fuentes Citadas' : '06. Cited Web Sources'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Enlaces verificados mediante Google Search Grounding.'
                  : 'Verified web citations extracted from Google Search Grounding.'}
              </p>
            </div>

            {brief.sources.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isEs
                  ? 'No se devolvieron enlaces externos específicos en esta consulta.'
                  : 'No external web citation URLs were returned for this query.'}
              </p>
            ) : (
              <ol className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {brief.sources.map((src) => (
                  <li key={src.index} className="py-2.5 first:pt-1 last:pb-1">
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-start justify-between gap-2 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      <span className="min-w-0">
                        <span className="mr-2 font-mono tabular-nums text-slate-400">
                          [{src.index}]
                        </span>
                        <span className="font-medium text-slate-800 group-hover:underline dark:text-slate-200">
                          {src.title}
                        </span>
                        <span className="ml-2 text-slate-400">· {src.domain}</span>
                      </span>
                      <ExternalLink
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400 group-hover:text-blue-600"
                        aria-hidden="true"
                      />
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      )}
    </article>
  );
});
