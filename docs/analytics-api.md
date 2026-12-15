# Payment Analytics: Frontend Guide

APIs that return data ready for charts, for every portal: agent, admin, super admin and the main super admin. Every response is already shaped for its chart: buckets with no payments come back as zeros, every payment method and status is always present, and totals and shares are computed for you. The frontend only maps fields to the chart.

Recommended library: **[Apache ECharts](https://echarts.apache.org/)** (`npm i echarts echarts-for-react`, or `vue-echarts` for Vue). Every chart below includes a ready ECharts `option`.

---

## 1. Rules for every request

- **Auth:** `Authorization: Bearer <ACCESS_TOKEN>`, the same as every other portal API.
- **What each person sees** (enforced by the backend, so there's nothing to filter on the frontend):

| Who | Sees |
|---|---|
| Agent | Their own payments |
| Admin | Their agents |
| Super admin | Their admins and those admins' agents |
| Main super admin | Everyone |

- **Money** is a string with 2 decimals (`"12600.50"`). Use `Number(x)` only to draw. To show it, format the string: `new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(x))`.
- **Times:** `period.from` / `period.to` and hourly `bucket`s are UTC ISO instants, so show them in IST. Day, week and month `bucket`s are already IST dates (`2026-12-14`, `2026-12`). Hours and days of week (peak hours) are IST.
- **Counts** are plain numbers. **Percents** (`share`, `successRate`, `usedPercent`, `change.*`) are numbers with up to 2 decimals, `0–100`.
- **Data is hourly:** charts count whole IST hours. A date-time `from`/`to` is fine, but charts start at the hour it falls in.

### Common filters (all chart APIs except limit-usage)

Use only **one** of `range`, `date`, or `from`+`to`. With none of them, **the last 30 days** is used.

| Query | Rules | Example |
|---|---|---|
| `range` | `today`, `yesterday`, `last_7_days`, `last_30_days`, `this_month`, `last_month` | `this_month` |
| `date` | One whole IST day | `2026-12-14` |
| `from`, `to` | **Both required.** A date (whole day, `to` included) or a date-time | `2026-12-01`, `2026-12-14` |
| `paymentMethod` | One or more methods, comma-separated | `upi,card` |
| `agentUuid` | Admin and super admin portals: one agent only | |
| `adminUuid` | Super admin portal: one admin's agents only | |

| Status | `error.code` | `message` |
|---|---|---|
| 400 | `VALIDATION_ERROR` | `Use only one of: range, date, or from/to`, `Give both from and to`, `From must be before to` |
| 404 | `NOT_FOUND` | `Agent not found` / `Admin not found` (not one you manage) |

---

## 2. API list

`{base}` is `/api/v1/agent`, `/api/v1/admin` or `/api/v1/super-admin`.

| # | API | Agent | Admin | Super admin / Main | Chart |
|---|---|---|---|---|---|
| 1 | `GET {base}/analytics/summary` | ✓ | ✓ | ✓ | KPI cards |
| 2 | `GET {base}/analytics/timeseries` | ✓ | ✓ | ✓ | Area line + stacked bars |
| 3 | `GET {base}/analytics/by-method` | ✓ | ✓ | ✓ | Ranked horizontal bars |
| 4 | `GET {base}/analytics/by-status` | ✓ | ✓ | ✓ | Segmented bar |
| 5 | `GET {base}/analytics/peak-hours` | ✓ | ✓ | ✓ | Heatmap + 2 bar charts |
| 6 | `GET {base}/analytics/top-agents` | | ✓ | ✓ | Leaderboard |
| 7 | `GET {base}/analytics/top-admins` | | | ✓ | Leaderboard |
| 8 | `GET {base}/analytics/limit-usage` | | ✓ | ✓ | Meter list |

**Load them in parallel** (`Promise.all`) with the same filters, so the whole dashboard updates together when a filter changes.

---

## 3. Colors and chart style

Use these as CSS variables (and read them into ECharts), so dark mode is one switch.

| Role | Light | Dark | Used for |
|---|---|---|---|
| Surface (card) | `#ffffff` | `#191919` | Chart background |
| Page | `#f9f9f9` | `#0b0b0b` | Behind the cards |
| Primary text | `#191919` | `#efefef` | Values, titles |
| Secondary text | `#666666` | `#9c9c9c` | Axis labels, legends, subtitles |
| Gridline | `#e7e7e7` | `#303030` | Hairline grid |
| Axis line | `#c2c2c2` | `#474747` | Baseline |
| **Primary series (blue)** | `#257de0` | `#338ced` | Amount line/area, method bars, leaderboard bars |
| **Success** | `#0aac23` | `#0aac23` | `success` |
| **Failed** | `#dc3c3d` | `#dc3c3d` | `failed` |
| **Pending** | `#fbb315` | `#fbb315` | `pending` |
| Up (good) delta text | `#006c10` | `#53c556` | `▲ 12.5%` |
| Down delta text | `#dc3c3d` | `#eb6263` | `▼ 4.1%` |
| Heatmap ramp (blue, low → high) | `#cce3fd → #9dc8f7 → #519ced → #2370cd → #0e3d7e` | same | Peak hours |

```css
.dashboard {
  --surface: #ffffff; --page: #f9f9f9; --text: #191919; --text-2: #666666;
  --grid: #e7e7e7; --axis: #c2c2c2; --primary: #257de0;
  --success: #0aac23; --failed: #dc3c3d; --pending: #fbb315;
  --up: #006c10; --down: #dc3c3d;
}
[data-theme="dark"] .dashboard {
  --surface: #191919; --page: #0b0b0b; --text: #efefef; --text-2: #9c9c9c;
  --grid: #303030; --axis: #474747; --primary: #338ced; --up: #53c556; --down: #eb6263;
}
```

```js
// Read once per render (and again when the theme changes).
const css = (name) => getComputedStyle(document.querySelector('.dashboard')).getPropertyValue(name).trim();
const C = {
  surface: css('--surface'), text: css('--text'), text2: css('--text-2'), grid: css('--grid'), axis: css('--axis'),
  primary: css('--primary'), success: css('--success'), failed: css('--failed'), pending: css('--pending'),
};
const STATUS_COLOR = { success: C.success, failed: C.failed, pending: C.pending };
const STATUS_LABEL = { success: 'Success', failed: 'Failed', pending: 'Pending' };
const METHOD_LABEL = { cash: 'Cash', upi: 'UPI', card: 'Card', net_banking: 'Net banking', wallet: 'Wallet', cheque: 'Cheque', bank_transfer: 'Bank transfer' };
const inr = (v) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(v));
const inrShort = (v) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(v); // 12.6K, 1.2L style axis

// Shared look for every chart: thin, quiet axes and grid, a tooltip on hover.
const base = {
  backgroundColor: 'transparent',
  textStyle: { fontFamily: 'inherit', color: C.text2 },
  grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
  tooltip: { backgroundColor: C.surface, borderColor: C.grid, textStyle: { color: C.text } },
  animationDuration: 400,
};
const axisStyle = {
  axisLine: { lineStyle: { color: C.axis } },
  axisTick: { show: false },
  axisLabel: { color: C.text2 },
  splitLine: { lineStyle: { color: C.grid } },
};
```

**Style rules that keep it professional:**
- **One y-axis per chart.** Amount and count never share a chart; that's why there are two time charts.
- **Status always pairs its color with its label** (legend, tooltip, or an icon: ✓ success, ✕ failed, ⏱ pending), so it never relies on color alone.
- **Thin marks:** 2px lines, bars with `borderRadius: [4, 4, 0, 0]` and `barMaxWidth: 28`, and a 2px surface-colored gap between stacked segments (`itemStyle.borderColor: C.surface, borderWidth: 2`).
- **Labels are selective:** label the latest or highest value, not every point.
- **Every chart has a table view** (a "Table" toggle on the card) built from the same `data`.
- **Loading:** a skeleton in the card's shape. **Empty** (every count is 0): hide the chart and show "No payments in this period" with the period's dates.

---

## 4. APIs and charts

### 4.1 Summary → KPI cards

`GET {base}/analytics/summary?range=last_30_days`

```bash
curl --location 'http://localhost:5000/api/v1/admin/analytics/summary?range=last_30_days' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "period": { "from": "2026-11-14T18:30:00.000Z", "to": "2026-12-14T18:30:00.000Z" },
    "previousPeriod": { "from": "2026-10-15T18:30:00.000Z", "to": "2026-11-14T18:30:00.000Z" },
    "current": {
      "successAmount": "12600.50",
      "successCount": 52,
      "failedCount": 1,
      "pendingCount": 17,
      "totalCount": 70,
      "successRate": 74.29,
      "averageAmount": "242.32"
    },
    "previous": {
      "successAmount": "2600.00",
      "successCount": 9,
      "failedCount": 0,
      "pendingCount": 3,
      "totalCount": 12,
      "successRate": 75,
      "averageAmount": "288.89"
    },
    "change": {
      "successAmount": 384.63,
      "successCount": 477.78,
      "totalCount": 483.33,
      "averageAmount": -16.12,
      "successRate": -0.71
    }
  }
}
```

| Field | Meaning |
|---|---|
| `previousPeriod` | The period of the same length just before (last 30 days vs the 30 before) |
| `successAmount` | Money received (success only) |
| `successRate` | `successCount / totalCount × 100` |
| `averageAmount` | Average successful payment |
| `change.*` | % change from the previous period. **`null` when the previous value was 0**: show "New" or "—" |
| `change.successRate` | The difference in **percentage points** (74.29 − 75 = −0.71 pts) |

**Cards** (no chart library needed):
```
┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
│ Collected            │ │ Payments             │ │ Success rate         │ │ Average payment      │
│ ₹12,600.50           │ │ 70                   │ │ 74.3%                │ │ ₹242.32              │
│ ▲ 384.6% vs prev 30d │ │ ▲ 483.3%             │ │ ▼ 0.7 pts            │ │ ▼ 16.1%              │
│                      │ │ ✓52  ✕1  ⏱17         │ │                      │ │                      │
└──────────────────────┘ └──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```
- Up arrow in `--up` and down in `--down`. For every card shown here, higher is better.
- Tooltip on the delta: "Previous period: 15 Oct – 14 Nov: ₹2,600.00".
- An optional sparkline in each card: `successAmount` / `totalCount` from the timeseries (4.2), drawn as a 2px line with no axes.

### 4.2 Timeseries → amount area chart + status stacked bars

`GET {base}/analytics/timeseries?range=last_7_days&interval=day`

| Query | Rules |
|---|---|
| `interval` | `hour`, `day` (default), `week` (weeks start Monday), `month` |

At most **1000 points** per request, otherwise you get 400 `Too many points; choose a shorter period or a longer interval`. Pick the interval from the period:

| Period | Interval |
|---|---|
| `today`, `yesterday`, one `date` | `hour` |
| up to ~90 days | `day` |
| up to ~1 year | `week` |
| longer | `month` |

```bash
curl --location 'http://localhost:5000/api/v1/agent/analytics/timeseries?range=today&interval=hour' \
--header 'Authorization: Bearer <ACCESS_TOKEN>'
```

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "interval": "day",
    "period": { "from": "2026-12-07T18:30:00.000Z", "to": "2026-12-14T18:30:00.000Z" },
    "points": [
      { "bucket": "2026-12-08", "successAmount": "650.00", "successCount": 3, "failedCount": 1, "pendingCount": 0, "totalCount": 4 },
      { "bucket": "2026-12-13", "successAmount": "300.00", "successCount": 1, "failedCount": 1, "pendingCount": 1, "totalCount": 3 },
      { "bucket": "2026-12-14", "successAmount": "700.50", "successCount": 4, "failedCount": 1, "pendingCount": 1, "totalCount": 6 }
    ]
  }
}
```
(Shortened. Every bucket of the period is present, in order.)

| `interval` | `bucket` | Label it as |
|---|---|---|
| `hour` | `2026-12-14T11:30:00.000Z` (UTC start of the IST hour) | `5 PM` (`toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric' })`) |
| `day` | `2026-12-14` | `14 Dec` |
| `week` | `2026-12-07` (the Monday) | `Week of 7 Dec` |
| `month` | `2026-12` | `Dec 2026` |

