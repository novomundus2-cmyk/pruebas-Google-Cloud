import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGoogleSlidesRequests,
  clampCitationIndices,
  compileBriefToMarkdown,
  deduplicateGroundedSources,
  slugifyFilename,
  validateBriefInput,
} from './briefUtils';
import type { ResearchBrief } from '../types/brief';

const SAMPLE_BRIEF: ResearchBrief = {
  id: 'brief_test_01',
  createdAt: '2026-12-30T18:00:00.000Z',
  language: 'es',
  targetSubject: 'Intercom',
  competitors: ['Zendesk', 'Sierra AI'],
  industry: 'Customer Communications & AI Support SaaS',
  clientLabel: 'Acme Advisory',
  strategicLens: 'communication-enablement',
  title: 'Informe Estratégico: Intercom y Comunicación Híbrida Humano-Bot',
  executiveSummary:
    'Intercom lidera la transición hacia atención híbrida combinando agentes conversacionales Fin AI con bandeja omnicanal para especialistas humanos.',
  monetizationAdvisoryNote:
    'Oportunidad de consultoría B2B: implantar playbooks de traspaso bot-humano reduce tiempos de primera respuesta un 42%.',
  keyMetrics: [
    {
      label: 'Precio por resolución IA',
      value: '$0.99 / resolución',
      context: 'Modelo basado en resultados verificados',
      citationIndices: [1],
    },
  ],
  citedFacts: [
    {
      category: 'Producto',
      claim: 'Arquitectura híbrida agente-humano en tiempo real',
      evidence: 'Permite supervisar respuestas del bot y transferir contexto completo al agente.',
      citationIndices: [1, 2],
    },
  ],
  recentNews: [
    {
      date: '2026-11',
      headline: 'Nuevas capacidades de voz y copiloto para equipos de soporte',
      summary: 'Expansión de herramientas para unificar tono entre bots y agentes.',
      impact: 'Positive',
      sourceName: 'TechCrunch',
      citationIndices: [2],
    },
  ],
  comparisonColumns: ['Intercom', 'Zendesk', 'Sierra AI'],
  comparisonRows: [
    {
      dimension: 'Modelo de precios Bot',
      cells: [
        { entity: 'Intercom', value: '$0.99 por resolución' },
        { entity: 'Zendesk', value: 'Add-on por agente + resoluciones' },
        { entity: 'Sierra AI', value: 'Contrato enterprise anual' },
      ],
      strategicTakeaway: 'Intercom facilita adopción rápida en mid-market.',
    },
  ],
  swot: {
    strengths: [
      {
        title: 'UX unificada bot + humano',
        detail: 'Misma consola para entrenamiento de bot y atención humana.',
        implication: 'Destacar rapidez de despliegue en propuestas comerciales.',
        citationIndices: [1],
      },
    ],
    weaknesses: [
      {
        title: 'Coste variable en picos de volumen',
        detail: 'El cobro por resolución requiere control presupuestario.',
        implication: 'Configurar límites y triaje claro en bots.',
        citationIndices: [1],
      },
    ],
    opportunities: [
      {
        title: 'Auditorías de tono y precisión RAG',
        detail: 'Las empresas necesitan alinear respuestas de bots con ventas humanas.',
        implication: 'Servicio recurrente mensual altamente monetizable.',
        citationIndices: [2],
      },
    ],
    threats: [
      {
        title: 'Competencia de suites CRM integradas',
        detail: 'Salesforce y Zendesk empaquetan agentes IA en contratos existentes.',
        implication: 'Diferenciar mediante calidad conversacional y menor fricción.',
        citationIndices: [2],
      },
    ],
  },
  communicationPlaybook: {
    humanPositioningSummary: 'Priorizar empatía en casos complejos mientras el bot resuelve consultas repetitivas con fuentes verificadas.',
    toneGuidelines: ['Claro, directo y respaldado por datos', 'Sin promesas no verificadas'],
    humanTalkTracks: [
      {
        scenario: 'Cliente preocupado por respuestas robóticas',
        recommendedResponse: 'Nuestro sistema responde al instante preguntas factuales y transfiere con contexto completo a un especialista humano cuando detecta matices.',
        proofPoint: 'Reducción demostrable en repetición de contexto por parte del cliente.',
        citationIndices: [1],
      },
    ],
    botSystemPrompt: 'Eres el asistente verificado. Responde únicamente con hechos confirmados y transfiere a un especialista humano ante dudas contractuales.',
    botGuardrails: ['No inventar precios ni comparativas sin fuente', 'Escalar a humano en <2 turnos si hay frustración'],
    botFaqPairs: [
      {
        userIntent: '¿Cómo funciona la atención híbrida?',
        groundedBotReply: 'Resuelvo dudas inmediatas con documentación oficial y conecto con un asesor humano en cualquier momento.',
        escalationRule: 'Escalar inmediatamente si el cliente solicita negociación o soporte crítico.',
        citationIndices: [1],
      },
    ],
  },
  sources: [
    { index: 1, title: 'Intercom Pricing & Fin AI Overview', url: 'https://www.intercom.com/pricing', domain: 'intercom.com' },
    { index: 2, title: 'AI Customer Service Market Report', url: 'https://techcrunch.com/ai-support', domain: 'techcrunch.com' },
  ],
};

