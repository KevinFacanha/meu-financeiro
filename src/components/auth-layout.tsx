import type { ReactNode } from 'react'
import { Outlet } from 'react-router'
import { Card, CardContent } from '@/components/ui/card'
import { Brand, Engraving } from './brand'

export function AuthLayout({ children }: { children?: ReactNode }) {
  return (
    <main className="auth-layout">
      <Card className="auth-card">
        <CardContent className="grid min-w-0 gap-7">
          <div className="auth-brand"><Brand /><Engraving /></div>
          {children ?? <Outlet />}
        </CardContent>
      </Card>
    </main>
  )
}
