<script setup lang="ts">
/** Caption + credit lines for one image or video. Colors are inherited. */
defineProps<{
  caption?: string
  credit?: string
}>()
</script>

<template>
  <div v-if="caption || credit" class="text-xs leading-5">
    <p v-if="caption">{{ caption }}</p>
    <p v-if="credit" class="opacity-75">{{ $t('photo.credit', { credit }) }}</p>
  </div>
</template>
