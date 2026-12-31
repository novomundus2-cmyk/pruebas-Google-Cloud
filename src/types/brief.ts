export type BriefLanguage = 'es' | 'en';

export type StrategicLens =
  | 'balanced'
  | 'communication-enablement'
  | 'competitive-displacement'
  | 'market-entry';

export interface GroundedSource {
  index: number;
  title: string;
  url: string;
  domain: string;
}

export interface KeyMetric {
  label: string;
  value: string;
  context: string;
  citationIndices: number[];
}

export interface CitedFact {
  category: string;
  claim: string;
  evidence: string;
  citationIndices: number[];
}

export interface NewsItem {
  date: string;
  headline: string;
  summary: string;
  impact: 'Positive' | 'Neutral' | 'Watch';
  sourceName: string;
  citationIndices: number[];
}

export interface ComparisonCell {
  entity: string;
  value: string;
}

export interface ComparisonRow {
  dimension: string;
  cells: ComparisonCell[];
  strategicTakeaway: string;
}

export interface SwotItem {
  title: string;
  detail: string;
  implication: string;
  citationIndices: number[];
}

export interface SwotMatrix {
  strengths: SwotItem[];
  weaknesses: SwotItem[];
  opportunities: SwotItem[];
  threats: SwotItem[];
}

export interface HumanTalkTrack {
  scenario: string;
  recommendedResponse: string;
  proofPoint: string;
  citationIndices: number[];
}

export interface BotFaqPair {
  userIntent: string;
  groundedBotReply: string;
  escalationRule: string;
  citationIndices: number[];
}

export interface CommunicationPlaybook {
  humanPositioningSummary: string;
  toneGuidelines: string[];
  humanTalkTracks: HumanTalkTrack[];
  botSystemPrompt: string;
  botGuardrails: string[];
  botFaqPairs: BotFaqPair[];
}

export interface ResearchBrief {
  id: string;
  createdAt: string;
  language: BriefLanguage;
  targetSubject: string;
  competitors: string[];
  industry: string;
  clientLabel?: string;
  strategicLens: StrategicLens;
  title: string;
  executiveSummary: string;
  monetizationAdvisoryNote: string;
  keyMetrics: KeyMetric[];
  citedFacts: CitedFact[];
  recentNews: NewsItem[];
  comparisonColumns: string[];
  comparisonRows: ComparisonRow[];
  swot: SwotMatrix;
  communicationPlaybook: CommunicationPlaybook;
  sources: GroundedSource[];
}

export interface BriefGenerationInput {
  targetSubject: string;
  competitorsInput?: string;
  strategicLens: StrategicLens;
  language: BriefLanguage;
  clientLabel?: string;
}

export type NoteCategoryTag =
  | 'swot'
  | 'human-comms'
  | 'bot-prompt'
  | 'competitor'
  | 'monetization';

export interface StrategicNoteItem {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  tag: NoteCategoryTag;
  pinned: boolean;
  briefTitle: string;
  createdAt: string;
  updatedAt: string;
}
