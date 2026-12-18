import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAlerts,
  buildCsv,
  buildDailyTimeline,
  buildServiceBars,
  filterByDateRange,
  filterRecords,
  getDateWindow,
  getRecordStatusFlags,
  isSuspiciousPaymentsRecord,
  paginateRecords,
  sortRecords,
  summarizeRecords,
} from '../src/utils/analytics.ts';
import type { UsageRecord } from '../src/types/index.ts';

const sample: UsageRecord[] = [
  { service: 'payments-api', date: '2026-10-19', region: 'ap-south-1', requests: 588035, errors: 737, p95Ms: 46, costUsd: 147.03 },
  { service: 'payments-api', date: '2026-10-19', region: 'ap-south-1', requests: 95398, errors: 445, p95Ms: 183, costUsd: 96.98 },
  { service: 'search', date: '2026-10-09', region: 'ap-southeast-1', requests: 273809, errors: 1695, p95Ms: 248, costUsd: -130.28 },
  { service: 'auth-api', date: '2026-10-15', region: 'ap-south-1', requests: 179434, errors: 425, p95Ms: null, costUsd: 42.26 },
  { service: 'auth-api', date: '2026-10-09', region: 'ap-south-1', requests: 162174, errors: 306, p95Ms: 106, costUsd: 37.01 },
];

test('buildDailyTimeline sorts chronologically and excludes negative costs', () => {
  const timeline = buildDailyTimeline(sample);
  assert.deepEqual(
    timeline.map((p) => p.date),
    ['2026-10-09', '2026-10-15', '2026-10-19'],
  );
  assert.equal(timeline[0].requests, 273809 + 162174);
  assert.equal(timeline[0].errors, 1695 + 306);
  assert.equal(timeline[0].costUsd, 37.01);
  assert.equal(timeline[2].costUsd, 244.01);
});

test('buildServiceBars aggregates and sorts descending by requests', () => {
  const bars = buildServiceBars(sample);
  assert.deepEqual(
    bars.map((b) => b.service),
    ['payments-api', 'auth-api', 'search'],
  );
  assert.equal(bars[0].requests, 588035 + 95398);
  assert.equal(bars[2].costUsd, 0);
});

test('isSuspiciousPaymentsRecord and getRecordStatusFlags classify records accurately', () => {
  assert.equal(isSuspiciousPaymentsRecord(sample[0]), true);
  assert.equal(isSuspiciousPaymentsRecord(sample[1]), false);
  assert.equal(isSuspiciousPaymentsRecord({ ...sample[0], service: 'web-gateway' }), false);

  assert.equal(getRecordStatusFlags(sample[0]).isSuspicious, true);
  assert.equal(getRecordStatusFlags(sample[2]).isNegativeCost, true);
  assert.equal(getRecordStatusFlags(sample[3]).isMissingLatency, true);
  assert.equal(getRecordStatusFlags(sample[4]).isHealthy, true);
});

test('filterByDateRange filters inclusively on ISO dates', () => {
  assert.equal(filterByDateRange(sample, '', '').length, 5);
  assert.equal(filterByDateRange(sample, '2026-10-10', '2026-10-19').length, 3);
  assert.equal(filterByDateRange(sample, '2026-10-15', '2026-10-15').length, 1);
  assert.equal(filterByDateRange(sample, '2026-10-20', '').length, 0);
});

test('filterRecords matches query and status filters consistently', () => {
  assert.equal(filterRecords(sample, '').length, 5);
  assert.equal(filterRecords(sample, 'SOUTH').length, 5);
  assert.equal(filterRecords(sample, 'southeast').length, 1);
  assert.equal(filterRecords(sample, '2026-10-19').length, 2);
  assert.equal(filterRecords(sample, 'missing-svc').length, 0);
  assert.equal(filterRecords(sample, '', 'healthy').length, 2);
  assert.equal(filterRecords(sample, '', 'errors').length, 5);
  assert.equal(filterRecords(sample, '', 'missing_latency').length, 1);
  assert.equal(filterRecords(sample, '', 'negative_cost').length, 1);
  assert.equal(filterRecords(sample, '', 'suspicious').length, 1);
});

