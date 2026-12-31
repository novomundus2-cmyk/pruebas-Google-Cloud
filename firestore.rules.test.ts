import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/**
 * Deterministic Security Rule Gate Evaluator mirroring firestore.rules
 * Verifies all 12 "Dirty Dozen" adversarial payloads from security_spec.md return PERMISSION_DENIED.
 */

interface MockAuth {
  uid: string;
  email_verified: boolean;
}

const REQUEST_TIME = '2026-12-30T19:50:00.000Z';
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;

const ALLOWED_NOTE_KEYS = [
  'ownerId',
  'title',
  'content',
  'tag',
  'pinned',
  'briefTitle',
  'createdAt',
  'updatedAt',
];

const ALLOWED_NOTE_TAGS = ['swot', 'human-comms', 'bot-prompt', 'competitor', 'monetization'];

const ALLOWED_BRIEF_KEYS = [
  'ownerId',
  'title',
  'targetSubject',
  'industry',
  'language',
  'executiveSummary',
  'payload',
  'createdAt',
  'updatedAt',
];

const ALLOWED_PAYLOAD_KEYS = [
  'id',
  'createdAt',
  'language',
  'targetSubject',
  'competitors',
  'industry',
  'clientLabel',
  'strategicLens',
  'title',
  'executiveSummary',
  'monetizationAdvisoryNote',
  'keyMetrics',
  'citedFacts',
  'recentNews',
  'comparisonColumns',
  'comparisonRows',
  'swot',
  'communicationPlaybook',
  'sources',
];

function isValidId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && ID_REGEX.test(id);
}

function hasExactKeys(obj: Record<string, unknown>, allowed: string[]): boolean {
  const keys = Object.keys(obj);
  return (
    allowed.every((k) => keys.includes(k)) &&
    keys.every((k) => allowed.includes(k))
  );
}

function isValidNote(data: Record<string, unknown>, auth: MockAuth | null): boolean {
  if (!auth) return false;
  if (!hasExactKeys(data, ALLOWED_NOTE_KEYS)) return false;
  if (
    typeof data.ownerId !== 'string' ||
    data.ownerId.length < 1 ||
    data.ownerId.length > 128 ||
    !ID_REGEX.test(data.ownerId) ||
    data.ownerId !== auth.uid
  ) {
    return false;
  }
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 160) return false;
  if (typeof data.content !== 'string' || data.content.length < 1 || data.content.length > 3000) return false;
  if (typeof data.tag !== 'string' || !ALLOWED_NOTE_TAGS.includes(data.tag)) return false;
  if (typeof data.pinned !== 'boolean') return false;
  if (typeof data.briefTitle !== 'string' || data.briefTitle.length > 240) return false;
  return true;
}

function isValidBrief(data: Record<string, unknown>, auth: MockAuth | null): boolean {
  if (!auth) return false;
  if (!hasExactKeys(data, ALLOWED_BRIEF_KEYS)) return false;
  if (typeof data.ownerId !== 'string' || data.ownerId !== auth.uid || !isValidId(data.ownerId)) {
    return false;
  }
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 240) return false;
  if (typeof data.targetSubject !== 'string' || data.targetSubject.length < 2 || data.targetSubject.length > 140) return false;
  if (typeof data.industry !== 'string' || data.industry.length < 1 || data.industry.length > 140) return false;
  if (data.language !== 'es' && data.language !== 'en') return false;
  if (typeof data.executiveSummary !== 'string' || data.executiveSummary.length < 1 || data.executiveSummary.length > 4000) return false;
  if (!data.payload || typeof data.payload !== 'object' || Array.isArray(data.payload)) return false;
  if (!hasExactKeys(data.payload as Record<string, unknown>, ALLOWED_PAYLOAD_KEYS)) return false;
  return true;
}

function evaluateNoteCreate(id: string, data: Record<string, unknown>, auth: MockAuth | null): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(id)) return 'PERMISSION_DENIED';
  if (!isValidNote(data, auth)) return 'PERMISSION_DENIED';
  if (data.createdAt !== REQUEST_TIME || data.updatedAt !== REQUEST_TIME) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