```js
const label = (bucket, interval) => {
  if (interval === 'hour') return new Date(bucket).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric' });
  if (interval === 'month') return new Date(`${bucket}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const d = new Date(`${bucket}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return interval === 'week' ? `Week of ${d}` : d;
};
```

**Chart A: Collected amount (area line)**
```js
const amountOption = ({ interval, points }) => ({
  ...base,
  tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: C.axis } },
    valueFormatter: (v) => inr(v) },
  xAxis: { type: 'category', boundaryGap: false, data: points.map((p) => label(p.bucket, interval)), ...axisStyle, splitLine: { show: false } },
  yAxis: { type: 'value', ...axisStyle, axisLine: { show: false }, axisLabel: { color: C.text2, formatter: (v) => '₹' + inrShort(v) } },
  series: [{
    name: 'Collected', type: 'line', smooth: 0.3, showSymbol: false, symbolSize: 8,
    data: points.map((p) => Number(p.successAmount)),
    lineStyle: { width: 2, color: C.primary }, itemStyle: { color: C.primary },
    areaStyle: { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
      { offset: 0, color: C.primary + '40' }, { offset: 1, color: C.primary + '00' } ]) },
    emphasis: { focus: 'series' },
  }],
});
```

**Chart B: Payments by status (stacked bars)**, from the same `points`:
```js
const statusBarsOption = ({ interval, points }) => ({
  ...base,
  legend: { top: 0, right: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: C.text2 } },
  tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' } },
  xAxis: { type: 'category', data: points.map((p) => label(p.bucket, interval)), ...axisStyle, splitLine: { show: false } },
  yAxis: { type: 'value', minInterval: 1, ...axisStyle, axisLine: { show: false } },
  series: ['success', 'failed', 'pending'].map((status, i, all) => ({
    name: STATUS_LABEL[status], type: 'bar', stack: 'count', barMaxWidth: 28,
    data: points.map((p) => p[`${status}Count`]),
    itemStyle: { color: STATUS_COLOR[status], borderColor: C.surface, borderWidth: 1,
      borderRadius: i === all.length - 1 ? [4, 4, 0, 0] : 0 },
    emphasis: { focus: 'series' },
  })),
});
```
Put Chart A and Chart B one above the other with the same x-axis (or as tabs: "Amount | Count").

### 4.3 By method → ranked horizontal bars

`GET {base}/analytics/by-method?range=this_month`

Successful payments only. All 7 methods are always present, sorted by amount, biggest first.

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "totalAmount": "17250.50",
    "totalCount": 70,
    "items": [
      { "paymentMethod": "upi", "amount": "4600.50", "count": 18, "share": 26.67 },
      { "paymentMethod": "net_banking", "amount": "4250.00", "count": 17, "share": 24.64 },
      { "paymentMethod": "cash", "amount": "4150.00", "count": 17, "share": 24.06 },
      { "paymentMethod": "card", "amount": "3950.00", "count": 17, "share": 22.9 },
      { "paymentMethod": "wallet", "amount": "300.00", "count": 1, "share": 1.74 },
      { "paymentMethod": "cheque", "amount": "0.00", "count": 0, "share": 0 },
      { "paymentMethod": "bank_transfer", "amount": "0.00", "count": 0, "share": 0 }
    ]
  }
}
```
`share` is the % of `totalAmount`.

Use ranked bars, not a pie or donut: methods often have close values, and bars on one baseline show the difference clearly.
```js
const methodOption = ({ items }) => {
  const rows = [...items].reverse(); // ECharts draws the y-axis bottom-up; keep the biggest on top
  return {
    ...base,
    grid: { ...base.grid, top: 8, right: 120 },
    tooltip: { ...base.tooltip, trigger: 'item',
      formatter: ({ dataIndex }) => { const r = rows[dataIndex];
        return `${METHOD_LABEL[r.paymentMethod]}<br/>${inr(r.amount)} · ${r.count} payments · ${r.share}%`; } },
    xAxis: { type: 'value', show: false },
    yAxis: { type: 'category', data: rows.map((r) => METHOD_LABEL[r.paymentMethod]), ...axisStyle, axisLine: { show: false } },
    series: [{
      type: 'bar', barMaxWidth: 18, data: rows.map((r) => Number(r.amount)),
      itemStyle: { color: C.primary, borderRadius: [0, 4, 4, 0] },
      showBackground: true, backgroundStyle: { color: C.grid, borderRadius: [0, 4, 4, 0] },
      label: { show: true, position: 'right', color: C.text,
        formatter: ({ dataIndex }) => `${inr(rows[dataIndex].amount)}  ${rows[dataIndex].share}%` },
    }],
  };
};
```
To keep the card short, you may hide methods with `count: 0` behind a "Show all" link.

### 4.4 By status → segmented bar

`GET {base}/analytics/by-status?range=this_month`

All payments, by status. `share` is the % of `totalCount`.

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "totalCount": 35,
    "items": [
      { "status": "pending", "amount": "10.00", "count": 1, "share": 2.86 },
      { "status": "success", "amount": "4350.00", "count": 17, "share": 48.57 },
      { "status": "failed", "amount": "4100.00", "count": 17, "share": 48.57 }
    ]
  }
}
```

