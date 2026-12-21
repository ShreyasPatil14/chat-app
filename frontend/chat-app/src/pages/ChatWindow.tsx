import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { getErrorMessage } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import type { ChatSummary, PresenceUpdate } from '../types/chat'
import type { Message, PendingMessage } from '../types/message'
import { useSocket } from '../hooks/useSocket'
import { blockUser, deleteChat, getMembers, getMyChats, setChatMuted, unblockUser } from '../api/chats'
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from 'react'
import { getMessages, PAGE_SIZE, deleteMessages, editMessage, getNewerMessages, getUnreadAnchor } from '../api/messages'
import { formatChatTime, formatDayLabel, formatMessageTime, getDayKey, formatSystemMessage, isWithinEditWindow, receiptLabels } from '../utils/chat'
import type { UserSearchResult } from '../types/user'
import ComposerStrip from '../components/ComposerStrip'
import ReplyQuote from '../components/ReplyQuote'
import { useReplyOriginals } from '../hooks/useReplyOriginals'
import { useSwipeReply } from '../hooks/useSwipeReply'
import DownButton from '../components/DownButton'
import { SendHorizontal, Check, Loader2, Reply, Copy, Pencil, Trash2, X, EllipsisVertical } from 'lucide-react';
import BackButton from '../components/BackButton'
import { useReceipts } from '../hooks/useReceipts'
import { useConfirm } from '../hooks/useConfirm'

const SCROLL_AWAY_PX = 200 // further than this from the bottom: show the arrow, stop auto-scroll

