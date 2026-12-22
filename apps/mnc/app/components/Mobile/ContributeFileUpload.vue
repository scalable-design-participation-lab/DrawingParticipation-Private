<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { maxUploadMb } from '../../composables/caseForm'
import type { UploadItem } from '../../stores/types/contribution'

/**
 * File dropzone of the "Share a Case" wizard. Collects the picked files, with a
 * caption and a credit for each image/video, into a v-model array. Nothing is
 * uploaded here — the parent does that on submit.
 */
const props = defineProps<{ modelValue: UploadItem[] }>()
const emit = defineEmits<{
  'update:modelValue': [items: UploadItem[]]
}>()

const { t } = useI18n()

// The media types storage.rules accepts.
const ACCEPT = ['image/', 'video/', 'audio/']

const inputEl = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)
const error = ref('')

function isAllowed(file: File): boolean {
  if (!ACCEPT.some(type => file.type.startsWith(type))) {
    error.value = t('fileUpload.unsupported', { name: file.name })
    return false
  }
  const max = maxUploadMb(file.type)
  // storage.rules requires strictly less than the cap.
  if (file.size >= max * 1024 * 1024) {
    error.value = t('fileUpload.tooLarge', { name: file.name, max })
    return false
  }
  return true
}

function addFiles(fileList: FileList | null) {
  if (!fileList || fileList.length === 0)
    return
  error.value = ''
  const accepted = Array.from(fileList).filter(isAllowed).map(file => ({ file, caption: '', credit: '' }))
  if (accepted.length)
    emit('update:modelValue', [...props.modelValue, ...accepted])
}

function onSelect(event: Event) {
  const target = event.target as HTMLInputElement
  addFiles(target.files)
  // Allow re-selecting the same file later.
  target.value = ''
}

function onDrop(event: DragEvent) {
  isDragging.value = false
  addFiles(event.dataTransfer?.files ?? null)
}

function updateItem(index: number, patch: Partial<UploadItem>) {
  emit('update:modelValue', props.modelValue.map((item, i) => i === index ? { ...item, ...patch } : item))
}

function removeFile(index: number) {
  emit('update:modelValue', props.modelValue.filter((_, i) => i !== index))
}

// Image previews, so it is clear which picture each caption belongs to.
const previews = new Map<File, string>()
function preview(file: File): string {
  if (!previews.has(file))
    previews.set(file, URL.createObjectURL(file))
  return previews.get(file)!
}
onBeforeUnmount(() => previews.forEach(url => URL.revokeObjectURL(url)))

function prettySize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
</script>

<template>
  <div>
    <div
      class="flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-4 py-8 text-center transition-colors"
      :class="isDragging ? 'border-[#FB6D6D] bg-[#FCEAEA]' : 'border-[#F5B5B5] bg-white'"
      role="button"
      tabindex="0"
      @click="inputEl?.click()"
      @keydown.enter.prevent="inputEl?.click()"
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="onDrop"
    >
      <UIcon name="i-heroicons-cloud-arrow-up" class="mb-2 h-7 w-7 text-[#FB6D6D]" />
      <p class="text-sm font-medium text-[#F26D6D]">
        {{ $t('fileUpload.prompt') }}
      </p>
      <p class="mt-1 text-xs text-gray-500">
        {{ $t('fileUpload.hint') }}
      </p>
      <input
        ref="inputEl"
        type="file"
        accept="image/*,video/*,audio/*"
        multiple
        class="hidden"
        @click.stop
        @change="onSelect"
      >
    </div>

    <ul v-if="modelValue.length" class="mt-3 space-y-2">
      <li
        v-for="(item, i) in modelValue"
        :key="`${item.file.name}-${i}`"
        class="rounded-xl bg-[#FCEAEA] px-3 py-2"
      >
        <div class="flex items-center justify-between">
          <span class="flex min-w-0 items-center gap-2">
            <img
              v-if="item.file.type.startsWith('image/')"
              :src="preview(item.file)"
              alt=""
              class="h-12 w-12 flex-shrink-0 rounded-lg object-cover"
            >
            <UIcon
              v-else
              :name="item.file.type.startsWith('video/') ? 'i-heroicons-film' : 'i-heroicons-musical-note'"
              class="h-5 w-5 flex-shrink-0 text-[#FB6D6D]"
            />
            <span class="truncate text-sm text-gray-700">{{ item.file.name }}</span>
            <span class="flex-shrink-0 text-xs text-gray-500">{{ prettySize(item.file.size) }}</span>
          </span>
          <UButton
            icon="i-heroicons-x-mark"
            color="gray"
            variant="ghost"
            size="2xs"
            :ui="{ rounded: 'rounded-full' }"
            :aria-label="$t('fileUpload.removeFile')"
            @click.stop="removeFile(i)"
          />
        </div>
        <div v-if="!item.file.type.startsWith('audio/')" class="mt-2 space-y-1.5">
          <UInput
            :model-value="item.caption"
            :placeholder="$t('fileUpload.caption')"
            :aria-label="$t('fileUpload.caption')"
            @update:model-value="updateItem(i, { caption: $event })"
          />
          <UInput
            :model-value="item.credit"
            :placeholder="$t('fileUpload.credit')"
            :aria-label="$t('fileUpload.credit')"
            @update:model-value="updateItem(i, { credit: $event })"
          />
        </div>
      </li>
    </ul>

    <p v-if="error" class="mt-2 text-xs text-red-500">
      {{ error }}
    </p>
  </div>
</template>