**Tall segmented bar** (one whole split into 3 parts, read at a glance):
```
Payments by status                                    35 payments
┌───────────────────────────┬───────────────────────────┬─┐
│ 48.6%                     │ 48.6%                     │ │
└───────────────────────────┴───────────────────────────┴─┘
■ ✓ Success 17 · ₹4,350   ■ ✕ Failed 17 · ₹4,100   ■ ⏱ Pending 1 · ₹10
```
```js
const ORDER = ['success', 'failed', 'pending'];
const statusOption = ({ items }) => {
  const byStatus = Object.fromEntries(items.map((i) => [i.status, i]));
  return {
    ...base,
    grid: { left: 0, right: 0, top: 0, bottom: 0 },
    tooltip: { ...base.tooltip, trigger: 'item',
      formatter: ({ seriesName, seriesIndex }) => { const r = byStatus[ORDER[seriesIndex]];
        return `${seriesName}<br/>${r.count} payments · ${r.share}% · ${inr(r.amount)}`; } },
    legend: { show: false }, // render the legend row above as HTML with icon + label + count
    xAxis: { type: 'value', max: 100, show: false },
    yAxis: { type: 'category', data: [''], show: false },
    series: ORDER.map((status, i) => ({
      name: STATUS_LABEL[status], type: 'bar', stack: 'all', barWidth: 40,
      data: [byStatus[status].share],
      itemStyle: { color: STATUS_COLOR[status], borderColor: C.surface, borderWidth: 2,
        borderRadius: i === 0 ? [4, 0, 0, 4] : i === ORDER.length - 1 ? [0, 4, 4, 0] : 0 },
      label: { show: byStatus[status].share >= 8, position: 'inside', formatter: '{c}%',
        color: status === 'pending' ? '#0b0b0b' : '#ffffff' },
    })),
  };
};
```
(Text on the yellow `pending` segment is dark. On the others it's white.)

### 4.5 Peak hours → heatmap + by-hour and by-day bars

`GET {base}/analytics/peak-hours?range=last_30_days`

Successful payments by IST day of week × IST hour.

**200 OK** (shortened)
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "cells": [
      { "dayOfWeek": "sun", "hour": 0, "count": 0, "amount": "0.00" },
      { "dayOfWeek": "sun", "hour": 1, "count": 2, "amount": "450.00" }
    ],
    "maxCount": 6,
    "byHour": [
      { "hour": 0, "count": 3, "amount": "700.00" },
      { "hour": 17, "count": 9, "amount": "2150.50" }
    ],
    "byDay": [
      { "dayOfWeek": "sun", "count": 5, "amount": "1250.00" },
      { "dayOfWeek": "mon", "count": 16, "amount": "3850.50" }
    ],
    "busiestHour": 17,
    "busiestDay": "mon"
  }
}
```

| Field | Meaning |
|---|---|
| `cells` | Always 168 (7 days × 24 hours), in order `sun 0…23, mon 0…23, …` |
| `maxCount` | The highest cell `count`: the top of the color scale |
| `byHour` | Always 24 rows (0–23) |
| `byDay` | Always 7 rows, `sun` to `sat` |
| `busiestHour`, `busiestDay` | The highest by count. `null` when there are no payments. |

**Headline:** "Busiest: **Mondays, 5–6 PM**" from `busiestDay` and `busiestHour`.

**Heatmap** (week starts Monday, top to bottom):
```js
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_LABEL = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };
const hourLabel = (h) => `${h % 12 || 12}${h < 12 ? 'a' : 'p'}`;