test('validateBriefInput rejects empty or too-short subjects and parses competitors cleanly', () => {
  const emptyRes = validateBriefInput({
    targetSubject: '   ',
    competitorsInput: 'Zendesk, Freshdesk',
    strategicLens: 'balanced',
    language: 'es',
  });
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.error && emptyRes.error.length > 5);

  const validRes = validateBriefInput({
    targetSubject: '  Intercom ',
    competitorsInput: 'Zendesk, Intercom, Sierra AI ; Freshdesk\nHubSpot, ExtraIgnored',
    strategicLens: 'communication-enablement',
    language: 'en',
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.sanitizedSubject, 'Intercom');
  // Deduplicates targetSubject ("Intercom") and caps at 4 competitors
  assert.deepEqual(validRes.parsedCompetitors, ['Zendesk', 'Sierra AI', 'Freshdesk', 'HubSpot']);
});

test('deduplicateGroundedSources filters invalid URLs and assigns sequential 1-based indices', () => {
  const sources = deduplicateGroundedSources([
    { url: 'https://www.stripe.com/docs', title: 'Stripe Docs' },
    { url: 'https://www.stripe.com/docs', title: 'Duplicate Stripe' },
    { url: 'javascript:alert(1)', title: 'Bad URL' },
    { url: 'https://adyen.com/pricing', title: '' },
  ]);
  assert.equal(sources.length, 2);
  assert.equal(sources[0].index, 1);
  assert.equal(sources[0].domain, 'stripe.com');
  assert.equal(sources[1].index, 2);
  assert.equal(sources[1].title, 'adyen.com');
});

test('clampCitationIndices keeps only valid sorted 1-based source indices', () => {
  const clamped = clampCitationIndices([3, 1, 99, 0, -2, 1, '2'], 3);
  assert.deepEqual(clamped, [1, 2, 3]);
  assert.deepEqual(clampCitationIndices([1, 2], 0), []);
});

test('compileBriefToMarkdown outputs SWOT matrix, comparison table, human/bot playbook, and sources', () => {
  const md = compileBriefToMarkdown(SAMPLE_BRIEF);
  assert.ok(md.includes('# Informe Estratégico: Intercom'));
  assert.ok(md.includes('| Dimensión | Intercom | Zendesk | Sierra AI |'));
  assert.ok(md.includes('### Fortalezas (Strengths)'));
  assert.ok(md.includes('### Debilidades (Weaknesses)'));
  assert.ok(md.includes('### Oportunidades (Opportunities)'));
  assert.ok(md.includes('### Amenazas (Threats)'));
  assert.ok(md.includes('Playbook de Comunicación Humana y de Bots'));
  assert.ok(md.includes('https://www.intercom.com/pricing'));
});

test('buildGoogleSlidesRequests generates 6 structured slides with title and body insertions', () => {
  const deck = buildGoogleSlidesRequests(SAMPLE_BRIEF);
  assert.ok(deck.title.includes('Acme Advisory'));
  // 6 slides * 3 requests per slide (createSlide, insertText title, insertText body) = 18 requests
  assert.equal(deck.batchRequests.length, 18);
  assert.equal(slugifyFilename('Informe Estratégico: Intercom & IA!'), 'informe-estrategico-intercom-ia');
});
