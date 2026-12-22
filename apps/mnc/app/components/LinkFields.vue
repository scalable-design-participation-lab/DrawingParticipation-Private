<script setup lang="ts">
import { type CaseLink, isBadLink } from '../composables/caseForm'

/** Editable list of source links (articles, videos, other references). */
const props = defineProps<{ modelValue: CaseLink[] }>()
const emit = defineEmits<{ 'update:modelValue': [links: CaseLink[]] }>()

function update(index: number, patch: Partial<CaseLink>) {
  emit('update:modelValue', props.modelValue.map((l, i) => i === index ? { ...l, ...patch } : l))
}
function add() {
  emit('update:modelValue', [...props.modelValue, { label: '', url: '' }])
}
function remove(index: number) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index))
}
</script>

<template>
  <div class="space-y-3">
    <div v-for="(link, i) in modelValue" :key="i" class="flex items-start gap-1">
      <div class="min-w-0 flex-1 space-y-1">
        <UInput
          :model-value="link.url"
          type="url"
          inputmode="url"
          :placeholder="$t('sources.url')"
          :aria-label="$t('sources.url')"
          @update:model-value="update(i, { url: $event })"
        />
        <UInput
          :model-value="link.label"
          :placeholder="$t('sources.label')"
          :aria-label="$t('sources.label')"
          @update:model-value="update(i, { label: $event })"
        />
        <p v-if="isBadLink(link)" class="text-xs text-red-500">
          {{ $t('sources.invalid') }}
        </p>
      </div>
      <UButton
        icon="i-heroicons-x-mark"
        color="gray"
        variant="ghost"
        size="xs"
        :ui="{ rounded: 'rounded-full' }"
        :aria-label="$t('sources.remove')"
        @click="remove(i)"
      />
    </div>
    <!-- 10 is the cap in firestore.rules. -->
    <UButton
      v-if="modelValue.length < 10"
      icon="i-heroicons-plus"
      color="gray"
      variant="soft"
      size="xs"
      class="rounded-full"
      @click="add"
    >
      {{ $t('sources.add') }}
    </UButton>
  </div>
</template>
