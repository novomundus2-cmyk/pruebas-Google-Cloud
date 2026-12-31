import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  Briefcase,
  Database,
  DollarSign,
  ExternalLink,
  FilePlus2,
  FolderOpen,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Presentation,
  RefreshCw,
  StickyNote,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BriefLanguage,
  NoteCategoryTag,
  ResearchBrief,
  StrategicLens,
  StrategicNoteItem,
} from '../types/brief';
import {
  buildQuickNoteFromBrief,
  validateAndSanitizeNoteDraft,
  validateBriefInput,
} from '../utils/briefUtils';
import {
  appendBriefSlidesToExistingDeck,
  exportBriefToGoogleSheets,
  exportBriefToGoogleSlides,
  fetchEnterpriseKeepNotes,
  listUserPresentations,
  trashWorkspaceFile,
  WorkspaceUnauthorizedError,
  type WorkspaceDeckItem,
} from '../services/googleWorkspaceService';
import {
  createCloudNote,
  deleteCloudBrief,
  deleteCloudNote,
  loadCloudBriefs,
  loadCloudNotes,
  saveCloudBrief,
  toggleCloudNotePin,
} from '../lib/firebaseDb';
import { BriefReportView } from './BriefReportView';
import { ConfirmationDialog } from './ConfirmationDialog';

// Lazy-loaded workspace panels for maximum initial bundle performance
const MonetizationPanel = lazy(() =>
  import('./MonetizationPanel').then((m) => ({ default: m.MonetizationPanel })),
);
const StrategicNotesPanel = lazy(() =>
  import('./StrategicNotesPanel').then((m) => ({ default: m.StrategicNotesPanel })),
);
const SqlPostgresPanel = lazy(() =>
  import('./SqlPostgresPanel').then((m) => ({ default: m.SqlPostgresPanel })),
);
const LearnFirebasePanel = lazy(() =>
  import('./LearnFirebasePanel').then((m) => ({ default: m.LearnFirebasePanel })),
);

