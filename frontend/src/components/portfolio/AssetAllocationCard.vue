<template>
  <div class="rounded-2xl bg-surface p-4 text-foreground shadow lg:col-span-1">
    <h3 class="mb-2 font-medium text-foreground-muted">資產分布（現金 + 持股）</h3>

    <DonutChart
      :items="chartData"
      chart-aria-label="投資組合資產分布圓環圖"
      center-label="資產"
      :center-value="centerValue"
    ></DonutChart>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";

import { formatAmount } from "@/utils/format/number";
import { usePortfolioStore } from "@/stores/portfolio";

import DonutChart from "@/components/charts/DonutChart.vue";

const props = withDefaults(
  defineProps<{
    isTotalValueHidden?: boolean;
  }>(),
  {
    isTotalValueHidden: false,
  },
);

const portfolioStore = usePortfolioStore();

// 將持股資料轉換為共用 DonutChart 所需的格式
const chartData = computed(() =>
  portfolioStore.holdingDetailsData
    .filter((holding) => Number.isFinite(holding.stockValue) && holding.stockValue > 0)
    .map((holding) => ({
      id: holding.id,
      label: holding.name,
      secondaryLabel: holding.id,
      value: holding.stockValue,
      displayValue: props.isTotalValueHidden ? "$ ＊＊＊" : `$${formatAmount(holding.stockValue)}`,
    }))
    .sort((a, b) => b.value - a.value),
);

// 計算圖表內有效資產的總市值
const totalValue = computed(() => chartData.value.reduce((sum, item) => sum + item.value, 0));

// 圓環中央顯示文字
const centerValue = computed(() =>
  props.isTotalValueHidden ? "＊＊＊" : `$${formatAmount(totalValue.value)}`,
);
</script>

<style scoped></style>
