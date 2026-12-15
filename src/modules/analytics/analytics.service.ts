import { Prisma } from '../../generated/prisma/client.js';
import { PaymentMethod, TransactionStatus, UserStatus } from '../../generated/prisma/enums.js';
import type { AuthUser } from '../../middlewares/auth.middleware.js';
import { ApiError } from '../../utils/ApiError.js';
import { addDays, istDateOf, type Period } from '../../utils/ist-date.js';
import { toMoney } from '../../utils/money.js';
import { scopeFor, scopeUserWhere, viewerScope, type ReportScope } from '../login-report/report-scope.js';
import { DAYS_OF_WEEK } from '../transaction/v1/transaction.schema.js';
import { userService } from '../user/user.service.js';
import { analyticsRepository } from './analytics.repository.js';
import type { AnalyticsQuery, Interval, LimitUsageQuery, TimeseriesQuery, TopQuery } from './v1/analytics.schema.js';

type StatWhere = Prisma.TransactionHourlyStatWhereInput;
type Sums = { _sum: { transactionCount: number | null; totalAmount: Prisma.Decimal | null } };
type Filters = Partial<Pick<TimeseriesQuery, 'paymentMethod' | 'agentUuid' | 'adminUuid'>>;

const HOUR_MS = 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;
const MAX_POINTS = 1000;
const ZERO = new Prisma.Decimal(0);
const STATUSES = Object.values(TransactionStatus);

const sumOf = (row?: Sums) => ({ count: row?._sum.transactionCount ?? 0, amount: row?._sum.totalAmount ?? ZERO });

const round2 = (value: number) => Math.round(value * 100) / 100;
const percent = (part: number, whole: number) => (whole ? round2((part / whole) * 100) : 0);
const change = (current: number, previous: number) => (previous ? round2(((current - previous) / previous) * 100) : null);

// The query schemas always resolve a full period.
const periodOf = (query: { period: Partial<Period> }) => query.period as Period;

const scopeStatWhere = async (scope: ReportScope): Promise<StatWhere> => {
  if (scope.kind === 'self') return { agentId: scope.userId };
  if (scope.kind === 'agentsOf') return { adminId: scope.adminId };
  if (scope.kind === 'treeOf') {
    const admins = await analyticsRepository.adminIdsOf(scope.superAdminId);
    return { adminId: { in: admins.map(({ id }) => id) } };
  }
  return {};
};

// Limited to the viewer's scope in the database itself; an agent or admin outside it is a 404.
const statWhere = async (viewer: AuthUser, { paymentMethod, agentUuid, adminUuid }: Filters, period: Period) => {
  const where: StatWhere[] = [
    await scopeStatWhere(viewerScope(viewer)),
    { hourStart: { gte: period.from, lt: period.to } },
  ];
  if (paymentMethod) where.push({ paymentMethod: { in: paymentMethod } });
  if (agentUuid) where.push({ agentId: (await userService.findManagedAgent(agentUuid, viewer)).id });
  if (adminUuid) where.push({ adminId: (await userService.findManagedAdmin(adminUuid, viewer)).id });
  return { AND: where };
};

const SUCCESS_ONLY: StatWhere = { status: TransactionStatus.success };

const totalsByStatus = async (where: StatWhere) => {
  const rows = await analyticsRepository.byStatus(where);
  const of = (status: TransactionStatus) => sumOf(rows.find((row) => row.status === status));
  const success = of(TransactionStatus.success);
  const failedCount = of(TransactionStatus.failed).count;
  const pendingCount = of(TransactionStatus.pending).count;
  const totalCount = success.count + failedCount + pendingCount;
  return {
    successAmount: toMoney(success.amount),
    successCount: success.count,
    failedCount,
    pendingCount,
    totalCount,
    successRate: percent(success.count, totalCount),
    averageAmount: toMoney(success.count ? success.amount.dividedBy(success.count) : ZERO),
  };
};

// Bucket keys: hour → the UTC instant the IST hour starts; day → IST date; week → its Monday; month → YYYY-MM.
const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
const bucketOfDate = (date: string, interval: Interval) =>
  interval === 'week' ? mondayOf(date) : interval === 'month' ? date.slice(0, 7) : date;

