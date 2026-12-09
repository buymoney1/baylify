import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { EQUIPMENT_LABELS, MUSCLE_LABELS } from "@/lib/exercises";
import type { PoolExercise } from "@/lib/program-planner";

/**
 * AvalAI Files API helper (exercise catalog as a reusable model input).
 *
 * AvalAI-specific by design: only callers that detect an `avalai.ir` base URL
 * use this module, so other providers keep sending the catalog inline.
 *
 * Strategy (per the request priority policy):
 *  1. Reuse an already uploaded catalog file (`file_id`) when it still exists,
 *     matches the current catalog content, and has not expired.
 *  2. Otherwise upload the catalog once with `purpose="user_data"` and cache
 *     the returned `file_id` in `SystemSetting`.
 *  3. If the Files API / file inputs are unavailable, the caller falls back to
 *     sending the full catalog inline (`availableExercises`).
 *
 * API keys are never stored or logged; only a short SHA-256 hash of the key is
 * used to scope the cached file to the account that uploaded it.
 */

const SETTING_KEY = "avalai_file_cache";
const SETTING_DESCRIPTION = "کش فایل‌های آپلودشدهٔ AvalAI (کاتالوگ حرکات) برای استفادهٔ مجدد";
const VERIFY_TTL_MS = 10 * 60 * 1000;
const EXPIRY_SAFETY_MS = 60 * 1000;
const RETRY_DELAYS_MS = [700, 1800];
const FILE_NAME_PREFIX = "bodybuilding-exercise-catalog";

export type FileFailureReason =
  | "NO_KEY"
  | "AUTH"
  | "PERMISSION"
  | "TEMPORARY"
  | "UNSUPPORTED"
  | "INVALID";

export type EnsureFileResult =
  | { ok: true; fileId: string; reused: boolean }
  | { ok: false; reason: FileFailureReason; status?: number };

type CacheEntry = {
  fileId: string;
  baseUrl: string;
  keyHash: string;
  contentHash: string;
  fileName: string;
  bytes: number;
  /** Unix seconds, from the Files API. */
  createdAt: number;
  /** Unix seconds, or null when the file never expires. */
  expiresAt: number | null;
  /** Local ms epoch of the last successful existence check. */
  verifiedAt: number;
};

type CacheShape = { entries: Record<string, CacheEntry> };

type FetchOutcome = { res: Response; error?: undefined } | { res?: undefined; error: unknown };

