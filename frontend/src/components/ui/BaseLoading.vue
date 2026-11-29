<template>
  <div
    v-if="props.isLoading"
    role="status"
    aria-live="polite"
    aria-atomic="true"
    class="flex items-center text-sm text-foreground-muted"
    :class="
      props.variant === 'overlay'
        ? 'absolute inset-0 z-10 justify-center gap-3 rounded-lg bg-surface/90 px-4 text-center'
        : 'gap-2'
    "
  >
    <!-- Spinner -->
    <span
      aria-hidden="true"
      class="shrink-0 rounded-full border-2 border-border-strong border-t-brand motion-safe:animate-spin"
      :class="props.variant === 'overlay' ? 'size-5' : 'size-4'"
    ></span>

    <!-- Loading message -->
    <span>{{ props.message }}</span>
  </div>
</template>

<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    isLoading: boolean;
    message?: string;
    variant?: "overlay" | "inline";
  }>(),
  {
    message: "資料載入中…",
    variant: "overlay",
  },
);
</script>

<style scoped></style>
