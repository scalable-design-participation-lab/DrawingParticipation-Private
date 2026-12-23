<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { fromLonLat, toLonLat } from 'ol/proj'
import MobileHeader from './MobileHeader.vue'
import ContributeFileUpload from './ContributeFileUpload.vue'
import { PRIMARY_TAGS } from '../../stores/filter'
import { useLocalizedEntry } from '../../composables/useLocalizedEntry'
import { useIsMobile } from '../../composables/useIsMobile'
import { type CaseLink, WORD_LIMITS, cleanLinks, countWords, isBadLink } from '../../composables/caseForm'
import type { UploadItem } from '../../stores/types/contribution'

/**
 * Mobile "Share a Case" flow — a 5-step wizard plus a thank-you screen,
 * launched from the bottom-nav "+" button.
 *
 * A submission IS a map entry: on submit the parent persists it as a pending
 * `userSolutions` doc (title + theme + location + the research answers), drops
 * the author's pending pin, and it goes through the same moderator review queue
 * as a desktop-added entry. Personal contact info is stored separately, admin-
 * only. Step 1 (title + themes + one city, from a map tap or a place search) is
 * required; the rest is optional.
 */
const props = defineProps<{
  // A coordinate (EPSG:3857) captured when the user taps the map to drop a pin.
  // The parent feeds it back in after the location-picking interaction.
  pickedCoordinate?: [number, number] | null
  // Upload state of the submission just sent (the parent does the uploading).
  sending?: boolean
  progress?: number
  failedUploads?: string[]
}>()

const emit = defineEmits<{
  'close': []
  // Asks the parent to hide the flow and let the user tap the map.
  'pick-location': []
  // A place picked from the location search — the parent shows it as the pin.
  'set-location': [coordinate: [number, number]]
  'submit': [payload: ContributePayload]
}>()

interface ContributePayload {
  title: string
  // The first theme decides the pin's icon and color; the rest are extra tags.
  primaryTag: string
  secondaryTags: string[]
  location: string
  coordinate: [number, number] | null
  example: string
  why: string
  date: string
  connectInfo: boolean | null
  fullName: string
  email: string
  country: string
  city: string
  links: CaseLink[]
  mediaRights: boolean
  files: {
    media: UploadItem[]
    voiceExample: File[]
    voiceWhy: File[]
  }
}

const { isMobile } = useIsMobile()
const { locale } = useI18n()
const { tagLabel } = useLocalizedEntry()

const TOTAL_STEPS = 5
const step = ref(1)
const submitted = ref(false)

// After a pin drops, pause on a confirm screen (map + dropped pin + Next)
// before the title/theme form, so the user can check the placement first.
const confirmingPin = ref(false)

const emptyForm = () => ({
  title: '',
  themes: [] as string[],
  // Always "City, Country", and always set together with `coordinate`: it only
  // ever comes from a search result or a geocoded pin, never from free text.
  location: '',
  coordinate: null as [number, number] | null,
  example: '',
  why: '',
  date: '',
  connectInfo: null as boolean | null,
  fullName: '',
  email: '',
  country: '',
  city: '',
  links: [{ label: '', url: '' }] as CaseLink[],
  mediaRights: false,
})
const form = reactive(emptyForm())

// Theme options (pick existing ones or type to create a new one). The VALUE
// stays the English key — it is what gets stored on the entry and filtered on —
// while the label follows the UI language.
const themeOptions = computed(() =>
  [...new Set<string>([...PRIMARY_TAGS, ...form.themes])].map(value => ({ label: tagLabel(value), value })),
)
// USelectMenu adds a newly typed theme to the model as an object instead of a
// plain value — bring everything back to unique, trimmed strings.
function onThemesChange(selected: (string | { label?: string, value?: string })[]) {
  const names = selected.map(o => (typeof o === 'string' ? o : o.value ?? o.label ?? '').trim())
  form.themes = [...new Set(names.filter(Boolean))]
}

const thisYear = new Date().getFullYear()
const yearValid = computed(() =>
  !form.date || (/^[1-9]\d{3}$/.test(form.date) && Number(form.date) <= thisYear),
)

