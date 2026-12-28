/**
 * The signed-in member's theme, on the sign-in page too (hugmesh-generator#1583).
 *
 * This page is shown signed OUT, so it cannot ask `GET /bff/user/appearance/options` which theme a member
 * gets. The host shell (hugmesh-host-shell, MemberThemeService) applies that theme while the member is
 * signed in, and keeps what it applied in `localStorage['hug.memberTheme']` on this device as
 * `{ v: 1, theme, tokens }`: the theme id and its derived `--sd-*` map. This file reads that back and
 * sets the same tokens, plus their `--hug-*` twins (the generator's `css_root` emits both; this repo's
 * styles read `--hug-*`), as inline properties on `<html>`. Inline properties outrank the domain's
 * `hug-theme.css`, as they do in the shell, so the sign-in page looks like the site the member just left.
 *
 * Nothing is derived here: the shell already did the maths, held to the Studio by its parity spec, and a
 * second copy of the derivation and its data (about 140 KB) does not belong on a page whose job is to show
 * a form quickly.
 *
 * What is stored is read as untrusted text: another tab, an extension or a stale build could have written
 * anything there. Only `--sd-*` names pass, and only values with no `url(`, no declaration or rule
 * breakout characters and no control characters, so the worst a bad entry can do is change a colour. Any
 * parse failure, a wrong version or an empty map changes nothing, and the domain's theme shows as before.
 * The theme is decoration and never decides whether someone can sign in.
 */
export const MEMBER_THEME_KEY = 'hug.memberTheme';

const NAME_RE = /^--sd-[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_TOKENS = 400;
const MAX_VALUE = 512;
// Characters that could end the declaration or the rule, open a comment, or start markup.
const UNSAFE_VALUE_RE = /[;{}<>\\]|\/\*|url\s*\(|[\u0000-\u001f\u007f]/i;

/** The `--sd-*` tokens stored for the sign-in page, or null when there is nothing safe to apply. */
export function readMemberTheme(storage: Pick<Storage, 'getItem'> | null): Record<string, string> | null {
  let raw: string | null;
  try {
    raw = storage ? storage.getItem(MEMBER_THEME_KEY) : null;
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const entry = parsed as { v?: unknown; theme?: unknown; tokens?: unknown };
  if (entry.v !== 1 || typeof entry.theme !== 'string' || !entry.theme) return null;
  if (!entry.tokens || typeof entry.tokens !== 'object' || Array.isArray(entry.tokens)) return null;
  const tokens: Record<string, string> = {};
  let count = 0;
  for (const [name, value] of Object.entries(entry.tokens as Record<string, unknown>)) {
    if (++count > MAX_TOKENS) return null;
    if (!NAME_RE.test(name) || typeof value !== 'string') continue;
    if (UNSAFE_VALUE_RE.test(value)) continue;
    const v = value.trim();
    if (!v || v.length > MAX_VALUE) continue;
    tokens[name] = v;
  }
  return Object.keys(tokens).length ? tokens : null;
}

/** Each `--sd-*` token and its `--hug-*` twin, as the generator's `css_root` emits them. */
export function withTwins(tokens: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = { ...tokens };
  for (const [name, value] of Object.entries(tokens)) {
    const twin = '--hug-' + name.slice('--sd-'.length);
    if (!(twin in tokens)) out[twin] = value;
  }
  return out;
}

/**
 * Applies the remembered member theme to `root`. Returns the property names it set (empty when it set
 * nothing), so a caller or a test can take exactly those back off.
 */
export function applyMemberTheme(
  root: HTMLElement | null,
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage,
): string[] {
  if (!root) return [];
  const tokens = readMemberTheme(storage);
  if (!tokens) return [];
  const set: string[] = [];
  for (const [name, value] of Object.entries(withTwins(tokens))) {
    try {
      root.style.setProperty(name, value);
      set.push(name);
    } catch {
      /* one bad value never stops the rest */
    }
  }
  return set;
}
