import { useEffect, useState } from 'react'
import { readWeek, type BillScope } from '@/services/supabase/ledger'
import type { WeeklyView } from './weekly-view'

export function useWeek(user: string, first: string, billScope: BillScope) {
  const [version, setVersion] = useState(0)
  const key = [user, first, version, billScope].join('/')
  const [snapshot, setSnapshot] = useState<{
    key: string; data?: Awaited<ReturnType<typeof readWeek>>
  }>()
  const refresh = () => setVersion(previous => previous + 1)
  useEffect(() => {
    const controller = new AbortController()
    readWeek(user, first, controller.signal, billScope).then(data => {
      if (!controller.signal.aborted) setSnapshot({ key, data })
    }).catch(() => {
      if (!controller.signal.aborted) setSnapshot({ key })
    })
    return () => controller.abort()
  }, [key, user, first, billScope])
  const current = snapshot?.key === key ? snapshot : undefined
  const view: WeeklyView = !current ? { status: 'loading' } : current.data
    ? { status: 'ready', movements: current.data.movements, bills: current.data.bills }
    : { status: 'error', retry: refresh }
  return { view, categories: current?.data?.categories ?? [], refresh }
}