const heatmapOption = ({ cells, maxCount }) => ({
  ...base,
  grid: { left: 40, right: 8, top: 8, bottom: 56 },
  tooltip: { ...base.tooltip, trigger: 'item',
    formatter: ({ data: [h, d, count, amount] }) =>
      `${DAY_LABEL[DAYS[d]]}, ${hourLabel(h)}–${hourLabel((h + 1) % 24)}<br/>${count} payments · ${inr(amount)}` },
  xAxis: { type: 'category', data: Array.from({ length: 24 }, (_, h) => hourLabel(h)), ...axisStyle,
    axisLine: { show: false }, splitArea: { show: false } },
  yAxis: { type: 'category', inverse: true, data: DAYS.map((d) => DAY_LABEL[d]), ...axisStyle, axisLine: { show: false } },
  visualMap: { min: 0, max: Math.max(maxCount, 1), calculable: false, orient: 'horizontal', left: 'center', bottom: 0,
    itemWidth: 12, itemHeight: 160, textStyle: { color: C.text2 }, text: ['More', 'Less'],
    inRange: { color: ['#cce3fd', '#9dc8f7', '#519ced', '#2370cd', '#0e3d7e'] } },
  series: [{
    type: 'heatmap',
    data: cells.map((c) => [c.hour, DAYS.indexOf(c.dayOfWeek), c.count, c.amount]),
    itemStyle: { borderColor: C.surface, borderWidth: 2, borderRadius: 3 },
    emphasis: { itemStyle: { borderColor: C.text, borderWidth: 1 } },
  }],
});
```
Cells with `count: 0` take the lightest step, so the grid stays complete. On mobile, swap the axes (hours down, days across).

**By hour** (24 columns) and **by day** (7 columns): one-color bars, with the busiest highlighted:
```js
const peakBarsOption = (rows, key, labelOf, busiest) => ({
  ...base,
  tooltip: { ...base.tooltip, trigger: 'axis', axisPointer: { type: 'shadow' },
    formatter: ([p]) => { const r = rows[p.dataIndex]; return `${labelOf(r[key])}<br/>${r.count} payments · ${inr(r.amount)}`; } },
  xAxis: { type: 'category', data: rows.map((r) => labelOf(r[key])), ...axisStyle, splitLine: { show: false } },
  yAxis: { type: 'value', minInterval: 1, ...axisStyle, axisLine: { show: false } },
  series: [{
    type: 'bar', barMaxWidth: 28,
    data: rows.map((r) => ({ value: r.count,
      itemStyle: { color: r[key] === busiest ? C.primary : C.primary + '66', borderRadius: [4, 4, 0, 0] } })),
  }],
});
// peakBarsOption(data.byHour, 'hour', hourLabel, data.busiestHour)
// peakBarsOption(DAYS.map((d) => data.byDay.find((r) => r.dayOfWeek === d)), 'dayOfWeek', (d) => DAY_LABEL[d], data.busiestDay)
```

**Click to drill down:** clicking a heatmap cell opens the Transactions page filtered to it: `?dayOfWeek=mon&hourFrom=17&hourTo=17` plus the same date filter (see `payments-api.md` 4.4).

### 4.6 Top agents → leaderboard (admin, super admin)

`GET {base}/analytics/top-agents?range=this_month&limit=10`

| Query | Rules |
|---|---|
| `limit` | 1–50, default 10 |
| `adminUuid` | Super admins: only one admin's agents |

Successful payments, ranked by amount.

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "items": [
      { "rank": 1, "uuid": "0f6eecad-e5c4-47ae-ab05-7b6023e2be04", "username": "amit.agent", "amount": "12600.50", "count": 52 },
      { "rank": 2, "uuid": "88054e3d-c731-43bf-9d85-02d997b70447", "username": "neha.agent", "amount": "4350.00", "count": 17 }
    ]
  }
}
```
Agents with no successful payments in the period aren't listed.

