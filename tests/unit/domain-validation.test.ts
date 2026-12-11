import { describe, expect, it } from 'vitest';
import {
  contactSchema,
  preferenceSchema,
  giftSchema,
} from '../../src/lib/validation';
import {
  parseCsv,
  encodeCsv,
  encodeCsvDocument,
  decodeCsvFile,
  unguardFormula,
} from '../../src/lib/csv';
import { contactsFromCsv } from '../../src/services/contact-csv';
const contact = {
  name: '小林',
  birthdayType: 'SOLAR',
  solarMonth: 2,
  solarDay: 29,
  relationship: 'FRIEND',
  tagIds: [],
};
describe('server data validation', () => {
  it('allows unknown birth year and valid leap-day anniversary', () =>
    expect(contactSchema.parse(contact).birthYear).toBeNull());
  it('rejects invalid birth dates and year-specific invalid leap days', () => {
    expect(() =>
      contactSchema.parse({ ...contact, solarMonth: 4, solarDay: 31 }),
    ).toThrow();
    expect(() =>
      contactSchema.parse({ ...contact, birthYear: 2001 }),
    ).toThrow();
  });
  it('rejects unsafe avatar and gift links', () => {
    expect(() =>
      contactSchema.parse({ ...contact, avatar: 'javascript:alert(1)' }),
    ).toThrow();
    expect(() =>
      giftSchema.parse({
        name: '礼物',
        contactId: 'a',
        purchaseUrl: 'javascript:alert(1)',
      }),
    ).toThrow();
  });
  it('rejects invalid timezone, send time and reminder day boundaries', () => {
    const p = {
      emailEnabled: true,
      daysBefore: [7, 0],
      sendTime: '09:00',
      timeZone: 'Asia/Shanghai',
    };
    expect(preferenceSchema.parse(p).daysBefore).toEqual([7, 0]);
    for (const patch of [
      { daysBefore: [-1] },
      { daysBefore: [46] },
      { sendTime: '25:00' },
      { timeZone: 'Mars/X' },
    ])
      expect(() => preferenceSchema.parse({ ...p, ...patch })).toThrow();
  });
  it('rejects a birth year later than this year even without the browser check', () => {
    const spring = { ...contact, solarMonth: 3, solarDay: 1 };
    expect(
      contactSchema.safeParse({ ...spring, birthYear: 2001 }).success,
    ).toBe(true);
    expect(
      contactSchema.safeParse({
        ...spring,
        birthYear: new Date().getUTCFullYear(),
      }).success,
    ).toBe(true);
    expect(
      contactSchema.safeParse({
        ...spring,
        birthYear: new Date().getUTCFullYear() + 2,
      }).success,
    ).toBe(false);
  });
  it('does not accept fractional cents or a negative budget', () => {
    expect(() =>
      giftSchema.parse({ name: '礼物', contactId: 'a', budget: '10.001' }),
    ).toThrow();
    expect(() =>
      giftSchema.parse({ name: '礼物', contactId: 'a', budget: '-1' }),
    ).toThrow();
  });
});
describe('CSV safety and correctness', () => {
  it('parses quoted commas, escaped quotes and multiline values', () => {
    const rows = [
      ['name', 'notes'],
      ['小林,先生', '第一行' + String.fromCharCode(10) + '他说"你好"'],
    ];
    expect(parseCsv(encodeCsv(rows))).toEqual(rows);
  });
  it('neutralizes spreadsheet formulas', () => {
    expect(encodeCsv([['=HYPERLINK("bad")', '+cmd', '@SUM(1)']])).toContain(
      "'=HYPERLINK",
    );
  });
  it('also neutralizes carriage returns and marks spreadsheets as UTF-8', () => {
    expect(encodeCsv([['\r=1', '\t=1']])).toContain("'\r=1");
    expect(encodeCsv([['\r=1', '\t=1']])).toContain("'\t=1");
    const document = encodeCsvDocument([['name'], ['小林']]);
    expect(document.charCodeAt(0)).toBe(0xfeff);
    expect(parseCsv(document)).toEqual([['name'], ['小林']]);
  });
  it('re-imports an exported file without keeping the formula guard', () => {
    expect(unguardFormula("'+8613800000000")).toBe('+8613800000000');
    expect(unguardFormula("'小林")).toBe("'小林");
    const exported = encodeCsv([
      ['name', 'birthdayType', 'solarMonth', 'solarDay', 'phone', 'notes'],
      ['@小林', 'SOLAR', '6', '15', '+8613800000000', '- 喜欢喝茶'],
    ]);
    expect(exported).toContain("'+8613800000000");
    expect(contactsFromCsv(exported)[0]).toMatchObject({
      name: '@小林',
      phone: '+8613800000000',
      notes: '- 喜欢喝茶',
    });
    // The guard looks past leading whitespace, so the reversal must too.
    const spaced = encodeCsv([['  =1', '\t+1']]);
    expect(spaced).toContain("'  =1");
    expect(parseCsv(spaced).map((row) => row.map(unguardFormula))).toEqual([
      ['  =1', '\t+1'],
    ]);
  });
  it('reads GBK spreadsheets and refuses text it cannot decode', () => {
    const gbk = Buffer.concat([
      Buffer.from('name,birthdayType,solarMonth,solarDay\n'),
      // GBK bytes for 小林; C1 is never valid UTF-8, so detection falls back.
      Buffer.from([0xd0, 0xa1, 0xc1, 0xd6]),
      Buffer.from(',SOLAR,6,15'),
    ]);
    const decoded = decodeCsvFile(new Uint8Array(gbk));
    expect(decoded.encoding).toBe('gbk');
    expect(decoded.text).toContain('小林');
    expect(
      decodeCsvFile(new Uint8Array(Buffer.from('小林', 'utf8'))).encoding,
    ).toBe('utf-8');
    expect(() => decodeCsvFile(new Uint8Array([0xff, 0x80]))).toThrow('编码');
    expect(() =>
      contactsFromCsv(
        'name,birthdayType,solarMonth,solarDay\n\uFFFD,SOLAR,6,15',
      ),
    ).toThrow('编码');
  });
  it('rejects malformed quote boundaries', () =>
    expect(() =>
      parseCsv('name,notes' + String.fromCharCode(10) + 'a,"unterminated'),
    ).toThrow());
  it('rejects oversized input', () =>
    expect(() => parseCsv('a'.repeat(2_000_001))).toThrow());
});
