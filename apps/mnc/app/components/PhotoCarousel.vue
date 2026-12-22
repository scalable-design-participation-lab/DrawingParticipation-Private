<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { MediaDetail } from '../stores/types/store'

const props = withDefaults(defineProps<{
  images: string[]
  // Caption + credit per photo, matched by URL.
  details?: MediaDetail[]
  alt?: string
  height?: string
}>(), {
  details: () => [],
  alt: '',
  height: '220px',
})

const current = ref(0)

// URLs that failed to load (deleted object, revoked download token). They are
// dropped from the carousel so the "n / m" counter can never promise a slide
// the viewer cannot actually see (issue #42).
const broken = ref<Set<string>>(new Set())

// Reset to the first slide whenever the image set changes (new project opened).
watch(
  () => props.images,
  () => {
    current.value = 0
    broken.value = new Set()
  },
)

// De-duplicated, minus anything that 404s.
const slides = computed(() => {
  const list = Array.isArray(props.images) ? props.images : []
  return [...new Set(list)].filter(url => url && !broken.value.has(url))
})

const hasImages = computed(() => slides.value.length > 0)
const multiple = computed(() => slides.value.length > 1)
const detail = computed(() => props.details.find(d => d.url === slides.value[current.value]))

// Full-size view. A native modal <dialog> sits above every panel and handles
// Escape and focus on its own.
const lightbox = ref<HTMLDialogElement | null>(null)

function onImageError(url: string) {
  broken.value = new Set(broken.value).add(url)
  // The list just got shorter — keep the index inside it.
  if (current.value >= slides.value.length)
    current.value = 0
}

function next() {
  current.value = (current.value + 1) % slides.value.length
}
function prev() {
  current.value = (current.value - 1 + slides.value.length) % slides.value.length
}
</script>

<template>
  <figure>
  <div
    class="relative w-full overflow-hidden rounded-2xl bg-teal-50/60 dark:bg-white/5"
    :style="{ height }"
  >
    <template v-if="hasImages">
      <!-- object-contain: user photos are mostly portrait phone shots — cover
           was cropping away the subject. The container bg acts as letterbox. -->
      <img
        :src="slides[current]"
        :alt="alt"
        decoding="async"
        class="h-full w-full object-contain"
        @error="onImageError(slides[current])"
      />

      <!-- Prev / next controls (only when there is more than one photo) -->
      <template v-if="multiple">
        <button
          type="button"
          :aria-label="$t('photo.prevPhoto')"
          class="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60"
          @click.stop="prev"
        >
          <UIcon name="i-heroicons-chevron-left" class="h-5 w-5" />
        </button>
        <button
          type="button"
          :aria-label="$t('photo.nextPhoto')"
          class="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60"
          @click.stop="next"
        >
          <UIcon name="i-heroicons-chevron-right" class="h-5 w-5" />
        </button>

        <!-- Slide counter -->
        <div class="absolute left-2 top-2 rounded-full bg-black/50 px-2 py-0.5 text-xs font-medium text-white">
          {{ current + 1 }} / {{ slides.length }}
        </div>

        <!-- Dot indicators -->
        <div class="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
          <button
            v-for="(_, i) in slides"
            :key="i"
            type="button"
            :aria-label="$t('photo.goToPhoto', { n: i + 1 })"
            class="h-1.5 rounded-full transition-all"
            :class="i === current ? 'w-4 bg-white' : 'w-1.5 bg-white/60'"
            @click.stop="current = i"
          />
        </div>
      </template>

      <button
        type="button"
        :aria-label="$t('photo.expand')"
        :title="$t('photo.expand')"
        class="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white transition hover:bg-black/70"
        @click.stop="lightbox?.showModal()"
      >
        <UIcon name="i-heroicons-arrows-pointing-out" class="h-5 w-5" />
      </button>
    </template>

    <!-- Empty state: dashed placeholder that reads on both light and dark cards -->
    <div
      v-else
      class="flex h-full w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-teal-200 px-3 text-center dark:border-zinc-700"
    >
      <UIcon name="i-heroicons-photo" class="mb-1 h-8 w-8 text-teal-400 dark:text-teal-500" />
      <p class="text-sm font-medium text-gray-500 dark:text-gray-300">{{ $t('photo.noPhoto') }}</p>
      <p class="text-xs text-gray-400 dark:text-gray-500">{{ $t('photo.beFirst') }}</p>
    </div>
  </div>

  <MediaCaption :caption="detail?.caption" :credit="detail?.credit" class="mt-2 px-1" />

  <dialog
    ref="lightbox"
    class="m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-black/95 p-4 text-white open:flex"
    :aria-label="alt"
    @click.stop
    @keydown.left="multiple && prev()"
    @keydown.right="multiple && next()"
  >
    <div class="flex shrink-0 items-center justify-between pb-3 text-sm">
      <span>{{ multiple ? `${current + 1} / ${slides.length}` : '' }}</span>
      <button
        type="button"
        :aria-label="$t('photo.closeFull')"
        class="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/30"
        @click="lightbox?.close()"
      >
        <UIcon name="i-heroicons-x-mark" class="h-6 w-6" />
      </button>
    </div>
    <div class="relative min-h-0 flex-1" @click.self="lightbox?.close()">
      <img v-if="hasImages" :src="slides[current]" :alt="detail?.caption || alt" class="pointer-events-none h-full w-full object-contain">
      <template v-if="multiple">
        <button
          type="button"
          :aria-label="$t('photo.prevPhoto')"
          class="absolute left-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/80"
          @click="prev"
        >
          <UIcon name="i-heroicons-chevron-left" class="h-6 w-6" />
        </button>
        <button
          type="button"
          :aria-label="$t('photo.nextPhoto')"
          class="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 hover:bg-black/80"
          @click="next"
        >
          <UIcon name="i-heroicons-chevron-right" class="h-6 w-6" />
        </button>
      </template>
    </div>
    <MediaCaption :caption="detail?.caption" :credit="detail?.credit" class="mx-auto max-h-[25dvh] max-w-3xl shrink-0 overflow-y-auto pt-3 text-center" />
  </dialog>
  </figure>
</template>
