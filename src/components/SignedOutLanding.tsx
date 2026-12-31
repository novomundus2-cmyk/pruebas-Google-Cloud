import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { BriefLanguage } from '../types/brief';
import { GoogleSignInButton } from './GoogleSignInButton';
import { MonetizationPanel } from './MonetizationPanel';

interface SignedOutLandingProps {
  onSignIn: () => void;
  onBasicSignIn?: () => void;
  onEnterPrivateLocalMode?: () => void;
  isSigningIn: boolean;
  notice: string | null;
  language: BriefLanguage;
  onLanguageChange: (lang: BriefLanguage) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  onBasicSignIn,
  onEnterPrivateLocalMode,
  isSigningIn,
  notice,
  language,
  onLanguageChange,
  darkMode,
  onToggleDarkMode,
}) => {
  const isEs = language === 'es';

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-4">
          <a
            href="/"
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            VantageBrief
          </a>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300"
          >
            <a
              href="#capabilities"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'Capacidades' : 'Capabilities'}
            </a>
            <a
              href="#communication"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'Humano y Bots' : 'Human & Bots'}
            </a>
            <a
              href="#workspace-sync"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'Google Slides' : 'Google Slides'}
            </a>
            <a
              href="#monetization"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              {isEs ? 'Monetización' : 'Monetization'}
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <GoogleSignInButton
              compact
              onClick={onSignIn}
              isLoading={isSigningIn}
              label={isEs ? 'Iniciar sesión con Google' : 'Sign in with Google'}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-12 lg:py-16 space-y-20">
        {/* Hero Split Section */}
        <section className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-stretch">
          <div className="flex flex-col justify-between space-y-8 lg:col-span-7">
            <div className="space-y-6">
              {/* Secondary Workspace Controls (Language & Theme) kept outside Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>Google Search Grounding</span>
                  <span aria-hidden="true">·</span>
                  <span>Automated SWOT</span>
                  <span aria-hidden="true">·</span>
                  <span>Human & Bot Playbooks</span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="inline-flex items-center rounded-lg bg-slate-200/70 p-0.5 dark:bg-slate-800"
                    role="group"
                    aria-label="Interface language"
                  >
                    <button
                      type="button"
                      onClick={() => onLanguageChange('es')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isEs
                          ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Español
                    </button>
                    <button
                      type="button"
                      onClick={() => onLanguageChange('en')}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        !isEs
                          ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      English
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-bold leading-[1.15] tracking-tight text-slate-900 dark:text-slate-50 text-balance max-w-2xl">
                {isEs
                  ? 'Inteligencia de mercado verificada para alinear la comunicación humana y de bots en empresas'
                  : 'Grounded market & competitor briefs that align human teams and conversational bots'}
              </h1>

              <p className="text-base leading-relaxed text-slate-600 dark:text-slate-300 max-w-2xl">
                {isEs
                  ? 'Investiga cualquier empresa o sector en vivo con Google Search, genera tablas comparativas y matrices FODA/SWOT automatizadas, y transforma los hallazgos en guiones para equipos humanos, prompts verificados para chatbots y presentaciones ejecutivas en Google Slides, PDF o Markdown.'
                  : 'Research any company or topic live via Google Search grounding, compile cited facts, competitor tables, and automated SWOT matrices, and convert findings into human sales scripts, grounded bot prompts, Google Slides decks, PDFs, and shareable client links.'}
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4">
                <GoogleSignInButton
                  onClick={onSignIn}
                  isLoading={isSigningIn}
                  label={
                    isEs
                      ? 'Conectar con Google para empezar'
                      : 'Sign in with Google to launch workspace'
                  }
                />
                <a
                  href="#monetization"
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-900 transition-colors whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center"
                >
                  {isEs ? 'Simular ingresos B2B' : 'Simulate B2B Revenue'}
                </a>
              </div>

              <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400 max-w-xl">
                {isEs
                  ? 'Al iniciar sesión, VantageBrief conecta con Google Slides, Google Sheets y Google Drive únicamente con permiso del usuario para crear presentaciones ejecutivas y hojas comparativas.'
                  : 'Signing in connects Google Slides, Google Sheets, and Google Drive with your permission so you can export research briefs directly into live slide decks and comparison spreadsheets.'}
              </p>

              {notice && (
                <div
                  role="status"
                  className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200 space-y-3"
                >
                  <p className="leading-relaxed">{notice}</p>
                  {(onBasicSignIn || onEnterPrivateLocalMode) && (
                    <div className="flex flex-wrap items-center gap-2.5 pt-1">
                      {onBasicSignIn && (
                        <button
                          type="button"
                          onClick={onBasicSignIn}
                          disabled={isSigningIn}
                          className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] disabled:opacity-60"
                        >
                          {isEs
                            ? 'Iniciar sesión básica con Google (sin Drive/Slides)'
                            : 'Basic Google Sign-In (without Drive/Slides)'}
                        </button>
                      )}
                      {onEnterPrivateLocalMode && (
                        <button
                          type="button"
                          onClick={onEnterPrivateLocalMode}
                          disabled={isSigningIn}
                          className="rounded-lg border border-amber-400 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-amber-100/50 dark:border-amber-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px]"
                        >
                          {isEs
                            ? 'Entrar en modo privado local'
                            : 'Continue in private local mode'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Clean Architectural Pipeline Schematic (Zero Fake User Files) */}
          <div className="lg:col-span-5 flex">
            <div className="flex w-full flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {isEs ? 'ARQUITECTURA DEL FLUJO DE VALOR' : 'VERIFIED INTELLIGENCE PIPELINE'}
                </p>
                <h2 className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {isEs
                    ? 'De fuentes web verificadas a comunicación empresarial coherente'
                    : 'From live Google Search citations to aligned enterprise messaging'}
                </h2>
              </div>

              <svg
                viewBox="0 0 420 270"
                className="my-5 w-full h-auto text-slate-800 dark:text-slate-200"
                role="img"
                aria-label={
                  isEs
                    ? 'Diagrama del flujo de investigación Google Search, análisis SWOT y comunicación humana y de bots'
                    : 'Pipeline diagram showing Google Search grounding, SWOT matrix, and human/bot communication outputs'
                }
              >
                {/* Step 1 Box */}
                <rect
                  x="12"
                  y="12"
                  width="396"
                  height="54"
                  rx="8"
                  className="fill-slate-50 stroke-slate-300 dark:fill-slate-950 dark:stroke-slate-700"
                  strokeWidth="1.2"
                />
                <text x="26" y="34" className="fill-blue-600 dark:fill-blue-400 text-[10px] font-mono font-semibold">
                  01 · GOOGLE SEARCH GROUNDING
                </text>
                <text x="26" y="52" className="fill-current text-[12px] font-medium">
                  {isEs
                    ? 'Hechos citados [1][2] · Noticias recientes · Precios reales'
                    : 'Cited facts [1][2] · Dated news signals · Real competitor data'}
                </text>

                {/* Connector */}
                <line x1="210" y1="66" x2="210" y2="86" className="stroke-slate-400 dark:stroke-slate-600" strokeWidth="1.5" />

                {/* Step 2 Split Boxes */}
                <rect
                  x="12"
                  y="86"
                  width="190"
                  height="64"
                  rx="8"
                  className="fill-slate-50 stroke-slate-300 dark:fill-slate-950 dark:stroke-slate-700"
                  strokeWidth="1.2"
                />
                <text x="24" y="108" className="fill-blue-600 dark:fill-blue-400 text-[10px] font-mono font-semibold">
                  02A · MATRIX
                </text>
                <text x="24" y="126" className="fill-current text-[11px] font-medium">
                  {isEs ? 'Tabla Comparativa' : 'Competitor Comparison'}
                </text>
                <text x="24" y="141" className="fill-slate-500 dark:fill-slate-400 text-[10px]">
                  {isEs ? '5-6 dimensiones clave' : '5-6 side-by-side rows'}
                </text>

                <rect
                  x="218"
                  y="86"
                  width="190"
                  height="64"
                  rx="8"
                  className="fill-slate-50 stroke-slate-300 dark:fill-slate-950 dark:stroke-slate-700"
                  strokeWidth="1.2"
                />
                <text x="230" y="108" className="fill-blue-600 dark:fill-blue-400 text-[10px] font-mono font-semibold">
                  02B · AUTOMATED SWOT
                </text>
                <text x="230" y="126" className="fill-current text-[11px] font-medium">
                  {isEs ? 'Matriz FODA 4 Cuadrantes' : '4-Quadrant SWOT Matrix'}
                </text>
                <text x="230" y="141" className="fill-slate-500 dark:fill-slate-400 text-[10px]">
                  {isEs ? 'Implicación estratégica' : 'Grounded strategic action'}
                </text>

                {/* Connectors */}
                <line x1="107" y1="150" x2="107" y2="172" className="stroke-slate-400 dark:stroke-slate-600" strokeWidth="1.5" />
                <line x1="313" y1="150" x2="313" y2="172" className="stroke-slate-400 dark:stroke-slate-600" strokeWidth="1.5" />

                {/* Step 3 Output Box */}
                <rect
                  x="12"
                  y="172"
                  width="396"
                  height="84"
                  rx="8"
                  className="fill-blue-50/70 stroke-blue-600 dark:fill-blue-950/30 dark:stroke-blue-500"
                  strokeWidth="1.3"
                />
                <text x="26" y="194" className="fill-blue-700 dark:fill-blue-300 text-[10px] font-mono font-semibold">
                  03 · HUMAN + BOT COMMUNICATION & CLIENT DELIVERABLES
                </text>
                <text x="26" y="214" className="fill-current text-[11.5px] font-semibold">
                  {isEs
                    ? 'Argumentarios Humanos + Prompts Verificados para Bots'
                    : 'Human Sales Battlecards + Grounded Bot System Prompts'}
                </text>
                <text x="26" y="236" className="fill-slate-600 dark:fill-slate-300 text-[9.5px] font-mono">
                  Google Slides · Google Sheets · PDF · Markdown · Share URL
                </text>
              </svg>

              <div className="border-t border-slate-200 pt-4 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                {isEs
                  ? 'Cero alucinaciones sin respaldo: cada afirmación competitiva y respuesta de bot queda vinculada a enlaces web verificables.'
                  : 'Zero unverified claims: every competitive fact and bot FAQ response maps directly to cited web URLs.'}
              </div>
            </div>
          </div>
        </section>

        {/* Full-Width 4-Column Capability Strip */}
        <section
          id="capabilities"
          className="grid grid-cols-1 gap-6 border-y border-slate-200 py-10 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800"
        >
          <div>
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">01. Search Grounding</p>
            <h3 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEs ? 'Hechos citados y noticias en vivo' : 'Live cited facts & recent news'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEs
                ? 'Extrae métricas actuales, lanzamientos y titulares con enlaces directos a la fuente original.'
                : 'Compiles verifiable claims, market metrics, and dated headlines with clickable source links.'}
            </p>
          </div>

          <div>
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">02. Automated SWOT</p>
            <h3 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEs ? 'Matriz FODA y tabla comparativa' : 'SWOT matrix & comparison table'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEs
                ? 'Cruza precios, capacidades y debilidades frente a 3-4 competidores directos automáticamente.'
                : 'Benchmarks pricing, differentiation, and risks across direct competitors in one structured view.'}
            </p>
          </div>

          <div id="communication">
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">03. Human + Bot Comms</p>
            <h3 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEs ? 'Alineación comercial y chatbots' : 'Human battlecards & bot prompts'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEs
                ? 'Genera respuestas a objeciones para equipos humanos y packs JSON/prompts con escalado para bots.'
                : 'Produces objection-handling scripts for humans plus anti-hallucination system prompts and FAQs for bots.'}
            </p>
          </div>

          <div id="workspace-sync">
            <p className="text-xs font-mono text-blue-600 dark:text-blue-400">04. Client Exports</p>
            <h3 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isEs ? 'Slides, Sheets, PDF, MD y enlace' : 'Slides, Sheets, PDF, MD & link'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {isEs
                ? 'Entrega presentaciones en Google Slides, hojas en Sheets, documentos PDF/Markdown o enlaces web.'
                : 'Deliver 6-slide Google Slides decks, multi-tab Sheets, formatted PDFs, Markdown files, or shareable links.'}
            </p>
          </div>
        </section>

        {/* Monetization & Pricing Architecture Section */}
        <div id="monetization">
          <MonetizationPanel
            language={language}
            onActionSelect={() => onSignIn()}
            actionButtonLabel={
              isEs ? 'Conectar Google para activar espacio' : 'Sign in with Google to start'
            }
          />
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-8 dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-6 text-xs text-slate-500 sm:flex-row sm:items-center dark:text-slate-400">
          <span>VantageBrief · Grounded Competitive & Communication Intelligence</span>
          <span>Google Search Grounding · Google Slides & Sheets · PDF & Markdown Export</span>
        </div>
      </footer>
    </div>
  );
};
