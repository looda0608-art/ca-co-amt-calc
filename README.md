# CA & CO State AMT Calculator — California Schedule P (540) & Colorado DR 0104AMT (2026–2027)

Free calculator for US taxpayers in California and Colorado who exercise incentive stock options (ISOs) or have SALT-heavy itemized deductions: builds California AMTI (Schedule P (540): CA taxable income + standard-deduction / property-tax / itemized-deduction-limitation add-backs + ISO spread), applies the 7% tentative minimum tax with the 2026 FTB indexed exemption ($95,902 single/HoH, $127,872 MFJ/QSS, $63,932 MFS; 25% phase-out from $359,633 / $479,512 / $239,752) minus regular California tax; builds Colorado AMTI (DR 0104AMT: federal Form 6251 line 6 + Colorado additions) × 3.47% minus the Colorado normal tax (4.4% flat in 2026; Amendment 87 graduated 3.7%–8.4% from tax year 2027); and shows the federal Form 6251 AMT that Colorado starts from. It also solves for the safe ISO exercise limit (largest ISO spread that keeps AMT at $0) by state and federal, with a shareable URL and PNG result card. No sign-up; nothing leaves the browser.

Live: https://loodatools.com/ca-co-amt-calc/

- `index.html` — page, SEO meta, FAQ JSON-LD, GA4 (G-T49T0RE5WC), Kmong EN banner
- `engine.js` — pure calculation engine (browser + tests)
- `app.js` — UI, share URL, PNG result card
- `style.css` — styles
- `tests/test_engine.js` — 202 engine assertions (run in headless Chromium via `tests/run_engine_tests.py`)
- `tests/crosscheck.py` — independent Python recomputation (16 scenarios, 432 checks incl. safe limits)
- `tests/verify_browser.py` — headless Chromium desktop + mobile verification
- `tests/make_og.py` — 1200×675 OG image render

Not tax advice.

Sources: FTB 2025 Schedule P (540) form & instructions; FTB Tax News Oct 2026 (2026 indexing, 2026 rate schedules X/Y/Z); FTB 2026 indexing memo (Sep 3, 2026); FTB 2025 Schedule CA (540) instructions; Cal. R&TC §17062; Colorado DR 0104AMT (2025); Colorado Individual Income Tax Guide (Jan 2026); DR 0104 line 2 / line 4 instructions; C.R.S. §39-22-105(1.5), §39-22-104(1.7)(c); Colorado Amendment 87 (2026); IRS Rev. Proc. 2025-32 & 2026-35; IRC §55(d), §164(b)(7).

---

## Live tool & hubs

**https://loodatools.com/ca-co-amt-calc/** — free, no sign-up. Every calculation runs in your browser: the figures you type are never uploaded or stored on a server.

Part of [LoodaTools](https://loodatools.com/) — free, browser-local calculators and file tools. [English hub](https://loodatools.com/en/) · [한국어 허브](https://loodatools.com/) · [About](https://loodatools.com/about.html) · [Privacy](https://loodatools.com/privacy.html)

## Related calculators

| Calculator | Live | What it pairs with |
|---|---|---|
| RSU / NSO / ESPP withholding gap | https://loodatools.com/rsu-withholding-gap/ | the federal withholding side of the same equity income |
| CliffMap — every 2026 federal tax cliff | https://loodatools.com/cliffmap/ | the federal cliffs this state AMT starts from |
| Tax-loss harvesting | https://loodatools.com/tax-harvest/ | absorb the gain an ISO sale creates |
| Roth conversion + IRMAA optimizer | https://loodatools.com/roth-irmaa-optimizer/ | the same marginal-rate decision, on the retirement side |
| Schedule 1-A + W-4 translator | https://loodatools.com/schedule-1a-w4/ | turn the extra tax into a per-paycheck W-4 amount |

## Keywords

**English:** California AMT calculator, Schedule P (540) AMT, Colorado DR 0104AMT calculator, ISO exercise AMT 2026, safe ISO exercise limit, AMTI calculator, state alternative minimum tax, FTB exemption phase-out, stock options state tax, no sign-up tax calculator

**한국어:** 캘리포니아 AMT 계산기, 콜로라도 AMT, ISO 행사 대체최저세, 안전 행사 한도, 주 대체최저세 계산, 스톡옵션 세금, 무가입 계산기
