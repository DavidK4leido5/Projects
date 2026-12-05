import { describe, expect, it } from "vitest";
import { ROUTE_SKELETON_KINDS, routeSkeletonKindForPath } from "./route-skeletons";

describe("route skeleton matcher", () => {
  it("maps top-level routes to their shapes", () => {
    expect(routeSkeletonKindForPath("/boards")).toBe("boards");
    expect(routeSkeletonKindForPath("/my-tasks")).toBe("my-tasks");
    expect(routeSkeletonKindForPath("/inbox")).toBe("inbox");
    expect(routeSkeletonKindForPath("/profile")).toBe("profile");
    expect(routeSkeletonKindForPath("/admin/users")).toBe("admin-users");
  });

  it("treats the root and the boards home as the boards grid", () => {
    expect(routeSkeletonKindForPath("/")).toBe("boards");
  });

  it("matches board and task detail paths", () => {
    expect(routeSkeletonKindForPath("/boards/board-1")).toBe("board");
    expect(routeSkeletonKindForPath("/boards/board-1/tasks/task-9")).toBe("task");
  });

  it("ignores a trailing slash and query string", () => {
    expect(routeSkeletonKindForPath("/boards/")).toBe("boards");
    expect(routeSkeletonKindForPath("/boards/board-1/tasks/task-9/")).toBe("task");
    expect(routeSkeletonKindForPath("/my-tasks?filter=open")).toBe("my-tasks");
  });

  it("returns null for auth callbacks and unknown paths", () => {
    expect(routeSkeletonKindForPath("/auth/callback")).toBeNull();
    expect(routeSkeletonKindForPath("/boards/board-1/tasks")).toBeNull();
    expect(routeSkeletonKindForPath("/nope")).toBeNull();
  });

  it("only claims kinds the registry renders", () => {
    for (const path of [
      "/boards",
      "/boards/b",
      "/boards/b/tasks/t",
      "/inbox",
      "/my-tasks",
      "/profile",
      "/admin/users",
    ]) {
      const kind = routeSkeletonKindForPath(path);
      expect(kind).not.toBeNull();
      expect(ROUTE_SKELETON_KINDS).toContain(kind);
    }
  });
});
