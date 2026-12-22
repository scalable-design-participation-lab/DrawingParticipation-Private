import { describe, expect, it } from 'vitest'
import { cleanLinks, countWords, isBadLink, maxUploadMb, normalizeUrl } from '../../../composables/caseForm'
import captions from '../../../../content/mncCaptions.json'
import photos from '../../../../content/mncPhotos.json'

describe('caseForm helpers', () => {
  it('counts words', () => {
    expect(countWords('')).toBe(0)
    expect(countWords('  one\ntwo   three ')).toBe(3)
  })

  it('accepts only http(s) links and adds a missing scheme', () => {
    expect(normalizeUrl('www.bbc.com/news')).toBe('https://www.bbc.com/news')
    expect(normalizeUrl('http://example.org')).toBe('http://example.org/')
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'not a link', 'word', '', null, 42])
      expect(normalizeUrl(bad)).toBeNull()
  })

  it('drops unusable links and labels unlabeled ones by host', () => {
    expect(cleanLinks([
      { label: '', url: 'https://www.who.int/x' },
      { label: 'Bad', url: 'javascript:alert(1)' },
      { label: ' A ', url: 'a.org' },
      null,
    ])).toEqual([
      { label: 'who.int', url: 'https://www.who.int/x' },
      { label: 'A', url: 'https://a.org/' },
    ])
    expect(cleanLinks(undefined)).toEqual([])
  })

  it('flags half-filled rows but not empty ones', () => {
    expect(isBadLink({ label: '', url: ' ' })).toBe(false)
    expect(isBadLink({ label: 'An article', url: '' })).toBe(true)
    expect(isBadLink({ label: '', url: 'a.org' })).toBe(false)
  })

  it('allows larger videos', () => {
    expect(maxUploadMb('video/mp4')).toBe(100)
    expect(maxUploadMb('image/png')).toBe(10)
  })
})

describe('catalog captions', () => {
  it('has exactly one caption per photo', () => {
    for (const [id, list] of Object.entries(photos as Record<string, string[]>))
      expect((captions as Record<string, unknown[]>)[id], id).toHaveLength(list.length)
  })
})
