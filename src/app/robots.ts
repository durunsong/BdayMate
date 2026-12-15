import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/admin',
          '/dashboard',
          '/contacts',
          '/calendar',
          '/reminders',
          '/groups',
          '/wishes',
          '/settings',
          '/login',
          '/register',
          '/verify-email',
          '/forgot-password',
          '/reset-password',
        ],
      },
    ],
  };
}
