import { authorizeCron, cronError, readCronOptions } from '@/lib/cron-auth';
import { cronFailureSummary, cronSummary } from '@/lib/cron-summary';
import { recordCronRun } from '@/lib/platform-settings-store';
import { processEmailQueue } from '@/services/reminders';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(request: Request) {
  const started = Date.now();
  // Only authenticated calls are recorded, so strangers cannot pollute the status.
  let authorized = false;
  try {
    authorizeCron(request);
    authorized = true;
    const options = await readCronOptions(request);
    const result = await processEmailQueue(options);
    await recordCronRun('process', {
      ok: true,
      summary: cronSummary('process', result),
      durationMs: Date.now() - started,
    });
    return Response.json(
      { ok: true, ...result },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (authorized)
      await recordCronRun('process', {
        ok: false,
        summary: cronFailureSummary(error),
        durationMs: Date.now() - started,
      });
    return cronError(error);
  }
}

export const GET = POST;
