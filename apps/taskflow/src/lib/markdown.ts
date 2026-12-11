export const ATTACHMENT_REF_PREFIX = "taskflow-image:";

/** Stable Markdown image source for a private attachment storage path. */
export function attachmentMarkdownRef(storagePath: string): string {
  return ATTACHMENT_REF_PREFIX + encodeURIComponent(storagePath);
}

/** Returns the storage path for a taskflow-image ref, or null for normal URLs. */
export function parseAttachmentMarkdownRef(src: string | undefined): string | null {
  if (!src || !src.startsWith(ATTACHMENT_REF_PREFIX)) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(src.slice(ATTACHMENT_REF_PREFIX.length));
  } catch {
    return null;
  }

  if (!decoded.startsWith("boards/") || decoded.includes("..")) return null;
  return decoded;
}

/** Escape user-provided image text before placing it in Markdown. */
export function markdownImageAlt(value: string): string {
  return (
    value
      .replace(/[\[\]\\]/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "image"
  );
}
