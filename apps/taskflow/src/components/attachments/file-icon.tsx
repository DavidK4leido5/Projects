import {
  File as FileIconBase,
  FileArchive,
  FileAudio,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Image as ImageIcon,
  Presentation,
} from "lucide-react";
import type { Attachment } from "@/types/collab";

export type AttachmentKind =
  "image" | "pdf" | "docx" | "xlsx" | "pptx" | "text" | "archive" | "audio" | "video" | "other";

export function attachmentExtension(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index > 0 ? fileName.slice(index + 1).toLowerCase() : "";
}

export function getAttachmentKind(attachment: Attachment): AttachmentKind {
  const mime = attachment.mimeType.toLowerCase();
  const extension = attachmentExtension(attachment.fileName);

  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf" || extension === "pdf") return "pdf";
  if (mime.includes("wordprocessingml") || extension === "docx" || extension === "doc") {
    return "docx";
  }
  if (mime.includes("spreadsheetml") || extension === "xlsx" || extension === "xls") {
    return "xlsx";
  }
  if (mime.includes("presentationml") || extension === "pptx" || extension === "ppt") {
    return "pptx";
  }
  if (mime.startsWith("text/") || ["md", "txt", "csv"].includes(extension)) return "text";
  if (mime.includes("zip") || ["zip", "rar", "7z"].includes(extension)) return "archive";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";
  return "other";
}

export function isImageAttachment(attachment: Attachment): boolean {
  return getAttachmentKind(attachment) === "image";
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value >= 10 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

const kindStyles: Record<AttachmentKind, { icon: typeof FileText; className: string }> = {
  image: { icon: ImageIcon, className: "text-sky-600 bg-sky-500/10" },
  pdf: { icon: FileText, className: "text-red-600 bg-red-500/10" },
  docx: { icon: FileText, className: "text-blue-600 bg-blue-500/10" },
  xlsx: { icon: FileSpreadsheet, className: "text-emerald-600 bg-emerald-500/10" },
  pptx: { icon: Presentation, className: "text-orange-600 bg-orange-500/10" },
  text: { icon: FileText, className: "text-slate-600 bg-slate-500/10" },
  archive: { icon: FileArchive, className: "text-amber-600 bg-amber-500/10" },
  audio: { icon: FileAudio, className: "text-violet-600 bg-violet-500/10" },
  video: { icon: FileVideo, className: "text-rose-600 bg-rose-500/10" },
  other: { icon: FileIconBase, className: "text-muted-foreground bg-muted" },
};

export function FileIcon({
  attachment,
  className,
}: {
  attachment: Attachment;
  className?: string;
}) {
  const kind = getAttachmentKind(attachment);
  const style = kindStyles[kind];
  const Icon = style.icon;
  return (
    <span
      className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${style.className} ${className ?? ""}`}
      aria-hidden="true"
    >
      <Icon className="size-4" />
    </span>
  );
}
