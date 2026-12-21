import { ArrowLeft } from 'lucide-react'

export default function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Back" className="text-gray-600 cursor-pointer">
      <ArrowLeft size={22} />
    </button>
  )
}