export type MessageType = 'TEXT' | 'SYSTEM'

export interface Message {
  id: number
  chatId: number
  senderId: number
  senderUsername: string
  content: string
  createdAt: string
  clientId?: string | null
  type: MessageType
}

export interface PendingMessage {
  clientId: string
  chatId: number
  content: string
  createdAt: string
  status: 'sending' | 'failed'
}