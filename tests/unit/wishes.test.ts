import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Wishes } from '@/features/wishes';
import { workspace } from '../helpers/workspace';

const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const render = (props: Parameters<typeof Wishes>[0]) =>
  renderToStaticMarkup(createElement(Wishes, props));

test('curated wishes can be turned into a personal version instead of staying read-only', () => {
  const html = render({ workspace: workspace() });
  const card = (title: string) =>
    html.slice(html.indexOf(title) - 200, html.indexOf(title) + 900);
  expect(html).toContain('aria-label="基于把爱放进平常日子创建我的版本"');
  expect(html).not.toContain('aria-label="删除把爱放进平常日子"');
  // A saved wish keeps both actions.
  expect(html).toContain('aria-label="编辑给朋友的祝福"');
  expect(html).toContain('aria-label="删除给朋友的祝福"');
  expect(card('给朋友的祝福')).toContain('我的收藏');
});

test('filters wishes by keyword from the page link', () => {
  const matched = render({ workspace: workspace(), initialQuery: '同行' });
  expect(matched).toContain('同行之幸');
  expect(matched).not.toContain('把爱放进平常日子');
  const none = render({ workspace: workspace(), initialQuery: '保温杯' });
  expect(none).toContain('没有匹配的祝福');
  expect(none).not.toContain('收好你的第一份祝福');
});

test('lists sent wishes with the contact they went to and a way to remove a record', () => {
  const html = render({
    workspace: workspace({
      wishRecords: [
        {
          id: 'r1',
          contactId: 'c1',
          content: '愿你天天开心',
          sentAt: '2026-12-10T02:00:00.000Z',
        },
        {
          id: 'r2',
          contactId: 'gone',
          content: '生日快乐',
          sentAt: '2026-12-09T02:00:00.000Z',
        },
      ],
    }),
  });
  expect(html).toContain('最近送出的祝福');
  expect(html).toContain('2 条记录');
  expect(html).toContain('送给 小林');
  expect(html).toContain('送给 已删除的联系人');
  expect(html).toContain('愿你天天开心');
  expect(html.match(/aria-label="删除这条祝福记录"/g)).toHaveLength(2);
});
