#!/usr/bin/env python3
"""Print a Markdown summary of one bridge-test results JSON: python3 summarize.py results/<file>.json"""
import json
import sys


def f(s, k='p50'):
    return '-' if not s else ('%.2f' % s[k])


def trio(s):
    return '-' if not s else '%.2f / %.2f / %.1f' % (s['p50'], s['p90'], s['max'])


def main(path):
    d = json.load(open(path))
    i = d['info']
    print('**Device:** %s %s, Android %s (SDK %s), WebView %s %s, GL `%s`, %.0f Hz. crossOriginIsolated=%s, '
          'timer resolution %s ms, clock-sync RTT %s ms.\n' % (
              i.get('manufacturer'), i.get('model'), i.get('release'), i.get('sdk'), i.get('webviewPackage'),
              i.get('webviewVersion'), i.get('glRenderer'), i.get('refreshHz', 0), d.get('crossOriginIsolated'),
              d.get('timerResMs'), d.get('clock', {}).get('rtt')))
    print('Page to native, one packet per rAF (240 measured). Send = page main-thread ms per send, '
          'latency = send start to native receipt, ms p50 / p90 / max. Lost/reordered/corrupt.\n')
    print('| transport | size | send p50 / p90 / max | latency p50 / p90 / max | lost/reord/bad | page long frames |')
    print('|---|---:|---|---|---|---:|')
    for r in d['sends']:
        if r.get('unsupported') or r.get('error'):
            print('| %s | %d KB | %s | | | |' % (r['transport'], r['size'] // 1024, 'unsupported' if r.get('unsupported') else r['error']))
            continue
        print('| %s | %d KB | %s | %s | %d/%d/%d | %d |' % (r['transport'], r['size'] // 1024, trio(r['sendMs']), trio(r['latencyMs']),
                                                          r['dropped'], r['reordered'], r['corrupt'], r['longFrames']))
    print('\nNative to page, 1 KB reply (ms p50 / p90 / max):\n')
    print('| channel | one-way | request to reply | received |')
    print('|---|---|---|---|')
    for r in d['replies']:
        if r.get('unsupported') or r.get('error'):
            print('| %s | unsupported | | |' % r['channel'])
            continue
        print('| %s | %s | %s | %d/%d |' % (r['channel'], trio(r['oneWayMs']), trio(r['roundTripMs']), r['received'], r['sent']))
    print('\nFrame alignment: vsyncs from the page rAF that made the packet to the native vsync that drew it '
          '(and to that native frame\'s expected presentation, API 33+):\n')
    print('| transport | to native frame start {vsyncs: frames} | to native expected present | repeated / skipped counters |')
    print('|---|---|---|---|')
    for a in d['align']:
        if a.get('unsupported') or a.get('error'):
            print('| %s | unsupported | | |' % a['transport'])
            continue
        top = lambda h: ', '.join('%s: %s' % (k, v) for k, v in sorted(h.items(), key=lambda kv: -kv[1])[:4])
        print('| %s | %s | %s | %d / %d |' % (a['transport'], top(a['vsyncsFromPageRafToNativeVsync']),
                                            top(a['vsyncsFromPageRafToNativeExpectedPresent']), a['nativeRepeatedCounter'], a['nativeSkippedCounters']))
    print('\nCompositing (5 s each). Native vsync interval and draw+swap in ms p50 / p90 / max; window = FrameMetrics TOTAL_DURATION:\n')
    print('| container / page | native interval | native missed | draw+swap | window frames, p50 / p90 | page rAF p50 / max (long) |')
    print('|---|---|---|---|---|---|')
    for p in d.get('pacing', []):
        for k in ('idle', 'hud', 'hudPackets'):
            x = p.get(k)
            if not x:
                continue
            pr = x.get('pageRafIntervalMs')
            print('| %s / %s | %s | %d/%d | %s | %d, %s / %s | %s |' % (
                p['container'], k, trio(x['nativeVsyncIntervalMs']), x['nativeMissed'], x['nativeFrames'], trio(x['nativeDrawPlusSwapMs']),
                x['windowFrames'], f(x['windowFrameTotalMs']), f(x['windowFrameTotalMs'], 'p90'),
                ('%.1f / %.1f (%d)' % (pr['p50'], pr['max'], x['pageLongFrames'])) if pr else '-'))
    print('\nTouch: %s' % json.dumps(d.get('touch')))
    if d.get('errors'):
        print('\nErrors: %s' % '; '.join(d['errors']))


if __name__ == '__main__':
    main(sys.argv[1])
