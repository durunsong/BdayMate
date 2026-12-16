import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TimeZoneField } from '@/features/reminders';
import { TimeZoneList } from '@/features/time-zone-select';
import {
  filterTimeZoneGroups,
  timeZoneGroups,
  timeZones,
} from '@/lib/time-zones';

// Rendering the field must not pull the database-backed action entry into the unit suite.
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run: async () => ({ ok: true }) }),
}));

test('the field is a searchable picker that still submits the stored zone', () => {
  const html = renderToStaticMarkup(
    createElement(TimeZoneField, { defaultValue: 'Asia/Shanghai' }),
  );
  // A native select would render every option at once and fill the screen.
  expect(html).not.toContain('<select');
  expect(html).not.toContain('<datalist');
  expect(html).not.toContain('role="option"');
  expect(html).toContain('name="timeZone"');
  expect(html).toContain('value="Asia/Shanghai"');
  expect(html).toContain('aria-haspopup="listbox"');
});

test('the open list offers the whole IANA list, grouped, with the current zone marked', () => {
  const html = renderToStaticMarkup(
    createElement(TimeZoneList, {
      id: 'timeZone',
      groups: timeZoneGroups('Asia/Shanghai'),
      value: 'Asia/Shanghai',
      activeIndex: 0,
    }),
  );
  const options = html.match(/role="option"/g) ?? [];
  expect(options.length).toBe(timeZones.length);
  expect(html).toContain('Asia/Shanghai');
  expect(html).toContain('America/New_York');
  expect(html).toContain('UTC');
  expect(html).toContain('aria-selected="true"');
  expect(html).toContain('id="timeZone-listbox"');
});

test('searching narrows the list by identifier, region name and everyday names', () => {
  const groups = timeZoneGroups('Asia/Shanghai');
  const zones = (query: string) =>
    filterTimeZoneGroups(groups, query).flatMap((group) => group.zones);
  expect(filterTimeZoneGroups(groups, '   ')).toEqual(groups);
  expect(zones('shanghai')).toEqual(['Asia/Shanghai']);
  expect(zones('上海')).toEqual(['Asia/Shanghai']);
  expect(zones('new york')).toEqual(['America/New_York']);
  const asia =
    groups.find((group) => group.label === '亚洲')?.zones.length ?? 0;
  expect(zones('亚洲').length).toBe(asia);
  expect(zones('asia/sh')).toContain('Asia/Shanghai');
  expect(zones('mars')).toEqual([]);
});

test('a stored zone outside the list stays selectable so saving cannot change it', () => {
  const groups = timeZoneGroups('Asia/Chongqing');
  expect(groups[0]).toEqual({ label: '当前设置', zones: ['Asia/Chongqing'] });
  const html = renderToStaticMarkup(
    createElement(TimeZoneField, { defaultValue: 'Asia/Chongqing' }),
  );
  expect(html).toContain('value="Asia/Chongqing"');
  const open = renderToStaticMarkup(
    createElement(TimeZoneList, {
      id: 'timeZone',
      groups,
      value: 'Asia/Chongqing',
    }),
  );
  expect(open).toContain('Asia/Chongqing');
});

test('the admin console explains the default zone without a second overlapping line', () => {
  const html = renderToStaticMarkup(
    createElement(TimeZoneField, {
      id: 'site-default-timezone',
      defaultValue: 'Asia/Shanghai',
      hint: '新账户在保存自己的时区之前，生日日期与提醒时间按这个时区计算。',
    }),
  );
  expect(html).toContain('id="site-default-timezone-hint"');
  expect(html).toContain('aria-describedby="site-default-timezone-hint"');
  expect(html).toContain('新账户在保存自己的时区之前');
  // The field's own hint must not appear alongside the admin wording.
  expect(html).not.toContain('生日日期和提醒时间都会按这个时区计算');
});

test('every listed zone is a valid IANA identifier', () => {
  expect(new Set(timeZones).size).toBe(timeZones.length);
  for (const zone of timeZones)
    expect(() =>
      new Intl.DateTimeFormat('zh-CN', { timeZone: zone }).format(new Date()),
    ).not.toThrow();
});
