'use client';
import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { Button, Field, Input, Select } from '@/components/ui';
import { useAction } from '@/features/use-action';
import { quickBirthdayInput } from '@/features/calendar-model';
import {
  LUNAR_MAX_SOLAR_DATE,
  LUNAR_MIN_SOLAR_DATE,
  lunarDayInfo,
} from '@/lib/lunar';
import { relationships, type ContactDTO, type Relationship } from '@/lib/types';
import { localDate } from '@/services/birthday';
import { shortDate } from '@/features/contact-display';

/**
 * Adds a birthday for a day picked on the calendar without leaving the page.
 * The date is fixed; the person chooses whether it repeats by the solar or
 * the lunar calendar.
 */
export function QuickBirthdayForm({
  date,
  timeZone,
  onSaved,
  onCancel,
}: {
  date: string;
  timeZone: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { run, pending } = useAction();
  const info = lunarDayInfo(date);
  const [name, setName] = useState('');
  const [calendar, setCalendar] = useState<ContactDTO['birthdayType']>('SOLAR');
  const [birthYear, setBirthYear] = useState('');
  const [relationship, setRelationship] = useState<Relationship>('FRIEND');
  const [error, setError] = useState('');
  const thisYear = Number(localDate(new Date(), timeZone).slice(0, 4));
  const minYear = calendar === 'LUNAR' ? 1900 : 1;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError('请输入姓名');
      return;
    }
    const year = birthYear.trim() ? Number(birthYear) : null;
    if (
      year !== null &&
      (!Number.isInteger(year) || year < minYear || year > thisYear)
    ) {
      setError(`出生年份需在 ${minYear} 到 ${thisYear} 之间`);
      return;
    }
    const result = await run(
      'saveContact',
      quickBirthdayInput({
        date,
        calendar,
        birthYear: year,
        name,
        relationship,
      }),
    );
    if (result.ok) onSaved();
  }

  return (
    <form className="quick-add" onSubmit={submit} noValidate>
      <p className="quick-add-date">
        为 <strong>{shortDate(date)}</strong> 记一个生日
        {info ? (
          <span className="muted"> · 农历{info.lunarDateLabel}</span>
        ) : null}
      </p>
      <Field id="quick-add-name" label="姓名" error={error}>
        <Input
          id="quick-add-name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setError('');
          }}
          placeholder="这位重要的人叫什么？"
          maxLength={100}
          autoComplete="off"
          autoFocus
          required
        />
      </Field>
      <div className="field">
        <span className="field-label">按哪种历法每年庆祝</span>
        <div
          className="chip-options"
          role="radiogroup"
          aria-label="按哪种历法每年庆祝"
        >
          <button
            type="button"
            role="radio"
            aria-checked={calendar === 'SOLAR'}
            className={`chip-option ${calendar === 'SOLAR' ? 'selected' : ''}`}
            onClick={() => setCalendar('SOLAR')}
          >
            公历 {shortDate(date)}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={calendar === 'LUNAR'}
            className={`chip-option ${calendar === 'LUNAR' ? 'selected' : ''}`}
            disabled={!info}
            onClick={() => info && setCalendar('LUNAR')}
          >
            农历{info ? ` ${info.lunarDateLabel}` : ''}
          </button>
        </div>
        <p className="field-hint">
          {!info
            ? `这一天超出农历核验范围（${LUNAR_MIN_SOLAR_DATE} 至 ${LUNAR_MAX_SOLAR_DATE}），只能按公历记录。`
            : calendar === 'LUNAR'
              ? `每年农历${info.lunarDateLabel}庆祝${
                  info.lunar.isLeapMonth
                    ? '；没有闰月的年份按同名普通月份庆祝'
                    : ''
                }。`
              : '每年同一个公历日期庆祝。'}
        </p>
      </div>
      <div className="form-grid">
        <Field
          id="quick-add-year"
          label="出生年份"
          hint="可不填；填写后会显示今年几岁"
        >
          <Input
            id="quick-add-year"
            type="number"
            inputMode="numeric"
            min={minYear}
            max={thisYear}
            value={birthYear}
            onChange={(event) => {
              setBirthYear(event.target.value);
              setError('');
            }}
            placeholder={String(thisYear - 30)}
          />
        </Field>
        <Field id="quick-add-relationship" label="关系">
          <Select
            id="quick-add-relationship"
            value={relationship}
            onChange={(event) =>
              setRelationship(event.target.value as Relationship)
            }
          >
            {Object.entries(relationships).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="form-actions">
        <Button type="submit" loading={pending}>
          <Plus size={15} />
          保存生日
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={onCancel}
        >
          返回
        </Button>
      </div>
    </form>
  );
}
