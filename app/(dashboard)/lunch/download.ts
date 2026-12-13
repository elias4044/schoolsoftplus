import { mealText, menuCalendar, menuText, type MenuDay } from './menu';

export type Format = 'png' | 'ics' | 'txt';

async function menuImage(title: string, days: MenuDay[], art: SVGSVGElement) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const font = '30px system-ui, sans-serif';
  ctx.font = font;
  const wrap = (text: string) => {
    const lines: string[] = [];
    let current = '';
    for (const word of text.split(/\s+/)) {
      const candidate = current ? current + ' ' + word : word;
      if (ctx.measureText(candidate).width <= 932) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = '';
      for (const char of word) {
        if (ctx.measureText(current + char).width > 932) {
          lines.push(current);
          current = '';
        }
        current += char;
      }
    }
    if (current) lines.push(current);
    return lines;
  };
  const blocks = days.map((day) => ({
    day,
    lines: day.meals.length ? day.meals.flatMap((m) => wrap(mealText(m))) : [day.empty],
  }));
  canvas.width = 1080;
  canvas.height = 320 + blocks.reduce((h, b) => h + 110 + b.lines.length * 46, 0);
  ctx.fillStyle = '#fffbf3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#30213c';
  ctx.fillRect(0, 0, 1080, 244);
  ctx.fillStyle = '#ffbe97';
  ctx.font = '600 25px system-ui';
  ctx.fillText('SchoolSoft+', 64, 62);
  ctx.fillStyle = '#fff9ed';
  const [heading, ...details] = title.split(' · ');
  ctx.font = '700 54px system-ui';
  ctx.fillText(heading, 64, 134, 620);
  ctx.font = font;
  ctx.fillText(details.join(' · '), 64, 190, 640);
  const svg = art.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('width', '840');
  svg.setAttribute('height', '600');
  const img = new Image();
  img.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await img.decode();
  ctx.drawImage(img, 708, 0, 342, 244);
  let y = 244;
  for (const { day, lines } of blocks) {
    ctx.fillStyle = '#973a26';
    ctx.font = '700 34px system-ui';
    ctx.fillText(day.name + ' · ' + day.date, 64, y + 58);
    ctx.fillStyle = '#30213c';
    ctx.font = font;
    y += 64;
    for (const line of lines) {
      y += 46;
      ctx.fillText(line, 64, y);
    }
    y += 46;
    ctx.fillStyle = '#dfd5cb';
    ctx.fillRect(64, y, 952, 2);
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Image unavailable'))),
      'image/png'
    )
  );
}

export async function downloadMenu(
  format: Format,
  title: string,
  days: MenuDay[],
  art: SVGSVGElement
) {
  const file =
    format === 'png'
      ? await menuImage(title, days, art)
      : format === 'ics'
        ? new Blob([menuCalendar(days)], { type: 'text/calendar;charset=utf-8' })
        : new Blob([menuText(title, days)], { type: 'text/plain;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = 'lunch-' + days[0].key + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
