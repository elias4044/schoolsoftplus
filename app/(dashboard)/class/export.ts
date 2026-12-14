import type { Group, Tab } from './directory';

export const formats = {
  csv: ['CSV', 'text/csv'],
  tsv: ['Tab-separated', 'text/tab-separated-values'],
  vcf: ['vCard contacts', 'text/vcard'],
  json: ['JSON', 'application/json'],
} as const;
export type Format = keyof typeof formats;

function escapeCard(value: string) {
  return value.replace(/([\\;,])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
}

// Fold at 75 UTF-8 bytes without splitting a Unicode character.
function fold(line: string) {
  const encoder = new TextEncoder();
  let result = '',
    length = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) {
      result += '\r\n ';
      length = 1;
    }
    result += char;
    length += bytes;
  }
  return result;
}

export function serializeDirectory(groups: Group[], format: Format, includeAddresses = false) {
  const rows = groups.flatMap(({ section, members }) =>
    members.map((p) =>
      'roles' in p
        ? {
            Section: section,
            Name: p.name,
            Roles: p.roles.join('; '),
            Email: p.email,
            Phone: p.workphone,
          }
        : { Name: p.name, Email: p.email, ...(includeAddresses ? { Address: p.address } : {}) }
    )
  );
  if (format === 'json') return JSON.stringify(rows, null, 2);
  if (format === 'vcf')
    return (
      rows
        .flatMap((row) => [
          'BEGIN:VCARD',
          'VERSION:3.0',
          'FN:' + escapeCard(row.Name),
          'N:' + escapeCard(row.Name) + ';;;;',
          ...(row.Email ? ['EMAIL;TYPE=INTERNET:' + escapeCard(row.Email)] : []),
          ...('Phone' in row && row.Phone ? ['TEL;TYPE=WORK:' + escapeCard(row.Phone)] : []),
          ...('Section' in row && row.Section ? ['ORG:' + escapeCard(row.Section)] : []),
          ...('Roles' in row && row.Roles ? ['TITLE:' + escapeCard(row.Roles)] : []),
          ...('Address' in row && row.Address
            ? ['ADR;TYPE=HOME:;;' + escapeCard(row.Address) + ';;;;']
            : []),
          'END:VCARD',
        ])
        .map(fold)
        .join('\r\n') + '\r\n'
    );

  const headers = Object.keys(rows[0] ?? {});
  const lines = [headers, ...rows.map((row) => Object.values(row))];
  return (
    '\uFEFF' +
    lines
      .map((line) =>
        line
          .map((cell) => {
            const text = String(cell ?? '')
              .replace(/\r\n?|\n/g, ', ')
              .replaceAll('\t', ' ');
            const safe = /^\s*[=+@-]/.test(text) ? "'" + text : text;
            return format === 'csv' ? '"' + safe.replaceAll('"', '""') + '"' : safe;
          })
          .join(format === 'csv' ? ',' : '\t')
      )
      .join('\r\n')
  );
}

export function downloadDirectory(
  tab: Tab,
  groups: Group[],
  format: Format,
  includeAddresses: boolean
) {
  const data = serializeDirectory(groups, format, includeAddresses);
  const url = URL.createObjectURL(
    new Blob([data], { type: formats[format][1] + ';charset=utf-8' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = tab + '.' + format;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
