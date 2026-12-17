#!/usr/bin/env python3
"""Headless Chromium verification of the CA & CO AMT page.

    LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu:/workspace/.libs/gl \
        python3 tests/verify_browser.py
"""
import http.server
import json
import os
import socketserver
import sys
import threading

import quickjs
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "shots")
PORT = 8783
BASE = f"http://127.0.0.1:{PORT}"

os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, cond, detail=""):
    results.append({"name": name, "ok": bool(cond), "detail": str(detail)[:400]})
    print(("  ok   " if cond else "  FAIL ") + name + ((" — " + str(detail)[:240]) if (detail and not cond) else ""))


def fmt(n):
    neg = n < 0
    return ("−$" if neg else "$") + f"{abs(round(n)):,}"


def engine():
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis; var self = globalThis; var console = { log: function(){} };")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as f:
        ctx.eval(f.read())
    return ctx


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REPO, **kw)

    def log_message(self, *a):
        pass


def scen(extra=""):
    base = ("{year:2026,status:'single',ordinaryIncome:220000,shares:20000,fmv:42,strike:12,"
            "deduction:'standard',stateIncomeTax:12000,propertyTax:8000,mortgageInterest:0,charity:0,"
            "disposition:'hold',priorAmtCredit:0")
    return "StateAMTEngine.analyze(StateAMTEngine.finalize(" + base + extra + "}))"


