import { z } from 'zod';
import { isEmailVerified } from '@/services/verification';

export const runtime = 'nodejs';

const input = z
  .object({
    email: z
      .string()
      .trim()
      .max(254)
      .refine((v) => z.email().safeParse(v).success, '请输入有效的邮箱地址'),
  })
  .strict();

// A positive answer confirms that an address belongs to a verified account, so
// the endpoint is throttled. Counters are per process: other instances keep
// their own, which still bounds what one caller can reach through this one.
const WINDOW_MS = 60_000;
const MAX_PER_ADDRESS = 10;
const MAX_PER_PROCESS = 60;
const hits = new Map<string, { count: number; resetAt: number }>();
const processHits = { count: 0, resetAt: 0 };

// The rightmost entry is the one the closest proxy appended; earlier entries
// can be supplied by the caller and must not be trusted as a limiter key.
function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const hops = forwarded
    ?.split(',')
    .map((hop) => hop.trim())
    .filter(Boolean);
  return request.headers.get('x-real-ip')?.trim() || hops?.at(-1) || 'unknown';
}

function overLimit(key: string): boolean {
  const now = Date.now();
  if (processHits.resetAt <= now)
    Object.assign(processHits, { count: 0, resetAt: now + WINDOW_MS });
  processHits.count += 1;
  // Refuse before recording anything, so a caller that rotates the header
  // cannot grow the address map while it is already being turned away.
  if (processHits.count > MAX_PER_PROCESS) return true;
  if (hits.size > 1000)
    for (const [entry, value] of hits)
      if (value.resetAt <= now) hits.delete(entry);
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_ADDRESS;
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  if (Number(request.headers.get('content-length') || 0) > 1024)
    return Response.json({ error: '请求过大' }, { status: 400, headers });
  if (overLimit(clientIp(request)))
    return Response.json(
      { error: '操作太频繁，请稍等一分钟后重试。' },
      { status: 429, headers },
    );
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '请求无效' }, { status: 400, headers });
  }
  const parsed = input.safeParse(body);
  if (!parsed.success)
    return Response.json(
      { error: parsed.error.issues[0]?.message || '请求无效' },
      { status: 400, headers },
    );
  try {
    // An unknown address and an unverified one answer alike, so the response
    // never reveals more than "this address has a verified account".
    const verified = await isEmailVerified(parsed.data.email);
    return Response.json({ verified }, { headers });
  } catch {
    return Response.json(
      { error: '暂时无法检查，请稍后重试。' },
      { status: 503, headers },
    );
  }
}
