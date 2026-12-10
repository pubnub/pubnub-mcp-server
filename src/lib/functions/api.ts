import { createLogger } from "../logger";
import { getOAuthToken } from "../oauth";
import { pathSegment } from "../utils";
import { KV_TYPE_PATH } from "./types.js";

const log = createLogger("functions:api");

const PUBNUB_VERSION = "2026-05-26";

function getBaseUrl(): string {
  const adminApiUrl = process.env.ADMIN_API_V2_URL ?? "https://admin-api.pubnub.com";
  return `${adminApiUrl}/v2/faas`;
}

function getAuthHeader(): string {
  const oauthToken = getOAuthToken();
  if (oauthToken) {
    return `Bearer ${oauthToken}`;
  }

  const apiKey = process.env.PUBNUB_API_KEY;
  if (apiKey) {
    return apiKey;
  }

  log.error("No authentication available for Functions API request");
  throw new Error(
    "No authentication available. Provide a Bearer token (HTTP/OAuth mode) or set PUBNUB_API_KEY environment variable (stdio mode)."
  );
}

function getHeaders(): Record<string, string> {
  return {
    Authorization: getAuthHeader(),
    "PubNub-Version": PUBNUB_VERSION,
    "Content-Type": "application/json",
  };
}

async function handleResponse(path: string, response: Response): Promise<unknown> {
  if (response.status === 204) {
    return { success: true };
  }

  const text = await response.text();

  if (!response.ok) {
    log.error({ status: response.status, path }, "Functions API request failed");
    throw new Error(`HTTP ${response.status}: ${text}`);
  }

  if (!text) {
    return { success: true };
  }

  try {
    return JSON.parse(text);
  } catch {
    return { success: true, body: text };
  }
}

type Query = Record<string, string | number | boolean | string[] | undefined>;

function buildQuery(query?: Query): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      // Repeatable params (e.g. `channel`) are sent as repeated keys per the spec.
      for (const v of value) params.append(key, v);
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

async function faasRequest(
  method: string,
  path: string,
  options: { query?: Query | undefined; body?: unknown } = {}
): Promise<unknown> {
  const url = `${getBaseUrl()}/${path}${buildQuery(options.query)}`;
  log.debug({ method, path }, "Functions API request");
  const init: RequestInit = {
    method,
    headers: getHeaders(),
  };
  if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(url, init);
  return handleResponse(path, response);
}

function kvKey(key: string): string {
  return pathSegment(key, "key", { allowReserved: true });
}

// ─── Packages (account-scoped) ───────────────────────────────────────────────

export function listPackages(query?: Query): Promise<unknown> {
  return faasRequest("GET", "packages", { query });
}

export async function getPackage(id: string): Promise<unknown> {
  return faasRequest("GET", `packages/${pathSegment(id)}`);
}

export function createPackage(data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("POST", "packages", { body: data });
}

export async function updatePackage(id: string, data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("PUT", `packages/${pathSegment(id)}`, { body: data });
}

export async function deletePackage(id: string): Promise<unknown> {
  return faasRequest("DELETE", `packages/${pathSegment(id)}`);
}

export async function listPackageRevisions(packageId: string, query?: Query): Promise<unknown> {
  return faasRequest("GET", `packages/${pathSegment(packageId, "package id")}/package-revisions`, {
    query,
  });
}

// ─── Revisions (account-scoped) ──────────────────────────────────────────────

export async function getRevision(id: string): Promise<unknown> {
  return faasRequest("GET", `package-revisions/${pathSegment(id)}`);
}

export function createRevision(data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("POST", "package-revisions", { body: data });
}

export async function updateRevision(id: string, data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("PUT", `package-revisions/${pathSegment(id)}`, { body: data });
}

export async function deleteRevision(id: string): Promise<unknown> {
  return faasRequest("DELETE", `package-revisions/${pathSegment(id)}`);
}

export async function listRevisionFunctions(revisionId: string, query?: Query): Promise<unknown> {
  return faasRequest(
    "GET",
    `package-revisions/${pathSegment(revisionId, "revision id")}/functions`,
    { query }
  );
}

