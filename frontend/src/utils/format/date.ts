import * as d3 from "d3";

/** 一般日期，例如 2024/05/23。 */
export const formatDate = d3.timeFormat("%Y/%m/%d");

/** 日期與英文星期縮寫，例如 2024/05/23 (Thu.)。 */
export const formatDateWithWeekday = d3.timeFormat("%Y/%m/%d (%a.)");
