#!/usr/bin/env python3
"""Independent Python re-computation of the CA & CO state AMT engine.

Every number below is rebuilt from the form lines (Form 6251, Schedule P (540),
DR 0104AMT, FTB 3510, Form 8801) in ordinary Python — no shared code with
engine.js — and then compared with the JavaScript engine through QuickJS.

    python3 tests/crosscheck.py

Exit code 0 means every scenario matched (mismatches = 0).
"""
import json
import os
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

# ------------------------------------------------------------------ rate tables
FED_BRACKETS = {
    2026: {
        "mfj": [(24800, .10), (100800, .12), (211400, .22), (403550, .24), (512450, .32), (768700, .35), (float("inf"), .37)],
        "single": [(12400, .10), (50400, .12), (105700, .22), (201775, .24), (256225, .32), (640600, .35), (float("inf"), .37)],
        "mfs": [(12400, .10), (50400, .12), (105700, .22), (201775, .24), (256225, .32), (384350, .35), (float("inf"), .37)],
        "hoh": [(17700, .10), (67450, .12), (105700, .22), (201750, .24), (256200, .32), (640600, .35), (float("inf"), .37)],
    },
    2027: {
        "mfj": [(25600, .10), (104050, .12), (218250, .22), (416650, .24), (529100, .32), (793650, .35), (float("inf"), .37)],
        "single": [(12800, .10), (52025, .12), (109125, .22), (208325, .24), (264550, .32), (661375, .35), (float("inf"), .37)],
        "mfs": [(12800, .10), (52025, .12), (109125, .22), (208325, .24), (264550, .32), (396825, .35), (float("inf"), .37)],
        "hoh": [(18250, .10), (69650, .12), (109100, .22), (208300, .24), (264550, .32), (661350, .35), (float("inf"), .37)],
    },
}
CA_BRACKETS = {
    "single": [(11456, .01), (27157, .02), (42861, .04), (59498, .06), (75197, .08), (384109, .093),
               (460927, .103), (768213, .113), (float("inf"), .123)],
    "mfj": [(22912, .01), (54314, .02), (85722, .04), (118996, .06), (150394, .08), (768218, .093),
            (921854, .103), (1536426, .113), (float("inf"), .123)],
    "hoh": [(22927, .01), (54316, .02), (70018, .04), (86654, .06), (102356, .08), (522385, .093),
            (626864, .103), (1044771, .113), (float("inf"), .123)],
}
FED = {
    2026: dict(std={"single": 16100, "mfs": 16100, "hoh": 24150, "mfj": 32200},
               exempt={"single": 90100, "hoh": 90100, "mfs": 70100, "mfj": 140200},
               phase={"single": 500000, "hoh": 500000, "mfs": 500000, "mfj": 1000000},
               t28={"single": 244500, "hoh": 244500, "mfj": 244500, "mfs": 122250},
               salt=40400, salt_start=505000, salt_floor=10000),
    2027: dict(std={"single": 16600, "mfs": 16600, "hoh": 24925, "mfj": 33200},
               exempt={"single": 93000, "hoh": 93000, "mfs": 72350, "mfj": 144700},
               phase={"single": 515950, "hoh": 515950, "mfs": 515950, "mfj": 1031900},
               t28={"single": 252500, "hoh": 252500, "mfj": 252500, "mfs": 126250},
               salt=40804, salt_start=510050, salt_floor=10000),
}
CA = dict(exempt={"single": 95902, "hoh": 95902, "mfs": 63932, "mfj": 127872},
          phase={"single": 359633, "hoh": 359633, "mfs": 239752, "mfj": 479512},
          std={"single": 5900, "mfs": 5900, "hoh": 11800, "mfj": 11800},
          lid={"single": 260778, "mfs": 260778, "hoh": 391173, "mfj": 521561})


def bracket_tax(ti, table):
    tax, lo = 0.0, 0.0
    for hi, rate in table:
        if ti > lo:
            tax += (min(ti, hi) - lo) * rate
        if ti <= hi:
            break
        lo = hi
    return tax


def ca_schedule(status):
    return "mfj" if status == "mfj" else ("hoh" if status == "hoh" else "single")


