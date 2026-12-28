import { MEMBER_THEME_KEY, applyMemberTheme, readMemberTheme, withTwins } from './member-theme';

/** A Storage stand-in holding one raw value under the shell's key. */
function store(raw: string | null): Pick<Storage, 'getItem'> {
  return { getItem: (k: string) => (k === MEMBER_THEME_KEY ? raw : null) };
}
const entry = (tokens: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, theme: 'trans', tokens, ...extra });

describe('member theme on the sign-in page (#1583)', () => {
  const root = () => document.documentElement;
  let set: string[] = [];
  afterEach(() => {
    for (const name of set) root().style.removeProperty(name);
    set = [];
  });

  it('applies the tokens the shell kept, with their --hug-* twins, on <html>', () => {
    set = applyMemberTheme(root(), store(entry({ '--sd-bg-0': '#101820', '--sd-accent': '#5bcefa' })));
    expect(root().style.getPropertyValue('--sd-bg-0')).toBe('#101820');
    expect(root().style.getPropertyValue('--hug-bg-0')).toBe('#101820');
    expect(root().style.getPropertyValue('--hug-accent')).toBe('#5bcefa');
    expect(set.sort()).toEqual(['--hug-accent', '--hug-bg-0', '--sd-accent', '--sd-bg-0']);
  });

  it('outranks the domain stylesheet, as the shell does', () => {
    const sheet = document.createElement('style');
    sheet.textContent = ':root:root { --hug-bg-0: #000001; }';
    document.head.appendChild(sheet);
    try {
      set = applyMemberTheme(root(), store(entry({ '--sd-bg-0': '#101820' })));
      expect(getComputedStyle(root()).getPropertyValue('--hug-bg-0').trim()).toBe('#101820');
    } finally {
      sheet.remove();
    }
  });

  it('keeps an explicit --hug-* twin instead of overwriting it', () => {
    expect(withTwins({ '--sd-text': '#eeeeee', '--hug-text': '#ffffff' } as Record<string, string>)['--hug-text'])
      .toBe('#ffffff');
  });

  it('keeps gradients and quoted names, which real themes carry', () => {
    const tokens = readMemberTheme(store(entry({
      '--sd-flag-stripes': 'linear-gradient(180deg, #5bcefa 0% 20%, #f5a9b8 20% 40%)',
      '--sd-flag-name': '"Transgender"',
      '--sd-primary-rgb': '91,206,250',
    })));
    expect(tokens).toEqual({
      '--sd-flag-stripes': 'linear-gradient(180deg, #5bcefa 0% 20%, #f5a9b8 20% 40%)',
      '--sd-flag-name': '"Transgender"',
      '--sd-primary-rgb': '91,206,250',
    });
  });

  it('drops names outside --sd-* and values that could break out or load anything', () => {
    const tokens = readMemberTheme(store(entry({
      '--sd-ok': '#123456',
      'color': 'red',
      '--hug-bg-0': '#000000',
      '--sd-Bad': '#111111',
      '--sd-img': 'url(https://evil.example/x.png)',
      '--sd-img2': 'URL (x)',
      '--sd-semi': '#fff; background: red',
      '--sd-brace': '#fff } body { display: none',
      '--sd-comment': '#fff /* x',
      '--sd-tag': '</style>',
      '--sd-slash': '\\75 rl(x)',
      '--sd-ctl': '#fff\n',
      '--sd-long': '#'.repeat(600),
      '--sd-num': 3,
      '--sd-empty': '  ',
    })));
    expect(tokens).toEqual({ '--sd-ok': '#123456' });
  });

  it('changes nothing for a missing, broken or foreign entry', () => {
    for (const raw of [null, '', 'not json', '"a string"', '[]', JSON.stringify({ v: 2, theme: 'x', tokens: { '--sd-a': '#000000' } }),
      JSON.stringify({ v: 1, tokens: { '--sd-a': '#000000' } }), JSON.stringify({ v: 1, theme: 'x', tokens: [] }),
      entry({ 'color': 'red' })]) {
      expect(applyMemberTheme(root(), store(raw))).withContext(String(raw)).toEqual([]);
    }
    expect(root().style.getPropertyValue('--sd-a')).toBe('');
  });

  it('refuses an oversized map outright', () => {
    const many: Record<string, string> = {};
    for (let i = 0; i < 401; i++) many[`--sd-t${i}`] = '#000000';
    expect(readMemberTheme(store(entry(many)))).toBeNull();
  });

  it('never throws when storage itself does', () => {
    const throwing = { getItem: () => { throw new Error('SecurityError'); } };
    expect(applyMemberTheme(root(), throwing)).toEqual([]);
    expect(applyMemberTheme(null, store(entry({ '--sd-a': '#000000' })))).toEqual([]);
    expect(applyMemberTheme(root(), null)).toEqual([]);
  });
});
