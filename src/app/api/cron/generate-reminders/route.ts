import { authorizeCron, cronError, readCronOptions } from '@/lib/cron-auth';
import { cronFailureSummary, cronSummary } from '@/lib/cron-summary';
import { recordCronRun } from '@/lib/platform-settings-store';
import { generateReminders } from '@/services/reminders';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: Request) {
  const started = Date.now();
  // Only authenticated calls are recorded, so strangers cannot pollute the status.
  let authorized = false;
  try {
    authorizeCron(request);
    authorized = true;
    const { userId } = await readCronOptions(request);
    const result = await generateReminders({ userId });
    await recordCronRun('generate', {
      ok: true,
      summary: cronSummary('generate', result),
      durationMs: Date.now() - started,
    });
    return Response.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (authorized)
      await recordCronRun('generate', {
        ok: false,
        summary: cronFailureSummary(error),
        durationMs: Date.now() - started,
      });
    return cronError(error);
  }
}

// Vercel Cron invokes GET; both methods share authentication and validation.
export const GET = POST;