export async function listRevisionDeployments(revisionId: string, query?: Query): Promise<unknown> {
  return faasRequest(
    "GET",
    `package-revisions/${pathSegment(revisionId, "revision id")}/package-deployments`,
    { query }
  );
}

// ─── Test inputs (account-scoped, under function-revisions) ───────────────────

function testInputsPath(functionRevisionId: string): string {
  return `function-revisions/${pathSegment(functionRevisionId, "function_revision_id")}/test-inputs`;
}

export async function listTestInputs(functionRevisionId: string, query?: Query): Promise<unknown> {
  return faasRequest("GET", testInputsPath(functionRevisionId), { query });
}

export async function createTestInput(
  functionRevisionId: string,
  data: Record<string, unknown>
): Promise<unknown> {
  return faasRequest("POST", testInputsPath(functionRevisionId), { body: data });
}

export async function updateTestInput(
  functionRevisionId: string,
  testInputId: string,
  data: Record<string, unknown>
): Promise<unknown> {
  return faasRequest(
    "PUT",
    `${testInputsPath(functionRevisionId)}/${pathSegment(testInputId, "test_input_id")}`,
    { body: data }
  );
}

export async function deleteTestInput(
  functionRevisionId: string,
  testInputId: string
): Promise<unknown> {
  return faasRequest(
    "DELETE",
    `${testInputsPath(functionRevisionId)}/${pathSegment(testInputId, "test_input_id")}`
  );
}

// ─── Deployments ──────────────────────────────────────────────────────────────
// Deployments are scoped by the numeric `keysetId` carried in the create/import
// request body (not the subscribe key). Lifecycle endpoints operate on the
// deployment id alone and take no keyset parameter.

export function createDeployment(data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("POST", "package-deployments", { body: data });
}

export async function getDeployment(id: string): Promise<unknown> {
  return faasRequest("GET", `package-deployments/${pathSegment(id)}`);
}

export async function deleteDeployment(id: string): Promise<unknown> {
  return faasRequest("DELETE", `package-deployments/${pathSegment(id)}`);
}

// Start = create the function-deployments under a package-deployment.
export async function startDeployment(id: string): Promise<unknown> {
  return faasRequest("POST", `package-deployments/${pathSegment(id)}/function-deployments`);
}

// Stop = delete the function-deployments under a package-deployment.
export async function stopDeployment(id: string, force?: boolean): Promise<unknown> {
  return faasRequest("DELETE", `package-deployments/${pathSegment(id)}/function-deployments`, {
    query: force === undefined ? undefined : { force },
  });
}

// Rolling update = swap the running function-deployments to a new package deployment.
export async function rollingUpdateDeployment(
  id: string,
  data: Record<string, unknown>
): Promise<unknown> {
  return faasRequest("PUT", `package-deployments/${pathSegment(id)}/function-deployments`, {
    body: data,
  });
}

export function getIntersectedDeployments(
  keysetId: number,
  channels: string[],
  functionType?: string
): Promise<unknown> {
  return faasRequest("GET", "package-deployments/intersected", {
    query: { keyset_id: keysetId, channel: channels, function_type: functionType },
  });
}

export function stopDeploymentsBy(query: Query): Promise<unknown> {
  // Exactly one of package_id / package_revision_id must be provided by the caller.
  return faasRequest("DELETE", "function-deployments", { query });
}

// ─── KV store (keyset-scoped via `subkey` = subscribe key) ────────────────────

export function listKvEntries(kvType: string, subkey: string, query?: Query): Promise<unknown> {
  return faasRequest("GET", `kv/${KV_TYPE_PATH[kvType]}`, { query: { ...query, subkey } });
}

export async function getKvEntry(kvType: string, key: string, subkey: string): Promise<unknown> {
  return faasRequest("GET", `kv/${KV_TYPE_PATH[kvType]}/${kvKey(key)}`, {
    query: { subkey },
  });
}

export async function setKvEntry(
  kvType: string,
  key: string,
  value: unknown,
  subkey: string,
  ttlSeconds?: number
): Promise<unknown> {
  return faasRequest("PUT", `kv/${KV_TYPE_PATH[kvType]}/${kvKey(key)}`, {
    query: { subkey },
    body: { value, ttlSeconds },
  });
}

