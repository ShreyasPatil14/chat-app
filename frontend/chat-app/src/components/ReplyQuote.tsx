import type { Message } from '../types/message'

export default function ReplyQuote({ original, mine }: { original: Message | null | undefined; mine: boolean }) {
    return (
        <div className={`mb-1 rounded border-l-4 px-2 py-1 ${mine ? 'border-blue-200 bg-blue-500' : 'border-blue-500 bg-gray-100'}`}>
            {original && (
                <p className={`text-xs font-semibold ${mine ? 'text-white' : 'text-blue-600'}`}>{original.senderUsername}</p>
            )}
            <p className={`line-clamp-2 break-words text-sm ${mine ? 'text-blue-100' : 'text-gray-600'}`}>
                {original ? original.content : original === null ? 'Message deleted' : 'Loading...'}
            </p>
        </div>
    )
}