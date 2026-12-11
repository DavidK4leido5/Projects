import { describe, expect, it } from "vitest";
import { attachmentMarkdownRef, markdownImageAlt, parseAttachmentMarkdownRef } from "./markdown";

describe("markdown attachment refs", () => {
  it("round-trips a storage path", () => {
    const path = "boards/b/tasks/t/image one.png";
    expect(parseAttachmentMarkdownRef(attachmentMarkdownRef(path))).toBe(path);
  });

  it("rejects invalid and external refs", () => {
    expect(parseAttachmentMarkdownRef("https://example.com/a.png")).toBeNull();
    expect(parseAttachmentMarkdownRef("taskflow-image:..%2Fetc%2Fpasswd")).toBeNull();
    expect(parseAttachmentMarkdownRef("taskflow-image:not-a-board-path")).toBeNull();
  });

  it("sanitizes alt text", () => {
    expect(markdownImageAlt("a ] [ b\\c")).toBe("a b c");
  });
});