// Step 1 is the entry's required core: a title, a theme, and a located pin.
const step1Valid = computed(() =>
  form.title.trim().length > 0 && form.themes.length > 0 && !!form.coordinate && !!form.location && yearValid.value,
)

const exampleWords = computed(() => countWords(form.example))
const whyWords = computed(() => countWords(form.why))

// Whether the current step's answers allow moving on.
const canAdvance = computed(() => {
  switch (step.value) {
    // The pin-confirm screen's Next only dismisses it.
    case 1: return confirmingPin.value || step1Valid.value
    case 2: return exampleWords.value <= WORD_LIMITS.description
    case 3: return whyWords.value <= WORD_LIMITS.connection
    case 4: return (!files.media.length || form.mediaRights) && !form.links.some(isBadLink)
    default: return true
  }
})

const files = reactive({
  media: [] as UploadItem[],
  // Voice notes recorded in place of typing (steps 2 and 3).
  voiceExample: [] as File[],
  voiceWhy: [] as File[],
})

// Text in the location box. Only a picked result or a located pin becomes
// `form.location`; typed text alone never does.
const placeQuery = ref('')
const pinStatus = ref<'idle' | 'locating' | 'failed'>('idle')

function setPlace(location: string, coordinate: [number, number]) {
  form.location = location
  form.coordinate = coordinate
  placeQuery.value = location
}

// Reverse-geocode the dropped point into "City, Country" (OpenStreetMap
// Nominatim, no key). Remote places have no city: use the nearest named area.
async function resolvePlace(coord: [number, number]) {
  pinStatus.value = 'locating'
  let location = ''
  try {
    const [lon, lat] = toLonLat(coord)
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=10&addressdetails=1&accept-language=${locale.value || 'en'}`,
    )
    if (res.ok) {
      const a = (await res.json())?.address || {}
      const city = a.city || a.town || a.village || a.municipality || a.county || a.state
      if (city && a.country)
        location = [...new Set([city, a.country])].join(', ')
    }
  }
  catch {
    // Offline / rate-limited: the user can still search for the city by name.
  }
  // Another pin or a search pick replaced this one while the request ran.
  if (form.coordinate !== coord)
    return
  pinStatus.value = location ? 'idle' : 'failed'
  if (location)
    setPlace(location, coord)
}

// City search for the location field (Mapbox geocoding — the same account
// that serves the base map, and it allows search-as-you-type). Picking a result
// sets the entry's pin, so typing a place works without dropping one on the map.
interface PlaceResult { label: string, location: string, coordinate: [number, number] }
const placeResults = ref<PlaceResult[]>([])
const placeSearched = ref(false)
const placeOpen = ref(false)
const placeActive = ref(-1)
let placeTimer: ReturnType<typeof setTimeout> | undefined
let placeAbort: AbortController | undefined

const { mapboxToken } = useRuntimeConfig().public

async function searchPlaces(query: string) {
  placeAbort?.abort()
  placeAbort = new AbortController()
  try {
    // place + locality = cities, towns and villages; no countries or regions.
    const res = await fetch(
      `https://api.mapbox.com/search/geocode/v6/forward?q=${encodeURIComponent(query)}&autocomplete=true&limit=5&types=place,locality&language=${locale.value || 'en'}&access_token=${mapboxToken}`,
      { signal: placeAbort.signal },
    )
    if (!res.ok)
      return
    const features = (await res.json())?.features || []
    const seen = new Set<string>()
    placeResults.value = features.flatMap((f: any) => {
      const p = f.properties || {}
      const country = p.context?.country?.name
      const label = p.full_address || [p.name, p.place_formatted].filter(Boolean).join(', ')
      const [lon, lat] = f.geometry?.coordinates || []
      if (!p.name || !country || seen.has(label) || typeof lon !== 'number' || typeof lat !== 'number')
        return []
      seen.add(label)
      return [{
        label,
        // City-states ("Singapore") share one name for both.
        location: [...new Set([p.name, country])].join(', '),
        coordinate: fromLonLat([lon, lat]) as [number, number],
      }]
    })
    placeSearched.value = true
    placeActive.value = -1
  }
  catch {
    // Aborted by a newer query, offline, or rate-limited — the pin drop still works.
  }
}

