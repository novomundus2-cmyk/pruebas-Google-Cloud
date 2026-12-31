/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Moon, Sun } from 'lucide-react';
import type { BriefLanguage, ResearchBrief } from './types/brief';
import {
  clearAccessToken,
  googleBasicSignIn,
  googleSignIn,
  initAuth,
  logout,
  type GoogleSignInResult,
} from './lib/workspaceAuth';
import { SignedOutLanding } from './components/SignedOutLanding';
import { AuthenticatedWorkspace } from './components/AuthenticatedWorkspace';
import { BriefReportView } from './components/BriefReportView';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { FirestoreErrorBoundary } from './components/FirestoreErrorBoundary';

export default function App() {
  const isAutostartRequested = () => {
    try {
      return new URLSearchParams(window.location.search).get('autostart') === '1';
    } catch {
      return false;
    }
  };
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(() => !isAutostartRequested());
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [language, setLanguage] = useState<BriefLanguage>('es');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vb_theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Public Shareable Brief State (?share=<shareId>)
  const [shareIdParam, setShareIdParam] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const val = params.get('share');
    return val ? val.trim() : null;
  });
  const [sharedBrief, setSharedBrief] = useState<ResearchBrief | null>(null);
  const [isLoadingShare, setIsLoadingShare] = useState<boolean>(false);
  const [shareLoadError, setShareLoadError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('vb_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(!isAutostartRequested());
        setIsCheckingAuth(false);
      },
    );
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!shareIdParam) return;
    let cancelled = false;
    setIsLoadingShare(true);
    setShareLoadError(null);

    fetch(`/api/shares/${encodeURIComponent(shareIdParam)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.brief) {
          throw new Error(data?.error || 'Shared research brief not found.');
        }
        if (!cancelled) {
          setSharedBrief(data.brief);
          if (data.brief.language === 'en' || data.brief.language === 'es') {
            setLanguage(data.brief.language);
          }
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setShareLoadError(err instanceof Error ? err.message : 'Could not load shared brief.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingShare(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [shareIdParam]);

  const formatAuthOutcomeNotice = (outcome: Exclude<GoogleSignInResult, { status: 'success' }>): string => {
    if (outcome.status === 'cancelled') {
      return language === 'es'
        ? 'Se cerró la ventana de Google antes de completar la autorización. Si Google mostró un aviso de aplicación en pruebas ("Acceso bloqueado" o "App no verificada") por los permisos de Drive/Slides, añade tu correo en Usuarios de prueba (Google Cloud Console > Google Auth Platform > Audience) o entra ahora mismo con inicio básico de Google o en modo privado local.'
        : 'The Google sign-in window was closed before completing authorization. If Google displayed an unverified app / test user screen for Drive & Slides scopes, add your email under Test Users in Google Cloud Console or continue right now with Basic Google Sign-In or Private Local Mode.';
    }
    if (outcome.status === 'blocked') {
      return language === 'es'
        ? 'Tu navegador bloqueó la ventana emergente de Google. Permite pop-ups para este sitio o continúa directamente en modo privado local.'
        : 'Your browser blocked the Google sign-in popup. Allow pop-ups for this site or continue directly in Private Local Mode.';
    }
    return language === 'es'
      ? `No se pudo completar la conexión con Google (${outcome.code}). Puedes iniciar sesión básica o continuar en modo privado local.`
      : `Could not complete Google connection (${outcome.code}). You can use Basic Google Sign-In or continue in Private Local Mode.`;
  };

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const outcome = await googleSignIn();
      if (outcome.status === 'success') {
        setToken(outcome.accessToken);
        setUser(outcome.user);
        setNeedsAuth(false);
        if (shareIdParam) {
          window.history.replaceState({}, '', window.location.pathname);
          setShareIdParam(null);
        }
      } else {
        setAuthNotice(formatAuthOutcomeNotice(outcome));
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleBasicLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const outcome = await googleBasicSignIn();
      if (outcome.status === 'success') {
        setToken(outcome.accessToken);
        setUser(outcome.user);
        setNeedsAuth(false);
        if (shareIdParam) {
          window.history.replaceState({}, '', window.location.pathname);
          setShareIdParam(null);
        }
      } else {
        setAuthNotice(formatAuthOutcomeNotice(outcome));
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleEnterPrivateLocalMode = () => {
    setAuthNotice(null);
    setToken(null);
    setNeedsAuth(false);
    if (shareIdParam) {
      window.history.replaceState({}, '', window.location.pathname);
      setShareIdParam(null);
    }
  };

  const handleRequireReauth = (reason: string) => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice(reason);
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setNeedsAuth(true);
  };

  const isEs = language === 'es';

  // Public Read-Only Shareable Brief View (?share=<id>)
  if (shareIdParam) {
    return (
      <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6 py-4">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                window.history.replaceState({}, '', '/');
                setShareIdParam(null);
              }}
              className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
            >
              VantageBrief
            </a>

            <nav
              aria-label="Shared report sections"
              className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300"
            >
              <a href="#report-facts" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
                {isEs ? 'Hechos' : 'Facts'}
              </a>
              <a href="#report-matrix" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
                {isEs ? 'Comparativa' : 'Comparison'}
              </a>
              <a href="#report-swot" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
                SWOT
              </a>
              <a href="#report-comms" className="hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0">
                {isEs ? 'Humano y Bots' : 'Human & Bots'}
              </a>
            </nav>

            <div className="flex items-center shrink-0">
              <GoogleSignInButton
                compact
                onClick={handleLogin}
                isLoading={isLoggingIn}
                label={isEs ? 'Conectar Google' : 'Sign in with Google'}
              />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-8 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>{isEs ? 'Vista pública de informe verificado' : 'Public verified research brief'}</span>
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 cursor-pointer"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? (isEs ? 'Modo claro' : 'Light') : (isEs ? 'Modo oscuro' : 'Dark')}</span>
            </button>
          </div>
          {isLoadingShare ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <div className="h-7 w-1/2 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800/70" />
            </div>
          ) : shareLoadError ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900 space-y-4">
              <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isEs ? 'Enlace de informe no encontrado' : 'Shared brief not found'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400">{shareLoadError}</p>
              <button
                type="button"
                onClick={() => {
                  window.history.replaceState({}, '', '/');
                  setShareIdParam(null);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
              >
                {isEs ? 'Ir a la página principal' : 'Return to VantageBrief'}
              </button>
            </div>
          ) : sharedBrief ? (
            <BriefReportView brief={sharedBrief} canExportWorkspace={false} />
          ) : null}
        </main>
      </div>
    );
  }

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="space-y-2 text-center">
          <p className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            VantageBrief
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Initializing workspace...
          </p>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        onBasicSignIn={handleBasicLogin}
        onEnterPrivateLocalMode={handleEnterPrivateLocalMode}
        isSigningIn={isLoggingIn}
        notice={authNotice}
        language={language}
        onLanguageChange={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    );
  }

  return (
    <FirestoreErrorBoundary>
      <AuthenticatedWorkspace
        user={user}
        token={token}
        onConnectWorkspace={handleLogin}
        isConnectingWorkspace={isLoggingIn}
        onRequireReauth={handleRequireReauth}
        onSignOut={handleSignOut}
        language={language}
        onLanguageChange={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
      />
    </FirestoreErrorBoundary>
  );
}
