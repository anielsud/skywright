"""The game started for a tool: one launch at a tier, with the settings that make a picture or a count repeatable."""
import json


async def launch(cdp, origin, tier):
    """One game launch at this tier: settings written for the origin first (read once at load)."""
    await cdp.send('Page.navigate', url=origin + '/icon.svg')
    await cdp.wait_for("document.readyState === 'complete'", 30, 'a page of the origin')
    await cdp.js(f"""(() => {{ const k = 'skywright.settings', s = JSON.parse(localStorage.getItem(k) || '{{}}');
        Object.assign(s, {{ quality: {json.dumps(tier)}, resolution: '1', smoothEdges: true, analytics: false }}); delete s.renderer; delete s.rendererFellBack; /* (a core that died on an earlier launch: main.js's note of it) */
        s.v = Math.max(3, s.v || 0); /* (main.js moves a settings record without v onto quality Auto: say it is current) */
        localStorage.setItem(k, JSON.stringify(s)); return 1; }})()""")
    await cdp.send('Page.navigate', url=origin + '/')
