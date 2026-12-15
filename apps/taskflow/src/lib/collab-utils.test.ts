import { describe, expect, it } from "vitest";
import type { TaskComment } from "@/types/collab";
import {
  commentSeqById,
  isUnread,
  latestCommentId,
  maxCommentSeq,
  type UnreadCommentCandidate,
} from "./collab-utils";

const ME = "user-me";
const OTHER = "user-other";

function comment({ id, ...overrides }: Partial<TaskComment> & { id: string }): TaskComment {
  return {
    id,
    taskId: "task-1",
    seq: 1,
    kind: "comment",
    bodyHtml: "<p>hi</p>",
    plainText: "hi",
    authorId: OTHER,
    authorName: "Other",
    authorEmail: "other@example.com",
    mentions: [],
    attachments: [],
    resolved: false,
    pinned: false,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    replies: [],
    ...overrides,
  };
}

function legacyComment(createdAt: string): UnreadCommentCandidate {
  return { createdAt, authorId: OTHER };
}

describe("isUnread", () => {
  it("marks comments past the seq cursor as unread", () => {
    expect(isUnread(comment({ id: "c1", seq: 5 }), { lastReadSeq: 4 }, ME)).toBe(true);
    expect(isUnread(comment({ id: "c2", seq: 4 }), { lastReadSeq: 4 }, ME)).toBe(false);
    expect(isUnread(comment({ id: "c3", seq: 2 }), { lastReadSeq: 4 }, ME)).toBe(false);
  });

  it("never marks own comments unread", () => {
    expect(isUnread(comment({ id: "c1", seq: 9, authorId: ME }), { lastReadSeq: 4 }, ME)).toBe(
      false,
    );
    expect(isUnread(comment({ id: "c1", seq: 9, authorId: ME }), undefined, ME)).toBe(false);
  });

  it("never marks deleted comments unread", () => {
    const deleted = comment({
      id: "c1",
      seq: 9,
      deletedAt: "2026-01-02T00:00:00.000Z",
    });
    expect(isUnread(deleted, { lastReadSeq: 4 }, ME)).toBe(false);
  });

  it("counts replies: the cursor applies to every comment row", () => {
    const reply = comment({ id: "r1", seq: 9, parentId: "c1" });
    expect(isUnread(reply, { lastReadSeq: 8 }, ME)).toBe(true);
  });

  it("falls back to the timestamp when seq is missing", () => {
    expect(
      isUnread(
        legacyComment("2026-01-02T00:00:00.000Z"),
        { lastReadAt: "2026-01-01T00:00:00.000Z" },
        ME,
      ),
    ).toBe(true);
    expect(
      isUnread(
        legacyComment("2026-01-02T00:00:00.000Z"),
        { lastReadAt: "2026-01-03T00:00:00.000Z" },
        ME,
      ),
    ).toBe(false);
  });

  it("falls back to the timestamp when the cursor has no seq", () => {
    expect(
      isUnread(comment({ id: "c1", seq: 9 }), { lastReadAt: "2026-01-02T00:00:00.000Z" }, ME),
    ).toBe(false);
    expect(
      isUnread(comment({ id: "c1", seq: 9 }), { lastReadAt: "2025-12-31T00:00:00.000Z" }, ME),
    ).toBe(true);
  });

  it("treats a missing cursor as fully read", () => {
    expect(isUnread(comment({ id: "c1", seq: 9 }), undefined, ME)).toBe(false);
    expect(isUnread(comment({ id: "c1", seq: 9 }), {}, ME)).toBe(false);
  });
});

describe("comment cursor helpers", () => {
  it("finds the highest seq across roots and replies", () => {
    const comments = [
      comment({
        id: "a",
        seq: 1,
        replies: [comment({ id: "b", seq: 3, parentId: "a" })],
      }),
      comment({ id: "c", seq: 2 }),
    ];
    expect(maxCommentSeq(comments)).toBe(3);
    expect(commentSeqById(comments, "b")).toBe(3);
    expect(commentSeqById(comments, "missing")).toBeUndefined();
    expect(commentSeqById(comments, undefined)).toBeUndefined();
    expect(latestCommentId(comments)).toBe("b");
  });

  it("skips deleted and unconfirmed comments when anchoring a read", () => {
    const comments = [
      comment({
        id: "a",
        seq: 1,
        replies: [
          comment({ id: "b", seq: 4, parentId: "a", deletedAt: "2026-01-02T00:00:00.000Z" }),
        ],
      }),
      comment({ id: "c", seq: 2 }),
      // Optimistic rows carry seq 0 until the server assigns one.
      comment({ id: "optimistic-comment-1", seq: 0, authorId: ME }),
    ];
    expect(latestCommentId(comments)).toBe("c");
    expect(commentSeqById(comments, "optimistic-comment-1")).toBeUndefined();
    expect(maxCommentSeq(comments)).toBe(4);
  });

  it("returns undefined for an empty thread", () => {
    expect(latestCommentId([])).toBeUndefined();
    expect(maxCommentSeq([])).toBeUndefined();
  });
});
