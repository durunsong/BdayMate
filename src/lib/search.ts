import { defaultWishes } from '@/lib/default-wishes';
import { relationships, type Workspace } from '@/lib/types';

export type SearchKind = 'contact' | 'tag' | 'group' | 'wish' | 'gift' | 'page';
export const searchKindLabels: Record<SearchKind, string> = {
  contact: '联系人',
  tag: '标签',
  group: '关系分组',
  wish: '祝福语',
  gift: '礼物',
  page: '页面与功能',
};
const kindOrder: SearchKind[] = [
  'contact',
  'tag',
  'group',
  'wish',
  'gift',
  'page',
];
export type SearchEntry = {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle: string;
  href: string;
  /** Secondary text that still finds the entry; a hit is shown as a labelled snippet. */
  extras: { label: string; value: string }[];
  /** Sort key among the suggestions shown for an empty query; absent when not suggested. */
  suggest?: number;
};
export type SearchSegment = { text: string; hit: boolean };
export type SearchHit = SearchEntry & {
  titleParts: SearchSegment[];
  subtitleParts: SearchSegment[];
};

// Labels mirror the sidebar in app-shell.tsx.
const pages = [
  ['dashboard', '生日概览', '本月生日、最近生日与提醒总览'],
  ['contacts', '联系人', '搜索和管理联系人、通讯录与生日'],
  ['calendar', '生日日历', '按月、按周查看生日与农历'],
  ['reminders', '生日提醒', '提醒设置与邮件发送记录'],
  ['groups', '标签与分组', '管理标签与关系分组'],
  ['wishes', '祝福语', '收藏生日祝福与发送记录'],
  ['settings', '个人设置', '个人资料、时区与提醒偏好'],
] as const;

export function tokenize(query: string): string[] {
  return [...new Set(query.toLowerCase().split(/\s+/).filter(Boolean))];
}
/** True when every whitespace-separated token occurs in the text, ignoring Latin case. */
export function includesTokens(text: string, query: string): boolean {
  const haystack = text.toLowerCase();
  return tokenize(query).every((token) => haystack.includes(token));
}
function patternFor(tokens: string[]) {
  return tokens.length
    ? new RegExp(
        tokens
          .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('|'),
        'gi',
      )
    : null;
}
function split(text: string, pattern: RegExp | null): SearchSegment[] {
  if (!pattern) return text ? [{ text, hit: false }] : [];
  const segments: SearchSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const at = match.index;
    if (at > last) segments.push({ text: text.slice(last, at), hit: false });
    segments.push({ text: match[0], hit: true });
    last = at + match[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last), hit: false });
  return segments;
}
function toHit(entry: SearchEntry, pattern: RegExp | null): SearchHit {
  const titleParts = split(entry.title, pattern);
  let subtitleParts = split(entry.subtitle, pattern);
  const hit = (parts: SearchSegment[]) => parts.some((part) => part.hit);
  if (pattern && !hit(titleParts) && !hit(subtitleParts)) {
    // The match is in a secondary field: show a window around it instead.
    const extra = entry.extras.find((item) => item.value.search(pattern) >= 0);
    if (extra) {
      const first = [...extra.value.matchAll(pattern)][0];
      const start = Math.max(0, first.index - 18);
      const end = Math.min(
        extra.value.length,
        first.index + first[0].length + 18,
      );
      subtitleParts = [
        { text: `${extra.label}：`, hit: false },
        ...(start ? [{ text: '…', hit: false }] : []),
        ...split(extra.value.slice(start, end), pattern),
        ...(end < extra.value.length ? [{ text: '…', hit: false }] : []),
      ];
    }
  }
  return { ...entry, titleParts, subtitleParts };
}

