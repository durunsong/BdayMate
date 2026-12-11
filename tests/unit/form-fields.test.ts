import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { Field, Input } from '@/components/ui';
import * as NewContactPage from '../../src/app/(protected)/contacts/new/page';

const { requireUser, getWorkspace } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getWorkspace: vi.fn(),
}));
vi.mock('@/lib/session', () => ({ requireUser }));
vi.mock('@/services/domain', () => ({ getWorkspace }));

type FieldProps = Parameters<typeof Field>[0];
const field = (props: Omit<FieldProps, 'children'>, ...children: ReactNode[]) =>
  createElement(Field, props as FieldProps, ...children);

test('a field links its error and hint to the input for assistive technology', () => {
  const html = renderToStaticMarkup(
    field(
      { id: 'name', label: '姓名', error: '请输入姓名', hint: '最多 80 字' },
      createElement(Input, { id: 'name' }),
    ),
  );
  expect(html).toMatch(
    /<input[^>]*aria-invalid="true"[^>]*aria-describedby="name-error name-hint"/,
  );
  expect(html).toContain(
    '<p class="field-error" role="alert" id="name-error">',
  );
  expect(html).toContain('<p class="field-hint" id="name-hint">');
});

test('valid fields keep the label association and leave unrelated wrappers alone', () => {
  const html = renderToStaticMarkup(
    field(
      { id: 'email', label: '邮箱' },
      createElement('div', null, createElement(Input, { id: 'email' })),
    ),
  );
  expect(html).toContain('<label for="email">邮箱</label>');
  expect(html).not.toContain('aria-invalid');
  expect(html).not.toContain('aria-describedby');
});

test('a calendar day preselects only a real date for a new solar birthday', async () => {
  requireUser.mockResolvedValue({ id: 'owner' });
  getWorkspace.mockResolvedValue({});
  const page = (date?: string) =>
    NewContactPage.default({ searchParams: Promise.resolve({ date }) });
  expect((await page('2026-12-18')).props.initialDate).toBe('2026-12-18');
  for (const date of ['2026-02-30', '2026-13-01', 'abc', '2026-12-18x'])
    expect((await page(date)).props.initialDate).toBeUndefined();
  expect((await page()).props.initialDate).toBeUndefined();
});