**Leaderboard** (HTML list, no chart library needed):
```
#  Agent          Collected                         Payments
1  amit.agent     ██████████████████████  ₹12,600    52
2  neha.agent     ████████                ₹4,350     17
```
- Bar width = `amount / items[0].amount × 100%`, in `--primary` on a `--grid` track, 6px tall with rounded ends.
- Clicking a row opens the agent's details (with `agentUuid` on every chart and on Transactions).

### 4.7 Top admins → leaderboard (super admin, main super admin)

`GET /api/v1/super-admin/analytics/top-admins?range=this_month&limit=10`

The same as 4.6, but each row is an admin: the total of all their agents. Clicking a row sets `adminUuid` on the whole dashboard.

### 4.8 Limit usage → meter list (admin, super admin)

`GET {base}/analytics/limit-usage?limit=10`

This is the **current** state of each agent's payment limit, not a period, so it takes no date filters.

| Query | Rules |
|---|---|
| `limit` | 1–50, default 10 |
| `adminUuid` | Super admins: only one admin's agents |

Agents with the least remaining come first. Agents without a limit, and deleted agents, aren't listed.

**200 OK**
```json
{
  "success": true,
  "message": "Analytics retrieved successfully",
  "data": {
    "items": [
      {
        "uuid": "88054e3d-c731-43bf-9d85-02d997b70447",
        "username": "neha.agent",
        "totalAmount": "40000.00",
        "usedAmount": "5100.00",
        "remainingAmount": "34900.00",
        "usedPercent": 12.75,
        "updatedAt": "2026-12-14T11:45:45.615Z"
      }
    ]
  }
}
```

