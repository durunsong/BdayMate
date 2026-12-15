import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { TimeZoneField } from '@/features/reminders';
import { timeZoneGroups, timeZones } from '@/lib/time-zones';

// Rendering the field must not pull the database-backed action entry into the unit suite.
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run: async () => ({ ok: true }) }),
}));

test('the picker offers the whole IANA list instead of one filtered suggestion', () => {
  const html = renderToStaticMarkup(
    createElement(TimeZoneField, { defaultValue: 'Asia/Shanghai' }),
  );
  expect(html).toContain('<select');
  expect(html).not.toContain('<datalist');
  expect(html).toContain('name="timeZone"');
  const options = html.match(/<option/g) ?? [];
  expect(options.length).toBe(timeZones.length);
  expect(html).toContain('value="Asia/Shanghai"');
  expect(html).toContain('value="America/New_York"');
  expect(html).toContain('value="UTC"');
});

test('a stored zone outside the list stays selectable so saving cannot change it', () => {
  const groups = timeZoneGroups('Asia/Chongqing');
  expect(groups[0]).toEqual({ label: '当前设置', zones: ['Asia/Chongqing'] });
  const html = renderToStaticMarkup(
    createElement(TimeZoneField, { defaultValue: 'Asia/Chongqing' }),
  );
  expect(html).toContain('value="Asia/Chongqing"');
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
