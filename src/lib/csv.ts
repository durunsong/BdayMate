import { DomainError } from './errors';
const LF = String.fromCharCode(10),
  CR = String.fromCharCode(13),
  TAB = String.fromCharCode(9);
// A leading mark keeps Excel and WPS from reading Chinese text as ANSI.
export const utf8Bom = String.fromCharCode(0xfeff);
export function parseCsv(input: string): string[][] {
  if (new TextEncoder().encode(input).byteLength > 2_000_000)
    throw new DomainError('CSV 文件不能超过 2 MB');
  const csv = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;
  const cell = () => {
    row.push(field);
    field = '';
    closed = false;
  };
  const line = () => {
    cell();
    if (row.some((v) => v !== '')) rows.push(row);
    row = [];
    if (rows.length > 501) throw new DomainError('每次最多导入 500 行联系人');
  };
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i];
    if (quoted) {
      if (ch === '"') {
        if (csv[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += ch;
      continue;
    }
    if (closed && ch !== ',' && ch !== LF && ch !== CR)
      throw new DomainError('CSV 引号后含有无效字符');
    if (ch === '"') {
      if (field) throw new DomainError('CSV 引号位置不正确');
      quoted = true;
    } else if (ch === ',') cell();
    else if (ch === LF || ch === CR) {
      if (ch === CR && csv[i + 1] === LF) i++;
      line();
    } else field += ch;
  }
  if (quoted) throw new DomainError('CSV 引号未闭合');
  if (field || row.length || closed) line();
  if (rows.length && rows.some((r) => r.length !== rows[0].length))
    throw new DomainError('CSV 每行的列数必须与表头一致');
  return rows;
}
/** True when a spreadsheet would evaluate the value as a formula. */
const formulaLead = (value: string) =>
  ['=', '+', '-', '@'].includes(value.trimStart().charAt(0)) ||
  value.startsWith(TAB) ||
  value.startsWith(CR);
export function encodeCsv(rows: string[][]): string {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const safe = formulaLead(value) ? "'" + value : value;
          return '"' + safe.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join(CR + LF);
}
export function encodeCsvDocument(rows: string[][]): string {
  return utf8Bom + encodeCsv(rows);
}
/** Inverse of the export guard, so a re-import restores the original value. */
export function unguardFormula(value: string): string {
  return value.startsWith("'") && formulaLead(value.slice(1))
    ? value.slice(1)
    : value;
}
/** Chinese Excel often saves GBK; strict decoding never invents mojibake. */
export function decodeCsvFile(bytes: Uint8Array): {
  text: string;
  encoding: 'utf-8' | 'gbk';
} {
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      encoding: 'utf-8',
    };
  } catch {
    try {
      return {
        text: new TextDecoder('gbk', { fatal: true }).decode(bytes),
        encoding: 'gbk',
      };
    } catch {
      throw new DomainError(
        '无法识别文件编码，请另存为 UTF-8 编码的 CSV 后重试',
      );
    }
  }
}
