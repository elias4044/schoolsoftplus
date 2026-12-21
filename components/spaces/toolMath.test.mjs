import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, webLink, videoSource } from './toolMath.ts';
test('calculator precedence, percent, scientific functions and keypad symbols', () => {
  for (const [source, result] of [
    ['-2^2', '-4'],
    ['2^3^2', '512'],
    ['sqrt(9)+sin(π÷2)', '4'],
    ['1e2×20%', '20'],
    ['(2+3)*4', '20'],
  ])
    assert.equal(calculate(source), result);
});
test('invalid input, code and unbounded expressions fail closed', () => {
  for (const source of [
    '1/0',
    'sqrt(-1)',
    'alert(1)',
    'constructor(1)',
    '1 2',
    '3+',
    '('.repeat(301),
  ])
    assert.throws(() => calculate(source));
});
test('bookmarks enforce protocols and restrict embedded hosts', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,test', 'https://user:pw@example.com'])
    assert.equal(webLink(url), undefined);
  assert.equal(
    videoSource(webLink('https://youtube.com.example.org/watch?v=abcdefghijk')),
    undefined
  );
  assert.equal(
    videoSource(webLink('https://youtu.be/abcdefghijk')),
    'https://www.youtube-nocookie.com/embed/abcdefghijk'
  );
});
