'use client';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  filterTimeZoneGroups,
  timeZoneGroups,
  type TimeZoneGroup,
} from '@/lib/time-zones';

/** The list scrolls inside this height instead of filling the screen. */
const LIST_MAX_HEIGHT = 288;
/** Search row plus padding, so the whole popover stays near the list height. */
const POPOVER_MAX = LIST_MAX_HEIGHT + 72;

export function TimeZoneList({
  id,
  groups,
  value,
  activeIndex = -1,
  onPick,
  onHover,
}: {
  id: string;
  groups: TimeZoneGroup[];
  value: string;
  activeIndex?: number;
  onPick?: (zone: string) => void;
  onHover?: (zone: string) => void;
}) {
  const positions = new Map<string, number>();
  for (const group of groups)
    for (const zone of group.zones) positions.set(zone, positions.size);
  return (
    <ul
      className="tz-list"
      id={`${id}-listbox`}
      role="listbox"
      aria-label="时区"
    >
      {groups.map((group, groupIndex) => (
        <li key={group.label} role="presentation">
          <p className="tz-group-label" id={`${id}-group-${groupIndex}`}>
            {group.label}
          </p>
          <ul role="group" aria-labelledby={`${id}-group-${groupIndex}`}>
            {group.zones.map((zone) => {
              const index = positions.get(zone) ?? 0;
              return (
                <li
                  key={zone}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={zone === value}
                  data-active={index === activeIndex || undefined}
                  className="tz-option"
                  onClick={() => onPick?.(zone)}
                  onMouseMove={() => onHover?.(zone)}
                >
                  <span>{zone}</span>
                  {zone === value ? <Check size={14} aria-hidden /> : null}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
      {groups.length ? null : (
        <li className="tz-empty" role="presentation">
          没有匹配的时区，换个关键词试试。
        </li>
      )}
    </ul>
  );
}

/**
 * A searchable time zone picker. A native select renders every option at once,
 * which turns 419 zones into a menu taller than the screen.
 */
export function TimeZoneSelect({
  id,
  name = 'timeZone',
  defaultValue,
  describedBy,
}: {
  id: string;
  name?: string;
  defaultValue: string;
  describedBy?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [layout, setLayout] = useState({
    above: false,
    maxHeight: POPOVER_MAX,
  });
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => timeZoneGroups(defaultValue), [defaultValue]);
  const visible = useMemo(
    () => filterTimeZoneGroups(groups, query),
    [groups, query],
  );
  const flat = useMemo(
    () => visible.flatMap((group) => group.zones),
    [visible],
  );

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const rect = trigger.current?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const flip = below < POPOVER_MAX && above > below;
      const maxHeight = Math.max(
        180,
        Math.min(POPOVER_MAX, flip ? above : below),
      );
      setLayout((current) =>
        current.above === flip && current.maxHeight === maxHeight
          ? current
          : { above: flip, maxHeight },
      );
    };
    place();
    search.current?.focus();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Scroll the list alone: scrollIntoView would also scroll the page and
    // undo the placement computed above.
    const list = wrapper.current?.querySelector('.tz-list');
    const option = list?.querySelector('[data-active="true"]');
    if (!list || !(option instanceof HTMLElement)) return;
    const listRect = list.getBoundingClientRect();
    const optionRect = option.getBoundingClientRect();
    if (optionRect.top < listRect.top)
      list.scrollTop -= listRect.top - optionRect.top;
    else if (optionRect.bottom > listRect.bottom)
      list.scrollTop += optionRect.bottom - listRect.bottom;
  }, [active, open, query]);

  function show() {
    setQuery('');
    setActive(
      Math.max(0, groups.flatMap((group) => group.zones).indexOf(value)),
    );
    setOpen(true);
  }

  function pick(zone: string) {
    setValue(zone);
    setOpen(false);
    trigger.current?.focus();
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!flat.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + flat.length) % flat.length);
    } else if (event.key === 'Enter') {
      // The search box lives inside the settings form; Enter picks a zone
      // instead of submitting the form.
      event.preventDefault();
      const zone = flat[active];
      if (zone) pick(zone);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  }

  return (
    <div className="tz-select" ref={wrapper}>
      <input type="hidden" name={name} value={value} />
      <button
        ref={trigger}
        type="button"
        id={id}
        className="input select tz-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-listbox` : undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(event) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
            event.preventDefault();
            show();
          }
        }}
      >
        <span className="tz-value">{value}</span>
        <ChevronDown size={16} aria-hidden className="tz-chevron" />
      </button>
      {open ? (
        <div
          className={cn('tz-popover', layout.above && 'tz-popover-above')}
          style={{ maxHeight: layout.maxHeight }}
        >
          <div className="tz-search">
            <Search size={15} aria-hidden />
            <input
              ref={search}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="搜索时区，例如 Shanghai、上海、亚洲"
              aria-label="搜索时区"
              role="combobox"
              aria-expanded
              aria-controls={`${id}-listbox`}
              aria-autocomplete="list"
              aria-activedescendant={
                flat[active] ? `${id}-option-${active}` : undefined
              }
              autoComplete="off"
              spellCheck={false}
            />
            {query ? (
              <button
                type="button"
                className="tz-clear"
                aria-label="清空搜索"
                onClick={() => {
                  setQuery('');
                  setActive(0);
                  search.current?.focus();
                }}
              >
                <X size={14} aria-hidden />
              </button>
            ) : null}
          </div>
          <TimeZoneList
            id={id}
            groups={visible}
            value={value}
            activeIndex={active}
            onPick={pick}
            onHover={(zone) => {
              // A list that re-renders under a resting pointer must not steal
              // the highlight from the keyboard, so only real movement counts.
              const index = flat.indexOf(zone);
              if (index >= 0)
                setActive((current) => (current === index ? current : index));
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
