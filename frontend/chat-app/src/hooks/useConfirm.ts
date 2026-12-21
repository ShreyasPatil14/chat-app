import { createContext, useContext } from 'react'

export interface ConfirmOptions {
  message: string
  confirmText?: string
  danger?: boolean // red confirm button
}
export type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>

export const ConfirmContext = createContext<ConfirmFn | null>(null)

export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider')
  return confirm
}