test('sortRecords sorts numerically, alphabetically, and keeps null p95 last', () => {
  const byReqDesc = sortRecords(sample, 'requests', 'desc');
  assert.equal(byReqDesc[0].requests, 588035);
  assert.equal(byReqDesc[4].requests, 95398);

  const byP95Asc = sortRecords(sample, 'p95Ms', 'asc');
  assert.equal(byP95Asc[0].p95Ms, 46);
  assert.equal(byP95Asc[4].p95Ms, null);

  const byP95Desc = sortRecords(sample, 'p95Ms', 'desc');
  assert.equal(byP95Desc[0].p95Ms, 248);
  assert.equal(byP95Desc[4].p95Ms, null);

  const byServiceAsc = sortRecords(sample, 'service', 'asc');
  assert.equal(byServiceAsc[0].service, 'auth-api');
});

test('summarizeRecords computes exact totals excluding negative cost and null latency', () => {
  const s = summarizeRecords(sample);
  assert.equal(s.recordCount, 5);
  assert.equal(s.totalRequests, 588035 + 95398 + 273809 + 179434 + 162174);
  assert.equal(s.totalErrors, 737 + 445 + 1695 + 425 + 306);
  assert.equal(s.totalCostUsd, 323.28);
  assert.equal(s.invalidCostRecords, 1);
  assert.equal(s.missingLatencyRecords, 1);
  assert.equal(s.averageP95Ms, (46 + 183 + 248 + 106) / 4);
});

test('buildAlerts creates ordered critical, warning, and info alerts without duplicating record notices', () => {
  const alerts = buildAlerts(sample, [
    '1 exact duplicate record(s) removed during ingestion.',
    'Service labels were normalized (trimmed and case-folded); 8 canonical services remain.',
    '1 record(s) have negative cost; excluded from financial totals.',
  ]);
  assert.equal(alerts[0].severity, 'critical');
  assert.equal(alerts[0].service, 'search');
  assert.equal(alerts[0].date, '2026-10-09');
  assert.equal(alerts.filter((a) => a.severity === 'warning').length, 2);
  assert.equal(alerts.filter((a) => a.severity === 'info').length, 2);
});

test('buildCsv outputs RFC-4180 rows, flags anomalies, preserves negative numbers, and neutralizes formulas', () => {
  const csv = buildCsv([
    sample[2],
    { ...sample[4], service: '=cmd|test' },
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith('service,date,region,requests,errors,error_rate_pct,p95_ms,cost_usd,flags'));
  assert.ok(lines[1].includes('-130.28'));
  assert.ok(lines[1].includes('negative_cost_excluded'));
  assert.ok(lines[2].startsWith('"\'=cmd|test"'));
});

test('paginateRecords clamps out-of-range pages and handles empty lists', () => {
  const page = paginateRecords(sample, 99, 2);
  assert.equal(page.pageCount, 3);
  assert.equal(page.currentPage, 3);
  assert.equal(page.startDisplay, 5);
  assert.equal(page.endDisplay, 5);
  assert.equal(page.visible.length, 1);

  const empty = paginateRecords([], 2, 8);
  assert.equal(empty.pageCount, 1);
  assert.equal(empty.currentPage, 1);
  assert.equal(empty.startDisplay, 0);
  assert.equal(empty.endDisplay, 0);
  assert.deepEqual(empty.visible, []);
});

test('getDateWindow computes exact sorted span and unique day count', () => {
  assert.deepEqual(getDateWindow([]), { label: 'No data loaded', dayCount: 0, minDate: '', maxDate: '' });
  assert.deepEqual(getDateWindow(sample), {
    label: '2026-10-09 — 2026-10-19',
    dayCount: 3,
    minDate: '2026-10-09',
    maxDate: '2026-10-19',
  });
});
