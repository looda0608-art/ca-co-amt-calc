/* CA & CO State AMT Calculator (California Schedule P (540) + Colorado DR 0104AMT)
 * Pure calculation, no DOM. Runs in the browser (window.StateAMTEngine) and in tests.
 *
 * Primary-source facts verified 2026-12-16:
 *  - California FTB Schedule P (540) 2025 (tax year 2025):
 *      AMT rate 7.0%; exemption $92,749 single/HoH, $123,667 MFJ/QSS, $61,830 MFS;
 *      phase-out 25% of AMTI over $347,808 / $463,745 / $231,868.
 *      Part I: line 1 = CA standard deduction if you did NOT itemize;
 *      line 3 = personal & real property taxes; line 10 = ISO / CQSO spread;
 *      line 15 = CA taxable income (Form 540 line 19); line 18 = itemized-deduction limitation.
 *  - California FTB 2026 indexed amounts (FTB indexing memo 2026-09-03; FTB Tax News Oct 2026):
 *      exemption $95,902 single/HoH, $127,872 MFJ/QSS, $63,932 MFS;
 *      phase-out begins at AMTI $359,633 single/HoH, $479,512 MFJ/QSS, $239,752 MFS (25%);
 *      standard deduction $5,900 single/MFS, $11,800 MFJ/HoH;
 *      itemized-deduction limitation thresholds $260,778 / $391,173 / $521,561 (6% of excess AGI,
 *      capped at 80% of affected deductions — Schedule CA (540) Part II line 29 worksheet);
 *      2026 CA rate schedules X / Y / Z (FTB 2026-540-tax-rate-schedules.pdf).
 *      NOTE: FTB has not yet published the 2027 Schedule P figures (FTB says 2026 amounts
 *      are released in late December); the 2027 option reuses the 2026 CA amounts as a
 *      flagged placeholder.
 *  - Colorado DR 0104AMT (2025): Colorado AMT = excess of 3.47% of Colorado alternative
 *      minimum taxable income over the Colorado normal tax; CO AMTI = federal Form 6251 line 6
 *      (federal AMTI minus federal exemption) plus CO additions (DR 0104 lines 3–7, 9,
 *      excluding items that duplicate federal AMTI adjustments).
 *  - Colorado normal tax: 4.4% flat for 2025 and 2026 (C.R.S. 39-22-104(1.7)(c); DOR
 *      Individual Income Tax Guide Jan 2026). Amendment 87 (approved 2026-11-03, governor's
 *      proclamation 2026-12-08) replaces the flat rate with a six-bracket graduated schedule
 *      for tax years beginning 2027-01-01: 3.7% / 4.2% / 4.4% / 7.4% / 7.9% / 8.4% with
 *      breakpoints $25,000 / $100,000 / $500,000 / $750,000 / $1,000,000.
 *  - Colorado additions modelled: state income tax addback (DR 0104 line 2; limited to the
 *      lesser of the state income tax deducted and itemized deductions over the federal
 *      standard deduction) and the standard/itemized federal deduction addback (DR 0104
 *      line 4; AGI >= $300,000; only $1,000 single/MFS/HoH or $2,000 MFJ of the federal
 *      deduction survives for 2026+ — Prop MM / C.R.S. 39-22-104(3)(p.5)).
 *  - Federal (base for Colorado AMT) — Rev. Proc. 2025-32 (2026) and Rev. Proc. 2026-35 (2027):
 *      AMT exemption and 50% phase-out thresholds; 26% / 28% AMT rates;
 *      standard deduction; SALT cap $40,400 (2026) / $40,804 (2027), phase-down 30% of MAGI
 *      over $505,000 / $510,050, floor $10,000 (IRC §164(b)(7)); §1(j)(2) rate tables.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.StateAMTEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------ rate tables */
  /* Each entry: [upper bound of bracket (Infinity for the last), marginal rate] */
  var FED_BRACKETS_2026 = {
    mfj: [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]],
    hoh: [[17700, 0.10], [67450, 0.12], [105700, 0.22], [201750, 0.24], [256200, 0.32], [640600, 0.35], [Infinity, 0.37]],
    single: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]],
    mfs: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [384350, 0.35], [Infinity, 0.37]]
  };
  var FED_BRACKETS_2027 = {
    mfj: [[25600, 0.10], [104050, 0.12], [218250, 0.22], [416650, 0.24], [529100, 0.32], [793650, 0.35], [Infinity, 0.37]],
    hoh: [[18250, 0.10], [69650, 0.12], [109100, 0.22], [208300, 0.24], [264550, 0.32], [661350, 0.35], [Infinity, 0.37]],
    single: [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [661375, 0.35], [Infinity, 0.37]],
    mfs: [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [396825, 0.35], [Infinity, 0.37]]
  };

  /* California 2026 Schedules X (single/MFS), Y (MFJ/QSS), Z (HoH) — FTB 2026-540-tax-rate-schedules.pdf */
  var CA_BRACKETS_2026 = {
    single: [[11456, 0.01], [27157, 0.02], [42861, 0.04], [59498, 0.06], [75197, 0.08], [384109, 0.093], [460927, 0.103], [768213, 0.113], [Infinity, 0.123]],
    mfj: [[22912, 0.01], [54314, 0.02], [85722, 0.04], [118996, 0.06], [150394, 0.08], [768218, 0.093], [921854, 0.103], [1536426, 0.113], [Infinity, 0.123]],
    hoh: [[22927, 0.01], [54316, 0.02], [70018, 0.04], [86654, 0.06], [102356, 0.08], [522385, 0.093], [626864, 0.103], [1044771, 0.113], [Infinity, 0.123]]
  };

  var FED = {
    2026: {
      std: { single: 16100, mfs: 16100, hoh: 24150, mfj: 32200 },
      amtExemption: { single: 90100, hoh: 90100, mfs: 70100, mfj: 140200 },
      amtPhaseout: { single: 500000, hoh: 500000, mfs: 500000, mfj: 1000000 },
      amtPhaseRate: 0.50,
      amt28Threshold: { single: 244500, hoh: 244500, mfj: 244500, mfs: 122250 },
      saltCap: 40400, saltPhaseStart: 505000, saltFloor: 10000, saltPhaseRate: 0.30,
      brackets: FED_BRACKETS_2026
    },
    2027: {
      std: { single: 16600, mfs: 16600, hoh: 24925, mfj: 33200 },
      amtExemption: { single: 93000, hoh: 93000, mfs: 72350, mfj: 144700 },
      amtPhaseout: { single: 515950, hoh: 515950, mfs: 515950, mfj: 1031900 },
      amtPhaseRate: 0.50,
      amt28Threshold: { single: 252500, hoh: 252500, mfj: 252500, mfs: 126250 },
      saltCap: 40804, saltPhaseStart: 510050, saltFloor: 10000, saltPhaseRate: 0.30,
      brackets: FED_BRACKETS_2027
    }
  };

  function caYear(published) {
    return {
      exemption: { single: 95902, hoh: 95902, mfs: 63932, mfj: 127872 },
      phaseout: { single: 359633, hoh: 359633, mfs: 239752, mfj: 479512 },
      phaseRate: 0.25,
      rate: 0.07,
      std: { single: 5900, mfs: 5900, hoh: 11800, mfj: 11800 },
      lidThreshold: { single: 260778, mfs: 260778, hoh: 391173, mfj: 521561 },
      brackets: CA_BRACKETS_2026,
      published: published
    };
  }

  var CA = {
    2026: caYear(true),
    2027: caYear(false) /* FTB 2027 amounts not yet published — 2026 amounts reused as a flagged estimate */
  };

  var CO = {
    2026: {
      flat: 0.044,
      brackets: null,
      amtRate: 0.0347,
      dedAddbackThreshold: 300000,
      dedAddbackLimit: { mfj: 2000, other: 1000 }
    },
    2027: {
      flat: null,
      /* Amendment 87 — graduated rates for tax years beginning on or after 2027-01-01 */
      brackets: [[25000, 0.037], [100000, 0.042], [500000, 0.044], [750000, 0.074], [1000000, 0.079], [Infinity, 0.084]],
      amtRate: 0.0347,
      dedAddbackThreshold: 300000,
      dedAddbackLimit: { mfj: 2000, other: 1000 }
    }
  };

  var STATUSES = ['single', 'mfj', 'mfs', 'hoh'];
  var STATUS_LABEL = { single: 'Single', mfj: 'Married filing jointly / QSS', mfs: 'Married filing separately', hoh: 'Head of household' };

  /* ------------------------------------------------------------ helpers */
  function num(v, d) { v = Number(v); return isFinite(v) ? v : (d === undefined ? 0 : d); }
  function clamp0(v) { return v > 0 ? v : 0; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function roundDollar(v) { return Math.round(v); }

  function bracketTax(ti, brackets) {
    if (!(ti > 0)) return 0;
    var tax = 0, lo = 0;
    for (var i = 0; i < brackets.length; i++) {
      var hi = brackets[i][0], rate = brackets[i][1];
      if (ti > lo) {
        var slice = Math.min(ti, hi) - lo;
        tax += slice * rate;
      }
      if (ti <= hi) break;
      lo = hi;
    }
    return tax;
  }

  function caSchedule(status) {
    if (status === 'mfj') return 'mfj';
    if (status === 'hoh') return 'hoh';
    return 'single'; /* single and MFS use Schedule X */
  }

  function caRegularTax(ti, year, status) {
    return bracketTax(ti, CA[year].brackets[caSchedule(status)]);
  }

  function caExemption(amti, year, status) {
    var y = CA[year];
    var e0 = y.exemption[status], t0 = y.phaseout[status];
    if (amti <= t0) return e0;
    var e = e0 - y.phaseRate * (amti - t0);
    return e > 0 ? e : 0;
  }

  function fedExemption(amti, year, status) {
    var y = FED[year];
    var e0 = y.amtExemption[status], t0 = y.amtPhaseout[status];
    if (amti <= t0) return e0;
    var e = e0 - y.amtPhaseRate * (amti - t0);
    return e > 0 ? e : 0;
  }

  function fedAMTTax(base, year, status) {
    var y = FED[year];
    var t28 = y.amt28Threshold[status];
    var first = Math.min(base, t28);
    var second = Math.max(0, base - t28);
    return 0.26 * first + 0.28 * second;
  }

  function saltCapFor(year, status, agi) {
    var y = FED[year];
    var base = y.saltCap, thresh = y.saltPhaseStart, floor = y.saltFloor;
    if (status === 'mfs') { base = base / 2; thresh = thresh / 2; floor = floor / 2; }
    var cap = base - y.saltPhaseRate * Math.max(0, agi - thresh);
    return Math.max(floor, cap);
  }

  function coNormalTax(ti, year) {
    var y = CO[year];
    if (y.flat !== null && y.flat !== undefined) return y.flat * Math.max(0, ti);
    return bracketTax(ti, y.brackets);
  }

  /* ------------------------------------------------------------ defaults / finalize */
  function defaults() {
    return {
      year: 2026,
      status: 'single',
      ordinaryIncome: 220000,
      shares: 20000,
      fmv: 42,
      strike: 12,
      deduction: 'standard',
      stateIncomeTax: 12000,
      propertyTax: 8000,
      mortgageInterest: 0,
      charity: 0,
      disposition: 'hold',
      priorAmtCredit: 0,
      priorCaCredit: 0
    };
  }

  function finalize(raw) {
    var o = defaults();
    for (var k in raw) if (raw[k] !== undefined && raw[k] !== null && raw[k] !== '') o[k] = raw[k];
    o.year = Number(o.year) === 2027 ? 2027 : 2026;
    if (STATUSES.indexOf(o.status) < 0) o.status = 'single';
    o.deduction = o.deduction === 'itemized' ? 'itemized' : 'standard';
    /* IRC §56(b)(3): the ISO spread is an AMT adjustment only for stock held past
       the end of the exercise year. Sold in the same calendar year, the disposition
       is disqualifying and the spread is ordinary compensation income instead. */
    o.disposition = o.disposition === 'sameYear' ? 'sameYear' : 'hold';
    o.priorAmtCredit = clamp0(num(o.priorAmtCredit));
    o.priorCaCredit = clamp0(num(o.priorCaCredit));
    o.ordinaryIncome = clamp0(num(o.ordinaryIncome));
    o.shares = clamp0(num(o.shares));
    o.fmv = clamp0(num(o.fmv));
    o.strike = clamp0(num(o.strike));
    o.stateIncomeTax = clamp0(num(o.stateIncomeTax));
    o.propertyTax = clamp0(num(o.propertyTax));
    o.mortgageInterest = clamp0(num(o.mortgageInterest));
    o.charity = clamp0(num(o.charity));
    o.spread = o.shares * Math.max(0, o.fmv - o.strike);
    return o;
  }

  /* ------------------------------------------------------------ analysis */
  function analyzeCore(o, isoSpread) {
    var year = o.year, st = o.status;
    var sameYear = o.disposition === 'sameYear';
    var amtSpread = sameYear ? 0 : isoSpread;
    var agi = o.ordinaryIncome + (sameYear ? isoSpread : 0);

    /* ---- Federal regular tax + deduction -------------------------------- */
    var fedStd = FED[year].std[st];
    var saltPaid = o.stateIncomeTax + o.propertyTax;
    var saltCap = saltCapFor(year, st, agi);
    var saltDeductible = Math.min(saltPaid, saltCap);
    var fedItemizedRaw = saltDeductible + o.mortgageInterest + o.charity;
    var wantItemized = o.deduction === 'itemized';
    var fedItemizes = wantItemized && fedItemizedRaw > fedStd;
    var fedDeduction = fedItemizes ? fedItemizedRaw : fedStd;
    var fedTI = Math.max(0, agi - fedDeduction);
    var fedRegularTax = bracketTax(fedTI, FED[year].brackets[st]);

    /* ---- Federal AMT ---------------------------------------------------- */
    /* Form 6251 line 2a: Schedule A taxes when itemizing, otherwise the standard
       deduction itself (IRC §56(b)(1): no standard deduction for AMT). Line 1 starts
       from AGI minus the deduction and may be negative. */
    var fedAmtAddback = fedItemizes ? saltDeductible : fedStd;
    var fedAMTIBase = (agi - fedDeduction) + fedAmtAddback;   /* without the AMT adjustment */
    var fedAMTI = fedAMTIBase + amtSpread;
    var fedExempt = fedExemption(fedAMTI, year, st);
    var fedAMTBase = Math.max(0, fedAMTI - fedExempt);
    var fedTMT = fedAMTTax(fedAMTBase, year, st);
    var fedAMT = Math.max(0, fedTMT - fedRegularTax);

    /* ---- California ----------------------------------------------------- */
    var caStd = CA[year].std[st];
    var caItemRaw = o.propertyTax + o.mortgageInterest + o.charity; /* CA: no state income tax deduction */
    var caLidThreshold = CA[year].lidThreshold[st];
    var caLidReduction = 0;
    var caItemizing = false;
    var caDeduction, caDeductionAddback;
    if (wantItemized) {
      caLidReduction = Math.min(0.80 * caItemRaw, 0.06 * Math.max(0, agi - caLidThreshold));
      var caItemAfter = caItemRaw - caLidReduction;
      caItemizing = caItemAfter > caStd;
      caDeduction = caItemizing ? caItemAfter : caStd;
      /* Schedule P (540) Part I: line 1 = standard deduction if not itemizing;
         itemizing → line 3 property taxes, less line 18. Line 18 is entered as a
         negative: the itemized-deduction limitation that cut the regular-tax
         deduction does not apply for AMT (IRC §56(b)(1), §68 not applicable). */
      caDeductionAddback = caItemizing ? (o.propertyTax - caLidReduction) : caStd;
    } else {
      caDeduction = caStd;
      caDeductionAddback = caStd;
    }
    var caTI = Math.max(0, agi - caDeduction);
    var caRegTax = caRegularTax(caTI, year, st);
    /* Schedule P (540) line 15: if Form 540 line 19 is zero, line 17 − line 18 is
       entered as a negative amount, so AMTI starts from AGI − deduction unfloored. */
    var caAMTIBase = (agi - caDeduction) + caDeductionAddback;   /* without the AMT adjustment */
    var caAMTI = caAMTIBase + amtSpread;
    var caExempt = caExemption(caAMTI, year, st);
    var caAMTBase = Math.max(0, caAMTI - caExempt);
    var caTMT = CA[year].rate * caAMTBase;
    var caAMT = Math.max(0, caTMT - caRegTax);

    /* ---- Colorado ------------------------------------------------------- */
    var coY = CO[year];
    var coStdForWorksheet = fedStd;
    var coStateAddback = 0;
    if (fedItemizes) {
      /* CO state income tax addback worksheet: state income tax part of the SALT deduction,
         capped at itemized deductions over the federal standard deduction */
      var stateIncomeDeducted = Math.max(0, saltDeductible - o.propertyTax);
      coStateAddback = Math.min(stateIncomeDeducted, Math.max(0, fedItemizedRaw - coStdForWorksheet));
    }
    var coDedLimit = st === 'mfj' ? coY.dedAddbackLimit.mfj : coY.dedAddbackLimit.other;
    var coFedDedAddback = 0;
    if (agi >= coY.dedAddbackThreshold) {
      coFedDedAddback = Math.max(0, fedDeduction - coDedLimit - coStateAddback);
    }
    var coTI = Math.max(0, fedTI + coStateAddback + coFedDedAddback);
    var coNormal = coNormalTax(coTI, year);
    /* DR 0104AMT line 2 takes DR 0104 lines 3–7 and 9, and its instructions exclude any
       amount that repeats an adjustment already made in federal AMTI. Form 6251 line 2a
       has already added back the whole standard deduction, or every Schedule A tax, so
       only the rest of the DR 0104 line 4 addback is a Colorado AMT addition. */
    var coDuplicate = fedItemizes ? Math.max(0, saltDeductible - coStateAddback) : fedStd;
    var coAmtAddition = Math.max(0, coFedDedAddback - coDuplicate);
    var coAMTI = Math.max(0, (fedAMTI - fedExempt) + coAmtAddition);
    var coTMT = coY.amtRate * coAMTI;
    var coAMT = Math.max(0, coTMT - coNormal);

    /* minimum tax credit (federal Form 8801): usable only up to the amount by
       which the regular tax exceeds the tentative minimum tax this year */
    var mtcCarryIn = o.priorAmtCredit || 0;
    var mtcLimit = Math.max(0, fedRegularTax - fedTMT);
    var mtcUsed = Math.min(mtcCarryIn, mtcLimit);

    /* California runs its own, separate minimum tax credit (FTB 3510). It is
       earned on Schedule P (540) line 26 and can only offset California regular
       tax; it never moves between the federal and California returns. */
    var caMtcCarryIn = o.priorCaCredit || 0;
    var caMtcLimit = Math.max(0, caRegTax - caTMT);
    var caMtcUsed = Math.min(caMtcCarryIn, caMtcLimit);

    return {
      year: year, status: st, spread: isoSpread, amtSpread: amtSpread, agi: agi,
      disposition: { sameYear: sameYear, code: o.disposition, ordinarySpread: sameYear ? isoSpread : 0 },
      mtc: {
        carryIn: mtcCarryIn, limit: mtcLimit, used: mtcUsed, carryOut: mtcCarryIn - mtcUsed,
        newFromThisYear: fedAMT, regularTax: fedRegularTax, tmt: fedTMT
      },
      caMtc: {
        carryIn: caMtcCarryIn, limit: caMtcLimit, used: caMtcUsed, carryOut: caMtcCarryIn - caMtcUsed,
        newFromThisYear: caAMT, regularTax: caRegTax, tmt: caTMT
      },
      fed: {
        std: fedStd, itemizedRaw: fedItemizedRaw, saltPaid: saltPaid, saltCap: saltCap,
        saltDeductible: saltDeductible, itemizes: fedItemizes, deduction: fedDeduction,
        taxableIncome: fedTI, regularTax: fedRegularTax,
        amti: fedAMTI, amtiBase: fedAMTIBase, amtAddback: fedAmtAddback,
        exemption: fedExempt, base: fedAMTBase,
        tmt: fedTMT, amt: fedAMT
      },
      ca: {
        std: caStd, itemizedRaw: caItemRaw, itemizes: caItemizing, lidThreshold: caLidThreshold,
        lidReduction: caLidReduction, deduction: caDeduction, deductionAddback: caDeductionAddback,
        taxableIncome: caTI, regularTax: caRegTax,
        amti: caAMTI, amtiBase: caAMTIBase, exemption: caExempt, base: caAMTBase,
        tmt: caTMT, amt: caAMT, published: CA[year].published,
        mtc: { carryIn: caMtcCarryIn, limit: caMtcLimit, used: caMtcUsed,
               carryOut: caMtcCarryIn - caMtcUsed, newFromThisYear: caAMT }
      },
      co: {
        stateAddback: coStateAddback, fedDedAddback: coFedDedAddback, amtAddition: coAmtAddition,
        deductionLimit: coDedLimit,
        taxableIncome: coTI, normalTax: coNormal,
        amti: coAMTI, tmt: coTMT, amt: coAMT
      },
      land: {
        caOnly: caAMT + 0, /* state-only AMT */
        fedPlusCa: fedAMT + caAMT,
        fedPlusCo: fedAMT + coAMT
      }
    };
  }

  /* Largest ISO spread S >= 0 for which amtAt(S) stays at zero (bisection). */
  function safeSpread(amtAt, hiStart) {
    if (amtAt(0) > 1e-6) return { safe: 0, alreadyInAMT: true, amtAtZero: amtAt(0) };
    var hi = hiStart || 2000000;
    var guard = 0;
    while (amtAt(hi) <= 1e-6 && guard < 40) { hi *= 2; guard++; }
    if (amtAt(hi) <= 1e-6) return { safe: hi, alreadyInAMT: false, amtAtZero: 0 };
    var lo = 0;
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (amtAt(mid) > 1e-6) hi = mid; else lo = mid;
    }
    return { safe: Math.floor(lo), alreadyInAMT: false, amtAtZero: 0 };
  }

  function analyze(inp) {
    var o = inp && inp.spread !== undefined ? inp : finalize(inp);
    var iso = o.spread;
    var r = analyzeCore(o, iso);
    var sameYear = o.disposition === 'sameYear';

    /* Safe ISO spread by jurisdiction (all other numbers fixed) */
    var caBase = r.ca.amtiBase, caReg = r.ca.regularTax;
    var caSafe = safeSpread(function (S) {
      var amti = caBase + S;
      var ex = caExemption(amti, o.year, o.status);
      var tmt = CA[o.year].rate * Math.max(0, amti - ex);
      return Math.max(0, tmt - caReg);
    });

    var fedBase = r.fed.amtiBase, fedReg = r.fed.regularTax;
    var fedSafe = safeSpread(function (S) {
      var amti = fedBase + S;
      var ex = fedExemption(amti, o.year, o.status);
      var tmt = fedAMTTax(Math.max(0, amti - ex), o.year, o.status);
      return Math.max(0, tmt - fedReg);
    });

    var coNormal = r.co.normalTax, coAdd = r.co.amtAddition;
    var coSafe = safeSpread(function (S) {
      var amti = fedBase + S;
      var ex = fedExemption(amti, o.year, o.status);
      var coAmti = Math.max(0, (amti - ex) + coAdd);
      var tmt = CO[o.year].amtRate * coAmti;
      return Math.max(0, tmt - coNormal);
    });

    if (sameYear) {
      /* What the same-year sale costs instead of AMT, and what holding would have cost */
      var oHold = {};
      for (var k in o) oHold[k] = o[k];
      oHold.disposition = 'hold';
      var held = analyzeCore(oHold, iso);
      var none = analyzeCore(oHold, 0);
      r.disposition.amtIfHeld = { ca: held.ca.amt, co: held.co.amt, fed: held.fed.amt };
      r.disposition.regularTaxDelta = {
        ca: r.ca.regularTax - none.ca.regularTax,
        fed: r.fed.regularTax - none.fed.regularTax,
        co: r.co.normalTax - none.co.normalTax
      };
      r.disposition.mtcIfHeld = held.mtc;
    }

    /* Every extra $1,000 of spread beyond the limit: marginal AMT bite */
    var per1000 = {
      ca: CA[o.year].rate * 1000,
      caPhaseout: CA[o.year].rate * 1.25 * 1000,
      co: CO[o.year].amtRate * 1000,
      coFedPhaseout: CO[o.year].amtRate * 1.5 * 1000,
      fed: 0.26 * 1000,
      fed28: 0.28 * 1000,
      fedPhaseout: 0.28 * 1.5 * 1000
    };

    /* Spread per share (for "shares you can exercise" read-out) */
    var perShare = Math.max(0, o.fmv - o.strike);

    if (sameYear) {
      /* no AMT adjustment to limit: every dollar of spread is ordinary income */
      caSafe = { safe: 0, alreadyInAMT: false, amtAtZero: 0, notApplicable: true };
      coSafe = { safe: 0, alreadyInAMT: false, amtAtZero: 0, notApplicable: true };
      fedSafe = { safe: 0, alreadyInAMT: false, amtAtZero: 0, notApplicable: true };
    }

    r.safe = {
      applicable: !sameYear,
      ca: caSafe, co: coSafe, fed: fedSafe, perShare: perShare,
      caShares: perShare > 0 ? Math.floor(caSafe.safe / perShare) : 0,
      coShares: perShare > 0 ? Math.floor(coSafe.safe / perShare) : 0,
      fedShares: perShare > 0 ? Math.floor(fedSafe.safe / perShare) : 0,
      both: Math.min(caSafe.safe, coSafe.safe, fedSafe.safe),
      caOnlyExcess: Math.max(0, iso - caSafe.safe),
      coOnlyExcess: Math.max(0, iso - coSafe.safe)
    };
    r.per1000 = per1000;
    r.yearInfo = {
      caPublished: CA[o.year].published,
      caYearUsed: 2026,
      coRates: CO[o.year].brackets ? 'graduated' : 'flat'
    };
    return r;
  }

  return {
    YEARS: [2026, 2027],
    STATUSES: STATUSES,
    STATUS_LABEL: STATUS_LABEL,
    FED: FED, CA: CA, CO: CO,
    defaults: defaults,
    finalize: finalize,
    analyze: analyze,
    analyzeCore: analyzeCore,
    bracketTax: bracketTax,
    caRegularTax: caRegularTax,
    caExemption: caExemption,
    fedExemption: fedExemption,
    fedAMTTax: fedAMTTax,
    saltCapFor: saltCapFor,
    coNormalTax: coNormalTax
  };
});
