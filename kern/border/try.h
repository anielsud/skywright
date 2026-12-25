// What the border is tried with (tools/test/borderScript.js: the suite `border`, and the native test app), and the example of a section (../border.h; src/link.js)
//   say n: the next number, or it's a gap; told back as `said`: which event it is, n, the text      fly n: the same, of this flight only: `flew`      next: another flight
//   burst n: n events at once      add: a question, of any numbers and a text      flown: one that's only for this flight, and never answered      bulk n: n bytes; given: the numbers the page set last
#define TRY_SHOWS(X, R) X(count) X(last) X(gaps) X(events) X(refused) R(row, 100)
#define TRY_TELLS(X, F) X(said) F(flew)
#define TRY_TAKES(X, R) X(mark) R(few, 5)
#define TRY_HEARS(X, F) X(say) F(fly) X(next) X(burst) X(add) F(flown) X(bulk) X(given)
SECTION(Try, TRY, 15, 50)
static void hear(Border& B, Try::Hear what, const Rec& r) {
  using H = Try::Hear; using T = Try::Tell; Try::Shows& S = B.show<Try>(); const int n = (int)clampd(r[0], 0, 1 << 24);
  switch (what) {
    case H::say: S.count++; if (n != S.last + 1) S.gaps++; S.last = n; S.row[n % 100] = n; if (B.tellText(T::said, r.text(), S.events + 1, n)) S.events++; else S.refused++; break;
    case H::fly: if (B.tell(T::flew, S.events + 1, n)) S.events++; else S.refused++; break;
    case H::next: B.flight++; break;
    case H::burst: for (int i = 0; i < n; i++) if (B.tell(T::said, S.events + 1, 0)) S.events++; else S.refused++; break;
    case H::add: { double s = 0; for (int i = 0; i < r.nums; i++) s += r[i]; B.answerText(r.no, r.flight, r.text(), s, S.last, S.events); break; }
    case H::bulk: { u8* p = (u8*)halloc(n + 1); for (int i = 0; i < n; i++) p[i] = (u8)(i * 7 + (i >> 8)); if (!B.answerBytes(r.no, r.flight, p, n, n)) B.answer(r.no, r.flight, -1); hfree(p); break; }
    case H::given: { const Try::Takes& t = B.take<Try>(); B.answer(r.no, r.flight, t.mark, t.few[0], t.few[4], B.given); break; }
    default: break;
  }
}
