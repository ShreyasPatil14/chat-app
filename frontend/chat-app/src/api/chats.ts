import { api } from './axios'
import type { ChatResponse, ChatSummary, ChatMember, ChatDetails } from '../types/chat'

export const getMyChats = () =>
  api.get<ChatSummary[]>('/api/chats').then((res) => res.data)

export const createGroupChat = (name: string, memberIds: number[]) =>
  api.post<ChatResponse>('/api/chats/group', { name, memberIds }).then((res) => res.data)

export const getMembers = (chatId: number) =>
  api.get<ChatMember[]>(`/api/chats/${chatId}/members`).then((res) => res.data)

export const removeMember = (chatId: number, userId: number) =>
  api.delete(`/api/chats/${chatId}/members/${userId}`)

export const addMember = (chatId: number, userId: number) =>
  api.post(`/api/chats/${chatId}/members`, { userId })

export const addMembers = (chatId: number, userIds: number[]) =>
  api
    .post<{ added: number; skipped: number }>(`/api/chats/${chatId}/members/batch`, { userIds })
    .then((res) => res.data)

export const deleteChat = (chatId: number) => api.delete(`/api/chats/${chatId}`)

export const setChatMuted = (chatId: number, muted: boolean) =>
  api.put(`/api/chats/${chatId}/mute`, { muted })

export const blockUser = (userId: number) => api.put(`/api/users/${userId}/block`)

export const unblockUser = (userId: number) => api.delete(`/api/users/${userId}/block`)

export const getChatDetails = (chatId: number) =>
  api.get<ChatDetails>(`/api/chats/${chatId}`).then((res) => res.data)

export const updateGroup = (chatId: number, name: string, description: string) =>
  api.put<ChatDetails>(`/api/chats/${chatId}`, { name, description }).then((res) => res.data)

export const updateRole = (chatId: number, userId: number, role: 'ADMIN' | 'MEMBER') =>
  api.put(`/api/chats/${chatId}/members/${userId}/role`, { role })
