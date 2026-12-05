import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { queryClient, shouldRetryQuery } from "./query-client";

describe("shouldRetryQuery", () => {
  it("never retries auth or missing-resource responses", () => {
    expect(shouldRetryQuery(0, new ApiError("expired", 401))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError("forbidden", 403))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError("missing", 404))).toBe(false);
  });

  it("never retries other client errors", () => {
    expect(shouldRetryQuery(0, new ApiError("bad request", 400))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError("conflict", 409))).toBe(false);
  });

  it("retries server and network failures exactly once", () => {
    expect(shouldRetryQuery(0, new ApiError("boom", 500))).toBe(true);
    expect(shouldRetryQuery(1, new ApiError("boom", 500))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError("offline", 0))).toBe(true);
    expect(shouldRetryQuery(1, new ApiError("offline", 0))).toBe(false);
  });

  it("retries unknown errors once and then gives up", () => {
    expect(shouldRetryQuery(0, new Error("unexpected"))).toBe(true);
    expect(shouldRetryQuery(1, new Error("unexpected"))).toBe(false);
  });
});

describe("query client defaults", () => {
  it("does not throw to the error boundary", () => {
    const queries = queryClient.getDefaultOptions().queries;
    expect(queries?.throwOnError).toBe(false);
    expect(queries?.retry).toBe(shouldRetryQuery);
    expect(queries?.staleTime).toBe(30_000);
    expect(queries?.refetchOnWindowFocus).toBe(false);
  });

  it("does not retry mutations", () => {
    expect(queryClient.getDefaultOptions().mutations?.retry).toBe(0);
  });
});