const bucketsOf = ({ from, to }: Period, interval: Interval) => {
  const buckets: string[] = [];
  if (interval === 'hour') {
    const first = Math.floor((from.getTime() + IST_OFFSET_MS) / HOUR_MS) * HOUR_MS - IST_OFFSET_MS;
    for (let t = first; t < to.getTime() && buckets.length <= MAX_POINTS; t += HOUR_MS) {
      buckets.push(new Date(t).toISOString());
    }
    return buckets;
  }
  const last = istDateOf(new Date(to.getTime() - 1));
  for (let date = istDateOf(from); date <= last && buckets.length <= MAX_POINTS; date = addDays(date, 1)) {
    const bucket = bucketOfDate(date, interval);
    if (buckets[buckets.length - 1] !== bucket) buckets.push(bucket);
  }
  return buckets;
};

const emptyPoint = () => ({ successAmount: ZERO, successCount: 0, failedCount: 0, pendingCount: 0 });

const top = async (rows: (Sums & { id: number })[]) => {
  const users = await analyticsRepository.findUsers(rows.map(({ id }) => id));
  return rows.map((row, index) => {
    const user = users.find(({ id }) => id === row.id);
    const { count, amount } = sumOf(row);
    return { rank: index + 1, uuid: user?.uuid ?? null, username: user?.username ?? null, amount: toMoney(amount), count };
  });
};

