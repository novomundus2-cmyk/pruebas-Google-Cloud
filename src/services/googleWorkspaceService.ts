import type { ResearchBrief } from '../types/brief';
import { buildGoogleSlidesRequests } from '../utils/briefUtils';

export class WorkspaceUnauthorizedError extends Error {
  constructor(message = 'Google Workspace session expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'WorkspaceUnauthorizedError';
  }
}

export interface WorkspaceDeckItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
}

async function checkWorkspaceResponse(res: Response, context: string): Promise<any> {
  if (res.status === 401) {
    throw new WorkspaceUnauthorizedError();
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.error?.message || `${context} failed (${res.status})`;
    throw new Error(detail);
  }
  return data;
}

export async function listUserPresentations(accessToken: string): Promise<WorkspaceDeckItem[]> {
  const q = encodeURIComponent(
    "mimeType='application/vnd.google-apps.presentation' and trashed=false",
  );
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=12&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,webViewLink)`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await checkWorkspaceResponse(res, 'Listing Google Slides presentations');
  return Array.isArray(data.files) ? data.files : [];
}

export async function exportBriefToGoogleSlides(
  brief: ResearchBrief,
  accessToken: string,
): Promise<{ presentationId: string; title: string; url: string }> {
  const { title, batchRequests } = buildGoogleSlidesRequests(brief);

  // 1. Create presentation
  const createRes = await fetch('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });
  const created = await checkWorkspaceResponse(createRes, 'Creating Google Slides deck');
  const presentationId: string = created.presentationId;
  const initialBlankSlideId: string | undefined = created.slides?.[0]?.objectId;

  // 2. Populate all 6 executive slides and remove initial blank slide
  const finalRequests = [...batchRequests];
  if (initialBlankSlideId) {
    finalRequests.push({
      deleteObject: { objectId: initialBlankSlideId },
    });
  }

  const batchRes = await fetch(
    `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests: finalRequests }),
    },
  );
  await checkWorkspaceResponse(batchRes, 'Populating Google Slides deck');

  return {
    presentationId,
    title,
    url: `https://docs.google.com/presentation/d/${presentationId}/edit`,
  };
}

export async function appendBriefSlidesToExistingDeck(
  brief: ResearchBrief,
  presentationId: string,
  accessToken: string,
): Promise<{ presentationId: string; url: string }> {
  // Fetch current presentation to get unique slide count and avoid objectId collisions
  const getRes = await fetch(`https://slides.googleapis.com/v1/presentations/${presentationId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const existing = await checkWorkspaceResponse(getRes, 'Reading existing presentation');
  const currentCount = Array.isArray(existing.slides) ? existing.slides.length : 0;
  const suffix = Date.now().toString(36);

  const basePayload = buildGoogleSlidesRequests(brief);
  const remappedRequests = basePayload.batchRequests.map((req) => {
    const json = JSON.stringify(req).replace(/vb_slide_/g, `vb_${suffix}_`);
    const parsed = JSON.parse(json);
    if (parsed.createSlide) {
      parsed.createSlide.insertionIndex = currentCount + parsed.createSlide.insertionIndex;
    }
    return parsed;
  });

  const batchRes = await fetch(
    `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests: remappedRequests }),
    },
  );
  await checkWorkspaceResponse(batchRes, 'Appending slides to presentation');

  return {
    presentationId,
    url: `https://docs.google.com/presentation/d/${presentationId}/edit`,
  };
}

export async function trashWorkspaceFile(fileId: string, accessToken: string): Promise<void> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ trashed: true }),
  });
  await checkWorkspaceResponse(res, 'Moving file to Google Drive trash');
}

