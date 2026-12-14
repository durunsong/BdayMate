import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Groups } from '@/features/groups';
import { workspace } from '../helpers/workspace';

const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@/features/use-action', () => ({
  useAction: () => ({ pending: false, run }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const render = (props: Parameters<typeof Groups>[0]) =>
  renderToStaticMarkup(createElement(Groups, props));

test('every tag card spells out its actions and shows who is in the tag', () => {
  const html = render({ workspace: workspace() });
  expect(html).toContain('aria-label="编辑标签需要准备礼物"');
  expect(html).toContain('aria-label="删除标签需要准备礼物"');
  expect(html).toMatch(/class="tag-members"[^>]*>.*title="小林"/);
});

test('filters tags by keyword from the page link', () => {
  const matched = render({ workspace: workspace(), initialQuery: '手工' });
  expect(matched).toContain('需要准备礼物');
  const none = render({ workspace: workspace(), initialQuery: '不存在' });
  expect(none).toContain('没有匹配的标签');
  expect(none).not.toContain('给重要的人，一个特别的标记');
});
