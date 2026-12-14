import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { SearchResults } from '@/features/search';
import { buildSearchIndex, groupHits, searchEntries } from '@/lib/search';
import { workspace } from '../helpers/workspace';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const index = buildSearchIndex(workspace());
const results = (props: Parameters<typeof SearchResults>[0]) =>
  renderToStaticMarkup(createElement(SearchResults, props));

test('groups results and marks the matched characters', () => {
  const html = results({
    groups: groupHits(searchEntries(index, '小林')),
    query: '小林',
    activeId: '',
    onPick: vi.fn(),
  });
  expect(html).toContain('<mark class="search-hit">小林</mark>');
  expect(html).toContain('search-group-label">联系人');
  expect(html).toContain('href="/contacts/c1"');
  // A match in the notes of another contact is shown as a labelled snippet.
  expect(html).toContain('search-hit">小林</mark>介绍的');
});

test('marks the result that keyboard navigation currently points at', () => {
  const html = results({
    groups: groupHits(searchEntries(index, '小林')),
    query: '小林',
    activeId: 'contact:c2',
    onPick: vi.fn(),
  });
  const tag = (href: string) =>
    html.match(new RegExp(`<a [^>]*href="${href}"[^>]*>`))![0];
  expect(tag('/contacts/c2')).toContain('data-active="true"');
  expect(tag('/contacts/c1')).not.toContain('data-active');
});

test('explains an unsuccessful search', () => {
  const html = results({
    groups: [],
    query: '不存在的内容',
    activeId: '',
    onPick: vi.fn(),
  });
  expect(html).toContain('没有找到与「不存在的内容」相关的内容');
});
