import type { Relationship } from '@/lib/types';
export type Wish = {
  id: string;
  title: string;
  content: string;
  relationship: Relationship;
};
export const defaultWishes: Wish[] = [
  {
    id: 'default-family',
    title: '把爱放进平常日子',
    relationship: 'FAMILY',
    content:
      '生日快乐！愿你每一天都平安顺遂，吃得香、睡得好，心里常有欢喜。往后的岁岁年年，我们一起慢慢过。',
  },
  {
    id: 'default-friend',
    title: '一起长大，也一起快乐',
    relationship: 'FRIEND',
    content:
      '又陪你走过了一年，真好。愿新的一岁，有想见的人、想做的事，也有说走就走的勇气。生日快乐，我的好朋友！',
  },
  {
    id: 'default-classmate',
    title: '青春里的老朋友',
    relationship: 'CLASSMATE',
    content:
      '从同窗到各自奔忙，不变的是那份熟悉与牵挂。祝你生日快乐，新的一岁继续做自己喜欢的事，遇见更多值得期待的风景。',
  },
  {
    id: 'default-colleague',
    title: '工作之外，也有好生活',
    relationship: 'COLLEAGUE',
    content:
      '生日快乐！愿新的一岁，工作顺心，生活有趣，努力都有回响，休息也能心安。感谢一直以来的并肩同行。',
  },
  {
    id: 'default-manager',
    title: '一份真诚的祝愿',
    relationship: 'MANAGER',
    content:
      '祝您生日快乐！感谢一直以来的指导与支持。愿您新的一岁事业顺遂、身体安康，生活中常有轻松与喜悦。',
  },
  {
    id: 'default-client',
    title: '把心意送到身边',
    relationship: 'CLIENT',
    content:
      '祝您生日快乐！愿新的一岁健康常伴、诸事顺意。感谢您的信任，愿未来的日子继续携手，共赴更好的风景。',
  },
  {
    id: 'default-partner',
    title: '同行之幸',
    relationship: 'PARTNER',
    content:
      '生日快乐！感谢一路同行与彼此支持。愿新的一岁，事业有新收获，生活有小确幸，每一份期待都慢慢成真。',
  },
  {
    id: 'default-other',
    title: '平凡日子里的一束光',
    relationship: 'OTHER',
    content:
      '愿新的一岁，有人惦记，有事可期，有勇气奔赴热爱，也有余裕享受日常。生日快乐，愿你被生活温柔以待。',
  },
];
