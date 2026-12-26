'use client'

import { CircleAlert } from 'lucide-react'
import { Toaster } from 'sonner'

export function DashboardToaster() {
  return (
    <Toaster
      className="app-no-drag"
      position="top-center"
      offset={16}
      mobileOffset={12}
      theme="system"
      duration={5000}
      visibleToasts={1}
      style={{ position: 'absolute', width: 'min(22rem, calc(100% - 2rem))', zIndex: 30 }}
      icons={{ error: <CircleAlert className="size-4 text-danger-700" aria-hidden /> }}
      toastOptions={{
        style: { width: '100%', borderRadius: '0.875rem', padding: '0.75rem 1rem', boxShadow: 'var(--shadow-soft)' },
      }}
    />
  )
}
