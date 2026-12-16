<template>
  <div>
    <!-- Chart -->
    <div
      ref="containerRef"
      class="relative h-56 w-full"
    >
      <svg
        v-if="chartLayout"
        ref="svgRef"
        :viewBox="`0 0 ${chartLayout.width} ${chartLayout.height}`"
        role="img"
        :aria-label="props.chartAriaLabel"
        class="block h-full w-full"
      >
        <!-- X axis -->
        <line
          :x1="MARGIN.left"
          :x2="chartLayout.plotRight"
          :y1="chartLayout.plotBottom"
          :y2="chartLayout.plotBottom"
          class="stroke-foreground-muted"
        ></line>

        <g
          v-for="tick in chartLayout.xTicks"
          :key="tick.value"
        >
          <line
            :x1="tick.x"
            :x2="tick.x"
            :y1="chartLayout.plotBottom"
            :y2="chartLayout.plotBottom + 6"
            class="stroke-foreground-muted"
          ></line>

          <text
            :x="tick.x"
            :y="chartLayout.plotBottom + 18"
            text-anchor="middle"
            class="fill-foreground-muted text-[10px]"
          >
            {{ tick.label }}
          </text>
        </g>

        <!-- Y axis -->
        <line
          :x1="MARGIN.left"
          :x2="MARGIN.left"
          :y1="MARGIN.top"
          :y2="chartLayout.plotBottom"
          class="stroke-foreground-muted"
        ></line>

        <g
          v-for="tick in chartLayout.yTicks"
          :key="tick.value"
        >
          <line
            :x1="MARGIN.left - 6"
            :x2="MARGIN.left"
            :y1="tick.y"
            :y2="tick.y"
            class="stroke-foreground-muted"
          ></line>

          <text
            :x="MARGIN.left - 10"
            :y="tick.y + 3"
            text-anchor="end"
            class="fill-foreground-muted text-[10px]"
          >
            {{ tick.label }}
          </text>
        </g>

        <!-- Multi-series lines -->
        <!-- clipPath 使用與 D3 比例尺相同的 SVG 座標，讓所有實線與虛線同步由左向右顯示 -->
        <defs>
          <clipPath
            :id="clipPathId"
            clipPathUnits="userSpaceOnUse"
          >
            <rect
              :key="revealKey"
              :x="MARGIN.left"
              :y="MARGIN.top"
              :width="chartLayout.plotWidth"
              :height="chartLayout.plotHeight"
              class="multi-series-reveal"
            ></rect>
          </clipPath>
        </defs>

        <g :clip-path="`url(#${clipPathId})`">
          <template
            v-for="line in chartLayout.lines"
            :key="line.key"
          >
            <!-- 真實資料區段：實線 -->
            <path
              v-if="line.solidPath"
              :d="line.solidPath"
              :stroke="line.color"
              :stroke-width="line.isTotal ? 2.5 : 2"
              stroke-linejoin="round"
              stroke-linecap="round"
              class="pointer-events-none fill-none"
            ></path>

            <!-- 中間缺值區段：內插虛線 -->
            <path
              v-for="(gapPath, index) in line.gapPaths"
              :key="`${line.key}-gap-${index}`"
              :d="gapPath"
              :stroke="line.color"
              :stroke-width="line.isTotal ? 2.5 : 2"
              stroke-dasharray="5 4"
              stroke-linejoin="round"
              stroke-linecap="round"
              class="pointer-events-none fill-none"
            ></path>
          </template>
        </g>

        <!-- Hover crosshair and dots -->
        <template v-if="hoveredPoint">
          <line
            :x1="hoveredPoint.x"
            :x2="hoveredPoint.x"
            :y1="MARGIN.top"
            :y2="chartLayout.plotBottom"
            class="pointer-events-none stroke-border-strong opacity-60"
          ></line>

          <circle
            v-for="point in hoveredPoint.points"
            :key="point.id"
            :cx="hoveredPoint.x"
            :cy="point.y"
            :fill="point.color"
            r="4"
            class="pointer-events-none"
          ></circle>
        </template>

        <!-- Pointer interaction layer -->
        <rect
          :x="MARGIN.left"
          :y="MARGIN.top"
          :width="chartLayout.plotWidth"
          :height="chartLayout.plotHeight"
          fill="transparent"
          class="cursor-crosshair"
          @mousemove="handlePointerMove"
          @mouseleave="hideTooltip"
        ></rect>
      </svg>

      <!-- Empty state -->
      <div
        v-else-if="containerSize.width > 0 && containerSize.height > 0"
        class="pointer-events-none absolute inset-0 flex items-center justify-center bg-surface/90 text-sm text-foreground-muted"
      >
        {{ props.emptyText }}
      </div>
    </div>

    <!-- Legend -->
    <div class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-foreground-muted">
      <div
        v-for="item in chartSeries"
        :key="item.key"
        class="flex items-center gap-1"
      >
        <span
          aria-hidden="true"
          :style="{ backgroundColor: item.color }"
          class="size-3 shrink-0 rounded-sm"
        ></span>

        <span>{{ item.label }}</span>
      </div>
    </div>

    <!-- Tooltip -->
    <BaseTooltip
      :is-open="hoveredDatum !== null"
      :x="tooltipPosition.x"
      :y="tooltipPosition.y"
      :placement-key="hoveredDatum?.date.getTime() ?? null"
    >
      <slot
        v-if="hoveredDatum"
        name="tooltip"
        :datum="hoveredDatum"
      >
        <!-- Generic fallback Tooltip -->
        <div class="min-w-32 space-y-1 text-xs">
          <div class="font-semibold">
            {{ formatDateWithWeekday(hoveredDatum.date) }}
          </div>

          <div
            v-for="item in chartSeries"
            :key="item.key"
          >
            <span :style="{ color: item.color }">●</span>
            {{ item.label }}：{{ formatTooltipValue(hoveredDatum, item) }}
          </div>
        </div>
      </slot>
    </BaseTooltip>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from "vue";
