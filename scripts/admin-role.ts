import 'dotenv/config';
import { PrismaNeon } from '@prisma/adapter-neon';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

// One-time bootstrap for the first administrator, and the matching revocation.
// After that, roles are managed (and audited) in the admin console.
//   pnpm admin:grant <email>   -> admin
//   pnpm admin:revoke <email>  -> user
async function main() {
  const [role, email] = process.argv.slice(2);
  if (
    (role !== 'admin' && role !== 'user') ||
    !email ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  )
    throw new Error(
      'Usage: pnpm admin:grant <email> | pnpm admin:revoke <email>',
    );
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required.');
  // Same adapter selection as the application; no connection details are printed.
  const adapter = new URL(connectionString).hostname.endsWith('.neon.tech')
    ? new PrismaNeon({ connectionString })
    : new PrismaPg({ connectionString });
  const db = new PrismaClient({ adapter, log: [] });
  try {
    const user = await db.user.findFirst({
      where: { email: { equals: email.trim(), mode: 'insensitive' } },
      select: {
        id: true,
        email: true,
        role: true,
        emailVerified: true,
        banned: true,
      },
    });
    if (!user)
      throw new Error(
        'No account uses that email. The person must sign up first.',
      );
    if (user.role === role) {
      console.log(`${user.email} already has the ${role} role.`);
      return;
    }
    if (role === 'admin') {
      if (!user.emailVerified)
        throw new Error('That account has not verified its email yet.');
      if (user.banned)
        throw new Error(
          'That account is banned. Unban it before granting admin.',
        );
    } else if ((await db.user.count({ where: { role: 'admin' } })) <= 1) {
      throw new Error('At least one administrator must remain.');
    }
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data: { role } }),
      db.adminAuditLog.create({
        data: {
          actorId: 'cli',
          actorEmail: 'command-line',
          action: 'user.set_role',
          targetType: 'user',
          targetId: user.id,
          detail: {
            targetEmail: user.email,
            from: user.role,
            to: role,
            via: 'cli',
          },
        },
      }),
    ]);
    console.log(
      `${user.email} is now ${role === 'admin' ? 'an administrator' : 'a regular user'}.`,
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  // Database errors can carry connection details; only our own messages are safe to print.
  console.error(
    error instanceof Error &&
      /^(Usage|DATABASE_URL|No account|That account|At least one)/.test(
        error.message,
      )
      ? error.message
      : 'Could not update the role. Check the database connection and that migrations are applied.',
  );
  process.exitCode = 1;
});
