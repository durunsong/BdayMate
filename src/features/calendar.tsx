'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  Modal,
  PageHeading,
  Panel,
  Select,
} from '@/components/ui';
import { relationships, type Workspace } from '@/lib/types';
import {
  LUNAR_MAX_SOLAR_DATE,
  LUNAR_MIN_SOLAR_DATE,
  lunarDayInfo,
} from '@/lib/lunar';
import { cn } from '@/lib/utils';
import { birthdayLabel } from '@/features/contact-display';
import { addDaysToDate, localDate } from '@/services/birthday';
import { QuickBirthdayForm } from '@/features/calendar-quick-add';
import {
  CALENDAR_MAX_MONTH,
  CALENDAR_MIN_MONTH,
  calendarEvents,
  calendarRange,
  daysBetween,
  lunarYearsOfMonth,
  readCalendarState,
  writeCalendarState,
  type CalendarEvent,
  type CalendarView,
} from '@/features/calendar-model';

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const YEARS = Array.from(
  { length: 2101 - 1900 + 1 },
  (_, index) => 1900 + index,
);
const viewLabels: Record<CalendarView, string> = {
  month: '月视图',
  week: '周视图',
  list: '列表',
};
const periodLabels: Record<CalendarView, [string, string]> = {
  month: ['上个月', '下个月'],
  week: ['上一周', '下一周'],
  list: ['上个月', '下个月'],
};
/** 0 is Monday, matching the first column of the grid. */
const weekdayOf = (date: string) =>
  (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
const shortDate = (date: string) =>
  `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;

function countdown(date: string, today: string): string {
  const days = daysBetween(today, date);
  if (days === 0) return '就是今天';
  return days > 0 ? `还有 ${days} 天` : `已过去 ${-days} 天`;
}

function EventRow({ event, today }: { event: CalendarEvent; today: string }) {
  return (
    <Link
      href={`/contacts/${event.contact.id}`}
      className="birthday-row calendar-event-row"
    >
      <Avatar name={event.contact.name} src={event.contact.avatar} />
      <div className="birthday-row-info">
        <strong>{event.contact.name}</strong>
        <p className="birthday-meta">
          {birthdayLabel(event.contact)} ·{' '}
          {relationships[event.contact.relationship]}
          {event.age != null ? ` · ${event.age} 岁` : ''} ·{' '}
          {countdown(event.date, today)}
        </p>
      </div>
      {event.date === today && <Badge tone="warm">今天生日</Badge>}
      <ChevronRight size={16} />
    </Link>
  );
}

export function BirthdayCalendar({ workspace }: { workspace: Workspace }) {
  const today = localDate(new Date(), workspace.timeZone);
  // The address bar carries the shown month and filters. It is read once, on
  // the server as well as on the client, so the two renders agree.
  const search = useSearchParams().toString();
  const [state, setState] = useState(() =>
    readCalendarState(
      search,
      workspace.tags.map((item) => item.id),
      { cursor: today, view: 'month', relationship: '', tag: '' },
    ),
  );
  const { cursor, view, relationship, tag } = state;
  const setCursor = (cursor: string) => setState((s) => ({ ...s, cursor }));
  const setView = (view: CalendarView) => setState((s) => ({ ...s, view }));
  const setRelationship = (relationship: string) =>
    setState((s) => ({ ...s, relationship }));
  const setTag = (tag: string) => setState((s) => ({ ...s, tag }));
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const year = Number(cursor.slice(0, 4));
  const month = Number(cursor.slice(5, 7));
  const monthFirst = `${year}-${String(month).padStart(2, '0')}-01`;
  const monthLast = new Date(Date.UTC(year, month, 0))
    .toISOString()
    .slice(0, 10);
  const range = useMemo(() => calendarRange(cursor, view), [cursor, view]);
  const contacts = useMemo(
    () =>
      workspace.contacts.filter(
        (contact) =>
          !contact.archivedAt &&
          (!relationship || contact.relationship === relationship) &&
          (!tag || contact.tags.some((item) => item.id === tag)),
      ),
    [workspace.contacts, relationship, tag],
  );
  const { events, failed } = useMemo(
    () => calendarEvents(contacts, range, workspace.timeZone),
    [contacts, range, workspace.timeZone],
  );
  const inPeriod = events.filter(
    (event) =>
      view === 'week' || event.date.slice(0, 7) === monthFirst.slice(0, 7),
  );
  // Lunar year names over the days that belong to the shown month or week.
  const lunarYears = lunarYearsOfMonth(
    view === 'month' ? monthFirst : range.start,
    view === 'month' ? monthLast : range.end,
  );
  const outsideLunarRange =
    range.start < LUNAR_MIN_SOLAR_DATE || range.end > LUNAR_MAX_SOLAR_DATE;
  const atStart = cursor.slice(0, 7) <= CALENDAR_MIN_MONTH;
  const atEnd = cursor.slice(0, 7) >= CALENDAR_MAX_MONTH;

  useEffect(() => {
    const search = writeCalendarState(state, today);
    const url = `${window.location.pathname}${search ? `?${search}` : ''}`;
    if (window.location.pathname + window.location.search !== url)
      window.history.replaceState(window.history.state, '', url);
  }, [state, today]);

  function move(direction: number) {
    if (direction < 0 ? atStart : atEnd) return;
    setCursor(
      view === 'week'
        ? addDaysToDate(cursor, direction * 7)
        : new Date(Date.UTC(year, month - 1 + direction, 1))
            .toISOString()
            .slice(0, 10),
    );
  }
  function changeMonth(newYear: number, newMonth: number) {
    setCursor(`${newYear}-${String(newMonth).padStart(2, '0')}-01`);
  }
  function openDay(day: string) {
    setAdding(false);
    setSelectedDate(day);
  }
  function closeDay() {
    setSelectedDate(null);
    setAdding(false);
  }
  const dayEvents = (day: string) =>
    events.filter((event) => event.date === day);

  function onPanelKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('input, select, textarea, [contenteditable="true"]'))
      return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      move(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      move(1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setCursor(today);
    }
  }

  const selectedInfo = selectedDate ? lunarDayInfo(selectedDate) : null;
  const selectedEvents = selectedDate ? dayEvents(selectedDate) : [];
  // A countdown only helps when it is close; a month far in the future would
  // otherwise read as tens of thousands of days.
  const nextBirthday = inPeriod.find(
    (event) => event.date >= today && daysBetween(today, event.date) <= 62,
  );
  const periodName = view === 'week' ? '本周' : '本月';

  function renderCell(day: string) {
    const info = lunarDayInfo(day);
    const items = dayEvents(day);
    const weekday = weekdayOf(day);
    const limit = view === 'week' ? 10 : 2;
    const name = [
      day,
      `星期${WEEKDAYS[weekday]}`,
      info ? `农历${info.lunarDateLabel}` : null,
      info?.festival ?? null,
      info?.solarTerm ?? null,
      `${items.length} 位生日`,
    ]
      .filter(Boolean)
      .join('，');
    return (
      <div
        className={cn(
          'calendar-cell',
          day.slice(0, 7) !== monthFirst.slice(0, 7) && 'outside',
          day === today && 'today',
          day === selectedDate && 'selected',
          (weekday === 5 || weekday === 6) && 'weekend',
        )}
        key={day}
      >
        <button
          type="button"
          className="calendar-day"
          aria-label={name}
          aria-pressed={day === selectedDate}
          onClick={() => openDay(day)}
        >
          <span className="calendar-day-number">{Number(day.slice(8))}</span>
          {info ? (
            <span className={`calendar-lunar ${info.kind}`}>{info.label}</span>
          ) : null}
          {info?.solarFestivals[0] ? (
            <span className="calendar-solar-festival">
              {info.solarFestivals[0]}
            </span>
          ) : null}
        </button>
        {items.slice(0, limit).map((event) => (
          <Link
            className="calendar-event"
            href={`/contacts/${event.contact.id}`}
            key={event.contact.id}
            title={`${event.contact.name} · ${birthdayLabel(event.contact)}`}
          >
            <Avatar
              name={event.contact.name}
              src={event.contact.avatar}
              size="small"
            />
            <span>{event.contact.name}</span>
          </Link>
        ))}
        {items.length > limit && (
          <button
            type="button"
            className="calendar-more"
            onClick={() => openDay(day)}
          >
            +{items.length - limit} 位生日
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <PageHeading
        title="把值得期待的日子圈起来"
        description="公历、农历，都会在正确的那一天相见。"
      >
        <Button asChild>
          <Link href="/contacts/new">
            <Plus size={16} />
            记下生日
          </Link>
        </Button>
      </PageHeading>
      <Panel>
        <div className="calendar-panel" onKeyDown={onPanelKeyDown}>
          <div className="calendar-toolbar">
            <div className="calendar-controls">
              <Button
                variant="ghost"
                size="icon"
                aria-label={periodLabels[view][0]}
                disabled={atStart}
                onClick={() => move(-1)}
              >
                <ChevronLeft size={19} />
              </Button>
              <div className="calendar-heading-group">
                <h2 className="calendar-heading">
                  {year} 年 {month} 月
                </h2>
                <p className="calendar-lunar-year">
                  {view === 'week'
                    ? `${shortDate(range.start)} – ${shortDate(range.end)} · `
                    : ''}
                  {lunarYears.join(' → ') || '农历核验范围外'}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={periodLabels[view][1]}
                disabled={atEnd}
                onClick={() => move(1)}
              >
                <ChevronRight size={19} />
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setCursor(today)}
              >
                今天
              </Button>
            </div>
            <div className="filter-status" role="group" aria-label="日历视图">
              {(['month', 'week', 'list'] as const).map((type) => (
                <button
                  type="button"
                  className={view === type ? 'active' : ''}
                  key={type}
                  aria-pressed={view === type}
                  onClick={() => setView(type)}
                >
                  {viewLabels[type]}
                </button>
              ))}
            </div>
          </div>
          <div className="toolbar">
            <Select
              aria-label="选择年份"
              value={year}
              onChange={(event) => changeMonth(+event.target.value, month)}
            >
              {YEARS.map((option) => (
                <option key={option} value={option}>
                  {option} 年
                </option>
              ))}
            </Select>
            <Select
              aria-label="选择月份"
              value={month}
              onChange={(event) => changeMonth(year, +event.target.value)}
            >
              {Array.from({ length: 12 }, (_, index) => (
                <option key={index} value={index + 1}>
                  {index + 1} 月
                </option>
              ))}
            </Select>
            <Select
              aria-label="筛选关系"
              value={relationship}
              onChange={(event) => setRelationship(event.target.value)}
            >
              <option value="">全部关系</option>
              {Object.entries(relationships).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
            <Select
              aria-label="筛选标签"
              value={tag}
              onChange={(event) => setTag(event.target.value)}
            >
              <option value="">全部标签</option>
              {workspace.tags.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="calendar-stats" role="status">
            <span>
              {periodName} {inPeriod.length} 位生日
            </span>
            {nextBirthday && nextBirthday.date !== today ? (
              <span>
                最近：{nextBirthday.contact.name} ·{' '}
                {countdown(nextBirthday.date, today)}
              </span>
            ) : null}
            {inPeriod.some((event) => event.date === today) ? (
              <span className="calendar-stats-today">今天有人过生日</span>
            ) : null}
          </div>
          {outsideLunarRange && (
            <div className="notification-inline" role="status">
              农历仅在 {LUNAR_MIN_SOLAR_DATE} 至 {LUNAR_MAX_SOLAR_DATE}{' '}
              内经过核验，范围外的日期只显示公历。
            </div>
          )}
          {failed.length > 0 && (
            <div className="notification-inline danger-text" role="alert">
              {failed.length}{' '}
              位联系人在所选日期范围内无法换算，请前往联系人详情检查生日：
              {failed.join('、')}。
            </div>
          )}
          {view === 'list' ? (
            inPeriod.length ? (
              <div className="calendar-list">
                {[...new Set(inPeriod.map((event) => event.date))].map(
                  (date) => {
                    const info = lunarDayInfo(date);
                    return (
                      <div className="calendar-list-item" key={date}>
                        <div className="calendar-list-date">
                          <strong>{Number(date.slice(8))}</strong>
                          {Number(date.slice(5, 7))} 月 · 星期
                          {WEEKDAYS[weekdayOf(date)]}
                          {info ? (
                            <span
                              className={`calendar-list-lunar ${info.kind}`}
                            >
                              {info.label}
                            </span>
                          ) : null}
                        </div>
                        <div className="calendar-list-events">
                          {inPeriod
                            .filter((event) => event.date === date)
                            .map((event) => (
                              <EventRow
                                event={event}
                                today={today}
                                key={event.contact.id}
                              />
                            ))}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            ) : (
              <EmptyState
                title="这个月，留一点期待"
                description="所选范围内没有生日，试试其他月份或调整筛选。"
                icon={<CalendarDays size={30} />}
              />
            )
          ) : (
            <>
              <div className="calendar-weekdays">
                {WEEKDAYS.map((day) => (
                  <div key={day}>周{day}</div>
                ))}
              </div>
              <div
                className={`calendar-grid ${view === 'week' ? 'calendar-week' : ''}`}
              >
                {Array.from(
                  { length: daysBetween(range.start, range.end) + 1 },
                  (_, index) => renderCell(addDaysToDate(range.start, index)),
                )}
              </div>
            </>
          )}
          <div className="calendar-legend">
            <span>
              <span className="color-dot" style={{ background: '#6366f1' }} />{' '}
              今天
            </span>
            <span>
              <span className="color-dot" style={{ background: '#c5bcec' }} />{' '}
              生日
            </span>
            <span className="calendar-lunar festival">节日</span>
            <span className="calendar-lunar solar-term">节气</span>
            <span className="calendar-legend-keys">
              ← → 切换{view === 'week' ? '周' : '月份'}，Home 回到今天
            </span>
            <span>时区：{workspace.timeZone}</span>
          </div>
        </div>
      </Panel>
      <Modal
        open={!!selectedDate}
        onOpenChange={(open) => !open && closeDay()}
        title={
          selectedDate
            ? adding
              ? `在${shortDate(selectedDate)}记生日`
              : `${shortDate(selectedDate)}的生日`
            : ''
        }
        description={
          selectedDate && !adding
            ? '点击联系人，查看生日、礼物和祝福记录。'
            : undefined
        }
      >
        {selectedDate &&
          (adding ? (
            <QuickBirthdayForm
              date={selectedDate}
              timeZone={workspace.timeZone}
              onCancel={() => setAdding(false)}
              onSaved={() => setAdding(false)}
            />
          ) : (
            <DayDetails
              date={selectedDate}
              info={selectedInfo}
              events={selectedEvents}
              today={today}
              onAdd={() => setAdding(true)}
            />
          ))}
      </Modal>
    </>
  );
}

function DayDetails({
  date,
  info,
  events,
  today,
  onAdd,
}: {
  date: string;
  info: ReturnType<typeof lunarDayInfo>;
  events: CalendarEvent[];
  today: string;
  onAdd: () => void;
}) {
  const tags: string[] = [];
  if (info?.festival) tags.push(info.festival);
  if (info?.solarTerm) tags.push(info.solarTerm);
  info?.solarFestivals.forEach((name) => tags.push(name));
  return (
    <div className="calendar-day-detail">
      <dl className="calendar-day-facts">
        <div>
          <dt>公历</dt>
          <dd>
            {date.slice(0, 4)} 年 {shortDate(date)} · 星期
            {WEEKDAYS[weekdayOf(date)]}
          </dd>
        </div>
        <div>
          <dt>农历</dt>
          <dd>
            {info
              ? `${info.yearGanZhi}${info.zodiac}年 · ${info.lunarDateLabel}`
              : `不在核验范围（${LUNAR_MIN_SOLAR_DATE} 至 ${LUNAR_MAX_SOLAR_DATE}）内，只显示公历`}
          </dd>
        </div>
        {info ? (
          <div>
            <dt>干支</dt>
            <dd>
              {info.yearGanZhi}年 {info.monthGanZhi}月 {info.dayGanZhi}日
            </dd>
          </div>
        ) : null}
        <div>
          <dt>距离今天</dt>
          <dd>{countdown(date, today)}</dd>
        </div>
      </dl>
      {tags.length ? (
        <div className="calendar-day-tags">
          {tags.map((name) => (
            <Badge key={name} tone="warm">
              {name}
            </Badge>
          ))}
        </div>
      ) : null}
      {events.length ? (
        <div className="calendar-day-events">
          {events.map((event) => (
            <EventRow event={event} key={event.contact.id} today={today} />
          ))}
        </div>
      ) : (
        <EmptyState
          title="这一天还没有记录生日"
          description="想起了哪位重要的人？现在就把生日记下来。"
          action="在这天记一个生日"
          onAction={onAdd}
        />
      )}
      <div className="form-actions">
        {events.length ? (
          <Button onClick={onAdd}>
            <Plus size={15} />
            在这天记一个生日
          </Button>
        ) : null}
        <Button asChild variant="secondary">
          <Link href={`/contacts/new?date=${date}`}>去完整表单填写</Link>
        </Button>
      </div>
    </div>
  );
}
