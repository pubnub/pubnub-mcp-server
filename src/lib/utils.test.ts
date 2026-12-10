import { describe, expect, it } from "vitest";
import { createResponse, parseError, pathSegment } from "./utils";

describe("Utils", () => {
  describe("createResponse", () => {
    it("should create a valid MCP response with text content", () => {
      const text = "Hello, World!";
      const response = createResponse(text);

      expect(response).toEqual({
        content: [
          {
            type: "text",
            text: "Hello, World!",
          },
        ],
        isError: false,
      });
    });

    it("should create a valid MCP response with error content", () => {
      const text = new Error("Something went wrong");
      const response = createResponse(JSON.stringify(parseError(text)), true);

      expect(response).toEqual({
        content: [
          {
            type: "text",
            text: '{"message":"Something went wrong","name":"Error"}',
          },
        ],
        isError: true,
      });
    });

    it("should create response with JSON string", () => {
      const jsonData = JSON.stringify({ key: "value", number: 42 });
      const response = createResponse(jsonData);

      expect(response.content).toHaveLength(1);
      expect(response.content[0]?.type).toBe("text");
      expect(response.content[0]?.text).toBe(jsonData);
    });

    it("should create response with empty string", () => {
      const response = createResponse("");

      expect(response.content).toHaveLength(1);
      expect(response.content[0]?.text).toBe("");
    });
  });

  describe("parseError", () => {
    it("should parse Error object correctly", () => {
      const error = new Error("Something went wrong");
      const parsed = parseError(error);

      expect(parsed).toEqual({
        message: "Something went wrong",
        name: "Error",
      });
    });

    it("should parse custom Error subclass", () => {
      class CustomError extends Error {
        constructor(message: string) {
          super(message);
          this.name = "CustomError";
        }
      }

      const error = new CustomError("Custom error occurred");
      const parsed = parseError(error);

      expect(parsed).toEqual({
        message: "Custom error occurred",
        name: "CustomError",
      });
    });

    it("should parse string as error", () => {
      const errorString = "This is a string error";
      const parsed = parseError(errorString);

      expect(parsed).toEqual({
        message: "This is a string error",
        name: "Unknown",
      });
    });

    it("should parse number as error", () => {
      const errorNumber = 404;
      const parsed = parseError(errorNumber);

      expect(parsed).toEqual({
        message: "404",
        name: "Unknown",
      });
    });

    it("should throw when parsing null", () => {
      expect(() => parseError(null)).toThrow(TypeError);
    });

    it("should throw when parsing undefined", () => {
      expect(() => parseError(undefined)).toThrow(TypeError);
    });

    it("should parse object without Error interface", () => {
      const errorObj = { code: 500, details: "Server error" };
      const parsed = parseError(errorObj);

      expect(parsed).toEqual({
        message: '{"code":500,"details":"Server error"}',
        name: "Unknown",
      });
    });

    it("should parse Error with empty message", () => {
      const error = new Error("");
      const parsed = parseError(error);

      expect(parsed).toEqual({
        message: "",
        name: "Error",
      });
    });
  });

  describe("pathSegment", () => {
    it.each([
      "../x",
      "..",
      ".",
      "",
      "%2e%2e",
      "%2E%2E",
      "..%2f",
      "a\\b",
      "..\\..\\v2\\apps\\1",
      "a/b",
      "../../../v2/apps/VICTIM_APP_ID",
      "a?b",
      "a#b",
    ])("rejects unsafe id %j", value => {
      expect(() => pathSegment(value)).toThrow(/Invalid id/);
    });

    it("uses the given name in the error message", () => {
      expect(() => pathSegment("../x", "bo_id")).toThrow(/Invalid bo_id/);
    });

    it("rejects non-string values", () => {
      expect(() => pathSegment(undefined as unknown as string)).toThrow(/Invalid id/);
    });

    it.each(["3f2b8c1e-6d4a-4f5b-9a7c-1e2d3c4b5a69", "35535328", "bo-abc-123"])(
      "returns safe id %j unchanged",
      value => {
        expect(pathSegment(value)).toBe(value);
      }
    );

    describe("with allowReserved", () => {
      it("encodes reserved characters", () => {
        expect(pathSegment("a/b", "key", { allowReserved: true })).toBe("a%2Fb");
        expect(pathSegment("50%", "key", { allowReserved: true })).toBe("50%25");
        expect(pathSegment("%2e%2e", "key", { allowReserved: true })).toBe("%252e%252e");
        expect(pathSegment("a\\b", "key", { allowReserved: true })).toBe("a%5Cb");
      });

      it.each(["..", ".", ""])("still rejects %j", value => {
        expect(() => pathSegment(value, "key", { allowReserved: true })).toThrow(/Invalid key/);
      });

      it("accepts keys that merely contain dots", () => {
        expect(pathSegment("...", "key", { allowReserved: true })).toBe("...");
        expect(pathSegment("user.v1", "key", { allowReserved: true })).toBe("user.v1");
      });
    });
  });
});
