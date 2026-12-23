import type { Feature } from '@base/stores/types/store'
import type { string } from 'yup'

/**
 * A reference link displayed in the "Learn More" section of an MNC feature.
 */
export interface Link {
  label: string
  url?: string
}

/** Caption + credit of one image or video, matched to it by URL. */
export interface MediaDetail {
  url: string
  caption?: string
  credit?: string
}

/**
 * Properties class for storing additional metadata about MNC features
 */
export class Properties {
  location?: string
  date?: string
  shortDesc?: string
  description?: string
  mncConnection?: string
  mediaDetails?: MediaDetail[]
  links?: Link[]
  primaryTag?: string
  secondaryTags?: string[]
  string_id?: string
  // Structured citations (label + real URL), sourced from mncLinks.csv so the
  // detail view can render clickable "Learn More" links.
  linkList?: { label: string, url: string }[]
  // All photo paths under /Solution_Photos/<string_id>/ for the gallery carousel.
  photos?: string[]
  // Voice-note URLs recorded in the contribute wizard. Kept separate from
  // photos so image consumers never receive an audio URL. Assigned after
  // construction.
  audio?: string[]
  // Video URLs, separate from photos for the same reason.
  videos?: string[]
  // Per-locale translations of the text fields, written once at entry creation
  // (Cloud Function / backfill script) — display falls back to the original
  // text when a locale or field is missing. Assigned after construction.
  i18n?: Record<string, Partial<Record<'title' | 'shortDesc' | 'description' | 'mncConnection' | 'location', string>>>
  // Set on user-submitted pins awaiting moderator approval (admins only ever see
  // these) so the map can mark them as pending. Assigned after construction.
  pending?: boolean

  constructor(
    location?: string,
    date?: string,
    shortDesc?: string,
    description?: string,
    mncConnection?: string,
    mediaDetails?: MediaDetail[],
    links?: Link[],
    primaryTag?: string,
    secondaryTags?: string[],
    string_id?: string,
    linkList?: { label: string, url: string }[],
    photos?: string[]
  ) {
    this.location = location
    this.date = date
    this.shortDesc = shortDesc
    this.description = description
    this.mncConnection = mncConnection
    this.mediaDetails = mediaDetails
    this.links = links
    this.primaryTag = primaryTag
    this.secondaryTags = secondaryTags
    this.string_id = string_id
    this.linkList = linkList
    this.photos = photos
  }
}
