import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { Check, Copy, Play, ShieldCheck } from 'lucide-react';
import type { BriefLanguage, NoteCategoryTag } from '../types/brief';
import { FIREBASE_PROJECT_INFO } from '../lib/firebaseDb';

interface LearnFirebasePanelProps {
  language: BriefLanguage;
  user: User | null;
  isCloudSynced: boolean;
  savedBriefsCount: number;
  savedNotesCount: number;
  onCreateSampleNote: (draft: {
    title: string;
    content: string;
    tag: NoteCategoryTag;
    pinned: boolean;
    briefTitle?: string;
  }) => Promise<void>;
}

type LessonId = 'auth' | 'firestore' | 'rules' | 'sandbox';
type SimulatorScenario = 'valid_owner' | 'spoof_uid' | 'shadow_field' | 'oversized';

export const LearnFirebasePanel: React.FC<LearnFirebasePanelProps> = ({
  language,
  user,
  isCloudSynced,
  savedBriefsCount,
  savedNotesCount,
  onCreateSampleNote,
}) => {
  const isEs = language === 'es';
  const [activeLesson, setActiveLesson] = useState<LessonId>('auth');
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);
  const [scenario, setScenario] = useState<SimulatorScenario>('valid_owner');
  const [isTestingWrite, setIsTestingWrite] = useState(false);
  const [writeFeedback, setWriteFeedback] = useState<string | null>(null);

  const handleCopy = async (id: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const el = document.createElement('textarea');
      el.value = code;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedSnippet(id);
    setTimeout(() => setCopiedSnippet((prev) => (prev === id ? null : prev)), 2000);
  };

  const handleRunLiveWrite = async () => {
    setIsTestingWrite(true);
    setWriteFeedback(null);
    try {
      await onCreateSampleNote({
        title: isEs
          ? 'Nota de prueba Firebase · Validación Zero-Trust'
          : 'Firebase Test Note · Zero-Trust Validation',
        content: isEs
          ? 'Documento verificado con ownerId == request.auth.uid, límites de longitud y serverTimestamp() en Cloud Firestore.'
          : 'Verified document enforcing ownerId == request.auth.uid, strict length bounds, and serverTimestamp() in Cloud Firestore.',
        tag: 'bot-prompt',
        pinned: true,
        briefTitle: 'Aprende Firebase Lab',
      });
      setWriteFeedback(
        isCloudSynced
          ? isEs
            ? 'Nota real escrita y validada en Cloud Firestore (/notes). Puedes verla en la pestaña Notas / Keep.'
            : 'Live note written and validated in Cloud Firestore (/notes). Check the Notes / Keep tab.'
          : isEs
            ? 'Nota creada en almacenamiento local con el esquema exacto de Firestore. Inicia sesión con Google para enviarla a la nube.'
            : 'Note created locally matching the exact Firestore schema. Sign in with Google to write directly to Cloud Firestore.',
      );
    } catch (err) {
      setWriteFeedback(err instanceof Error ? err.message : 'Test write failed.');
    } finally {
      setIsTestingWrite(false);
    }
  };

  const currentUid = user?.uid || 'uid_tu_usuario_google';

  const simulatorOutcomes: Record<
    SimulatorScenario,
    {
      labelEs: string;
      labelEn: string;
      decision: 'ALLOW' | 'PERMISSION_DENIED';
      gateRule: string;
      explanationEs: string;
      explanationEn: string;
      payload: Record<string, unknown>;
    }
  > = {
    valid_owner: {
      labelEs: '1. Escritura válida del propietario',
      labelEn: '1. Valid verified owner write',
      decision: 'ALLOW',
      gateRule: 'isVerifiedUser() && isValidNote(incoming()) && incoming().createdAt == request.time',
      explanationEs:
        'Cumple los 8 pilares: correo verificado, claves exactas (hasAll + hasOnly), ownerId coincide con request.auth.uid y marcas temporales de servidor.',
      explanationEn:
        'Passes all 8 pillars: verified email, exact schema keys (hasAll + hasOnly), ownerId matches request.auth.uid, and server timestamps.',
      payload: {
        ownerId: currentUid,
        title: 'Estrategia Híbrida Ventas + Chatbot',
        content: 'Sincronizar respuestas con evidencia citada.',
        tag: 'human-comms',
        pinned: true,
        briefTitle: 'Informe Intercom',
        createdAt: 'serverTimestamp() // == request.time',
        updatedAt: 'serverTimestamp() // == request.time',
      },
    },
    spoof_uid: {
      labelEs: '2. Ataque: Suplantar ownerId ajeno',
      labelEn: '2. Attack: Spoofing another ownerId',
      decision: 'PERMISSION_DENIED',
      gateRule: 'data.ownerId == request.auth.uid -> FALSE',
      explanationEs:
        'Bloqueado: Nadie puede inyectar notas o informes en la cuenta de otro usuario porque firestore.rules compara data.ownerId contra el token firmado por Firebase Auth.',
      explanationEn:
        'Blocked: An attacker cannot plant documents in another account because firestore.rules checks data.ownerId against the cryptographic Auth token.',
      payload: {
        ownerId: 'uid_otra_empresa_victima',
        title: 'Nota falsa inyectada',
        content: 'Intento de escribir en otro espacio.',
        tag: 'swot',
        pinned: false,
        briefTitle: '',
        createdAt: 'serverTimestamp()',
        updatedAt: 'serverTimestamp()',
      },
    },
    shadow_field: {
      labelEs: '3. Ataque: Campo fantasma (isAdmin: true)',
      labelEn: '3. Attack: Shadow field injection (isAdmin)',
      decision: 'PERMISSION_DENIED',
      gateRule: "data.keys().hasOnly(['ownerId','title','content','tag','pinned','briefTitle','createdAt','updatedAt']) -> FALSE",
      explanationEs:
        'Bloqueado: Aunque el usuario sea dueño del documento, hasOnly() rechaza cualquier propiedad extra no declarada en firebase-blueprint.json.',
      explanationEn:
        'Blocked: Even for the legitimate owner, hasOnly() rejects any undeclared property outside firebase-blueprint.json.',
      payload: {
        ownerId: currentUid,
        title: 'Intento de escalar privilegios',
        content: 'Añadiendo campo oculto isAdmin.',
        tag: 'swot',
        pinned: false,
        briefTitle: '',
        isAdmin: true,
        createdAt: 'serverTimestamp()',
        updatedAt: 'serverTimestamp()',
      },
    },
    oversized: {
      labelEs: '4. Ataque: Desbordamiento de cuota (>3000 chars)',
      labelEn: '4. Attack: Denial-of-Wallet oversized payload',
      decision: 'PERMISSION_DENIED',
      gateRule: 'data.content.size() <= 3000 -> FALSE',
      explanationEs:
        'Bloqueado: Todos los strings y listas tienen límites .size() estrictos para evitar documentos de 1 MB que consuman tus unidades diarias gratuitas.',
      explanationEn:
        'Blocked: Every string and list has strict .size() limits to prevent bloated 1 MB writes from draining daily free-tier units.',
      payload: {
        ownerId: currentUid,
        title: 'Payload masivo',
        content: '<cadena de 25.000 caracteres rechazada por límite <= 3000>',
        tag: 'swot',
        pinned: false,
        briefTitle: '',
        createdAt: 'serverTimestamp()',
        updatedAt: 'serverTimestamp()',
      },
    },
  };

  const activeSim = simulatorOutcomes[scenario];

  const authSnippet = `import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup } from 'firebase/auth';
import firebaseConfig from './firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
const provider = new GoogleAuthProvider();

// En entornos con iframe, usa siempre signInWithPopup (no signInWithRedirect)
const result = await signInWithPopup(auth, provider);
const uid = result.user.uid; // Identificador único verificado`;

  const firestoreSnippet = `import { collection, doc, getDocs, getFirestore, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';

// CRÍTICO: Pasa siempre firestoreDatabaseId (no asumas "(default)")
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// 1. Escritura segura sincronizada con firestore.rules
await setDoc(doc(db, 'notes', noteId), {
  ownerId: auth.currentUser.uid,
  title: 'Guion Ventas + Bot',
  content: 'Puntos verificados...',
  tag: 'human-comms',
  pinned: true,
  briefTitle: 'Informe Intercom',
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
});

// 2. Consulta acotada para proteger la cuota gratuita (50k lecturas/día)
const q = query(
  collection(db, 'notes'),
  where('ownerId', '==', auth.currentUser.uid),
  limit(40),
);
const snapshot = await getDocs(q);`;

  const rulesSnippet = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // 1. Red de seguridad global: todo cerrado por defecto
    match /{document=**} {
      allow read, write: if false;
    }

    // 2. Aislamiento estricto por propietario + validación de esquema
    match /notes/{noteId} {
      allow get: if request.auth != null && resource.data.ownerId == request.auth.uid;
      allow list: if request.auth != null && resource.data.ownerId == request.auth.uid;

      allow create: if request.auth != null
        && request.auth.token.email_verified == true
        && isValidNote(request.resource.data)
        && request.resource.data.createdAt == request.time;
    }
  }
}`;

  return (
    <div className="space-y-6">
      {/* Header & Real Project Configuration Summary */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            {isEs
              ? 'Aprende a Usar Firebase en tu Proyecto SaaS'
              : 'Learn How to Use Firebase in Your SaaS Project'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-3xl">
            {isEs
              ? 'Guía práctica e interactiva conectada directamente a la arquitectura real de VantageBrief: autenticación con Google, colecciones privadas en Cloud Firestore, ahorro de cuota gratuita y reglas de seguridad Zero-Trust.'
              : 'Interactive hands-on guide wired directly to VantageBrief’s live architecture: Google Authentication, private Cloud Firestore collections, free-tier quota efficiency, and Zero-Trust Security Rules.'}
          </p>
        </div>

        {/* Live Project Telemetry Strip (Tabular Numerals, No Nested Cards) */}
        <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs ? 'Proyecto GCP / Firebase' : 'Firebase Project ID'}
            </p>
            <p className="truncate font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {FIREBASE_PROJECT_INFO.projectId}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEs ? 'Región' : 'Region'}: {FIREBASE_PROJECT_INFO.region}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs ? 'Estado de Sesión Auth' : 'Auth Session State'}
            </p>
            <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {isCloudSynced
                ? isEs
                  ? 'Google Verificado (Nube)'
                  : 'Verified Google (Cloud)'
                : isEs
                  ? 'Modo Privado Local'
                  : 'Private Local Mode'}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {user?.email || (isEs ? 'Sin sesión Google activa' : 'Not signed in with Google')}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs ? 'Colecciones Activas' : 'Active Collections'}
            </p>
            <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              /briefs ({savedBriefsCount}) · /notes ({savedNotesCount})
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEs ? 'Aisladas por ownerId' : 'Scoped by ownerId'}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEs ? 'Cuota Gratuita Diaria' : 'Free Daily Spark Quota'}
            </p>
            <p className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              50.000 R · 40.000 W
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEs ? 'Reinicio medianoche Pacífico' : 'Resets midnight Pacific'}
            </p>
          </div>
        </div>

        {/* Interactive Lesson Tabs */}
        <div
          className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800"
          role="tablist"
          aria-label={isEs ? 'Módulos de aprendizaje Firebase' : 'Firebase learning modules'}
        >
          {(
            [
              {
                id: 'auth',
                label: isEs ? '01. Firebase Auth' : '01. Firebase Auth',
              },
              {
                id: 'firestore',
                label: isEs ? '02. Cloud Firestore y Cuotas' : '02. Firestore & Quotas',
              },
              {
                id: 'rules',
                label: isEs ? '03. Reglas Zero-Trust' : '03. Zero-Trust Rules',
              },
              {
                id: 'sandbox',
                label: isEs ? '04. Laboratorio Práctico' : '04. Live Rule Sandbox',
              },
            ] as Array<{ id: LessonId; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeLesson === tab.id}
              onClick={() => setActiveLesson(tab.id)}
              className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] ${
                activeLesson === tab.id
                  ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* LESSON 1: FIREBASE AUTH */}
      {activeLesson === 'auth' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? '01. Cómo funciona Firebase Authentication en aplicaciones B2B'
                : '01. How Firebase Authentication Works in B2B Apps'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
              {isEs
                ? 'Firebase Auth verifica criptográficamente la identidad del usuario con Google y genera un token JWT firmado (request.auth) que Cloud Firestore valida automáticamente en cada lectura o escritura, sin contraseñas que gestionar.'
                : 'Firebase Auth verifies the user’s Google identity and issues a signed JWT (request.auth) that Cloud Firestore checks automatically on every read and write.'}
            </p>
          </div>

          <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800 text-xs">
            <div className="py-3.5 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {isEs
                  ? 'A. Inicio básico vs. Permisos extendidos de Google Workspace'
                  : 'A. Basic Google Sign-In vs. Extended Google Workspace Scopes'}
              </p>
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                {isEs
                  ? 'El inicio básico de Firebase Auth solo solicita identidad (uid, email, email_verified) y funciona al instante para guardar datos en Firestore. Cuando además pides permisos de Google Drive o Google Slides, Google exige añadir tu correo en "Usuarios de prueba" mientras la pantalla OAuth esté en modo Testing.'
                  : 'Basic Firebase Auth requests only identity (uid, email, email_verified) and works immediately with Firestore. Adding Google Drive/Slides scopes triggers Google’s Testing-mode consent check until your email is added under Test Users.'}
              </p>
            </div>
            <div className="py-3.5 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {isEs
                  ? 'B. Manejo limpio cuando el usuario cierra el pop-up'
                  : 'B. Clean Handling of User Popup Cancellation'}
              </p>
              <p className="leading-relaxed text-slate-600 dark:text-slate-300">
                {isEs
                  ? 'Si un usuario cierra la ventana emergente, Firebase devuelve auth/popup-closed-by-user. Clasificarlo como una cancelación controlada en lugar de un fallo crítico evita errores en consola y permite ofrecer alternativas claras.'
                  : 'Closing the sign-in popup rejects with auth/popup-closed-by-user. Classifying it as a normal user cancellation keeps the console clean and presents calm fallback options.'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? 'Patrón recomendado con signInWithPopup' : 'Recommended signInWithPopup pattern'}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('auth', authSnippet)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedSnippet === 'auth' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>{isEs ? 'Copiado' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isEs ? 'Copiar código' : 'Copy snippet'}</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {authSnippet}
            </pre>
          </div>
        </section>
      )}

      {/* LESSON 2: CLOUD FIRESTORE & QUOTAS */}
      {activeLesson === 'firestore' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? '02. Modelado de Documentos y Eficiencia de Cuota en Cloud Firestore'
                : '02. Document Modeling & Quota Efficiency in Cloud Firestore'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
              {isEs
                ? `Tu base de datos provisionada (${FIREBASE_PROJECT_INFO.firestoreDatabaseId}) almacena documentos JSON nativos (límite 1 MB por documento) organizados en colecciones.`
                : `Your provisioned database (${FIREBASE_PROJECT_INFO.firestoreDatabaseId}) stores native documents (1 MB max per document) organized into collections.`}
            </p>
          </div>

          <div className="overflow-x-auto border-t border-slate-200 pt-3 dark:border-slate-800">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2.5 pr-4 font-semibold">{isEs ? 'Colección' : 'Collection'}</th>
                  <th className="py-2.5 px-4 font-semibold">{isEs ? 'Clave de Propiedad' : 'Ownership Key'}</th>
                  <th className="py-2.5 px-4 font-semibold">{isEs ? 'Límite de Consulta' : 'Query Bound'}</th>
                  <th className="py-2.5 pl-4 font-semibold">{isEs ? 'Propósito en VantageBrief' : 'Purpose'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-blue-700 dark:text-blue-400">/briefs/&#123;briefId&#125;</td>
                  <td className="py-2.5 px-4 font-mono">ownerId == uid</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">limit(30)</td>
                  <td className="py-2.5 pl-4 text-slate-700 dark:text-slate-300">
                    {isEs
                      ? 'Informes de mercado, tabla comparativa, SWOT y playbook humano-bot.'
                      : 'Market briefs, competitor tables, SWOT & human-bot playbooks.'}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-mono text-blue-700 dark:text-blue-400">/notes/&#123;noteId&#125;</td>
                  <td className="py-2.5 px-4 font-mono">ownerId == uid</td>
                  <td className="py-2.5 px-4 font-mono tabular-nums">limit(40)</td>
                  <td className="py-2.5 pl-4 text-slate-700 dark:text-slate-300">
                    {isEs
                      ? 'Notas estratégicas fijadas estilo Keep y puntos de acción comercial.'
                      : 'Pinned Keep-style strategic notes and commercial action items.'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEs
                  ? 'Inicialización explícita y consultas acotadas'
                  : 'Explicit database ID & bounded queries'}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('firestore', firestoreSnippet)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedSnippet === 'firestore' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>{isEs ? 'Copiado' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isEs ? 'Copiar código' : 'Copy snippet'}</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {firestoreSnippet}
            </pre>
          </div>
        </section>
      )}

      {/* LESSON 3: ZERO-TRUST SECURITY RULES */}
      {activeLesson === 'rules' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEs
                ? '03. Reglas de Seguridad Zero-Trust (firestore.rules)'
                : '03. Zero-Trust Firestore Security Rules'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300 max-w-3xl">
              {isEs
                ? 'Nunca confíes únicamente en el código del navegador. Las reglas desplegadas en tu proyecto validan identidad, correo verificado, tipos de datos, longitud máxima y marcas de tiempo en los servidores de Google antes de aceptar cualquier cambio.'
                : 'Never rely solely on frontend validation. Deployed Firestore rules enforce identity, verified email, field types, max string lengths, and server timestamps on Google’s servers before committing any mutation.'}
            </p>
          </div>

          <div className="divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800 text-xs">
            <div className="py-3 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? '1. Denegación por defecto y sin lecturas abiertas' : '1. Global Default-Deny & No Blanket Reads'}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {isEs
                  ? 'Toda ruta no declarada está bloqueada (allow read, write: if false). En /briefs y /notes, incluso las consultas list exigen resource.data.ownerId == request.auth.uid.'
                  : 'Every undeclared path defaults to false. Even list queries enforce resource.data.ownerId == request.auth.uid.'}
              </p>
            </div>
            <div className="py-3 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? '2. Sincronía entre Blueprint, Frontend y Reglas' : '2. Blueprint-to-Rules Validation Synchronicity'}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {isEs
                  ? 'Si firestore.rules exige title.size() <= 160 y hasOnly([...]), tu código TypeScript debe truncar y enviar exactamente esas claves junto con serverTimestamp().'
                  : 'When firestore.rules enforces title.size() <= 160 and hasOnly([...]), your TypeScript layer truncates strings and sends exact keys with serverTimestamp().'}
              </p>
            </div>
            <div className="py-3 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? '3. Recomendación antes de publicar en producción' : '3. Production Review Best Practice'}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {isEs
                  ? 'Revisa y audita siempre el archivo firestore.rules en la consola de Firebase antes de compartir la aplicación ampliamente con clientes externos.'
                  : 'Always review and audit firestore.rules in the Firebase Console before sharing your application broadly with external users.'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? 'Extracto de firestore.rules desplegado' : 'Deployed firestore.rules excerpt'}
              </span>
              <button
                type="button"
                onClick={() => handleCopy('rules', rulesSnippet)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                {copiedSnippet === 'rules' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    <span>{isEs ? 'Copiado' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isEs ? 'Copiar reglas' : 'Copy rules'}</span>
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
              {rulesSnippet}
            </pre>
          </div>
        </section>
      )}

      {/* LESSON 4: INTERACTIVE SANDBOX */}
      {activeLesson === 'sandbox' && (
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs
                  ? '04. Simulador de Reglas y Prueba de Escritura Real'
                  : '04. Security Rule Evaluator & Live Write Test'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Selecciona un escenario para comprobar cómo evalúa firestore.rules cada payload, o ejecuta una escritura de prueba en tu tablero.'
                  : 'Select a payload scenario to inspect how firestore.rules evaluates it, or trigger a sample note write.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRunLiveWrite}
              disabled={isTestingWrite}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start min-h-[40px] disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isTestingWrite
                  ? isEs
                    ? 'Escribiendo nota...'
                    : 'Writing sample note...'
                  : isEs
                    ? 'Probar escritura de nota'
                    : 'Run sample note write'}
              </span>
            </button>
          </div>

          {writeFeedback && (
            <p
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200"
            >
              {writeFeedback}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            {(Object.keys(simulatorOutcomes) as SimulatorScenario[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  scenario === key
                    ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/50 dark:text-blue-200'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
                }`}
              >
                {isEs ? simulatorOutcomes[key].labelEs : simulatorOutcomes[key].labelEn}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 lg:grid-cols-12 dark:border-slate-800">
            <div className="lg:col-span-7 space-y-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEs ? 'Payload enviado a /notes/{noteId}' : 'Incoming payload to /notes/{noteId}'}
              </p>
              <pre className="overflow-x-auto rounded-lg bg-slate-100/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:bg-slate-950 dark:text-slate-200">
                {JSON.stringify(activeSim.payload, null, 2)}
              </pre>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`h-4 w-4 ${
                    activeSim.decision === 'ALLOW'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {isEs ? 'Resultado del Motor de Reglas:' : 'Rules Engine Verdict:'}{' '}
                  <span
                    className={`font-mono ${
                      activeSim.decision === 'ALLOW'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {activeSim.decision}
                  </span>
                </span>
              </div>

              <div className="space-y-1">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {isEs ? 'Condición evaluada:' : 'Evaluated gate:'}
                </p>
                <p className="rounded bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] text-slate-800 dark:bg-slate-950 dark:text-slate-200 break-words">
                  {activeSim.gateRule}
                </p>
              </div>

              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isEs ? activeSim.explanationEs : activeSim.explanationEn}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