export async function deleteKvEntry(kvType: string, key: string, subkey: string): Promise<unknown> {
  return faasRequest("DELETE", `kv/${KV_TYPE_PATH[kvType]}/${kvKey(key)}`, {
    query: { subkey },
  });
}

export async function incrementCounter(
  key: string,
  subkey: string,
  amount?: number
): Promise<unknown> {
  return faasRequest("POST", `kv/counters/${kvKey(key)}/increment`, {
    query: { subkey },
    body: { value: amount ?? 1 },
  });
}

export async function decrementCounter(
  key: string,
  subkey: string,
  amount?: number
): Promise<unknown> {
  return faasRequest("POST", `kv/counters/${kvKey(key)}/decrement`, {
    query: { subkey },
    body: { value: amount ?? 1 },
  });
}

// ─── Secrets (keyset-scoped via `subkey`) ─────────────────────────────────────

export function listSecrets(subkey: string, query?: Query): Promise<unknown> {
  return faasRequest("GET", "kv/secrets", { query: { ...query, subkey } });
}

export async function setSecret(key: string, value: unknown, subkey: string): Promise<unknown> {
  return faasRequest("PUT", `kv/secrets/${kvKey(key)}`, {
    query: { subkey },
    body: { value },
  });
}

export async function deleteSecret(key: string, subkey: string): Promise<unknown> {
  return faasRequest("DELETE", `kv/secrets/${kvKey(key)}`, { query: { subkey } });
}

// ─── Scheduled events (account/token-scoped, no keyset parameter) ─────────────

export function listScheduledEvents(query?: Query): Promise<unknown> {
  return faasRequest("GET", "scheduled/events", { query });
}

export async function getScheduledEvent(id: string): Promise<unknown> {
  return faasRequest("GET", `scheduled/events/${pathSegment(id)}`);
}

export function createScheduledEvent(data: Record<string, unknown>): Promise<unknown> {
  return faasRequest("POST", "scheduled/events", { body: data });
}

export async function updateScheduledEvent(
  id: string,
  data: Record<string, unknown>
): Promise<unknown> {
  return faasRequest("PUT", `scheduled/events/${pathSegment(id)}`, { body: data });
}

export async function deleteScheduledEvent(id: string): Promise<unknown> {
  return faasRequest("DELETE", `scheduled/events/${pathSegment(id)}`);
}

// ─── Catalog / blueprints (account-scoped) ────────────────────────────────────

export function listPackageBlueprints(query?: Query): Promise<unknown> {
  return faasRequest("GET", "package-blueprints", { query });
}

export async function getPackageBlueprint(id: string): Promise<unknown> {
  return faasRequest("GET", `package-blueprints/${pathSegment(id)}`);
}

export async function listFunctionBlueprints(
  packageBlueprintId: string,
  query?: Query
): Promise<unknown> {
  return faasRequest(
    "GET",
    `package-blueprints/${pathSegment(packageBlueprintId, "package blueprint id")}/function-blueprints`,
    { query }
  );
}

export async function listBlueprintParameters(
  functionBlueprintId: string,
  query?: Query
): Promise<unknown> {
  return faasRequest(
    "GET",
    `function-blueprints/${pathSegment(functionBlueprintId, "function blueprint id")}/function-blueprint-params`,
    { query }
  );
}

export function listAllBlueprintParameters(query?: Query): Promise<unknown> {
  return faasRequest("GET", "function-blueprint-params", { query });
}

export async function getBlueprintParameter(id: string): Promise<unknown> {
  return faasRequest("GET", `function-blueprint-params/${pathSegment(id)}`);
}

export async function importPackageFromBlueprint(
  packageBlueprintId: string,
  data: Record<string, unknown>
): Promise<unknown> {
  return faasRequest(
    "POST",
    `package-blueprints/${pathSegment(packageBlueprintId, "package blueprint id")}/packages`,
    { body: data }
  );
}

// ─── Limits (account-scoped) ──────────────────────────────────────────────────

export function getRunningDeploymentsLimit(): Promise<unknown> {
  return faasRequest("GET", "limits/package-deployments-running");
}
