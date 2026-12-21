// Node suite: which renderer a start uses (#642, src/gfx/rendererChoice.js). The rule, exactly (counts and flags, no timing):
// New is the default at Low only; an explicit saved choice stands; nothing saved is not a choice; a settings record older than
// v 2 does not count its quality; failures in a row turn Automatic off until the version changes.
import { chooseRenderer, FAIL_LIMIT } from '../../src/gfx/rendererChoice.js';
export const nodeSuite = { files: ['src/gfx/rendererChoice.js', 'tools/test/rendererchoice.js'], headless: true };

export function cases() { return [{ id: 'renderer choice' }]; }

export async function runCase(c) {
  const out = [], V = '1.0.0', W = '2.0.0';
  const t = (name, saved, fails, want, ver = V) => { const r = chooseRenderer(saved, fails, ver); out.push({ name: `${c.id}: ${name}`, ok: r.renderer === want, why: `got ${r.renderer} (${r.reason}), wanted ${want}` }); };
  t('first ever launch (nothing saved): Classic', null, null, 'classic');
  t('nothing saved for the renderer, Auto quality: Classic', { quality: 'auto', v: 3 }, {}, 'classic');
  t('nothing saved for the renderer, Low: New', { quality: 'low', v: 3 }, {}, 'new');
  t('Medium, High, Ultra, nothing saved: Classic', { quality: 'medium', v: 3 }, {}, 'classic');
  t('High: Classic', { quality: 'high', v: 3 }, {}, 'classic');
  t('Ultra: Classic', { quality: 'ultra', v: 3 }, {}, 'classic');
  t('saved classic at Low: Classic', { quality: 'low', v: 3, renderer: 'classic' }, {}, 'classic');
  t('saved new at Medium: New', { quality: 'medium', v: 3, renderer: 'new' }, {}, 'new');
  t('an unknown saved renderer is no choice', { quality: 'low', v: 3, renderer: 'bogus' }, {}, 'new');
  t('a record older than v 2 is moved onto Auto by main.js: its Low does not count', { quality: 'low' }, {}, 'classic');
  t('v 2 counts', { quality: 'low', v: 2 }, {}, 'new');
  t('one failed launch is not enough', { quality: 'low', v: 3 }, { n: FAIL_LIMIT - 1, ver: V }, 'new');
  t(`${FAIL_LIMIT} failed launches in a row: Classic`, { quality: 'low', v: 3 }, { n: FAIL_LIMIT, ver: V }, 'classic');
  t('...until the version changes', { quality: 'low', v: 3 }, { n: FAIL_LIMIT, ver: V }, 'new', W);
  t('an explicit new is not turned off by the count', { quality: 'low', v: 3, renderer: 'new' }, { n: 5, ver: V }, 'new');
  t('the tab that lost its core is Classic, whatever was chosen', { quality: 'low', v: 3, renderer: 'new' }, { skip: true }, 'classic');
  t('...and Automatic too', { quality: 'low', v: 3 }, { skip: true }, 'classic');
  const r = chooseRenderer({ quality: 'low', v: 3 }, {}, V);
  out.push({ name: `${c.id}: Automatic says so`, ok: r.auto === true && chooseRenderer({ renderer: 'new' }, {}, V).auto === false, why: JSON.stringify(r) });
  return out;
}
