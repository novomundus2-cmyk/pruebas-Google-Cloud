import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Pin,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type {
  BriefLanguage,
  NoteCategoryTag,
  StrategicNoteItem,
} from '../types/brief';
import {
  NOTE_CONTENT_MAX_LEN,
  NOTE_TITLE_MAX_LEN,
  validateAndSanitizeNoteDraft,
} from '../utils/briefUtils';

interface StrategicNotesPanelProps {
  language: BriefLanguage;
  notes: StrategicNoteItem[];
  isCloudSynced: boolean;
  isLoadingNotes: boolean;
  hasWorkspaceToken: boolean;
  onCreateNote: (draft: {
    title: string;
    content: string;
    tag: NoteCategoryTag;
    pinned: boolean;
    briefTitle?: string;
  }) => Promise<void>;
  onTogglePin: (note: StrategicNoteItem) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onTryImportEnterpriseKeep?: () => Promise<void>;
  isImportingKeep?: boolean;
  keepImportNotice?: string | null;
}

const TAG_LABELS: Record<NoteCategoryTag, { es: string; en: string }> = {
  swot: { es: 'SWOT / FODA', en: 'SWOT Matrix' },
  'human-comms': { es: 'Equipo Humano', en: 'Human Sales/CX' },
  'bot-prompt': { es: 'Prompts Bot', en: 'Bot Prompts' },
  competitor: { es: 'Competidores', en: 'Competitors' },
  monetization: { es: 'Monetización', en: 'Monetization' },
};

