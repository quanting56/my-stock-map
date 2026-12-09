// ===============
// 一般數值 Number
// ===============

const numberFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: true,
  maximumFractionDigits: 2,
});

/** 格式化一般數值，例如 `1234.5` → `1,234.5`。 */
export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

// ===============
// 數量 Quantity
// ===============

const quantityFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: true,
  maximumFractionDigits: 0,
});

/** 格式化持股數量，例如 `1675` → `1,675`。 */
export function formatQuantity(value: number): string {
  return quantityFormatter.format(value);
}

// ===============
// 價格 Price
// ===============

const priceFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 格式化單位價格，例如 `1460` → `1460.00`。 */
export function formatPrice(value: number): string {
  return priceFormatter.format(value);
}

// ===============
// 金額 Amount
// ===============

const amountFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: true,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 格式化一般金額，例如 `42963.75` → `42,963.75`。 */
export function formatAmount(value: number): string {
  return amountFormatter.format(value);
}

const signedAmountFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: true,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "always",
});

/** 格式化帶正負號的金額，例如 `77200` → `+77,200.00`。 */
export function formatSignedAmount(value: number): string {
  return signedAmountFormatter.format(value);
}

// ===============
// 百分比 Percentage
// ===============

const percentageFormatterCache = new Map<number, Intl.NumberFormat>();

function getPercentageFormatter(fractionDigits: number): Intl.NumberFormat {
  const cachedFormatter = percentageFormatterCache.get(fractionDigits);

  if (cachedFormatter) {
    return cachedFormatter;
  }

  const formatter = new Intl.NumberFormat("zh-TW", {
    useGrouping: true,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });

  percentageFormatterCache.set(fractionDigits, formatter);

  return formatter;
}

/** 格式化百分比，可指定小數位數，例如 `0.442813` → `44.28%`。 */
export function formatPercentage(value: number, fractionDigits = 2): string {
  return `${getPercentageFormatter(fractionDigits).format(value * 100)}%`;
}

const signedPercentageFormatter = new Intl.NumberFormat("zh-TW", {
  useGrouping: true,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: "always",
});

/** 格式化帶正負號的百分比，例如 `0.16` → `+16.00%`。 */
export function formatSignedPercentage(value: number): string {
  return `${signedPercentageFormatter.format(value * 100)}%`;
}
