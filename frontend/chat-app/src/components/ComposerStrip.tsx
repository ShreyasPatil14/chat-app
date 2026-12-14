export default function ComposerStrip({ title, text, onCancel }: { title: string; text: string; onCancel: () => void }) {
    return (
        <div className="flex items-center gap-3 border-t px-3 py-2">
            <div className="min-w-0 flex-1 border-l-4 border-blue-500 pl-2">
                <p className="text-xs font-semibold text-blue-600">{title}</p>
                <p className="line-clamp-2 break-words text-sm text-gray-600">{text}</p>
            </div>
            <button type="button" onClick={onCancel} aria-label="Cancel" className="text-gray-500 cursor-pointer">
                &#10005;
            </button>
        </div>
    )
}