interface AuthenticatedWorkspaceProps {
  user: User | null;
  token: string | null;
  onConnectWorkspace?: () => void;
  isConnectingWorkspace?: boolean;
  onRequireReauth: (reason: string) => void;
  onSignOut: () => void;
  language: BriefLanguage;
  onLanguageChange: (lang: BriefLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

type WorkspaceTab =
  | 'generator'
  | 'library'
  | 'notes'
  | 'sql'
  | 'slides'
  | 'monetization'
  | 'learn-firebase';

const STORAGE_KEY_PREFIX = 'vantagebrief_library_v1_';
const NOTES_STORAGE_KEY_PREFIX = 'vantagebrief_notes_v1_';

const TOPIC_SUGGESTIONS: Array<{
  subject: string;
  competitors: string;
  lens: StrategicLens;
}> = [
  {
    subject: 'Intercom',
    competitors: 'Zendesk, Sierra AI, Freshdesk',
    lens: 'communication-enablement',
  },
  {
    subject: 'HubSpot Service & Sales Hub',
    competitors: 'Salesforce, Pipedrive, Zoho CRM',
    lens: 'competitive-displacement',
  },
  {
    subject: 'ElevenLabs Conversational AI',
    competitors: 'OpenAI Realtime, Bland AI, Retell AI',
    lens: 'communication-enablement',
  },
  {
    subject: 'Shopify Enterprise B2B',
    competitors: 'Adobe Commerce, BigCommerce, Salesforce Commerce',
    lens: 'balanced',
  },
];

export const AuthenticatedWorkspace: React.FC<AuthenticatedWorkspaceProps> = ({
  user,
  token,
  onConnectWorkspace,
  isConnectingWorkspace = false,
  onRequireReauth,
  onSignOut,
  language,
  onLanguageChange,
  darkMode,
  onToggleDarkMode,
}) => {
  const isEs = language === 'es';
  const isCloudSynced = Boolean(user?.uid && user?.emailVerified);
  const userStorageKey = `${STORAGE_KEY_PREFIX}${user?.uid || 'default'}`;
  const notesStorageKey = `${NOTES_STORAGE_KEY_PREFIX}${user?.uid || 'default'}`;
  const syncedCloudUidRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('generator');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // Brief Form State
  const [targetSubject, setTargetSubject] = useState('');
  const [competitorsInput, setCompetitorsInput] = useState('');
  const [strategicLens, setStrategicLens] = useState<StrategicLens>('communication-enablement');
  const [briefLanguage, setBriefLanguage] = useState<BriefLanguage>(language);
  const [clientLabel, setClientLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Generation & Active Brief State
  const [isGenerating, setIsGenerating] = useState(false);
  const [activeBrief, setActiveBrief] = useState<ResearchBrief | null>(null);
  const [savedBriefs, setSavedBriefs] = useState<ResearchBrief[]>([]);

  // Strategic Notes (Keep-style) State
  const [notes, setNotes] = useState<StrategicNoteItem[]>([]);
  const [isLoadingNotes, setIsLoadingNotes] = useState(false);
  const [isImportingKeep, setIsImportingKeep] = useState(false);
  const [keepImportNotice, setKeepImportNotice] = useState<string | null>(null);

  // Workspace Export State
  const [isExportingSlides, setIsExportingSlides] = useState(false);
  const [isExportingSheets, setIsExportingSheets] = useState(false);
  const [lastSlidesUrl, setLastSlidesUrl] = useState<string | null>(null);
  const [lastSheetsUrl, setLastSheetsUrl] = useState<string | null>(null);
  const [workspaceFeedback, setWorkspaceFeedback] = useState<string | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  // Real Google Slides / Drive Browser State
  const [decks, setDecks] = useState<WorkspaceDeckItem[]>([]);
  const [isLoadingDecks, setIsLoadingDecks] = useState(false);
  const [decksError, setDecksError] = useState<string | null>(null);

  // Confirmation Dialog State for Mutating / Deleting Google Workspace Files
  const [pendingAction, setPendingAction] = useState<{
    type: 'append-slides' | 'trash-deck';
    deck: WorkspaceDeckItem;
  } | null>(null);
  const [isConfirmBusy, setIsConfirmBusy] = useState(false);

  useEffect(() => {
    setBriefLanguage(language);
  }, [language]);

  // Load local cache first for zero-latency paint
  useEffect(() => {
    try {
      const rawBriefs = localStorage.getItem(userStorageKey);
      if (rawBriefs) {
        const parsed = JSON.parse(rawBriefs);
        if (Array.isArray(parsed)) setSavedBriefs(parsed);
      }
      const rawNotes = localStorage.getItem(notesStorageKey);
      if (rawNotes) {
        const parsedNotes = JSON.parse(rawNotes);
        if (Array.isArray(parsedNotes)) setNotes(parsedNotes);
      }
    } catch {
      // Ignore corrupt cache
    }
  }, [userStorageKey, notesStorageKey]);

  const persistBriefsLocal = useCallback(
    (next: ResearchBrief[]) => {
      setSavedBriefs(next);
      try {
        localStorage.setItem(userStorageKey, JSON.stringify(next.slice(0, 30)));
      } catch {
        // Ignore storage quota issues
      }
    },
    [userStorageKey],
  );

  const persistNotesLocal = useCallback(
    (next: StrategicNoteItem[]) => {
      const sorted = [...next].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
      setNotes(sorted);
      try {
        localStorage.setItem(notesStorageKey, JSON.stringify(sorted.slice(0, 40)));
      } catch {
        // Ignore storage quota issues
      }
    },
    [notesStorageKey],
  );

  // Deduplicated one-time Cloud Firestore hydration per authenticated Google UID
  useEffect(() => {
    const uid = user?.uid;
    const verified = user?.emailVerified;
    if (!uid || !verified) {
      syncedCloudUidRef.current = null;
      return;
    }
    if (syncedCloudUidRef.current === uid) {
      return;
    }
    syncedCloudUidRef.current = uid;
    let cancelled = false;
    setIsLoadingNotes(true);

    Promise.all([loadCloudBriefs(), loadCloudNotes()])
      .then(([cloudBriefs, cloudNotes]) => {
        if (cancelled) return;
        if (cloudBriefs.length > 0) {
          persistBriefsLocal(cloudBriefs);
        }
        if (cloudNotes.length > 0) {
          persistNotesLocal(cloudNotes);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoadingNotes(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, user?.emailVerified, persistBriefsLocal, persistNotesLocal]);

  const fetchUserPresentations = useCallback(async () => {
    if (!token) return;
    setIsLoadingDecks(true);
    setDecksError(null);
    try {
      const files = await listUserPresentations(token);
      setDecks(files);
    } catch (err) {
      if (err instanceof WorkspaceUnauthorizedError) {
        onRequireReauth(
          isEs
            ? 'Tu sesión de Google Workspace caducó. Vuelve a conectar Google.'
            : 'Your Google Workspace token expired. Please reconnect your Google account.',
        );
        return;
      }
      setDecksError(err instanceof Error ? err.message : 'Failed to load presentations.');
    } finally {
      setIsLoadingDecks(false);
    }
  }, [token, onRequireReauth, isEs]);

  useEffect(() => {
    if (activeTab === 'slides' && token) {
      fetchUserPresentations();
    }
  }, [activeTab, token, fetchUserPresentations]);

  const handleGenerateBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setWorkspaceError(null);
    setWorkspaceFeedback(null);

    const validation = validateBriefInput({
      targetSubject,
      competitorsInput,
      strategicLens,
      language: briefLanguage,
      clientLabel,
    });

    if (!validation.valid) {
      setFormError(validation.error || 'Invalid input.');
      return;
    }

    setIsGenerating(true);
    setLastSlidesUrl(null);
    setLastSheetsUrl(null);

    try {
      const res = await fetch('/api/briefs/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetSubject: validation.sanitizedSubject,
          competitorsInput,
          strategicLens,
          language: briefLanguage,
          clientLabel: clientLabel.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.brief) {
        throw new Error(data?.error || 'Failed to generate research brief.');
      }

      const generated: ResearchBrief = data.brief;
      setActiveBrief(generated);
      persistBriefsLocal([generated, ...savedBriefs.filter((b) => b.id !== generated.id)]);
      if (isCloudSynced) {
        await saveCloudBrief(generated);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unexpected generation error.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExportToSlides = async () => {
    if (!activeBrief || !token) return;
    setIsExportingSlides(true);
    setWorkspaceError(null);
    try {
      const created = await exportBriefToGoogleSlides(activeBrief, token);
      setLastSlidesUrl(created.url);
    } catch (err) {
      if (err instanceof WorkspaceUnauthorizedError) {
        onRequireReauth(err.message);
        return;
      }
      setWorkspaceError(err instanceof Error ? err.message : 'Google Slides export failed.');
    } finally {
      setIsExportingSlides(false);
    }
  };

  const handleExportToSheets = async () => {
    if (!activeBrief || !token) return;
    setIsExportingSheets(true);
    setWorkspaceError(null);
    try {
      const created = await exportBriefToGoogleSheets(activeBrief, token);
      setLastSheetsUrl(created.url);
    } catch (err) {
      if (err instanceof WorkspaceUnauthorizedError) {
        onRequireReauth(err.message);
        return;
      }
      setWorkspaceError(err instanceof Error ? err.message : 'Google Sheets export failed.');
    } finally {
      setIsExportingSheets(false);
    }
  };

  const handleExecuteConfirmedWorkspaceAction = async () => {
    if (!pendingAction || !token) return;
    setIsConfirmBusy(true);
    setDecksError(null);
    setWorkspaceFeedback(null);
    try {
      if (pendingAction.type === 'trash-deck') {
        await trashWorkspaceFile(pendingAction.deck.id, token);
        setDecks((prev) => prev.filter((d) => d.id !== pendingAction.deck.id));
        setWorkspaceFeedback(
          isEs
            ? `Presentación "${pendingAction.deck.name}" movida a la papelera de Google Drive.`
            : `Moved "${pendingAction.deck.name}" to Google Drive trash.`,
        );
      } else if (pendingAction.type === 'append-slides' && activeBrief) {
        const res = await appendBriefSlidesToExistingDeck(
          activeBrief,
          pendingAction.deck.id,
          token,
        );
        setLastSlidesUrl(res.url);
        setWorkspaceFeedback(
          isEs
            ? `6 diapositivas del informe añadidas a "${pendingAction.deck.name}".`
            : `Appended 6 brief slides to "${pendingAction.deck.name}".`,
        );
      }
      setPendingAction(null);
    } catch (err) {
      if (err instanceof WorkspaceUnauthorizedError) {
        setPendingAction(null);
        onRequireReauth(err.message);
        return;
      }
      setDecksError(err instanceof Error ? err.message : 'Workspace operation failed.');
      setPendingAction(null);
    } finally {
      setIsConfirmBusy(false);
    }
  };

  const handleDeleteLocalBrief = async (id: string) => {
    const next = savedBriefs.filter((b) => b.id !== id);
    persistBriefsLocal(next);
    if (activeBrief?.id === id) {
      setActiveBrief(next[0] || null);
    }
    if (isCloudSynced) {
      await deleteCloudBrief(id);
    }
  };

  const handleCreateNote = useCallback(
    async (draft: {
      title: string;
      content: string;
      tag: NoteCategoryTag;
      pinned: boolean;
      briefTitle?: string;
    }) => {
      if (isCloudSynced) {
        const created = await createCloudNote(draft, language);
        if (created) {
          persistNotesLocal([created, ...notes]);
          return;
        }
      }
      const checked = validateAndSanitizeNoteDraft(draft, language);
      if (!checked.valid || !checked.sanitized) {
        throw new Error(checked.error || 'Invalid note.');
      }
      const nowIso = new Date().toISOString();
      const localNote: StrategicNoteItem = {
        id: `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: user?.uid || 'local_private_user',
        ...checked.sanitized,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      persistNotesLocal([localNote, ...notes]);
    },
    [isCloudSynced, language, notes, persistNotesLocal, user?.uid],
  );

  const handleQuickSaveBriefToNotes = useCallback(
    async (brief: ResearchBrief) => {
      const quick = buildQuickNoteFromBrief(brief);
      await handleCreateNote({
        ...quick,
        pinned: true,
      });
      setWorkspaceFeedback(
        isEs
          ? `Síntesis de "${brief.targetSubject}" guardada en Notas / Keep.`
          : `Saved "${brief.targetSubject}" executive takeaways to Notes / Keep.`,
      );
    },
    [handleCreateNote, isEs],
  );

  const handleToggleNotePin = useCallback(
    async (note: StrategicNoteItem) => {
      const nextPinned = !note.pinned;
      const nowIso = new Date().toISOString();
      persistNotesLocal(
        notes.map((n) =>
          n.id === note.id ? { ...n, pinned: nextPinned, updatedAt: nowIso } : n,
        ),
      );
      if (isCloudSynced) {
        await toggleCloudNotePin(note.id, nextPinned);
      }
    },
    [isCloudSynced, notes, persistNotesLocal],
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      persistNotesLocal(notes.filter((n) => n.id !== noteId));
      if (isCloudSynced) {
        await deleteCloudNote(noteId);
      }
    },
    [isCloudSynced, notes, persistNotesLocal],
  );

  const handleTryImportEnterpriseKeep = useCallback(async () => {
    if (!token) return;
    setIsImportingKeep(true);
    setKeepImportNotice(null);
    try {
      const outcome = await fetchEnterpriseKeepNotes(token);
      if (outcome.status === 'unauthorized') {
        onRequireReauth(
          isEs
            ? 'Tu sesión de Google Workspace caducó. Vuelve a conectar Google.'
            : 'Your Google Workspace session expired. Please reconnect Google.',
        );
        return;
      }
      if (outcome.status === 'enterprise_restricted') {
        setKeepImportNotice(
          isEs
            ? 'Aviso verificado: Google restringe keep.googleapis.com a cuentas corporativas Workspace Enterprise con Domain-Wide Delegation. Tus notas estratégicas siguen sincronizadas de forma privada en Cloud Firestore (/notes).'
            : 'Verified notice: Google restricts keep.googleapis.com to Workspace Enterprise domains with Domain-Wide Delegation. Your notes remain privately synced in Cloud Firestore (/notes).',
        );
        return;
      }
      for (const item of outcome.notes.slice(0, 5)) {
        await handleCreateNote({
          title: item.title,
          content: item.textContent,
          tag: 'swot',
          pinned: false,
          briefTitle: 'Google Keep Import',
        });
      }
      setKeepImportNotice(
        isEs
          ? `Se importaron ${outcome.notes.length} notas desde Google Keep Enterprise.`
          : `Imported ${outcome.notes.length} notes from Google Keep Enterprise.`,
      );
    } finally {
      setIsImportingKeep(false);
    }
  }, [token, onRequireReauth, isEs, handleCreateNote]);

  const startFreshBrief = () => {
    setActiveTab('generator');
    setActiveBrief(null);
    setFormError(null);
    setLastSlidesUrl(null);
    setLastSheetsUrl(null);
    setMobileSidebarOpen(false);
  };

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'generator',
      label: isEs ? 'Generador de Informes' : 'Brief Generator',
      icon: <FilePlus2 className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'library',
      label: isEs
        ? `Biblioteca (${savedBriefs.length})`
        : `Saved Briefs (${savedBriefs.length})`,
      icon: <FolderOpen className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'notes',
      label: isEs ? `Notas / Keep (${notes.length})` : `Notes / Keep (${notes.length})`,
      icon: <StickyNote className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'sql',
      label: 'SQL Postgres & ANSI',
      icon: <Database className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'slides',
      label: 'Google Slides',
      icon: <Presentation className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'monetization',
      label: isEs ? 'Monetización B2B' : 'B2B Monetization',
      icon: <DollarSign className="h-4 w-4" aria-hidden="true" />,
    },
    {
      id: 'learn-firebase',
      label: isEs ? 'Aprende Firebase' : 'Learn Firebase',
      icon: <BookOpen className="h-4 w-4" aria-hidden="true" />,
    },
  ];

  const breadcrumbLabel =
    activeTab === 'generator'
      ? isEs
        ? 'Generador en Vivo'
        : 'Live Research Briefs'
      : activeTab === 'library'
        ? isEs
          ? 'Biblioteca Guardada'
          : 'Saved Brief Library'
        : activeTab === 'notes'
          ? isEs
            ? 'Notas Estratégicas Keep'
            : 'Strategic Notes / Keep'
          : activeTab === 'sql'
            ? 'PostgreSQL 16 & ANSI SQL'
            : activeTab === 'slides'
              ? 'Google Slides Workspace'
              : activeTab === 'learn-firebase'
                ? isEs
                  ? 'Guía Interactiva Firebase'
                  : 'Interactive Firebase Guide'
                : isEs
                  ? 'Modelo Comercial B2B'
                  : 'B2B Commercial Model';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* 260px Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[264px] flex-col justify-between border-r border-slate-200 bg-white p-5 transition-transform duration-150 lg:static lg:translate-x-0 dark:border-slate-800 dark:bg-slate-900 ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
              VantageBrief
            </span>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation"
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <nav aria-label="Workspace sections" className="space-y-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileSidebarOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[40px] ${
                  activeTab === item.id
                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </nav>

          {/* SaaS Usage Credit Meter */}
          <div className="border-t border-slate-200 pt-4 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                {isEs ? 'Informes generados' : 'Briefs generated'}
              </span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {savedBriefs.length} / 120
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full bg-blue-600 transition-transform"
                style={{
                  width: `${Math.min(100, Math.max(4, (savedBriefs.length / 120) * 100))}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {token
                ? isEs
                  ? 'Plan Communication Pro · Google Slides activo'
                  : 'Communication Pro Tier · Google Slides active'
                : isEs
                  ? 'Modo Privado · PDF, Markdown y Enlaces activos'
                  : 'Private Mode · PDF, Markdown & Share Links active'}
            </p>
          </div>
        </div>

        {/* Sidebar Account & Utility Footer */}
        <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => onLanguageChange('es')}
                className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  isEs
                    ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-500'
                }`}
              >
                ES
              </button>
              <button
                type="button"
                onClick={() => onLanguageChange('en')}
                className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer ${
                  !isEs
                    ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                    : 'text-slate-500'
                }`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {user?.displayName || 'Workspace Analyst'}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user?.email || ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label={isEs ? 'Cerrar sesión' : 'Sign out'}
              title={isEs ? 'Cerrar sesión' : 'Sign out'}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean SaaS Breadcrumb Top Bar */}
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-2 text-slate-700 lg:hidden dark:border-slate-700 dark:text-slate-200"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <span>VantageBrief</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {breadcrumbLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={startFreshBrief}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[38px]"
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEs ? 'Nuevo Informe' : 'New Brief'}</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8 space-y-8">
          {workspaceError && (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
            >
              {workspaceError}
            </div>
          )}

          {workspaceFeedback && (
            <div
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              {workspaceFeedback}
            </div>
          )}

          {/* TAB 1: LIVE BRIEF GENERATOR & VIEWER */}
          {activeTab === 'generator' && (
            <div className="space-y-8">
              <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-5">
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    {isEs
                      ? 'Generador de Informe de Mercado, SWOT y Comunicación Humano-Bot'
                      : 'Live Market Brief, SWOT & Human-Bot Communication Generator'}
                  </h1>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isEs
                      ? 'Fundamentado en tiempo real con Google Search para compilar hechos citados, noticias, tabla comparativa, matriz FODA y guiones humanos + prompts para bots.'
                      : 'Powered by live Google Search grounding to compile cited facts, dated news, competitor tables, SWOT analysis, and aligned human & bot playbooks.'}
                  </p>
                </div>

                <form onSubmit={handleGenerateBrief} className="space-y-5" noValidate>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                    <div className="md:col-span-6">
                      <label
                        htmlFor="brief-target-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isEs
                          ? 'Empresa, producto o sector objetivo *'
                          : 'Target company, product, or market topic *'}
                      </label>
                      <input
                        id="brief-target-input"
                        type="text"
                        required
                        value={targetSubject}
                        onChange={(e) => setTargetSubject(e.target.value)}
                        placeholder={
                          isEs
                            ? 'Ej. Intercom, Stripe, Banca Digital B2B en España...'
                            : 'e.g. Intercom, Stripe, AI Customer Support Platforms...'
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[42px]"
                      />
                    </div>

                    <div className="md:col-span-6">
                      <label
                        htmlFor="brief-competitors-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isEs
                          ? 'Competidores específicos (opcional, separados por coma)'
                          : 'Specific competitors (optional, comma-separated)'}
                      </label>
                      <input
                        id="brief-competitors-input"
                        type="text"
                        value={competitorsInput}
                        onChange={(e) => setCompetitorsInput(e.target.value)}
                        placeholder={
                          isEs
                            ? 'Auto-detectar o escribir: Zendesk, Sierra AI, Freshdesk'
                            : 'Auto-discover or enter: Zendesk, Sierra AI, Freshdesk'
                        }
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[42px]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label
                        htmlFor="brief-lens-select"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isEs ? 'Enfoque estratégico' : 'Strategic focus lens'}
                      </label>
                      <select
                        id="brief-lens-select"
                        value={strategicLens}
                        onChange={(e) => setStrategicLens(e.target.value as StrategicLens)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[42px]"
                      >
                        <option value="communication-enablement">
                          {isEs
                            ? 'Comunicación Humana + Bots (Ventas y CX)'
                            : 'Human + Bot Communication Alignment'}
                        </option>
                        <option value="balanced">
                          {isEs
                            ? 'Análisis 360° Mercado y Competidores'
                            : '360° Market & Competitor Benchmark'}
                        </option>
                        <option value="competitive-displacement">
                          {isEs
                            ? 'Desplazamiento Competitivo y Objeciones'
                            : 'Competitive Displacement & Battlecards'}
                        </option>
                        <option value="market-entry">
                          {isEs
                            ? 'Entrada a Mercado y Monetización'
                            : 'Market Entry & Pricing Strategy'}
                        </option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="brief-client-input"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isEs
                          ? 'Empresa cliente / Marca blanca (opcional)'
                          : 'Client organization label (optional)'}
                      </label>
                      <input
                        id="brief-client-input"
                        type="text"
                        value={clientLabel}
                        onChange={(e) => setClientLabel(e.target.value)}
                        placeholder={isEs ? 'Ej. Cliente Corporativo S.A.' : 'e.g. Acme Enterprise'}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[42px]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="brief-lang-select"
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        {isEs ? 'Idioma del informe generado' : 'Generated brief language'}
                      </label>
                      <select
                        id="brief-lang-select"
                        value={briefLanguage}
                        onChange={(e) => setBriefLanguage(e.target.value as BriefLanguage)}
                        className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 min-h-[42px]"
                      >
                        <option value="es">Español (Ejecutivo B2B)</option>
                        <option value="en">English (Executive B2B)</option>
                      </select>
                    </div>
                  </div>

                  {/* Quick Topic Templates */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400">
                      {isEs ? 'Ejemplos rápidos:' : 'Quick examples:'}
                    </span>
                    {TOPIC_SUGGESTIONS.map((item) => (
                      <button
                        key={item.subject}
                        type="button"
                        onClick={() => {
                          setTargetSubject(item.subject);
                          setCompetitorsInput(item.competitors);
                          setStrategicLens(item.lens);
                          setFormError(null);
                        }}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {item.subject}
                      </button>
                    ))}
                  </div>

                  {formError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                    >
                      {formError}
                    </p>
                  )}

                  <div className="flex items-center justify-end border-t border-slate-200 pt-4 dark:border-slate-800">
                    <button
                      type="submit"
                      disabled={isGenerating}
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[44px] disabled:opacity-60"
                    >
                      <span>
                        {isGenerating
                          ? isEs
                            ? 'Investigando en Google Search y compilando SWOT...'
                            : 'Searching Google & compiling SWOT + Playbooks...'
                          : isEs
                            ? 'Generar Informe Verificado'
                            : 'Generate Grounded Brief'}
                      </span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Loading Skeleton */}
              {isGenerating && (
                <div
                  aria-live="polite"
                  className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5"
                >
                  <div className="space-y-2">
                    <p className="text-xs font-mono text-blue-600 dark:text-blue-400">
                      {isEs
                        ? 'EJECUTANDO BÚSQUEDA EN VIVO · EXTRACCIÓN DE CITAS · MATRIZ FODA · PLAYBOOK HUMANO-BOT'
                        : 'RUNNING GOOGLE SEARCH GROUNDING · EXTRACTING CITATIONS · COMPILING SWOT & BOT PLAYBOOK'}
                    </p>
                    <div className="h-7 w-2/3 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-20 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
                      />
                    ))}
                  </div>
                  <div className="h-44 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70" />
                </div>
              )}

              {/* Active Report Output */}
              {!isGenerating && activeBrief && (
                <BriefReportView
                  brief={activeBrief}
                  canExportWorkspace={Boolean(token)}
                  onExportSlides={handleExportToSlides}
                  onExportSheets={handleExportToSheets}
                  onSaveToNotes={handleQuickSaveBriefToNotes}
                  isExportingSlides={isExportingSlides}
                  isExportingSheets={isExportingSheets}
                  lastSlidesUrl={lastSlidesUrl}
                  lastSheetsUrl={lastSheetsUrl}
                />
              )}
            </div>
          )}

          {/* TAB 2: SAVED BRIEF LIBRARY */}
          {activeTab === 'library' && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
              <div>
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                  {isEs ? 'Biblioteca de Informes Generados' : 'Saved Research Brief Library'}
                </h1>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {isEs
                    ? 'Accede rápidamente a tus informes previos, re-exporta a PDF/Slides o comparte enlaces con clientes.'
                    : 'Reopen previously generated briefs, export to PDF/Google Slides, or share links with clients.'}
                </p>
              </div>

              {savedBriefs.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <Briefcase className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {isEs
                      ? 'Todavía no has generado ningún informe en este espacio.'
                      : 'No research briefs saved in this workspace yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={startFreshBrief}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                  >
                    {isEs ? 'Generar primer informe' : 'Generate First Brief'}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {savedBriefs.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span>{item.targetSubject}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.industry}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {new Date(item.createdAt).toISOString().slice(0, 10)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBrief(item);
                            setActiveTab('generator');
                          }}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          {isEs ? 'Abrir informe' : 'Open brief'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLocalBrief(item.id)}
                          aria-label={`Delete ${item.title}`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-red-600 dark:border-slate-800 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: LIVE GOOGLE SLIDES PRESENTATIONS IN DRIVE */}
          {activeTab === 'slides' && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
                    {isEs
                      ? 'Presentaciones en tu Google Slides'
                      : 'Your Google Slides Presentations'}
                  </h1>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {isEs
                      ? 'Consulta tus presentaciones reales de Google Drive, añade el informe activo a una presentación existente o gestiona archivos con confirmación explícita.'
                      : 'Browse live Google Slides decks from your Google Drive, append the active brief to an existing deck, or manage files with explicit confirmation.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={fetchUserPresentations}
                  disabled={isLoadingDecks}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0 self-start"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isLoadingDecks ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>{isEs ? 'Actualizar lista' : 'Refresh decks'}</span>
                </button>
              </div>

              {decksError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-200"
                >
                  {decksError}
                </div>
              )}

              {!token ? (
                <div className="py-12 text-center space-y-4">
                  <Presentation className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <div className="max-w-md mx-auto space-y-1.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {isEs
                        ? 'Permisos de Google Slides y Drive no conectados todavía'
                        : 'Google Slides & Drive permissions not connected yet'}
                    </p>
                    <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {isEs
                        ? 'Conecta tu cuenta de Google con permisos de Google Slides y Drive para listar tus presentaciones reales y exportar informes en 1 clic.'
                        : 'Connect your Google account with Google Slides and Drive permissions to browse live presentations and export 6-slide executive decks.'}
                    </p>
                  </div>
                  {onConnectWorkspace && (
                    <button
                      type="button"
                      onClick={onConnectWorkspace}
                      disabled={isConnectingWorkspace}
                      className="inline-flex items-center justify-center rounded-lg bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap min-h-[40px] disabled:opacity-60"
                    >
                      {isConnectingWorkspace
                        ? isEs
                          ? 'Conectando Google Slides...'
                          : 'Connecting Google Slides...'
                        : isEs
                          ? 'Conectar Google Slides con permiso'
                          : 'Authorize Google Slides & Drive'}
                    </button>
                  )}
                </div>
              ) : isLoadingDecks ? (
                <div className="space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
                    />
                  ))}
                </div>
              ) : decks.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <Presentation className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {isEs
                      ? 'No se encontraron presentaciones en tu Google Slides.'
                      : 'No Google Slides presentations found in your Drive.'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {isEs
                      ? 'Genera un informe y pulsa "Exportar a Google Slides" para crear tu primera presentación ejecutiva.'
                      : 'Generate a brief and click "Export to Google Slides" to create your first executive deck.'}
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800">
                  {decks.map((deck) => (
                    <div
                      key={deck.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {deck.name}
                        </p>
                        {deck.modifiedTime && (
                          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {isEs ? 'Modificado' : 'Modified'}:{' '}
                            {new Date(deck.modifiedTime).toISOString().slice(0, 10)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={
                            deck.webViewLink ||
                            `https://docs.google.com/presentation/d/${deck.id}/edit`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <span>{isEs ? 'Abrir en Slides' : 'Open in Slides'}</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>

                        {activeBrief && (
                          <button
                            type="button"
                            onClick={() =>
                              setPendingAction({ type: 'append-slides', deck })
                            }
                            className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200 cursor-pointer whitespace-nowrap"
                          >
                            {isEs ? 'Añadir informe activo' : 'Append active brief'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setPendingAction({ type: 'trash-deck', deck })
                          }
                          aria-label={`Move ${deck.name} to trash`}
                          className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:text-red-600 dark:border-slate-800 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* TAB 4: KEEP-STYLE STRATEGIC NOTES (CLOUD FIRESTORE) */}
          {activeTab === 'notes' && (
            <Suspense
              fallback={
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
              }
            >
              <StrategicNotesPanel
                language={language}
                notes={notes}
                isCloudSynced={isCloudSynced}
                isLoadingNotes={isLoadingNotes}
                hasWorkspaceToken={Boolean(token)}
                onCreateNote={handleCreateNote}
                onTogglePin={handleToggleNotePin}
                onDeleteNote={handleDeleteNote}
                onTryImportEnterpriseKeep={handleTryImportEnterpriseKeep}
                isImportingKeep={isImportingKeep}
                keepImportNotice={keepImportNotice}
              />
            </Suspense>
          )}

          {/* TAB 5: POSTGRESQL 16 & ANSI SQL RELATIONAL STUDIO */}
          {activeTab === 'sql' && (
            <Suspense
              fallback={
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
              }
            >
              <SqlPostgresPanel
                language={language}
                briefs={savedBriefs}
                notes={notes}
              />
            </Suspense>
          )}

          {/* TAB 6: B2B MONETIZATION & AGENCY CALCULATOR */}
          {activeTab === 'monetization' && (
            <Suspense
              fallback={
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
              }
            >
              <MonetizationPanel language={language} />
            </Suspense>
          )}

          {/* TAB 7: INTERACTIVE LEARN FIREBASE GUIDE & SANDBOX */}
          {activeTab === 'learn-firebase' && (
            <Suspense
              fallback={
                <div className="h-48 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
              }
            >
              <LearnFirebasePanel
                language={language}
                user={user}
                isCloudSynced={isCloudSynced}
                savedBriefsCount={savedBriefs.length}
                savedNotesCount={notes.length}
                onCreateSampleNote={handleCreateNote}
              />
            </Suspense>
          )}
        </main>
      </div>

      {/* Explicit Confirmation Modal for Workspace Mutations */}
      <ConfirmationDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.type === 'trash-deck'
            ? isEs
              ? '¿Mover presentación a la papelera de Google Drive?'
              : 'Move Google Slides presentation to Drive trash?'
            : isEs
              ? '¿Añadir 6 diapositivas a esta presentación existente?'
              : 'Append 6 brief slides to existing Google Slides deck?'
        }
        description={
          pendingAction?.type === 'trash-deck'
            ? isEs
              ? 'Esta acción moverá el archivo seleccionado a la papelera de tu Google Drive.'
              : 'This action will move the selected Google Slides file into your Google Drive trash.'
            : isEs
              ? `Se insertarán 6 nuevas diapositivas del informe "${activeBrief?.title ?? ''}" al final de la presentación seleccionada.`
              : `This will insert 6 new slides from "${activeBrief?.title ?? ''}" at the end of the selected presentation.`
        }
        targetItemName={pendingAction?.deck.name ?? ''}
        confirmLabel={
          pendingAction?.type === 'trash-deck'
            ? isEs
              ? 'Mover a papelera'
              : 'Move to trash'
            : isEs
              ? 'Confirmar actualización'
              : 'Confirm & append slides'
        }
        cancelLabel={isEs ? 'Cancelar' : 'Cancel'}
        destructive={pendingAction?.type === 'trash-deck'}
        isBusy={isConfirmBusy}
        onConfirm={handleExecuteConfirmedWorkspaceAction}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
};
