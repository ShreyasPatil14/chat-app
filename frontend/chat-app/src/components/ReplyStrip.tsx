import type { Message } from '../types/message'
import { useAuth } from '../hooks/useAuth'
import { senderLabel } from '../utils/chat'

export default function ReplyStrip({ message, onCancel }: { message: Message; onCancel: () => void }) {
    const { user } = useAuth()
    return (
        <div className="flex items-center gap-3 border-t px-3 py-2">
            <div className="min-w-0 flex-1 border-l-4 border-blue-500 pl-2">
                <p className="text-xs font-semibold text-blue-600">Replying to {message.senderId === user?.userId ? 'yourself' : message.senderUsername}</p>
                <p className="line-clamp-2 break-words text-sm text-gray-600">{message.content}</p>
            </div>
            <button type="button" onClick={onCancel} aria-label="Cancel reply" className="text-gray-500 cursor-pointer">
                &#10005;
            </button>
        </div>
    )
}