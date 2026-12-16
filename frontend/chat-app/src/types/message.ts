export type MessageType = "TEXT" | "SYSTEM";

export interface Message {
  id: number;
  chatId: number;
  senderId: number;
  senderUsername: string;
  content: string;
  createdAt: string;
  clientId?: string | null;
  type: MessageType;
  replyToId?: number | null;
  editedAt?: string | null;
}

export interface PendingMessage {
  clientId: string;
  chatId: number;
  content: string;
  replyToId?: number | null;
  createdAt: string;
  status: "sending" | "failed";
}

export interface UnreadAnchor {
  firstUnreadId: number | null
  unreadCount: number
}
