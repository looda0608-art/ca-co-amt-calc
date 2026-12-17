#!/usr/bin/env python3
"""Run the ca-co-amt-calc engine tests through QuickJS (no Node here).

    python3 run_tests_quickjs.py
"""
import json
import os
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))

ctx = quickjs.Context()
ctx.eval("var window = globalThis; var self = globalThis; var console = { log: function(){}, error: function(){} };")
for name in ("engine.js", "tests/test_engine.js"):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        ctx.eval(f.read())

res = json.loads(ctx.eval("JSON.stringify(window.__loodaStateAMTTests)"))
print(f"State AMT engine tests: {res['pass']} passed, {res['fail']} failed of {res['total']}")
for f in res["failures"]:
    print("  x " + f)
sys.exit(1 if res["fail"] else 0)
