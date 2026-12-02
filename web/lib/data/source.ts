import "server-only";
import { unstable_cache } from "next/cache";
import type { SalesRow } from "./types";

const DEFAULT_SPREADSHEET_ID = "1g8NbVYEunt55lB-0E1OLQmNkeEQbF9y73n9kH3d3xbA";
const DEFAULT_SHEET_NAME = "Данние короткі";

const BI_SUPABASE_URL = "https://rxewpevxqtfmksybykvo.supabase.co";
const BI_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ4ZXdwZXZ4cXRmbWtzeWJ5a3ZvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTEzNzMwODksImV4cCI6MjEwNjk0OTA4OX0.T9tfpmwYxsy_3KdaVw23NLGy01NlQG7cMOUBkHMJc3k";

const LOCATION_MAPPING: Record<string, string> = {
  "Ахматова NEW": "Ахматова",
  "Европарк NEW": "Європарк",
  "Оболонь NEW": "Оболонь",
  "Теремки NEW": "Теремки",
  "Кудряшова new": "Кудряшова",
  "Парк Авеню NEW": "Парк Авеню",
  "София new": "Софія",
  "Софія (NEW)": "Софія"
};

export type SyrveCoverage = {
  lastSuccessfulSync: string;
  latestDate: string;
  verifiedLocations: number;
  expectedLocations: number;
  lastFullDay: string | null;
};

export type SalesDataStatus = {
  source: "supabase" | "google-sheets" | "unknown";
  cutoffDate: string | null;
  lastSuccessfulSync: string | null;
  syrve?: SyrveCoverage;
  warehouseRows: number | null;
  monthlyAggregateRows: number | null;
  weeklyAggregateRows: number | null;
  status: "success" | "fallback" | "unavailable";
};

type SalesDataset = {
  rows: SalesRow[];
  status: SalesDataStatus;
};

type SupabaseSnapshotPayload = {
  source?: string;
  meta?: {
    cutoffDate?: string | null;
    lastSuccessfulSync?: string | null;
    warehouseRows?: number | string | null;
    monthlyAggregateRows?: number | string | null;
    weeklyAggregateRows?: number | string | null;
  };
  rows?: unknown[];
};

type SupabaseStatusPayload = {
  source?: string;
  cutoffDate?: string | null;
  lastSuccessfulSync?: string | null;
  syrve?: unknown;
  warehouseRows?: number | string | null;
  monthlyAggregateRows?: number | string | null;
  weeklyAggregateRows?: number | string | null;
  status?: string;
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (quoted && next === '"') {
        field += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }

    if (char === "," && !quoted) {
      row.push(field);
      field = "";
      continue;
    }

    if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(field);
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = "";
      continue;
    }

    field += char;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

function parseNumber(value: string): number {
  const normalized = value
    .replace(/\u00a0/g, "")
    .replace(/\s/g, "")
    .replace(",", ".")
    .replace(/[^0-9.+-]/g, "");

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function excelSerialToDate(serial: number): Date {
  const excelEpoch = Date.UTC(1899, 11, 30);
  return new Date(excelEpoch + serial * 86_400_000);
}

function utcDateStrict(year: number, month: number, day: number): Date | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

function parseSourceDate(value: string): Date | null {
  const clean = value.trim();
  if (!clean) return null;

  const numeric = Number(clean);
  if (Number.isFinite(numeric) && numeric > 30_000 && numeric < 80_000) {
    return excelSerialToDate(numeric);
  }

  const iso = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\D|$)/);
  if (iso) {
    return utcDateStrict(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  const mdy = clean.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D|$)/);
  if (mdy) {
    return utcDateStrict(Number(mdy[3]), Number(mdy[1]), Number(mdy[2]));
  }

  const dmy = clean.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\D|$)/);
  if (dmy) {
    return utcDateStrict(Number(dmy[3]), Number(dmy[2]), Number(dmy[1]));
  }

  return null;
}

