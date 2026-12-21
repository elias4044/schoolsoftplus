export const maxBytes = 4_000_000;
const types = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
export function extension(name: string) {
  if (!/^[^/\\\p{C}]{1,144}\.[a-z0-9]{3,4}$/iu.test(name)) return '';
  const ext = name.split('.').pop()!.toLowerCase();
  return Object.hasOwn(types, ext) ? (ext as keyof typeof types) : '';
}

// Inspect the ZIP directory without inflating untrusted entries.
function office(b: Buffer, main: string) {
  const end = b.lastIndexOf('PK\x05\x06');
  if (end < 0 || end + 22 > b.length) return false;
  let p = b.readUInt32LE(end + 16),
    size = 0;
  const names = new Set<string>();
  const count = b.readUInt16LE(end + 10);
  if (count > 4096 || p + b.readUInt32LE(end + 12) !== end) return false;
  for (let i = 0; i < count; i++) {
    if (p + 46 > end || b.readUInt32LE(p) !== 0x02014b50 || b.readUInt16LE(p + 8) & 1) return false;
    const len = b.readUInt16LE(p + 28);
    const name = b.toString('utf8', p + 46, p + 46 + len);
    const local = b.readUInt32LE(p + 42);
    size += b.readUInt32LE(p + 24);
    if (
      size > 64_000_000 ||
      local + 30 > end ||
      b.readUInt32LE(local) !== 0x04034b50 ||
      b.toString('utf8', local + 30, local + 30 + len) !== name ||
      /vbaProject|\.exe$|\\|^\/|\.\.\//i.test(name) ||
      names.has(name)
    )
      return false;
    names.add(name);
    p += 46 + len + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return p === end && names.has('[Content_Types].xml') && names.has(main);
}
function dimensions(width: number, height: number) {
  return width > 0 && height > 0 && width <= 16384 && height <= 16384 && width * height <= 32000000;
}
function jpegSize(b: Buffer) {
  let offset = 2;
  while (offset + 4 <= b.length) {
    if (b[offset++] !== 255) return false;
    while (b[offset] === 255) offset++;
    if (offset + 3 > b.length) return false;
    const marker = b[offset++];
    const length = b.readUInt16BE(offset);
    if (length < 2 || offset + length > b.length || marker === 218) return false;
    if ([192, 193, 194].includes(marker))
      return length >= 8 && dimensions(b.readUInt16BE(offset + 5), b.readUInt16BE(offset + 3));
    offset += length;
  }
  return false;
}
function webpSize(b: Buffer) {
  if (b.length < 25) return false;
  switch (b.toString('ascii', 12, 16)) {
    case 'VP8X':
      return (
        b.length >= 30 &&
        !(b[20] & 2) &&
        dimensions(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1)
      );
    case 'VP8 ':
      return b.length >= 30 && dimensions(b.readUInt16LE(26) & 16383, b.readUInt16LE(28) & 16383);
    case 'VP8L': {
      const bits = b.readUInt32LE(21);
      return b[20] === 47 && dimensions((bits & 16383) + 1, ((bits >>> 14) & 16383) + 1);
    }
    default:
      return false;
  }
}
export function validate(name: string, b: Buffer) {
  const ext = extension(name);
  if (!ext || !b.length || b.length > maxBytes) return null;
  const head = b.toString('latin1', 0, 16);
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      if (!head.startsWith('\xff\xd8\xff') || b.at(-2) !== 255 || b.at(-1) !== 217 || !jpegSize(b))
        return null;
      break;
    case 'png':
      if (
        !head.startsWith('\x89PNG\r\n\x1a\n') ||
        !head.endsWith('IHDR') ||
        b.length < 45 ||
        !dimensions(b.readUInt32BE(16), b.readUInt32BE(20)) ||
        b.toString('latin1', -8 + b.length, b.length - 4) !== 'IEND'
      )
        return null;
      break;
    case 'webp':
      if (
        !head.startsWith('RIFF') ||
        !head.includes('WEBPVP8') ||
        b.readUInt32LE(4) + 8 !== b.length ||
        !webpSize(b)
      )
        return null;
      break;
    case 'pdf':
      if (!head.startsWith('%PDF-') || !b.subarray(-1024).includes('%%EOF')) return null;
      break;
    case 'txt':
      try {
        if (new TextDecoder('utf-8', { fatal: true }).decode(b).includes('\0')) return null;
      } catch {
        return null;
      }
      break;
    default:
      if (
        !head.startsWith('PK\x03\x04') ||
        !office(b, ext === 'docx' ? 'word/document.xml' : 'ppt/presentation.xml')
      )
        return null;
  }
  return types[ext];
}
