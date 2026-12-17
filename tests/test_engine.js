/* LoodaTools · ca-co-amt-calc · engine tests (same-year disposition + Form 8801 credit)
 * Run with:  python3 run_tests_quickjs.py
 */
(function () {
  "use strict";
  var E = (typeof StateAMTEngine !== "undefined") ? StateAMTEngine
    : (typeof window !== "undefined" ? window.StateAMTEngine : require("../engine.js"));
  var tests = [];
  function ok(name, actual, expected, tol) {
    tol = tol === undefined ? 0.01 : tol;
    var pass = (typeof expected === "string") ? String(actual) === expected : Math.abs(actual - expected) <= tol;
    tests.push({ name: name, pass: !!pass, actual: actual, expected: expected });
  }
  function run(over) {
    var base = E.defaults();
    base.disposition = "hold";
    base.priorAmtCredit = 0;
    for (var k in (over || {})) base[k] = over[k];
    return E.analyze(E.finalize(base));
  }

  /* ------------------------------------------------------------ the base case */
  var r = run({});
  ok("spread is shares × (FMV − strike)", r.spread, 600000);
  ok("federal AMT on the held spread", r.fed.amt, 178498, 1);
  ok("California AMT on the held spread", r.ca.amt, 41171.14, 1);
  ok("Colorado AMT on the held spread", r.co.amt, 18923.73, 1);
  ok("federal-safe spread matches the published figure", r.safe.fed.safe, 46600, 2);
  ok("California-safe spread matches the published figure", r.safe.ca.safe, 107742, 2);
  ok("Colorado-safe spread matches the published figure", r.safe.co.safe, 144747, 2);
  ok("safe limit applies when the shares are held", r.safe.applicable, true);
  ok("no credit carried in, nothing used", r.mtc.used, 0);

  /* ------------------------------------------------- same-year sale removes AMT */
  var s = run({ disposition: "sameYear" });
  ok("same-year sale: federal AMT is zero", s.fed.amt, 0);
  ok("same-year sale: California AMT is zero", s.ca.amt, 0);
  ok("same-year sale: Colorado AMT is zero", s.co.amt, 0);
  ok("same-year sale: the spread joins ordinary income", s.agi, 820000);
  ok("same-year sale flags the disposition", s.disposition.sameYear, true);
  ok("same-year sale: no AMT adjustment", s.amtSpread, 0);
  ok("same-year sale: the spread is ordinary income", s.disposition.ordinarySpread, 600000);
  ok("safe limit does not apply", s.safe.applicable, false);
  ok("regular federal tax rises with the spread", s.disposition.regularTaxDelta.fed, 211696.25, 1);
  ok("regular California tax rises with the spread", s.disposition.regularTaxDelta.ca, 64090.51, 1);
  ok("holding would have cost 178,498 of federal AMT", s.disposition.amtIfHeld.fed, 178498, 1);
  ok("holding would have cost 41,171 of California AMT", s.disposition.amtIfHeld.ca, 41171.14, 1);
  ok("the sale costs more federal tax than the AMT it avoids",
    s.disposition.regularTaxDelta.fed > s.disposition.amtIfHeld.fed, true);

  /* --------------------------------------------------------- minimum tax credit */
  var hold = run({ priorAmtCredit: 200000 });
  ok("credit unusable in an AMT year", hold.mtc.limit, 0);
  ok("credit all carried forward", hold.mtc.carryOut, 200000);
  ok("this year's AMT becomes next year's credit", hold.mtc.newFromThisYear, 178498, 1);

  var sold = run({ disposition: "sameYear", priorAmtCredit: 200000 });
  ok("credit limit = regular tax − TMT", sold.mtc.limit, 33198.25, 1);
  ok("credit used is capped by the limit", sold.mtc.used, 33198.25, 1);
  ok("remainder carries forward", sold.mtc.carryOut, 166801.75, 1);
  ok("no AMT this year, so no new credit", sold.mtc.newFromThisYear, 0);

  var small = run({ disposition: "sameYear", priorAmtCredit: 1000 });
  ok("a small credit is used in full", small.mtc.used, 1000);
  ok("nothing left to carry", small.mtc.carryOut, 0);

  /* ------------------------------------ California credit (FTB 3510), separate */
  var caHold = run({ priorCaCredit: 200000 });
  ok("CA credit unused in a California AMT year", caHold.ca.mtc.limit, 0);
  ok("CA credit carried forward in full", caHold.ca.mtc.carryOut, 200000);
  ok("CA AMT earned this year becomes next year's CA credit", caHold.ca.mtc.newFromThisYear, 41171.14, 1);
  ok("federal credit is untouched by the California carry-in", caHold.mtc.carryIn, 0);

  var caSold = run({ disposition: "sameYear", priorCaCredit: 50000 });
  ok("CA credit limit = CA regular tax − CA TMT", caSold.ca.mtc.limit, 22919.369, 0.02);
  ok("CA credit used up to the limit", caSold.ca.mtc.used, 22919.369, 0.02);
  ok("remaining CA credit carries forward", caSold.ca.mtc.carryOut, 27080.631, 0.02);
  ok("no CA AMT in the sale year", caSold.ca.mtc.newFromThisYear, 0);

  ok("unknown disposition defaults keep the CA credit at zero", E.defaults().priorCaCredit, 0);
  ok("CA credit cannot go negative", E.finalize({ priorCaCredit: -900 }).priorCaCredit, 0);
  ok("CA and federal credits are different accounts",
    Math.abs(caSold.ca.mtc.used - caSold.mtc.used) > 1, true);

  /* ------------------------------------------------------------- finalize edges */
  ok("unknown disposition falls back to hold", E.finalize({ disposition: "xyz" }).disposition, "hold");
  ok("prior credit cannot go negative", E.finalize({ priorAmtCredit: -500 }).priorAmtCredit, 0);
  ok("defaults carry a zero credit", E.defaults().priorAmtCredit, 0);
  ok("defaults carry a zero California credit", E.defaults().priorCaCredit, 0);

  var pass = 0, fails = [];
  tests.forEach(function (t) { if (t.pass) pass++; else fails.push(t); });
  (typeof window !== "undefined" ? window : globalThis).__loodaStateAMTTests = {
    total: tests.length, pass: pass, fail: fails.length,
    failures: fails.map(function (t) { return t.name + " → got " + t.actual + ", expected " + t.expected; })
  };
  if (typeof console !== "undefined" && console.log) {
    console.log("State AMT engine tests: " + pass + " passed, " + fails.length + " failed of " + tests.length);
    fails.forEach(function (t) { console.log("  x " + t.name + " → got " + t.actual + ", expected " + t.expected); });
  }
})();
