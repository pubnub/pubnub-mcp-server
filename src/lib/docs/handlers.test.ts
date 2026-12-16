import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { overrideDocsResponse } from "../../test-utils/msw-overrides";
import { clearTestEnv, setupTestEnv } from "../../test-utils/msw-setup";
import {
  getBestPracticesHandler,
  getChatSDKDocumentationHandler,
  getChatSDKDocumentationResourceHandler,
  getGeneralMigrationGuideHandler,
  getSDKDocumentationHandler,
  getSDKDocumentationResourceHandler,
  getSdkMigrationGuideHandler,
  howToHandler,
} from "./handlers";
import type { GetChatSdkDocumentationSchemaType, GetSdkDocumentationSchemaType } from "./types";

describe("Docs Handlers", () => {
  beforeEach(() => {
    setupTestEnv();
  });

  afterEach(() => {
    clearTestEnv();
  });

  describe("getSDKDocumentationHandler", () => {
    const dataSync = { language: "javascript", feature: "data-sync" } as const;
    const intro = "# DataSync\n\nSDK setup";
    const getUser = "## Get user\n### Examples\n```js\n## Not a heading\n```\nMore details";
    const docs = {
      content: `${intro}\n\n${getUser}\n\n## Get all users\n${"Large example".repeat(5000)}`,
      metadata: { title: "DataSync", source_url: "https://example.org", updated_at: "2026-01-01" },
    };

    it("returns the DataSync introduction and section names without the long examples", async () => {
      overrideDocsResponse("get", "/sdk", docs);
      const result = await getSDKDocumentationHandler({ ...dataSync, section: "index" });

      expect(JSON.parse(result.content[0]?.text ?? "{}")).toEqual({
        content: intro,
        metadata: docs.metadata,
        sections: ["Get user", "Get all users"],
      });
    });

    it("selects an exact DataSync heading with its subsections and fenced examples", async () => {
      overrideDocsResponse("get", "/sdk", docs);
      const result = await getSDKDocumentationHandler({ ...dataSync, section: "get user" });

      expect(JSON.parse(result.content[0]?.text ?? "{}")).toEqual({
        content: getUser,
        metadata: docs.metadata,
      });
    });

    it("returns a recovery hint instead of the full document for an unknown section", async () => {
      overrideDocsResponse("get", "/sdk", docs);
      const result = await getSDKDocumentationHandler({ ...dataSync, section: "Get" });

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain("index");
      expect(result.content[0]?.text).not.toContain("Large example");
    });

    it("keeps the full DataSync document for existing tool and resource calls", async () => {
      overrideDocsResponse("get", "/sdk", docs);
      const result = await getSDKDocumentationHandler(dataSync);
      const uri = new URL("pubnub-docs://sdk/javascript/data-sync");
      const resource = await getSDKDocumentationResourceHandler(uri, dataSync);

      expect(result.content[0]?.text).toBe(JSON.stringify(docs, null, 2));
      expect(resource.contents[0]?.text).toBe(result.content[0]?.text);
    });

    it("suggests the index on legacy docs only when the SDK has DataSync", async () => {
      const legacy = { content: "App Context", hint: "Original hint" };
      overrideDocsResponse("get", "/sdk", legacy);
      const supported = await getSDKDocumentationHandler({
        language: "javascript",
        feature: "appcontext-user",
      });
      const { content, hint } = JSON.parse(supported.content[0]?.text ?? "{}");
      expect(content).toBe(legacy.content);
      expect(hint).toContain('feature "data-sync" and section "index"');
      expect(hint).toContain(legacy.hint);

      const unsupported = await getSDKDocumentationHandler({
        language: "ruby",
        feature: "appcontext-user",
      });
      expect(JSON.parse(unsupported.content[0]?.text ?? "{}")).toEqual(legacy);
    });

    it("does not return a large unstructured document for an index request", async () => {
      overrideDocsResponse("get", "/sdk", { content: "No headings".repeat(5000) });
      const result = await getSDKDocumentationHandler({ ...dataSync, section: "index" });

      expect(result.isError).toBe(true);
      expect(result.content[0]?.text).toContain("Omit section");
    });

    it("should get SDK documentation successfully", async () => {
      const args = { language: "javascript" as const, feature: "publish" as const };
      const result = await getSDKDocumentationHandler(args);

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("PubNub SDK Documentation");
      expect(parsedText.metadata.title).toBe("Publish and Subscribe - JavaScript SDK");
    });

    it("should include the sync hint for python", async () => {
      const args = { language: "python-sync" as const, feature: "configuration" as const };
      const result = await getSDKDocumentationHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.hint).toBe(
        "IMPORTANT: This is the SYNCHRONOUS Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!"
      );
    });

    it("should include the async hint for asyncio", async () => {
      const args = { language: "python-asyncio" as const, feature: "configuration" as const };
      const result = await getSDKDocumentationHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.hint).toBe(
        "IMPORTANT: This is the ASYNCHRONOUS (asyncio) Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!"
      );
    });

    it("should not include a hint for non python/asyncio languages", async () => {
      const args = { language: "javascript" as const, feature: "publish" as const };
      const result = await getSDKDocumentationHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.hint).toBeUndefined();
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/sdk",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const args = {
        language: "javascript" as const,
        feature: "invalid-feature" as unknown as GetSdkDocumentationSchemaType["feature"],
      };
      const result = await getSDKDocumentationHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });

  describe("getChatSDKDocumentationHandler", () => {
    it("should get Chat SDK documentation successfully", async () => {
      const args = {
        language: "javascript" as const,
        feature: "messages-send-receive" as const,
      };
      const result = await getChatSDKDocumentationHandler(args);

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("PubNub Chat SDK Documentation");
      expect(parsedText.metadata.title).toBe("Send and Receive Messages - JavaScript Chat SDK");
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/chat-sdk",
        { error: "Server Error" },
        {
          status: 500,
          statusText: "Server Error",
        }
      );

      const args = {
        language: "javascript" as const,
        feature: "messages-send-receive" as const,
      };
      const result = await getChatSDKDocumentationHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });

  describe("getSDKDocumentationResourceHandler", () => {
    it("should handle resource request successfully", async () => {
      const uri = new URL("pubnub-docs://sdk/javascript/publish");
      const args = { language: "javascript" as const, feature: "publish" as const };

      const result = await getSDKDocumentationResourceHandler(uri, args);

      expect(result.contents).toHaveLength(1);
      const content = result.contents?.[0];
      expect(content?.uri).toBe(uri.href);
      expect(content?.mimeType).toBe("application/json");

      const parsedContent = JSON.parse(content?.text ?? "{}");
      expect(parsedContent.content).toBeDefined();
      expect(parsedContent.metadata).toBeDefined();
    });

    it("should expose the python sync hint in the resource payload", async () => {
      const uri = new URL("pubnub-docs://sdk/python-sync/configuration");
      const args = { language: "python-sync" as const, feature: "configuration" as const };

      const result = await getSDKDocumentationResourceHandler(uri, args);

      const parsedContent = JSON.parse(result.contents?.[0]?.text ?? "{}");
      expect(parsedContent.hint).toBe(
        "IMPORTANT: This is the SYNCHRONOUS Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!"
      );
    });

    it("should expose the asyncio async hint in the resource payload", async () => {
      const uri = new URL("pubnub-docs://sdk/python-asyncio/configuration");
      const args = { language: "python-asyncio" as const, feature: "configuration" as const };

      const result = await getSDKDocumentationResourceHandler(uri, args);

      const parsedContent = JSON.parse(result.contents?.[0]?.text ?? "{}");
      expect(parsedContent.hint).toBe(
        "IMPORTANT: This is the ASYNCHRONOUS (asyncio) Python SDK. Before answering or generating code, ALWAYS ask the customer to confirm whether they need the sync (python-sync) or async (python-asyncio) version of the SDK, then use the matching Resource!"
      );
    });

    it("should throw error for missing language", async () => {
      const uri = new URL("pubnub-docs://sdk//publish");
      const args = {
        language: "" as unknown as GetSdkDocumentationSchemaType["language"],
        feature: "publish" as const,
      };

      await expect(getSDKDocumentationResourceHandler(uri, args)).rejects.toThrow(
        "Invalid URI format"
      );
    });

    it("should throw error for missing feature", async () => {
      const uri = new URL("pubnub-docs://sdk/javascript/");
      const args = {
        language: "javascript" as const,
        feature: "" as unknown as GetSdkDocumentationSchemaType["feature"],
      };

      await expect(getSDKDocumentationResourceHandler(uri, args)).rejects.toThrow(
        "Invalid URI format"
      );
    });

    it("should handle fetch error", async () => {
      overrideDocsResponse(
        "get",
        "/sdk",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const uri = new URL("pubnub-docs://sdk/javascript/invalid-feature");
      const args = {
        language: "javascript" as const,
        feature: "invalid-feature" as unknown as GetSdkDocumentationSchemaType["feature"],
      };

      await expect(getSDKDocumentationResourceHandler(uri, args)).rejects.toThrow(
        "Failed to fetch documentation"
      );
    });
  });

  describe("getChatSDKDocumentationResourceHandler", () => {
    it("should handle chat SDK resource request successfully", async () => {
      const uri = new URL("pubnub-docs://chat-sdk/javascript/messages-send-receive");
      const args = {
        language: "javascript" as const,
        feature: "messages-send-receive" as const,
      };

      const result = await getChatSDKDocumentationResourceHandler(uri, args);

      expect(result.contents).toHaveLength(1);
      const content = result.contents?.[0];
      expect(content?.uri).toBe(uri.href);
      expect(content?.mimeType).toBe("application/json");

      const parsedContent = JSON.parse(content?.text ?? "{}");
      expect(parsedContent.content).toBeDefined();
      expect(parsedContent.metadata).toBeDefined();
    });

    it("should throw error for invalid URI format", async () => {
      const uri = new URL("pubnub-docs://chat-sdk//");
      const args = {
        language: "" as unknown as GetChatSdkDocumentationSchemaType["language"],
        feature: "" as unknown as GetChatSdkDocumentationSchemaType["feature"],
      };

      await expect(getChatSDKDocumentationResourceHandler(uri, args)).rejects.toThrow(
        "Invalid URI format"
      );
    });

    it("should handle fetch error", async () => {
      overrideDocsResponse(
        "get",
        "/chat-sdk",
        { error: "Server Error" },
        {
          status: 500,
          statusText: "Server Error",
        }
      );

      const uri = new URL("pubnub-docs://chat-sdk/javascript/messages-send-receive");
      const args = {
        language: "javascript" as const,
        feature: "messages-send-receive" as const,
      };

      await expect(getChatSDKDocumentationResourceHandler(uri, args)).rejects.toThrow(
        "Failed to fetch documentation"
      );
    });
  });

  describe("howToHandler", () => {
    it("should get how-to documentation successfully", async () => {
      const args = { slug: "message-timestamps" as const };
      const result = await howToHandler(args);

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("How to manage chat message timestamps");
      expect(parsedText.metadata.title).toBe("How to manage chat message timestamps");
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/how-to",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const args = { slug: "message-timestamps" as const };
      const result = await howToHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });

  describe("getBestPracticesHandler", () => {
    it("points new apps to DataSync without rewriting the best practices guide", async () => {
      const content = "Use App Context for user metadata.";
      overrideDocsResponse("get", "/best-practice", { content });
      const result = await getBestPracticesHandler();
      const guide = JSON.parse(result.content[0]?.text ?? "{}");

      expect(guide.content).toBe(content);
      expect(guide.hint).toContain("get_sdk_documentation");
      expect(guide.hint).toContain("data-sync");
    });

    it("should get best practices documentation successfully", async () => {
      const result = await getBestPracticesHandler();

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("PubNub Best Practices");
      expect(parsedText.metadata.title).toBe("PubNub Best Practices");
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/best-practice",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const result = await getBestPracticesHandler();

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });

  describe("getSdkMigrationGuideHandler", () => {
    it("should get migration guide successfully", async () => {
      const args = { language: "go" as const, version: "8" as const };
      const result = await getSdkMigrationGuideHandler(args);

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("Go SDK v8 Migration Guide");
      expect(parsedText.metadata.title).toBe("Go SDK v8 Migration Guide");
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/migration-guide",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const args = { language: "go" as const, version: "8" as const };
      const result = await getSdkMigrationGuideHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });

  describe("getGeneralMigrationGuideHandler", () => {
    it("should get general migration guide successfully", async () => {
      const args = { slug: "pam-v3-migration" as const };
      const result = await getGeneralMigrationGuideHandler(args);

      expect(result.content).toHaveLength(1);
      const response = result.content?.[0];
      expect(response?.type).toBe("text");

      const parsedText = JSON.parse(response?.text ?? "{}");
      expect(parsedText.content).toContain("PAM v3 Migration Guide");
      expect(parsedText.metadata.title).toBe("PAM v3 Migration Guide");
    });

    it("should handle API error", async () => {
      overrideDocsResponse(
        "get",
        "/general-migration-guide",
        { error: "Not Found" },
        {
          status: 404,
          statusText: "Not Found",
        }
      );

      const args = { slug: "pam-v3-migration" as const };
      const result = await getGeneralMigrationGuideHandler(args);

      const parsedText = JSON.parse(result.content?.[0]?.text ?? "{}");
      expect(parsedText.message).toBeDefined();
    });
  });
});
