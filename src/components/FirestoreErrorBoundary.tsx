import React from 'react';
import type { FirestoreErrorInfo } from '../lib/firebaseDb';

interface FirestoreErrorBoundaryProps {
  children: React.ReactNode;
}

interface FirestoreErrorBoundaryState {
  hasError: boolean;
  rawMessage: string;
  parsedInfo: FirestoreErrorInfo | null;
}

export class FirestoreErrorBoundary extends React.Component<
  FirestoreErrorBoundaryProps,
  FirestoreErrorBoundaryState
> {
  constructor(props: FirestoreErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      rawMessage: '',
      parsedInfo: null,
    };
  }

  static getDerivedStateFromError(error: unknown): FirestoreErrorBoundaryState {
    const rawMessage = error instanceof Error ? error.message : String(error);
    let parsedInfo: FirestoreErrorInfo | null = null;
    try {
      const candidate = JSON.parse(rawMessage);
      if (candidate && typeof candidate === 'object' && 'operationType' in candidate) {
        parsedInfo = candidate as FirestoreErrorInfo;
      }
    } catch {
      parsedInfo = null;
    }
    return {
      hasError: true,
      rawMessage,
      parsedInfo,
    };
  }

  handleReset = () => {
    this.setState({
      hasError: false,
      rawMessage: '',
      parsedInfo: null,
    });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const info = this.state.parsedInfo;

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 dark:bg-slate-950">
        <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 space-y-4 dark:border-slate-800 dark:bg-slate-900">
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Aviso de Seguridad o Conexión en Cloud Firestore
          </h1>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {info
              ? `La operación "${info.operationType}" sobre "${info.path ?? 'desconocido'}" fue rechazada por las reglas de seguridad o por cuota (${info.error}).`
              : this.state.rawMessage}
          </p>
          {info && (
            <pre className="overflow-x-auto rounded-lg bg-slate-100 p-3 font-mono text-[11px] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
              {JSON.stringify(
                {
                  operationType: info.operationType,
                  path: info.path,
                  emailVerified: info.authInfo?.emailVerified ?? false,
                },
                null,
                2,
              )}
            </pre>
          )}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              Continuar en el espacio de trabajo
            </button>
          </div>
        </div>
      </div>
    );
  }
}
