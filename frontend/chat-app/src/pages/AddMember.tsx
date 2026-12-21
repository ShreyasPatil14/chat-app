import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Avatar from '../components/Avatar'
import { useDebounce } from '../hooks/useDebounce'
import { searchUsers } from '../api/users'
import { addMembers, getMembers } from '../api/chats'
import { getErrorMessage } from '../api/auth'
import type { UserSearchResult } from '../types/user'
import UnblockButton from '../components/UnblockButton'
import BackButton from '../components/BackButton'
import { X } from 'lucide-react'

const MAX_ADD = 10 // members per add, also checked by the backend

export default function AddMember() {
  const { chatId } = useParams()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const debounced = useDebounce(query.trim())
  const [results, setResults] = useState<UserSearchResult[]>([])
  const [searched, setSearched] = useState('')
  const [memberIds, setMemberIds] = useState<number[]>([])
  const [selected, setSelected] = useState<UserSearchResult[]>([]) // kept across searches
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)

  const loadMembers = () =>
    getMembers(Number(chatId))
      .then((data) => setMemberIds(data.map((m) => m.id)))
      .catch((err) => setError(getErrorMessage(err)))

  useEffect(() => {
    loadMembers()
  }, [chatId])

  useEffect(() => {
    if (!debounced) return
    let cancelled = false

    searchUsers(debounced)
      .then((data) => {
        if (cancelled) return
        setResults(data)
        setSearched(debounced)
        setError('')
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err))
      })

    return () => {
      cancelled = true
    }
  }, [debounced])

  const markUnblocked = (id: number) =>
    setResults((prev) => prev.map((r) => (r.id === id ? { ...r, blockedByMe: false } : r)))

  const toggle = (u: UserSearchResult) => {
    setNotice('')
    setSelected((prev) =>
      prev.some((s) => s.id === u.id)
        ? prev.filter((s) => s.id !== u.id)
        : prev.length >= MAX_ADD
          ? prev
          : [...prev, u],
    )
  }

  const handleAdd = async () => {
    if (adding || selected.length === 0) return
    setAdding(true)
    setError('')
    try {
      const { added, skipped } = await addMembers(Number(chatId), selected.map((u) => u.id))
      if (skipped === 0) {
        navigate(-1)
        return
      }
      // some could not be added: no names and no reason are shown
      setNotice(
        added > 0
          ? `Added ${added} member${added > 1 ? 's' : ''}. ${skipped} couldn't be added.`
          : "Couldn't add these members.",
      )
      setSelected([])
      await loadMembers()
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setAdding(false)
    }
  }

  const hasQuery = debounced !== ''
  const done = hasQuery && searched === debounced

  return (
    <div className="h-dvh flex flex-col">
      <header className={`flex h-[65px] shrink-0 flex-col gradient-bg`}>
        <header className="flex h-[64px] items-center gap-3 bg-white px-4 py-3">
          <BackButton onClick={() => navigate(-1)} />
          <h1 className="flex-1 text-lg font-medium">Add member</h1>
          <button
            onClick={handleAdd}
            disabled={selected.length === 0 || adding}
            className={`text-blue-600 font-medium disabled:opacity-40 ${selected.length === 0 || adding ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            {adding ? 'Adding...' : selected.length > 0 ? `Add (${selected.length})` : 'Add'}
          </button>
        </header>
      </header>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-2 p-3 border-b border-[#ff00ff]">
          {selected.map((u) => (
            <button
              key={u.id}
              onClick={() => toggle(u)}
              className="shrink-0 inline-flex items-center gap-1 cursor-pointer rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-700"
            >
              {u.username}
              <X size={14} />
            </button>
          ))}
        </div>
      )}
      <div className="p-3">
        <input
          type="text"
          autoFocus
          placeholder="Search by username"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {selected.length >= MAX_ADD && (
        <p className="px-4 pb-2 text-xs text-gray-500">You can add up to {MAX_ADD} members at a time</p>
      )}
      {notice && <p className="px-4 pb-2 text-sm text-gray-600">{notice}</p>}

      <div className="flex-1 overflow-y-auto">
        {!hasQuery && <p className="p-4 text-center text-gray-500">Search for a username</p>}
        {error && <p className="p-4 text-center text-red-600">{error}</p>}
        {hasQuery && !done && !error && (
          <p className="p-4 text-center text-gray-500">Searching...</p>
        )}
        {done && results.length === 0 && (
          <p className="p-4 text-center text-gray-500">No user found</p>
        )}
        {hasQuery &&
          results.map((u) => {
            const inGroup = memberIds.includes(u.id)
            const isSelected = selected.some((s) => s.id === u.id)
            const disabled = inGroup || u.blockedByMe || adding || (!isSelected && selected.length >= MAX_ADD)
            return (
              <label
                key={u.id}
                className={`flex items-center gap-3 px-4 py-3 ${disabled ? '' : 'hover:bg-gray-100 cursor-pointer'}`}
              >
                <input
                  type="checkbox"
                  checked={inGroup || isSelected}
                  onChange={() => toggle(u)}
                  disabled={disabled}
                  className="w-4 h-4"
                />
                <div className={`flex flex-1 items-center gap-3 min-w-0 ${disabled ? 'opacity-50' : ''}`}>
                  <Avatar name={u.username} />
                  <span className="flex-1 font-medium truncate select-none">{u.username}</span>
                  {inGroup && <span className="text-sm text-gray-500">In group</span>}
                </div>
                {!inGroup && u.blockedByMe && (
                  <UnblockButton userId={u.id} onDone={() => markUnblocked(u.id)} />
                )}
              </label>
            )
          })}
      </div>
    </div>
  )
}