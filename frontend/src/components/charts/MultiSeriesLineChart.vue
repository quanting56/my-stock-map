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
        <path
          v-for="line in chartLayout.lines"
          :key="line.key"
          :d="line.path"
          :stroke="line.color"
          pathLength="1"
          stroke-width="2"
          stroke-linejoin="round"
          stroke-linecap="round"
          class="multi-series-line pointer-events-none fill-none"
        ></path>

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
        v-for="item in validSeries"
        :key="item.id"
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
            {{ formatDate(hoveredDatum.date) }}
          </div>

          <div
            v-for="item in validSeries"
            :key="item.id"
          >
            <span :style="{ color: item.color }">●</span>
            {{ item.label }}：{{ getDisplayValue(hoveredDatum, item.id) }}
          </div>
        </div>
      </slot>
    </BaseTooltip>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import * as d3 from "d3";

import { formatDate } from "@/utils/format/date";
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
  }>(),
  {
    yMax: 0,
    hideValues: false,
    yAxisFormatter: formatNumber,
    emptyText: "暫無足夠的資料",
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

/** 計算圖表尺寸、比例尺、刻度與 SVG path。 */
const chartLayout = computed(() => {
  const { width, height } = containerSize.value;
  const data = validData.value;

  if (
    data.length < 2
    || validSeries.value.length === 0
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

  const validValues = data.flatMap((datum) =>
    validSeries.value.flatMap((series) => {
      const value = datum.values[series.id];

      return typeof value === "number" && Number.isFinite(value) ? [value] : [];
    }),
  );

  if (validValues.length === 0) {
    return null;
  }

  const plotRight = width - MARGIN.right;
  const plotBottom = height - MARGIN.bottom;

  const plotWidth = plotRight - MARGIN.left;
  const plotHeight = plotBottom - MARGIN.top;

  const xScale = d3
    .scaleTime()
    .domain([firstDatum.date, lastDatum.date])
    .range([MARGIN.left, plotRight])
    .nice();

  const minValue = d3.min(validValues) ?? 0;
  const maxValue = d3.max(validValues) ?? 0;

  const customMax = Number.isFinite(props.yMax) ? props.yMax : 0;

  const yScale = d3
    .scaleLinear()
    .domain([Math.min(0, minValue), Math.max(1, maxValue, customMax)])
    .range([plotBottom, MARGIN.top])
    .nice();

  const lineGenerator = d3
    .line<LinePoint>()
    .defined((point) => point.value !== null && Number.isFinite(point.value))
    .x((point) => xScale(point.date))
    .y((point) => yScale(point.value ?? 0))
    .curve(d3.curveMonotoneX);

  const lines = validSeries.value
    .map((series) => {
      const points: LinePoint[] = data.map((datum) => ({
        date: datum.date,
        value: datum.values[series.id] ?? null,
      }));

      return {
        key: `${series.id}-${firstDatum.date.getTime()}-${lastDatum.date.getTime()}-${data.length}`,
        color: series.color,
        path: lineGenerator(points) ?? "",
      };
    })
    .filter((line) => line.path.length > 0);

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

  const points = validSeries.value.flatMap((series) => {
    const value = datum.values[series.id];

    if (typeof value !== "number" || !Number.isFinite(value)) {
      return [];
    }

    return [
      {
        id: series.id,
        color: series.color,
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

/** 預設 Tooltip 的數值文字。 */
function getDisplayValue(datum: MultiSeriesLineDatum, id: string): string {
  if (props.hideValues) {
    return "＊＊＊";
  }

  const value = datum.values[id];

  return typeof value === "number" && Number.isFinite(value) ? props.yAxisFormatter(value) : "—";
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

// 外部資料、序列或隱私設定變更時，清除舊 Hover
watch([() => props.data, () => props.series, () => props.hideValues], hideTooltip);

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
});
</script>

<style scoped>
.multi-series-line {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: multi-series-line-draw 1s cubic-bezier(0.33, 1, 0.68, 1) forwards;
}

@keyframes multi-series-line-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .multi-series-line {
    animation: none;
    stroke-dashoffset: 0;
  }
}
</style>
