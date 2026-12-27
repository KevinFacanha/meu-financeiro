import { regional } from '@/config/regional'

// Só o instante atual depende de fuso. Datas civis usam um calendário UTC sem conversão.
export function todayInSaoPaulo(now = new Date()) {
  const parts = new Intl.DateTimeFormat(regional.locale, {
    timeZone: regional.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const get = (type: string) => parts.find(part => part.type === type)!.value
  return [get('year'), get('month'), get('day')].join('-')
}

export function shiftDate(iso: string, days: number) {
  const date = new Date(iso)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function monday(iso: string) {
  return shiftDate(iso, -((new Date(iso).getUTCDay() + 6) % 7))
}

export function dateLabel(iso: string, options: Intl.DateTimeFormatOptions) {
  return new Date(iso).toLocaleDateString(regional.locale, { ...options, timeZone: 'UTC' }).replaceAll('.', '')
}

export function weekLabel(first: string) {
  const last = shiftDate(first, 6)
  if (first.slice(0, 4) !== last.slice(0, 4)) {
    return [first, last].map(day => dateLabel(day, { dateStyle: 'short' })).join(' a ')
  }
  const sameMonth = first.slice(0, 7) === last.slice(0, 7)
  return dateLabel(first, { day: '2-digit', month: sameMonth ? undefined : 'short' }) +
    ' a ' + dateLabel(last, { day: '2-digit', month: 'short', year: 'numeric' })
}

export function dayLabel(iso: string, today: string) {
  const name = iso === today ? 'Hoje' : iso === shiftDate(today, -1) ? 'Ontem'
    : dateLabel(iso, { weekday: 'long' })
  return name[0]!.toUpperCase() + name.slice(1) + ' · ' + dateLabel(iso, { day: '2-digit', month: 'short' })
}