// Only real typing searches, debounced so each keystroke isn't a request.
function onLocationInput(value: string) {
  clearTimeout(placeTimer)
  const query = value.trim()
  if (query.length < 3) {
    placeAbort?.abort()
    placeResults.value = []
    placeSearched.value = false
    return
  }
  placeOpen.value = true
  placeTimer = setTimeout(() => searchPlaces(query), 300)
}

// Leaving the box without picking: go back to the confirmed place, if any.
function onLocationBlur() {
  placeOpen.value = false
  if (form.location)
    placeQuery.value = form.location
}

function selectPlace(place: PlaceResult) {
  setPlace(place.location, place.coordinate)
  pinStatus.value = 'idle'
  placeOpen.value = false
  placeResults.value = []
  placeSearched.value = false
  emit('set-location', place.coordinate)
}

function onLocationKeydown(e: KeyboardEvent) {
  if (!placeOpen.value || !placeResults.value.length)
    return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    placeActive.value = (placeActive.value + 1) % placeResults.value.length
  }
  else if (e.key === 'ArrowUp') {
    e.preventDefault()
    placeActive.value = (placeActive.value - 1 + placeResults.value.length) % placeResults.value.length
  }
  else if (e.key === 'Enter' && placeActive.value >= 0) {
    e.preventDefault()
    selectPlace(placeResults.value[placeActive.value]!)
  }
  else if (e.key === 'Escape') {
    placeOpen.value = false
  }
}

// When the parent hands back a map-tapped coordinate, store it + resolve a place.
// immediate: desktop opens the wizard already seeded with a tapped coordinate.
// A place picked from the search comes back through here too — it's already
// set and labeled, so it skips the reverse lookup and the confirm screen.
watch(() => props.pickedCoordinate, (coord) => {
  if (coord && !(coord[0] === form.coordinate?.[0] && coord[1] === form.coordinate?.[1])) {
    setPlace('', coord)
    // Read it back: resolvePlace compares against the form's own reference.
    resolvePlace(form.coordinate!)
    confirmingPin.value = true
  }
}, { immediate: true })

// On step 1 the map shows through, so the backdrop is transparent + click-through.
const isMapStep = computed(() => step.value === 1 && !submitted.value)

// On the mobile map step the floating groups (progress+title, the step-1 form)
// sit over the live map, so they need an opaque card backing to stay readable.
// Desktop always renders inside a solid modal, so it never needs this.
const mapCard = computed(() => isMobile.value && isMapStep.value)

function next() {
  if (!canAdvance.value)
    return
  // The pin-confirm screen's Next just dismisses it — it doesn't advance the
  // step, since the title/theme form underneath still needs filling in.
  if (step.value === 1 && confirmingPin.value) {
    confirmingPin.value = false
    return
  }
  if (step.value < TOTAL_STEPS)
    step.value += 1
}

function back() {
  if (step.value > 1)
    step.value -= 1
}

function submit() {
  // Prefer a curated theme as the primary one: it carries the pin's icon.
  const primaryTag = form.themes.find(t => (PRIMARY_TAGS as readonly string[]).includes(t)) ?? form.themes[0]!
  emit('submit', {
    title: form.title,
    primaryTag,
    secondaryTags: form.themes.filter(t => t !== primaryTag),
    location: form.location,
    coordinate: form.coordinate,
    example: form.example,
    why: form.why,
    date: form.date,
    connectInfo: form.connectInfo,
    fullName: form.fullName,
    email: form.email,
    country: form.country,
    city: form.city,
    links: cleanLinks(form.links),
    mediaRights: form.mediaRights,
    files: {
      media: [...files.media],
      voiceExample: [...files.voiceExample],
      voiceWhy: [...files.voiceWhy],
    },
  })
  submitted.value = true
}

function reset() {
  step.value = 1
  submitted.value = false
  placeQuery.value = ''
  placeSearched.value = false
  placeResults.value = []
  pinStatus.value = 'idle'
  confirmingPin.value = false
  Object.assign(form, emptyForm())
  files.media = []
  files.voiceExample = []
  files.voiceWhy = []
}

</script>

