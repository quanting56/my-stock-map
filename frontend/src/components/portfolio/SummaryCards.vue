<template>
  <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
    <div class="rounded-2xl bg-surface p-4 text-center text-foreground shadow">
      <h3 class="text-sm text-foreground-muted">動產總值</h3>
      <p class="mt-2 text-2xl font-bold text-brand">
        {{ isTotalValueHidden ? "＊＊＊＊＊＊" : formatAmount(totalValue) }}
      </p>
    </div>

    <div class="rounded-2xl bg-surface p-4 text-center text-foreground shadow">
      <h3 class="text-sm text-foreground-muted">總成本</h3>
      <p class="mt-2 text-2xl font-bold text-loss">
        {{ isTotalValueHidden ? "＊＊＊＊＊＊" : formatAmount(totalCost) }}
      </p>
    </div>

    <div class="rounded-2xl bg-surface p-4 text-center text-foreground shadow">
      <h3 class="text-sm text-foreground-muted">總報酬率</h3>
      <p
        class="mt-2 text-2xl font-bold"
        :class="totalROI < 0 ? 'text-loss' : 'text-gain'"
      >
        {{ formatSignedPercentage(totalROI) }}
      </p>
    </div>

    <div class="rounded-2xl bg-surface p-4 text-center text-foreground shadow">
      <h3 class="text-sm text-foreground-muted">現金比例</h3>
      <p class="mt-2 text-2xl font-bold text-brand">
        {{ formatPercentage(cashRatio) }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { formatAmount, formatPercentage, formatSignedPercentage } from "@/utils/format/number";
import { usePortfolioStore } from "@/stores/portfolio";

withDefaults(
  defineProps<{
    isTotalValueHidden?: boolean;
  }>(),
  {
    isTotalValueHidden: false,
  },
);

const portfolioStore = usePortfolioStore();

// 資產統計
const totalValue = computed(() => portfolioStore.totalValue);
const totalCost = computed(() => portfolioStore.totalCost);
const totalROI = computed(() => portfolioStore.overallReturnPercent);

// 現金部位
const cashHolding = computed(() =>
  portfolioStore.holdingDetailsData.find((holding) => holding.id === "CASH"),
);
const cashValue = computed(() => cashHolding.value?.stockValue ?? 0);
const cashRatio = computed(() => (totalValue.value > 0 ? cashValue.value / totalValue.value : 0));
</script>

<style scoped></style>
