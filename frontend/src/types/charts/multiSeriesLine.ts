/** 多序列折線圖的單筆時間資料。 */
export interface MultiSeriesLineDatum {
  date: Date;
  values: Readonly<Record<string, number | null>>;

  /** 選用的彙總數值，供使用端自訂 Tooltip 使用。 */
  total?: number;
}

/** 每條折線的識別碼、名稱及顏色。 */
export interface MultiSeriesLineSeries {
  id: string;
  label: string;
  color: string;
}