import * as d3 from "d3";

import { formatDate, formatDateWithWeekday } from "@/utils/format/date";
import { formatNumber } from "@/utils/format/number";

import type { MultiSeriesLineDatum, MultiSeriesLineSeries } from "@/types/charts/multiSeriesLine";

import BaseTooltip from "@/components/ui/BaseTooltip.vue";

// ===============
// interface / type
// ===============

interface ContainerSize {
  width: number;
  height: number;
}

interface PointerPosition {
  x: number;
  y: number;
}

interface LinePoint {
  date: Date;
  value: number | null;
}

/** 圖表內部使用的序列設定，區分一般數值與合計值。 */
interface ChartSeriesItem extends MultiSeriesLineSeries {
  key: string;
  isTotal: boolean;
}

// ===============
// Constants
// ===============

const MARGIN = {
  top: 16,
  right: 28,
  bottom: 24,
  left: 64,
} as const;

// ===============
// Props / Slots
// ===============

const props = withDefaults(
  defineProps<{
    data: readonly MultiSeriesLineDatum[];
    series: readonly MultiSeriesLineSeries[];
    chartAriaLabel: string;
    yMax?: number;
    hideValues?: boolean;
    yAxisFormatter?: (value: number) => string;
    emptyText?: string;
    showTotalLine?: boolean;
    totalLineLabel?: string;
  }>(),
  {
    yMax: 0,
    hideValues: false,
    yAxisFormatter: formatNumber,
    emptyText: "暫無足夠的資料",
    showTotalLine: false,
    totalLineLabel: "總計",
  },
);

defineSlots<{
  tooltip?: (props: { datum: MultiSeriesLineDatum }) => unknown;
}>();

// ===============
// State / DOM refs
// ===============

const containerRef = ref<HTMLDivElement | null>(null);
const svgRef = ref<SVGSVGElement | null>(null);

const containerSize = ref<ContainerSize>({ width: 0, height: 0 });

const hoveredDatum = shallowRef<MultiSeriesLineDatum | null>(null);
const tooltipPosition = ref<PointerPosition>({ x: 0, y: 0 });

let resizeObserver: ResizeObserver | null = null;
let resizeAnimationTimer: ReturnType<typeof setTimeout> | null = null;

// 同一頁可能有多個圖表，必須避免 SVG clipPath ID 重複
const clipPathId = `multi-series-line-clip-${useId()}`;

// 變更 key，讓 Vue 重新建立揭露動畫用的 SVG rect
const revealKey = ref(0);

// ===============
// D3 helpers
// ===============

const dateBisector = d3.bisector<MultiSeriesLineDatum, number>((datum) => datum.date.getTime());

// ===============
// Computed
// ===============

const validData = computed(() =>
  [...props.data]
    .filter((datum) => datum.date instanceof Date && !Number.isNaN(datum.date.getTime()))
    .sort((a, b) => a.date.getTime() - b.date.getTime()),
);

const validSeries = computed(() => props.series.filter((series) => series.id.length > 0));

