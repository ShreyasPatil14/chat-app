import { useState, type MouseEvent } from 'react'
import { unblockUser } from '../api/chats'
import { getErrorMessage } from '../api/auth'

export default function UnblockButton({ userId, onDone }: { userId: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const handleClick = async (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await unblockUser(userId)
      onDone()
    } catch (err) {
      setError(getErrorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-gray-500">{error || 'Blocked'}</span>
      <button
        type="button"
        onClick={handleClick}
        disabled={busy}
        className="font-medium text-blue-600 cursor-pointer disabled:opacity-50"
      >
        {busy ? 'Unblocking...' : 'Unblock'}
      </button>
    </div>
  )
}