function normalizeText(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

function isGarbage(value: string): boolean {
  return /#REF!|#N\/A|^None$|^nan$/i.test(value.trim());
}

type SupabaseCredentialMode = "secret" | "legacy-service-role" | "anon-fallback";
type SupabaseCredentialReadiness = SupabaseCredentialMode | "misconfigured";

function supabaseCredential(): { mode: SupabaseCredentialMode; key: string } {
  const requestedMode = process.env.BI_SUPABASE_RPC_AUTH_MODE?.trim();

  // Fail-safe default: production keeps the existing anon transport until an
  // operator explicitly opts this BI transport into an elevated server mode.
  if (!requestedMode || requestedMode === "anon" || requestedMode === "anon-fallback") {
    return { mode: "anon-fallback", key: BI_SUPABASE_ANON_KEY };
  }

  if (requestedMode === "secret") {
    const secret = process.env.BI_SUPABASE_SECRET_KEY?.trim();
    if (!secret) throw new Error("BI_SUPABASE_SECRET_KEY is not configured");
    return { mode: "secret", key: secret };
  }

  if (requestedMode === "legacy-service-role") {
    const serviceRole = process.env.BI_SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!serviceRole) throw new Error("BI_SUPABASE_SERVICE_ROLE_KEY is not configured");
    return { mode: "legacy-service-role", key: serviceRole };
  }

  throw new Error("BI_SUPABASE_RPC_AUTH_MODE is invalid");
}

// Configuration readiness only; this does not verify connectivity or RPC grants.
// Deliberately return no credentials, headers, or password.
export function supabaseRpcReadiness(): { mode: SupabaseCredentialReadiness } {
  try {
    return { mode: supabaseCredential().mode };
  } catch {
    return { mode: "misconfigured" };
  }
}

function supabaseHeaders(): HeadersInit {
  const { mode, key } = supabaseCredential();
  return {
    apikey: key,
    // New secret keys are opaque API keys, not JWT bearer tokens.
    ...(mode === "secret" ? {} : { Authorization: `Bearer ${key}` }),
    "Content-Type": "application/json",
    Accept: "application/json"
  };
}

function unwrapRpcPayload<T>(raw: unknown, functionName: string): T {
  if (
    Array.isArray(raw) &&
    raw.length === 1 &&
    raw[0] &&
    typeof raw[0] === "object" &&
    functionName in (raw[0] as Record<string, unknown>)
  ) {
    return (raw[0] as Record<string, unknown>)[functionName] as T;
  }

  return raw as T;
}

function mapSupabaseRows(rawRows: unknown[]): SalesRow[] {
  const rows: SalesRow[] = [];

  for (const raw of rawRows) {
    if (!Array.isArray(raw) || raw.length < 9) continue;

    const [date, location, brand, ownership, channelGroup, orderType, revenue, checks, markup] = raw;

    if (
      typeof date !== "string" ||
      typeof location !== "string" ||
      typeof brand !== "string" ||
      typeof ownership !== "string" ||
      typeof channelGroup !== "string" ||
      typeof orderType !== "string"
    ) {
      continue;
    }

    rows.push({
      date,
      location,
      brand,
      ownership,
      channelGroup,
      orderType,
      revenue: toNumber(revenue),
      checks: toNumber(checks),
      markup: toNumber(markup)
    });
  }

  return rows;
}

