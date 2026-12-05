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

    <!-- 圖表與圖例 -->
    <div class="rounded-lg border border-border bg-surface p-3">
      <div
        ref="chartContainerRef"
        class="relative h-56 w-full"
      >
        <svg
          ref="svgRef"
          role="img"
          :aria-label="
            props.isTotalValueHidden ? '個人資產變化趨勢圖，金額已隱藏' : '個人資產變化趨勢圖'
          "
          class="block h-full w-full"
        ></svg>

        <div
          v-if="filteredData.length < 2"
          class="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface/90 text-sm text-foreground-muted"
        >
          暫無足夠的資產歷史資料
        </div>
      </div>

      <!-- 圖例 -->
      <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-muted">
        <div
          v-for="bank in banks"
          :key="bank"
          class="flex items-center gap-1"
        >
          <span
            aria-hidden="true"
            class="size-3 shrink-0 rounded-sm"
            :style="{ backgroundColor: getBankColor(bank) }"
          ></span>

          <span>{{ bank }}</span>
        </div>
      </div>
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

    <!-- Tooltip -->
    <BaseTooltip
      :is-open="hoveredDatum !== null"
      :x="tooltipPosition.x"
      :y="tooltipPosition.y"
      :placement-key="hoveredDatum?.date.getTime() ?? null"
    >
      <template v-if="hoveredDatum">
        <div class="min-w-36 space-y-1 text-xs">
          <div class="font-semibold">
            {{ formatChartDate(hoveredDatum.date) }}
          </div>

          <div
            v-for="bank in banks"
            :key="bank"
          >
            <span :style="{ color: getBankColor(bank) }">●</span>
            {{ bank }}：{{ formatTooltipValue(hoveredDatum, bank) }}
          </div>

          <div class="border-t border-border pt-1 font-semibold">
            總資產：
            {{
              props.isTotalValueHidden ? "＊＊＊" : `${formatAmount(hoveredDatum.totalValue)} 元`
            }}
          </div>
        </div>
      </template>
    </BaseTooltip>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import * as d3 from "d3";

import { BANK_COLORS } from "@/constants/bankColors";
import { formatAmount, formatSignedPercentage } from "@/utils/format/number";
import { usePersonalAssetsStore } from "@/stores/personalAssets";

import type { PersonalAssetsParsedRow } from "@/types/personalAssets";

import BaseTooltip from "@/components/ui/BaseTooltip.vue";

interface AssetLinePoint {
  date: Date;
  value: number | null;
}

interface ContainerSize {
  width: number;
  height: number;
}

interface PointerPosition {
  x: number;
  y: number;
}

const MARGIN = {
  top: 16,
  right: 28,
  bottom: 24,
  left: 64,
} as const;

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

const chartContainerRef = ref<HTMLDivElement | null>(null);
const svgRef = ref<SVGSVGElement | null>(null);

const containerSize = ref<ContainerSize>({ width: 0, height: 0 });

const hoveredDatum = ref<PersonalAssetsParsedRow | null>(null);
const tooltipPosition = ref<PointerPosition>({ x: 0, y: 0 });

let resizeObserver: ResizeObserver | null = null;

const formatChartDate = d3.timeFormat("%Y/%m/%d");

const axisAmountFormatter = new Intl.NumberFormat("zh-TW", {
  maximumFractionDigits: 0,
});

// 依日期排序，避免時間軸與區間計算受到原始資料順序影響
const parsedData = computed<PersonalAssetsParsedRow[]>(() =>
  [...personalAssetsStore.parsedRows]
    .filter((row) => !Number.isNaN(row.date.getTime()))
    .sort((a, b) => a.date.getTime() - b.date.getTime()),
);

// 所有資產欄位
const banks = computed(() => personalAssetsStore.bankKeys);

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

/** 取得銀行或資產項目對應顏色。 */
function getBankColor(bank: string): string {
  return BANK_COLORS[bank] ?? "var(--color-chart-10)";
}