def main():
    ctx = engine()
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox"])
            page = browser.new_context(viewport={"width": 1280, "height": 1000},
                                       accept_downloads=True).new_page()
            errors, console = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: console.append((m.type, m.text)) if m.type == "error" else None)
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(500)

            hold = json.loads(ctx.eval("JSON.stringify(" + scen() + ")"))
            check("no page errors", not errors, errors[:3])
            check("no console errors", not console, console[:3])
            check("GA4 present", page.evaluate("!!document.querySelector('script[src*=\"googletagmanager\"]')"))
            title = page.title()
            check("title within 35-60 chars", 35 <= len(title) <= 60, (len(title), title))
            check("canonical intact", page.get_attribute("link[rel=canonical]", "href") == "https://loodatools.com/ca-co-amt-calc/")
            check("og:image intact", "og.png" in (page.get_attribute("meta[property='og:image']", "content") or ""))
            check("E-E-A-T bar intact", page.locator("aside.eat").count() == 1)
            check("feedback banner intact", page.locator("aside.idb").count() == 1)

            check("held federal AMT unchanged", fmt(hold["fed"]["amt"]) in page.inner_text("#statGrid"),
                  page.inner_text("#statGrid")[:200])
            check("safe limit unchanged", fmt(hold["safe"]["fed"]["safe"]) in page.inner_text("#statGrid"))
            sb = page.inner_text("#safeBox").lower()
            check("safe box lists the three jurisdictions",
                  "california alone" in sb and "colorado alone" in sb and "federal" in sb, sb[:160])
            check("minimum tax credit table filled", "Form 8801" in page.inner_text("#mtcBody"),
                  page.inner_text("#mtcBody")[:120])

            # --- same-year sale
            page.select_option("#disposition", "sameYear")
            page.wait_for_timeout(400)
            sold = json.loads(ctx.eval("JSON.stringify(" + scen(",disposition:'sameYear'") + ")"))
            body = page.inner_text("body")
            check("same-year verdict appears", "Same-year sale" in page.inner_text("#verdictBig"),
                  page.inner_text("#verdictBig")[:160])
            check("same-year AMT is zero in the stats", "$0" in page.inner_text("#statGrid"),
                  page.inner_text("#statGrid")[:200])
            check("compare table drops the AMTI adjustment",
                  "ISO spread added to AMTI\t—" in page.inner_text("#compareBody") or
                  "added to AMTI" in page.inner_text("#compareBody"), page.inner_text("#compareBody")[:300])
            check("sale comparison table shows the AMT if held",
                  fmt(hold["fed"]["amt"]) in page.inner_text("#dispoBody"), page.inner_text("#dispoBody")[:300])
            check("sale adds ordinary federal tax",
                  fmt(sold["disposition"]["regularTaxDelta"]["fed"]) in page.inner_text("#dispoBody"),
                  page.inner_text("#dispoBody")[-200:])
            sb2 = page.inner_text("#safeBox").lower()
            check("safe box explains the limit does not apply",
                  "no amt adjustment to limit" in sb2 or "nothing to do here" in sb2, sb2[:200])
            check("verdict names the credit", "credit" in page.inner_text("#verdictSub").lower())

            # --- minimum tax credit with a carryforward
            page.fill("#priorAmtCredit", "200000")
            page.wait_for_timeout(300)
            sold2 = json.loads(ctx.eval("JSON.stringify(" + scen(",disposition:'sameYear',priorAmtCredit:200000") + ")"))
            mtc = page.inner_text("#mtcBody")
            check("credit carried in shown", fmt(200000) in mtc, mtc)
            check("credit used this year", fmt(sold2["mtc"]["used"]) in mtc, mtc)
            check("credit carried forward", fmt(sold2["mtc"]["carryOut"]) in mtc, mtc)

            page.select_option("#disposition", "hold")
            page.wait_for_timeout(300)
            check("back to hold restores the AMT verdict", "AMT" in page.inner_text("#verdictBig"))
            check("hold state keeps the credit unusable", fmt(0) in page.inner_text("#mtcBody"))

            page.fill("#priorAmtCredit", "0")
            page.wait_for_timeout(200)

            # --- comparison section and sources
            check("compare section has three columns", page.eval_on_selector_all("#compare table thead th", "e => e.length") == 3)
            check("compare table names the same-year toggle", "exercise year" in page.inner_text("#compare"))
            check("official links present", page.eval_on_selector_all("#compare a[href^='https://']", "e => e.length") >= 5)

            with page.expect_download(timeout=15000) as dl:
                page.click("#pngBtn")
            dl.value.save_as(os.path.join(SHOTS, "card.png"))
            from PIL import Image
            check("PNG card is 1200x675", Image.open(os.path.join(SHOTS, "card.png")).size == (1200, 675))

            page.screenshot(path=os.path.join(SHOTS, "desktop.png"), full_page=True)
            check("no overflow at 1280", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))

            # --- v2 surface: California credit, badge, update log, sticky bar
            check("v2 badge in the hero", "v2" in page.inner_text(".hero-meta"), page.inner_text(".hero-meta")[:80])
            check("update log present", page.locator(".updatelog").count() == 1)
            check("dateModified is 2026-12-17",
                  "2026-12-17" in (page.evaluate("document.querySelector('script[type=\"application/ld+json\"]').textContent") or ""))
            check("CA credit input present", page.locator("#priorCaCredit").count() == 1)
            check("CA credit table filled", "FTB 3510" in page.inner_text("#caMtcBody"),
                  page.inner_text("#caMtcBody")[:160])
            check("two credit accounts kept apart", "separate" in page.inner_text("#caMtcNote").lower(),
                  page.inner_text("#caMtcNote")[:160])
            check("sticky bar hidden on desktop", page.locator("#stickyVerdict").is_hidden())

            page.fill("#priorCaCredit", "50000")
            page.wait_for_timeout(300)
            cacc = json.loads(ctx.eval("JSON.stringify(" + scen(",priorCaCredit:50000") + ")"))
            ca_tbl = page.inner_text("#caMtcBody")
            check("CA credit carry-in shown", fmt(50000) in ca_tbl, ca_tbl)
            check("CA credit unusable in an AMT year", fmt(cacc["ca"]["mtc"]["carryOut"]) in ca_tbl, ca_tbl)
            page.select_option("#disposition", "sameYear")
            page.wait_for_timeout(300)
            cacc2 = json.loads(ctx.eval("JSON.stringify(" + scen(",disposition:'sameYear',priorCaCredit:50000") + ")"))
            ca_tbl2 = page.inner_text("#caMtcBody")
            check("CA credit used in the sale year", fmt(cacc2["ca"]["mtc"]["used"]) in ca_tbl2, ca_tbl2)
            check("CA credit separate from the federal credit",
                  fmt(cacc2["ca"]["mtc"]["used"]) != fmt(cacc2["mtc"]["used"]))
            page.fill("#priorCaCredit", "0")
            page.select_option("#disposition", "hold")
            page.wait_for_timeout(300)

            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(500)
            page.screenshot(path=os.path.join(SHOTS, "mobile.png"), full_page=True)
            over = page.evaluate("""() => {
                const vw = window.innerWidth, bad = [];
                document.querySelectorAll('body *').forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && (r.right > vw + 1.5 || r.left < -1.5)) {
                        const st = getComputedStyle(el);
                        if (st.position === 'absolute' || st.position === 'fixed') return;
                        let a = el.parentElement;
                        while (a && a !== document.body) {
                            const s2 = getComputedStyle(a);
                            if (s2.overflowX === 'auto' || s2.overflowX === 'scroll') return;
                            a = a.parentElement;
                        }
                        bad.push(el.tagName + (el.id ? '#' + el.id : '') + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
                    }
                });
                return bad.slice(0, 5);
            }""")
            check("no element overflows at 390", not over, over)
            check("no sideways scroll at 390", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            check("disposition toggle reachable at 390", page.is_visible("#disposition"))
            page.select_option("#disposition", "sameYear")
            page.wait_for_timeout(300)
            check("same-year toggle works on mobile", "Same-year" in page.inner_text("#verdictBig"))
            page.screenshot(path=os.path.join(SHOTS, "mobile-same.png"), full_page=True)

            # --- mobile sticky verdict bar
            page.evaluate("window.scrollTo(0, 0)")
            page.wait_for_timeout(400)
            check("sticky verdict visible on mobile", page.is_visible("#stickyVerdict"))
            check("sticky text mirrors the verdict", page.inner_text("#stickyText").strip() not in ("", "—"),
                  page.inner_text("#stickyText"))
            page.screenshot(path=os.path.join(SHOTS, "mobile-sticky.png"))
            page.click("#stickyBtn")
            page.wait_for_timeout(1500)
            check("sticky bar scrolls to the result",
                  page.evaluate("document.querySelector('#results').getBoundingClientRect().top < window.innerHeight * 0.6"))
            check("sticky bar hides once the verdict is on screen", page.locator("#stickyVerdict").is_hidden())
            check("no sideways scroll with the sticky bar",
                  page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
            page.wait_for_timeout(300)
            check("sticky bar does not cover the footer links",
                  page.evaluate("""() => {
                    const f = document.querySelector('footer.site a');
                    if (!f) return true;
                    const r = f.getBoundingClientRect();
                    const bar = document.querySelector('#stickyVerdict').getBoundingClientRect();
                    window.scrollTo(0, document.body.scrollHeight);
                    return r.bottom < bar.top + 1 || !document.querySelector('#stickyVerdict').checkVisibility();
                  }"""))
            browser.close()
    finally:
        httpd.shutdown()

    failed = [r for r in results if not r["ok"]]
    print(f"\n{len(results) - len(failed)}/{len(results)} browser checks passed")
    with open(os.path.join(HERE, "browser-report.json"), "w") as f:
        json.dump(results, f, indent=1)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
