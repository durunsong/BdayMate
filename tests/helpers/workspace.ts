import type { ContactDTO, Workspace } from '@/lib/types';
export function contact(
  id: string,
  name: string,
  patch: Partial<ContactDTO> = {},
): ContactDTO {
  return Object.assign(
    {
      id,
      name,
      avatar: null,
      gender: null,
      birthdayType: 'SOLAR',
      birthYear: null,
      solarMonth: 6,
      solarDay: 15,
      lunarMonth: null,
      lunarDay: null,
      isLeapMonth: false,
      leapDayPolicy: 'FEB28',
      lunarLeapPolicy: 'REGULAR',
      relationship: 'FRIEND',
      email: null,
      phone: null,
      notes: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      archivedAt: null,
      tags: [],
      next: { date: '2027-06-15', daysUntil: 180, age: null },
      greetingSetting: null,
      reminderSetting: null,
    } satisfies ContactDTO,
    patch,
  );
}
/** A small account with one entry of every searchable kind. */
export function workspace(patch: Partial<Workspace> = {}): Workspace {
  return {
    user: {
      id: 'owner',
      name: '阿明',
      email: 'owner@example.test',
      image: null,
      role: 'user',
    },
    timeZone: 'Asia/Shanghai',
    preference: { emailEnabled: true, daysBefore: [0], sendTime: '09:00' },
    contacts: [
      contact('c1', '小林', {
        relationship: 'FAMILY',
        email: 'lin@example.test',
        notes: '喜欢喝茶，住在杭州',
        tags: [
          {
            id: 't1',
            name: '需要准备礼物',
            color: '#6366F1',
            description: null,
            count: 1,
          },
        ],
        next: { date: '2027-01-05', daysUntil: 22, age: null },
      }),
      contact('c2', '王小雨', {
        notes: '同事小林介绍的',
        next: { date: '2027-04-15', daysUntil: 120, age: null },
      }),
      contact('c3', '老陈', { archivedAt: '2026-11-01T00:00:00.000Z' }),
    ],
    tags: [
      {
        id: 't1',
        name: '需要准备礼物',
        color: '#6366F1',
        description: '生日要送手工礼物',
        count: 1,
      },
    ],
    wishes: [
      {
        id: 'w1',
        title: '给朋友的祝福',
        content: '愿你天天开心',
        relationship: 'FRIEND',
      },
    ],
    gifts: [
      {
        id: 'g1',
        contactId: 'c2',
        name: '保温杯',
        description: '她一直想要的',
        budget: null,
        currency: 'CNY',
        purchaseUrl: null,
        givenAt: null,
        status: 'IDEA',
      },
    ],
    wishRecords: [],
    notifications: [],
    queue: [],
    emailLogs: [],
    smtpConfigured: false,
    ...patch,
  };
}