/** 取得有效的資產數值，缺少資料時回傳 null。 */
function getAssetValue(datum: PersonalAssetsParsedRow, bank: string): number | null {
  const value = datum.values[bank];

  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 格式化 Tooltip 金額，並遵守隱藏總市值的設定。 */
function formatTooltipValue(datum: PersonalAssetsParsedRow, bank: string): string {
  if (props.isTotalValueHidden) {
    return "＊＊＊";
  }

  const value = getAssetValue(datum, bank);

  return value === null ? "—" : `${formatAmount(value)} 元`;
}

/** 畫出多序列資產折線圖。 */
function drawChart(): void {
  const svgElement = svgRef.value;

  if (!svgElement) {
    return;
  }

  const svg = d3.select(svgElement);

  // 先清除舊圖，避免沒有資料時殘留上一張圖
  svg.selectAll("*").interrupt().remove();
  hoveredDatum.value = null;

  const data = filteredData.value;
  const bankKeys = banks.value;

  const { width, height } = containerSize.value;

  if (
    data.length < 2
    || width <= MARGIN.left + MARGIN.right
    || height <= MARGIN.top + MARGIN.bottom
  ) {
    return;
  }

  const firstDatum = data[0];
  const lastDatum = data.at(-1);

  if (!firstDatum || !lastDatum) {
    return;
  }

  const plotRight = width - MARGIN.right;
  const plotBottom = height - MARGIN.bottom;

  svg.attr("viewBox", `0 0 ${width} ${height}`);

  // X 軸：時間
  const xScale = d3
    .scaleTime()
    .domain([firstDatum.date, lastDatum.date])
    .range([MARGIN.left, plotRight])
    .nice();

  // Y 軸：保留原本以總資產最大值為上界的顯示方式
  const maxTotalValue = d3.max(data, (datum) => datum.totalValue) ?? 0;

  const yScale = d3
    .scaleLinear()
    .domain([0, Math.max(1, maxTotalValue)])
    .range([plotBottom, MARGIN.top])
    .nice();

  // X 軸刻度
  const xAxis = d3
    .axisBottom(xScale)
    .ticks(width < 560 ? 3 : 5)
    .tickSizeOuter(0)
    .tickFormat((value) => (value instanceof Date ? formatChartDate(value) : ""));

  // 隱藏總市值時，不顯示金額刻度
  // 注意：不使用假的 0%～100% 軸，因為圖表沒有進行百分比正規化
  const yAxis = d3
    .axisLeft(yScale)
    .ticks(5)
    .tickSizeOuter(0)
    .tickFormat((value) =>
      props.isTotalValueHidden ? "" : axisAmountFormatter.format(Number(value)),
    );

  svg
    .append("g")
    .attr("transform", `translate(0, ${plotBottom})`)
    .attr("color", "var(--color-foreground-muted)")
    .call(xAxis)
    .selectAll("text")
    .attr("font-size", 10);

  svg
    .append("g")
    .attr("transform", `translate(${MARGIN.left}, 0)`)
    .attr("color", "var(--color-foreground-muted)")
    .call(yAxis)
    .selectAll("text")
    .attr("font-size", 10);

  // 多序列折線，保留 null 代表資料缺口
  const lineGenerator = d3
    .line<AssetLinePoint>()
    .defined((point) => point.value !== null && Number.isFinite(point.value))
    .x((point) => xScale(point.date))
    .y((point) => yScale(point.value ?? 0))
    .curve(d3.curveMonotoneX);

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  for (const bank of bankKeys) {
    const lineData: AssetLinePoint[] = data.map((datum) => ({
      date: datum.date,
      value: getAssetValue(datum, bank),
    }));

    const pathData = lineGenerator(lineData);

    if (!pathData) {
      continue;
    }

    const path = svg
      .append("path")
      .attr("d", pathData)
      .attr("fill", "none")
      .attr("stroke", getBankColor(bank))
      .attr("stroke-width", 2)
      .attr("stroke-linejoin", "round")
      .attr("stroke-linecap", "round")
      .attr("pointer-events", "none");

    // 折線繪製動畫；尊重使用者的減少動態效果設定
    if (!prefersReducedMotion) {
      path
        .attr("pathLength", 1)
        .attr("stroke-dasharray", "1")
        .attr("stroke-dashoffset", 1)
        .transition()
        .duration(1000)
        .ease(d3.easeCubicOut)
        .attr("stroke-dashoffset", 0);
    }
  }

  // Crosshair
  const crosshair = svg
    .append("line")
    .attr("y1", MARGIN.top)
    .attr("y2", plotBottom)
    .attr("stroke", "var(--color-border-strong)")
    .attr("stroke-width", 1)
    .attr("opacity", 0)
    .attr("pointer-events", "none");

  // 每條折線對應一個 hover dot
  const dots = svg
    .append("g")
    .selectAll<SVGCircleElement, string>("circle")
    .data(bankKeys)
    .join("circle")
    .attr("r", 4)
    .attr("fill", (bank) => getBankColor(bank))
    .attr("opacity", 0)
    .attr("pointer-events", "none");

  const bisector = d3.bisector<PersonalAssetsParsedRow, number>((datum) => datum.date.getTime());

  // 滑鼠互動區域
  svg
    .append("rect")
    .attr("x", MARGIN.left)
    .attr("y", MARGIN.top)
    .attr("width", plotRight - MARGIN.left)
    .attr("height", plotBottom - MARGIN.top)
    .attr("fill", "transparent")
    .style("cursor", "crosshair")
    .on("mousemove", (event: MouseEvent) => {
      const [pointerX] = d3.pointer(event, svgElement);

      const clampedX = Math.min(Math.max(pointerX, MARGIN.left), plotRight);
      const pointerDate = xScale.invert(clampedX);

      const index = bisector.center(data, pointerDate.getTime());
      const datum = data[index];

      if (!datum) {
        return;
      }

      const datumX = xScale(datum.date);

      crosshair.attr("x1", datumX).attr("x2", datumX).attr("opacity", 0.6);

      dots
        .attr("cx", datumX)
        .attr("cy", (bank) => {
          const value = getAssetValue(datum, bank);
          return value === null ? 0 : yScale(value);
        })
        .attr("opacity", (bank) => (getAssetValue(datum, bank) === null ? 0 : 1));

      hoveredDatum.value = datum;
      tooltipPosition.value = {
        x: event.clientX,
        y: event.clientY,
      };
    })
    .on("mouseleave", () => {
      hoveredDatum.value = null;
      crosshair.attr("opacity", 0);
      dots.attr("opacity", 0);
    });
}

/** 更新圖表容器尺寸。 */
function updateContainerSize(): void {
  const element = chartContainerRef.value;

  if (!element) {
    return;
  }

  const width = element.clientWidth;
  const height = element.clientHeight;

  if (width === containerSize.value.width && height === containerSize.value.height) {
    return;
  }

  containerSize.value = { width, height };
}

// 資料、區間、隱私設定或尺寸改變時更新圖表
watch([filteredData, banks, () => props.isTotalValueHidden, containerSize], drawChart, {
  flush: "post",
});

onMounted(() => {
  personalAssetsStore.init();

  updateContainerSize();

  const element = chartContainerRef.value;

  if (!element || typeof ResizeObserver === "undefined") {
    return;
  }

  resizeObserver = new ResizeObserver(updateContainerSize);
  resizeObserver.observe(element);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  d3.select(svgRef.value).selectAll("*").interrupt();
});
</script>

<style scoped></style>