function evaluateNoteUpdate(
  id: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>,
  auth: MockAuth | null,
): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(id)) return 'PERMISSION_DENIED';
  if (!isValidNote(incoming, auth)) return 'PERMISSION_DENIED';
  if (existing.ownerId !== auth.uid) return 'PERMISSION_DENIED';
  if (incoming.ownerId !== existing.ownerId || incoming.createdAt !== existing.createdAt) {
    return 'PERMISSION_DENIED';
  }
  if (incoming.updatedAt !== REQUEST_TIME) return 'PERMISSION_DENIED';

  const affected = Object.keys(incoming).filter((k) => incoming[k] !== existing[k]);
  const isPinAction = affected.every((k) => ['pinned', 'updatedAt'].includes(k));
  const isEditAction = affected.every((k) => ['title', 'content', 'tag', 'updatedAt'].includes(k));
  return isPinAction || isEditAction ? 'ALLOW' : 'PERMISSION_DENIED';
}

function evaluateBriefCreate(id: string, data: Record<string, unknown>, auth: MockAuth | null): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth || !auth.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(id)) return 'PERMISSION_DENIED';
  if (!isValidBrief(data, auth)) return 'PERMISSION_DENIED';
  if (data.createdAt !== REQUEST_TIME || data.updatedAt !== REQUEST_TIME) return 'PERMISSION_DENIED';
  return 'ALLOW';
}

function evaluateBriefGet(id: string, existing: Record<string, unknown>, auth: MockAuth | null): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth) return 'PERMISSION_DENIED';
  if (!isValidId(id)) return 'PERMISSION_DENIED';
  return existing.ownerId === auth.uid ? 'ALLOW' : 'PERMISSION_DENIED';
}

function evaluateBriefList(docs: Array<Record<string, unknown>>, queryOwnerFilter: string | null, auth: MockAuth | null): 'ALLOW' | 'PERMISSION_DENIED' {
  if (!auth) return 'PERMISSION_DENIED';
  if (queryOwnerFilter !== auth.uid) return 'PERMISSION_DENIED';
  return docs.every((d) => d.ownerId === auth.uid) ? 'ALLOW' : 'PERMISSION_DENIED';
}

const VALID_PAYLOAD = {
  id: 'vb_01',
  createdAt: '2026-12-30T19:50:00.000Z',
  language: 'es',
  targetSubject: 'Intercom',
  competitors: ['Zendesk'],
  industry: 'SaaS',
  clientLabel: '',
  strategicLens: 'balanced',
  title: 'Informe Intercom',
  executiveSummary: 'Resumen verificado.',
  monetizationAdvisoryNote: 'Oportunidad B2B.',
  keyMetrics: [],
  citedFacts: [],
  recentNews: [],
  comparisonColumns: ['Intercom', 'Zendesk'],
  comparisonRows: [],
  swot: { strengths: [], weaknesses: [], opportunities: [], threats: [] },
  communicationPlaybook: {},
  sources: [],
};

const VALID_NOTE = {
  ownerId: 'uid_owner',
  title: 'Punto clave SWOT',
  content: 'Alinear guion comercial con prompts del chatbot.',
  tag: 'swot',
  pinned: true,
  briefTitle: 'Informe Intercom',
  createdAt: REQUEST_TIME,
  updatedAt: REQUEST_TIME,
};

const VALID_BRIEF = {
  ownerId: 'uid_owner',
  title: 'Informe Intercom',
  targetSubject: 'Intercom',
  industry: 'SaaS',
  language: 'es',
  executiveSummary: 'Resumen verificado.',
  payload: VALID_PAYLOAD,
  createdAt: REQUEST_TIME,
  updatedAt: REQUEST_TIME,
};

