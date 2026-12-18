import { API_ORIGIN_META } from './constants.ts'

export function apiUrl(path: string): string {
  const meta = document.querySelector<HTMLMetaElement>(`meta[name="${API_ORIGIN_META}"]`)
  const origin = meta?.content.trim().replace(/\/+$/, '') ?? ''
  return `${origin}${path}`
}