**Meter list** (HTML):
```
Running low on limit
neha.agent    ███░░░░░░░░░░░░░░  ₹34,900 left of ₹40,000
amit.agent    ███████████████░░  ⚠ ₹1,200 left of ₹10,000
```
- Fill = `usedPercent`. The track is `--grid`, 8px tall, with rounded ends.
- Fill color: `--primary` below 75%, `--pending` from 75% with a "⚠ Low" label, and `--failed` from 90% with a "Almost used up" label. Always show the text label, not just the color.
- Clicking a row opens the agent's Payment limit page (Add limit).

---

## 5. Dashboard layouts

**Filter bar** (one row, above all charts; applies to all of them):
```
[Today] [Yesterday] [7 days] [30 days ●] [This month] [Last month] [📅 Custom…]   Method: [All ▾]   (Admin ▾) (Agent ▾)
```
- Range chips send `range`. Custom sends `from` + `to` (dates).
- Keep the filters in the URL query, so a refresh or shared link shows the same view.
- When the range changes, choose `interval` with the table in 4.2.

**Agent dashboard**
```
[ KPI: Collected | Payments | Success rate | Average ]                    ← 4.1
[ Collected over time (area)                                ]             ← 4.2 A
[ Payments by status (stacked bars)                         ]             ← 4.2 B
[ By method (ranked bars)        ] [ By status (segmented bar) ]          ← 4.3, 4.4
[ Peak hours heatmap                                        ]             ← 4.5
[ By hour (bars)                 ] [ By day (bars)             ]          ← 4.5
```

**Admin dashboard**: the agent dashboard plus a row of `[ Top agents (4.6) ] [ Running low on limit (4.8) ]` under the KPIs, and an Agent dropdown in the filter bar.

**Super admin / main super admin dashboard**: the admin dashboard plus `[ Top admins (4.7) ]` next to Top agents, and an Admin dropdown (selecting one narrows every chart, and the Agent dropdown, to that admin).

**Responsive:** two-column rows become one column below 1024px. Call `chart.resize()` on container resize (`ResizeObserver`), and `chart.dispose()` on unmount.

**Accessibility:** each card has a title (`<h3>`) and a "Table" toggle that shows the same data as a table. Use `aria-label` on the chart container with a one-line summary ("Collected ₹12,600.50 in the last 30 days, up 384.6%").

---

## 6. Backend notes

- The charts read `transaction_hourly_stats` (one row per agent, IST hour, method and status), never the full `transactions` table, so every chart stays fast however many payments there are. The `transactions_after_insert` trigger keeps it up to date in the same database transaction as the payment. See `payments-api.md` section 7.
- To get test data, use the test payment API (`payments-api.md` 4.5) with `DUMMY_PAYMENT_API_ENABLED="true"`. Use `status` to add failed and pending payments.