<template>
  <div
    class="fixed inset-0 z-40"
    :class="isMobile
      ? (isMapStep ? 'flex flex-col pointer-events-none bg-transparent' : 'flex flex-col bg-white')
      : 'flex items-center justify-center bg-black/50 p-4'"
  >
    <!-- Full-screen on mobile; a centered, bounded card on desktop. -->
    <div
      :class="isMobile
        ? 'relative flex w-full flex-1 flex-col'
        : 'pointer-events-auto relative flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-zinc-900'"
    >
      <MobileHeader v-if="isMobile" :title-link="false" />

      <!-- Close button. Solid white circle so it stays visible over the map on
           step 1. On mobile it sits below the header row (whose language + map
           toggle own the top-right corner) and above it in the stacking order. -->
      <UButton
        v-if="!mapCard"
        icon="i-heroicons-x-mark"
        color="gray"
        variant="solid"
        size="sm"
        class="pointer-events-auto absolute z-30 bg-white text-gray-700 shadow-md hover:bg-gray-100 dark:bg-zinc-800 dark:text-gray-200 dark:hover:bg-zinc-700"
        :class="isMobile ? 'right-6 top-24' : 'right-4 top-4'"
        :ui="{ rounded: 'rounded-full' }"
        :aria-label="$t('contribute.close')"
        @click="emit('close')"
      />

    <!-- ============================== Thank-you ============================== -->
    <div
      v-if="submitted"
      class="pointer-events-auto flex flex-1 flex-col items-center justify-center px-8 py-12 text-center md:py-16"
    >
      <h2 class="text-3xl font-extrabold text-[#F26D6D]">
        {{ $t('contribute.title') }}
      </h2>
      <h3 class="mt-4 text-xl font-bold text-[#FB6D6D]">
        {{ $t('contribute.thankYou') }}
      </h3>
      <!-- The case is only saved once its files are up, so say so until then. -->
      <div v-if="sending" class="mt-6 w-full max-w-xs space-y-2" role="status">
        <UProgress :value="progress" color="red" />
        <p class="text-sm text-[#A84A4A]">
          {{ $t('contribute.uploading', { percent: progress ?? 0 }) }}
        </p>
        <p class="text-sm font-semibold text-[#A84A4A]">
          {{ $t('contribute.keepOpen') }}
        </p>
      </div>
      <template v-else>
        <p class="mt-6 max-w-xs text-sm text-[#A84A4A]">
          {{ $t('contribute.received') }}
        </p>
        <p class="mt-2 max-w-xs text-sm text-[#A84A4A]">
          {{ $t('contribute.inTouch') }}
        </p>
      </template>
      <p v-if="failedUploads?.length" class="mt-4 max-w-xs break-words text-sm font-semibold text-red-600" role="alert">
        {{ $t('contribute.uploadFailed', { files: failedUploads.join(', ') }) }}
      </p>
      <UButton
        v-if="!sending"
        class="mt-10 rounded-full px-6"
        :style="{ backgroundColor: '#C0392B', color: '#ffffff' }"
        @click="reset"
      >
        {{ $t('contribute.anotherStory') }}
      </UButton>
    </div>

    <!-- =============================== Steps =============================== -->
    <template v-else>
      <!-- Progress + title. On the mobile map step this floats over the live
           map, so it gets an opaque card backing to stay legible. -->
      <div
        class="pointer-events-auto mt-20 md:mt-8"
        :class="mapCard ? 'mx-4 rounded-2xl bg-white px-6 py-4 shadow-lg dark:bg-zinc-900' : ''"
      >
        <div class="flex justify-center gap-1.5 px-8">
          <span
            v-for="i in TOTAL_STEPS"
            :key="i"
            class="h-1.5 w-8 rounded-full transition-colors"
            :class="i <= step ? 'bg-[#FB6D6D]' : 'bg-[#F8C9C9]'"
          />
        </div>

        <h2 class="mt-4 text-center text-2xl font-extrabold text-[#F26D6D]">
          {{ $t('contribute.title') }}
        </h2>
      </div>

      <div class="mx-auto w-full max-w-2xl flex-1 overflow-y-auto px-6 pb-32 pt-4 md:pb-6">
        <!-- Step 1a: confirm the just-dropped pin before the form, so the
             user can check the placement (the live map + pin show through
             behind this card on mobile) before typing anything. -->
        <div
          v-if="step === 1 && confirmingPin"
          class="pointer-events-auto flex flex-col space-y-4"
          :class="mapCard ? 'rounded-2xl bg-white p-5 shadow-lg dark:bg-zinc-900' : ''"
        >
          <p class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step1.confirmPinPrompt') }}
          </p>
          <p v-if="form.location" class="flex items-center gap-1 text-xs text-emerald-600">
            <UIcon name="i-heroicons-map-pin" class="h-4 w-4" />
            {{ $t('contribute.step1.pinDropped', { coord: form.location }) }}
          </p>
          <p v-else-if="pinStatus === 'locating'" class="text-xs text-gray-500">
            {{ $t('contribute.step1.locating') }}
          </p>
          <p v-else-if="pinStatus === 'failed'" class="text-xs text-red-500">
            {{ $t('contribute.step1.noCity') }}
          </p>
          <button
            type="button"
            class="self-start text-sm font-medium text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            @click="emit('pick-location')"
          >
            {{ $t('contribute.step1.movePin') }}
          </button>
        </div>

        <!-- Step 1b: the entry's required core — title, theme, location + pin -->
        <div
          v-else-if="step === 1"
          class="pointer-events-auto flex flex-col space-y-4"
          :class="mapCard ? 'rounded-2xl bg-white p-5 shadow-lg dark:bg-zinc-900' : ''"
        >
          <label for="contribute-title" class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step1.prompt') }}
          </label>
          <UInput
            id="contribute-title"
            v-model="form.title"
            :placeholder="$t('add.titlePlaceholder')"
            :ui="{ rounded: 'rounded-full' }"
          />
          <div class="space-y-1">
            <p class="text-xs font-medium text-gray-500">
              {{ $t('contribute.step1.themesLabel') }}
            </p>
            <USelectMenu
              :model-value="form.themes"
              :options="themeOptions"
              value-attribute="value"
              option-attribute="label"
              multiple
              searchable
              creatable
              @update:model-value="onThemesChange"
            >
              <template #label>
                <span v-if="form.themes.length" class="flex flex-wrap gap-1">
                  <span
                    v-for="theme in form.themes"
                    :key="theme"
                    class="rounded-full bg-[#FCEAEA] px-2 py-0.5 text-xs text-gray-700"
                  >{{ tagLabel(theme) }}</span>
                </span>
                <span v-else class="truncate text-gray-400">{{ $t('add.themePlaceholder') }}</span>
              </template>
            </USelectMenu>
          </div>
          <!-- Location: search for a city, or drop a pin below. -->
          <div class="relative space-y-1">
            <label for="contribute-location" class="text-xs font-medium text-gray-500">
              {{ $t('contribute.step1.locationLabel') }}
            </label>
            <UInput
              id="contribute-location"
              v-model="placeQuery"
              :placeholder="$t('contribute.step1.placeholder')"
              :ui="{ rounded: 'rounded-full' }"
              autocomplete="off"
              role="combobox"
              aria-autocomplete="list"
              :aria-expanded="placeOpen && placeSearched"
              @update:model-value="onLocationInput"
              @keydown="onLocationKeydown"
              @focus="placeOpen = true"
              @blur="onLocationBlur"
            />
            <ul
              v-if="placeOpen && placeSearched"
              class="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-gray-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
              role="listbox"
            >
              <li
                v-for="(place, i) in placeResults"
                :key="place.label"
                role="option"
                :aria-selected="i === placeActive"
                class="flex cursor-pointer items-center gap-2 px-4 py-2 text-sm text-gray-700 dark:text-gray-200"
                :class="i === placeActive ? 'bg-gray-100 dark:bg-zinc-700' : 'hover:bg-gray-50 dark:hover:bg-zinc-700'"
                @mousedown.prevent="selectPlace(place)"
              >
                <UIcon name="i-heroicons-map-pin" class="h-4 w-4 shrink-0 text-gray-400" />
                <span class="truncate">{{ place.label }}</span>
              </li>
              <li v-if="!placeResults.length" class="px-4 py-2 text-sm text-gray-500">
                {{ $t('contribute.step1.noResults') }}
              </li>
            </ul>
          </div>
          <button
            type="button"
            class="self-start text-sm font-medium text-gray-500 underline hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            @click="emit('pick-location')"
          >
            {{ $t('contribute.step1.dropPin') }}
          </button>
          <p v-if="form.location" class="flex items-center gap-1 text-xs text-emerald-600">
            <UIcon name="i-heroicons-map-pin" class="h-4 w-4" />
            {{ $t('contribute.step1.pinDropped', { coord: form.location }) }}
          </p>
          <p v-else-if="pinStatus === 'locating'" class="text-xs text-gray-500">
            {{ $t('contribute.step1.locating') }}
          </p>
          <p v-else-if="pinStatus === 'failed'" class="text-xs text-red-500">
            {{ $t('contribute.step1.noCity') }}
          </p>
          <p v-else-if="placeQuery.trim() && !placeOpen" class="text-xs text-red-500">
            {{ $t('contribute.step1.pickCity') }}
          </p>
          <div class="space-y-1">
            <label for="contribute-date" class="text-xs font-medium text-gray-500">
              {{ $t('contribute.step1.dateLabel') }}
            </label>
            <UInput
              id="contribute-date"
              v-model.trim="form.date"
              inputmode="numeric"
              maxlength="4"
              :placeholder="$t('contribute.step1.yearPlaceholder')"
              :ui="{ rounded: 'rounded-full' }"
            />
            <p v-if="!yearValid" class="text-xs text-red-500">
              {{ $t('contribute.step1.yearInvalid', { max: thisYear }) }}
            </p>
          </div>
        </div>

        <!-- Step 2: Describe an example -->
        <div v-else-if="step === 2" class="space-y-4">
          <p class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step2.prompt') }}
            <span class="mt-0.5 block text-xs font-normal text-gray-500">{{ $t('contribute.voiceHint') }}</span>
          </p>
          <UTextarea
            v-model="form.example"
            :rows="8"
            :placeholder="$t('contribute.step2.placeholder')"
            :ui="{ rounded: 'rounded-2xl' }"
            class="contribute-textarea"
          />
          <p class="text-right text-xs" :class="canAdvance ? 'text-gray-500' : 'font-semibold text-red-600'">
            <template v-if="!canAdvance">{{ $t('contribute.tooLong', { max: WORD_LIMITS.description }) }}</template>
            {{ $t('contribute.wordCount', { n: exampleWords, max: WORD_LIMITS.description }) }}
          </p>
          <ContributeVoiceRecorder v-model="files.voiceExample" />
        </div>

        <!-- Step 3: Why is this a good example -->
        <div v-else-if="step === 3" class="space-y-4">
          <p class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step3.prompt') }}
            <span class="mt-0.5 block text-xs font-normal text-gray-500">{{ $t('contribute.voiceHint') }}</span>
          </p>
          <UTextarea
            v-model="form.why"
            :rows="5"
            :placeholder="$t('contribute.step3.placeholder')"
            :ui="{ rounded: 'rounded-2xl' }"
            class="contribute-textarea"
          />
          <p class="text-right text-xs" :class="canAdvance ? 'text-gray-500' : 'font-semibold text-red-600'">
            <template v-if="!canAdvance">{{ $t('contribute.tooLong', { max: WORD_LIMITS.connection }) }}</template>
            {{ $t('contribute.wordCount', { n: whyWords, max: WORD_LIMITS.connection }) }}
          </p>
          <ContributeVoiceRecorder v-model="files.voiceWhy" />
        </div>

        <!-- Step 4: Illustrative media + sources -->
        <div v-else-if="step === 4" class="space-y-4">
          <p class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step4.prompt') }}
          </p>
          <ContributeFileUpload v-model="files.media" />
          <label v-if="files.media.length" class="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-200">
            <input v-model="form.mediaRights" type="checkbox" class="mt-0.5 h-4 w-4 shrink-0 accent-[#FB6D6D]">
            {{ $t('contribute.step4.rights') }}
          </label>
          <div class="space-y-2 pt-2">
            <p class="text-sm font-semibold text-[#F26D6D]">
              {{ $t('sources.title') }}
              <span class="mt-0.5 block text-xs font-normal text-gray-500">{{ $t('sources.hint') }}</span>
            </p>
            <LinkFields v-model="form.links" />
          </div>
        </div>

        <!-- Step 5: Personal information -->
        <div v-else-if="step === 5" class="space-y-4">
          <p class="text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step5.prompt') }}
          </p>
          <div class="space-y-2">
            <label class="flex items-center gap-2 text-sm text-gray-700">
              <input
                v-model="form.connectInfo"
                type="radio"
                :value="true"
                class="accent-[#FB6D6D]"
              >
              {{ $t('contribute.step5.yes') }}
            </label>
            <label class="flex items-center gap-2 text-sm text-gray-700">
              <input
                v-model="form.connectInfo"
                type="radio"
                :value="false"
                class="accent-[#FB6D6D]"
              >
              {{ $t('contribute.step5.no') }}
            </label>
          </div>

          <p class="pt-2 text-sm font-semibold text-[#F26D6D]">
            {{ $t('contribute.step5.ifYes') }}
          </p>
          <div class="space-y-3">
            <div class="flex items-center gap-3">
              <label class="w-28 flex-shrink-0 text-sm text-[#F26D6D]">{{ $t('contribute.step5.fullName') }}</label>
              <UInput v-model="form.fullName" class="flex-1" :ui="{ rounded: 'rounded-full' }" />
            </div>
            <div class="flex items-center gap-3">
              <label class="w-28 flex-shrink-0 text-sm text-[#F26D6D]">{{ $t('contribute.step5.email') }}</label>
              <UInput v-model="form.email" type="email" class="flex-1" :ui="{ rounded: 'rounded-full' }" />
            </div>
            <div class="flex items-center gap-3">
              <label class="w-28 flex-shrink-0 text-sm text-[#F26D6D]">{{ $t('contribute.step5.country') }}</label>
              <UInput v-model="form.country" class="flex-1" :ui="{ rounded: 'rounded-full' }" />
            </div>
            <div class="flex items-center gap-3">
              <label class="w-28 flex-shrink-0 text-sm text-[#F26D6D]">{{ $t('contribute.step5.city') }}</label>
              <UInput v-model="form.city" class="flex-1" :ui="{ rounded: 'rounded-full' }" />
            </div>
          </div>

          <p class="pt-1 text-xs leading-snug text-gray-500">
            {{ $t('contribute.step5.privacy') }}
          </p>
        </div>
      </div>

      <!-- Footer nav: Back / Next|Submit. Above the bottom nav on mobile;
           an in-card footer on desktop. -->
      <div
        class="pointer-events-auto flex items-center justify-center gap-6"
        :class="isMobile ? 'absolute inset-x-0 bottom-24 safe-bottom' : 'shrink-0 border-t border-gray-100 py-4 dark:border-zinc-800'"
      >
        <button
          v-if="step > 1"
          type="button"
          class="text-sm font-semibold text-[#F26D6D]"
          @click="back"
        >
          {{ $t('contribute.back') }}
        </button>
        <!-- Step 1 has no Back, so the close action takes the Back slot here
             (the top-corner X is hidden on the mobile map step). A white pill
             backdrop keeps it readable where it floats over the map. -->
        <button
          v-else-if="mapCard"
          type="button"
          class="rounded-full bg-white px-6 py-2 text-sm font-semibold text-[#F26D6D] shadow-md hover:bg-gray-100 dark:bg-zinc-800 dark:hover:bg-zinc-700"
          @click="emit('close')"
        >
          {{ $t('contribute.close') }}
        </button>
        <UButton
          v-if="step < TOTAL_STEPS"
          class="rounded-full px-6"
          :style="{ backgroundColor: '#C0392B', color: '#ffffff' }"
          :disabled="!canAdvance"
          @click="next"
        >
          {{ $t('contribute.next') }}
        </UButton>
        <UButton
          v-else
          class="rounded-full px-6"
          :style="{ backgroundColor: '#C0392B', color: '#ffffff' }"
          @click="submit"
        >
          {{ $t('contribute.submit') }}
        </UButton>
      </div>
    </template>
    </div>
  </div>
</template>

<style scoped>
.contribute-textarea :deep(textarea) {
  background-color: #fceaea;
  border-color: #f5b5b5;
}
</style>
