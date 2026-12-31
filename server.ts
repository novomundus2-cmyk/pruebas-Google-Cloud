import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), '.data');
const SHARES_FILE = path.join(DATA_DIR, 'shares.json');
const MAX_SHARES = 200;
const BRIEF_CACHE_MAX = 40;
const BRIEF_CACHE_TTL_MS = 15 * 60 * 1000;

// O(1) In-Memory LRU Store for Shared Briefs (eliminates synchronous fs.readFileSync on requests)
const sharedBriefsMemory = new Map<string, unknown>();
let persistQueue: Promise<void> = Promise.resolve();

function hydrateSharesFromDiskOnce(): void {
  try {
    if (!fs.existsSync(SHARES_FILE)) return;
    const raw = fs.readFileSync(SHARES_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        sharedBriefsMemory.set(k, v);
      }
    }
  } catch (err) {
    console.error('Error hydrating shared briefs store:', err);
  }
}
hydrateSharesFromDiskOnce();

function getSharedBriefFast(id: string): unknown | undefined {
  const hit = sharedBriefsMemory.get(id);
  if (hit !== undefined) {
    // Refresh LRU order in O(1)
    sharedBriefsMemory.delete(id);
    sharedBriefsMemory.set(id, hit);
  }
  return hit;
}

function saveSharedBrief(id: string, brief: unknown): void {
  if (sharedBriefsMemory.has(id)) {
    sharedBriefsMemory.delete(id);
  }
  sharedBriefsMemory.set(id, brief);
  while (sharedBriefsMemory.size > MAX_SHARES) {
    const oldestKey = sharedBriefsMemory.keys().next().value;
    if (!oldestKey) break;
    sharedBriefsMemory.delete(oldestKey);
  }

  const snapshotObj = Object.fromEntries(sharedBriefsMemory.entries());
  persistQueue = persistQueue
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      await fs.promises.writeFile(SHARES_FILE, JSON.stringify(snapshotObj), 'utf-8');
    })
    .catch((err) => {
      console.error('Async share persistence error:', err);
    });
}

// Bounded TTL + LRU Cache and In-Flight Coalescing for Brief Generation
const generationCache = new Map<string, { expiresAt: number; brief: Record<string, unknown> }>();
const inflightGenerations = new Map<string, Promise<Record<string, unknown>>>();

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, '');
  } catch {
    return 'web-source';
  }
}

let cachedGeminiKey = '';
let cachedGeminiInstance: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is missing. Please configure your Gemini API key in Settings > Secrets.');
  }
  if (!cachedGeminiInstance || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiInstance = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiInstance;
}

const BRIEF_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    industry: { type: 'string' },
    competitors: {
      type: 'array',
      items: { type: 'string' },
    },
    executiveSummary: { type: 'string' },
    monetizationAdvisoryNote: { type: 'string' },
    keyMetrics: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
          context: { type: 'string' },
          citationIndices: { type: 'array', items: { type: 'integer' } },
        },
        required: ['label', 'value', 'context', 'citationIndices'],
      },
    },
    citedFacts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          claim: { type: 'string' },
          evidence: { type: 'string' },
          citationIndices: { type: 'array', items: { type: 'integer' } },
        },
        required: ['category', 'claim', 'evidence', 'citationIndices'],
      },
    },
    recentNews: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          date: { type: 'string' },
          headline: { type: 'string' },
          summary: { type: 'string' },
          impact: { type: 'string' },
          sourceName: { type: 'string' },
          citationIndices: { type: 'array', items: { type: 'integer' } },
        },
        required: ['date', 'headline', 'summary', 'impact', 'sourceName', 'citationIndices'],
      },
    },
    comparisonColumns: {
      type: 'array',
      items: { type: 'string' },
    },
    comparisonRows: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          dimension: { type: 'string' },
          cells: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                entity: { type: 'string' },
                value: { type: 'string' },
              },
              required: ['entity', 'value'],
            },
          },
          strategicTakeaway: { type: 'string' },
        },
        required: ['dimension', 'cells', 'strategicTakeaway'],
      },
    },
    swot: {
      type: 'object',
      properties: {
        strengths: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
              implication: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['title', 'detail', 'implication', 'citationIndices'],
          },
        },
        weaknesses: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
              implication: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['title', 'detail', 'implication', 'citationIndices'],
          },
        },
        opportunities: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
              implication: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['title', 'detail', 'implication', 'citationIndices'],
          },
        },
        threats: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
              implication: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['title', 'detail', 'implication', 'citationIndices'],
          },
        },
      },
      required: ['strengths', 'weaknesses', 'opportunities', 'threats'],
    },
    communicationPlaybook: {
      type: 'object',
      properties: {
        humanPositioningSummary: { type: 'string' },
        toneGuidelines: { type: 'array', items: { type: 'string' } },
        humanTalkTracks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              scenario: { type: 'string' },
              recommendedResponse: { type: 'string' },
              proofPoint: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['scenario', 'recommendedResponse', 'proofPoint', 'citationIndices'],
          },
        },
        botSystemPrompt: { type: 'string' },
        botGuardrails: { type: 'array', items: { type: 'string' } },
        botFaqPairs: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              userIntent: { type: 'string' },
              groundedBotReply: { type: 'string' },
              escalationRule: { type: 'string' },
              citationIndices: { type: 'array', items: { type: 'integer' } },
            },
            required: ['userIntent', 'groundedBotReply', 'escalationRule', 'citationIndices'],
          },
        },
      },
      required: [
        'humanPositioningSummary',
        'toneGuidelines',
        'humanTalkTracks',
        'botSystemPrompt',
        'botGuardrails',
        'botFaqPairs',
      ],
    },
  },
  required: [
    'title',
    'industry',
    'competitors',
    'executiveSummary',
    'monetizationAdvisoryNote',
    'keyMetrics',
    'citedFacts',
    'recentNews',
    'comparisonColumns',
    'comparisonRows',
    'swot',
    'communicationPlaybook',
  ],
};