export async function exportBriefToGoogleSheets(
  brief: ResearchBrief,
  accessToken: string,
): Promise<{ spreadsheetId: string; title: string; url: string }> {
  const isEs = brief.language === 'es';
  const sheetTitles = {
    comparison: isEs ? 'Comparativa' : 'Comparison Matrix',
    swot: 'SWOT - FODA',
    playbook: isEs ? 'Humano y Bots' : 'Human & Bot Playbook',
    sources: isEs ? 'Fuentes' : 'Cited Sources',
  };

  const title = brief.clientLabel
    ? `${brief.title} (${brief.clientLabel})`
    : `${brief.title} — Matrix`;

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [
        { properties: { title: sheetTitles.comparison } },
        { properties: { title: sheetTitles.swot } },
        { properties: { title: sheetTitles.playbook } },
        { properties: { title: sheetTitles.sources } },
      ],
    }),
  });
  const created = await checkWorkspaceResponse(createRes, 'Creating Google Sheet');
  const spreadsheetId: string = created.spreadsheetId;

  // Read actual tab names returned by the API (never assume hardcoded Sheet1)
  const actualTabs: string[] = (created.sheets ?? []).map(
    (s: { properties?: { title?: string } }) => s?.properties?.title ?? '',
  );
  const tabComparison = actualTabs[0] || sheetTitles.comparison;
  const tabSwot = actualTabs[1] || sheetTitles.swot;
  const tabPlaybook = actualTabs[2] || sheetTitles.playbook;
  const tabSources = actualTabs[3] || sheetTitles.sources;

  const cols = brief.comparisonColumns;
  const compValues: string[][] = [
    [
      isEs ? 'Dimensión' : 'Dimension',
      ...cols,
      isEs ? 'Ventaja / Conclusión' : 'Strategic Takeaway',
    ],
    ...brief.comparisonRows.map((row) => {
      const map = new Map(row.cells.map((c) => [c.entity.toLowerCase(), c.value]));
      return [
        row.dimension,
        ...cols.map((col, idx) => map.get(col.toLowerCase()) ?? row.cells[idx]?.value ?? '—'),
        row.strategicTakeaway,
      ];
    }),
  ];

  const swotValues: string[][] = [
    [
      isEs ? 'Cuadrante' : 'Quadrant',
      isEs ? 'Factor' : 'Factor',
      isEs ? 'Detalle Verificado' : 'Grounded Detail',
      isEs ? 'Implicación Estratégica' : 'Strategic Implication',
    ],
    ...brief.swot.strengths.map((i) => ['Strengths', i.title, i.detail, i.implication]),
    ...brief.swot.weaknesses.map((i) => ['Weaknesses', i.title, i.detail, i.implication]),
    ...brief.swot.opportunities.map((i) => ['Opportunities', i.title, i.detail, i.implication]),
    ...brief.swot.threats.map((i) => ['Threats', i.title, i.detail, i.implication]),
  ];

  const playbookValues: string[][] = [
    [
      isEs ? 'Canal' : 'Channel',
      isEs ? 'Escenario / Intención' : 'Scenario / Intent',
      isEs ? 'Respuesta Recomendada' : 'Recommended Reply',
      isEs ? 'Prueba o Escalado' : 'Proof Point / Escalation Rule',
    ],
    ...brief.communicationPlaybook.humanTalkTracks.map((t) => [
      'Human Team',
      t.scenario,
      t.recommendedResponse,
      t.proofPoint,
    ]),
    ...brief.communicationPlaybook.botFaqPairs.map((b) => [
      'Conversational Bot',
      b.userIntent,
      b.groundedBotReply,
      b.escalationRule,
    ]),
  ];

  const sourceValues: string[][] = [
    ['#', isEs ? 'Título' : 'Title', isEs ? 'Dominio' : 'Domain', 'URL'],
    ...brief.sources.map((s) => [String(s.index), s.title, s.domain, s.url]),
  ];

  const batchRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          { range: `'${tabComparison}'!A1`, values: compValues },
          { range: `'${tabSwot}'!A1`, values: swotValues },
          { range: `'${tabPlaybook}'!A1`, values: playbookValues },
          { range: `'${tabSources}'!A1`, values: sourceValues },
        ],
      }),
    },
  );
  await checkWorkspaceResponse(batchRes, 'Populating Google Sheet tabs');

  return {
    spreadsheetId,
    title,
    url: `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export interface ImportedKeepNote {
  name: string;
  title: string;
  textContent: string;
}

export type EnterpriseKeepResult =
  | { status: 'ok'; notes: ImportedKeepNote[] }
  | { status: 'enterprise_restricted'; detail: string }
  | { status: 'unauthorized' };

export async function fetchEnterpriseKeepNotes(
  accessToken: string,
): Promise<EnterpriseKeepResult> {
  const res = await fetch('https://keep.googleapis.com/v1/notes?pageSize=10', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) {
    return { status: 'unauthorized' };
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'enterprise_restricted',
      detail:
        data?.error?.message ||
        'Google Keep REST API requires a Google Workspace Enterprise domain with Domain-Wide Delegation enabled.',
    };
  }

  const rawNotes = Array.isArray(data?.notes) ? data.notes : [];
  const notes: ImportedKeepNote[] = rawNotes.map((n: any, idx: number) => {
    const bodyText =
      n?.body?.text?.text ||
      (Array.isArray(n?.body?.list?.listItems)
        ? n.body.list.listItems
            .map((li: any) => `${li?.checked ? '[x]' : '[ ]'} ${li?.text?.text ?? ''}`)
            .join('\n')
        : '');
    return {
      name: String(n?.name || `keep_${idx}`),
      title: String(n?.title || 'Google Keep Note').slice(0, 160),
      textContent: String(bodyText || '—').slice(0, 3000),
    };
  });

  return { status: 'ok', notes };
}
