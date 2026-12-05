import { describe, expect, it } from "vitest";
import { classifyRouteError, isChunkLoadError, routeErrorMessage } from "./route-error";

function routeErrorResponse(status: number, statusText: string, data: unknown = statusText) {
  // Mirrors react-router's ErrorResponse shape checked by isRouteErrorResponse.
  return { status, statusText, internal: status >= 500, data };
}

describe("route error classification", () => {
  it("detects Vite/browser dynamic import failures", () => {
    expect(
      classifyRouteError(new Error("Failed to fetch dynamically imported module: /x.js")),
    ).toBe("chunk");
    expect(classifyRouteError(new Error("error loading dynamically imported module"))).toBe(
      "chunk",
    );
    expect(classifyRouteError(new Error("Importing a module script failed."))).toBe("chunk");
    expect(classifyRouteError(new Error("Unable to preload CSS for /x.css"))).toBe("chunk");
    const chunk = new Error("Loading chunk 42 failed");
    chunk.name = "ChunkLoadError";
    expect(isChunkLoadError(chunk)).toBe(true);
    expect(classifyRouteError(chunk)).toBe("chunk");
  });

  it("maps HTTP responses to permission and missing states", () => {
    expect(classifyRouteError(routeErrorResponse(403, "Forbidden"))).toBe("forbidden");
    expect(classifyRouteError(routeErrorResponse(404, "Not Found"))).toBe("not-found");
    expect(classifyRouteError(routeErrorResponse(500, "Internal Server Error"))).toBe("unknown");
  });

  it("falls back to unknown for plain and empty errors", () => {
    expect(classifyRouteError(new Error("boom"))).toBe("unknown");
    expect(classifyRouteError("boom")).toBe("unknown");
    expect(classifyRouteError(null)).toBe("unknown");
    expect(classifyRouteError(undefined)).toBe("unknown");
  });

  it("does not mistake normal messages for chunk failures", () => {
    expect(isChunkLoadError(new Error("Could not load this task."))).toBe(false);
    expect(isChunkLoadError(new Error("loading chunk"))).toBe(true);
  });
});

describe("route error messages", () => {
  it("reads response payloads and status text", () => {
    expect(routeErrorMessage(routeErrorResponse(404, "Not Found", "Task was removed"))).toBe(
      "Task was removed",
    );
    expect(routeErrorMessage(routeErrorResponse(403, "Forbidden", undefined))).toBe("Forbidden");
  });

  it("reads Error, string, and message-shaped values", () => {
    expect(routeErrorMessage(new Error("boom"))).toBe("boom");
    expect(routeErrorMessage("boom")).toBe("boom");
    expect(routeErrorMessage({ message: "boom" })).toBe("boom");
    expect(routeErrorMessage(null)).toBe("");
  });
});
