import { HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { overrideDocsResponse, overrideDocsRoute } from "../../test-utils/msw-overrides";
import { clearTestEnv, setupTestEnv } from "../../test-utils/msw-setup";
import {
  mockBestPracticesDocumentation,
  mockChatSdkDocumentation,
  mockGeneralMigrationGuideDocumentation,
  mockHowToDocumentation,
  mockSdkDocumentation,
  mockSdkMigrationGuideDocumentation,
} from "../../test-utils/test-fixtures";
import {
  getBestPractices,
  getChatSdkDocumentation,
  getGeneralMigrationGuide,
  getHowTo,
  getSdkDocumentation,
  getSdkMigrationGuide,
} from "./api";
import type {
  GetChatSdkDocumentationSchemaType,
  GetSdkDocumentationSchemaType,
  GetSdkMigrationGuideSchemaType,
} from "./types";

describe("Docs API", () => {
  beforeEach(() => {
    setupTestEnv();
  });

  afterEach(() => {
    clearTestEnv();
  });

  describe("getSdkDocumentation", () => {
    it("should fetch SDK documentation successfully", async () => {
      const result = await getSdkDocumentation("javascript", "publish");

      expect(result).toEqual(mockSdkDocumentation);
    });

    const versionClaim = "PubNub JavaScript SDK, use the latest version: 13.1.3";
    const heading = "# Configuration API for JavaScript SDK";

    it.each([
      ["ruby", "Ruby", "6.2.0", "\n"],
      ["go", "Go", "v10.2.0", "\r\n"],
      ["swift", "Swift", "11.1.0", "\n"],
      ["javascript", "JavaScript", "13.1.3", "\n"],
    ] as const)("labels the %s SDK pin as an example", async (language, sdk, version, newline) => {
      const claim = `PubNub ${sdk} SDK, use the latest version: ${version}`;
      const install = `Install version ${version}`;
      const body = ["Install:", "", "```bash", install, "```", "", claim].join(newline);
      const separator = newline.repeat(2);
      const docs = {
        ...mockSdkDocumentation,
        hint: "Existing hint",
        content: [`# Configuration API for ${sdk} SDK`, claim, body].join(separator),
      };
      overrideDocsResponse("get", "/sdk", docs);

      const result = await getSdkDocumentation(language, "configuration");

      const header = result.content.split(separator)[1];
      expect(header).toContain(`example version: ${version}`);
      expect(header).toContain("package registry");
      expect(header).not.toContain("use the latest version");
      expect(result).toEqual({
        ...docs,
        content: [`# Configuration API for ${sdk} SDK`, header, body].join(separator),
      });
    });

    it.each([
      ["javascript", `${heading}\n\n\`\`\`text\n${versionClaim}\n\`\`\``],
      ["javascript", `${heading}\n\n${versionClaim}-beta.1`],
      ["javascript", `${heading}\n\nPubNub JavaScript SDK, example version: 13.1.3`],
      ["java", `${heading}\n\nAn unrelated note\n${versionClaim}`],
    ] as const)("preserves unrelated %s documentation: %s", async (language, content) => {
      const docs = { ...mockSdkDocumentation, content };
      overrideDocsResponse("get", "/sdk", docs);

      expect(await getSdkDocumentation(language, "configuration")).toEqual(docs);
    });

    it("should include sync python hint when language is `python-sync`", async () => {
      const result = await getSdkDocumentation("python-sync", "configuration");

      expect(result).toEqual({
        ...mockSdkDocumentation,
        hint: "IMPORTANT: This is the SYNCHRONOUS Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!",
      });
    });

    it("should include async python hint when language is `python-asyncio`", async () => {
      const result = await getSdkDocumentation("python-asyncio", "configuration");

      expect(result).toEqual({
        ...mockSdkDocumentation,
        hint: "IMPORTANT: This is the ASYNCHRONOUS (asyncio) Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!",
      });
    });

    it("should not include a hint for non python/asyncio languages", async () => {
      const result = await getSdkDocumentation("javascript", "publish");

      expect(result).not.toHaveProperty("hint");
    });

    it("should call the docs API with `python` when public language is `python-sync`", async () => {
      const capturedUrls: string[] = [];
      overrideDocsRoute("get", "/sdk", ({ request }) => {
        capturedUrls.push(request.url);
        return HttpResponse.json(mockSdkDocumentation);
      });

      await getSdkDocumentation("python-sync", "configuration");

      expect(capturedUrls).toHaveLength(1);
      const url = new URL(capturedUrls[0] as string);
      expect(url.searchParams.get("language")).toBe("python");
      expect(url.searchParams.get("feature")).toBe("configuration");
    });

    it("should call the docs API with `asyncio` when public language is `python-asyncio`", async () => {
      const capturedUrls: string[] = [];
      overrideDocsRoute("get", "/sdk", ({ request }) => {
        capturedUrls.push(request.url);
        return HttpResponse.json(mockSdkDocumentation);
      });

      await getSdkDocumentation("python-asyncio", "configuration");

      expect(capturedUrls).toHaveLength(1);
      const url = new URL(capturedUrls[0] as string);
      expect(url.searchParams.get("language")).toBe("asyncio");
      expect(url.searchParams.get("feature")).toBe("configuration");
    });

    it("should not translate languages that are not Python ecosystem aliases", async () => {
      const capturedUrls: string[] = [];
      overrideDocsRoute("get", "/sdk", ({ request }) => {
        capturedUrls.push(request.url);
        return HttpResponse.json(mockSdkDocumentation);
      });

      await getSdkDocumentation("javascript", "publish");

      const url = new URL(capturedUrls[0] as string);
      expect(url.searchParams.get("language")).toBe("javascript");
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/sdk",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      await expect(getSdkDocumentation("javascript", "publish")).rejects.toThrow(
        "Failed to fetch SDK documentation: 404 Not Found"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/sdk", () => HttpResponse.error());

      await expect(getSdkDocumentation("javascript", "publish")).rejects.toThrow();
    });

    it("should reject invalid language/feature combination", async () => {
      // freertos doesn't support files feature
      await expect(
        getSdkDocumentation(
          "freertos" as unknown as GetSdkDocumentationSchemaType["language"],
          "files" as unknown as GetSdkDocumentationSchemaType["feature"]
        )
      ).rejects.toThrow();
    });

    it("should use custom SDK docs API URL", async () => {
      const customUrl = "https://custom-docs.api.com";
      process.env.SDK_DOCS_API_URL = customUrl;

      overrideDocsResponse("get", "/sdk", mockSdkDocumentation);

      // Need to reimport to pick up new env var
      const { getSdkDocumentation: getCustomSdkDocs } = await import("./api");

      const result = await getCustomSdkDocs("javascript", "publish");

      expect(result).toEqual(mockSdkDocumentation);
    });
  });

  describe("getChatSdkDocumentation", () => {
    it("should fetch Chat SDK documentation successfully", async () => {
      const result = await getChatSdkDocumentation("kotlin", "channels-create");

      expect(result).toEqual(mockChatSdkDocumentation);
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/chat-sdk",
        { error: "Server Error" },
        {
          status: 500,
          statusText: "Server Error",
        }
      );

      await expect(getChatSdkDocumentation("javascript", "messages-send-receive")).rejects.toThrow(
        "Failed to fetch SDK documentation: 500 Server Error"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/chat-sdk", () => HttpResponse.error());

      await expect(
        getChatSdkDocumentation("javascript", "messages-send-receive")
      ).rejects.toThrow();
    });

    it("should reject invalid language/feature combination", async () => {
      // swift doesn't support connection-management feature
      await expect(
        getChatSdkDocumentation(
          "swift" as unknown as GetChatSdkDocumentationSchemaType["language"],
          "connection-management" as unknown as GetChatSdkDocumentationSchemaType["feature"]
        )
      ).rejects.toThrow();
    });

    it("should use custom SDK docs API URL", async () => {
      const customUrl = "https://chat-docs.api.com";
      process.env.SDK_DOCS_API_URL = customUrl;

      overrideDocsResponse("get", "/chat-sdk", mockChatSdkDocumentation);

      // Need to reimport to pick up new env var
      const { getChatSdkDocumentation: getCustomChatSdkDocs } = await import("./api");

      const result = await getCustomChatSdkDocs("javascript", "messages-send-receive");

      expect(result).toEqual(mockChatSdkDocumentation);
    });
  });

  describe("getHowTo", () => {
    it("should fetch how-to documentation successfully", async () => {
      const result = await getHowTo("message-timestamps");

      expect(result).toEqual(mockHowToDocumentation);
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/how-to",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      await expect(getHowTo("message-timestamps")).rejects.toThrow(
        "Failed to fetch SDK documentation: 404 Not Found"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/how-to", () => HttpResponse.error());

      await expect(getHowTo("message-timestamps")).rejects.toThrow();
    });

    it("should reject invalid slug", async () => {
      await expect(getHowTo("invalid-slug" as Parameters<typeof getHowTo>[0])).rejects.toThrow();
    });
  });

  describe("getBestPractices", () => {
    it("should fetch best practices documentation successfully", async () => {
      const result = await getBestPractices();

      expect(result).toEqual(mockBestPracticesDocumentation);
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/best-practice",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      await expect(getBestPractices()).rejects.toThrow(
        "Failed to fetch SDK documentation: 404 Not Found"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/best-practice", () => HttpResponse.error());

      await expect(getBestPractices()).rejects.toThrow();
    });
  });

  describe("getSdkMigrationGuide", () => {
    it("should fetch migration guide successfully", async () => {
      const result = await getSdkMigrationGuide("go", "8");

      expect(result).toEqual(mockSdkMigrationGuideDocumentation);
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/migration-guide",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      await expect(getSdkMigrationGuide("go", "8")).rejects.toThrow(
        "Failed to fetch SDK documentation: 404 Not Found"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/migration-guide", () => HttpResponse.error());

      await expect(getSdkMigrationGuide("go", "8")).rejects.toThrow();
    });

    it("should reject invalid language/version combination", async () => {
      await expect(
        getSdkMigrationGuide(
          "go" as GetSdkMigrationGuideSchemaType["language"],
          "13" as GetSdkMigrationGuideSchemaType["version"]
        )
      ).rejects.toThrow();
    });
  });

  describe("getGeneralMigrationGuide", () => {
    it("should fetch general migration guide successfully", async () => {
      const result = await getGeneralMigrationGuide("pam-v3-migration");

      expect(result).toEqual(mockGeneralMigrationGuideDocumentation);
    });

    it("should throw error on HTTP error response", async () => {
      overrideDocsResponse(
        "get",
        "/general-migration-guide",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      await expect(getGeneralMigrationGuide("pam-v3-migration")).rejects.toThrow(
        "Failed to fetch SDK documentation: 404 Not Found"
      );
    });

    it("should throw error on network failure", async () => {
      overrideDocsRoute("get", "/general-migration-guide", () => HttpResponse.error());

      await expect(getGeneralMigrationGuide("pam-v3-migration")).rejects.toThrow();
    });
  });
});
