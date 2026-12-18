import { HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { overrideAdminApiRoute } from "../../test-utils/msw-overrides";
import { clearTestEnv, setupTestEnv } from "../../test-utils/msw-setup";
import {
  mockV2App,
  mockV2CreateKeysetResponse,
  mockV2Keyset,
} from "../../test-utils/test-fixtures";
import {
  createApp,
  createKeyset,
  getKeyset,
  listApps,
  listKeysets,
  updateApp,
  updateKeysetConfig,
} from "./api";
import type { ApiApp, ApiKeyset } from "./types";

vi.mock("../oauth", () => ({
  getOAuthToken: vi.fn(() => "mock-oauth-token"),
}));

function mockListPages(
  resource: "apps" | "keysets",
  total: number,
  ...pages: (ApiApp | ApiKeyset)[][]
) {
  const requested: number[] = [];
  overrideAdminApiRoute("get", `/v2/${resource}`, ({ request }) => {
    const page = Number(new URL(request.url).searchParams.get("page"));
    requested.push(page);
    const items = pages.shift();
    if (!items) {
      return HttpResponse.json({ message: `Unexpected page ${page}` }, { status: 500 });
    }
    return HttpResponse.json({ [resource]: items, total });
  });
  return requested;
}

describe("Portal v2 API", () => {
  beforeEach(() => {
    setupTestEnv();
  });

  afterEach(() => {
    clearTestEnv();
  });

  describe.each([
    { resource: "apps", list: listApps, item: mockV2App, empty: { apps: [], total: 0 } },
    { resource: "keysets", list: listKeysets, item: mockV2Keyset, empty: [] },
  ] as const)("$resource pagination", ({ resource, list, item, empty }) => {
    it("returns an empty list when total is zero", async () => {
      const requested = mockListPages(resource, 0, []);
      await expect(list()).resolves.toEqual(empty);
      expect(requested).toEqual([1]);
    });

    it.each([
      { page: 1, pages: [[]], expected: [1] },
      { page: 2, pages: [[item], []], expected: [1, 2] },
    ])("stops on unexpected empty page $page", async ({ page, pages, expected }) => {
      const requested = mockListPages(resource, 2, ...pages);
      await expect(list()).rejects.toThrow(`Cannot list ${resource}: page ${page} was empty`);
      expect(requested).toEqual(expected);
    });
  });

  describe("listApps", () => {
    it("combines pages in order up to the reported total", async () => {
      const nextApp = { id: "101", name: "Second App" };
      const requested = mockListPages("apps", 2, [mockV2App], [nextApp]);
      await expect(listApps()).resolves.toEqual({
        apps: [{ id: "100", name: "Test App" }, nextApp],
        total: 2,
      });
      expect(requested).toEqual([1, 2]);
    });

    it("should list apps successfully", async () => {
      const result = await listApps();

      expect(result.apps).toHaveLength(1);
      expect(result.apps[0]).toMatchObject({
        id: "100",
        name: "Test App",
      });
      expect(result.total).toBe(1);
    });
  });

  describe("createApp", () => {
    it("should create app successfully", async () => {
      let requestBody: unknown = null;

      overrideAdminApiRoute("post", "/v2/apps", async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json(mockV2App, { status: 201 });
      });

      const result = await createApp("New App");

      expect(requestBody).toMatchObject({ name: "New App" });
      expect(result.id).toBe("100");
    });
  });

  describe("updateApp", () => {
    it("should update app successfully", async () => {
      let requestBody: unknown = null;

      overrideAdminApiRoute("patch", "/v2/apps/:id", async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json(mockV2App);
      });

      const result = await updateApp("100", "Updated Name");

      expect(requestBody).toMatchObject({ name: "Updated Name" });
      expect(result).toBeUndefined();
    });
  });

  describe("listKeysets", () => {
    it("filters by app after collecting all pages", async () => {
      const nextKeyset = { ...mockV2Keyset, id: "2", appId: "101" };
      const requested = mockListPages("keysets", 2, [mockV2Keyset], [nextKeyset]);
      await expect(listKeysets("101")).resolves.toMatchObject([{ id: "2" }]);
      expect(requested).toEqual([1, 2]);
    });

    it("should list keysets successfully", async () => {
      const result = await listKeysets();

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({
        id: "1",
        name: "Test Keyset",
        publishKey: "pub-c-mock-key",
        subscribeKey: "sub-c-mock-key",
      });
    });
  });

  describe("createKeyset", () => {
    it("should create keyset successfully", async () => {
      let requestBody: unknown = null;

      overrideAdminApiRoute("post", "/v2/keysets", async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json(mockV2CreateKeysetResponse, { status: 201 });
      });

      const result = await createKeyset({
        name: "New Keyset",
        appId: "100",
        type: "testing",
        config: {
          messagePersistence: { enabled: true, retention: 7 },
        },
      });

      expect(requestBody).toMatchObject({
        keyset: {
          name: "New Keyset",
          appId: "100",
          type: "testing",
        },
      });
      expect(result.publishKey).toBe("pub-c-mock-key");
      expect(result.subscribeKey).toBe("sub-c-mock-key");
    });
  });

  describe("updateKeysetConfig", () => {
    it("should update keyset config successfully", async () => {
      let requestBody: unknown = null;

      overrideAdminApiRoute("patch", "/v2/keysets/:id/config", async ({ request }) => {
        requestBody = await request.json();
        return HttpResponse.json(mockV2CreateKeysetResponse.config);
      });

      const result = await updateKeysetConfig("1", {
        messagePersistence: { enabled: true, retention: 30 },
      });

      expect(requestBody).toMatchObject({
        messagePersistence: { enabled: true, retention: 30 },
      });
      expect(result).toBeUndefined();
    });
  });

  describe("getKeyset", () => {
    it("should return keyset details together with its config", async () => {
      const result = await getKeyset("1");

      expect(result).toMatchObject({
        id: "1",
        publishKey: "pub-c-mock-key",
        subscribeKey: "sub-c-mock-key",
        type: "testing",
      });
      expect(result.config).toEqual(mockV2CreateKeysetResponse.config);
      expect(result.config.presence.rules).toEqual(
        mockV2CreateKeysetResponse.config.presence.rules
      );
    });
  });

  describe("path traversal", () => {
    const traversalIds = [
      "../apps/VICTIM_APP_ID",
      "%2e%2e/apps/VICTIM_APP_ID",
      "..\\apps\\VICTIM_APP_ID",
    ];

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each(traversalIds)("refuses id %j without sending a request", async id => {
      const fetchSpy = vi.spyOn(globalThis, "fetch");

      await expect(getKeyset(id)).rejects.toThrow(/Invalid keyset id/);
      await expect(
        updateKeysetConfig(id, { messagePersistence: { enabled: false } })
      ).rejects.toThrow(/Invalid keyset id/);
      await expect(updateApp(id, "Renamed")).rejects.toThrow(/Invalid app id/);

      expect(fetchSpy).not.toHaveBeenCalled();
    });
  });
});
