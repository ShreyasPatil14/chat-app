import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { getChatDetails, getMembers, removeMember, updateGroup, updateRole } from '../api/chats'
import { getErrorMessage } from '../api/auth'
import { useAuth } from '../hooks/useAuth'
import { useSocket } from '../hooks/useSocket'
import { formatChatTime, getAvatarColor, getInitials } from '../utils/chat'
import type { ChatDetails, ChatMember, ChatSummary, PresenceUpdate } from '../types/chat'
import type { Message } from '../types/message'
import BackButton from '../components/BackButton'
import { EllipsisVertical, Plus } from 'lucide-react'
import { useConfirm } from '../hooks/useConfirm'

export default function GroupInfo() {
  const { chatId } = useParams()
  const chat = useLocation().state?.chat as ChatSummary | undefined
  const navigate = useNavigate()
  const { user } = useAuth()
  const confirm = useConfirm()
  const { client, connected } = useSocket()
  const [members, setMembers] = useState<ChatMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [leaving, setLeaving] = useState(false)
  const [removingId, setRemovingId] = useState<number | null>(null)
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const [details, setDetails] = useState<ChatDetails | null>(null)
  const [editing, setEditing] = useState(false)
  const [nameInput, setNameInput] = useState('')
  const [descInput, setDescInput] = useState('')
  const [saving, setSaving] = useState(false)
  const [version, setVersion] = useState(0)

  const groupName = details?.name ?? chat?.name ?? 'Group'

  useEffect(() => {
    getChatDetails(Number(chatId))
      .then(setDetails)
      .catch((err) => setError(getErrorMessage(err)))
  }, [chatId, version])

  useEffect(() => {
    getMembers(Number(chatId))
      .then((data) => setMembers(data))
      .catch((err) => setError(getErrorMessage(err)))
      .finally(() => setLoading(false))
  }, [chatId, version])

  useEffect(() => {
    if (!client || !connected) return

    const sub = client.subscribe('/user/queue/presence', (frame) => {
      const p: PresenceUpdate = JSON.parse(frame.body)
      setMembers((prev) =>
        prev.map((m) => (m.id === p.userId ? { ...m, online: p.online, lastSeen: p.lastSeen } : m)),
      )
    })

    return () => sub.unsubscribe()
  }, [client, connected])

  useEffect(() => {
    if (!client || !connected) return

    const sub = client.subscribe('/user/queue/messages', (frame) => {
      const msg: Message = JSON.parse(frame.body)
      if (msg.chatId !== Number(chatId) || msg.type !== 'SYSTEM') return

      const data = JSON.parse(msg.content)
      if (data.event === 'MEMBER_REMOVED' && data.targetId === user?.userId) {
        navigate(-1)
        return
      }
      setVersion((v) => v + 1)
    })

    return () => sub.unsubscribe()
  }, [client, connected, chatId, user?.userId, navigate])

  const handleLeave = async () => {
    if (!user || leaving) return
    if (!(await confirm({ message: 'Leave this group?', confirmText: 'Leave', danger: true }))) return

    setLeaving(true)
    setError('')
    try {
      await removeMember(Number(chatId), user.userId)
      navigate(-1) // back to the chat, now read-only
    } catch (err) {
      setError(getErrorMessage(err))
      setLeaving(false)
    }
  }

  const isAdmin = members.some((m) => m.id === user?.userId && m.role === 'ADMIN')
  const adminCount = members.filter((m) => m.role === 'ADMIN').length
  const isMember = members.some((m) => m.id === user?.userId)

  const changeRole = async (userId: number, role: 'ADMIN' | 'MEMBER', question: string) => {
    setMenuFor(null)
    if (!(await confirm(question))) return

    setError('')
    try {
      await updateRole(Number(chatId), userId, role)
      setMembers((prev) => prev.map((m) => (m.id === userId ? { ...m, role } : m)))
    } catch (err) {
      setError(getErrorMessage(err))
    }
  }

  const handleRemove = async (m: ChatMember) => {
    setMenuFor(null)
    if (removingId !== null) return
    if (!(await confirm({ message: `Remove ${m.username} from the group?`, confirmText: 'Remove', danger: true }))) return

    setRemovingId(m.id)
    setError('')
    try {
      await removeMember(Number(chatId), m.id)
      setMembers((prev) => prev.filter((x) => x.id !== m.id))
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setRemovingId(null)
    }
  }

  const startEdit = () => {
    if (!details) return
    setNameInput(details.name)
    setDescInput(details.description ?? '')
    setEditing(true)
  }

  const handleSave = async () => {
    if (saving || !nameInput.trim()) return

    setSaving(true)
    setError('')
    try {
      setDetails(await updateGroup(Number(chatId), nameInput.trim(), descInput.trim()))
      setEditing(false)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const statusOf = (m: ChatMember) => {
    if (m.id === user?.userId) return 'You'
    if (m.online) return 'online'
    if (m.lastSeen) return `last seen ${formatChatTime(m.lastSeen)}`
    return ''
  }

  return (
    <div className="h-dvh flex flex-col">
      <header className="flex h-[65px] shrink-0 flex-col gradient-bg">
        <header className="flex h-[64px] items-center bg-white gap-3 px-4 py-3">
          <BackButton onClick={() => navigate(-1)} />
          <h1 className="text-lg font-medium">Group info</h1>
        </header>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="flex flex-col items-center py-6">
          <div
            className={`w-24 h-24 rounded-full flex items-center justify-center text-white text-3xl font-semibold ${getAvatarColor(groupName)}`}
          >
            {getInitials(groupName)}
          </div>
          {editing ? (
            <div className="mt-3 w-full max-w-sm px-4 space-y-2">
              <input
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={100}
                placeholder="Group name"
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
              <textarea
                value={descInput}
                onChange={(e) => setDescInput(e.target.value)}
                maxLength={255}
                rows={3}
                placeholder="Description"
                className="w-full resize-none border border-gray-300 rounded-lg px-3 py-2"
              />
              <div className="flex justify-end gap-3">
                <button onClick={() => setEditing(false)} className="text-gray-500 cursor-pointer">
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving || !nameInput.trim()}
                  className="font-medium text-blue-600 cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <h2 className="mt-3 px-4 text-xl font-bold">{groupName}</h2>
              <p className="text-sm text-gray-500">{members.length} members</p>
              {details?.description && (
                <p className="mt-2 px-6 text-center text-sm text-gray-700 whitespace-pre-wrap break-words">
                  {details.description}
                </p>
              )}
              {isAdmin && details && (
                <button onClick={startEdit} className="mt-2 text-sm font-medium text-blue-600 cursor-pointer">
                  {details.description ? 'Edit' : 'Edit name or add description'}
                </button>
              )}
            </>
          )}
        </div>

        {loading && <p className="p-4 text-center text-gray-500">Loading...</p>}
        {error && <p className="p-4 text-center text-red-600">{error}</p>}

        {isAdmin && (
          <button
            onClick={() => navigate(`/chats/${chatId}/add-member`)}
            className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-blue-50 cursor-pointer"
          >
            <span className="w-12 h-12 rounded-full bg-blue-200 text-blue-600 flex items-center justify-center">
              <Plus size={24} />
            </span>
            <span className="font-medium text-blue-600">Add member</span>
          </button>
        )}

        {members.map((m) => (
          <div key={m.id} className="flex items-center gap-3 px-4 py-3">
            <Avatar name={m.username} online={m.online} />
            <div className="flex-1 min-w-0">
              <p className="font-medium truncate">{m.username}</p>
              <p className="text-sm text-gray-500">{statusOf(m)}</p>
            </div>
            {m.role === 'ADMIN' && (
              <span className="text-xs text-blue-600 border border-blue-600 rounded px-1.5 py-0.5">
                Admin
              </span>
            )}
            {isAdmin && m.id !== user?.userId && (
              <div className="relative">
                <button
                  onClick={() => setMenuFor(menuFor === m.id ? null : m.id)}
                  disabled={removingId === m.id}
                  aria-label={`Options for ${m.username}`}
                  className="px-2 text-gray-600 cursor-pointer disabled:opacity-50"
                >
                  <EllipsisVertical size={20} />
                </button>
                {menuFor === m.id && (
                  <>
                    <div className="fixed inset-0" onClick={() => setMenuFor(null)} />
                    <div className="absolute right-0 top-full z-10 bg-white rounded-lg shadow-lg border overflow-hidden">
                      <button
                        onClick={() =>
                          m.role === 'ADMIN'
                            ? changeRole(m.id, 'MEMBER', `Remove ${m.username} as admin?`)
                            : changeRole(m.id, 'ADMIN', `Make ${m.username} an admin?`)
                        }
                        className="block w-full whitespace-nowrap text-left px-4 py-3 hover:bg-gray-100 cursor-pointer"
                      >
                        {m.role === 'ADMIN' ? 'Remove admin' : 'Make admin'}
                      </button>
                      <button
                        onClick={() => handleRemove(m)}
                        className="block w-full whitespace-nowrap text-left px-4 py-3 text-red-600 hover:bg-gray-100 cursor-pointer"
                      >
                        Remove from group
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
        {isAdmin && adminCount > 1 && user && (
          <button
            onClick={() => changeRole(user.userId, 'MEMBER', 'Step down as admin?')}
            className="w-full pt-4 text-sm text-gray-600 cursor-pointer"
          >
            Step down as admin
          </button>
        )}
        {isMember && (
          <div className="p-4">
            <button
              onClick={handleLeave}
              disabled={leaving}
              className="w-full border border-red-600 text-red-600 rounded-lg py-2 font-medium hover:bg-red-50 disabled:opacity-50"
            >
              {leaving ? 'Leaving...' : 'Leave group'}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}