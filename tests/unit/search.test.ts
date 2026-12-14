import { describe, expect, it } from 'vitest';
import {
  buildSearchIndex,
  groupHits,
  includesTokens,
  searchEntries,
  suggestEntries,
  tokenize,
} from '@/lib/search';
import { relationships } from '@/lib/types';
import { workspace } from '../helpers/workspace';

const index = buildSearchIndex(workspace());

describe('query tokens', () => {
  it('splits on whitespace, trims and drops repeated tokens', () => {
    expect(tokenize('  生日   快乐 生日 ')).toEqual(['生日', '快乐']);
    expect(tokenize('')).toEqual([]);
  });
  it('requires every token in any order and ignores Latin case', () => {
    expect(includesTokens('小林 Lin@Example.test', 'LIN 小林')).toBe(true);
    expect(includesTokens('小林', '小 王')).toBe(false);
    expect(includesTokens('任意文字', '')).toBe(true);
  });
});

describe('unified search index', () => {
  it('covers every searchable surface with a destination', () => {
    expect([...new Set(index.map((entry) => entry.kind))].sort()).toEqual([
      'contact',
      'gift',
      'group',
      'page',
      'tag',
      'wish',
    ]);
    const by = (kind: string, id: string) =>
      index.find((entry) => entry.kind === kind && entry.id === id);
    expect(by('contact', 'c1')).toMatchObject({
      title: '小林',
      href: '/contacts/c1',
      subtitle: '家人 · 22 天后生日',
    });
    expect(by('tag', 't1')).toMatchObject({ href: '/contacts?tag=t1' });
    expect(by('group', 'FAMILY')).toMatchObject({
      title: relationships.FAMILY,
      href: '/contacts?relationship=FAMILY',
    });
    expect(by('wish', 'w1')?.href).toBe(
      '/wishes?q=' + encodeURIComponent('给朋友的祝福'),
    );
    expect(by('gift', 'g1')).toMatchObject({
      title: '保温杯',
      href: '/contacts/c2',
    });
    expect(by('page', 'settings')).toMatchObject({
      title: '个人设置',
      href: '/settings',
    });
  });
  it('includes the curated wishes so they can be found too', () => {
    expect(
      index.some(
        (entry) => entry.kind === 'wish' && entry.id === 'default-family',
      ),
    ).toBe(true);
  });
});

describe('search results', () => {
  it('ranks a name match above a match in secondary fields', () => {
    const hits = searchEntries(index, '小林').filter(
      (hit) => hit.kind === 'contact',
    );
    expect(hits.map((hit) => hit.id)).toEqual(['c1', 'c2']);
  });
  it('shows secondary matches as a labelled, highlighted snippet', () => {
    const hit = searchEntries(index, 'example.test')[0];
    expect(hit.id).toBe('c1');
    expect(hit.subtitleParts[0]).toEqual({ text: '邮箱：', hit: false });
    expect(hit.subtitleParts).toContainEqual({
      text: 'example.test',
      hit: true,
    });
    expect(searchEntries(index, '杭州')[0].subtitleParts).toEqual([
      { text: '备注：', hit: false },
      { text: '喜欢喝茶，住在', hit: false },
      { text: '杭州', hit: true },
    ]);
  });
  it('trims a distant secondary match to a snippet with an ellipsis', () => {
    const source = workspace();
    source.contacts[1].notes = '很'.repeat(60) + '关键词' + '后'.repeat(60);
    const hit = searchEntries(buildSearchIndex(source), '关键词')[0];
    expect(hit.id).toBe('c2');
    expect(hit.subtitleParts).toEqual([
      { text: '备注：', hit: false },
      { text: '…', hit: false },
      { text: '很'.repeat(18), hit: false },
      { text: '关键词', hit: true },
      { text: '后'.repeat(18), hit: false },
      { text: '…', hit: false },
    ]);
  });
  it('requires all tokens to match the same entry', () => {
    expect(searchEntries(index, '小 林')[0].id).toBe('c1');
    expect(searchEntries(index, '小林 保温杯')).toEqual([]);
  });
  it('highlights every occurrence in the title and subtitle', () => {
    const hit = searchEntries(index, '朋友').find((h) => h.kind === 'contact')!;
    expect(hit.titleParts).toEqual([{ text: '王小雨', hit: false }]);
    expect(hit.subtitleParts).toEqual([
      { text: '朋友', hit: true },
      { text: ' · 120 天后生日', hit: false },
    ]);
    const wish = searchEntries(index, '祝福').find((h) => h.kind === 'wish');
    expect(wish?.titleParts).toEqual([
      { text: '给朋友的', hit: false },
      { text: '祝福', hit: true },
    ]);
  });
  it('returns nothing when no entry matches', () => {
    expect(searchEntries(index, '不存在的关键词')).toEqual([]);
  });
});

describe('suggestions for an empty query', () => {
  it('lists upcoming birthdays, tags and pages without highlight', () => {
    const hits = suggestEntries(index);
    expect(
      hits.filter((hit) => hit.kind === 'contact').map((hit) => hit.id),
    ).toEqual(['c1']);
    expect(hits.find((hit) => hit.kind === 'contact')?.titleParts).toEqual([
      { text: '小林', hit: false },
    ]);
    expect(hits.some((hit) => hit.kind === 'wish')).toBe(false);
    expect(hits.some((hit) => hit.kind === 'tag' && hit.id === 't1')).toBe(
      true,
    );
    expect(hits.filter((hit) => hit.kind === 'page').length).toBe(7);
  });
});

describe('grouping', () => {
  it('orders groups by their best match, so a direct hit leads', () => {
    // The group named 朋友 is a title match; the wish title contains it;
    // the contact only carries it as a relationship.
    const groups = groupHits(searchEntries(index, '朋友'));
    expect(groups.map((group) => group.kind)).toEqual([
      'group',
      'wish',
      'contact',
    ]);
    expect(groups[0].hits.map((hit) => hit.id)).toEqual(['FRIEND']);
    expect(groups[0].label).toBe('关系分组');
  });
  it('keeps the suggested order when nothing is typed', () => {
    const groups = groupHits(suggestEntries(index));
    expect(groups.map((group) => group.kind)).toEqual([
      'contact',
      'tag',
      'page',
    ]);
  });
});
