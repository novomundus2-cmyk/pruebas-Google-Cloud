import React, { useState } from 'react';
import type { BriefLanguage } from '../types/brief';

interface MonetizationPanelProps {
  language: BriefLanguage;
  onActionSelect?: (planName: string) => void;
  actionButtonLabel?: string;
}

export const MonetizationPanel: React.FC<MonetizationPanelProps> = ({
  language,
  onActionSelect,
  actionButtonLabel,
}) => {
  const isEs = language === 'es';
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('annual');
  const [activeClients, setActiveClients] = useState<number>(8);
  const [monthlyRetainerPerClient, setMonthlyRetainerPerClient] = useState<number>(450);
  const [selectedPlanNotice, setSelectedPlanNotice] = useState<string | null>(null);

  const discountFactor = billingCycle === 'annual' ? 0.8 : 1;
  const grossMonthlyRevenue = activeClients * monthlyRetainerPerClient;
  const platformCost = activeClients <= 5 ? 49 : activeClients <= 15 ? 129 : 299;
  const netMonthlyMargin = Math.max(0, grossMonthlyRevenue - platformCost);
  const annualNetProjection = netMonthlyMargin * 12;

  const plans = [
    {
      id: 'consultant',
      audience: isEs ? 'Para consultores independientes' : 'For independent consultants',
      name: 'Analyst Starter',
      monthlyUsd: Math.round(49 * discountFactor),
      briefLimit: isEs ? '25 informes verificados / mes' : '25 grounded briefs / month',
      slidesExport: isEs ? 'Exportación PDF, Markdown y enlaces web' : 'PDF, Markdown & shareable web links',
      commsPack: isEs ? 'Guiones de ventas humanos + SWOT' : 'Human sales scripts + SWOT matrix',
      whiteLabel: isEs ? 'Marca estándar VantageBrief' : 'Standard VantageBrief attribution',
    },
    {
      id: 'growth',
      audience: isEs ? 'Para equipos de ventas, CX e IA' : 'For sales, CX & AI bot teams',
      name: 'Communication Pro',
      monthlyUsd: Math.round(129 * discountFactor),
      briefLimit: isEs ? '120 informes verificados / mes' : '120 grounded briefs / month',
      slidesExport: isEs ? 'Google Slides, Google Sheets, PDF y enlaces' : 'Google Slides, Google Sheets, PDF & links',
      commsPack: isEs ? 'Playbook Humano + Pack JSON/Prompt para Bots' : 'Human Playbook + Bot JSON/System Prompt Pack',
      whiteLabel: isEs ? 'Cabecera personalizada para clientes' : 'Custom client recipient branding',
      featured: true,
    },
    {
      id: 'agency',
      audience: isEs ? 'Para agencias B2B y automatización' : 'For B2B & bot automation agencies',
      name: 'Agency White-Label',
      monthlyUsd: Math.round(299 * discountFactor),
      briefLimit: isEs ? '500 informes verificados / mes' : '500 grounded briefs / month',
      slidesExport: isEs ? 'Google Slides multi-cuenta + Sheets + API' : 'Multi-client Google Slides + Sheets + API',
      commsPack: isEs ? 'Auditoría continua Humano-Bot y guardarraíles' : 'Continuous Human-Bot tone & RAG guardrails',
      whiteLabel: isEs ? 'Informes 100% marca blanca listos para vender' : '100% white-label client deliverables',
    },
  ];

  const handleSelectPlan = (planName: string) => {
    if (onActionSelect) {
      onActionSelect(planName);
    } else {
      setSelectedPlanNotice(
        isEs
          ? `Plan seleccionado para simulación comercial: ${planName}. Configura la marca del cliente al generar tu próximo informe.`
          : `Active commercial tier selected: ${planName}. Add your client organization label when generating briefs.`,
      );
    }
  };

  return (
    <section className="space-y-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            {isEs
              ? 'Modelo de Negocio B2B · Inteligencia Competitiva + Comunicación Humana y Bots'
              : 'B2B Monetization Architecture · Competitive Intelligence + Human & Bot Alignment'}
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
            {isEs
              ? 'Cómo monetizar informes de mercado y playbooks de comunicación para empresas'
              : 'Monetize grounded market briefs and human-bot communication playbooks'}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {isEs
              ? 'Las empresas pierden ventas cuando sus comerciales humanos y sus chatbots dan respuestas contradictorias o desactualizadas. Con VantageBrief vendes auditorías verificadas con Google Search, FODA/SWOT y prompts listos para producción.'
              : 'Companies lose revenue when human reps and customer bots deliver contradictory or outdated answers. Package Google Search-grounded briefs, SWOT matrices, and verified bot guardrails as a recurring B2B retainer.'}
          </p>
        </div>

        {/* Interactive Billing Cadence Segmented Control */}
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800 self-start"
          role="group"
          aria-label={isEs ? 'Ciclo de facturación' : 'Billing cadence'}
        >
          <button
            type="button"
            onClick={() => setBillingCycle('monthly')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] ${
              billingCycle === 'monthly'
                ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {isEs ? 'Facturación mensual' : 'Monthly billing'}
          </button>
          <button
            type="button"
            onClick={() => setBillingCycle('annual')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[36px] ${
              billingCycle === 'annual'
                ? 'bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {isEs ? 'Anual (-20%)' : 'Annual (-20%)'}
          </button>
        </div>
      </div>

      {/* Interactive Agency / B2B Revenue Simulator */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-5 lg:col-span-7">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isEs
                  ? 'Simulador de Ingresos por Consultoría / SaaS B2B'
                  : 'B2B Advisory & Retainer Revenue Calculator'}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isEs
                  ? 'Estima tu margen recurrente entregando informes competitivos + actualización mensual de bots y argumentarios humanos.'
                  : 'Estimate recurring margin delivering monthly competitive briefs + grounded bot & sales script updates.'}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="sim-clients-range">
                    {isEs ? 'Empresas cliente activas' : 'Active B2B client accounts'}
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    {activeClients}
                  </span>
                </div>
                <input
                  id="sim-clients-range"
                  type="range"
                  min={1}
                  max={40}
                  value={activeClients}
                  onChange={(e) => setActiveClients(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-700 dark:text-slate-300">
                  <label htmlFor="sim-retainer-range">
                    {isEs ? 'Cuota mensual por empresa (USD)' : 'Monthly retainer per company (USD)'}
                  </label>
                  <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                    ${monthlyRetainerPerClient}
                  </span>
                </div>
                <input
                  id="sim-retainer-range"
                  type="range"
                  min={150}
                  max={1500}
                  step={50}
                  value={monthlyRetainerPerClient}
                  onChange={(e) => setMonthlyRetainerPerClient(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 border-t border-slate-200 pt-5 lg:col-span-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8 dark:border-slate-800">
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs ? 'Facturación / mes' : 'Gross MRR'}
              </p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                ${grossMonthlyRevenue.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs ? 'Margen neto / mes' : 'Net Margin / mo'}
              </p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                ${netMonthlyMargin.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEs ? 'Proyección anual' : 'Annual Net Run-Rate'}
              </p>
              <p className="mt-1 text-xl font-bold font-mono tabular-nums text-blue-600 dark:text-blue-400">
                ${annualNetProjection.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      {selectedPlanNotice && (
        <p className="text-xs font-medium text-blue-700 dark:text-blue-300">
          {selectedPlanNotice}
        </p>
      )}

      {/* Concrete SaaS Tier Comparison Cards (Single Elevation, Zero Pill Clutter) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className={`flex flex-col justify-between rounded-xl border p-6 ${
              plan.featured
                ? 'border-blue-600 bg-white dark:border-blue-500 dark:bg-slate-900'
                : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
            }`}
          >
            <div>
              <p className="text-xs text-slate-500 dark:text-slate-400">{plan.audience}</p>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {plan.name}
                </h3>
                {plan.featured && (
                  <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                    {isEs ? 'Recomendado B2B' : 'Recommended'}
                  </span>
                )}
              </div>

              <div className="mt-4 flex items-baseline gap-1 border-b border-slate-200 pb-4 dark:border-slate-800">
                <span className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  ${plan.monthlyUsd}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isEs ? '/ mes USD' : '/ month USD'}
                </span>
              </div>

              <dl className="mt-4 space-y-3 text-xs">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isEs ? 'Capacidad mensual' : 'Monthly Volume'}
                  </dt>
                  <dd className="mt-0.5 font-medium font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {plan.briefLimit}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isEs ? 'Entregables y Workspace' : 'Deliverables & Workspace'}
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {plan.slidesExport}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isEs ? 'Comunicación Humana + Bots' : 'Human + Bot Enablement'}
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {plan.commsPack}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">
                    {isEs ? 'Personalización cliente' : 'Client Branding'}
                  </dt>
                  <dd className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                    {plan.whiteLabel}
                  </dd>
                </div>
              </dl>
            </div>

            <button
              type="button"
              onClick={() => handleSelectPlan(plan.name)}
              className={`mt-6 w-full rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[42px] ${
                plan.featured
                  ? 'bg-blue-600 text-white hover:bg-blue-700'
                  : 'border border-slate-300 text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {actionButtonLabel ?? (isEs ? `Elegir ${plan.name}` : `Select ${plan.name}`)}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