/** 最終要顯示的序列，必要時附加合計總值線。 */
const chartSeries = computed<ChartSeriesItem[]>(() => {
  const result: ChartSeriesItem[] = validSeries.value.map((series) => ({
    ...series,
    key: `series:${series.id}`,
    isTotal: false,
  }));

  const hasTotalData = validData.value.some(
    (datum) => typeof datum.total === "number" && Number.isFinite(datum.total),
  );

  if (props.showTotalLine && hasTotalData) {
    result.push({
      id: "__total__",
      key: "total",
      label: props.totalLineLabel,
      color: "var(--color-foreground)",
      isTotal: true,
    });
  }

  return result;
});

/** 計算圖表尺寸、比例尺、刻度、實線與缺值虛線。 */
const chartLayout = computed(() => {
  const { width, height } = containerSize.value;
  const data = validData.value;
  const seriesItems = chartSeries.value;

  if (
    data.length < 2
    || seriesItems.length === 0
    || width <= MARGIN.left + MARGIN.right
    || height <= MARGIN.top + MARGIN.bottom
  ) {
    return null;
  }

  const firstDatum = data[0];
  const lastDatum = data.at(-1);

  if (!firstDatum || !lastDatum || firstDatum.date.getTime() === lastDatum.date.getTime()) {
    return null;
  }

  // 將所有實際繪製的序列納入 Y 軸範圍，包括選用的合計線
  const validValues = data.flatMap((datum) =>
    seriesItems.flatMap((item) => {
      const value = getSeriesValue(datum, item);
      return value === null ? [] : [value];
    }),
  );

  if (validValues.length === 0) {
    return null;
  }

  const plotRight = width - MARGIN.right;
  const plotBottom = height - MARGIN.bottom;

  const plotWidth = plotRight - MARGIN.left;
  const plotHeight = plotBottom - MARGIN.top;

  // X 軸：日期
  const xScale = d3
    .scaleTime()
    .domain([firstDatum.date, lastDatum.date])
    .range([MARGIN.left, plotRight])
    .nice();

  // Y 軸：一般序列與合計線共用數值比例尺
  const minValue = d3.min(validValues) ?? 0;
  const maxValue = d3.max(validValues) ?? 0;

  const customMax = Number.isFinite(props.yMax) ? props.yMax : 0;

  const yScale = d3
    .scaleLinear()
    .domain([Math.min(0, minValue), Math.max(1, maxValue, customMax)])
    .range([plotBottom, MARGIN.top])
    .nice();

  // 有效資料線：缺值時中斷，保留原本的平滑曲線
  const lineGenerator = d3
    .line<LinePoint>()
    .defined((point) => point.value !== null && Number.isFinite(point.value))
    .x((point) => xScale(point.date))
    .y((point) => yScale(point.value ?? 0))
    .curve(d3.curveMonotoneX);

  // 缺值補線：只連接缺口前後的有效點，使用直線（線性內插）
  const gapLineGenerator = d3
    .line<{ date: Date; value: number }>()
    .x((point) => xScale(point.date))
    .y((point) => yScale(point.value))
    .curve(d3.curveLinear);

  const lines = seriesItems
    .map((item) => {
      const points: LinePoint[] = data.map((datum) => ({
        date: datum.date,
        value: getSeriesValue(datum, item),
      }));

      const solidPath = lineGenerator(points) ?? "";
      const gapPaths: string[] = [];

      let previousValidIndex: number | null = null;

      for (let index = 0; index < points.length; index += 1) {
        const currentPoint = points[index];

        if (!currentPoint || currentPoint.value === null) {
          continue;
        }

        // 只有兩個有效點之間隔著缺值，才建立虛線
        if (previousValidIndex !== null && index - previousValidIndex > 1) {
          const previousPoint = points[previousValidIndex];

          if (previousPoint && previousPoint.value !== null) {
            const gapPath = gapLineGenerator([
              { date: previousPoint.date, value: previousPoint.value },
              { date: currentPoint.date, value: currentPoint.value },
            ]);

            if (gapPath) {
              gapPaths.push(gapPath);
            }
          }
        }

        previousValidIndex = index;
      }

      return {
        key: item.key,
        color: item.color,
        isTotal: item.isTotal,
        solidPath,
        gapPaths,
      };
    })
    .filter((line) => line.solidPath.length > 0 || line.gapPaths.length > 0);

  const xTicks = xScale.ticks(width < 560 ? 3 : 5).map((date) => ({
    value: date.getTime(),
    x: xScale(date),
    label: formatDate(date),
  }));

  const yTicks = yScale.ticks(5).map((value) => ({
    value,
    y: yScale(value),
    label: props.hideValues ? "" : props.yAxisFormatter(value),
  }));

  return {
    width,
    height,
    plotRight,
    plotBottom,
    plotWidth,
    plotHeight,
    xScale,
    yScale,
    xTicks,
    yTicks,
    lines,
  };
});

