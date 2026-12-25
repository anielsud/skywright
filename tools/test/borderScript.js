// The border's script (kern/border.h, src/link.js), played against its Try section (kern/border/try.h): by the suite `border` over every way there is, and by the native test app's page
// (tools/native/app). Commands, questions and events at random, bursts, new flights; what comes back has to be all of it, in order, each once. A page that comes after another goes on from
// where the game says it is.
//   turn: waits a page's frame; n: how many steps; stop(i): true: this page dies here -> { checks: [[what, whether, why]], seen: the events it was told, said: the numbers }
export async function play(link, { turn, n = 400, seed = 1, stop = null, quiet = 4000 }) {
  let q = seed; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, whole = (k) => Math.floor(rnd() * k), checks = [], seen = [], bad = [], ok = (what, v, why = '') => checks.push([what, !!v, String(why)]), wrong = (s) => { if (bad.length < 5) bad.push(s); };
  let v = 0, first = 0, echoes = 0, dropped = 0, answers = 0, failed = 0, flew = 0; const T = link.P.try, said = [], words = (k) => `№${k} ${'ü'.repeat(k % 9)}`;
  const event = (e, k) => { if (!first) first = e; else if (e <= seen.at(-1)) wrong(`event ${e} after ${seen.at(-1)}`); seen.push(e); }; // (a gap: one of a flight that's over)
  link.on('try.said', (e, k, text) => { event(e); if (!k) return; echoes++; if (said.length && k !== said.at(-1) + 1) wrong(`${k} after ${said.at(-1)}`); said.push(k); if (text !== words(k)) wrong(`the text of ${k}: ${text}`); });
  link.on('try.flew', (e, k) => { event(e); flew++; if (k !== link.P.flight) wrong(`flight ${k} in ${link.P.flight}`); });
  // till all that was asked for is done and told, and nothing has changed for a while (the numbers go over every 50 ms at most)
  const calm = async () => { let still = 0; for (let i = 0, d = 0; i < quiet && still < 40; i++) { if (i % 60 === 0) d = link.do('try.fly', link.P.flight); link.frame(); await turn(); still = link.P.done >= d && T.events === seen.at(-1) ? still + 1 : 0; } };
  const ask = async (...a) => { let r, e; link.ask(...a).then((x) => (r = x), (x) => (e = x)); for (let i = 0; i < quiet && !r && !e; i++) { link.frame(); await turn(); } if (e) throw e; return r; };
  v = (await ask('try.add'))[1]; const from = v, waits = [];
  for (let i = 0; i < n; i++) {
    for (let k = whole(4); k > 0; k--) {
      const w = rnd(); if (w < 0.6) { v++; link.do('try.say', v, words(v)); } else if (w < 0.72) link.do('try.fly', link.P.flight); else if (w < 0.75) link.do('try.next'); else if (w < 0.78) link.do('try.burst', whole(60));
      else if (w < 0.9) { const a = [rnd() * 1e6, rnd() / 3, -i], s = words(i); waits.push(link.ask('try.add', ...a, s).then((r) => { answers++; if (r[0] !== 0 + a[0] + a[1] + a[2] || r[3] !== s) wrong(`the answer of ${a}: ${r}`); })); }
      else if (w < 0.95) link.ask('try.flown').then(() => wrong('an answer nobody gave'), () => failed++); else { const size = whole(50000); waits.push(link.ask('try.bulk', size).then(([m, b]) => { answers++; if (m !== size || (size && b.length !== size)) wrong(`${size} bytes: ${m} ${b?.length}`); for (let j = 0; j < size; j++) if (b[j] !== ((j * 7 + (j >> 8)) & 255)) { wrong(`byte ${j} of ${size}`); break; } })); }
    }
    link.set.try.mark = i; link.set.try.few[4] = -i; link.frame(); await turn(); if (stop?.(i, seen)) return { checks, seen, said, bad };
  }
  await calm(); let open = waits.length; Promise.all(waits).then(() => (open = 0)); for (let i = 0; i < quiet && open; i++) { link.frame(); await turn(); }
  const end = await ask('try.add'), given = await ask('try.given'); link.do('try.next'); await calm();
  ok('every number, in order, each once', T.gaps === 0 && T.last === v && end[1] === v && v > from, `${from} to ${T.last} of ${v}, ${T.gaps} gaps`); ok('told of each, in order', echoes >= v - from && said.at(-1) === v, `${echoes} of ${v - from}`); ok('every event told', seen.at(-1) <= T.events && T.refused === 0, `${first} to ${seen.at(-1)} of ${T.events}, ${T.refused} refused`);
  ok('every question answered', !open && answers === waits.length && answers > 5, `${answers} of ${waits.length}`); ok('a question of a flight that is over fails', failed > 0, failed); ok("this flight's events", flew > 3, flew); ok('the newest numbers, there', given[0] === n - 1 && given[2] === 1 - n, given); ok('and back', Array.from(T.row).every((x, i) => x === lastWith(v, i)), T.row.join()); ok('nothing else', !bad.length, bad.join('; ')); ok('no faults', !link.faults && !link.P.lost, `${link.faults} ${link.P.lost}`);
  return { checks, seen, said, bad };
}
const lastWith = (v, i) => { const k = v - ((v - i) % 100 + 100) % 100; return k > 0 ? k : 0; };
