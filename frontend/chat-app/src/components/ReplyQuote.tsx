import type { Message } from '../types/message'
import { useAuth } from '../hooks/useAuth'
import { senderLabel } from '../utils/chat'

export default function ReplyQuote({ original, mine, onClick }: { original: Message | null | undefined; mine: boolean; onClick?: () => void }) {
    const { user } = useAuth()
    return (
        <div className={`mb-1 rounded border-l-4 px-2 py-1 ${onClick ? 'cursor-pointer' : ''} ${mine ? 'border-blue-200 bg-blue-500' : 'border-blue-500 bg-gray-100'}`} onClick={onClick}>
            {original && (
                <p className={`text-xs font-semibold ${mine ? 'text-white' : 'text-blue-600'}`}>{senderLabel(original, user?.userId)}</p>
            )}
            <p className={`line-clamp-2 break-words text-sm ${mine ? 'text-blue-100' : 'text-gray-600'}`}>
                {original ? original.content : original === null ? 'Message deleted' : 'Loading...'}
            </p>
        </div>
    )
}