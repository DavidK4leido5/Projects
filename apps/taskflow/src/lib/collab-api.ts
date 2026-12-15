import { apiRequest } from "@/lib/api";
import { supabase } from "@/lib/supabase";
import type {
  AdminUser,
  Attachment,
  BoardMembership,
  CommentThread,
  CreateCommentInput,
  Profile,
  TaskComment,
  UpdateCommentInput,
} from "@/types/collab";
import type { Role } from "@/permissions/policy";

export const ATTACHMENT_BUCKET = "taskflow-attachments";
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const IMAGE_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const FILE_MIME_TYPES = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/zip",
]);

const EXTENSION_MIME_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  zip: "application/zip",
};

export interface AttachmentDescriptor {
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface AttachmentUploadContext {
  boardId: string;
  taskId: string;
  /** Description images live under a dedicated prefix for cleanup policies. */
  purpose?: "description";
}

export interface AddBoardMemberInput {
  userId: string;
}

export interface CreateUserInput {
  email: string;
  name: string;
  password: string;
  role: Role;
}

export interface UpdateUserInput {
  role?: Role;
  isActive?: boolean;
}

function taskPath(taskId: string): string {
  return "/api/tasks/" + encodeURIComponent(taskId);
}

function fileExtension(fileName: string): string {
  const index = fileName.lastIndexOf(".");
  return index > 0 ? fileName.slice(index + 1).toLowerCase() : "";
}

export function sanitizeFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "attachment";
  const cleaned = base
    .replace(/[^\w.()\- ]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/-+/g, "-")
    .trim();
  const safe = cleaned.replace(/^[.-]+/, "").slice(0, 120) || "attachment";
  return safe;
}

export function resolveAttachmentMimeType(file: File): string {
  if (file.type) return file.type;
  return EXTENSION_MIME_TYPES[fileExtension(file.name)] ?? "application/octet-stream";
}

export function validateAttachmentFile(file: File): string | null {
  if (file.size <= 0) return "The file is empty.";
  const mimeType = resolveAttachmentMimeType(file);
  const isImage = IMAGE_MIME_TYPES.has(mimeType);
  const isAllowed = isImage || FILE_MIME_TYPES.has(mimeType);

  if (!isAllowed) {
    return "This file type is not supported.";
  }

  const limit = isImage ? MAX_IMAGE_BYTES : MAX_FILE_BYTES;
  if (file.size > limit) {
    return isImage ? "Images must be 10 MB or smaller." : "Files must be 25 MB or smaller.";
  }

  return null;
}

async function readImageDimensions(file: File): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith("image/") || typeof createImageBitmap !== "function") return {};
  try {
    const bitmap = await createImageBitmap(file);
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return dimensions;
  } catch {
    return {};
  }
}

export async function uploadAttachmentFile(
  context: AttachmentUploadContext,
  file: File,
): Promise<AttachmentDescriptor> {
  const validationError = validateAttachmentFile(file);
  if (validationError) throw new Error(validationError);

  const mimeType = resolveAttachmentMimeType(file);
  const fileName = sanitizeFileName(file.name);
  const folder = context.purpose === "description" ? "description/" : "";
  const storagePath =
    "boards/" +
    context.boardId +
    "/tasks/" +
    context.taskId +
    "/" +
    folder +
    crypto.randomUUID() +
    "-" +
    fileName;

  const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).upload(storagePath, file, {
    contentType: mimeType,
    upsert: false,
  });

  if (error) throw new Error(error.message || "Could not upload the file.");

  const dimensions = await readImageDimensions(file);
  return {
    storagePath,
    fileName,
    mimeType,
    sizeBytes: file.size,
    ...dimensions,
  };
}

export async function deleteAttachmentFile(storagePath: string): Promise<void> {
  const { error } = await supabase.storage.from(ATTACHMENT_BUCKET).remove([storagePath]);
  if (error) throw new Error(error.message || "Could not remove the uploaded image.");
}

export async function registerDescriptionImage(taskId: string, storagePath: string): Promise<void> {
  await apiRequest<void>(taskPath(taskId) + "/description-images", {
    method: "POST",
    body: { storagePath },
  });
}

export async function createSignedAttachmentUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from(ATTACHMENT_BUCKET)
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || "Could not open the attachment.");
  }
  return data.signedUrl;
}

export async function fetchTaskThread(taskId: string): Promise<CommentThread> {
  return apiRequest<CommentThread>(taskPath(taskId) + "/thread");
}

export async function createComment(
  taskId: string,
  input: CreateCommentInput,
): Promise<{ comment: TaskComment }> {
  return apiRequest<{ comment: TaskComment }>(taskPath(taskId) + "/comments", {
    method: "POST",
    body: input,
  });
}

export async function updateComment(
  commentId: string,
  input: UpdateCommentInput,
): Promise<{ comment: TaskComment }> {
  return apiRequest<{ comment: TaskComment }>("/api/comments/" + encodeURIComponent(commentId), {
    method: "PATCH",
    body: input,
  });
}

export async function deleteComment(commentId: string): Promise<void> {
  await apiRequest<void>("/api/comments/" + encodeURIComponent(commentId), {
    method: "DELETE",
  });
}

export interface MarkTaskReadResult {
  lastReadAt: string;
  lastReadSeq: number;
}

/**
 * Advances the read cursor. Without a comment ID the API marks the latest
 * comment; callers pass the last comment the reader actually saw so a
 * concurrent comment stays unread.
 */
export async function markTaskRead(
  taskId: string,
  lastCommentId?: string,
): Promise<MarkTaskReadResult> {
  return apiRequest<MarkTaskReadResult>(taskPath(taskId) + "/read", {
    method: "POST",
    body: lastCommentId ? { lastCommentId } : undefined,
  });
}

