import { useRef } from 'react'

export default function DownButton({ visible, count, onClick }: { visible: boolean; count: number; onClick: () => void }) {
    const lastCount = useRef(0)
    if (count > 0) lastCount.current = count // keeps the number while the pill shrinks back
    const label = lastCount.current > 99 ? '99+' : lastCount.current
    const unread = count > 0

    return (
        <button
            onClick={onClick}
            aria-label={unread ? `${count} new messages, go to latest` : 'Go to latest messages'}
            className={`absolute bottom-4 right-4 z-10 flex h-10 min-w-10 items-center justify-center rounded-full px-3 ca_shadow-dark ring-1 ring-black/10 transition-all duration-200 cursor-pointer ${visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
                } ${unread ? 'bg-blue-600 text-white' : 'bg-white text-gray-700'}`}
        >
            <span className="text-lg leading-none user-select-none">&#8595;</span>
            <span
                key={count}
                className={`overflow-hidden whitespace-nowrap text-sm font-semibold transition-all duration-200 ${unread ? 'ml-1.5 max-w-24 opacity-100 [animation:pop_250ms_ease-out]' : 'ml-0 max-w-0 opacity-0'
                    }`}
            >
                {label} new
            </span>
        </button>
    )
}