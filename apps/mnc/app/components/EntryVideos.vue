<script setup lang="ts">
import { computed } from 'vue'
import type { MediaDetail } from '../stores/types/store'

/** Videos uploaded with an entry, each with its own caption and credit. */
const props = defineProps<{
  videos: string[]
  details?: MediaDetail[]
}>()

const items = computed(() => props.videos.map(url => ({
  ...props.details?.find(d => d.url === url),
  url,
})))
</script>

<template>
  <div class="space-y-3">
    <figure v-for="item in items" :key="item.url">
      <video :src="item.url" controls playsinline preload="metadata" class="max-h-80 w-full rounded-2xl bg-black" />
      <MediaCaption :caption="item.caption" :credit="item.credit" class="mt-2" />
    </figure>
  </div>
</template>
