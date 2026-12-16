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
        show-total-line
        total-line-label="總資產"
      >
        <!-- Portfolio 專用 Tooltip -->
        <template #tooltip="{ datum }">
          <div class="min-w-36 space-y-1 text-xs">
            <div class="font-semibold">
              {{ formatDateWithWeekday(datum.date) }}
            </div>

            <div
              v-for="item in getTooltipRows(datum)"
              :key="item.id"
            >
              <span
                aria-hidden="true"
                :style="{ color: item.color }"
              >
                ●
              </span>

              {{ item.label }}：{{ item.amount }}

              <small
                v-if="item.ratio !== null"
                class="ml-0.5 text-[10px] text-foreground-muted"
              >
                ({{ item.ratio }})
              </small>
            </div>

            <div class="border-t border-border pt-1 font-semibold">
              總資產：{{ formatTooltipTotal(datum) }}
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
import { formatDateWithWeekday } from "@/utils/format/date";
import { formatAmount, formatPercentage, formatSignedPercentage } from "@/utils/format/number";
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

/**
 * 各資產項目的首次有效紀錄日期，暫作為帳戶啟用日期。
 *
 * TODO: 正式後端完成後，改由資產帳戶的啟用及停用日期判斷各日期適用的資產項目，取代首次有效紀錄的推定方式。
 */
const bankStartDates = computed<ReadonlyMap<string, number>>(() => {
  const startDates = new Map<string, number>();

  for (const bank of banks.value) {
    const firstDatum = parsedData.value.find((datum) => getAssetValue(datum, bank) !== null);

    if (firstDatum) {
      startDates.set(bank, firstDatum.date.getTime());
    }
  }

  return startDates;
});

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
    total: getCompleteTotal(datum),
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

/** 依有效總資產的最高值設定圖表 Y 軸上界。 */
const maxTotalValue = computed(() =>
  chartData.value.reduce((max, datum) => Math.max(max, datum.total ?? 0), 0),
);

/** 區間總資產變動率；起訖資料不完整時不計算。 */
const changePercent = computed<number | null>(() => {
  const data = chartData.value;

  if (data.length < 2) {
    return null;
  }

  const firstTotal = data[0]?.total;
  const lastTotal = data.at(-1)?.total;

  if (typeof firstTotal !== "number" || typeof lastTotal !== "number" || firstTotal <= 0) {
    return null;
  }

  return (lastTotal - firstTotal) / firstTotal;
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

/** 判斷指定資產項目在該日期是否已啟用。 */
function isBankActiveOnDate(bank: string, date: Date): boolean {
  const startDate = bankStartDates.value.get(bank);

  return startDate !== undefined && date.getTime() >= startDate;
}

/** 僅在當日所有已啟用的資產項目皆有有效數值時，回傳總資產。 */
function getCompleteTotal(datum: PersonalAssetsParsedRow): number | null {
  const activeBanks = banks.value.filter((bank) => isBankActiveOnDate(bank, datum.date));

  if (activeBanks.length === 0) {
    return null;
  }

  let total = 0;

  for (const bank of activeBanks) {
    const value = getAssetValue(datum, bank);

    if (value === null) {
      return null;
    }

    total += value;
  }

  return Number.isFinite(total) ? total : null;
}

/** 整理 Tooltip 各已啟用資產項目的金額與資產占比。 */
function getTooltipRows(datum: MultiSeriesLineDatum) {
  const total = datum.total;

  return chartSeries.value
    .filter((series) => isBankActiveOnDate(series.id, datum.date))
    .map((series) => {
      const value = getAssetValue(datum, series.id);

      const amount = props.isTotalValueHidden
        ? "＊＊＊"
        : value === null
          ? "—"
          : `${formatAmount(value)} 元`;

      const ratio =
        !props.isTotalValueHidden
        && value !== null
        && typeof total === "number"
        && Number.isFinite(total)
        && total > 0
          ? formatPercentage(value / total)
          : null;

      return {
        id: series.id,
        label: series.label,
        color: series.color,
        amount,
        ratio,
      };
    });
}

/** 格式化 Tooltip 的總資產，並處理隱私設定與不完整資料。 */
function formatTooltipTotal(datum: MultiSeriesLineDatum): string {
  if (props.isTotalValueHidden) {
    return "＊＊＊";
  }

  const total = datum.total;

  if (typeof total !== "number" || !Number.isFinite(total)) {
    return "—（資料不完整）";
  }

  return `${formatAmount(total)} 元`;
}

onMounted(() => {
  personalAssetsStore.init();
});
</script>

<style scoped></style>
