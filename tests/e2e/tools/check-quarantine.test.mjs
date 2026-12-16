import test from 'node:test';
import assert from 'node:assert/strict';
import { validateQuarantine, parseMeta, beijingToday } from './check-quarantine.mjs';

function listOf(cases) {
  return {
    suites: [
      {
        title: 'specs/demo.spec.mjs',
        file: 'specs/demo.spec.mjs',
        specs: [],
        suites: [
          {
            title: 'demo',
            file: 'specs/demo.spec.mjs',
            specs: cases.map((c) => ({
              title: c.title,
              file: 'specs/demo.spec.mjs',
              tags: c.tags || [],
              tests: [{ projectName: 'chromium', annotations: c.annotations || [] }],
            })),
          },
        ],
      },
    ],
  };
}

const meta = (desc) => [{ type: 'quarantine', description: desc }];
const valid = (title, extra = {}) => ({
  title,
  tags: ['quarantine'],
  annotations: meta('since=2026-12-17 until=2027-01-07 issue=#123 reason=webkit 下 fullscreenchange 偶发不触发'),
  ...extra,
});

test('quarantine: 合法用例通过，cap = max(3, 5%)', () => {
  const list = listOf([valid('q1'), { title: 'a' }, { title: 'b' }, { title: 'c' }, { title: 'd' }]);
  const r = validateQuarantine(list, { today: '2026-12-20' });
  assert.equal(r.ok, true);
  assert.equal(r.quarantined, 1);
  assert.equal(r.cap, 3);
  assert.equal(r.violations.length, 0);
});

test('quarantine/meta: 缺少 until 字段报错', () => {
  const list = listOf([
    { title: 'q', tags: ['quarantine'], annotations: meta('since=2026-12-17 issue=#123 reason=偶发') },
  ]);
  const r = validateQuarantine(list, { today: '2026-12-20' });
  assert.equal(r.ok, false);
  assert.equal(r.violations[0].rule, 'quarantine/meta');
  assert.match(r.violations[0].message, /until/);
});

test('quarantine/expired: until 早于今天（北京时间）报错', () => {
  const list = listOf([
    valid('q', { annotations: meta('since=2026-12-01 until=2026-12-19 issue=#1 reason=偶发') }),
  ]);
  const r = validateQuarantine(list, { today: '2026-12-20' });
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.rule === 'quarantine/expired'));
});

test('quarantine/max-days: 超过 21 天报错', () => {
  const list = listOf([
    valid('q', { annotations: meta('since=2026-12-01 until=2026-12-25 issue=#1 reason=偶发') }),
  ]);
  const r = validateQuarantine(list, { today: '2026-12-10' });
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.rule === 'quarantine/max-days'));
});

test('quarantine/cap: 隔离用例数超过 max(3, 总数 5%) 报错', () => {
  const list = listOf([valid('q1'), valid('q2'), valid('q3'), valid('q4')]);
  const r = validateQuarantine(list, { today: '2026-12-20' });
  assert.equal(r.ok, false);
  assert.ok(r.violations.some((v) => v.rule === 'quarantine/cap'));
});

test('quarantine/tag-consistency: 标签与 annotation 必须成对', () => {
  const onlyTag = validateQuarantine(listOf([{ title: 'a', tags: ['quarantine'] }]), { today: '2026-12-20' });
  assert.ok(onlyTag.violations.some((v) => v.rule === 'quarantine/tag-consistency'));
  const onlyAnn = validateQuarantine(listOf([{ title: 'b', annotations: meta('since=2026-12-17 until=2027-01-07 issue=#1 reason=x') }]), {
    today: '2026-12-20',
  });
  assert.ok(onlyAnn.violations.some((v) => v.rule === 'quarantine/tag-consistency'));
});

test('parseMeta 解析含空格的 reason 与北京日期', () => {
  const m = parseMeta('since=2026-12-17 until=2027-01-07 issue=#123 reason=webkit 下 fullscreenchange 偶发不触发');
  assert.equal(m.since, '2026-12-17');
  assert.equal(m.until, '2027-01-07');
  assert.equal(m.issue, '#123');
  assert.equal(m.reason, 'webkit 下 fullscreenchange 偶发不触发');
  assert.match(beijingToday(new Date('2026-12-16T19:00:00Z')), /^2026-12-17$/);
});