function clampIndices(raw: unknown, max: number): number[] {
  if (!Array.isArray(raw) || max <= 0) return [];
  const set = new Set<number>();
  for (const v of raw) {
    const n = typeof v === 'number' ? Math.trunc(v) : Number.parseInt(String(v), 10);
    if (Number.isInteger(n) && n >= 1 && n <= max) {
      set.add(n);
    }
  }
  return Array.from(set).sort((a, b) => a - b);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(express.json({ limit: '512kb' }));

  app.post('/api/briefs/generate', async (req, res) => {
    try {
      const targetSubject = String(req.body?.targetSubject ?? '').trim();
      const competitorsInput = String(req.body?.competitorsInput ?? '').trim();
      const strategicLens = String(req.body?.strategicLens ?? 'communication-enablement').trim();
      const language = req.body?.language === 'en' ? 'en' : 'es';
      const clientLabel = String(req.body?.clientLabel ?? '').trim().slice(0, 140);

      if (!targetSubject || targetSubject.length < 2 || targetSubject.length > 140) {
        res.status(400).json({
          error:
            language === 'es'
              ? 'Introduce una empresa o tema válido (entre 2 y 140 caracteres).'
              : 'Please provide a valid target company or topic (2 to 140 characters).',
        });
        return;
      }

      const namedCompetitors = competitorsInput
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length > 0 && s.toLowerCase() !== targetSubject.toLowerCase())
        .slice(0, 4);

      const cacheKey = [
        targetSubject.toLowerCase(),
        namedCompetitors.map((c) => c.toLowerCase()).sort().join(','),
        strategicLens,
        language,
        clientLabel.toLowerCase(),
      ].join('|');

      const now = Date.now();
      const cachedHit = generationCache.get(cacheKey);
      if (cachedHit && cachedHit.expiresAt > now) {
        generationCache.delete(cacheKey);
        generationCache.set(cacheKey, cachedHit);
        const clonedId = `vb_${crypto.randomBytes(6).toString('hex')}`;
        const clonedBrief = {
          ...cachedHit.brief,
          id: clonedId,
          createdAt: new Date().toISOString(),
        };
        saveSharedBrief(clonedId, clonedBrief);
        res.json({ brief: clonedBrief, cached: true });
        return;
      }

      let pendingPromise = inflightGenerations.get(cacheKey);
      if (!pendingPromise) {
        pendingPromise = (async () => {
          const ai = getGeminiClient();

      // Pass 1: Live Google Search Grounding to gather verifiable facts, recent news, competitor comparison data, and communication signals
      const searchPrompt = [
        `Conduct live, thorough market and competitor research on: "${targetSubject}".`,
        namedCompetitors.length > 0
          ? `Specifically compare "${targetSubject}" against these competitors: ${namedCompetitors.join(', ')}.`
          : `Identify the top 3 real direct competitors to "${targetSubject}" and compare them directly.`,
        `Strategic focus lens: ${strategicLens}.`,
        `Gather:`,
        `1. Concrete verified facts, pricing/business model details, market positioning, and quantitative metrics with sources.`,
        `2. Recent news, product launches, partnerships, regulatory updates, or market shifts (with dates and publication names).`,
        `3. Side-by-side comparison dimensions across ${targetSubject} and its top competitors (pricing model, core differentiation, target customer segment, AI/automation & customer communication capabilities, key limitations).`,
        `4. Evidence for a rigorous SWOT analysis (Strengths, Weaknesses, Opportunities, Threats).`,
        `5. Actionable insights to improve enterprise human communication (sales/support objection handling & positioning) and conversational bot communication (accurate grounded FAQ answers, tone alignment, and human escalation rules).`,
      ].join('\n');

      const searchInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: searchPrompt,
        system_instruction:
          'You are an executive market intelligence researcher. Use Google Search to verify live facts, recent news dates, and real competitor positioning. Be factual, specific, and objective.',
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const groundedText = searchInteraction.output_text ?? '';

      // Extract grounded web citation URLs from model_output blocks
      const seenUrls = new Map<string, { index: number; title: string; url: string; domain: string }>();
      for (const step of searchInteraction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  const cleanUrl = ann.url.trim();
                  if (
                    (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) &&
                    !seenUrls.has(cleanUrl)
                  ) {
                    const domain = extractDomain(cleanUrl);
                    seenUrls.set(cleanUrl, {
                      index: seenUrls.size + 1,
                      title: (ann.title ?? '').trim() || domain,
                      url: cleanUrl,
                      domain,
                    });
                  }
                }
              }
            }
          }
        }
      }

      const sources = Array.from(seenUrls.values());
      const numberedSourcesCatalog =
        sources.length > 0
          ? sources.map((s) => `[${s.index}] ${s.title} (${s.domain}) - ${s.url}`).join('\n')
          : 'No external URL annotations returned; leave citationIndices empty [].';

      // Pass 2: Compile grounded findings into strict structured JSON brief + SWOT + Human & Bot Communication Playbook
      const outputLangLabel =
        language === 'es'
          ? 'Spanish (Español profesional de negocios)'
          : 'English (Executive B2B English)';

      const compilePrompt = [
        `Compile a complete, publication-grade Market & Competitor Research Brief in ${outputLangLabel} for "${targetSubject}".`,
        clientLabel ? `Client / Recipient Organization: "${clientLabel}".` : '',
        `Strategic Lens: ${strategicLens}.`,
        ``,
        `=== LIVE GOOGLE SEARCH RESEARCH FINDINGS ===`,
        groundedText,
        ``,
        `=== NUMBERED VERIFIED SOURCES (Use 1-based integers in citationIndices matching this list) ===`,
        numberedSourcesCatalog,
        ``,
        `Requirements:`,
        `- Write ALL prose fields in ${outputLangLabel} (except impact enum which must be "Positive", "Neutral", or "Watch").`,
        `- Provide 4 keyMetrics, 5-6 citedFacts across distinct categories, and 4-5 recentNews items.`,
        `- comparisonColumns MUST start with "${targetSubject}" followed by 2-3 real competitors. Every comparisonRow (5-6 rows) MUST include a cell for each column in comparisonColumns.`,
        `- swot MUST contain 3-4 concrete items in each quadrant (strengths, weaknesses, opportunities, threats) directly synthesized from the gathered facts, news, and competitor comparison.`,
        `- communicationPlaybook MUST deliver practical enterprise value for BOTH human teams (3 objection/positioning talk tracks with verified proof points) AND conversational bots/AI agents (a ready-to-deploy grounded botSystemPrompt, 4 botGuardrails preventing hallucinations, and 3-4 botFaqPairs with clear human escalation triggers).`,
        `- monetizationAdvisoryNote: 2-3 crisp sentences explaining the highest-ROI consulting, B2B service, or communication optimization opportunity revealed by this brief.`,
      ]
        .filter(Boolean)
        .join('\n');

      const structuredInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: compilePrompt,
        system_instruction:
          'You are a Principal Competitive Intelligence & Enterprise Communication Architect. Produce strictly valid JSON matching the requested schema, grounded exclusively in the provided research findings and source indices.',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: BRIEF_RESPONSE_SCHEMA,
        },
        store: false,
      });

      const rawJson = structuredInteraction.output_text?.trim();
      if (!rawJson) {
        throw new Error('Empty structured response from Gemini.');
      }

      const parsed = JSON.parse(rawJson);
      const maxSource = sources.length;

      const normalizeImpact = (val: unknown): 'Positive' | 'Neutral' | 'Watch' => {
        const s = String(val ?? '').toLowerCase();
        if (s.includes('pos')) return 'Positive';
        if (s.includes('watch') || s.includes('neg') || s.includes('risk') || s.includes('alert')) {
          return 'Watch';
        }
        return 'Neutral';
      };

      const normalizeSwotList = (list: unknown) =>
        Array.isArray(list)
          ? list.map((item: Record<string, unknown>) => ({
              title: String(item?.title ?? ''),
              detail: String(item?.detail ?? ''),
              implication: String(item?.implication ?? ''),
              citationIndices: clampIndices(item?.citationIndices, maxSource),
            }))
          : [];

      const briefId = `vb_${crypto.randomBytes(6).toString('hex')}`;
      const brief = {
        id: briefId,
        createdAt: new Date().toISOString(),
        language,
        targetSubject,
        competitors: Array.isArray(parsed.competitors)
          ? parsed.competitors.map((c: unknown) => String(c))
          : namedCompetitors,
        industry: String(parsed.industry ?? 'Market Intelligence'),
        clientLabel: clientLabel || undefined,
        strategicLens,
        title: String(parsed.title ?? `${targetSubject} — Research Brief`),
        executiveSummary: String(parsed.executiveSummary ?? ''),
        monetizationAdvisoryNote: String(parsed.monetizationAdvisoryNote ?? ''),
        keyMetrics: Array.isArray(parsed.keyMetrics)
          ? parsed.keyMetrics.map((m: Record<string, unknown>) => ({
              label: String(m?.label ?? ''),
              value: String(m?.value ?? ''),
              context: String(m?.context ?? ''),
              citationIndices: clampIndices(m?.citationIndices, maxSource),
            }))
          : [],
        citedFacts: Array.isArray(parsed.citedFacts)
          ? parsed.citedFacts.map((f: Record<string, unknown>) => ({
              category: String(f?.category ?? 'General'),
              claim: String(f?.claim ?? ''),
              evidence: String(f?.evidence ?? ''),
              citationIndices: clampIndices(f?.citationIndices, maxSource),
            }))
          : [],
        recentNews: Array.isArray(parsed.recentNews)
          ? parsed.recentNews.map((n: Record<string, unknown>) => ({
              date: String(n?.date ?? 'Recent'),
              headline: String(n?.headline ?? ''),
              summary: String(n?.summary ?? ''),
              impact: normalizeImpact(n?.impact),
              sourceName: String(n?.sourceName ?? 'Web'),
              citationIndices: clampIndices(n?.citationIndices, maxSource),
            }))
          : [],
        comparisonColumns: Array.isArray(parsed.comparisonColumns)
          ? parsed.comparisonColumns.map((c: unknown) => String(c))
          : [targetSubject, ...namedCompetitors],
        comparisonRows: Array.isArray(parsed.comparisonRows)
          ? parsed.comparisonRows.map((r: Record<string, unknown>) => ({
              dimension: String(r?.dimension ?? ''),
              cells: Array.isArray(r?.cells)
                ? r.cells.map((cell: Record<string, unknown>) => ({
                    entity: String(cell?.entity ?? ''),
                    value: String(cell?.value ?? '—'),
                  }))
                : [],
              strategicTakeaway: String(r?.strategicTakeaway ?? ''),
            }))
          : [],
        swot: {
          strengths: normalizeSwotList(parsed.swot?.strengths),
          weaknesses: normalizeSwotList(parsed.swot?.weaknesses),
          opportunities: normalizeSwotList(parsed.swot?.opportunities),
          threats: normalizeSwotList(parsed.swot?.threats),
        },
        communicationPlaybook: {
          humanPositioningSummary: String(
            parsed.communicationPlaybook?.humanPositioningSummary ?? '',
          ),
          toneGuidelines: Array.isArray(parsed.communicationPlaybook?.toneGuidelines)
            ? parsed.communicationPlaybook.toneGuidelines.map((t: unknown) => String(t))
            : [],
          humanTalkTracks: Array.isArray(parsed.communicationPlaybook?.humanTalkTracks)
            ? parsed.communicationPlaybook.humanTalkTracks.map((t: Record<string, unknown>) => ({
                scenario: String(t?.scenario ?? ''),
                recommendedResponse: String(t?.recommendedResponse ?? ''),
                proofPoint: String(t?.proofPoint ?? ''),
                citationIndices: clampIndices(t?.citationIndices, maxSource),
              }))
            : [],
          botSystemPrompt: String(parsed.communicationPlaybook?.botSystemPrompt ?? ''),
          botGuardrails: Array.isArray(parsed.communicationPlaybook?.botGuardrails)
            ? parsed.communicationPlaybook.botGuardrails.map((g: unknown) => String(g))
            : [],
          botFaqPairs: Array.isArray(parsed.communicationPlaybook?.botFaqPairs)
            ? parsed.communicationPlaybook.botFaqPairs.map((f: Record<string, unknown>) => ({
                userIntent: String(f?.userIntent ?? ''),
                groundedBotReply: String(f?.groundedBotReply ?? ''),
                escalationRule: String(f?.escalationRule ?? ''),
                citationIndices: clampIndices(f?.citationIndices, maxSource),
              }))
            : [],
        },
        sources,
      };

          return brief;
        })();

        inflightGenerations.set(cacheKey, pendingPromise);
      }

      let brief: Record<string, unknown>;
      try {
        brief = await pendingPromise;
      } finally {
        inflightGenerations.delete(cacheKey);
      }

      generationCache.set(cacheKey, {
        expiresAt: Date.now() + BRIEF_CACHE_TTL_MS,
        brief,
      });
      while (generationCache.size > BRIEF_CACHE_MAX) {
        const oldest = generationCache.keys().next().value;
        if (!oldest) break;
        generationCache.delete(oldest);
      }

      // Also pre-register in shared store so instant share links resolve immediately
      saveSharedBrief(String(brief.id), brief);

      res.json({ brief });
    } catch (error: unknown) {
      console.error('Gemini brief generation error:', error);
      const rawMessage = error instanceof Error ? error.message : 'Failed to generate research brief.';
      const status =
        rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')
          ? 403
          : rawMessage.includes('RESOURCE_EXHAUSTED')
            ? 429
            : 500;
      let friendlyMessage = rawMessage;
      if (status === 403) {
        friendlyMessage =
          'Gemini API key error (403/Invalid Key). Please verify your API key in the Settings > Secrets panel.';
      } else if (status === 429) {
        friendlyMessage =
          'Gemini API quota reached (429). Upgrading to a billing-enabled API key in Settings > Secrets increases your quota.';
      }
      res.status(status).json({ error: friendlyMessage });
    }
  });

  app.post('/api/shares', (req, res) => {
    try {
      const brief = req.body?.brief;
      if (!brief || typeof brief !== 'object' || !brief.title || !brief.targetSubject) {
        res.status(400).json({ error: 'Invalid brief payload for sharing.' });
        return;
      }
      const shareId =
        typeof brief.id === 'string' && /^[a-zA-Z0-9_-]{4,40}$/.test(brief.id)
          ? brief.id
          : `vb_${crypto.randomBytes(6).toString('hex')}`;
      const stored = { ...brief, id: shareId };
      saveSharedBrief(shareId, stored);
      res.json({ shareId });
    } catch (error) {
      console.error('Share save error:', error);
      res.status(500).json({ error: 'Could not create shareable link.' });
    }
  });

  app.get('/api/shares/:shareId', (req, res) => {
    const shareId = String(req.params.shareId ?? '').trim();
    if (!/^[a-zA-Z0-9_-]{4,40}$/.test(shareId)) {
      res.status(400).json({ error: 'Invalid share link identifier.' });
      return;
    }
    const brief = getSharedBriefFast(shareId);
    if (!brief) {
      res.status(404).json({ error: 'Shared research brief not found or expired.' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ brief });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VantageBrief server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
