/* =============================================================================
   WorkProvider360 - Multi-tenant SaaS platform
   Chat between agency staff, caregivers and clients (ADR-0014)
   ============================================================================= */

export interface ChatContact {
  userId: number;
  userName: string;
  roleId: number;
  profileImage: string | null;
}

export interface ChatParticipant extends ChatContact {
  /** Highest messageNo this person has read. */
  lastReadMessageNo: number;
}

export interface ChatConversation {
  conversationId: string;
  /** Group name; null for a personal chat. */
  conversationName: string | null;
  /** 1 = personal, 2 = group. */
  conversationType: 1 | 2;
  createdBy: number;
  createdOn: string;
  lastMessage: string | null;
  lastMessageOn: string | null;
  lastMessageBy: number | null;
  lastMessageNo: number;
  lastMessageDeleted: boolean;
  lastMessageFiles: number;
  unreadCount: number;
  canSend: boolean;
  canManage: boolean;
  participants: ChatParticipant[];
}

export interface ChatAttachment {
  id: number;
  fileName: string;
  attachmentType: string;
  fileSize: number;
}

export interface ChatMessage {
  chatId: string;
  conversationId: string;
  /** Order inside the chat; 0 while the message is still being sent. */
  messageNo: number;
  sendBy: number;
  senderName: string | null;
  senderRoleId: number | null;
  senderProfileImage: string | null;
  chatMessage: string | null;
  createdOn: string;
  isDeleted: boolean;
  attachments: ChatAttachment[];
  /** Only in the browser: a message that is not saved yet. */
  state?: 'sending' | 'failed';
  files?: File[];
}

export interface ChatMessagePage {
  /** Oldest first. */
  messages: ChatMessage[];
  hasMore: boolean;
}

/** Live events of the hub (/hubs/chat) plus 'resync' after a reconnect. */
export type ChatEvent =
  | { type: 'message'; message: ChatMessage }
  | { type: 'deleted'; conversationId: string; chatId: string }
  | { type: 'read'; conversationId: string; userId: number; lastReadMessageNo: number }
  | { type: 'typing'; conversationId: string; userId: number }
  | { type: 'removed'; conversationId: string }
  | { type: 'resync' };

export const CHAT_MAX_LENGTH = 4000;
export const CHAT_MAX_FILES = 5;
export const CHAT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const CHAT_MAX_TOTAL_BYTES = 20 * 1024 * 1024;
export const CHAT_FILE_TYPES = ['pdf', 'doc', 'docx', 'xlsx', 'jpg', 'jpeg', 'png'];

/** How a role is called in the chat ("User" is the caregiver role). */
export function chatRoleLabel(roleId: number | null | undefined): string {
  switch (roleId) {
    case 1:
    case 2:
      return 'Office admin';
    case 3:
      return 'Office manager';
    case 4:
      return 'Caregiver';
    case 5:
      return 'Client';
    default:
      return '';
  }
}

/** The other person of a personal chat (undefined for a group). */
export function chatPartner(chat: ChatConversation, userId: number): ChatParticipant | undefined {
  return chat.conversationType === 1 ? chat.participants.find((p) => p.userId !== userId) : undefined;
}

export function chatTitle(chat: ChatConversation, userId: number): string {
  return chat.conversationType === 2 ? (chat.conversationName ?? 'Group') : (chatPartner(chat, userId)?.userName ?? 'Chat');
}

/** Adds or replaces messages by chatId and keeps them in sending order (unsent ones last). */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.chatId, m]));
  for (const m of incoming) byId.set(m.chatId, m);
  return [...byId.values()].sort((a, b) => (a.messageNo || Infinity) - (b.messageNo || Infinity) || 0);
}

/** Why these files cannot be attached, or null. The server checks again. */
export function chatFilesError(files: { name: string; size: number }[]): string | null {
  if (files.length > CHAT_MAX_FILES) return `Attach at most ${CHAT_MAX_FILES} files.`;
  for (const f of files) {
    const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
    if (!f.name.includes('.') || !CHAT_FILE_TYPES.includes(ext)) return `"${f.name}" is not an allowed file type (PDF, DOC, DOCX, XLSX, JPG or PNG).`;
    if (f.size === 0) return `"${f.name}" is empty.`;
    if (f.size > CHAT_MAX_FILE_BYTES) return `"${f.name}" is larger than 10 MB.`;
  }
  return files.reduce((n, f) => n + f.size, 0) > CHAT_MAX_TOTAL_BYTES ? 'The files are larger than 20 MB in total.' : null;
}
