import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'

export default function AuthLink({ to, disabled, children }: { to: string; disabled: boolean; children: ReactNode }) {
    return (
        <Link
            to={to}
            aria-disabled={disabled}
            tabIndex={disabled ? -1 : undefined}
            onClick={(e) => {
                if (disabled) e.preventDefault()
            }}
            className={`text-blue-600 hover:underline ${disabled ? 'pointer-events-none opacity-50' : ''}`}
        >
            {children}
        </Link>
    )
}