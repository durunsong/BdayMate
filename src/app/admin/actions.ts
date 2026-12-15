'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { requireAdminActor } from '@/lib/session';
import { runAdminAction } from '@/services/admin';
import { safeError } from '@/lib/errors';
import type { ActionResult } from '@/lib/types';

// Forwarded addresses are only recorded in the audit trail; authorization never depends on them.
function clientIp(request: Headers): string | null {
  const forwarded = request.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || null;
  return request.get('x-real-ip');
}

/** Single entry for every administrative mutation; the role gate runs before any work. */
export async function performAdminAction(
  name: string,
  input: unknown,
): Promise<ActionResult> {
  try {
    const user = await requireAdminActor();
    const request = await headers();
    const result = await runAdminAction(
      {
        actor: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role ?? 'user',
        },
        headers: request,
        ip: clientIp(request),
      },
      name,
      input,
    );
    revalidatePath('/admin', 'layout');
    return { ok: true, ...result };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof z.ZodError
          ? error.issues[0]?.message || '请检查输入内容'
          : safeError(error),
    };
  }
}