/** 目前 Hover 日期的垂直線與各序列圓點。 */
const hoveredPoint = computed(() => {
  const layout = chartLayout.value;
  const datum = hoveredDatum.value;

  if (!layout || !datum) {
    return null;
  }

  const points = chartSeries.value.flatMap((item) => {
    const value = getSeriesValue(datum, item);

    if (value === null) {
      return [];
    }

    return [
      {
        id: item.key,
        color: item.color,
        y: layout.yScale(value),
      },
    ];
  });

  return {
    x: layout.xScale(datum.date),
    points,
  };
});

// ===============
// Helper functions
// ===============

/** 取得一般序列或合計序列的數值，無效數值統一回傳 `null`。 */
function getSeriesValue(datum: MultiSeriesLineDatum, item: ChartSeriesItem): number | null {
  const value = item.isTotal ? datum.total : datum.values[item.id];

  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** 格式化預設 Tooltip 的序列數值，並處理隱私設定及缺值。 */
function formatTooltipValue(datum: MultiSeriesLineDatum, item: ChartSeriesItem): string {
  if (props.hideValues) {
    return "＊＊＊";
  }

  const value = getSeriesValue(datum, item);

  return value === null ? "—" : props.yAxisFormatter(value);
}

// ===============
// Event / DOM-related functions
// ===============

/** 將滑鼠位置對應到最近的資料日期。 */
function handlePointerMove(event: MouseEvent): void {
  const layout = chartLayout.value;
  const svgElement = svgRef.value;
  const data = validData.value;

  if (!layout || !svgElement || data.length === 0) {
    return;
  }

  const [pointerX] = d3.pointer(event, svgElement);

  const clampedX = Math.min(Math.max(pointerX, MARGIN.left), layout.plotRight);
  const pointerDate = layout.xScale.invert(clampedX);

  const index = dateBisector.center(data, pointerDate.getTime());
  const datum = data[index];

  if (!datum) {
    return;
  }

  hoveredDatum.value = datum;

  tooltipPosition.value = {
    x: event.clientX,
    y: event.clientY,
  };
}

function hideTooltip(): void {
  hoveredDatum.value = null;
}

/** 更新圖表容器尺寸。 */
function updateContainerSize(): void {
  const element = containerRef.value;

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

// ===============
// Watchers / Lifecycle
// ===============

// 外部資料或序列變更時，清除 Hover 並重新播放折線動畫
watch(
  [() => props.data, () => props.series, () => props.showTotalLine, () => props.totalLineLabel],
  () => {
    hideTooltip();
    revealKey.value += 1;
  },
);

// 隱私設定變更時，只清除 Hover，不需要重新播放動畫
watch(() => props.hideValues, hideTooltip);

// 容器寬度改變時，等待縮放暫停後重新播放動畫
// 避免拖曳視窗期間每個 ResizeObserver 更新都重置動畫
watch(
  () => containerSize.value.width,
  (width, previousWidth) => {
    if (width <= 0 || previousWidth <= 0 || width === previousWidth) {
      return;
    }

    if (resizeAnimationTimer !== null) {
      clearTimeout(resizeAnimationTimer);
    }

    resizeAnimationTimer = setTimeout(() => {
      revealKey.value += 1;
      resizeAnimationTimer = null;
    }, 40);
  },
);

onMounted(() => {
  updateContainerSize();

  const element = containerRef.value;

  if (!element || typeof ResizeObserver === "undefined") {
    return;
  }

  resizeObserver = new ResizeObserver(() => {
    hideTooltip();
    updateContainerSize();
  });

  resizeObserver.observe(element);
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();

  if (resizeAnimationTimer !== null) {
    clearTimeout(resizeAnimationTimer);
  }
});
</script>

<style scoped>
.multi-series-reveal {
  transform-box: fill-box;
  transform-origin: left center;
  animation: multi-series-reveal 1s cubic-bezier(0.33, 1, 0.68, 1) both;
}

@keyframes multi-series-reveal {
  from {
    transform: scaleX(0);
  }

  to {
    transform: scaleX(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .multi-series-reveal {
    animation: none;
    transform: scaleX(1);
  }
}
</style>
