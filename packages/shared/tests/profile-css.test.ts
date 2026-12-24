import { describe, expect, it } from 'vitest';
import { sanitizeScopedProfileCss } from '../src/index.js';

describe('custom profile CSS from a shared theme file', () => {
  it.each([
    ['escaped url', String.raw`.a { background: \75rl(https://evil.example/x.png); }`],
    ['image-set', `.a { background: image-set("https://evil.example/x.png" 1x); }`],
    ['prefixed image-set', `.a { background-image: -webkit-image-set("https://evil.example/x.png" 1x); }`],
    ['src()', `.a { background: src("https://evil.example/x.png"); }`],
    ['url split by a comment', `.a { background: ur/**/l(https://evil.example/x.png); }`],
    ['unclosed url', `.a { background: url(https://evil.example/x.png }`],
    ['custom property', `.a { --x: url("https://evil.example/x.png"); }`],
  ])('cannot load a remote file with %s', (_name, css) => {
    expect(sanitizeScopedProfileCss(css)).not.toMatch(/evil\.example|\\/);
  });

  it.each(['.questa-profile-root ~ *', '.questa-profile-root + div', '~ aside', '+ aside', '.questa-profile-root.x~*'])(
    'cannot style the rest of the app with the selector %s',
    (selector) => {
      expect(sanitizeScopedProfileCss(`${selector} { display: none; }`)).toBe('');
    }
  );

  it('cannot cover the window', () => {
    const safe = '.questa-profile-root .a { color: red; }';
    expect(sanitizeScopedProfileCss('.a { position: fixed; color: red; }')).toBe(safe);
    expect(sanitizeScopedProfileCss('.a { position: fi\\78 ed; color: red; }')).toBe(safe);
  });

  it('keeps ordinary styling', () => {
    const css = [
      '.card + .card { margin-top: 4px; }',
      '.card { background: linear-gradient(90deg, rgba(0,0,0,.2), var(--x)); transform: translateY(calc(1px + 2px)); }',
    ].join('\n');
    const out = sanitizeScopedProfileCss(css);
    expect(out).toContain('.questa-profile-root .card + .card { margin-top: 4px; }');
    expect(out).toContain('linear-gradient(90deg, rgba(0,0,0,.2), var(--x))');
    expect(out).toContain('translateY(calc(1px + 2px))');
  });
});
