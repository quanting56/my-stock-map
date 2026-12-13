<template>
  <div class="rounded-2xl bg-surface p-4 text-foreground shadow lg:col-span-2">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-medium text-foreground-muted">個人資產變化趨勢 📈</h3>

      <!-- 時間範圍 -->
      <div
        role="group"
        aria-label="資產走勢時間範圍"
        class="flex flex-wrap items-center gap-1 text-xs text-foreground-muted"
      >
        <template
          v-for="(range, index) in RANGE_OPTIONS"
          :key="range.value"
        >
          <button
            type="button"
            :aria-pressed="selectedRange === range.value"
            class="cursor-pointer rounded-sm transition-colors duration-200 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            :class="selectedRange === range.value ? 'font-semibold text-brand' : ''"
            @click="selectedRange = range.value"
          >
            {{ range.label }}
          </button>

          <span
            v-if="index < RANGE_OPTIONS.length - 1"
            aria-hidden="true"
          >
            ｜
          </span>
        </template>
      </div>
    </div>

    <!-- 個人資產多序列折線圖 -->
    <div class="rounded-lg border border-border bg-surface p-3">
      <MultiSeriesLineChart
        :data="chartData"
        :series="chartSeries"
        :y-max="maxTotalValue"
        :hide-values="props.isTotalValueHidden"
        :chart-aria-label="
          props.isTotalValueHidden ? '個人資產變化趨勢圖，金額已隱藏' : '個人資產變化趨勢圖'
        "
        empty-text="暫無足夠的資產歷史資料"
      >
        <!-- Portfolio 專用 Tooltip -->
        <template #tooltip="{ datum }">
          <div class="min-w-36 space-y-1 text-xs">
            <div class="font-semibold">
              {{ formatDate(datum.date) }}
            </div>

            <div
              v-for="series in chartSeries"
              :key="series.id"
            >
              <span :style="{ color: series.color }">●</span>
              {{ series.label }}：{{ formatTooltipValue(datum, series.id) }}
            </div>

            <div class="border-t border-border pt-1 font-semibold">
              總資產：
              {{
                props.isTotalValueHidden
                  ? "＊＊＊"
                  : datum.total === undefined
                    ? "—"
                    : `${formatAmount(datum.total)} 元`
              }}
            </div>
          </div>
        </template>
      </MultiSeriesLineChart>
    </div>

    <!-- 區間統計 -->
    <div class="mt-3 grid grid-cols-2 gap-3 text-sm text-foreground-muted">
      <div>（預留文字空間）</div>

      <div class="text-right">
        此區間資產變動：

        <span
          class="ml-1.5 font-semibold"
          :class="
            changePercent === null
              ? 'text-foreground-muted'
              : changePercent < 0
                ? 'text-loss'
                : 'text-gain'
          "
        >
          {{ changePercent === null ? "—" : formatSignedPercentage(changePercent) }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import * as d3 from "d3";

import { BANK_COLORS } from "@/constants/bankColors";
import { formatDate } from "@/utils/format/date";
import { formatAmount, formatSignedPercentage } from "@/utils/format/number";
import { usePersonalAssetsStore } from "@/stores/personalAssets";

import type { MultiSeriesLineDatum, MultiSeriesLineSeries } from "@/types/charts/multiSeriesLine";
import type { PersonalAssetsParsedRow } from "@/types/personalAssets";

import MultiSeriesLineChart from "@/components/charts/MultiSeriesLineChart.vue";

const RANGE_OPTIONS = [
  { label: "1 週", value: "7d" },
  { label: "1 個月", value: "30d" },
  { label: "1 季", value: "3m" },
  { label: "半年", value: "6m" },
  { label: "1 年", value: "1y" },
  { label: "5 年", value: "5y" },
  { label: "最久", value: "max" },
] as const;

type AssetRange = (typeof RANGE_OPTIONS)[number]["value"];

const props = withDefaults(
  defineProps<{
    isTotalValueHidden?: boolean;
  }>(),
  {
    isTotalValueHidden: false,
  },
);

const personalAssetsStore = usePersonalAssetsStore();

const selectedRange = ref<AssetRange>("6m");

/** 依日期排序的歷史資產資料。 */
const parsedData = computed<PersonalAssetsParsedRow[]>(() =>
  [...personalAssetsStore.parsedRows]
    .filter((row) => !Number.isNaN(row.date.getTime()))
    .sort((a, b) => a.date.getTime() - b.date.getTime()),
);

/** 所有銀行及資產項目的識別碼。 */
const banks = computed(() => personalAssetsStore.bankKeys);

/** 目前顯示區間的歷史資產資料。 */
const filteredData = computed<PersonalAssetsParsedRow[]>(() => {
  const firstDatum = parsedData.value[0];
  const lastDatum = parsedData.value.at(-1);

  if (!firstDatum || !lastDatum) {
    return [];
  }

  const cutoffDate = getRangeStartDate(selectedRange.value, lastDatum.date, firstDatum.date);

  return parsedData.value.filter((datum) => datum.date >= cutoffDate);
});

/** 將個人資產資料轉成通用圖表的資料格式。 */
const chartData = computed<MultiSeriesLineDatum[]>(() =>
  filteredData.value.map((datum) => ({
    date: datum.date,
    values: datum.values,
    total: datum.totalValue,
  })),
);

/** 將銀行項目轉成通用圖表的序列設定。 */
const chartSeries = computed<MultiSeriesLineSeries[]>(() =>
  banks.value.map((bank) => ({
    id: bank,
    label: bank,
    color: getBankColor(bank),
  })),
);

/** 依總資產最高值設定圖表 Y 軸上界。 */
const maxTotalValue = computed(() =>
  filteredData.value.reduce((max, datum) => Math.max(max, datum.totalValue), 0),
);

/** 區間總資產變動率。 */
const changePercent = computed<number | null>(() => {
  const firstDatum = filteredData.value[0];
  const lastDatum = filteredData.value.at(-1);

  if (!firstDatum || !lastDatum || filteredData.value.length < 2) {
    return null;
  }

  if (firstDatum.totalValue <= 0) {
    return null;
  }

  return (lastDatum.totalValue - firstDatum.totalValue) / firstDatum.totalValue;
});

/** 根據時間範圍取得區間起始日。 */
function getRangeStartDate(range: AssetRange, baseDate: Date, firstDate: Date): Date {
  switch (range) {
    case "7d":
      return d3.timeDay.offset(baseDate, -7);

    case "30d":
      return d3.timeDay.offset(baseDate, -30);

    case "3m":
      return d3.timeMonth.offset(baseDate, -3);

    case "6m":
      return d3.timeMonth.offset(baseDate, -6);

    case "1y":
      return d3.timeYear.offset(baseDate, -1);

    case "5y":
      return d3.timeYear.offset(baseDate, -5);

    case "max":
      return firstDate;
  }
}

/** 取得銀行或資產項目對應顏色。 */
function getBankColor(bank: string): string {
  return BANK_COLORS[bank] ?? "var(--color-chart-10)";
}

/** 取得有效的資產數值，缺少資料時回傳 null。 */
function getAssetValue(datum: MultiSeriesLineDatum, bank: string): number | null {
  const value = datum.values[bank];

  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 格式化 Portfolio Tooltip 金額，並遵守隱私設定。 */
function formatTooltipValue(datum: MultiSeriesLineDatum, bank: string): string {
  if (props.isTotalValueHidden) {
    return "＊＊＊";
  }

  const value = getAssetValue(datum, bank);

  return value === null ? "—" : `${formatAmount(value)} 元`;
}

onMounted(() => {
  personalAssetsStore.init();
});
</script>

<style scoped></style>