test('Valid owner writes succeed and Dirty Dozen adversarial payloads all return PERMISSION_DENIED', () => {
  const verifiedOwner: MockAuth = { uid: 'uid_owner', email_verified: true };
  const attacker: MockAuth = { uid: 'uid_attacker', email_verified: true };
  const unverifiedOwner: MockAuth = { uid: 'uid_owner', email_verified: false };

  // Baseline valid operations
  assert.equal(evaluateNoteCreate('note_01', VALID_NOTE, verifiedOwner), 'ALLOW');
  assert.equal(evaluateBriefCreate('vb_01', VALID_BRIEF, verifiedOwner), 'ALLOW');

  // 1. Identity Spoofing on Brief Create
  assert.equal(
    evaluateBriefCreate('vb_01', { ...VALID_BRIEF, ownerId: 'uid_victim' }, attacker),
    'PERMISSION_DENIED',
  );

  // 2. Unverified Email Write
  assert.equal(evaluateNoteCreate('note_01', VALID_NOTE, unverifiedOwner), 'PERMISSION_DENIED');

  // 3. Shadow / Ghost Field Injection on Create
  assert.equal(
    evaluateNoteCreate('note_01', { ...VALID_NOTE, isAdmin: true }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 4. Shadow / Ghost Field Injection on Update
  assert.equal(
    evaluateNoteUpdate('note_01', VALID_NOTE, { ...VALID_NOTE, isVerified: true }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 5. ID Poisoning Attack (special chars & >128 chars)
  assert.equal(evaluateNoteCreate('bad$id!spaces', VALID_NOTE, verifiedOwner), 'PERMISSION_DENIED');
  assert.equal(evaluateNoteCreate('a'.repeat(135), VALID_NOTE, verifiedOwner), 'PERMISSION_DENIED');

  // 6. Cross-Tenant Document Get
  assert.equal(evaluateBriefGet('vb_01', VALID_BRIEF, attacker), 'PERMISSION_DENIED');

  // 7. Blanket List Scraping Attack (missing ownerId query constraint)
  assert.equal(evaluateBriefList([VALID_BRIEF], null, attacker), 'PERMISSION_DENIED');

  // 8. Immutable ownerId Transfer on Update
  assert.equal(
    evaluateNoteUpdate('note_01', VALID_NOTE, { ...VALID_NOTE, ownerId: 'uid_other' }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 9. Forged Client Timestamp
  assert.equal(
    evaluateNoteCreate('note_01', { ...VALID_NOTE, createdAt: '2020-01-01T00:00:00.000Z' }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 10. Denial-of-Wallet Oversized String (>3000 chars)
  assert.equal(
    evaluateNoteCreate('note_01', { ...VALID_NOTE, content: 'x'.repeat(3005) }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 11. Value / Enum Poisoning on Update
  assert.equal(
    evaluateNoteUpdate('note_01', VALID_NOTE, { ...VALID_NOTE, tag: 'hacked-enum' }, verifiedOwner),
    'PERMISSION_DENIED',
  );

  // 12. Nested Map Key Smuggling in Brief payload
  assert.equal(
    evaluateBriefCreate(
      'vb_02',
      { ...VALID_BRIEF, payload: { ...VALID_PAYLOAD, hiddenSecret: 'injected' } },
      verifiedOwner,
    ),
    'PERMISSION_DENIED',
  );
});

test('Firestore rules file enforces Eight Pillars structural invariants', () => {
  const rulesPath = fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules';
  const rulesText = fs.readFileSync(rulesPath, 'utf-8');
  assert.ok(rulesText.includes("rules_version = '2';"));
  assert.ok(rulesText.includes('allow read, write: if false;'));
  assert.ok(rulesText.includes('request.auth.token.email_verified == true'));
  assert.ok(rulesText.includes('isValidBrief(incoming())'));
  assert.ok(rulesText.includes('isValidNote(incoming())'));
  assert.ok(rulesText.includes('affectedKeys().hasOnly'));
  assert.ok(rulesText.includes('request.time'));
});