export const analyticsService = {
  // KPI cards: this period against the one just before it, of the same length.
  summary: async (viewer: AuthUser, query: AnalyticsQuery) => {
    const period = periodOf(query);
    const previousPeriod = { from: new Date(2 * period.from.getTime() - period.to.getTime()), to: period.from };
    const [current, previous] = await Promise.all([
      statWhere(viewer, query, period).then(totalsByStatus),
      statWhere(viewer, query, previousPeriod).then(totalsByStatus),
    ]);
    return {
      period,
      previousPeriod,
      current,
      previous,
      change: {
        successAmount: change(Number(current.successAmount), Number(previous.successAmount)),
        successCount: change(current.successCount, previous.successCount),
        totalCount: change(current.totalCount, previous.totalCount),
        averageAmount: change(Number(current.averageAmount), Number(previous.averageAmount)),
        // In percentage points, not percent.
        successRate: round2(current.successRate - previous.successRate),
      },
    };
  },

  // Line, area and bar charts over time; every bucket is present, empty ones as zero.
  timeseries: async (viewer: AuthUser, query: TimeseriesQuery) => {
    const period = periodOf(query);
    const buckets = bucketsOf(period, query.interval);
    if (buckets.length > MAX_POINTS) {
      throw ApiError.badRequest('Too many points; choose a shorter period or a longer interval');
    }

    const where = await statWhere(viewer, query, period);
    const rows =
      query.interval === 'hour'
        ? (await analyticsRepository.byHour(where)).map((row) => ({ ...row, bucket: row.hourStart.toISOString() }))
        : (await analyticsRepository.byDate(where)).map((row) => ({
            ...row,
            bucket: bucketOfDate(row.istDate.toISOString().slice(0, 10), query.interval),
          }));

    const points = new Map(buckets.map((bucket) => [bucket, emptyPoint()]));
    for (const row of rows) {
      const point = points.get(row.bucket);
      if (!point) continue;
      const { count, amount } = sumOf(row);
      if (row.status === TransactionStatus.success) {
        point.successAmount = point.successAmount.plus(amount);
        point.successCount += count;
      } else if (row.status === TransactionStatus.failed) point.failedCount += count;
      else point.pendingCount += count;
    }

    return {
      interval: query.interval,
      period,
      points: [...points].map(([bucket, point]) => ({
        bucket,
        ...point,
        successAmount: toMoney(point.successAmount),
        totalCount: point.successCount + point.failedCount + point.pendingCount,
      })),
    };
  },

  // Donut / pie of successful payments by method; every method is present, biggest first.
  byMethod: async (viewer: AuthUser, query: AnalyticsQuery) => {
    const where = await statWhere(viewer, query, periodOf(query));
    const rows = await analyticsRepository.byMethod({ AND: [where, SUCCESS_ONLY] });
    const methods = Object.values(PaymentMethod).map((paymentMethod) => ({
      paymentMethod,
      ...sumOf(rows.find((row) => row.paymentMethod === paymentMethod)),
    }));
    const totalAmount = methods.reduce((sum, { amount }) => sum.plus(amount), ZERO);
    const totalCount = methods.reduce((sum, { count }) => sum + count, 0);
    return {
      totalAmount: toMoney(totalAmount),
      totalCount,
      items: methods
        .sort((a, b) => b.amount.comparedTo(a.amount) || b.count - a.count)
        .map(({ paymentMethod, amount, count }) => ({
          paymentMethod,
          amount: toMoney(amount),
          count,
          share: percent(amount.toNumber(), totalAmount.toNumber()),
        })),
    };
  },

  // Donut of all payments by status; share is by count.
  byStatus: async (viewer: AuthUser, query: AnalyticsQuery) => {
    const rows = await analyticsRepository.byStatus(await statWhere(viewer, query, periodOf(query)));
    const statuses = STATUSES.map((status) => ({ status, ...sumOf(rows.find((row) => row.status === status)) }));
    const totalCount = statuses.reduce((sum, { count }) => sum + count, 0);
    return {
      totalCount,
      items: statuses.map(({ status, amount, count }) => ({
        status,
        amount: toMoney(amount),
        count,
        share: percent(count, totalCount),
      })),
    };
  },

  // Heatmap (day of week × IST hour) and bar charts of successful payments.
  peakHours: async (viewer: AuthUser, query: AnalyticsQuery) => {
    const where = await statWhere(viewer, query, periodOf(query));
    const rows = await analyticsRepository.byDayAndHour({ AND: [where, SUCCESS_ONLY] });

    const cells = DAYS_OF_WEEK.flatMap((dayOfWeek, day) =>
      Array.from({ length: 24 }, (_, hour) => ({
        dayOfWeek,
        hour,
        ...sumOf(rows.find((row) => row.istDayOfWeek === day && row.istHour === hour)),
      })),
    );
    const sumCells = (list: typeof cells) => ({
      count: list.reduce((sum, { count }) => sum + count, 0),
      amount: list.reduce((sum, { amount }) => sum.plus(amount), ZERO),
    });
    const byHour = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      ...sumCells(cells.filter((cell) => cell.hour === hour)),
    }));
    const byDay = DAYS_OF_WEEK.map((dayOfWeek) => ({
      dayOfWeek,
      ...sumCells(cells.filter((cell) => cell.dayOfWeek === dayOfWeek)),
    }));
    const busiest = <T extends { count: number }>(list: T[]) =>
      list.reduce<T | null>((best, item) => (item.count > (best?.count ?? 0) ? item : best), null);
    const money = <T extends { amount: Prisma.Decimal }>(item: T) => ({ ...item, amount: toMoney(item.amount) });

    return {
      cells: cells.map(money),
      maxCount: Math.max(...cells.map(({ count }) => count)),
      byHour: byHour.map(money),
      byDay: byDay.map(money),
      busiestHour: busiest(byHour)?.hour ?? null,
      busiestDay: busiest(byDay)?.dayOfWeek ?? null,
    };
  },

  // Leaderboards of successful payments, by amount.
  topAgents: async (viewer: AuthUser, query: TopQuery) => {
    const where = await statWhere(viewer, query, periodOf(query));
    const rows = await analyticsRepository.topAgents({ AND: [where, SUCCESS_ONLY] }, query.limit);
    return { items: await top(rows.map((row) => ({ ...row, id: row.agentId }))) };
  },

  topAdmins: async (viewer: AuthUser, query: TopQuery) => {
    const where = await statWhere(viewer, query, periodOf(query));
    const rows = await analyticsRepository.topAdmins({ AND: [where, SUCCESS_ONLY] }, query.limit);
    return { items: await top(rows.map((row) => ({ ...row, id: row.adminId }))) };
  },

  // Progress bars of each agent's limit, those with the least left first. Current state, not a period.
  limitUsage: async (viewer: AuthUser, { adminUuid, limit }: LimitUsageQuery) => {
    const agentWhere: Prisma.UserWhereInput[] = [scopeUserWhere(scopeFor(viewer)), { status: { not: UserStatus.deleted } }];
    if (adminUuid) agentWhere.push({ parentId: (await userService.findManagedAdmin(adminUuid, viewer)).id });

    const rows = await analyticsRepository.limitUsage(
      { totalAmount: { gt: 0 }, agent: { is: { AND: agentWhere } } },
      limit,
    );
    return {
      items: rows.map(({ agent, totalAmount, usedAmount, remainingAmount, updatedAt }) => ({
        uuid: agent.uuid,
        username: agent.username,
        totalAmount: toMoney(totalAmount),
        usedAmount: toMoney(usedAmount),
        remainingAmount: toMoney(remainingAmount),
        usedPercent: percent(usedAmount.toNumber(), totalAmount.toNumber()),
        updatedAt,
      })),
    };
  },
};