async function fetchSupabaseDataset(password: string): Promise<SalesDataset> {
  const response = await fetch(`${BI_SUPABASE_URL}/rest/v1/rpc/bi_sales_snapshot`, {
    method: "POST",
    headers: supabaseHeaders(),
    body: JSON.stringify({ p_password: password }),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000)
  });

  if (!response.ok) {
    throw new Error(`Supabase snapshot returned ${response.status}`);
  }

  const raw = await response.json();
  const payload = unwrapRpcPayload<SupabaseSnapshotPayload>(raw, "bi_sales_snapshot");
  const rows = mapSupabaseRows(Array.isArray(payload.rows) ? payload.rows : []);

  if (rows.length === 0) {
    throw new Error("Supabase snapshot returned no sales rows");
  }

  return {
    rows,
    status: {
      source: "supabase",
      cutoffDate: payload.meta?.cutoffDate ?? null,
      lastSuccessfulSync: payload.meta?.lastSuccessfulSync ?? null,
      warehouseRows: toNullableNumber(payload.meta?.warehouseRows),
      monthlyAggregateRows: toNullableNumber(payload.meta?.monthlyAggregateRows),
      weeklyAggregateRows: toNullableNumber(payload.meta?.weeklyAggregateRows),
      status: "success"
    }
  };
}