/** AvalAI own domain (api.avalai.ir included). */
export function isAvalaiBaseUrl(baseUrl: string): boolean {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "avalai.ir" || host.endsWith(".avalai.ir");
  } catch {
    return false;
  }
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function authHeader(apiKey: string): Record<string, string> {
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

function keyHashOf(apiKey: string): string {
  return createHash("sha256").update(apiKey).digest("hex").slice(0, 24);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Model input text shared by the inline and file-based prompts. */
export function buildExerciseCatalogFile(pool: PoolExercise[]): {
  content: string;
  fileName: string;
  contentHash: string;
  bytes: number;
} {
  // Stable order + stable JSON so unchanged catalogs hash identically and the
  // same uploaded file_id is reused across requests.
  const rows = [...pool]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((p) => [
      p.id,
      p.slug,
      p.nameFa ?? p.name,
      p.primaryMuscles,
      p.secondaryMuscles,
      p.equipment,
    ]);

  const content = JSON.stringify({
    formatVersion: 1,
    description: "Bodybuilding exercise catalog (availableExercises).",
    availableExercisesHeader: [
      "id",
      "slug",
      "nameFa",
      "primaryMuscles",
      "secondaryMuscles",
      "equipment",
    ],
    muscleLegend: MUSCLE_LABELS,
    equipmentLegend: EQUIPMENT_LABELS,
    availableExercises: rows,
  });

  const contentHash = createHash("sha256").update(content).digest("hex");
  return {
    content,
    fileName: `${FILE_NAME_PREFIX}-${contentHash.slice(0, 12)}.json`,
    contentHash,
    bytes: Buffer.byteLength(content, "utf8"),
  };
}

/* ------------------------------------------------------------------ */
/* Cache persistence                                                   */
/* ------------------------------------------------------------------ */

async function readCache(): Promise<CacheShape> {
  try {
    const row = await prisma.systemSetting.findUnique({
      where: { key: SETTING_KEY },
      select: { value: true },
    });
    const value = row?.value;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const entries = (value as Record<string, unknown>).entries;
      if (entries && typeof entries === "object" && !Array.isArray(entries)) {
        return { entries: entries as Record<string, CacheEntry> };
      }
    }
  } catch (error) {
    console.warn("[avalai] could not read file cache", error);
  }
  return { entries: {} };
}

/** Serialize read-modify-write operations so concurrent calls don't drop entries. */
let cacheWriteQueue: Promise<unknown> = Promise.resolve();

function mutateCache<T>(mutator: (cache: CacheShape) => T): Promise<T> {
  const run = cacheWriteQueue.then(async () => {
    const cache = await readCache();
    const result = mutator(cache);
    await prisma.systemSetting.upsert({
      where: { key: SETTING_KEY },
      create: {
        key: SETTING_KEY,
        value: cache as unknown as Prisma.InputJsonValue,
        description: SETTING_DESCRIPTION,
      },
      update: { value: cache as unknown as Prisma.InputJsonValue },
    });
    return result;
  });
  cacheWriteQueue = run.catch(() => undefined);
  return run;
}

async function saveEntry(cacheKey: string, entry: CacheEntry): Promise<void> {
  try {
    await mutateCache((cache) => {
      cache.entries[cacheKey] = entry;
    });
  } catch (error) {
    // A cache write failure must not block generation: the file is already
    // uploaded, we just lose the reusable file_id for next time.
    console.warn("[avalai] could not persist file cache entry", error);
  }
}

async function removeEntry(cacheKey: string): Promise<void> {
  try {
    await mutateCache((cache) => {
      delete cache.entries[cacheKey];
    });
  } catch (error) {
    console.warn("[avalai] could not remove file cache entry", error);
  }
}

/* ------------------------------------------------------------------ */
/* HTTP helpers                                                        */
/* ------------------------------------------------------------------ */

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<FetchOutcome> {
  for (let attempt = 0; ; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      const retryable = res.status === 429 || res.status >= 500;
      if (retryable && attempt < RETRY_DELAYS_MS.length) {
        console.warn("[avalai] temporary response; retrying", {
          url,
          status: res.status,
          attempt: attempt + 1,
        });
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      return { res };
    } catch (error) {
      if (attempt < RETRY_DELAYS_MS.length) {
        console.warn("[avalai] network error; retrying", {
          url,
          attempt: attempt + 1,
        });
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      return { error };
    } finally {
      clearTimeout(timeout);
    }
  }
}

type VerifyResult =
  | { ok: true; expiresAt: number | null }
  | { ok: false; reason: FileFailureReason; status?: number };

async function verifyFile(
  baseUrl: string,
  apiKey: string,
  fileId: string,
): Promise<VerifyResult> {
  const { res, error } = await fetchWithRetry(
    `${baseUrl}/files/${encodeURIComponent(fileId)}`,
    { method: "GET", headers: authHeader(apiKey) },
    15_000,
  );
  if (!res) {
    console.warn("[avalai] file verification failed (network)", { fileId, error: String(error) });
    return { ok: false, reason: "TEMPORARY" };
  }
  if (res.status === 401) {
    console.error("[avalai] file verification failed (authentication)", { fileId, status: 401 });
    return { ok: false, reason: "AUTH", status: 401 };
  }
  if (res.status === 403) {
    console.error("[avalai] file verification failed (permission)", { fileId, status: 403 });
    return { ok: false, reason: "PERMISSION", status: 403 };
  }
  if (res.status === 404) {
    console.warn("[avalai] cached file no longer exists; will re-upload", { fileId });
    return { ok: false, reason: "INVALID", status: 404 };
  }
  if (!res.ok) {
    const reason: FileFailureReason =
      res.status === 429 || res.status >= 500 ? "TEMPORARY" : "UNSUPPORTED";
    console.warn("[avalai] file verification failed", { fileId, status: res.status, reason });
    return { ok: false, reason, status: res.status };
  }

  let expiresAt: number | null = null;
  try {
    const json = (await res.json()) as { expires_at?: unknown };
    if (typeof json.expires_at === "number") expiresAt = json.expires_at;
  } catch {
    // A successful retrieve without a readable body still counts as valid.
  }
  return { ok: true, expiresAt };
}

type UploadResult =
  | { ok: true; fileId: string; createdAt: number; expiresAt: number | null }
  | { ok: false; reason: FileFailureReason; status?: number };

async function uploadCatalogFile(
  baseUrl: string,
  apiKey: string,
  file: { content: string; fileName: string },
): Promise<UploadResult> {
  const form = new FormData();
  form.append("purpose", "user_data");
  form.append("file", new Blob([file.content], { type: "application/json" }), file.fileName);

  const { res, error } = await fetchWithRetry(
    `${baseUrl}/files`,
    { method: "POST", headers: authHeader(apiKey), body: form },
    60_000,
  );
  if (!res) {
    console.error("[avalai] catalog upload failed (network)", { error: String(error) });
    return { ok: false, reason: "TEMPORARY" };
  }
  if (res.status === 401) {
    console.error("[avalai] catalog upload failed (authentication)", { status: 401 });
    return { ok: false, reason: "AUTH", status: 401 };
  }
  if (res.status === 403) {
    console.error("[avalai] catalog upload failed (permission)", { status: 403 });
    return { ok: false, reason: "PERMISSION", status: 403 };
  }
  if (!res.ok) {
    const reason: FileFailureReason =
      res.status === 429 || res.status >= 500 ? "TEMPORARY" : "UNSUPPORTED";
    console.error("[avalai] catalog upload failed", { status: res.status, reason });
    return { ok: false, reason, status: res.status };
  }

  let json: { id?: unknown; created_at?: unknown; expires_at?: unknown };
  try {
    json = (await res.json()) as typeof json;
  } catch {
    console.error("[avalai] catalog upload returned invalid JSON");
    return { ok: false, reason: "UNSUPPORTED", status: res.status };
  }
  if (typeof json.id !== "string" || !json.id.startsWith("file-")) {
    console.error("[avalai] catalog upload response has no file id");
    return { ok: false, reason: "UNSUPPORTED", status: res.status };
  }

  return {
    ok: true,
    fileId: json.id,
    createdAt: typeof json.created_at === "number" ? json.created_at : Math.floor(Date.now() / 1000),
    expiresAt: typeof json.expires_at === "number" ? json.expires_at : null,
  };
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                  */
/* ------------------------------------------------------------------ */

const inFlight = new Map<string, Promise<EnsureFileResult>>();

/**
 * Return a valid AvalAI `file_id` for the current exercise catalog, uploading
 * it only once per (base URL, API key, catalog content) combination.
 */
export async function ensureAvalaiCatalogFile(
  baseUrlInput: string,
  apiKey: string,
  pool: PoolExercise[],
): Promise<EnsureFileResult> {
  if (!apiKey) return { ok: false, reason: "NO_KEY" };

  const baseUrl = normalizeBaseUrl(baseUrlInput);
  const file = buildExerciseCatalogFile(pool);
  const keyHash = keyHashOf(apiKey);
  // Content-addressed cache key: a new catalog version intentionally uploads a
  // new file, while an unchanged catalog always finds the existing one.
  const cacheKey = createHash("sha256")
    .update(`${baseUrl}|${keyHash}|${file.contentHash}`)
    .digest("hex");

  const running = inFlight.get(cacheKey);
  if (running) return running;

  const task = ensureInner({ cacheKey, baseUrl, apiKey, keyHash, file }).finally(() => {
    inFlight.delete(cacheKey);
  });
  inFlight.set(cacheKey, task);
  return task;
}

async function ensureInner(args: {
  cacheKey: string;
  baseUrl: string;
  apiKey: string;
  keyHash: string;
  file: { content: string; fileName: string; contentHash: string; bytes: number };
}): Promise<EnsureFileResult> {
  const { cacheKey, baseUrl, apiKey, keyHash, file } = args;
  const cache = await readCache();
  let entry: CacheEntry | undefined = cache.entries[cacheKey];

  if (entry) {
    const expired =
      typeof entry.expiresAt === "number" &&
      entry.expiresAt * 1000 <= Date.now() + EXPIRY_SAFETY_MS;
    if (expired) {
      console.info("[avalai] cached catalog file expired; re-uploading", {
        fileId: entry.fileId,
      });
      await removeEntry(cacheKey);
      entry = undefined;
    }
  }

  if (entry) {
    if (Date.now() - entry.verifiedAt < VERIFY_TTL_MS) {
      return { ok: true, fileId: entry.fileId, reused: true };
    }

    const verified = await verifyFile(baseUrl, apiKey, entry.fileId);
    if (verified.ok) {
      await saveEntry(cacheKey, {
        ...entry,
        verifiedAt: Date.now(),
        expiresAt: verified.expiresAt,
      });
      return { ok: true, fileId: entry.fileId, reused: true };
    }
    if (verified.reason !== "INVALID") return verified;
    await removeEntry(cacheKey);
  }

  const uploaded = await uploadCatalogFile(baseUrl, apiKey, file);
  if (!uploaded.ok) return uploaded;

  await saveEntry(cacheKey, {
    fileId: uploaded.fileId,
    baseUrl,
    keyHash,
    contentHash: file.contentHash,
    fileName: file.fileName,
    bytes: file.bytes,
    createdAt: uploaded.createdAt,
    expiresAt: uploaded.expiresAt,
    verifiedAt: Date.now(),
  });

  console.info("[avalai] exercise catalog uploaded", {
    baseUrl,
    fileId: uploaded.fileId,
    fileName: file.fileName,
    bytes: file.bytes,
  });
  return { ok: true, fileId: uploaded.fileId, reused: false };
}