def recompute(i):
    year, st = i["year"], i["status"]
    spread = i["shares"] * max(0.0, i["fmv"] - i["strike"])
    same = i["disposition"] == "sameYear"
    amt_spread = 0.0 if same else spread
    agi = i["ordinaryIncome"] + (spread if same else 0.0)

    f = FED[year]
    # --- Form 6251 ---------------------------------------------------------
    salt_paid = i["stateIncomeTax"] + i["propertyTax"]
    base_cap, start, floor = f["salt"], f["salt_start"], f["salt_floor"]
    if st == "mfs":
        base_cap, start, floor = base_cap / 2, start / 2, floor / 2
    salt_cap = max(floor, base_cap - 0.30 * max(0.0, agi - start))
    salt_ded = min(salt_paid, salt_cap)
    item_raw = salt_ded + i["mortgageInterest"] + i["charity"]
    fed_std = f["std"][st]
    fed_itemizes = i["deduction"] == "itemized" and item_raw > fed_std
    fed_ded = item_raw if fed_itemizes else fed_std
    fed_ti = max(0.0, agi - fed_ded)
    fed_reg = bracket_tax(fed_ti, FED_BRACKETS[year][st])
    # Form 6251 line 2a: Schedule A taxes when itemizing, otherwise the standard deduction itself
    fed_addback = salt_ded if fed_itemizes else fed_std
    fed_amti = (agi - fed_ded) + fed_addback + amt_spread
    exempt = max(0.0, f["exempt"][st] - 0.50 * max(0.0, fed_amti - f["phase"][st]))
    tmt_base = max(0.0, fed_amti - exempt)
    fed_tmt = 0.26 * min(tmt_base, f["t28"][st]) + 0.28 * max(0.0, tmt_base - f["t28"][st])
    fed_amt = max(0.0, fed_tmt - fed_reg)

    # --- Schedule P (540) ---------------------------------------------------
    ca_std = CA["std"][st]
    ca_raw = i["propertyTax"] + i["mortgageInterest"] + i["charity"]
    lid = 0.0
    if i["deduction"] == "itemized":
        lid = min(0.80 * ca_raw, 0.06 * max(0.0, agi - CA["lid"][st]))
        after = ca_raw - lid
        ca_itemizes = after > ca_std
        ca_ded = after if ca_itemizes else ca_std
        ca_addback = (i["propertyTax"] - lid) if ca_itemizes else ca_std
    else:
        ca_itemizes = False
        ca_ded = ca_std
        ca_addback = ca_std
    ca_ti = max(0.0, agi - ca_ded)
    ca_reg = bracket_tax(ca_ti, CA_BRACKETS[ca_schedule(st)])
    ca_amti = (agi - ca_ded) + ca_addback + amt_spread
    ca_ex = max(0.0, CA["exempt"][st] - 0.25 * max(0.0, ca_amti - CA["phase"][st]))
    ca_tmt = 0.07 * max(0.0, ca_amti - ca_ex)
    ca_amt = max(0.0, ca_tmt - ca_reg)

    # --- DR 0104AMT ---------------------------------------------------------
    co_state_add = 0.0
    if fed_itemizes:
        co_state_add = min(max(0.0, salt_ded - i["propertyTax"]),
                           max(0.0, item_raw - fed_std))
    lim = 2000 if st == "mfj" else 1000
    co_ded_add = max(0.0, fed_ded - lim - co_state_add) if agi >= 300000 else 0.0
    co_ti = max(0.0, fed_ti + co_state_add + co_ded_add)
    if year == 2026:
        co_normal = 0.044 * co_ti
    else:
        co_normal = bracket_tax(co_ti, [(25000, .037), (100000, .042), (500000, .044),
                                        (750000, .074), (1000000, .079), (float("inf"), .084)])
    # DR 0104AMT line 2 excludes additions already made in federal AMTI (Form 6251 line 2a)
    co_dup = max(0.0, salt_ded - co_state_add) if fed_itemizes else fed_std
    co_amt_add = max(0.0, co_ded_add - co_dup)
    co_amti = max(0.0, (fed_amti - exempt) + co_amt_add)
    co_amt = max(0.0, 0.0347 * co_amti - co_normal)

    # --- credits (Form 8801 / FTB 3510) ------------------------------------
    fed_lim = max(0.0, fed_reg - fed_tmt)
    fed_used = min(i.get("priorAmtCredit", 0.0), fed_lim)
    ca_lim = max(0.0, ca_reg - ca_tmt)
    ca_used = min(i.get("priorCaCredit", 0.0), ca_lim)

    return dict(spread=spread, agi=agi,
                fed=dict(ti=fed_ti, reg=fed_reg, amti=fed_amti, exempt=exempt, tmt=fed_tmt, amt=fed_amt),
                ca=dict(ti=ca_ti, reg=ca_reg, amti=ca_amti, exempt=ca_ex, tmt=ca_tmt, amt=ca_amt,
                        addback=ca_addback),
                co=dict(ti=co_ti, normal=co_normal, amti=co_amti, tmt=0.0347 * co_amti, amt=co_amt,
                        state_add=co_state_add, ded_add=co_ded_add),
                mtcFed=dict(limit=fed_lim, used=fed_used, carryOut=i.get("priorAmtCredit", 0.0) - fed_used),
                mtcCa=dict(limit=ca_lim, used=ca_used, carryOut=i.get("priorCaCredit", 0.0) - ca_used))