async function fetchGoogleSheetRows(): Promise<SalesRow[]> {
  const spreadsheetId = process.env.GOOGLE_SHEET_ID ?? DEFAULT_SPREADSHEET_ID;
  const sheetName = process.env.GOOGLE_SHEET_NAME ?? DEFAULT_SHEET_NAME;

  const url =
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}`;

  const response = await fetch(url, {
    cache: "no-store",
    headers: { "User-Agent": "myastoriya-bi-v2" },
    signal: AbortSignal.timeout(20_000)
  });

  if (!response.ok) {
    throw new Error(`Google Sheets returned ${response.status}`);
  }

  const matrix = parseCsv(await response.text());
  if (matrix.length < 2) return [];

  return matrix
    .slice(1)
    .map((row): SalesRow | null => {
      if (row.length < 14) return null;

      const date = parseSourceDate(row[5]);
      if (!date) return null;

      const rawLocation = normalizeText(row[6]);
      const brand = normalizeText(row[7]);
      const ownership = normalizeText(row[8]);
      const channelGroup = normalizeText(row[9]);
      const orderType = normalizeText(row[10]);

      if ([rawLocation, brand, ownership, channelGroup, orderType].some(isGarbage)) {
        return null;
      }

      return {
        date: date.toISOString().slice(0, 10),
        location: LOCATION_MAPPING[rawLocation] ?? rawLocation,
        brand,
        ownership,
        channelGroup,
        orderType,
        revenue: parseNumber(row[11]),
        checks: parseNumber(row[12]),
        markup: parseNumber(row[13])
      };
    })
    .filter((row): row is SalesRow => row !== null);
}

function cutoffFromRows(rows: SalesRow[]): string | null {
  return rows.reduce<string | null>(
    (max, row) => (max === null || row.date > max ? row.date : max),
    null
  );
}

async function fetchSalesDataset(): Promise<SalesDataset> {
  const password = process.env.BI_ACCESS_PASSWORD;

  if (password) {
    try {
      return await fetchSupabaseDataset(password);
    } catch {
      console.error("Supabase BI snapshot failed; falling back to Google Sheets.");
    }
  }

  const rows = await fetchGoogleSheetRows();

  return {
    rows,
    status: {
      source: "google-sheets",
      cutoffDate: cutoffFromRows(rows),
      lastSuccessfulSync: null,
      warehouseRows: null,
      monthlyAggregateRows: null,
      weeklyAggregateRows: null,
      status: "fallback"
    }
  };
}

function isBusinessDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function parseSyrveCoverage(value: unknown): SyrveCoverage | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const { lastSuccessfulSync, latestDate, verifiedLocations, expectedLocations, lastFullDay } =
    value as Record<string, unknown>;
  if (typeof lastSuccessfulSync !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(lastSuccessfulSync) ||
      !isBusinessDay(lastSuccessfulSync.slice(0, 10)) ||
      !Number.isFinite(Date.parse(lastSuccessfulSync)) ||
      !isBusinessDay(latestDate) ||
      typeof expectedLocations !== "number" || !Number.isSafeInteger(expectedLocations) || expectedLocations < 1 ||
      typeof verifiedLocations !== "number" || !Number.isSafeInteger(verifiedLocations) ||
      verifiedLocations < 0 || verifiedLocations > expectedLocations ||
      (lastFullDay !== null && (!isBusinessDay(lastFullDay) || lastFullDay > latestDate ||
        (lastFullDay === latestDate && verifiedLocations !== expectedLocations)))) return;
  return {lastSuccessfulSync, latestDate, verifiedLocations, expectedLocations, lastFullDay};
}

async function fetchSupabaseStatus(password: string): Promise<SalesDataStatus> {
  const response = await fetch(`${BI_SUPABASE_URL}/rest/v1/rpc/bi_sync_status`, {
    method: "POST",
    headers: supabaseHeaders(),
    body: JSON.stringify({ p_password: password }),
    cache: "no-store",
    signal: AbortSignal.timeout(2_000)
  });

  if (!response.ok) {
    throw new Error(`Supabase status returned ${response.status}`);
  }

  const raw = await response.json();
  const payload = unwrapRpcPayload<SupabaseStatusPayload>(raw, "bi_sync_status");

  if (payload.status !== "success") {
    throw new Error("Supabase status is unavailable");
  }

  const syrve = parseSyrveCoverage(payload.syrve);
  return {
    source: "supabase",
    cutoffDate: payload.cutoffDate ?? null,
    lastSuccessfulSync: payload.lastSuccessfulSync ?? null,
    ...(syrve ? { syrve } : {}),
    warehouseRows: toNullableNumber(payload.warehouseRows),
    monthlyAggregateRows: toNullableNumber(payload.monthlyAggregateRows),
    weeklyAggregateRows: toNullableNumber(payload.weeklyAggregateRows),
    status: "success"
  };
}

const getCachedSalesDataset = unstable_cache(
  fetchSalesDataset,
  ["myastoriya-sales-dataset-v2"],
  {
    revalidate: 600,
    tags: ["sales-data"]
  }
);

const getCachedSalesStatus = unstable_cache(
  async (): Promise<SalesDataStatus> => {
    const password = process.env.BI_ACCESS_PASSWORD;

    if (password) {
      try {
        return await fetchSupabaseStatus(password);
      } catch {
        console.error("Supabase BI status failed.");
      }
    }

    // Sidebar metadata must never initiate a snapshot or Google Sheets download.
    // A failed status request provides no evidence about either data source.
    return unavailableSalesStatus();
  },
  ["myastoriya-sales-status-v3"],
  {
    revalidate: 60,
    tags: ["sales-data-status"]
  }
);

export async function loadSalesData(): Promise<SalesRow[]> {
  return (await getCachedSalesDataset()).rows;
}

export async function loadSalesDataStatus(): Promise<SalesDataStatus> {
  try {
    return await getCachedSalesStatus();
  } catch {
    // Cache infrastructure failures must not break unrelated report rendering.
    return unavailableSalesStatus();
  }
}

function unavailableSalesStatus(): SalesDataStatus {
  return {
    source: "unknown",
    cutoffDate: null,
    lastSuccessfulSync: null,
    warehouseRows: null,
    monthlyAggregateRows: null,
    weeklyAggregateRows: null,
    status: "unavailable"
  };
}


export async function callBiRpc<T>(
  functionName: string,
  args: Record<string, unknown> = {},
  timeoutMs = 12_000
): Promise<T> {
  const password = process.env.BI_ACCESS_PASSWORD;

  if (!password) {
    throw new Error("BI_ACCESS_PASSWORD is not configured");
  }

  const response = await fetch(`${BI_SUPABASE_URL}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: supabaseHeaders(),
    body: JSON.stringify({
      p_password: password,
      ...args
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs)
  });

  if (!response.ok) {
    // Upstream response bodies may echo credentials; keep them out of errors/logs.
    throw new Error(`Supabase RPC ${functionName} returned ${response.status}`);
  }

  const raw = await response.json();
  return unwrapRpcPayload<T>(raw, functionName);
}
