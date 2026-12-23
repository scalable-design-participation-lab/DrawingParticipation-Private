/** Word limits for the long-text answers of the "Share a Case" form. */
export const WORD_LIMITS = { description: 500, connection: 200 } as const

export function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length
}

/** A source row as typed; `label` is optional and falls back to the host. */
export interface CaseLink {
  label: string
  url: string
}

/**
 * Returns a safe absolute http(s) URL, or null when the text is not one.
 * Contributed links are rendered as `href`s, so anything else (`javascript:`,
 * `data:`…) must never get through — neither on write nor on read.
 */
export function normalizeUrl(raw: unknown): string | null {
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (!text)
    return null
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`)
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url.href : null
  }
  catch {
    return null
  }
}

/** A row the user has to fix: something was typed, but the address is unusable. */
export function isBadLink(link: CaseLink): boolean {
  return !!(link.url.trim() || link.label.trim()) && !normalizeUrl(link.url)
}

/** Keeps only usable links and gives every one a label. */
export function cleanLinks(links: unknown): CaseLink[] {
  if (!Array.isArray(links))
    return []
  return links.flatMap((link) => {
    const url = normalizeUrl(link?.url)
    if (!url)
      return []
    const label = typeof link.label === 'string' ? link.label.trim() : ''
    return [{ url, label: label || new URL(url).hostname.replace(/^www\./, '') }]
  })
}

/** Upload cap in MB. Must match the sizes enforced in storage.rules. */
export function maxUploadMb(contentType: string): number {
  return contentType.startsWith('video/') ? 100 : 10
}
