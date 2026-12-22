import { useCallback, useEffect, useState, useRef } from 'react'
import ChatListItem from '../components/ChatListItem'
import { getMyChats } from '../api/chats'
import { getErrorMessage } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import type { ChatSummary, PresenceUpdate } from '../types/chat'
import { useSocket } from '../hooks/useSocket'
import type { Message } from '../types/message'
import { useNavigate } from 'react-router-dom'
import { formatTyping } from '../utils/chat'
import { Plus, MessageSquarePlus, Users, ChevronDown } from 'lucide-react'

export default function ChatList() {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { client, connected } = useSocket()
  const chatsRef = useRef<ChatSummary[]>([])
  const inFlight = useRef<Promise<ChatSummary[]> | null>(null)
  const lastLoaded = useRef(0)

  // one list request at a time: callers that arrive while it runs share its result
  const refreshChats = useCallback(() => {
    if (!inFlight.current) {
      inFlight.current = getMyChats()
        .then((data) => {
          lastLoaded.current = Date.now()
          return data
        })
        .finally(() => {
          inFlight.current = null
        })
    }
    return inFlight.current
  }, [])
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [typing, setTyping] = useState<Record<number, Record<number, string>>>({})
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})

  const removeTyping = useCallback((chatId: number, userId: number) => {
    const key = `${chatId}:${userId}`
    clearTimeout(typingTimers.current[key])
    delete typingTimers.current[key]
    setTyping((prev) => {
      if (!prev[chatId]?.[userId]) return prev
      const chatTyping = { ...prev[chatId] }
      delete chatTyping[userId]
      return { ...prev, [chatId]: chatTyping }
    })
  }, [])

  useEffect(() => {
    chatsRef.current = chats
  }, [chats])

  useEffect(() => {
    refreshChats()
      .then((data) => setChats(data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false))
  }, [refreshChats])

  useEffect(() => {
    if (!connected) return
    if (Date.now() - lastLoaded.current < 2000) return // just loaded, nothing to catch up on
    refreshChats().then(setChats).catch(() => { })
  }, [connected, refreshChats])

  useEffect(() => {
    if (!client || !connected) return

    const messageSub = client.subscribe('/user/queue/messages', (frame) => {
      const msg: Message = JSON.parse(frame.body)
      removeTyping(msg.chatId, msg.senderId)
      if (msg.type === 'SYSTEM') {
        getMyChats().then(setChats).catch(() => { })
        return
      }
      if (!chatsRef.current.some((c) => c.id === msg.chatId)) {
        getMyChats().then(setChats)
        return
      }

      setChats((prev) =>
        prev.map((c) =>
          c.id === msg.chatId
            ? {
              ...c,
              lastMessage: msg.content,
              lastMessageSender: msg.senderUsername,
              lastMessageAt: msg.createdAt,
              lastMessageType: msg.type,
              unreadCount: msg.type === 'SYSTEM' || msg.senderId === user?.userId ? c.unreadCount : c.unreadCount + 1,
            }
            : c,
        ),
      )
    })

    const presenceSub = client.subscribe('/user/queue/presence', (frame) => {
      const p: PresenceUpdate = JSON.parse(frame.body)
      setChats((prev) =>
        prev.map((c) =>
          c.otherUserId === p.userId ? { ...c, online: p.online, lastSeen: p.lastSeen } : c,
        ),
      )
    })

    return () => {
      messageSub.unsubscribe()
      presenceSub.unsubscribe()
    }
  }, [client, connected, user?.userId, removeTyping])

  useEffect(() => {
    if (!client || !connected) return

    const timers = typingTimers.current
    const sub = client.subscribe('/user/queue/typing', (frame) => {
      const t: { chatId: number; userId: number; username: string } = JSON.parse(frame.body)
      const key = `${t.chatId}:${t.userId}`
      setTyping((prev) => ({
        ...prev,
        [t.chatId]: { ...prev[t.chatId], [t.userId]: t.username },
      }))
      clearTimeout(timers[key])
      timers[key] = setTimeout(() => removeTyping(t.chatId, t.userId), 3000)
    })

    return () => {
      sub.unsubscribe()
      Object.values(timers).forEach(clearTimeout)
      Object.keys(timers).forEach((k) => delete timers[k])
      setTyping({})
    }
  }, [client, connected, removeTyping])

  useEffect(() => {
    if (!client || !connected) return

    const sub = client.subscribe('/user/queue/message-deleted', () => {
      getMyChats().then(setChats).catch(() => { })
    })

    return () => sub.unsubscribe()
  }, [client, connected])

  const sorted = [...chats].sort(
    (a, b) =>
      (b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0) -
      (a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0),
  )

  return (
    <div className="h-dvh flex flex-col">
      <header className="flex h-[65px] shrink-0 flex-col gradient-bg">
        <header className="flex items-center h-[64px] justify-between px-4 py-3 bg-white">
          <h1 className="text-xl font-bold text-blue-600 gradient-text">ChatApp</h1>
          <div className="relative">
            <button
              onClick={() => setUserMenuOpen(!userMenuOpen)}
              className="flex max-w-40 items-center gap-1 text-lg font-medium text-gray-700 cursor-pointer"
            >
              <span className="truncate">{user?.username}</span>
              <ChevronDown size={18} className="shrink-0" />
            </button>
            {userMenuOpen && (
              <>
                <div className="fixed inset-0" onClick={() => setUserMenuOpen(false)} />
                <div className="absolute right-0 top-full z-10 bg-white rounded-sm shadow-lg border-none overflow-hidden">
                  <button
                    onClick={() => {
                      setUserMenuOpen(false)
                      logout()
                    }}
                    className="block w-full whitespace-nowrap text-left px-2 py-1 text-red-600 hover:bg-gray-100 cursor-pointer"
                  >
                    Log out
                  </button>
                </div>
              </>
            )}
          </div>
        </header>
      </header>

      <div className="flex-1 overflow-y-auto">
        {loading && <p className="p-4 text-center text-gray-500">Loading...</p>}
        {error && <p className="p-4 text-center text-red-600">{error}</p>}
        {!loading && !error && sorted.length === 0 && (
          <p className="p-4 text-center text-gray-500">No chats yet. Start a new one.</p>
        )}
        {sorted.map((chat) => (
          <ChatListItem
            key={chat.id}
            chat={chat}
            typingText={formatTyping(Object.values(typing[chat.id] ?? {}), chat.type === 'GROUP')}
          />
        ))}
      </div>
      {menuOpen && <div className="fixed inset-0" onClick={() => setMenuOpen(false)} />}
      <div className="fixed bottom-6 right-6 flex flex-col items-end gap-2">
        {menuOpen && (
          <div className="bg-white rounded-lg ca_shadow-dark overflow-hidden">
            <button
              onClick={() => navigate('/new-chat')}
              className="flex w-full items-center gap-3 whitespace-nowrap text-left px-4 py-3 hover:bg-[rgb(250_245_250)] cursor-pointer"
            >
              <MessageSquarePlus size={20} className="text-blue-600" />
              New chat
            </button>
            <button
              onClick={() => navigate('/new-group')}
              className="flex w-full items-center gap-3 whitespace-nowrap text-left px-4 py-3 hover:bg-[rgb(245_245_250)] cursor-pointer"
            >
              <Users size={20} className="text-blue-600" />
              New group
            </button>
          </div>
        )}
        <button
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label="New chat or group"
          className="w-14 h-14 rounded-full bg-blue-600 text-white flex items-center justify-center shadow-lg hover:bg-blue-700 cursor-pointer"
        >
          <Plus size={28} className={`transition-transform duration-200 ${menuOpen ? 'rotate-45' : ''}`} />
        </button>
      </div>
    </div>
  )
}