export default function ChatWindow() {
    const { chatId, userId } = useParams()
    const location = useLocation()
    const stateChat = location.state?.chat as ChatSummary | undefined
    const draftUser = location.state?.draftUser as UserSearchResult | undefined
    const isDraft = !chatId // draft = chat not created yet, created on first message
    const currentChatId = chatId ? Number(chatId) : 0
    const draftUserId = userId ? Number(userId) : undefined
    const [fetchedChat, setFetchedChat] = useState<ChatSummary | undefined>()
    const chat = fetchedChat ?? stateChat
    const readOnly = chat?.active === false // removed from or left this group
    const navigate = useNavigate()
    const { user } = useAuth()
    const confirm = useConfirm()
    const [messages, setMessages] = useState<Message[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const { client, connected } = useSocket()
    const [text, setText] = useState('')
    const bottomRef = useRef<HTMLDivElement>(null)
    const contentRef = useRef<HTMLDivElement>(null)
    const lastReadSent = useRef(0)
    const [visible, setVisible] = useState(document.visibilityState === 'visible')
    const otherUserId = chat?.otherUserId ?? draftUserId
    const [online, setOnline] = useState(chat?.online ?? false)
    const [lastSeen, setLastSeen] = useState(chat?.lastSeen ?? null)
    const [muted, setMuted] = useState(chat?.muted ?? false)
    const [blockedByMe, setBlockedByMe] = useState(chat?.blockedByMe ?? draftUser?.blockedByMe ?? false)
    const [sendErrors, setSendErrors] = useState<Record<string, string>>({})
    const [memberCount, setMemberCount] = useState<number | null>(null)
    const listRef = useRef<HTMLDivElement>(null)
    const [hasMore, setHasMore] = useState(true)
    const [loadingOlder, setLoadingOlder] = useState(false)
    const prevScrollHeight = useRef<number | null>(null)
    const [menuOpen, setMenuOpen] = useState(false)
    const [deleting, setDeleting] = useState(false)
    const [typingUsers, setTypingUsers] = useState<Record<number, string>>({})
    const typingTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({})
    const lastTypingSent = useRef(0)
    const [pending, setPending] = useState<PendingMessage[]>([])
    const sendTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
    const [groupVersion, setGroupVersion] = useState(0)
    const [selected, setSelected] = useState<number[]>([])
    const [selectionMine, setSelectionMine] = useState(false)
    const [copied, setCopied] = useState(false)
    const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const longPressed = useRef(false)
    const selecting = selected.length > 0
    const [deletingMessages, setDeletingMessages] = useState(false)
    const skipAutoScroll = useRef(false)
    const [replyTo, setReplyTo] = useState<Message | null>(null)
    const inputRef = useRef<HTMLTextAreaElement>(null)
    const [editing, setEditing] = useState<Message | null>(null)
    const [savingEdit, setSavingEdit] = useState(false)
    const [hasNewer, setHasNewerState] = useState(false) // true while the list is a window, not the latest messages
    const hasNewerRef = useRef(false)
    const [missedCount, setMissedCount] = useState(0) // live messages not added while in a window
    const [highlightId, setHighlightId] = useState<number | null>(null)
    const [fadingId, setFadingId] = useState<number | null>(null)
    const [loadingNewer, setLoadingNewer] = useState(false)
    const [showDown, setShowDown] = useState(false) // scrolled away from the bottom
    const [pastBottom, setPastBottom] = useState(false) // not exactly at the bottom (more than 24px away)
    const nearBottom = useRef(true)
    const jumpTarget = useRef<number | null>(null)
    const [unreadFromId, setUnreadFromId] = useState<number | null>(null) // "New messages" line goes above this message
    const unreadJump = useRef(false)
    const openedChat = useRef<string | undefined>(undefined) // chat whose first load has finished
    const messagesRef = useRef<Message[]>([])
    messagesRef.current = messages

    const setHasNewer = (v: boolean) => {
        hasNewerRef.current = v
        setHasNewerState(v)
    }

    useEffect(() => {
        setReplyTo(null)
        setEditing(null)
        setText('')
        setHasNewer(false)
        setMissedCount(0)
        setHighlightId(null)
        setShowDown(false)
        setPastBottom(false)
        nearBottom.current = true
        setUnreadFromId(null)
        lastReadSent.current = 0
    }, [chatId])

    const removeTyping = useCallback((userId: number) => {
        clearTimeout(typingTimers.current[userId])
        delete typingTimers.current[userId]
        setTypingUsers((prev) => {
            if (!(userId in prev)) return prev
            const next = { ...prev }
            delete next[userId]
            return next
        })
    }, [])

    const { getOriginal, markDeleted, markEdited } = useReplyOriginals(messages)
    const receipts = useReceipts(currentChatId, !isDraft && !readOnly, groupVersion)
    const removeMessages = useCallback((ids: number[]) => {
        markDeleted(ids)
        const gone = new Set(ids)
        setMessages((prev) => {
            if (!prev.some((m) => gone.has(m.id))) return prev
            skipAutoScroll.current = true
            return prev.filter((m) => !gone.has(m.id))
        })
        setSelected((prev) => prev.filter((id) => !gone.has(id)))
        setReplyTo((prev) => (prev && gone.has(prev.id) ? null : prev))
    }, [markDeleted])

    const applyEdit = useCallback((edited: Message) => {
        markEdited(edited)
        setReplyTo((prev) => (prev?.id === edited.id ? edited : prev))
        setMessages((prev) => {
            if (!prev.some((m) => m.id === edited.id)) return prev
            skipAutoScroll.current = true // an edit must not move the screen
            return prev.map((m) => (m.id === edited.id ? edited : m))
        })
    }, [markEdited])

    const markFailed = useCallback((clientId: string) => {
        clearTimeout(sendTimers.current[clientId])
        delete sendTimers.current[clientId]
        setPending((prev) =>
            prev.map((p) => (p.clientId === clientId ? { ...p, status: 'failed' } : p)),
        )
    }, [])

    const settlePending = useCallback((clientId: string) => {
        clearTimeout(sendTimers.current[clientId])
        delete sendTimers.current[clientId]
        setPending((prev) => prev.filter((p) => p.clientId !== clientId))
    }, [])

    const publishMessage = useCallback(
        (clientId: string, content: string, replyToId?: number | null) => {
            if (!client || !client.connected) {
                markFailed(clientId)
                return
            }
            client.publish({
                destination: '/app/chat.send',
                body: JSON.stringify({
                    ...(isDraft ? { recipientId: draftUserId } : { chatId: currentChatId }),
                    content,
                    replyToId,
                    clientId,
                }),
            })
            clearTimeout(sendTimers.current[clientId])
            sendTimers.current[clientId] = setTimeout(() => markFailed(clientId), 10000)
        },
        [client, isDraft, draftUserId, currentChatId, markFailed],
    )

    useEffect(() => {
        const timers = sendTimers.current
        return () => Object.values(timers).forEach(clearTimeout)
    }, [])

    useEffect(() => {
        const onChange = () => setVisible(document.visibilityState === 'visible')
        document.addEventListener('visibilitychange', onChange)
        return () => document.removeEventListener('visibilitychange', onChange)
    }, [])

    // mark as read only what is actually on screen
    useEffect(() => {
        const list = listRef.current
        if (!list || !client || !connected || !visible || isDraft || readOnly || messages.length === 0) return

        const observer = new IntersectionObserver(
            (entries) => {
                let top = 0
                entries.forEach((e) => {
                    const seen = e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= 120)
                    if (seen) top = Math.max(top, Number((e.target as HTMLElement).dataset.msgId))
                })
                const prev = lastReadSent.current
                if (top <= prev) return

                lastReadSent.current = top
                // unread messages of other people that just came into view
                const newlySeen = messagesRef.current.filter(
                    (m) => m.id > prev && m.id <= top && m.type === 'TEXT' && m.senderId !== user?.userId,
                ).length
                if (newlySeen > 0) setMissedCount((c) => Math.max(0, c - newlySeen))
                client.publish({
                    destination: '/app/chat.read',
                    body: JSON.stringify({ chatId: currentChatId, messageId: top }),
                })
            },
            { root: list, threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
        )
        list.querySelectorAll('[data-msg-id]').forEach((el) => observer.observe(el))
        return () => observer.disconnect()
    }, [client, connected, visible, messages, chatId, readOnly, user?.userId])

    useEffect(() => {
        if (isDraft) {
            setLoading(false)
            return
        }
        openedChat.current = undefined
        let cancelled = false
        const open = async () => {
            try {
                // coming from a draft: the only unread message is already on screen, so no "New messages" line
                const anchor = location.state?.fromDraft ? null : await getUnreadAnchor(currentChatId).catch(() => null)
                const first = anchor?.firstUnreadId
                if (first) {
                    // unread messages: open a window that starts at the first unread
                    const [older, newer] = await Promise.all([
                        getMessages(currentChatId, first + 1),
                        getNewerMessages(currentChatId, first),
                    ])
                    if (cancelled) return
                    jumpTarget.current = first
                    unreadJump.current = true
                    setMessages([...older, ...newer].sort((a, b) => a.id - b.id))
                    setHasMore(older.length >= PAGE_SIZE)
                    setHasNewer(newer.length >= PAGE_SIZE)
                    setUnreadFromId(first)
                    lastReadSent.current = first - 1 // everything before the first unread is already read
                    setMissedCount(anchor?.unreadCount ?? 0)
                } else {
                    const data = await getMessages(currentChatId)
                    if (cancelled) return
                    setMessages([...data].sort((a, b) => a.id - b.id))
                    setHasMore(data.length >= PAGE_SIZE)
                }
            } catch (err) {
                if (!cancelled) setError(getErrorMessage(err))
            } finally {
                if (!cancelled) {
                    openedChat.current = chatId
                    setLoading(false)
                }
            }
        }
        open()
        return () => {
            cancelled = true
        }
    }, [chatId])

    useEffect(() => {
        if (!connected || isDraft || hasNewerRef.current || openedChat.current !== chatId) return

        getMessages(currentChatId)
            .then((data) => {
                if (data.length === 0 || hasNewerRef.current) return
                const oldest = Math.min(...data.map((m) => m.id))
                const newest = Math.max(...data.map((m) => m.id))

                setMessages((prev) => {
                    const current = prev.filter((m) => m.chatId === currentChatId)
                    // fewer than a full page means this is every message in the chat,
                    // otherwise keep the older ones loaded by scrolling up
                    const older = data.length < PAGE_SIZE ? [] : current.filter((m) => m.id < oldest)
                    // keep anything that arrived live while the request was running
                    const newer = current.filter((m) => m.id > newest)
                    return [...older, ...data, ...newer].sort((a, b) => a.id - b.id)
                })
            })
            .catch(() => { })
    }, [connected, chatId])

    // added back to the group while it is open: reload so the missed messages show
    const wasReadOnly = useRef(false)

    useEffect(() => {
        const addedBack = wasReadOnly.current && !readOnly
        wasReadOnly.current = readOnly
        if (!addedBack) return

        getMessages(currentChatId)
            .then((data) => {
                setMessages([...data].sort((a, b) => a.id - b.id))
                setHasMore(data.length >= PAGE_SIZE)
            })
            .catch(() => { })
    }, [readOnly])

    const loadOlder = () => {
        if (loadingOlder || !hasMore || messages.length === 0) return

        setLoadingOlder(true)
        getMessages(currentChatId, messages[0].id)
            .then((data) => {
                prevScrollHeight.current = listRef.current?.scrollHeight ?? null
                setMessages((prev) => {
                    const known = new Set(prev.map((m) => m.id))
                    const older = data.filter((m) => !known.has(m.id))
                    return [...older, ...prev].sort((a, b) => a.id - b.id)
                })
                setHasMore(data.length >= PAGE_SIZE)
            })
            .catch((err) => setError(getErrorMessage(err)))
            .finally(() => setLoadingOlder(false))
    }


    const scrollToMessage = (id: number, block: ScrollLogicalPosition = 'center', highlight = true) => {
        listRef.current?.querySelector(`[data-msg-id="${id}"]`)?.scrollIntoView({ block })
        if (!highlight) return
        setFadingId(null)
        setHighlightId(id)
        setTimeout(() => {
            // the color goes away and the slow fade starts in the same render
            setHighlightId((cur) => (cur === id ? null : cur))
            setFadingId(id)
            setTimeout(() => setFadingId((cur) => (cur === id ? null : cur)), 1600)
        }, 1500)
    }

    // tap on a quote: scroll if loaded, else load only a window around the original
    const jumpToMessage = async (id: number) => {
        if (messages.some((m) => m.id === id)) {
            scrollToMessage(id)
            return
        }
        try {
            const [older, newer] = await Promise.all([
                getMessages(currentChatId, id + 1), // the original and the messages before it
                getNewerMessages(currentChatId, id),
            ])
            if (!older.some((m) => m.id === id)) return // deleted just now
            jumpTarget.current = id
            setMessages([...older, ...newer].sort((a, b) => a.id - b.id))
            setHasMore(older.length >= PAGE_SIZE)
            setHasNewer(newer.length >= PAGE_SIZE)
        } catch (err) {
            setError(getErrorMessage(err))
        }
    }

    // scrolled to the end of a window: load the next newer page
    const loadNewer = () => {
        if (loadingNewer || !hasNewer || messages.length === 0) return

        setLoadingNewer(true)
        getNewerMessages(currentChatId, messages[messages.length - 1].id)
            .then((data) => {
                skipAutoScroll.current = true // keep the screen where it is
                setMessages((prev) => {
                    const known = new Set(prev.map((m) => m.id))
                    return [...prev, ...data.filter((m) => !known.has(m.id))].sort((a, b) => a.id - b.id)
                })
                setHasNewer(data.length >= PAGE_SIZE)
            })
            .catch((err) => setError(getErrorMessage(err)))
            .finally(() => setLoadingNewer(false))
    }

    // drop the window and show only the latest page
    const jumpToLatest = () => {
        getMessages(currentChatId)
            .then((data) => {
                nearBottom.current = true
                setMessages([...data].sort((a, b) => a.id - b.id))
                setHasMore(data.length >= PAGE_SIZE)
                setHasNewer(false)
                setMissedCount(0)
            })
            .catch((err) => setError(getErrorMessage(err)))
    }

    const handleDownArrow = () => {
        if (hasNewer) jumpToLatest()
        else bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }

    const visiblePending = pending.filter((p) => p.chatId === currentChatId)


    useLayoutEffect(() => {
        const list = listRef.current
        if (!list) return

        if (jumpTarget.current !== null) {
            const id = jumpTarget.current
            jumpTarget.current = null
            if (unreadJump.current) {
                unreadJump.current = false
                scrollToMessage(id, 'start', false) // line at the top, no highlight
            } else {
                scrollToMessage(id)
            }
        } else if (prevScrollHeight.current !== null) {
            list.scrollTop += list.scrollHeight - prevScrollHeight.current
            prevScrollHeight.current = null
        } else if (skipAutoScroll.current) {
            skipAutoScroll.current = false
        } else if (nearBottom.current) {
            bottomRef.current?.scrollIntoView()
        }

        // the list shrank (messages deleted): no scroll event fires, so recheck the arrow here
        const away = list.scrollHeight - list.scrollTop - list.clientHeight
        if (away <= SCROLL_AWAY_PX) setShowDown(false)
        if (away <= 24) setPastBottom(false)
    }, [messages, visiblePending.length])

    // the list got shorter or taller (keyboard, reply bar, bigger input): stay at the bottom if we were there
    useEffect(() => {
        const list = listRef.current
        const content = contentRef.current
        if (!list || !content) return

        const observer = new ResizeObserver(() => {
            if (nearBottom.current) list.scrollTop = list.scrollHeight
        })
        observer.observe(list)
        observer.observe(content) // content grows when a reply quote or image loads late
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        if (!client || !connected) return

        let active = true
        const sub = client.subscribe('/user/queue/messages', (frame) => {
            const msg: Message = JSON.parse(frame.body)
            if (isDraft) {
                // our first message was saved, so the chat exists now: open it
                if (msg.clientId && sendTimers.current[msg.clientId]) {
                    settlePending(msg.clientId)
                    setMessages([msg]) // swap the sending bubble for the saved message in the same render
                    navigate(`/chats/${msg.chatId}`, { replace: true, state: { draftUser } })
                    return
                }
                // the draft's person wrote first: switch only if it is our direct chat
                if (msg.senderId !== draftUserId) return
                getMyChats()
                    .then((list) => {
                        const found = list.find((c) => c.id === msg.chatId)
                        if (!active || found?.type !== 'DIRECT') return
                        setMessages([msg]) // show it right away, no loading screen
                        navigate(`/chats/${found.id}`, { replace: true, state: { chat: found, fromDraft: true } })
                    })
                    .catch(() => { })
                return
            }
            if (msg.chatId !== currentChatId) return
            if (msg.type === 'SYSTEM') {
                // also covers being removed or leaving: the refetch flips this screen to read-only
                setGroupVersion((v) => v + 1)
            }
            removeTyping(msg.senderId)
            if (msg.clientId) settlePending(msg.clientId)
            if (msg.type !== 'SYSTEM' && msg.senderId !== user?.userId) {
                setMissedCount((c) => c + 1) // unread until it is seen on screen
            }
            if (hasNewerRef.current) {
                // not at the latest messages: adding this would leave a gap
                if (msg.senderId === user?.userId) jumpToLatest()
                return
            }
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
        })

        return () => {
            active = false
            sub.unsubscribe()
        }
    }, [client, connected, chatId, draftUserId, draftUser, removeTyping, settlePending, user?.userId, navigate])

    useEffect(() => {
        if (!client || !connected || !otherUserId) return

        const sub = client.subscribe('/user/queue/presence', (frame) => {
            const p: PresenceUpdate = JSON.parse(frame.body)
            if (p.userId !== otherUserId) return
            setOnline(p.online)
            setLastSeen(p.lastSeen)
        })

        return () => sub.unsubscribe()
    }, [client, connected, otherUserId])

    useEffect(() => {
        if (!client || !connected) return

        const timers = typingTimers.current
        const sub = client.subscribe('/user/queue/typing', (frame) => {
            const t: { chatId: number; userId: number; username: string } = JSON.parse(frame.body)
            if (t.chatId !== currentChatId) return
            setTypingUsers((prev) => ({ ...prev, [t.userId]: t.username }))
            clearTimeout(timers[t.userId])
            timers[t.userId] = setTimeout(() => removeTyping(t.userId), 3000)
        })

        return () => {
            sub.unsubscribe()
            Object.values(timers).forEach(clearTimeout)
            Object.keys(timers).forEach((k) => delete timers[Number(k)])
            setTypingUsers({})
        }
    }, [client, connected, chatId, removeTyping])

    useEffect(() => {
        if (!client || !connected) return

        const sub = client.subscribe('/user/queue/message-deleted', (frame) => {
            const e: { chatId: number; messageIds: number[] } = JSON.parse(frame.body)
            if (e.chatId !== currentChatId) return
            removeMessages(e.messageIds)
        })

        return () => sub.unsubscribe()
    }, [client, connected, chatId, removeMessages])

    useEffect(() => {
        if (!client || !connected) return

        const sub = client.subscribe('/user/queue/message-edited', (frame) => {
            const edited: Message = JSON.parse(frame.body)
            if (edited.chatId === currentChatId) applyEdit(edited)
        })

        return () => sub.unsubscribe()
    }, [client, connected, chatId, applyEdit])

    useEffect(() => {
        if (!client || !connected) return

        const sub = client.subscribe('/user/queue/errors', (frame) => {
            const e: { clientId: string | null; error: string } = JSON.parse(frame.body)
            const id = e.clientId
            if (!id) return
            setSendErrors((prev) => ({ ...prev, [id]: e.error }))
            markFailed(id)
        })

        return () => sub.unsubscribe()
    }, [client, connected, markFailed])

    useEffect(() => {
        if (chat?.type !== 'GROUP' || readOnly) return
        getMembers(currentChatId)
            .then((data) => setMemberCount(data.length))
            .catch(() => { })
    }, [chatId, chat?.type, readOnly, groupVersion])

    useEffect(() => {
        if (isDraft) return
        getMyChats()
            .then((list) => {
                const found = list.find((c) => c.id === currentChatId)
                if (!found) {
                    navigate('/', { replace: true })
                    return
                }
                setFetchedChat(found)
                setMuted(found.muted)
                setOnline(found.online)
                setLastSeen(found.lastSeen)
                setBlockedByMe(found.blockedByMe)
            })
            .catch(() => { })
    }, [chatId, groupVersion, navigate, connected, visible])

    const handleTextChange = (value: string) => {
        setText(value)
        const now = Date.now()
        if (!isDraft && !editing && value.trim() && client && connected && now - lastTypingSent.current > 2000) {
            lastTypingSent.current = now
            client.publish({
                destination: '/app/chat.typing',
                body: JSON.stringify({ chatId: currentChatId }),
            })
        }
    }

    const handleSend = (e: SyntheticEvent) => {
        e.preventDefault()
        inputRef.current?.focus() // keep the keyboard open after sending
        const content = text.trim()
        if (!content) return
        if (editing) {
            saveEdit(editing, content)
            return
        }

        if (hasNewerRef.current) jumpToLatest() // you were reading an old part: go to the latest
        const clientId = crypto.randomUUID()
        nearBottom.current = true // your own message always scrolls you down
        const replyToId = replyTo?.id
        setPending((prev) => [
            ...prev,
            { clientId, chatId: currentChatId, content, replyToId, createdAt: new Date().toISOString(), status: 'sending' },
        ])
        publishMessage(clientId, content, replyToId)
        setText('')
        setReplyTo(null)
    }

    const handleRetry = (p: PendingMessage) => {
        setSendErrors((prev) => ({ ...prev, [p.clientId]: '' }))
        setPending((prev) =>
            prev.map((x) => (x.clientId === p.clientId ? { ...x, status: 'sending' } : x)),
        )
        publishMessage(p.clientId, p.content, p.replyToId)
    }

    const discardPending = (clientId: string) => settlePending(clientId)

    const handleDelete = async () => {
        setMenuOpen(false)
        if (deleting) return
        if (!(await confirm({ message: 'Delete this chat? Messages will be removed for you only.', confirmText: 'Delete', danger: true }))) return

        setDeleting(true)
        try {
            await deleteChat(currentChatId)
            navigate('/', { replace: true })
        } catch (err) {
            setError(getErrorMessage(err))
            setDeleting(false)
        }
    }

    const handleToggleMute = async () => {
        setMenuOpen(false)
        const next = !muted
        setMuted(next)
        try {
            await setChatMuted(currentChatId, next)
        } catch (err) {
            setMuted(!next)
            setError(getErrorMessage(err))
        }
    }

    const handleToggleBlock = async () => {
        setMenuOpen(false)
        if (!otherUserId) return
        if (!blockedByMe && !(await confirm({ message: `Block ${chat?.name}?`, confirmText: 'Block', danger: true }))) return

        try {
            if (blockedByMe) await unblockUser(otherUserId)
            else await blockUser(otherUserId)
            setBlockedByMe(!blockedByMe)
            setError('')
        } catch (err) {
            setError(getErrorMessage(err))
        }
    }

    const startSelect = (m: Message) => {
        setSelectionMine(m.senderId === user?.userId)
        setSelected([m.id])
    }

    const toggleSelect = (m: Message) => {
        if (selectionMine) {
            if (m.senderId !== user?.userId) return
            setSelected((prev) =>
                prev.includes(m.id) ? prev.filter((id) => id !== m.id) : [...prev, m.id],
            )
        } else if (selected.includes(m.id)) {
            setSelected([])
        }
    }

    const handlePressStart = (m: Message) => {
        longPressed.current = false
        if (selecting) return
        pressTimer.current = setTimeout(() => {
            longPressed.current = true
            startSelect(m)
        }, 500)
    }

    const cancelPress = () => clearTimeout(pressTimer.current)

    const handleBubbleClick = (m: Message) => {
        if (longPressed.current) {
            longPressed.current = false
            return
        }
        if (selecting) toggleSelect(m)
    }

    const clearSelection = () => setSelected([])
    const cancelEdit = () => {
        setEditing(null)
        setText('')
    }

    // the message being edited was deleted: leave edit mode
    useEffect(() => {
        if (editing && !messages.some((m) => m.id === editing.id)) cancelEdit()
    }, [messages])

    const startReply = (m: Message) => {
        if (editing) cancelEdit()
        setReplyTo(m)
        setSelected([])
        inputRef.current?.focus()
    }

    const handleEdit = () => {
        const msg = messages.find((m) => m.id === selected[0])
        if (!msg) return
        setReplyTo(null)
        setEditing(msg)
        setText(msg.content)
        setSelected([])
        inputRef.current?.focus()
    }

    const saveEdit = async (original: Message, content: string) => {
        if (savingEdit) return
        if (content === original.content) {
            cancelEdit()
            return
        }
        setSavingEdit(true)
        try {
            applyEdit(await editMessage(currentChatId, original.id, content))
            cancelEdit()
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setSavingEdit(false)
        }
    }

    const handleReply = () => {
        const msg = messages.find((m) => m.id === selected[0])
        if (msg) startReply(msg)
    }

    const swipeHandlers = useSwipeReply(!selecting && !readOnly && !blockedByMe, startReply, cancelPress)

    const handleCopy = async () => {
        const msg = messages.find((m) => m.id === selected[0])
        if (!msg) return
        try {
            await navigator.clipboard.writeText(msg.content)
            setCopied(true)
            setTimeout(() => {
                setCopied(false)
                setSelected([])
            }, 700)
        } catch {
            setError('Could not copy the message')
        }
    }

    const handleDeleteSelected = async () => {
        if (deletingMessages || selected.length === 0) return

        const count = selected.length
        const question = count === 1 ? 'Delete this message for everyone?' : `Delete ${count} messages for everyone?`
        if (!(await confirm({ message: question, confirmText: 'Delete', danger: true }))) return

        setDeletingMessages(true)
        try {
            await deleteMessages(currentChatId, selected)
            removeMessages(selected)
        } catch (err) {
            setError(getErrorMessage(err))
        } finally {
            setDeletingMessages(false)
        }
    }

    const selectedMessage = selected.length === 1 ? messages.find((m) => m.id === selected[0]) : undefined
    const canEdit = !readOnly && !blockedByMe && selectedMessage?.senderId === user?.userId
        && !!selectedMessage && isWithinEditWindow(selectedMessage.createdAt)
    const name = chat?.name ?? draftUser?.username ?? ''
    const isGroup = chat?.type === 'GROUP'
    const receiptLabel = receiptLabels(messages, receipts, user?.userId, isGroup)

    let status = ''
    if (chat?.type === 'DIRECT') {
        if (online) status = 'online'
        else if (lastSeen) status = `last seen ${formatChatTime(lastSeen)}`
    }
    if (chat?.type === 'GROUP' && memberCount !== null && !readOnly) {
        status = `${memberCount} members`
    }

    const typingNames = Object.values(typingUsers)
    let typingText = ''
    if (typingNames.length > 0) {
        if (!isGroup) typingText = 'typing...'
        else if (typingNames.length === 1) typingText = `${typingNames[0]} is typing...`
        else if (typingNames.length === 2) typingText = `${typingNames[0]} and ${typingNames[1]} are typing...`
        else {
            const others = typingNames.length - 2
            typingText = `${typingNames[0]}, ${typingNames[1]} and ${others} other${others > 1 ? 's' : ''} are typing...`
        }
    }


    return (
        <div className="h-dvh overflow-hidden flex flex-col">
            <header className={`flex h-[65px] shrink-0 flex-col ${selected.length > 0 ? 'bg-blue-200' : 'gradient-bg'}`}>
                {selecting ? (
                    <header className="flex h-16 shrink-0 items-center gap-3 bg-blue-50 px-4">
                        <button
                            onClick={clearSelection}
                            aria-label="Cancel selection"
                            className="text-gray-600 cursor-pointer"
                        >
                            <X size={22} />
                        </button>
                        <p className="font-medium">{selected.length} selected</p>
                        <div className="ml-auto flex items-center gap-5">
                            {selected.length === 1 && !readOnly && !blockedByMe && (
                                <button onClick={handleReply} aria-label="Reply" title="Reply" className="text-blue-600 cursor-pointer">
                                    <Reply size={22} />
                                </button>
                            )}
                            {canEdit && (
                                <button onClick={handleEdit} aria-label="Edit" title="Edit" className="text-blue-600 cursor-pointer">
                                    <Pencil size={20} />
                                </button>
                            )}
                            {selected.length === 1 && (
                                <button onClick={handleCopy} aria-label="Copy" title="Copy" className="text-blue-600 cursor-pointer">
                                    {copied ? <Check size={20} /> : <Copy size={20} />}
                                </button>
                            )}
                            {selectionMine && !readOnly && (
                                <button
                                    onClick={handleDeleteSelected}
                                    disabled={deletingMessages}
                                    aria-label="Delete"
                                    title="Delete"
                                    className="text-red-600 cursor-pointer disabled:opacity-50"
                                >
                                    {deletingMessages ? <Loader2 size={20} className="animate-spin" /> : <Trash2 size={20} />}
                                </button>
                            )}
                        </div>
                    </header>
                ) : (
                    <header className="flex h-16 shrink-0 items-center gap-3 bg-white px-4">
                        <BackButton onClick={() => navigate('/')} />
                        <button
                            onClick={() => navigate(`/chats/${chatId}/info`, { state: { chat } })}
                            disabled={!isGroup || readOnly}
                            className={`flex items-center gap-3 min-w-0 text-left ${isGroup && !readOnly ? 'cursor-pointer' : 'cursor-default'}`}
                        >
                            {name ? (
                                <Avatar name={name} />
                            ) : (
                                <div className="h-12 w-12 shrink-0 rounded-full bg-gray-200" />
                            )}
                            <div className="min-w-0">
                                {name ? (
                                    <p className="font-medium truncate">{name}</p>
                                ) : (
                                    <div className="h-4 w-24 rounded bg-gray-200" />
                                )}
                                {(typingText || status) && (
                                    <p className={'text-xs truncate text-gray-500'}>
                                        {typingText || status}
                                    </p>
                                )}
                            </div>
                        </button>
                        {chat && !readOnly && (
                            <div className="relative ml-auto">
                                <button
                                    onClick={() => setMenuOpen(!menuOpen)}
                                    aria-label="Menu"
                                    className="px-2 text-gray-600 cursor-pointer"
                                >
                                    <EllipsisVertical size={22} />
                                </button>
                                {menuOpen && (
                                    <>
                                        <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                                        <div className="absolute right-0 top-full mt-1 z-10 bg-white rounded-lg ca_shadow-micro overflow-hidden">
                                            <button
                                                onClick={handleToggleMute}
                                                className="block w-full whitespace-nowrap text-left px-4 py-3 hover:bg-gray-100 cursor-pointer"
                                            >
                                                {muted ? 'Unmute notifications' : 'Mute notifications'}
                                            </button>
                                            {chat.type === 'DIRECT' && (
                                                <button
                                                    onClick={handleToggleBlock}
                                                    className="block w-full whitespace-nowrap text-left px-4 py-3 hover:bg-gray-100 cursor-pointer"
                                                >
                                                    {blockedByMe ? 'Unblock user' : 'Block user'}
                                                </button>
                                            )}
                                            {chat.type === 'DIRECT' && (
                                                <button
                                                    onClick={handleDelete}
                                                    className="block w-full whitespace-nowrap text-left px-4 py-3 text-red-600 hover:bg-red-100 cursor-pointer"
                                                >
                                                    Delete chat
                                                </button>
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </header>
                )}
            </header>

            <div className="relative flex min-h-0 flex-1 flex-col">
                <div
                    ref={listRef}
                    onScroll={(e) => {
                        const el = e.currentTarget
                        const away = el.scrollHeight - el.scrollTop - el.clientHeight
                        nearBottom.current = away <= SCROLL_AWAY_PX
                        setShowDown(away > SCROLL_AWAY_PX)
                        setPastBottom(away > 24)
                        if (el.scrollTop < 80) loadOlder()
                        if (away < 80) loadNewer()
                    }}
                    className="flex-1 overflow-x-hidden overflow-y-auto bg-gray-100 p-4 [overflow-anchor:none]"
                >
                    <div ref={contentRef} className="space-y-2">
                        {loading && <p className="text-center text-gray-500">Loading...</p>}
                        {error && <p className="text-center text-red-600">{error}</p>}
                        {!loading && !error && messages.length === 0 && visiblePending.length === 0 && (
                            <p className="text-center text-gray-500">No messages yet. Say hi.</p>
                        )}

                        {messages.map((m, i) => {
                            const mine = m.senderId === user?.userId
                            const showDay = i === 0 || getDayKey(messages[i - 1].createdAt) !== getDayKey(m.createdAt)
                            const isSelected = selected.includes(m.id)
                            const selectable = !selecting || (selectionMine && mine)
                            const dimmed = selecting && !isSelected && !selectable
                            return (
                                <Fragment key={m.id}>
                                    {showDay && (
                                        <div className="flex justify-center py-2">
                                            <span className="bg-white text-gray-500 text-xs rounded-full px-3 py-1 shadow-sm">
                                                {formatDayLabel(m.createdAt)}
                                            </span>
                                        </div>
                                    )}
                                    {unreadFromId === m.id && (
                                        <div className="flex items-center gap-3 py-2">
                                            <div className="h-px flex-1 bg-blue-300" />
                                            <span className="text-xs font-medium text-blue-600">New messages</span>
                                            <div className="h-px flex-1 bg-blue-300" />
                                        </div>
                                    )}
                                    {m.type === 'SYSTEM' ? (
                                        <div data-msg-id={m.id} className="flex justify-center py-1">
                                            <span className="bg-gray-200 text-gray-600 text-xs text-center rounded-full px-3 py-1">
                                                {formatSystemMessage(m.content, m.senderUsername, user?.username)}
                                            </span>
                                        </div>
                                    ) : (
                                        <div
                                            {...swipeHandlers(m)}
                                            data-msg-id={m.id}
                                            className={`scroll-mt-12 touch-pan-y flex -mx-4 px-4 ${mine ? 'justify-end' : 'justify-start'} ${isSelected
                                                ? 'bg-blue-100'
                                                : highlightId === m.id
                                                    ? 'bg-violet-200'
                                                    : fadingId === m.id
                                                        ? 'bg-transparent transition-colors duration-[1500ms]'
                                                        : 'bg-transparent'
                                                }`}
                                        >
                                            <div

                                                onPointerDown={(e) => {
                                                    if (e.button === 0) handlePressStart(m)
                                                }}
                                                onPointerUp={cancelPress}
                                                onPointerLeave={cancelPress}
                                                onPointerCancel={cancelPress}
                                                onClick={() => handleBubbleClick(m)}
                                                onContextMenu={(e) => e.preventDefault()}
                                                className={`select-none [-webkit-touch-callout:none] max-w-[75%] rounded-lg px-3 py-2 ${mine ? 'bg-blue-600 text-white' : 'bg-white text-gray-900'
                                                    } ${dimmed ? 'opacity-50' : ''}`}
                                            >
                                                {isGroup && !mine && (
                                                    <p className="text-xs font-semibold text-blue-600">{m.senderUsername}</p>
                                                )}
                                                {m.replyToId && <ReplyQuote original={getOriginal(m.replyToId)} mine={mine} onClick={!selecting && getOriginal(m.replyToId) ? () => { if (!longPressed.current) jumpToMessage(m.replyToId!) } : undefined} />}
                                                <div className="flex flex-wrap items-end justify-end gap-x-2">
                                                    <p className="mr-auto min-w-0 whitespace-pre-wrap break-words">{m.content}</p>
                                                    <p className={`text-[10px] ${mine ? 'text-blue-100' : 'text-gray-400'}`}>
                                                        {m.editedAt && 'edited · '}
                                                        {formatMessageTime(m.createdAt)}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    {mine && receiptLabel[m.id] && (
                                        <p className="-mt-1 text-right text-[11px] text-gray-500">{receiptLabel[m.id]}</p>
                                    )}
                                </Fragment>
                            )
                        })}
                        {visiblePending.map((p) => (
                            <div key={p.clientId} className="flex justify-end">
                                <div className="max-w-[75%]">
                                    <div
                                        className={`rounded-lg px-3 py-2 ${p.status === 'failed'
                                            ? 'bg-red-50 text-red-900 ring-1 ring-red-300'
                                            : 'bg-blue-600 text-white opacity-70'
                                            }`}
                                    >
                                        {p.replyToId && (
                                            <ReplyQuote original={getOriginal(p.replyToId)} mine={p.status !== 'failed'} />
                                        )}
                                        <p className="whitespace-pre-wrap break-words">{p.content}</p>
                                        <p className={`mt-1 text-right text-[10px] ${p.status === 'failed' ? 'text-red-500' : 'text-blue-100'}`}>
                                            {p.status === 'failed' ? sendErrors[p.clientId] || 'Not sent' : 'Sending...'}
                                        </p>
                                    </div>
                                    {p.status === 'failed' && (
                                        <div className="mt-1 flex justify-end gap-3 text-xs">
                                            <button type="button" onClick={() => handleRetry(p)} className="font-medium text-blue-600 cursor-pointer">
                                                Retry
                                            </button>
                                            <button type="button" onClick={() => discardPending(p.clientId)} className="text-gray-500 cursor-pointer">
                                                Delete
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        <div ref={bottomRef} />
                    </div>
                </div>
                <DownButton visible={messages.length > 0 && (hasNewer || showDown || (missedCount > 0 && pastBottom))} count={missedCount} onClick={handleDownArrow} />
            </div>

            {replyTo && !readOnly && !blockedByMe && (
                <ComposerStrip
                    title={`Replying to ${replyTo.senderId === user?.userId ? 'yourself' : replyTo.senderUsername}`}
                    text={replyTo.content}
                    onCancel={() => setReplyTo(null)}
                />
            )}
            {editing && !readOnly && !blockedByMe && (
                <ComposerStrip title="Editing message" text={editing.content} onCancel={cancelEdit} />
            )}
            {readOnly ? (
                <div className="flex items-center justify-center gap-3 border-t p-3 text-sm text-gray-500">
                    <span>You are no longer a member of this group</span>
                    <button
                        onClick={handleDelete}
                        disabled={deleting}
                        className="font-medium text-red-600 cursor-pointer disabled:opacity-50"
                    >
                        {deleting ? 'Deleting...' : 'Delete chat'}
                    </button>
                </div>
            ) : blockedByMe ? (
                <div className="flex items-center justify-center gap-3 border-t p-3 text-sm text-gray-500">
                    <span>You blocked this user</span>
                    <button onClick={handleToggleBlock} className="font-medium text-blue-600 cursor-pointer">
                        Unblock
                    </button>
                </div>
            ) : (
                <form onSubmit={handleSend} className="flex items-end gap-2 bg-gray-100 p-3">
                    <textarea
                        ref={inputRef}
                        onFocus={clearSelection}
                        onPointerDown={clearSelection}
                        value={text}
                        onChange={(e) => handleTextChange(e.target.value)}
                        onKeyDown={(e) => {
                            // phones: Enter makes a new line and only the Send button sends
                            // desktop: Enter sends, Shift+Enter makes a new line
                            const touchDevice = window.matchMedia('(pointer: coarse)').matches
                            if (e.key === 'Enter' && !e.shiftKey && !touchDevice) {
                                e.preventDefault()
                                e.currentTarget.form?.requestSubmit()
                            }
                        }}
                        rows={1}
                        enterKeyHint="enter"
                        maxLength={2000}
                        placeholder="Type a message"
                        className="flex-1 resize-none field-sizing-content max-h-32 border border-gray-300 rounded-full px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                        onMouseDown={(e) => e.preventDefault()}
                        type="submit"
                        disabled={!text.trim() || savingEdit}
                        aria-label={editing ? 'Save edit' : 'Send message'}
                        className="bg-blue-600 text-white rounded-full w-10 h-10 flex items-center justify-center shrink-0 hover:bg-blue-700 disabled:opacity-50"
                    >
                        {editing ? (
                            savingEdit ? <Loader2 size={20} className="animate-spin" /> : <Check size={20} />
                        ) : (
                            <SendHorizontal size={20} />
                        )}
                    </button>
                </form>
            )}
        </div>
    )
}
