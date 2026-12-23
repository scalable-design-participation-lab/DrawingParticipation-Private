<script setup lang="ts">
import type { Contribution } from '../stores/types/contribution'

/**
 * Media and source links of one community contribution. Shared by the desktop
 * and mobile entry panels and the moderation queue. Text colors are inherited.
 */
defineProps<{ contribution: Contribution }>()
</script>

<template>
  <div v-if="contribution.media.length || contribution.links?.length" class="space-y-2">
    <div
      v-if="contribution.media.length"
      class="grid grid-cols-[repeat(auto-fill,minmax(8rem,1fr))] gap-2"
    >
      <template v-for="(media, i) in contribution.media" :key="i">
        <audio v-if="media.kind === 'audio'" :src="media.url" controls class="col-span-full h-10 w-full" />
        <figure v-else :class="{ 'col-span-full': media.kind === 'video' }">
          <video
            v-if="media.kind === 'video'"
            :src="media.url"
            controls
            playsinline
            preload="metadata"
            class="max-h-64 w-full rounded-lg bg-black"
          />
          <a
            v-else
            :href="media.url"
            target="_blank"
            rel="noopener noreferrer"
            class="block overflow-hidden rounded-lg bg-teal-50 dark:bg-teal-950/30"
          >
            <img
              :src="media.url"
              :alt="media.caption || media.name"
              loading="lazy"
              decoding="async"
              class="h-28 w-full object-cover"
            >
          </a>
          <MediaCaption :caption="media.caption" :credit="media.credit" class="mt-1" />
        </figure>
      </template>
    </div>
    <ul v-if="contribution.links?.length" class="space-y-1 text-xs">
      <li v-for="(link, i) in contribution.links" :key="i" class="flex items-start gap-1.5">
        <UIcon name="i-heroicons-link" class="mt-0.5 h-3 w-3 shrink-0" />
        <a :href="link.url" target="_blank" rel="noopener noreferrer" class="min-w-0 break-words underline">{{ link.label }}</a>
      </li>
    </ul>
  </div>
</template>
