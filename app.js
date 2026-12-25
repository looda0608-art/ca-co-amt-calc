/* CA & CO State AMT Calculator — UI layer */
(function () {
  'use strict';
  var E = window.StateAMTEngine;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function fmt(n) {
    var neg = n < 0;
    var s = Math.round(Math.abs(n)).toLocaleString('en-US');
    return (neg ? '−$' : '$') + s;
  }
  function fmt2(n) { return '$' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function pct(r) { return (Math.round(r * 1000) / 10) + '%'; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function num(id) { var v = Number($(id).value); return isFinite(v) ? v : 0; }
  function cls(amt) { return amt > 0.5 ? 'neg' : 'pos'; }

  /* ----------------------------------------------------------- input */
  function readInput() {
    return {
      year: Number($('#year').value),
      status: $('#status').value,
      ordinaryIncome: num('#ordinaryIncome'),
      shares: num('#shares'),
      fmv: num('#fmv'),
      strike: num('#strike'),
      deduction: $('#deduction').value,
      stateIncomeTax: num('#stateIncomeTax'),
      propertyTax: num('#propertyTax'),
      mortgageInterest: num('#mortgageInterest'),
      charity: num('#charity'),
      disposition: $('#disposition').value,
      priorAmtCredit: num('#priorAmtCredit'),
      priorCaCredit: num('#priorCaCredit')
    };
  }

  function applyInput(o) {
    $('#year').value = o.year;
    $('#status').value = o.status;
    $('#ordinaryIncome').value = o.ordinaryIncome;
    $('#shares').value = o.shares;
    $('#fmv').value = o.fmv;
    $('#strike').value = o.strike;
    $('#deduction').value = o.deduction;
    $('#stateIncomeTax').value = o.stateIncomeTax;
    $('#propertyTax').value = o.propertyTax;
    $('#mortgageInterest').value = o.mortgageInterest;
    $('#charity').value = o.charity;
    $('#disposition').value = o.disposition || 'hold';
    $('#priorAmtCredit').value = o.priorAmtCredit || 0;
    if ($('#priorCaCredit')) $('#priorCaCredit').value = o.priorCaCredit || 0;
  }

  function toQuery(o) {
    var p = new URLSearchParams();
    p.set('y', o.year); p.set('st', o.status); p.set('inc', o.ordinaryIncome);
    p.set('sh', o.shares); p.set('fmv', o.fmv); p.set('k', o.strike);
    p.set('ded', o.deduction); p.set('sit', o.stateIncomeTax); p.set('pt', o.propertyTax);
    p.set('mi', o.mortgageInterest); p.set('ch', o.charity);
    p.set('dsp', o.disposition || 'hold'); p.set('mcr', o.priorAmtCredit || 0);
    p.set('mcc', o.priorCaCredit || 0);
    return p.toString();
  }

  function fromQuery() {
    var q = new URLSearchParams(location.search);
    var o = E.defaults();
    if (!q.get('y')) return o;
    function n(k, d) { var v = q.get(k); return v === null || v === '' ? d : Number(v); }
    o.year = n('y', o.year); o.status = q.get('st') || o.status; o.ordinaryIncome = n('inc', o.ordinaryIncome);
    o.shares = n('sh', o.shares); o.fmv = n('fmv', o.fmv); o.strike = n('k', o.strike);
    o.deduction = q.get('ded') || o.deduction; o.stateIncomeTax = n('sit', o.stateIncomeTax);
    o.propertyTax = n('pt', o.propertyTax); o.mortgageInterest = n('mi', o.mortgageInterest); o.charity = n('ch', o.charity);
    o.disposition = q.get('dsp') || o.disposition; o.priorAmtCredit = n('mcr', o.priorAmtCredit);
    o.priorCaCredit = n('mcc', o.priorCaCredit || 0);
    return o;
  }

  function syncUrl(o) {
    try { history.replaceState(null, '', location.pathname + '?' + toQuery(o)); } catch (e) { /* ignore */ }
  }

  /* ----------------------------------------------------------- render */
  function render(r, inp) {
    var v = $('#verdict');
    v.classList.remove('bad', 'warn', 'good');
    var ca = r.ca.amt, co = r.co.amt, fed = r.fed.amt;
    var big, sub;
    var stateHit = ca > 0.5 || co > 0.5;
    var safeBoth = r.safe.both;
    var over = inp.spread - safeBoth;
    var same = inp.disposition === 'sameYear';
    /* the lowest of the three limits is not always the federal one (e.g. a joint filer on ~$120K) */
    var firstLimit = safeBoth === r.safe.fed.safe ? 'federal' : (safeBoth === r.safe.ca.safe ? 'California' : 'Colorado');

    if (same) {
      var d = r.disposition;
      v.classList.add(fed > 0.5 || ca > 0.5 || co > 0.5 ? 'warn' : 'good');
      big = 'Same-year sale: no ISO AMT on ' + fmt(inp.spread) + ' of spread — it is wages instead';
      sub = 'Because the shares are sold in the calendar year of exercise the spread is a disqualifying disposition: ' +
        'no AMT adjustment (IRC §56(b)(3)), so California, Colorado and federal AMT on it are $0. It becomes ordinary income, ' +
        'which adds about ' + fmt(d.regularTaxDelta.fed) + ' of federal income tax and ' + fmt(d.regularTaxDelta.ca) + ' of California tax this year — against ' +
        fmt(d.amtIfHeld.fed) + ' federal and ' + fmt(d.amtIfHeld.ca) + ' California AMT if you had held past December 31, and that AMT would have come back later as a credit.';
    } else if (stateHit) {
      v.classList.add('bad');
      big = 'ISO spread ' + fmt(inp.spread) + ' triggers AMT — CA ' + fmt(ca) + ' · CO ' + fmt(co) + ' · Federal ' + fmt(fed);
      sub = 'A California resident would owe ' + fmt(r.land.fedPlusCa) + ' (CA AMT + federal AMT); a Colorado resident ' + fmt(r.land.fedPlusCo) +
        ' (CO AMT + federal AMT). Safe ISO spread: federal ' + fmt(r.safe.fed.safe) + ' (' + r.safe.fedShares.toLocaleString('en-US') + ' shares) · California ' +
        fmt(r.safe.ca.safe) + ' · Colorado ' + fmt(r.safe.co.safe) + '.';
    } else if (fed > 0.5) {
      v.classList.add('warn');
      big = 'No California or Colorado AMT — but the federal AMT is ' + fmt(fed);
      sub = 'State AMT is $0 in both California and Colorado at a ' + fmt(inp.spread) + ' ISO spread, but federal Form 6251 applies. Federal-safe spread: ' +
        fmt(r.safe.fed.safe) + ' (' + r.safe.fedShares.toLocaleString('en-US') + ' shares). CA-safe ' + fmt(r.safe.ca.safe) + ' · CO-safe ' + fmt(r.safe.co.safe) + '.';
    } else {
      v.classList.add('good');
      var room = Math.max(0, safeBoth - inp.spread);
      var roomShares = r.safe.perShare > 0 ? ' (' + Math.floor(room / r.safe.perShare).toLocaleString('en-US') + ' more shares at this price)' : '';
      big = 'No AMT — ' + fmt(room) + ' of room left' + roomShares;
      sub = 'At a ' + fmt(inp.spread) + ' ISO spread there is no California, Colorado or federal AMT. The first limit is ' + firstLimit + ' at ' + fmt(safeBoth) +
        ' (federal ' + fmt(r.safe.fed.safe) + ' · California alone ' + fmt(r.safe.ca.safe) + ' · Colorado alone ' + fmt(r.safe.co.safe) + ').';
    }
    if (!r.ca.published) {
      sub += ' Note: the FTB has not yet published 2027 Schedule P amounts — the California column uses 2026 amounts as an estimate.';
    }
    if (r.safe.ca.alreadyInAMT || r.safe.co.alreadyInAMT || r.safe.fed.alreadyInAMT) {
      sub += ' You already owe AMT at these facts even with no ISO exercise, so the safe additional spread is $0.';
    }
    $('#verdictBig').textContent = big;
    $('#verdictSub').textContent = sub;

    /* one-line answer for the mobile sticky bar */
    var sv = $('#stickyText');
    if (sv) {
      sv.textContent = same
        ? 'Same-year sale — $0 state and federal AMT, ' + fmt(inp.spread) + ' taxed as wages'
        : (ca > 0.5 || co > 0.5 || fed > 0.5)
          ? 'AMT — CA ' + fmt(ca) + ' · CO ' + fmt(co) + ' · Fed ' + fmt(fed)
          : 'No AMT — ' + fmt(Math.max(0, safeBoth - inp.spread)) + ' of spread room left';
    }

    /* stat grid */
    var stats = [
      { k: 'California AMT (Schedule P)', v: fmt(ca), c: cls(ca), s: 'TMT ' + fmt(r.ca.tmt) + ' − regular tax ' + fmt(r.ca.regularTax) + (ca > 0.5 ? ' · Form 540 line 61' : ' · none') },
      { k: 'Colorado AMT (DR 0104AMT)', v: fmt(co), c: cls(co), s: '3.47% × ' + fmt(r.co.amti) + ' − normal tax ' + fmt(r.co.normalTax) + (co > 0.5 ? ' · DR 0104 line 8' : ' · none') },
      { k: 'Federal AMT (Form 6251)', v: fmt(fed), c: cls(fed), s: 'TMT ' + fmt(r.fed.tmt) + ' − regular tax ' + fmt(r.fed.regularTax) },
      same
        ? { k: 'Spread taxed as wages', v: fmt(inp.spread), c: 'neg', s: '+ ' + fmt(r.disposition.regularTaxDelta.fed) + ' federal · + ' + fmt(r.disposition.regularTaxDelta.ca) + ' CA' }
        : { k: 'Federal-safe ISO spread', v: fmt(r.safe.fed.safe), c: '', s: 'CA-safe ' + fmt(r.safe.ca.safe) + ' · CO-safe ' + fmt(r.safe.co.safe) }
    ];
    $('#statGrid').innerHTML = stats.map(function (s) {
      return '<div class="stat ' + s.c + '"><div class="k">' + s.k + '</div><div class="v">' + s.v + '</div><div class="s">' + s.s + '</div></div>';
    }).join('');

    /* safe spread box */
    function safeCol(label, obj, shares) {
      var val = obj.alreadyInAMT ? '$0' : fmt(obj.safe);
      var small = obj.alreadyInAMT ? 'already in AMT before any ISO' : ('≈ ' + shares.toLocaleString('en-US') + ' shares at ' + fmt(r.safe.perShare) + '/share spread');
      return '<div><span class="esc-k">' + label + '</span><span class="esc-v ' + (obj.alreadyInAMT ? 'bad' : 'good') + '">' + val + '</span><span class="esc-k" style="margin-top:4px">' + small + '</span></div>';
    }
    var note;
    if (r.safe.ca.alreadyInAMT || r.safe.co.alreadyInAMT || r.safe.fed.alreadyInAMT) {
      note = 'Even with no ISO exercise you already owe AMT on these facts — the safe additional spread is $0, and every extra dollar of spread adds to the AMT.';
    } else if (inp.spread > safeBoth) {
      note = 'Your ' + fmt(inp.spread) + ' spread is ' + fmt(inp.spread - r.safe.fed.safe) + ' over the federal-safe limit, ' +
        fmt(inp.spread - r.safe.ca.safe) + ' over the California-safe limit and ' + fmt(inp.spread - r.safe.co.safe) + ' over the Colorado-safe limit. ' +
        'Beyond the limit each extra $1,000 of spread adds about ' + fmt(r.per1000.fed) + '–' + fmt(r.per1000.fed28) + ' federally (up to ' + fmt(r.per1000.fedPhaseout) +
        ' while the federal exemption phases out), ' + fmt(r.per1000.ca) + ' in California (' + fmt2(r.per1000.caPhaseout) + ' in the phase-out band) and ' +
        fmt2(r.per1000.co) + ' in Colorado (' + fmt2(r.per1000.coFedPhaseout) + ' in the federal phase-out band).';
    } else {
      note = 'You still have ' + fmt(safeBoth - inp.spread) + ' of spread room before the first limit (' + firstLimit + ') is reached. ' +
        'Beyond a limit, each extra $1,000 of spread adds about ' + fmt(r.per1000.fed) + '–' + fmt(r.per1000.fed28) + ' federally, ' + fmt(r.per1000.ca) +
        ' in California and ' + fmt2(r.per1000.co) + ' in Colorado.';
    }
    $('#safeBox').innerHTML = same
      ? '<div class="esc-title">Same-year sale — there is no AMT adjustment to limit</div>' +
        '<p class="esc-note">A disqualifying disposition inside the exercise year leaves AMT at $0 whatever the spread, ' +
        'so the safe-exercise limit has nothing to do here. Switch the toggle back to “held past December 31” to see ' +
        'the limit and the AMT that holding would trigger. What the sale does cost is ordinary income tax on the ' +
        fmt(inp.spread) + ' spread.</p>'
      : '<div class="esc-title">Safe ISO exercise limit — largest ISO spread that keeps AMT at $0</div>' +
        '<div class="esc-grid">' +
        safeCol('California alone (Schedule P (540))', r.safe.ca, r.safe.caShares) +
        safeCol('Colorado alone (DR 0104AMT)', r.safe.co, r.safe.coShares) +
        safeCol('Federal (Form 6251)', r.safe.fed, r.safe.fedShares) +
        '</div><p class="esc-note">' + esc(note) + '</p>';

    /* same-year sale and the minimum tax credit */
    var dsp = r.disposition, m = r.mtc;
    $('#dispoNote').textContent = same
      ? 'A disqualifying disposition in the exercise year takes the spread out of AMTI (IRC §56(b)(3)) and puts it into wages. The federal minimum tax credit you built up in earlier AMT years becomes usable to the extent this year\u2019s regular tax exceeds the tentative minimum tax (Form 8801).'
      : 'If you sell the shares in the same calendar year the spread leaves AMTI and becomes ordinary income. Any minimum tax credit from earlier AMT years is claimed on Form 8801, limited to the amount by which this year\u2019s regular tax exceeds the tentative minimum tax.';
    $('#dispoBody').innerHTML = (same ? [
      ['AMT if the shares had been held past December 31', fmt(d.amtIfHeld.ca), fmt(d.amtIfHeld.co), fmt(d.amtIfHeld.fed)],
      ['AMT with the same-year sale (this calculation)', fmt(ca), fmt(co), fmt(fed)],
      ['Ordinary income tax the spread adds instead', fmt(d.regularTaxDelta.ca), fmt(d.regularTaxDelta.co), fmt(d.regularTaxDelta.fed)]
    ] : [
      ['AMT on the shares held past December 31 (this calculation)', fmt(ca), fmt(co), fmt(fed)],
      ['AMT if the shares were sold in the same calendar year', '$0', '$0', '$0']
    ]).map(function (row) {
      return '<tr><td>' + row[0] + '</td><td>' + row[1] + '</td><td>' + row[2] + '</td><td>' + row[3] + '</td></tr>';
    }).join('');
    $('#mtcBody').innerHTML = [
      ['Credit carried in from earlier AMT years <span class="dim">(Form 8801 line 12)</span>', fmt(m.carryIn)],
      ['Usable this year — regular tax ' + fmt(m.regularTax) + ' over TMT ' + fmt(m.tmt), fmt(m.limit)],
      ['Credit claimed this year', fmt(m.used)],
      ['Carried forward to next year', fmt(m.carryOut)],
      ['This year\u2019s federal AMT, which becomes next year\u2019s credit', fmt(m.newFromThisYear)]
    ].map(function (row, i) {
      return '<tr' + (i === 2 && m.used > 0.5 ? ' class="hl"' : '') + '><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
    }).join('');

    /* California's own credit is a separate account (FTB 3510) — never netted
       against the federal Form 8801 carryforward */
    var cm = r.ca.mtc;
    var caMtcRows = [
      ['California credit carried in <span class="dim">(FTB 3510)</span>', fmt(cm.carryIn)],
      ['Usable this year — CA regular tax ' + fmt(cm.regularTax) + ' over CA TMT ' + fmt(cm.tmt), fmt(cm.limit)],
      ['California credit claimed this year <span class="dim">(Schedule P (540) line 32)</span>', fmt(cm.used)],
      ['Carried forward to next California return', fmt(cm.carryOut)],
      ['This year\u2019s California AMT, which becomes next year\u2019s CA credit', fmt(cm.newFromThisYear)]
    ];
    if ($('#caMtcBody')) {
      $('#caMtcBody').innerHTML = caMtcRows.map(function (row, i) {
        return '<tr' + (i === 2 && cm.used > 0.5 ? ' class="hl"' : '') + '><td>' + row[0] + '</td><td>' + row[1] + '</td></tr>';
      }).join('');
    }
    if ($('#caMtcNote')) {
      $('#caMtcNote').textContent = 'Two separate credit accounts: the federal Form 8801 carryforward offsets federal regular tax only, and the California FTB 3510 carryforward offsets California regular tax only. Paying federal AMT does not create California credit, and paying California AMT does not create federal credit — the two amounts are tracked independently even though both arise from the same ISO spread.';
    }

    /* compare table */
    var rows = [
      [same ? 'AGI (includes the ISO spread as ordinary income)' : 'AGI before ISO spread', fmt(r.agi), fmt(r.agi), fmt(r.agi), ''],
      ['Regular taxable income', fmt(r.ca.taxableIncome), fmt(r.co.taxableIncome), fmt(r.fed.taxableIncome), ''],
      ['Regular tax before credits', fmt(r.ca.regularTax), fmt(r.co.normalTax), fmt(r.fed.regularTax), ''],
      ['Deduction used', fmt(r.ca.deduction) + (r.ca.itemizes ? ' (itemized)' : ' (standard)'), fmt(r.fed.deduction) + ' + ' + fmt(r.co.stateAddback + r.co.fedDedAddback) + ' CO addback', fmt(r.fed.deduction) + (r.fed.itemizes ? ' (itemized)' : ' (standard)'), ''],
      ['ISO spread added to AMTI', same ? '—' : fmt(inp.spread), same ? '—' : fmt(inp.spread), same ? '—' : fmt(inp.spread), ''],
      ['ISO spread taxed as ordinary income', same ? fmt(inp.spread) : '—', same ? fmt(inp.spread) : '—', same ? fmt(inp.spread) : '—', ''],
      ['AMTI add-backs (deduction / SALT)', fmt(r.ca.deductionAddback), fmt(r.co.amtAddition), fmt(r.fed.amtAddback), ''],
      ['AMTI before exemption', fmt(r.ca.amti), fmt(r.fed.amti + r.co.amtAddition), fmt(r.fed.amti), ''],
      ['Exemption', fmt(r.ca.exemption), fmt(r.fed.exemption), fmt(r.fed.exemption), ''],
      ['AMTI over exemption (TMT base)', fmt(r.ca.base), fmt(r.co.amti), fmt(r.fed.base), ''],
      ['Tentative minimum tax', fmt(r.ca.tmt), fmt(r.co.tmt), fmt(r.fed.tmt), ''],
      ['AMT (TMT − regular tax)', fmt(r.ca.amt), fmt(r.co.amt), fmt(r.fed.amt), 'hl'],
      ['Safe ISO spread', same ? '—' : fmt(r.safe.ca.safe), same ? '—' : fmt(r.safe.co.safe), same ? '—' : fmt(r.safe.fed.safe), 'win']
    ];
    $('#compareBody').innerHTML = rows.map(function (row) {
      return '<tr class="' + row[4] + '"><td>' + row[0] + '</td><td>' + row[1] + '</td><td>' + row[2] + '</td><td>' + row[3] + '</td></tr>';
    }).join('');

    /* detail table */
    function drow(label, val, c) { return '<tr' + (c ? ' class="' + c + '"' : '') + '><td>' + label + '</td><td>' + val + '</td></tr>'; }
    function grp(label) { return '<tr class="grp"><td colspan="2">' + label + '</td></tr>'; }
    var det = '';
    det += grp('California — Schedule P (540), residents');
    det += drow('Line 15 — California taxable income (Form 540 line 19)', fmt(r.ca.taxableIncome));
    det += drow(r.ca.itemizes ? 'Line 3 — property taxes, less Line 18 — itemized deduction limitation (' + fmt(r.ca.lidReduction) + ', entered as a negative)' : 'Line 1 — California standard deduction (did not itemize)', fmt(r.ca.deductionAddback));
    det += drow('Line 10 — incentive stock options (ISO spread)' + (same ? ' — none: sold in the exercise year' : ''), fmt(r.amtSpread));
    det += drow('Line 21 — alternative minimum taxable income (AMTI)', fmt(r.ca.amti), 'hl');
    det += drow('Line 22 — exemption', fmt(r.ca.exemption));
    det += drow('Line 23 — AMTI over exemption', fmt(r.ca.base));
    det += drow('Line 24 — tentative minimum tax (7.0%)', fmt(r.ca.tmt));
    det += drow('Line 25 — regular tax before credits (Form 540 line 31)', fmt(r.ca.regularTax));
    det += drow('Line 26 — California AMT (Form 540 line 61)', fmt(r.ca.amt), 'hl');
    det += grp('Colorado — DR 0104AMT');
    det += drow('DR 0104 line 2 — state income tax addback (in Colorado taxable income; not duplicated in CO AMTI)', fmt(r.co.stateAddback));
    det += drow('DR 0104 line 4 — federal deduction addback (AGI ≥ $300,000; limit ' + fmt(r.co.deductionLimit) + ')', fmt(r.co.fedDedAddback));
    det += drow('DR 0104AMT line 1 — federal Form 6251 line 6 (federal AMTI − federal exemption)', fmt(Math.max(0, r.fed.amti - r.fed.exemption)));
    det += drow('DR 0104AMT line 2 — Colorado additions (DR 0104 lines 3–7, 9) not already in federal AMTI', fmt(r.co.amtAddition));
    det += drow('DR 0104AMT line 5 — Colorado AMTI', fmt(r.co.amti), 'hl');
    det += drow('DR 0104AMT line 6 — Colorado AMTI × 3.47%', fmt(r.co.tmt));
    det += drow('DR 0104AMT line 7 — Colorado normal tax (DR 0104 line 13)', fmt(r.co.normalTax));
    det += drow('DR 0104AMT line 8 — Colorado AMT', fmt(r.co.amt), 'hl');
    det += grp('Federal — Form 6251 (the base Colorado AMT starts from)');
    det += drow('Federal taxable income (Form 1040 line 15)', fmt(r.fed.taxableIncome));
    det += drow('SALT deducted (capped at ' + fmt(r.fed.saltCap) + ')', fmt(r.fed.itemizes ? r.fed.saltDeductible : 0));
    det += drow('Form 6251 line 2a — ' + (r.fed.itemizes ? 'Schedule A taxes added back' : 'standard deduction added back (not allowed for AMT)'), fmt(r.fed.amtAddback));
    det += drow('ISO spread adjustment' + (same ? ' — none: sold in the exercise year' : ''), fmt(r.amtSpread));
    det += drow('Form 6251 line 4 — alternative minimum taxable income', fmt(r.fed.amti), 'hl');
    det += drow('Form 6251 line 5 — exemption', fmt(r.fed.exemption));
    det += drow('AMTI over exemption', fmt(r.fed.base));
    det += drow('Tentative minimum tax (26% / 28%)', fmt(r.fed.tmt));
    det += drow('Regular tax', fmt(r.fed.regularTax));
    det += drow('Federal AMT', fmt(r.fed.amt), 'hl');
    $('#detailBody').innerHTML = det;

    /* why cards */
    var Y = E.CA[r.year];
    var cards = [];
    var st = inp.status;
    var caT0 = Y.phaseout[st];
    if (r.ca.amti > caT0) {
      cards.push(['California exemption phase-out', 'AMTI ' + fmt(r.ca.amti) + ' is ' + fmt(r.ca.amti - caT0) + ' over the $' + caT0.toLocaleString('en-US') +
        ' threshold — the ' + fmt(Y.exemption[st]) + ' exemption is cut by 25¢ per dollar and is now ' + fmt(r.ca.exemption) +
        '. Each extra $1 of spread costs 8.75¢ of CA AMT while phasing out.']);
    } else {
      cards.push(['California exemption', 'AMTI ' + fmt(r.ca.amti) + ' is below the ' + fmt(caT0) + ' phase-out start, so the full ' + fmt(r.ca.exemption) +
        ' exemption applies. It starts shrinking once AMTI passes ' + fmt(caT0) + ' (25¢ per dollar).']);
    }
    var ft0 = E.FED[r.year].amtPhaseout[st];
    cards.push(['Federal exemption feeding Colorado', 'Federal AMTI ' + fmt(r.fed.amti) + ' → federal exemption ' + fmt(r.fed.exemption) +
      ' (phases out at 50¢ per dollar above ' + fmt(ft0) + '). Colorado AMTI starts from federal AMTI minus this exemption' +
      (r.co.amtAddition > 0 ? ', plus ' + fmt(r.co.amtAddition) + ' of the Colorado federal-deduction addback that federal AMTI has not already added back (AGI ≥ $300,000 leaves only ' + fmt(r.co.deductionLimit) + ' of your federal deduction).' : '.')]);
    cards.push(['SALT & deduction add-backs', 'California adds back ' + fmt(r.ca.deductionAddback) +
      (r.ca.itemizes ? ' (property taxes ' + fmt(inp.propertyTax) + ' − itemized-deduction limitation ' + fmt(r.ca.lidReduction) + ')' : ' (the standard deduction you claimed)') +
      '. Federal AMTI adds back ' + (r.fed.itemizes
        ? 'the ' + fmt(r.fed.saltDeductible) + ' of SALT deducted (cap ' + fmt(r.fed.saltCap) + ')'
        : 'the ' + fmt(r.fed.amtAddback) + ' standard deduction (Form 6251 line 2a)') +
      '. Colorado adds back state income tax of ' + fmt(r.co.stateAddback) + ' in Colorado taxable income, not twice.']);
    cards.push(['Marginal AMT bite beyond the limit', 'Per extra $1,000 of ISO spread: federal ' + fmt(r.per1000.fed) + '–' + fmt(r.per1000.fed28) +
      ' (up to ' + fmt(r.per1000.fedPhaseout) + ' while the federal exemption phases out) · California ' + fmt(r.per1000.ca) + ' (' + fmt2(r.per1000.caPhaseout) +
      ') · Colorado ' + fmt2(r.per1000.co) + ' (' + fmt2(r.per1000.coFedPhaseout) + ').']);
    if (r.year === 2026) {
      cards.push(['Colorado 2027: Amendment 87 graduated rates', 'From tax year 2027 Colorado replaces its 4.4% flat rate with 3.7% / 4.2% / 4.4% / 7.4% / 7.9% / 8.4% brackets (same for every filing status). ' +
        'The Colorado AMT rate stays 3.47% — for taxable income above $500,000 the higher normal tax makes Colorado AMT less likely. Switch the tax year to 2027 to preview.']);
    } else {
      cards.push(['Colorado 2027: graduated rates in effect', 'Colorado normal tax is now graduated (3.7% up to $25,000 … 8.4% above $1,000,000) under Amendment 87. ' +
        'The AMT rate is still 3.47%, so Colorado AMT only bites when the federal AMT base is large relative to Colorado taxable income. California 2027 amounts are a placeholder (2026 indexed figures).']);
    }
    cards.push(['AMT credit & same-year sale', 'AMT paid on an ISO spread becomes a minimum tax credit later (federal Form 8801; California FTB 3510). ' +
      'The two credits are separate accounts: this year\u2019s federal AMT is ' + fmt(r.fed.amt) + ' and this year\u2019s California AMT is ' + fmt(r.ca.amt) +
      ', and each can only offset the same government\u2019s regular tax. Selling the shares in the same calendar year (disqualifying disposition) removes the AMT adjustment altogether.']);
    cards.push(['California part-year and nonresident apportionment', 'This calculator assumes a full-year California (or Colorado) resident. If you worked outside California between the grant date and the exercise date, ' +
      'Schedule P (540NR) sources the ISO spread by California workdays ÷ total workdays over that window (FTB Pub. 1004; CCR §17951-5), so only that share reaches California AMTI — ' +
      'the California column here overstates the state AMT for a part-year resident or a nonresident who exercised after leaving. Colorado apportions its AMT the same way on DR 0104AMT line 6.']);
    $('#why').innerHTML = cards.map(function (c) {
      return '<div class="whycard"><div class="t">' + c[0] + '</div><div class="d">' + c[1] + '</div></div>';
    }).join('');

    $('#callout').innerHTML = same
      ? '<strong>Bottom line:</strong> selling in the exercise year zeroes the ISO AMT (' + fmt(inp.spread) + ' of spread, CA $0 · CO $0 · federal $0), but the spread is then wages: about ' +
        fmt(r.disposition.regularTaxDelta.fed) + ' federal and ' + fmt(r.disposition.regularTaxDelta.ca) + ' California income tax. Holding instead triggers ' +
        fmt(r.disposition.amtIfHeld.fed) + ' federal and ' + fmt(r.disposition.amtIfHeld.ca) + ' California AMT, which returns later as a minimum tax credit (Form 8801) — the credit is why holding is not simply the worse choice.'
      : (ca > 0.5 || co > 0.5 || fed > 0.5)
      ? '<strong>Bottom line:</strong> at a ' + fmt(inp.spread) + ' ISO spread you would prepay ' + fmt(r.land.fedPlusCa) + ' as a California resident (CA ' + fmt(ca) + ' + federal ' + fmt(fed) +
        ') or ' + fmt(r.land.fedPlusCo) + ' as a Colorado resident (CO ' + fmt(co) + ' + federal ' + fmt(fed) + '), before any AMT credit. Exercising at or below ' + fmt(safeBoth) +
        ' of spread (the ' + firstLimit + ' limit) keeps all three AMTs at $0.'
      : '<strong>Bottom line:</strong> no AMT in California, Colorado or federally at a ' + fmt(inp.spread) + ' ISO spread. You could recognize up to ' + fmt(safeBoth) +
        ' of spread before the first (' + firstLimit + ') AMT limit; federal ' + fmt(r.safe.fed.safe) + ', California-only ' + fmt(r.safe.ca.safe) + ', Colorado-only ' + fmt(r.safe.co.safe) + '.';
  }

  /* ----------------------------------------------------------- summary text */
  function summaryText(r, inp) {
    var L = [];
    L.push('CA & CO State AMT Calculator — ' + inp.year + ' · ' + E.STATUS_LABEL[inp.status]);
    L.push('AGI ' + fmt(r.agi) + ' · deduction ' + inp.deduction + ' (' + (r.fed.itemizes ? 'itemized' : 'standard') + ' federal) · ' + inp.shares.toLocaleString('en-US') + ' ISOs, spread ' + fmt(inp.spread));
    L.push('California AMT: ' + fmt(r.ca.amt) + '  (AMTI ' + fmt(r.ca.amti) + ', exemption ' + fmt(r.ca.exemption) + ', TMT ' + fmt(r.ca.tmt) + ' − regular tax ' + fmt(r.ca.regularTax) + ')');
    L.push('Colorado AMT: ' + fmt(r.co.amt) + '  (CO AMTI ' + fmt(r.co.amti) + ', TMT ' + fmt(r.co.tmt) + ' − normal tax ' + fmt(r.co.normalTax) + ')');
    L.push('Federal AMT: ' + fmt(r.fed.amt) + '  (AMTI ' + fmt(r.fed.amti) + ', exemption ' + fmt(r.fed.exemption) + ', TMT ' + fmt(r.fed.tmt) + ' − regular tax ' + fmt(r.fed.regularTax) + ')');
    if (r.safe.applicable) {
      L.push('Safe ISO spread: federal ' + fmt(r.safe.fed.safe) + ' · California ' + fmt(r.safe.ca.safe) + ' · Colorado ' + fmt(r.safe.co.safe));
    } else {
      L.push('Same-year sale (disqualifying disposition): no AMT adjustment — spread taxed as wages (+' +
        fmt(r.disposition.regularTaxDelta.fed) + ' federal, +' + fmt(r.disposition.regularTaxDelta.ca) + ' CA income tax); AMT if held would be federal ' +
        fmt(r.disposition.amtIfHeld.fed) + ' · CA ' + fmt(r.disposition.amtIfHeld.ca) + ' · CO ' + fmt(r.disposition.amtIfHeld.co));
    }
    L.push('Minimum tax credit: ' + fmt(r.mtc.carryIn) + ' carried in · ' + fmt(r.mtc.used) + ' used this year · ' + fmt(r.mtc.carryOut) + ' carried forward');
    L.push('California credit (FTB 3510): ' + fmt(r.ca.mtc.carryIn) + ' carried in · ' + fmt(r.ca.mtc.used) + ' used · ' + fmt(r.ca.mtc.carryOut) + ' carried forward');
    L.push('Combined if California resident: ' + fmt(r.land.fedPlusCa) + ' · if Colorado resident: ' + fmt(r.land.fedPlusCo));
    L.push('Estimate only, not tax advice · ' + location.origin + '/ca-co-amt-calc/');
    return L.join('\n');
  }

  function copyText(text, msgEl, label) {
    function done() { if (msgEl) { msgEl.textContent = label || 'Copied!'; setTimeout(function () { msgEl.textContent = ''; }, 2200); } }
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* ignore */ }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else fallback();
  }

  /* ----------------------------------------------------------- canvas card */
  function fitText(ctx, text, maxWidth, size, weight) {
    var s = size, w = weight || 700;
    ctx.font = w + ' ' + s + 'px Arial, sans-serif';
    while (s > 12 && ctx.measureText(text).width > maxWidth) { s -= 1; ctx.font = w + ' ' + s + 'px Arial, sans-serif'; }
    return s;
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y + r, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrapLines(ctx, text, x, y, maxW, lh) {
    var words = text.split(' '), line = '', yy = y;
    for (var i = 0; i < words.length; i++) {
      var t = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = words[i]; yy += lh; }
      else line = t;
    }
    if (line) ctx.fillText(line, x, yy);
  }
  function drawCard(r, inp) {
    var cv = document.createElement('canvas'); cv.width = 1200; cv.height = 675;
    var ctx = cv.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 1200, 675); g.addColorStop(0, '#071322'); g.addColorStop(1, '#0c2233');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1200, 675);
    ctx.fillStyle = '#60a5fa'; ctx.font = '700 22px Arial, sans-serif';
    ctx.fillText('CA & CO STATE AMT CALCULATOR · ' + inp.year + ' · ' + E.STATUS_LABEL[inp.status].toUpperCase(), 56, 60);
    ctx.fillStyle = '#e7eef8'; ctx.font = '800 40px Arial, sans-serif';
    var title = 'ISO spread ' + fmt(inp.spread) + ' → CA ' + fmt(r.ca.amt) + ' · CO ' + fmt(r.co.amt) + ' · Fed ' + fmt(r.fed.amt);
    fitText(ctx, title, 1088, 40, 800); ctx.fillText(title, 56, 116);
    ctx.fillStyle = '#93a4bd'; ctx.font = '400 19px Arial, sans-serif';
    ctx.fillText('AGI ' + fmt(r.agi) + ' · ' + (inp.deduction === 'itemized' ? 'itemized deductions' : 'standard deduction') + ' · ' + inp.shares.toLocaleString('en-US') + ' ISOs @ ' + fmt(inp.fmv) + ' FMV / ' + fmt(inp.strike) + ' strike', 56, 152);

    function panel(x, k, v, sub, accent) {
      roundRect(ctx, x, 186, 348, 232, 22); ctx.fillStyle = '#0f1c2f'; ctx.fill();
      ctx.strokeStyle = '#22344f'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = accent; ctx.font = '700 17px Arial, sans-serif';
      fitText(ctx, k, 300, 17, 700); ctx.fillText(k, x + 24, 228);
      ctx.fillStyle = '#e7eef8'; ctx.font = '800 42px Arial, sans-serif'; ctx.fillText(v, x + 24, 294);
      ctx.fillStyle = '#93a4bd'; ctx.font = '400 16px Arial, sans-serif';
      wrapLines(ctx, sub, x + 24, 334, 300, 24);
    }
    panel(56, 'CALIFORNIA AMT · SCHEDULE P (540)', fmt(r.ca.amt), 'AMTI ' + fmt(r.ca.amti) + ' · exemption ' + fmt(r.ca.exemption) + ' · TMT ' + fmt(r.ca.tmt) + ' − regular tax ' + fmt(r.ca.regularTax), r.ca.amt > 0.5 ? '#f87171' : '#34d399');
    panel(426, 'COLORADO AMT · DR 0104AMT', fmt(r.co.amt), 'CO AMTI ' + fmt(r.co.amti) + ' × 3.47% = ' + fmt(r.co.tmt) + ' − normal tax ' + fmt(r.co.normalTax), r.co.amt > 0.5 ? '#f87171' : '#34d399');
    panel(796, 'FEDERAL AMT · FORM 6251', fmt(r.fed.amt), 'AMTI ' + fmt(r.fed.amti) + ' · exemption ' + fmt(r.fed.exemption) + ' · TMT ' + fmt(r.fed.tmt) + ' − regular tax ' + fmt(r.fed.regularTax), r.fed.amt > 0.5 ? '#f87171' : '#34d399');

    function line(text, y, size, weight, color) {
      ctx.fillStyle = color;
      var s = fitText(ctx, text, 1088, size, weight || 400);
      ctx.font = (weight || 400) + ' ' + s + 'px Arial, sans-serif';
      ctx.fillText(text, 56, y);
    }
    line(r.safe.applicable
      ? 'Safe ISO spread (AMT = $0):  federal ' + fmt(r.safe.fed.safe) + '  ·  California ' + fmt(r.safe.ca.safe) + '  ·  Colorado ' + fmt(r.safe.co.safe)
      : 'Same-year sale: no AMT adjustment · spread is wages (+' + fmt(r.disposition.regularTaxDelta.fed) + ' fed, +' + fmt(r.disposition.regularTaxDelta.ca) + ' CA)', 468, 21, 700, '#e7eef8');
    line('Combined if California resident: ' + fmt(r.land.fedPlusCa) + ' · if Colorado resident: ' + fmt(r.land.fedPlusCo) + ' · beyond the limit: +' + fmt(r.per1000.fed) + '–' + fmt(r.per1000.fed28) + ' fed / +' + fmt(r.per1000.ca) + ' CA / +' + fmt2(r.per1000.co) + ' CO per $1,000', 506, 18, 400, '#93a4bd');
    line('CA: 7% of AMTI over the exemption − regular CA tax (Schedule P (540) lines 22–26).  CO: 3.47% of CO AMTI (federal Form 6251 line 6 + CO additions) − CO normal tax (DR 0104AMT).', 544, 18, 400, '#93a4bd');
    line('2026–2027: FTB Schedule P (540) & 2026 indexing; Colorado DR 0104AMT & Amendment 87 (2027); IRS Rev. Proc. 2025-32 / 2026-35. Estimate only — not tax advice.', 578, 18, 400, '#93a4bd');
    ctx.fillStyle = '#60a5fa'; ctx.font = '700 19px Arial, sans-serif';
    ctx.fillText('loodatools.com/ca-co-amt-calc/', 56, 636);
    return cv;
  }

  function downloadUrl(url, revoke, name) {
    var a = document.createElement('a'); a.href = url; a.download = name || 'ca-co-amt-result.png';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    if (revoke) setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    if (window.gtag) { try { window.gtag('event', 'card_download', { source: 'ca_co_amt_calc' }); } catch (e) { /* ignore */ } }
  }

  /* ----------------------------------------------------------- main */
  var current = null;

  function recalc(sync) {
    var raw = readInput();
    var inp = E.finalize(raw);
    var r = E.analyze(inp);
    current = { r: r, inp: inp, raw: raw };
    $('#spreadBox').textContent = fmt(inp.spread);
    render(r, inp);
    if (sync !== false) syncUrl(raw);
  }

  /* ----------------------------------------------------------- mobile sticky verdict */
  function initSticky() {
    var bar = $('#stickyVerdict'), target = $('#verdict'), btn = $('#stickyBtn');
    if (!bar || !target) return;
    document.body.classList.add('has-sticky');
    function update() {
      if (!window.matchMedia('(max-width:760px)').matches) { bar.hidden = true; return; }
      var box = target.getBoundingClientRect();
      var visible = box.top < window.innerHeight - 90 && box.bottom > 80;
      bar.hidden = visible;
    }
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    if (btn) btn.addEventListener('click', function () {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function init() {
    applyInput(fromQuery());
    recalc(false);
    initSticky();
    $$('#calculator input, #calculator select').forEach(function (el) {
      el.addEventListener('input', function () { recalc(); });
      el.addEventListener('change', function () { recalc(); });
    });
    $('#resetBtn').addEventListener('click', function () { applyInput(E.defaults()); recalc(); });
    var presets = {
      presetA: { year: 2026, status: 'single', ordinaryIncome: 220000, shares: 20000, fmv: 42, strike: 12, deduction: 'standard', stateIncomeTax: 12000, propertyTax: 8000, mortgageInterest: 0, charity: 0 },
      presetB: { year: 2026, status: 'mfj', ordinaryIncome: 450000, shares: 15000, fmv: 30, strike: 10, deduction: 'itemized', stateIncomeTax: 28000, propertyTax: 12000, mortgageInterest: 18000, charity: 10000 },
      presetC: { year: 2026, status: 'single', ordinaryIncome: 180000, shares: 1000, fmv: 30, strike: 10, deduction: 'standard', stateIncomeTax: 9000, propertyTax: 0, mortgageInterest: 0, charity: 0 }
    };
    Object.keys(presets).forEach(function (id) {
      var el = $('#' + id);
      if (el) el.addEventListener('click', function () { applyInput(presets[id]); recalc(); });
    });
    var tryBtn = $('#trySampleBtn');
    if (tryBtn) tryBtn.addEventListener('click', function () {
      applyInput(presets.presetB); recalc();
      var m = $('#copyMsg');
      if (m) {
        m.textContent = 'Sample loaded — MFJ · $450K · itemized · $300K spread';
        setTimeout(function () { if (m.textContent.indexOf('Sample loaded') === 0) m.textContent = ''; }, 2800);
      }
    });
    $('#copyBtn').addEventListener('click', function () {
      if (current) copyText(summaryText(current.r, current.inp), $('#copyMsg'), 'Summary copied!');
    });
    $('#linkBtn').addEventListener('click', function () {
      var url = location.origin + location.pathname + '?' + toQuery(current.raw);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { $('#copyMsg').textContent = 'Link copied!'; setTimeout(function () { $('#copyMsg').textContent = ''; }, 2200); })
          .catch(function () { prompt('Copy this link', url); });
      } else prompt('Copy this link', url);
    });
    $('#pngBtn').addEventListener('click', function () {
      if (!current) return;
      var cv = drawCard(current.r, current.inp);
      if (cv.toBlob) {
        cv.toBlob(function (blob) { if (blob) downloadUrl(URL.createObjectURL(blob), true); else downloadUrl(cv.toDataURL('image/png'), false); }, 'image/png');
      } else downloadUrl(cv.toDataURL('image/png'), false);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
