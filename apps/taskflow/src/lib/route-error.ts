import { isRouteErrorResponse } from "react-router-dom";

/**
 * Classifies what a route error boundary is looking at so the fallback can pick
 * honest copy and the right recovery action. Chunk failures need a reload,
 * permission failures never will, and everything else gets a cache retry first.
 */
export type RouteErrorKind = "chunk" | "forbidden" | "not-found" | "unknown";

/** Messages browsers/Vite produce when a dynamic import or preload fails. */
const CHUNK_ERROR_PATTERNS = [
  "failed to fetch dynamically imported module",
  "error loading dynamically imported module",
  "importing a module script failed",
  "unable to preload css",
  "chunkloaderror",
  "loading chunk",
  "missing chunk",
];

function messageOf(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}

export function isChunkLoadError(error: unknown): boolean {
  if (
    error instanceof Error &&
    (error.name === "ChunkLoadError" || error.name === "MissingChunkError")
  ) {
    return true;
  }
  const message = messageOf(error).toLowerCase();
  if (!message) return false;
  return CHUNK_ERROR_PATTERNS.some((pattern) => message.includes(pattern));
}

export function classifyRouteError(error: unknown): RouteErrorKind {
  if (isChunkLoadError(error)) return "chunk";
  if (isRouteErrorResponse(error)) {
    if (error.status === 403) return "forbidden";
    if (error.status === 404) return "not-found";
  }
  return "unknown";
}

/** Human-readable detail for the error card, never a raw stack. */
export function routeErrorMessage(error: unknown): string {
  if (isRouteErrorResponse(error)) {
    if (typeof error.data === "string" && error.data.trim()) return error.data.trim();
    if (error.statusText) return error.statusText;
    return `Request failed with status ${error.status}.`;
  }
  return messageOf(error).trim();
}
