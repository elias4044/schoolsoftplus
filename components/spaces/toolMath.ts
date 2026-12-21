const functions: Record<string, (n: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sqrt: Math.sqrt,
  ln: Math.log,
  log: Math.log10,
  abs: Math.abs,
  exp: Math.exp,
};
// Bounded arithmetic grammar. Powers associate to the right, ahead of unary signs. 👍
export function calculate(source: string) {
  if (source.length > 300) throw Error('Expression too long');
  const parts =
    source
      .replaceAll('×', '*')
      .replaceAll('÷', '/')
      .replaceAll('π', 'pi')
      .match(/(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z]+|\S/gi) ?? [];
  let index = 0;
  function take(token: string) {
    if (parts[index] !== token) return false;
    index++;
    return true;
  }
  function group() {
    if (!take('(')) throw Error('Expected (');
    const value = sum();
    if (!take(')')) throw Error('Expected )');
    return value;
  }
  function factor(): number {
    if (take('-')) return -factor();
    if (take('+')) return factor();
    const token = parts[index];
    let value: number;
    if (token === '(') value = group();
    else if (take('pi')) value = Math.PI;
    else if (take('e')) value = Math.E;
    else if (Object.hasOwn(functions, token)) {
      index++;
      value = functions[token](group());
    } else {
      value = Number(parts[index++]);
      if (!Number.isFinite(value)) throw Error('Expected a number');
    }
    if (take('%')) value /= 100;
    return take('^') ? value ** factor() : value;
  }
  function product() {
    let n = factor();
    while (true) {
      if (take('*')) n *= factor();
      else if (take('/')) n /= factor();
      else return n;
    }
  }
  function sum() {
    let n = product();
    while (true) {
      if (take('+')) n += product();
      else if (take('-')) n -= product();
      else return n;
    }
  }
  const n = sum();
  if (index !== parts.length || !Number.isFinite(n)) throw Error('Invalid calculation');
  return String(Number(n.toPrecision(14)));
}

export function webLink(input: string) {
  try {
    const url = new URL(input);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return;
    return url;
  } catch {
    return;
  }
}

export function videoSource(url: URL) {
  const id =
    url.hostname === 'youtu.be'
      ? url.pathname.slice(1)
      : ['www.youtube.com', 'youtube.com', 'm.youtube.com'].includes(url.hostname)
        ? url.searchParams.get('v')
        : null;
  if (id && /^[\w-]{11}$/.test(id)) return 'https://www.youtube-nocookie.com/embed/' + id;
  if (url.hostname === 'vimeo.com' && /^\/\d+$/.test(url.pathname))
    return 'https://player.vimeo.com/video' + url.pathname + '?dnt=1';
}
