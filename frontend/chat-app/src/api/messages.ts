import { api } from "./axios";
import type { Message, UnreadAnchor } from "../types/message";
import type { Receipt } from "../types/chat";

export const PAGE_SIZE = 30;
export const getMessages = (
  chatId: number,
  before?: number,
  limit = PAGE_SIZE,
) =>
  api
    .get<
      Message[]
    >(`/api/chats/${chatId}/messages`, { params: { before, limit } })
    .then((res) => res.data);

export const syncMessages = () =>
  api.get<Message[]>("/api/messages/sync").then((res) => res.data);

export const deleteMessages = (chatId: number, messageIds: number[]) =>
  api.post("/api/messages/delete", { chatId, messageIds });

// one original message for a reply quote, null if it was deleted or is not visible
export const getMessage = (chatId: number, messageId: number) =>
  api
    .get<Message>(`/api/chats/${chatId}/messages/${messageId}`, {
      validateStatus: (status) => status === 200 || status === 404,
    })
    .then((res) => (res.status === 200 ? res.data : null));

export const editMessage = (
  chatId: number,
  messageId: number,
  content: string,
) =>
  api
    .post<Message>("/api/messages/edit", { chatId, messageId, content })
    .then((res) => res.data);

export const getNewerMessages = (chatId: number, after: number, limit = PAGE_SIZE) =>
  api
    .get<Message[]>(`/api/chats/${chatId}/messages`, { params: { after, limit } })
    .then((res) => res.data)

export const getUnreadAnchor = (chatId: number) =>
  api.get<UnreadAnchor>(`/api/chats/${chatId}/unread-anchor`).then((res) => res.data)

export const getReceipts = (chatId: number) =>
  api.get<Receipt[]>(`/api/chats/${chatId}/receipts`).then((res) => res.data)