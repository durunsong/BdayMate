'use client';
import * as Dialog from '@radix-ui/react-dialog';
import Link from 'next/link';
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  Gift,
  Heart,
  LayoutGrid,
  Search,
  Tag,
  User,
  Users,
} from 'lucide-react';
import { useProgressRouter } from '@/lib/navigation';
import {
  buildSearchIndex,
  groupHits,
  searchEntries,
  suggestEntries,
  tokenize,
  type SearchHit,
  type SearchKind,
  type SearchSegment,
} from '@/lib/search';
import type { Workspace } from '@/lib/types';

const icons = {
  contact: User,
  tag: Tag,
  group: Users,
  wish: Heart,
  gift: Gift,
  page: LayoutGrid,
} satisfies Record<SearchKind, typeof User>;
function Parts({ parts }: { parts: SearchSegment[] }) {
  return parts.map((part, index) =>
    part.hit ? (
      <mark className="search-hit" key={index}>
        {part.text}
      </mark>
    ) : (
      <Fragment key={index}>{part.text}</Fragment>
    ),
  );
}
export function SearchResults({
  groups,
  query,
  activeId,
  onPick,
}: {
  groups: ReturnType<typeof groupHits>;
  query: string;
  activeId: string;
  onPick: (hit: SearchHit) => void;
}) {
  if (!groups.length)
    return (
      <p className="search-empty">
        没有找到与「{query}」相关的内容，换个关键词试试。
      </p>
    );
  return groups.map((group) => (
    <section className="search-group" key={group.kind} aria-label={group.label}>
      <h3 className="search-group-label">{group.label}</h3>
      <ul className="search-group-list">
        {group.hits.map((hit) => {
          const Icon = icons[hit.kind];
          return (
            <li key={hit.id}>
              <Link
                href={hit.href}
                className="search-item"
                data-active={activeId === `${hit.kind}:${hit.id}` || undefined}
                onClick={() => onPick(hit)}
              >
                <span className="search-item-icon">
                  <Icon size={16} />
                </span>
                <span className="search-item-body">
                  <strong>
                    <Parts parts={hit.titleParts} />
                  </strong>
                  <span className="search-item-subtitle">
                    <Parts parts={hit.subtitleParts} />
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
export function GlobalSearch({ workspace }: { workspace: Workspace }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const router = useProgressRouter();
  // Read on the client only, so the server and the first client render agree.
  const mod = useSyncExternalStore(
    () => () => {},
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'),
    () => 'Ctrl',
  );
  const results = useRef<HTMLDivElement>(null);
  const index = useMemo(() => buildSearchIndex(workspace), [workspace]);
  const groups = useMemo(
    () =>
      groupHits(
        tokenize(query).length
          ? searchEntries(index, query)
          : suggestEntries(index),
      ),
    [index, query],
  );
  const flat = groups.flatMap((group) => group.hits);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  useEffect(() => {
    results.current
      ?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active, query]);
  function pick(hit: SearchHit) {
    setOpen(false);
    setQuery('');
    router.push(hit.href);
  }
  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((current) =>
        Math.max(
          0,
          Math.min(
            flat.length - 1,
            current + (event.key === 'ArrowDown' ? 1 : -1),
          ),
        ),
      );
    } else if (event.key === 'Enter' && flat[active]) {
      event.preventDefault();
      pick(flat[active]);
    }
  }
  return (
    <>
      <button
        type="button"
        className="header-search"
        onClick={() => setOpen(true)}
        aria-label="搜索联系人、标签、祝福语、礼物和页面"
      >
        <Search size={17} />
        <span className="header-search-text">搜索</span>
        <kbd className="header-search-kbd">{mod} K</kbd>
      </button>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="search-dialog">
            <Dialog.Title className="sr-only">搜索</Dialog.Title>
            <Dialog.Description className="sr-only">
              搜索联系人、标签、祝福语、礼物和页面
            </Dialog.Description>
            <div className="search-field">
              <Search size={18} />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={onKeyDown}
                placeholder="搜索联系人、标签、祝福语…"
                aria-label="搜索"
                autoComplete="off"
              />
              <kbd>esc</kbd>
            </div>
            <div className="search-results" ref={results}>
              <SearchResults
                groups={groups}
                query={query}
                activeId={
                  flat[active] ? `${flat[active].kind}:${flat[active].id}` : ''
                }
                onPick={pick}
              />
            </div>
            <div className="search-foot">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> 选择
              </span>
              <span>
                <kbd>↵</kbd> 打开
              </span>
              <span>
                <kbd>esc</kbd> 关闭
              </span>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
