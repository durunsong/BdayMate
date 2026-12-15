'use client';
import { createAuthClient } from 'better-auth/react';
import { emailOTPClient } from 'better-auth/client/plugins';
import { adminClient } from 'better-auth/client/plugins';
// The admin plugin is loaded for its session typing (user.role); administrative
// mutations still go through server actions so every change is audited.
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), adminClient()],
});