SCENARIOS = [
    dict(year=2026, status="single", ordinaryIncome=220000, shares=20000, fmv=42, strike=12,
         deduction="standard", stateIncomeTax=12000, propertyTax=8000, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="single", ordinaryIncome=220000, shares=20000, fmv=42, strike=12,
         deduction="standard", stateIncomeTax=12000, propertyTax=8000, mortgageInterest=0, charity=0,
         disposition="sameYear", priorAmtCredit=200000, priorCaCredit=50000),
    dict(year=2026, status="mfj", ordinaryIncome=450000, shares=15000, fmv=30, strike=10,
         deduction="itemized", stateIncomeTax=28000, propertyTax=12000, mortgageInterest=18000, charity=10000,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="mfj", ordinaryIncome=450000, shares=15000, fmv=30, strike=10,
         deduction="itemized", stateIncomeTax=28000, propertyTax=12000, mortgageInterest=18000, charity=10000,
         disposition="sameYear", priorAmtCredit=75000, priorCaCredit=40000),
    dict(year=2026, status="mfs", ordinaryIncome=380000, shares=4000, fmv=55, strike=5,
         deduction="itemized", stateIncomeTax=30000, propertyTax=9000, mortgageInterest=15000, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="hoh", ordinaryIncome=190000, shares=9000, fmv=25, strike=8,
         deduction="itemized", stateIncomeTax=9000, propertyTax=5000, mortgageInterest=9000, charity=2500,
         disposition="hold", priorAmtCredit=12000, priorCaCredit=3000),
    dict(year=2026, status="single", ordinaryIncome=600000, shares=1000, fmv=30, strike=10,
         deduction="itemized", stateIncomeTax=45000, propertyTax=15000, mortgageInterest=30000, charity=20000,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="single", ordinaryIncome=95000, shares=100, fmv=20, strike=15,
         deduction="standard", stateIncomeTax=5000, propertyTax=0, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="mfj", ordinaryIncome=1200000, shares=50000, fmv=90, strike=10,
         deduction="itemized", stateIncomeTax=90000, propertyTax=25000, mortgageInterest=40000, charity=50000,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2027, status="single", ordinaryIncome=220000, shares=20000, fmv=42, strike=12,
         deduction="standard", stateIncomeTax=12000, propertyTax=8000, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2027, status="mfj", ordinaryIncome=450000, shares=15000, fmv=30, strike=10,
         deduction="itemized", stateIncomeTax=28000, propertyTax=12000, mortgageInterest=18000, charity=10000,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2027, status="mfj", ordinaryIncome=450000, shares=15000, fmv=30, strike=10,
         deduction="itemized", stateIncomeTax=28000, propertyTax=12000, mortgageInterest=18000, charity=10000,
         disposition="sameYear", priorAmtCredit=0, priorCaCredit=15000),
    dict(year=2027, status="mfs", ordinaryIncome=520000, shares=20000, fmv=60, strike=10,
         deduction="standard", stateIncomeTax=38000, propertyTax=0, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2027, status="hoh", ordinaryIncome=180000, shares=1000, fmv=30, strike=10,
         deduction="standard", stateIncomeTax=9000, propertyTax=0, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2027, status="single", ordinaryIncome=1400000, shares=10000, fmv=200, strike=20,
         deduction="itemized", stateIncomeTax=120000, propertyTax=30000, mortgageInterest=50000, charity=0,
         disposition="hold", priorAmtCredit=300000, priorCaCredit=250000),
    dict(year=2026, status="mfj", ordinaryIncome=200000, shares=0, fmv=0, strike=0,
         deduction="standard", stateIncomeTax=14000, propertyTax=6000, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="single", ordinaryIncome=0, shares=30000, fmv=50, strike=1,
         deduction="standard", stateIncomeTax=0, propertyTax=0, mortgageInterest=0, charity=0,
         disposition="hold", priorAmtCredit=0, priorCaCredit=0),
    dict(year=2026, status="mfj", ordinaryIncome=800000, shares=25000, fmv=70, strike=20,
         deduction="itemized", stateIncomeTax=60000, propertyTax=20000, mortgageInterest=35000, charity=15000,
         disposition="sameYear", priorAmtCredit=0, priorCaCredit=100000),
]

