'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useProgressRouter as useRouter } from '@/lib/navigation';
import { Badge, Button } from '@/components/ui';
import { cn } from '@/lib/utils';

// Administrative timestamps are shown in Beijing time on the server and the
// client alike, so hydration never depends on the browser's zone.
const beijing = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'medium',
  timeStyle: 'short',
});
export function formatTime(iso: string | null | undefined) {
  return iso ? beijing.format(new Date(iso)) : '从未运行';
}
export function relativeTime(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return '从未运行';
  const diff = now - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return '从未运行';
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} 小时前`;
  return `${Math.round(hours / 24)} 天前`;
}

export function pageHref(
  base: string,
  params: Record<string, string | number | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== '' && !(key === 'page' && value === 1))
      query.set(key, String(value));
  const text = query.toString();
  return text ? `${base}?${text}` : base;
}

export function Pagination({
  page,
  pages,
  total,
  paramName = 'page',
}: {
  page: number;
  pages: number;
  total: number;
  paramName?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const go = (target: number) => {
    const query = new URLSearchParams(search.toString());
    query.set(paramName, String(target));
    router.push(`${pathname}?${query.toString()}`);
  };
  return (
    <div className="table-foot" style={{ flexWrap: 'wrap', gap: 12 }}>
      <span role="status" aria-live="polite">
        共 {total} 条
      </span>
      <div className="row" aria-label="分页">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          上一页
        </Button>
        <span aria-label={`第 ${page} 页，共 ${pages} 页`}>
          {page} / {pages}
        </span>
        <Button
          variant="secondary"
          size="sm"
          disabled={page >= pages}
          onClick={() => go(page + 1)}
        >
          下一页
        </Button>
      </div>
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: ReactNode;
  tone?: 'danger' | 'warm';
}) {
  return (
    <div className="stat-card admin-stat">
      <span className="stat-label">{label}</span>
      <strong className={cn('stat-number', tone === 'danger' && 'danger-text')}>
        {value}
      </strong>
      {hint ? <span className="stat-hint">{hint}</span> : null}
    </div>
  );
}

export const smtpSourceLabels = {
  database: '数据库配置',
  environment: '环境变量',
  none: '未配置',
} as const;
export function SourceBadge({
  source,
}: {
  source: keyof typeof smtpSourceLabels;
}) {
  return (
    <Badge
      tone={
        source === 'database'
          ? 'success'
          : source === 'environment'
            ? 'primary'
            : 'warm'
      }
    >
      {smtpSourceLabels[source]}
    </Badge>
  );
}

export function PageLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link href={href} className={cn('text-link', className)}>
      {children}
    </Link>
  );
}
