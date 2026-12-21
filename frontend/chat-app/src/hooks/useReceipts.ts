import { useEffect, useState } from 'react'
import { useSocket } from './useSocket'
import { getReceipts } from '../api/messages'
import type { Receipt } from '../types/chat'

const maxId = (a: number | null, b: number | null) => ((a ?? 0) >= (b ?? 0) ? a : b)

// pointers only move forward, so keep the higher value
const mergeReceipt = (a: Receipt, b: Receipt): Receipt => ({
  chatId: b.chatId,
  userId: b.userId,
  lastDeliveredMessageId: maxId(a.lastDeliveredMessageId, b.lastDeliveredMessageId),
  lastReadMessageId: maxId(a.lastReadMessageId, b.lastReadMessageId),
})

// the other members' delivered and read pointers of one chat, kept live
export function useReceipts(chatId: number, enabled: boolean, reloadKey: number) {
  const { client, connected } = useSocket()
  const [receipts, setReceipts] = useState<Receipt[]>([])

  useEffect(() => {
    setReceipts([])
  }, [chatId])

  // initial load (and again after reconnect or when the group members changed)
  useEffect(() => {
    if (!enabled || !connected) return
    let cancelled = false
    getReceipts(chatId)
      .then((data) => {
        if (cancelled) return
        setReceipts((prev) =>
          data.map((d) => {
            const old = prev.find((p) => p.userId === d.userId)
            return old ? mergeReceipt(old, d) : d
          }),
        )
      })
      .catch(() => { })
    return () => {
      cancelled = true
    }
  }, [chatId, enabled, connected, reloadKey])

  // live updates
  useEffect(() => {
    if (!enabled || !client || !connected) return
    const sub = client.subscribe('/user/queue/receipts', (frame) => {
      const e: Receipt = JSON.parse(frame.body)
      if (e.chatId !== chatId) return
      setReceipts((prev) =>
        prev.some((p) => p.userId === e.userId)
          ? prev.map((p) => (p.userId === e.userId ? mergeReceipt(p, e) : p))
          : [...prev, e],
      )
    })
    return () => sub.unsubscribe()
  }, [client, connected, enabled, chatId])

  return receipts
}