TOL = 0.02
FAILS = []
CHECKS = [0]


def cmp(label, js_val, py_val, tol=TOL):
    CHECKS[0] += 1
    if abs(js_val - py_val) > tol:
        FAILS.append(f"{label}: js={js_val} py={py_val} diff={js_val - py_val}")


def main():
    ctx = quickjs.Context()
    ctx.eval("var window=globalThis; var self=globalThis; var console={log:function(){}};")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as fh:
        ctx.eval(fh.read())

    for idx, sc in enumerate(SCENARIOS, 1):
        py = recompute(sc)
        payload = json.dumps(sc)
        js_raw = ctx.eval(
            "(function(sc){var E=StateAMTEngine;var o=E.finalize(sc);var r=E.analyze(o);"
            "return JSON.stringify(r);})(" + payload + ")"
        )
        r = json.loads(js_raw)
        tag = f"#{idx} {sc['year']}/{sc['status']}/{sc['disposition']}"
        cmp(tag + " spread", r["spread"], py["spread"])
        cmp(tag + " agi", r["agi"], py["agi"])
        cmp(tag + " fed.ti", r["fed"]["taxableIncome"], py["fed"]["ti"])
        cmp(tag + " fed.reg", r["fed"]["regularTax"], py["fed"]["reg"])
        cmp(tag + " fed.amti", r["fed"]["amti"], py["fed"]["amti"])
        cmp(tag + " fed.exempt", r["fed"]["exemption"], py["fed"]["exempt"])
        cmp(tag + " fed.tmt", r["fed"]["tmt"], py["fed"]["tmt"])
        cmp(tag + " fed.amt", r["fed"]["amt"], py["fed"]["amt"])
        cmp(tag + " ca.ti", r["ca"]["taxableIncome"], py["ca"]["ti"])
        cmp(tag + " ca.reg", r["ca"]["regularTax"], py["ca"]["reg"])
        cmp(tag + " ca.amti", r["ca"]["amti"], py["ca"]["amti"])
        cmp(tag + " ca.exempt", r["ca"]["exemption"], py["ca"]["exempt"])
        cmp(tag + " ca.tmt", r["ca"]["tmt"], py["ca"]["tmt"])
        cmp(tag + " ca.amt", r["ca"]["amt"], py["ca"]["amt"])
        cmp(tag + " co.ti", r["co"]["taxableIncome"], py["co"]["ti"])
        cmp(tag + " co.normal", r["co"]["normalTax"], py["co"]["normal"])
        cmp(tag + " co.amti", r["co"]["amti"], py["co"]["amti"])
        cmp(tag + " co.amt", r["co"]["amt"], py["co"]["amt"])
        cmp(tag + " fed credit limit", r["mtc"]["limit"], py["mtcFed"]["limit"])
        cmp(tag + " fed credit used", r["mtc"]["used"], py["mtcFed"]["used"])
        cmp(tag + " fed credit carryout", r["mtc"]["carryOut"], py["mtcFed"]["carryOut"])
        cmp(tag + " CA credit limit", r["ca"]["mtc"]["limit"], py["mtcCa"]["limit"])
        cmp(tag + " CA credit used", r["ca"]["mtc"]["used"], py["mtcCa"]["used"])
        cmp(tag + " CA credit carryout", r["ca"]["mtc"]["carryOut"], py["mtcCa"]["carryOut"])
        # the safe limit is the largest spread whose AMT is still zero: verify the
        # engine's answer itself sits on the boundary, independently of the solver
        if r["safe"]["applicable"]:
            for key, js_lim in (("fed", r["safe"]["fed"]["safe"]), ("ca", r["safe"]["ca"]["safe"]),
                                ("co", r["safe"]["co"]["safe"])):
                at = dict(sc)
                at["shares"] = 1
                at["fmv"] = js_lim
                at["strike"] = 0
                p = recompute(at)
                amt_here = p[key]["amt"]
                CHECKS[0] += 1
                if amt_here > 1.0:
                    FAILS.append(f"{tag} {key} safe limit {js_lim} still owes AMT {amt_here}")
                at2 = dict(at)
                at2["fmv"] = js_lim + 5000
                p2 = recompute(at2)
                CHECKS[0] += 1
                if p2[key]["amt"] <= 1.0:
                    FAILS.append(f"{tag} {key} safe limit {js_lim} is not tight (+5,000 still zero)")

    print(f"CA/CO AMT cross-check: {CHECKS[0]} comparisons over {len(SCENARIOS)} scenarios, "
          f"{len(FAILS)} mismatches")
    for f in FAILS[:40]:
        print("  x " + f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())
