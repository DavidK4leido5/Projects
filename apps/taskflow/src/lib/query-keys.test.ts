import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import {
  attachmentUrlKey,
  boardMembersKey,
  notificationKeys,
  queryKeys,
  taskAttachmentsKey,
  threadKey,
  usersKey,
  workspaceKey,
  workspaceMembersKey,
  workspaceQueryOptions,
  usersQueryOptions,
  notificationsFeedQueryOptions,
  unreadNotificationCountQueryOptions,
} from "./query-keys";
import type { UserQuery } from "./collab-api";

const USER = "user-1";
const OTHER_USER = "user-2";

const userQuery: UserQuery = { search: "ada", role: "all", status: "all", page: 2, pageSize: 10 };

describe("query keys", () => {
  it("roots every user-scoped family at the userId", () => {
    expect(queryKeys.workspace(USER)).toEqual(["workspace", USER]);
    expect(queryKeys.thread("task-1", USER)).toEqual(["thread", "task-1", USER]);
    expect(queryKeys.taskAttachments("task-1", USER)).toEqual(["task-attachments", "task-1", USER]);
    expect(queryKeys.boardMembers("board-1", USER)).toEqual(["board-members", "board-1", USER]);
    expect(queryKeys.workspaceMembers(USER)).toEqual(["workspace-members", USER]);
    expect(queryKeys.users(USER, userQuery)).toEqual(["users", USER, userQuery]);
    expect(queryKeys.notifications(USER)).toEqual(["notifications", USER]);
    expect(queryKeys.unreadNotificationCount(USER)).toEqual(["notifications", USER, "unread"]);
    expect(queryKeys.attachmentUrl("path/file.png", USER)).toEqual([
      "attachment-url",
      "path/file.png",
      USER,
    ]);
  });

  it("changes when the user changes (no cross-user cache hits)", () => {
    expect(queryKeys.workspace(USER)).not.toEqual(queryKeys.workspace(OTHER_USER));
    expect(queryKeys.users(USER, userQuery)).not.toEqual(queryKeys.users(OTHER_USER, userQuery));
    expect(queryKeys.thread("task-1", USER)).not.toEqual(queryKeys.thread("task-1", OTHER_USER));
  });

  it("keeps families addressable by prefix", () => {
    const feed = queryKeys.notificationsFeed(USER, "unread");
    expect(feed.slice(0, 2)).toEqual(queryKeys.notifications(USER));
    expect(queryKeys.unreadNotificationCount(USER).slice(0, 2)).toEqual(
      queryKeys.notifications(USER),
    );
    expect(queryKeys.thread("task-1", USER).slice(0, 2)).toEqual(["thread", "task-1"]);
    expect(queryKeys.users(USER, userQuery).slice(0, 2)).toEqual(["users", USER]);
  });

  it("exports compatible legacy aliases", () => {
    expect(workspaceKey).toEqual(["workspace"]);
    expect(usersKey).toEqual(["users"]);
    expect(threadKey("task-1", USER)).toEqual(queryKeys.thread("task-1", USER));
    expect(taskAttachmentsKey("task-1", USER)).toEqual(queryKeys.taskAttachments("task-1", USER));
    expect(boardMembersKey("board-1", USER)).toEqual(queryKeys.boardMembers("board-1", USER));
    expect(workspaceMembersKey(USER)).toEqual(queryKeys.workspaceMembers(USER));
    expect(attachmentUrlKey("path", USER)).toEqual(queryKeys.attachmentUrl("path", USER));
    expect(notificationKeys.root).toEqual(["notifications"]);
    expect(notificationKeys.feed(USER, "unread")).toEqual(
      queryKeys.notificationsFeed(USER, "unread"),
    );
  });
});

describe("query option factories", () => {
  it("use the canonical keys", () => {
    expect(workspaceQueryOptions(USER).queryKey).toEqual(queryKeys.workspace(USER));
    expect(usersQueryOptions(USER, userQuery).queryKey).toEqual(queryKeys.users(USER, userQuery));
    expect(notificationsFeedQueryOptions(USER, "all").queryKey).toEqual(
      queryKeys.notificationsFeed(USER, "all"),
    );
    expect(unreadNotificationCountQueryOptions(USER).queryKey).toEqual(
      queryKeys.unreadNotificationCount(USER),
    );
  });

  it("carries the shared cache policy", () => {
    expect(workspaceQueryOptions(USER).staleTime).toBe(30_000);
    expect(notificationsFeedQueryOptions(USER, "all").initialPageParam).toBe(0);
    expect(unreadNotificationCountQueryOptions(USER).staleTime).toBe(30_000);
  });
});