export const StrategicNotesPanel: React.FC<StrategicNotesPanelProps> = ({
  language,
  notes,
  isCloudSynced,
  isLoadingNotes,
  hasWorkspaceToken,
  onCreateNote,
  onTogglePin,
  onDeleteNote,
  onTryImportEnterpriseKeep,
  isImportingKeep = false,
  keepImportNotice = null,
}) => {
  const isEs = language === 'es';
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tag, setTag] = useState<NoteCategoryTag>('swot');
  const [pinned, setPinned] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [filterTag, setFilterTag] = useState<'all' | NoteCategoryTag>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((note) => {
      if (filterTag !== 'all' && note.tag !== filterTag) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q) ||
        note.briefTitle.toLowerCase().includes(q)
      );
    });
  }, [notes, filterTag, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const checked = validateAndSanitizeNoteDraft(
      { title, content, tag, pinned },
      language,
    );
    if (!checked.valid || !checked.sanitized) {
      setFormError(checked.error || 'Invalid note.');
      return;
    }

    setIsSaving(true);
    try {
      await onCreateNote(checked.sanitized);
      setTitle('');
      setContent('');
      setPinned(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save note.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyNote = async (note: StrategicNoteItem) => {
    const text = `${note.title}\n\n${note.content}`;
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
    setCopiedId(note.id);
    setTimeout(() => setCopiedId((prev) => (prev === note.id ? null : prev)), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Keep-Style Quick Note Composer (Single-Elevation Card) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? 'Notas Estratégicas estilo Keep (Cloud Firestore)'
                : 'Keep-Style Strategic Notes & Checklists (Cloud Firestore)'}
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {isCloudSynced
                ? isEs
                  ? 'Sincronización privada activa en Cloud Firestore (/notes) · Cifrado y aislado por UID.'
                  : 'Private Cloud Firestore sync active (/notes) · Isolated strictly to your Google UID.'
                : isEs
                  ? 'Almacenamiento privado local activo · Inicia sesión con Google para sincronizar tus notas en Cloud Firestore.'
                  : 'Private local storage active · Sign in with Google to sync notes to Cloud Firestore.'}
            </p>
          </div>

          {hasWorkspaceToken && onTryImportEnterpriseKeep && (
            <button
              type="button"
              onClick={onTryImportEnterpriseKeep}
              disabled={isImportingKeep}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 self-start min-h-[38px]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isImportingKeep ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {isEs ? 'Importar Google Keep Enterprise' : 'Import Enterprise Keep'}
              </span>
            </button>
          )}
        </div>

        {/* Transparent Workspace Keep API Notice */}
        <div className="border-t border-slate-200 pt-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-400">
          {keepImportNotice ? (
            <p>{keepImportNotice}</p>
          ) : (
            <p>
              {isEs
                ? 'Compatibilidad Google Keep: La API oficial keep.googleapis.com está restringida por Google exclusivamente a dominios corporativos Workspace Enterprise con delegación de dominio. Este tablero ofrece la experiencia rápida de notas fijadas estilo Keep respaldada en tu propio Cloud Firestore para cualquier cuenta @gmail.com o corporativa.'
                : 'Google Keep compatibility: Google restricts keep.googleapis.com exclusively to Workspace Enterprise domains with Domain-Wide Delegation. This board delivers fast Keep-style pinned notes backed by your private Cloud Firestore database for both @gmail.com and corporate accounts.'}
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800" noValidate>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-7">
              <label
                htmlFor="note-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEs ? 'Título de la nota *' : 'Note headline *'}
              </label>
              <input
                id="note-title-input"
                type="text"
                maxLength={NOTE_TITLE_MAX_LEN}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  isEs
                    ? 'Ej. Argumentario frente a Zendesk para equipo comercial y bot...'
                    : 'e.g. Key objection reply vs. Zendesk for human reps & chatbot...'
                }
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[40px]"
              />
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="note-tag-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEs ? 'Categoría estratégica' : 'Strategic category'}
              </label>
              <select
                id="note-tag-select"
                value={tag}
                onChange={(e) => setTag(e.target.value as NoteCategoryTag)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[40px]"
              >
                {(Object.keys(TAG_LABELS) as NoteCategoryTag[]).map((k) => (
                  <option key={k} value={k}>
                    {isEs ? TAG_LABELS[k].es : TAG_LABELS[k].en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="note-content-textarea"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEs ? 'Contenido o checklist de acción *' : 'Note body or action checklist *'}
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {content.length} / {NOTE_CONTENT_MAX_LEN}
              </span>
            </div>
            <textarea
              id="note-content-textarea"
              rows={3}
              maxLength={NOTE_CONTENT_MAX_LEN}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                isEs
                  ? 'Escribe hallazgos verificados, ideas de monetización, prompts del bot o tareas para el cliente...'
                  : 'Write verified takeaways, monetization angles, bot guardrails, or client follow-ups...'
              }
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {formError && (
            <p
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span>{isEs ? 'Fijar arriba en el tablero' : 'Pin to top of board'}</span>
            </label>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px] disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isSaving
                  ? isEs
                    ? 'Guardando...'
                    : 'Saving...'
                  : isEs
                    ? 'Guardar nota'
                    : 'Save note'}
              </span>
            </button>
          </div>
        </form>
      </section>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
          role="group"
          aria-label={isEs ? 'Filtrar notas por categoría' : 'Filter notes by category'}
        >
          <button
            type="button"
            onClick={() => setFilterTag('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              filterTag === 'all'
                ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {isEs ? `Todas (${notes.length})` : `All (${notes.length})`}
          </button>
          {(Object.keys(TAG_LABELS) as NoteCategoryTag[]).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilterTag(k)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterTag === k
                  ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {isEs ? TAG_LABELS[k].es : TAG_LABELS[k].en}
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
            placeholder={isEs ? 'Buscar en tus notas...' : 'Search your notes...'}
            aria-label={isEs ? 'Buscar notas estratégicas' : 'Search strategic notes'}
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 min-h-[36px]"
          />
        </div>
      </div>

      {/* Notes Grid (Single-Elevation Cards on Canvas) */}
      {isLoadingNotes ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-40 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : filteredNotes.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-10 text-center space-y-2 dark:border-slate-800 dark:bg-slate-900">
          <StickyNote className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {notes.length === 0
              ? isEs
                ? 'Aún no tienes notas estratégicas guardadas'
                : 'No strategic notes saved yet'
              : isEs
                ? 'Ninguna nota coincide con tu búsqueda'
                : 'No notes match your current filter'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEs
              ? 'Crea una nota rápida arriba o pulsa "Guardar en Notas / Keep" desde cualquier informe generado.'
              : 'Create a note above or click "Save to Notes / Keep" inside any generated research brief.'}
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredNotes.map((note) => (
            <article
              key={note.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 space-y-4"
            >
              <div className="space-y-2">
                {/* Zero-Pill Unboxed Metadata */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-medium text-blue-600 dark:text-blue-400">
                    {isEs ? TAG_LABELS[note.tag]?.es : TAG_LABELS[note.tag]?.en}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {note.updatedAt.slice(0, 10)}
                  </span>
                  {note.pinned && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        {isEs ? 'Fijada' : 'Pinned'}
                      </span>
                    </>
                  )}
                </div>

                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {note.title}
                </h2>

                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {note.content}
                </p>
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                {note.briefTitle && (
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {isEs ? 'Fuente' : 'Brief'}: {note.briefTitle}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onTogglePin(note)}
                    aria-label={
                      note.pinned
                        ? `Unpin '${note.title}'`
                        : `Pin '${note.title}'`
                    }
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      note.pinned
                        ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-400 dark:hover:bg-amber-950/40'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {note.pinned
                        ? isEs
                          ? 'Desfijar'
                          : 'Unpin'
                        : isEs
                          ? 'Fijar'
                          : 'Pin'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleCopyNote(note)}
                      aria-label={`Copy '${note.title}'`}
                      className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      {copiedId === note.id ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                          <span>{isEs ? 'Copiada' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isEs ? 'Copiar' : 'Copy'}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteNote(note.id)}
                      aria-label={`Delete '${note.title}'`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
