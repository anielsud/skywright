// A design and the code it's shared by (src/design.js encodeDesign, decodeDesign): base64 of the UTF-8 of a short JSON, {"n": name, "l": livery, "v": 1 when it stands up,
// "p": [[part, place, turn, mirrored, paint, what it hangs on, size?, {"w": power, "b": burn}?]]}. Written byte for byte as the game has always written it, places to 3 decimals and turns
// to 4; read as the game has always read it. The page hands a design over, and is handed one back, as a run of numbers: a text is its length and its characters' numbers.
#pragma once
#include "decimal.h"
namespace share {
// ---- writing
enum { GONE, NUMBER, NUL }; // (power, burn as the design has them: not there, a number, null)
struct Out {
  Vec<u8> b;
  void c(int u) { b.push((u8)u); }
  void s(const char* t) { while (*t) c(*t++); }
  void num(double x) { char t[40]; const int n = decimal::write(x, t); for (int i = 0; i < n; i++) c(t[i]); }
  void hex(u32 u) { s("\\u"); for (int k = 12; k >= 0; k -= 4) c("0123456789abcdef"[(u >> k) & 15]); }
  // a text as JSON.stringify quotes it, in UTF-8
  void text(const double* t, int n) {
    c('"');
    for (int i = 0; i < n; i++) {
      u32 u = (u32)t[i];
      if (u == '"' || u == '\\') { c('\\'); c(u); } else if (u == 8) s("\\b"); else if (u == 9) s("\\t"); else if (u == 10) s("\\n"); else if (u == 12) s("\\f"); else if (u == 13) s("\\r"); else if (u < 32) hex(u);
      else if (u < 0x80) c(u); else if (u < 0x800) { c(0xc0 | (u >> 6)); c(0x80 | (u & 63)); }
      else if (u >= 0xd800 && u < 0xe000) { const u32 v = i + 1 < n ? (u32)t[i + 1] : 0; if (u < 0xdc00 && v >= 0xdc00 && v < 0xe000) { const u32 p = 0x10000 + ((u - 0xd800) << 10) + (v - 0xdc00); c(0xf0 | (p >> 18)); c(0x80 | ((p >> 12) & 63)); c(0x80 | ((p >> 6) & 63)); c(0x80 | (p & 63)); i++; } else hex(u); }
      else { c(0xe0 | (u >> 12)); c(0x80 | ((u >> 6) & 63)); c(0x80 | (u & 63)); }
    }
    c('"');
  }
};
// whether `in` is as long as it says it is (it came over the border)
static bool whole(const double* in, int n) {
  int k = 0; const auto text = [&]() { if (k >= n || !(in[k] >= 0) || in[k] > n - k - 1) return false; k += 1 + (int)in[k]; return true; }; if (!text() || !text() || k + 2 > n) return false; k++; const double parts = in[k++];
  for (double i = 0; i < parts; i++) { if (!text() || k + 18 > n) return false; k += 18; } return k == n;
}
// in: name, livery (length 0: none), stands up, parts; each: id, place 3, turn 4, mirrored, paint, parent (NaN: null), sized, size 3, power's state and value, burn's -> the code's characters
static void encode(const double* in, Vec<u8>& code) {
  Out o; const double* p = in; const auto take = [&](int& n) { n = (int)*p++; const double* t = p; p += n; return t; };
  int n; const double* t = take(n); o.s("{\"n\":"); o.text(t, n); t = take(n); if (n) { o.s(",\"l\":"); o.text(t, n); } if (*p++ != 0) o.s(",\"v\":1"); o.s(",\"p\":[");
  const int parts = (int)*p++;
  for (int i = 0; i < parts; i++) {
    if (i) o.c(','); o.c('['); t = take(n); o.text(t, n); o.s(",["); for (int k = 0; k < 3; k++) { if (k) o.c(','); o.num(decimal::places(p[k], 3)); } o.s("],["); p += 3; for (int k = 0; k < 4; k++) { if (k) o.c(','); o.num(decimal::places(p[k], 4)); } p += 4;
    o.s("],"); o.c(*p++ != 0 ? '1' : '0'); o.c(','); o.num(*p++); o.c(','); o.num(*p++);
    const bool sized = *p++ != 0; const double* z = p; p += 3; const int ws = (int)p[0], bs = (int)p[2]; const double w = p[1], b = p[3]; p += 4; const bool tuned = ws == NUMBER || bs == NUMBER;
    if (sized || tuned) { o.c(','); if (sized) { o.c('['); for (int k = 0; k < 3; k++) { if (k) o.c(','); o.num(decimal::places(z[k], 3)); } o.c(']'); } else o.c('0'); }
    if (tuned) { o.s(",{"); if (ws != GONE) { o.s("\"w\":"); o.num(ws == NUMBER ? w : __builtin_nan("")); } if (bs != GONE) { if (ws != GONE) o.c(','); o.s("\"b\":"); o.num(bs == NUMBER ? b : __builtin_nan("")); } o.c('}'); }
    o.c(']');
  }
  o.s("]}");
  static const char ABC[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; const int len = o.b.n;
  for (int i = 0; i < len; i += 3) { const u32 v = (u32)o.b[i] << 16 | (i + 1 < len ? (u32)o.b[i + 1] << 8 : 0) | (i + 2 < len ? o.b[i + 2] : 0); code.push(ABC[v >> 18]); code.push(ABC[(v >> 12) & 63]); code.push(i + 1 < len ? ABC[(v >> 6) & 63] : '='); code.push(i + 2 < len ? ABC[v & 63] : '='); }
}

// ---- reading: JSON.parse's rules
enum { J_NULL, J_FALSE, J_TRUE, J_NUM, J_TEXT, J_LIST, J_OBJ };
struct Node { int type, len, klen; double num; const u16 *text, *key; Node *first, *next; };
struct Read {
  const u16* s; int n, i = 0, deep = 0; bool bad = false;
  void space() { while (i < n && (s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r')) i++; }
  bool eat(int c) { space(); if (i < n && s[i] == c) { i++; return true; } return false; }
  const u16* text(int& len) {
    Vec<u16> t; t.need(8);
    while (i < n) {
      u16 c = s[i++]; if (c == '"') { len = t.n; return t.p; } if (c < 32) break;
      if (c == '\\') { if (i >= n) break; c = s[i++]; if (c == 'b') c = 8; else if (c == 't') c = 9; else if (c == 'n') c = 10; else if (c == 'f') c = 12; else if (c == 'r') c = 13;
        else if (c == 'u') { u32 v = 0; for (int k = 0; k < 4; k++) { const int h = i < n ? s[i++] : 0, d = h >= '0' && h <= '9' ? h - '0' : h >= 'a' && h <= 'f' ? h - 'a' + 10 : h >= 'A' && h <= 'F' ? h - 'A' + 10 : -1; if (d < 0) bad = true; v = v * 16 + (d < 0 ? 0 : d); } c = (u16)v; }
        else if (c != '"' && c != '\\' && c != '/') break; }
      t.push(c);
    }
    bad = true; len = 0; return t.p;
  }
  Node* value() {
    Node* v = anew<Node>(1); memset((void*)v, 0, sizeof(Node)); space(); if (i >= n || ++deep > 40) { bad = true; return v; }
    const u16 c = s[i];
    if (c == '"') { i++; v->type = J_TEXT; v->text = text(v->len); }
    else if (c == '[' || c == '{') {
      i++; v->type = c == '[' ? J_LIST : J_OBJ; const int end = c == '[' ? ']' : '}'; Node** at = &v->first;
      if (!eat(end)) for (;;) {
        const u16* key = 0; int klen = 0; if (v->type == J_OBJ) { if (!eat('"')) { bad = true; break; } key = text(klen); if (!eat(':')) { bad = true; break; } }
        Node* e = value(); e->key = key; e->klen = klen; *at = e; at = &e->next; v->len++; if (bad) break;
        if (eat(end)) break; if (!eat(',')) { bad = true; break; }
      }
    } else if (c == 't' || c == 'f' || c == 'n') { const char* w = c == 't' ? "true" : c == 'f' ? "false" : "null"; while (*w && i < n && s[i] == *w) { i++; w++; } if (*w) bad = true; v->type = c == 't' ? J_TRUE : c == 'f' ? J_FALSE : J_NULL; }
    else { // (a number: -? (0 | [1-9][0-9]*) (.[0-9]+)? ([eE][+-]?[0-9]+)?)
      v->type = J_NUM; const bool neg = c == '-'; if (neg) i++; Vec<char> d; d.need(24); int e = 0;
      const auto digit = [&]() { return i < n && s[i] >= '0' && s[i] <= '9'; };
      if (!digit()) bad = true; else if (s[i] == '0') { i++; } else while (digit()) d.push((char)s[i++]);
      if (i < n && s[i] == '.') { i++; if (!digit()) bad = true; while (digit()) { d.push((char)s[i++]); e--; } }
      if (i < n && (s[i] == 'e' || s[i] == 'E')) { i++; bool down = false; if (i < n && (s[i] == '+' || s[i] == '-')) down = s[i++] == '-'; if (!digit()) bad = true; int x = 0; while (digit()) { x = x * 10 + (s[i++] - '0'); if (x > 100000) x = 100000; } e += down ? -x : x; }
      v->num = decimal::nearest(d.p, d.n, e); if (neg) v->num = -v->num;
    }
    deep--; return v;
  }
};
static const Node* field(const Node* o, const char* k) { const Node* f = 0; if (o->type == J_OBJ) for (const Node* e = o->first; e; e = e->next) { int i = 0; while (k[i] && i < e->klen && e->key[i] == k[i]) i++; if (!k[i] && i == e->klen) f = e; } return f; } // (the last of a name wins)
static bool truthy(const Node* v) { return v && (v->type == J_TRUE || (v->type == J_NUM && v->num != 0) || (v->type == J_TEXT && v->len) || v->type == J_LIST || v->type == J_OBJ); }
static const Node* at(const Node* list, int k) { if (list->type != J_LIST) return 0; const Node* e = list->first; while (e && k--) e = e->next; return e; }
static void say(Vec<double>& o, const u16* t, int n) { o.push(n); for (int i = 0; i < n; i++) o.push(t[i]); }
// the code's characters (their numbers) -> false: no code. out: name (length 0: none), livery (length 0: none), stands up, parts; each: id, place and turn (how many, -1: no list, then them),
// mirrored, how long the entry is, paint and parent (NaN: null), size (0 or 3, then them), power, burn (NaN: as it comes; outside its range: dropped). Entries with no part's name have an empty one
static bool decode(const double* code, int len, const double* range, Vec<double>& out) {
  out.need(64);
  const auto white = [](u32 c) { return c == 32 || (c >= 9 && c <= 13) || c == 160 || c == 0xfeff || c == 0x2028 || c == 0x2029 || c == 0x1680 || (c >= 0x2000 && c <= 0x200a) || c == 0x202f || c == 0x205f || c == 0x3000; }; // (what trim takes)
  int a = 0, b = len; while (a < b && white((u32)code[a])) a++; while (b > a && white((u32)code[b - 1])) b--;
  Vec<u8> chars; chars.need(b - a + 1); for (int i = a; i < b; i++) { const u32 c = (u32)code[i]; if (c == 32 || c == 9 || c == 10 || c == 12 || c == 13) continue; if (c > 127) return false; chars.push((u8)c); } // (atob: the spaces within it too)
  int m = chars.n; if (m % 4 == 0 && m && chars[m - 1] == '=') { m--; if (chars[m - 1] == '=') m--; } if (m % 4 == 1) return false;
  Vec<u8> bytes; bytes.need(m + 3); u32 acc = 0; int bits = 0;
  for (int i = 0; i < m; i++) { const int c = chars[i], v = c >= 'A' && c <= 'Z' ? c - 'A' : c >= 'a' && c <= 'z' ? c - 'a' + 26 : c >= '0' && c <= '9' ? c - '0' + 52 : c == '+' ? 62 : c == '/' ? 63 : -1; if (v < 0) return false; acc = (acc << 6) | v; bits += 6; if (bits >= 8) { bits -= 8; bytes.push((u8)(acc >> bits)); } }
  Vec<u16> s; s.need(bytes.n + 1);
  for (int i = 0; i < bytes.n;) { // (strict UTF-8, as decodeURIComponent has it)
    u32 c = bytes[i++]; if (c >= 0x80) { const int more = c >= 0xc2 && c <= 0xdf ? 1 : c >= 0xe0 && c <= 0xef ? 2 : c >= 0xf0 && c <= 0xf4 ? 3 : 0; if (!more || i + more > bytes.n) return false; const u32 least = more == 1 ? 0x80 : more == 2 ? 0x800 : 0x10000; c &= 0x3f >> more; for (int k = 0; k < more; k++) { const u32 x = bytes[i++]; if ((x & 0xc0) != 0x80) return false; c = (c << 6) | (x & 63); } if (c < least || c > 0x10ffff || (c >= 0xd800 && c < 0xe000)) return false; }
    if (c >= 0x10000) { s.push((u16)(0xd800 + ((c - 0x10000) >> 10))); s.push((u16)(0xdc00 + ((c - 0x10000) & 0x3ff))); } else s.push((u16)c);
  }
  Read R = {s.p, s.n}; const Node* top = R.value(); R.space(); if (R.bad || R.i != R.n) return false;
  const Node* list = field(top, "p"); if (!list || list->type != J_LIST) return false;
  const Node* name = field(top, "n"); if (name && name->type == J_TEXT) say(out, name->text, name->len); else out.push(0);
  const Node* l = field(top, "l"); if (l && l->type == J_TEXT) say(out, l->text, l->len); else out.push(0);
  out.push(truthy(field(top, "v")) ? 1 : 0); out.push(list->len);
  const auto num = [&](const Node* v) { out.push(v && v->type == J_NUM ? v->num : __builtin_nan("")); };
  for (const Node* e = list->first; e; e = e->next) {
    if (e->type == J_NULL) return false;
    const Node* id = at(e, 0); if (id && id->type == J_TEXT) say(out, id->text, id->len); else out.push(0);
    for (int k = 1; k <= 2; k++) { const Node* v = at(e, k); if (v && v->type == J_LIST) { out.push(v->len); for (const Node* x = v->first; x; x = x->next) num(x); } else out.push(-1); }
    out.push(truthy(at(e, 3)) ? 1 : 0); out.push(e->type == J_LIST ? e->len : 0); num(at(e, 4)); num(at(e, 5));
    const Node* z = at(e, 6); bool sized = z && z->type == J_LIST && z->len == 3; if (sized) for (const Node* x = z->first; x; x = x->next) sized &= x->type == J_NUM && x->num - x->num == 0 && x->num > 0;
    out.push(sized ? 3 : 0); if (sized) for (const Node* x = z->first; x; x = x->next) out.push(x->num);
    const Node* t = at(e, 7); for (int k = 0; k < 2; k++) { const Node* v = t && t->type == J_OBJ ? field(t, k ? "b" : "w") : 0; const bool in = v && v->type == J_NUM && v->num >= range[k * 2] && v->num <= range[k * 2 + 1]; out.push(in ? v->num : __builtin_nan("")); }
  }
  return true;
}
}