export function buildSearchIndex(workspace: Workspace): SearchEntry[] {
  const contactName = new Map(
    workspace.contacts.map((contact) => [contact.id, contact.name]),
  );
  const contacts: SearchEntry[] = workspace.contacts.map((contact) => {
    const label = relationships[contact.relationship];
    const countdown = contact.next
      ? contact.next.daysUntil === 0
        ? '今天生日'
        : `${contact.next.daysUntil} 天后生日`
      : '日期待检查';
    return {
      kind: 'contact',
      id: contact.id,
      title: contact.name,
      subtitle: `${label} · ${contact.archivedAt ? '已归档' : countdown}`,
      href: `/contacts/${contact.id}`,
      extras: [
        { label: '备注', value: contact.notes ?? '' },
        { label: '邮箱', value: contact.email ?? '' },
        { label: '电话', value: contact.phone ?? '' },
        {
          label: '标签',
          value: contact.tags.map((tag) => tag.name).join('、'),
        },
      ].filter((extra) => extra.value),
      ...(contact.next && !contact.archivedAt && contact.next.daysUntil <= 30
        ? { suggest: contact.next.daysUntil }
        : {}),
    };
  });
  const tags: SearchEntry[] = workspace.tags.map((tag) => ({
    kind: 'tag',
    id: tag.id,
    title: tag.name,
    subtitle: `${tag.count} 位联系人`,
    href: `/contacts?tag=${tag.id}`,
    extras: [{ label: '描述', value: tag.description ?? '' }].filter(
      (extra) => extra.value,
    ),
    suggest: -tag.count,
  }));
  const groups: SearchEntry[] = Object.entries(relationships).map(
    ([key, label]) => ({
      kind: 'group',
      id: key,
      title: label,
      subtitle: `关系分组 · ${
        workspace.contacts.filter(
          (contact) => contact.relationship === key && !contact.archivedAt,
        ).length
      } 位联系人`,
      href: `/contacts?relationship=${key}`,
      extras: [],
    }),
  );
  const wishes: SearchEntry[] = [
    ...workspace.wishes.map((wish) => ({ ...wish, curated: false })),
    ...defaultWishes.map((wish) => ({ ...wish, curated: true })),
  ].map((wish) => ({
    kind: 'wish',
    id: wish.id,
    title: wish.title,
    subtitle: `${relationships[wish.relationship]} · ${
      wish.curated ? 'BdayMate 精选' : '我的收藏'
    }`,
    href: `/wishes?q=${encodeURIComponent(wish.title)}`,
    extras: [{ label: '祝福', value: wish.content }],
  }));
  const gifts: SearchEntry[] = workspace.gifts.map((gift) => ({
    kind: 'gift',
    id: gift.id,
    title: gift.name,
    subtitle: `送给 ${contactName.get(gift.contactId) ?? '联系人'}`,
    href: `/contacts/${gift.contactId}`,
    extras: [{ label: '描述', value: gift.description ?? '' }].filter(
      (extra) => extra.value,
    ),
  }));
  const pageEntries: SearchEntry[] = pages.map(
    ([id, title, subtitle], index) => ({
      kind: 'page',
      id,
      title,
      subtitle,
      href: `/${id}`,
      extras: [],
      suggest: index,
    }),
  );
  return [...contacts, ...tags, ...groups, ...wishes, ...gifts, ...pageEntries];
}

export function searchEntries(
  entries: SearchEntry[],
  query: string,
): SearchHit[] {
  const tokens = tokenize(query);
  if (!tokens.length) return [];
  const pattern = patternFor(tokens);
  return entries
    .map((entry, index) => {
      const fields = [
        entry.title,
        entry.subtitle,
        ...entry.extras.map((e) => e.value),
      ];
      if (
        !tokens.every((token) =>
          fields.some((f) => f.toLowerCase().includes(token)),
        )
      )
        return null;
      const title = entry.title.toLowerCase();
      const score = tokens.reduce(
        (total, token) =>
          total +
          (title.startsWith(token)
            ? 8
            : title.includes(token)
              ? 6
              : entry.subtitle.toLowerCase().includes(token)
                ? 4
                : 2),
        0,
      );
      return { entry, index, score };
    })
    .filter((item) => item !== null)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((item) => toHit(item.entry, pattern));
}

export function suggestEntries(entries: SearchEntry[]): SearchHit[] {
  return kindOrder
    .flatMap((kind) =>
      entries
        .filter((entry) => entry.kind === kind && entry.suggest !== undefined)
        .sort((a, b) => a.suggest! - b.suggest!)
        .slice(0, kind === 'page' ? entries.length : 5),
    )
    .map((entry) => toHit(entry, null));
}

export function groupHits(hits: SearchHit[]) {
  // Hits arrive best-first; a kind appears where its best hit ranks.
  const groups = new Map<SearchKind, SearchHit[]>();
  for (const hit of hits) {
    const group = groups.get(hit.kind);
    if (group) group.push(hit);
    else groups.set(hit.kind, [hit]);
  }
  return [...groups].map(([kind, group]) => ({
    kind,
    label: searchKindLabels[kind],
    hits: group,
  }));
}
