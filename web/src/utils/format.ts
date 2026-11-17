export function formatRupiah(value: number): string {
  if (!Number.isFinite(value)) {
    throw new TypeError('Nilai rupiah harus berupa angka yang valid')
  }

  const rounded = Math.round(value)
  const formatted = new Intl.NumberFormat('id-ID', {
    maximumFractionDigits: 0,
  }).format(rounded)
  return `Rp ${formatted}`
}

export function formatWita(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) {
    throw new TypeError('Waktu harus berupa tanggal yang valid')
  }

  const formatter = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Makassar',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
  const parts = formatter.formatToParts(date)
  const find = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value

  return `${find('day')} ${find('month')} ${find('year')}, ${find('hour')}:${find('minute')} WITA`
}