export async function watchTask(taskId: string): Promise<void> {
  await apiRequest<void>(taskPath(taskId) + "/watch", { method: "POST" });
}

export async function unwatchTask(taskId: string): Promise<void> {
  await apiRequest<void>(taskPath(taskId) + "/watch", { method: "DELETE" });
}

export async function fetchTaskAttachments(taskId: string): Promise<Attachment[]> {
  const result = await apiRequest<{ attachments: Attachment[] }>(taskPath(taskId) + "/attachments");
  return result.attachments;
}

export async function createTaskAttachment(
  taskId: string,
  descriptor: AttachmentDescriptor,
): Promise<Attachment> {
  const result = await apiRequest<{ attachment: Attachment }>(taskPath(taskId) + "/attachments", {
    method: "POST",
    body: descriptor,
  });
  return result.attachment;
}

export async function deleteAttachment(attachmentId: string): Promise<void> {
  await apiRequest<void>("/api/attachments/" + encodeURIComponent(attachmentId), {
    method: "DELETE",
  });
}

export async function fetchBoardMembers(boardId: string): Promise<BoardMembership[]> {
  const result = await apiRequest<{ members: BoardMembership[] }>(
    "/api/boards/" + encodeURIComponent(boardId) + "/members",
  );
  return result.members;
}

export async function addBoardMember(
  boardId: string,
  input: AddBoardMemberInput,
): Promise<BoardMembership> {
  const result = await apiRequest<{ member: BoardMembership }>(
    "/api/boards/" + encodeURIComponent(boardId) + "/members",
    { method: "POST", body: input },
  );
  return result.member;
}

export async function removeBoardMember(boardId: string, userId: string): Promise<void> {
  await apiRequest<void>(
    "/api/boards/" + encodeURIComponent(boardId) + "/members/" + encodeURIComponent(userId),
    { method: "DELETE" },
  );
}

export interface MemberPage {
  members: Profile[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
  activeAdminCount?: number;
}

export interface BoardMemberPage {
  members: BoardMembership[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

function pageQuery(search: string, page: number, pageSize = 12): string {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (search.trim()) params.set("search", search.trim());
  return params.toString();
}

export async function fetchWorkspaceMembers(): Promise<Profile[]> {
  const result = await apiRequest<{ members: Profile[] }>("/api/members");
  return result.members;
}

export async function fetchWorkspaceMembersPage(
  search: string,
  page: number,
  pageSize = 12,
): Promise<MemberPage> {
  return apiRequest<MemberPage>("/api/members?" + pageQuery(search, page, pageSize));
}

export async function fetchBoardMembersPage(
  boardId: string,
  search: string,
  page: number,
  pageSize = 12,
): Promise<BoardMemberPage> {
  return apiRequest<BoardMemberPage>(
    "/api/boards/" + encodeURIComponent(boardId) + "/members?" + pageQuery(search, page, pageSize),
  );
}

export async function fetchBoardMemberCandidates(
  boardId: string,
  search: string,
  page: number,
  pageSize = 12,
): Promise<MemberPage> {
  return apiRequest<MemberPage>(
    "/api/boards/" +
      encodeURIComponent(boardId) +
      "/member-candidates?" +
      pageQuery(search, page, pageSize),
  );
}

export async function updateWorkspaceMember(
  userId: string,
  role: Profile["role"],
): Promise<Profile> {
  const result = await apiRequest<{ user: Profile }>("/api/users/" + encodeURIComponent(userId), {
    method: "PATCH",
    body: { role },
  });
  return result.user;
}

type RawAdminUser = Omit<AdminUser, "boards"> & {
  boards?: Array<{ id: string; name: string }>;
  boardIds?: string[];
  boardNames?: string[];
};

function normalizeAdminUser(user: RawAdminUser): AdminUser {
  const boards =
    user.boards ??
    (user.boardIds ?? []).map((id, index) => ({
      id,
      name: user.boardNames?.[index] ?? id,
    }));
  return { ...user, boards };
}

export interface UserPage {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
}

export interface UserQuery {
  search: string;
  role: Role | "all";
  status: "all" | "active" | "inactive";
  page: number;
  pageSize: number;
}

export async function fetchUsers(query: UserQuery): Promise<UserPage> {
  const params = new URLSearchParams({
    page: String(query.page),
    pageSize: String(query.pageSize),
  });
  if (query.search.trim()) params.set("search", query.search.trim());
  if (query.role !== "all") params.set("role", query.role);
  if (query.status !== "all") params.set("status", query.status);
  const result = await apiRequest<{
    users: RawAdminUser[];
    total: number;
    page: number;
    pageSize: number;
  }>("/api/users?" + params.toString());
  return {
    users: result.users.map(normalizeAdminUser),
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
  };
}

export async function createUser(input: CreateUserInput): Promise<AdminUser> {
  const result = await apiRequest<{ user: RawAdminUser }>("/api/users", {
    method: "POST",
    body: input,
  });
  return normalizeAdminUser(result.user);
}

export async function updateUser(userId: string, input: UpdateUserInput): Promise<AdminUser> {
  const result = await apiRequest<{ user: AdminUser }>("/api/users/" + encodeURIComponent(userId), {
    method: "PATCH",
    body: input,
  });
  return result.user;
}

export async function deleteUser(userId: string): Promise<void> {
  await apiRequest<void>("/api/users/" + encodeURIComponent(userId), { method: "DELETE" });
}

export async function setUserBoards(userId: string, boardIds: string[]): Promise<void> {
  await apiRequest<void>("/api/users/" + encodeURIComponent(userId) + "/boards", {
    method: "PUT",
    body: { boardIds },
  });
}
