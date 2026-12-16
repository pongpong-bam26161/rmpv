// Raw material price variance (PPV) engine.
// Pure functions: no DOM, no storage. Works in the browser (window.RMPV) and in Node (module.exports).
(function (root) {
  'use strict';

  // ---------- dates (kept as 'YYYY-MM-DD' strings, local, no time zone) ----------
  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

  // Accepts Date, Excel serial number, 'YYYY-MM-DD', 'YYYY/MM/DD', 'DD/MM/YYYY', 'DD-MM-YYYY', 'DD.MM.YYYY'.
  function parseDate(v) {
    if (v === null || v === undefined || v === '') return null;
    if (v instanceof Date && !isNaN(v)) return ymd(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number' && isFinite(v)) {
      // Excel serial date (1900 system)
      const ms = Math.round((v - 25569) * 86400000);
      const d = new Date(ms);
      return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return valid(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    if (m) return valid(+m[3], +m[2], +m[1]); // day first
    if (/^\d+(\.\d+)?$/.test(s)) return parseDate(Number(s));
    return null;
  }
  function valid(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d);
    if (dt.getMonth() !== m - 1) return null;
    return ymd(y, m, d);
  }
  function addDays(s, n) {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }
  function addMonths(s, n) {
    const [y, m, d] = s.split('-').map(Number);
    const first = new Date(y, m - 1 + n, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    return ymd(first.getFullYear(), first.getMonth() + 1, Math.min(d, last));
  }
  function monthRange(month) { // 'YYYY-MM'
    const [y, m] = month.split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { start: ymd(y, m, 1), end: ymd(y, m, last) };
  }
  function prevMonth(month) {
    const [y, m] = month.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  }

  // ---------- numbers & text ----------
  function num(v) {
    if (v === null || v === undefined || v === '') return NaN;
    if (typeof v === 'number') return v;
    const s = String(v).replace(/[,\s฿$]/g, '');
    return s === '' ? NaN : Number(s);
  }
  const key = v => String(v ?? '').trim().toUpperCase();
  const uomKey = v => String(v ?? '').trim().toLowerCase();

  // ---------- column mapping for uploaded sheets ----------
  const norm = h => String(h ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const SCHEMAS = {
    plan: {
      label: 'Material plan',
      fields: [
        ['material', true, ['materialcode', 'material', 'matcode', 'itemcode', 'item', 'code']],
        ['desc', false, ['description', 'desc', 'materialdescription', 'materialname', 'name']],
        ['qty', true, ['plannedqty', 'planqty', 'plannedquantity', 'qty', 'quantity']],
        ['uom', true, ['uom', 'unit', 'unitofmeasure']],
        ['useFrom', true, ['usefromdate', 'usefrom', 'fromdate', 'startdate', 'usestart']],
        ['useTo', true, ['usetodate', 'useto', 'todate', 'enddate', 'useend']],
      ],
    },
    pos: {
      label: 'Confirmed POs',
      fields: [
        ['poNo', true, ['pono', 'ponumber', 'po', 'purchaseorder']],
        ['poLine', false, ['poline', 'line', 'item', 'polineno', 'lineno']],
        ['material', true, ['materialcode', 'material', 'matcode', 'itemcode', 'code']],
        ['supplier', false, ['supplier', 'vendor', 'suppliername', 'vendorname']],
        ['qty', true, ['poqty', 'qty', 'quantity', 'orderqty']],
        ['uom', true, ['uom', 'unit', 'unitofmeasure']],
        ['price', true, ['unitprice', 'price', 'netprice', 'poprice']],
        ['currency', false, ['currency', 'curr', 'ccy']],
        ['incoming', true, ['incomingdate', 'incoming', 'deliverydate', 'eta', 'arrivaldate']],
        ['status', false, ['status', 'postatus']],
      ],
    },
    std: {
      label: 'Standard cost',
      fields: [
        ['material', true, ['materialcode', 'material', 'matcode', 'itemcode', 'code']],
        ['price', true, ['stdpricethb', 'stdprice', 'standardprice', 'stdcost', 'standardcost', 'price']],
        ['per', false, ['priceper11000', 'priceper', 'per', 'priceunit']],
        ['uom', true, ['uom', 'unit', 'unitofmeasure']],
        ['currency', false, ['currency', 'curr', 'ccy']],
        ['eff', true, ['effectivefromdate', 'effectivefrom', 'effectivedate', 'validfrom', 'eff']],
      ],
    },
    stock: {
      label: 'Opening stock',
      fields: [
        ['material', true, ['materialcode', 'material', 'matcode', 'itemcode', 'code']],
        ['qty', true, ['stockqty', 'qty', 'onhand', 'onhandqty', 'quantity', 'stock']],
        ['uom', true, ['uom', 'unit', 'unitofmeasure']],
        ['date', false, ['stockdate', 'date', 'snapshotdate']],
      ],
    },
    uom: {
      label: 'UoM conversion',
      fields: [
        ['material', false, ['materialcodeblankall', 'materialcodeorblankall', 'materialcode', 'material', 'code']],
        ['from', true, ['fromuom', 'from']],
        ['to', true, ['touom', 'to']],
        ['factor', true, ['factor', 'multiplier', 'conversion']],
      ],
    },
  };

  // rows: array of objects keyed by the sheet's own headers.
  // Returns { rows, missing:[fieldNames], unmapped:[headers] }
  function mapRows(kind, rows) {
    const schema = SCHEMAS[kind];
    const headers = rows.length ? Object.keys(rows[0]) : [];
    const byNorm = {};
    headers.forEach(h => { byNorm[norm(h)] = h; });
    const map = {};
    const used = new Set();
    for (const [field, , aliases] of schema.fields) {
      for (const a of aliases) {
        const h = byNorm[a];
        if (h !== undefined && !used.has(h)) { map[field] = h; used.add(h); break; }
      }
    }
    const missing = schema.fields.filter(([f, req]) => req && !map[f]).map(([f]) => f);
    const out = rows
      .map(r => {
        const o = {};
        for (const [field] of schema.fields) o[field] = map[field] !== undefined ? r[map[field]] : '';
        return o;
      })
      .filter(o => Object.values(o).some(v => v !== '' && v !== null && v !== undefined));
    return { rows: out, missing, unmapped: headers.filter(h => !used.has(h)) };
  }

  // ---------- UoM conversion ----------
  function makeConverter(uomRows) {
    const list = (uomRows || [])
      .map(r => ({ material: key(r.material), from: uomKey(r.from), to: uomKey(r.to), factor: num(r.factor) }))
      .filter(r => r.from && r.to && r.factor > 0);
    // factor: 1 <from> = factor <to>
    return function (material, from, to) {
      const f = uomKey(from), t = uomKey(to), m = key(material);
      if (f === t) return 1;
      const find = mat => {
        const d = list.find(r => r.material === mat && r.from === f && r.to === t);
        if (d) return d.factor;
        const rv = list.find(r => r.material === mat && r.from === t && r.to === f);
        if (rv) return 1 / rv.factor;
        return null;
      };
      return find(m) ?? find('');
    };
  }

  const CANCELLED = /(cancel|draft|reject|pending|unconfirm|not confirm|void|delete)/i;

  // ---------- main calculation ----------
  // input: { month:'YYYY-MM', fx:Number (USD->THB), threshold:Number (%), plan, pos, stock, std, uom, carryIn:[{material,qty,price}] }
  function compute(input) {
    const { month } = input;
    const fx = num(input.fx);
    const threshold = isFinite(num(input.threshold)) ? num(input.threshold) : 5;
    const range = monthRange(month);
    const conv = makeConverter(input.uom);
    const alerts = [];
    const alert = (level, type, material, text) => alerts.push({ level, type, material, text });

    const toTHB = (price, currency, ctx) => {
      const c = String(currency || 'THB').trim().toUpperCase();
      if (c === 'THB' || c === '') return price;
      if (c === 'USD') {
        if (!(fx > 0)) { ctx.fxMissing = true; return NaN; }
        return price * fx;
      }
      ctx.badCurrency = c;
      return NaN;
    };

    // Standard cost: latest effective date <= month end
    const stdBy = {};
    for (const r of input.std || []) {
      const m = key(r.material);
      const eff = parseDate(r.eff);
      const price = num(r.price);
      const per = num(r.per) > 0 ? num(r.per) : 1;
      if (!m || !eff || !(price >= 0)) continue;
      if (eff > range.end) continue;
      const ctx = {};
      const thb = toTHB(price / per, r.currency, ctx);
      if (!stdBy[m] || eff > stdBy[m].eff) stdBy[m] = { eff, price: thb, uom: uomKey(r.uom), ctx };
    }

    // Plan lines by material
    const planBy = {};
    const descBy = {};
    for (const r of input.plan || []) {
      const m = key(r.material);
      if (!m) continue;
      const q = num(r.qty);
      const from = parseDate(r.useFrom), to = parseDate(r.useTo);
      if (r.desc) descBy[m] = String(r.desc);
      if (!(q > 0) || !from || !to) { alert('warn', 'Bad plan line', m, 'Planned qty or use dates missing or invalid; line skipped.'); continue; }
      (planBy[m] = planBy[m] || []).push({ qty: q, uom: uomKey(r.uom), useFrom: from, useTo: to < from ? from : to });
      if (from > range.end || to < range.start) alert('info', 'Use period outside month', m, `Use period ${from} to ${to} is outside ${month}.`);
    }

    const stockBy = {};
    for (const r of input.stock || []) {
      const m = key(r.material);
      const q = num(r.qty);
      if (!m || !(q >= 0)) continue;
      (stockBy[m] = stockBy[m] || []).push({ qty: q, uom: uomKey(r.uom) });
    }

    const posBy = {};
    const excluded = [];
    for (const r of input.pos || []) {
      const m = key(r.material);
      if (!m) continue;
      const po = {
        poNo: String(r.poNo ?? ''), poLine: String(r.poLine ?? ''), material: m,
        supplier: String(r.supplier || 'Unknown supplier').trim(),
        qtyRaw: num(r.qty), uom: uomKey(r.uom), priceRaw: num(r.price),
        currency: String(r.currency || 'THB').trim().toUpperCase(),
        incoming: parseDate(r.incoming), status: String(r.status ?? '').trim(),
      };
      if (po.status && CANCELLED.test(po.status)) { excluded.push({ ...po, reason: `Status: ${po.status}` }); continue; }
      if (!(po.qtyRaw > 0) || !(po.priceRaw >= 0) || !po.incoming) { excluded.push({ ...po, reason: 'Qty, price or incoming date missing' }); continue; }
      (posBy[m] = posBy[m] || []).push(po);
    }

    const carryBy = {};
    for (const c of input.carryIn || []) {
      const m = key(c.material);
      if (m && c.qty > 0 && isFinite(c.price)) (carryBy[m] = carryBy[m] || []).push({ qty: c.qty, price: c.price, source: c.source || 'carried' });
    }

    // POs for materials that are not planned
    for (const m of Object.keys(posBy)) {
      if (!planBy[m]) {
        for (const po of posBy[m]) excluded.push({ ...po, reason: 'Material not in this month\'s plan' });
        alert('info', 'PO not in plan', m, `${posBy[m].length} PO line(s) for a material that is not planned this month.`);
      }
    }

    const rows = [];
    const supplierPPV = {};
    const overbuy = [];
    const carryOut = [];
    const EPS = 1e-9;

    for (const m of Object.keys(planBy).sort()) {
      const std = stdBy[m];
      const row = { material: m, desc: descBy[m] || '', flags: [] };
      rows.push(row);
      if (!std) {
        row.flags.push('No standard cost');
        alert('error', 'No standard cost', m, 'No standard cost effective on or before the month end. Material left out of totals.');
      }
      const baseUom = std ? std.uom : planBy[m][0].uom;
      row.uom = baseUom;
      if (std && !(isFinite(std.price))) {
        row.flags.push('Std cost currency');
        alert('error', 'Std cost currency', m, std.ctx.fxMissing ? 'Standard cost is in USD but no exchange rate is set.' : `Unsupported currency ${std.ctx.badCurrency}.`);
      }
      const stdPrice = std && isFinite(std.price) ? std.price : NaN;
      row.std = stdPrice;

      const toBase = (q, u, what) => {
        const f = conv(m, u, baseUom);
        if (f === null) {
          row.flags.push('UoM missing');
          alert('error', 'UoM conversion missing', m, `No conversion from "${u}" to "${baseUom}" (${what}).`);
          return NaN;
        }
        return q * f;
      };

      // plan lines (sorted by use date)
      const lines = planBy[m]
        .map(l => ({ ...l, base: toBase(l.qty, l.uom, 'plan') }))
        .filter(l => isFinite(l.base))
        .sort((a, b) => (a.useFrom < b.useFrom ? -1 : a.useFrom > b.useFrom ? 1 : 0));
      lines.forEach(l => { l.lo = addMonths(l.useFrom, -2); l.hi = addDays(l.useTo, -1); });
      row.planned = lines.reduce((s, l) => s + l.base, 0);
      row.useFrom = lines.length ? lines[0].useFrom : '';
      row.useTo = lines.length ? lines.reduce((a, l) => (l.useTo > a ? l.useTo : a), lines[0].useTo) : '';

      // stock
      const stockQty = (stockBy[m] || []).reduce((s, x) => s + (toBase(x.qty, x.uom, 'stock') || 0), 0);
      row.openingStock = stockQty;
      let carried = (carryBy[m] || []).map(c => ({ ...c }));
      const carriedQty = carried.reduce((s, c) => s + c.qty, 0);
      if (carriedQty > stockQty + EPS) {
        alert('warn', 'Carry-over above stock', m, `Carried over-buy (${fmtQ(carriedQty)}) is more than the uploaded stock (${fmtQ(stockQty)}). Carried qty capped to stock.`);
        let cap = stockQty;
        carried = carried.map(c => { const q = Math.min(c.qty, cap); cap -= q; return { ...c, qty: q }; }).filter(c => c.qty > EPS);
      }
      let stdStock = Math.max(0, stockQty - carried.reduce((s, c) => s + c.qty, 0));

      // POs
      const pos = (posBy[m] || []).map(po => {
        const ctx = {};
        const f = conv(m, po.uom, baseUom);
        if (f === null) {
          row.flags.push('UoM missing');
          alert('error', 'UoM conversion missing', m, `PO ${po.poNo}: no conversion from "${po.uom}" to "${baseUom}".`);
          return null;
        }
        const thb = toTHB(po.priceRaw, po.currency, ctx);
        if (!isFinite(thb)) {
          alert('error', ctx.fxMissing ? 'Exchange rate missing' : 'Unsupported currency', m, `PO ${po.poNo}: ${ctx.fxMissing ? 'USD price but no USD→THB rate set.' : 'currency ' + ctx.badCurrency + ' not supported.'}`);
          return null;
        }
        return { ...po, qty: po.qtyRaw * f, price: thb / f, remaining: po.qtyRaw * f, used: 0, eligible: false };
      }).filter(Boolean).sort((a, b) => (a.incoming < b.incoming ? -1 : a.incoming > b.incoming ? 1 : 0));

      // allocate
      let carryUsed = 0, carryCost = 0, stockUsed = 0, poUsed = 0, poCost = 0, open = 0;
      for (const l of lines) {
        let need = l.base;
        for (const c of carried) {
          if (need <= EPS) break;
          const q = Math.min(need, c.qty);
          if (q <= 0) continue;
          c.qty -= q; need -= q; carryUsed += q; carryCost += q * c.price;
          if (isFinite(stdPrice)) addSupp('Carried over-buy', q, q * (c.price - stdPrice));
        }
        if (need > EPS && stdStock > EPS) {
          const q = Math.min(need, stdStock);
          stdStock -= q; need -= q; stockUsed += q;
        }
        for (const po of pos) {
          if (po.incoming < l.lo || po.incoming > l.hi) continue;
          po.eligible = true;
          if (need <= EPS) continue;
          if (po.remaining <= EPS) continue;
          const q = Math.min(need, po.remaining);
          po.remaining -= q; po.used += q; need -= q; poUsed += q; poCost += q * po.price;
          if (isFinite(stdPrice)) addSupp(po.supplier, q, q * (po.price - stdPrice));
        }
        open += Math.max(0, need);
      }
      function addSupp(name, q, v) {
        const s = supplierPPV[name] = supplierPPV[name] || { supplier: name, qty: 0, ppv: 0 };
        s.qty += q; s.ppv += v;
      }

      // excess / outside window
      let obQty = 0, obVal = 0;
      for (const po of pos) {
        if (!po.eligible) {
          excluded.push({ ...po, qty: po.qty, reason: 'Incoming date outside the use window' });
          continue;
        }
        if (po.remaining > EPS) {
          obQty += po.remaining; obVal += po.remaining * po.price;
          overbuy.push({ material: m, desc: row.desc, poNo: po.poNo, poLine: po.poLine, supplier: po.supplier, incoming: po.incoming, qty: po.remaining, uom: baseUom, price: po.price, value: po.remaining * po.price });
          carryOut.push({ material: m, qty: po.remaining, price: po.price, source: `PO ${po.poNo}` });
        }
      }
      for (const c of carried) if (c.qty > EPS) carryOut.push({ material: m, qty: c.qty, price: c.price, source: c.source });

      const eligiblePOs = pos.filter(p => p.eligible);
      row.poQty = eligiblePOs.reduce((s, p) => s + p.qty, 0);
      row.poCount = eligiblePOs.length;
      row.suppliers = [...new Set(eligiblePOs.filter(p => p.used > EPS).map(p => p.supplier))];
      row.stockUsed = stockUsed + carryUsed;
      row.carryUsed = carryUsed;
      row.poUsed = poUsed;
      row.open = open;
      row.avgPO = poUsed > EPS ? poCost / poUsed : NaN;
      row.overbuyQty = obQty;
      row.overbuyValue = obVal;
      if (isFinite(stdPrice)) {
        row.plannedStd = row.planned * stdPrice;
        row.ppvPO = poUsed > EPS ? poCost - poUsed * stdPrice : 0;
        row.ppvCarry = carryUsed > EPS ? carryCost - carryUsed * stdPrice : 0;
        row.ppv = row.ppvPO + row.ppvCarry;
        row.ppvPct = row.plannedStd > 0 ? row.ppv / row.plannedStd : 0;
        row.priceDiffPct = isFinite(row.avgPO) && stdPrice > 0 ? (row.avgPO - stdPrice) / stdPrice : NaN;
        row.projected = row.plannedStd + row.ppv;
        if (isFinite(row.priceDiffPct) && Math.abs(row.priceDiffPct) * 100 > threshold) {
          alert(row.priceDiffPct > 0 ? 'error' : 'info', row.priceDiffPct > 0 ? 'Price above standard' : 'Price below standard', m,
            `Avg PO price ${fmtP(row.avgPO)} vs std ${fmtP(stdPrice)} (${row.priceDiffPct > 0 ? '+' : ''}${(row.priceDiffPct * 100).toFixed(1)}%), threshold ±${threshold}%.`);
        }
      } else {
        row.plannedStd = NaN; row.ppv = NaN; row.ppvPct = NaN; row.priceDiffPct = NaN; row.projected = NaN;
      }
      if (open > EPS && poUsed <= EPS) alert('warn', 'No PO yet', m, `${fmtQ(open)} ${baseUom} planned with no PO covering it (valued at standard).`);
      else if (open > EPS) alert('info', 'Partly open', m, `${fmtQ(open)} ${baseUom} not yet covered by stock or PO (valued at standard).`);
      if (obQty > EPS) alert('warn', 'Over-buy', m, `${fmtQ(obQty)} ${baseUom} bought above the net requirement; carried to next month.`);
      if (stockUsed + carryUsed >= row.planned - EPS && row.poQty > EPS) alert('warn', 'Stock covers plan', m, 'Stock covers the whole plan, but POs exist in the window.');
      row.flags = [...new Set(row.flags)];
    }

    // totals (only rows with a valid std price)
    const ok = rows.filter(r => isFinite(r.ppv));
    const sum = (arr, f) => arr.reduce((s, r) => s + (f(r) || 0), 0);
    const totals = {
      materials: rows.length,
      valued: ok.length,
      plannedStd: sum(ok, r => r.plannedStd),
      ppv: sum(ok, r => r.ppv),
      ppvPO: sum(ok, r => r.ppvPO),
      ppvCarry: sum(ok, r => r.ppvCarry),
      stockValue: sum(ok, r => r.stockUsed * r.std),
      poValue: sum(ok, r => r.poUsed * r.std),
      openValue: sum(ok, r => r.open * r.std),
      overbuyValue: sum(rows, r => r.overbuyValue),
      overbuyLines: overbuy.length,
      excludedLines: excluded.length,
      unfavorable: sum(ok, r => Math.max(0, r.ppv)),
      favorable: sum(ok, r => Math.min(0, r.ppv)),
    };
    totals.projected = totals.plannedStd + totals.ppv;
    totals.ppvPct = totals.plannedStd > 0 ? totals.ppv / totals.plannedStd : 0;

    const order = { error: 0, warn: 1, info: 2 };
    alerts.sort((a, b) => order[a.level] - order[b.level] || a.material.localeCompare(b.material));

    return {
      month, fx, threshold, rows, totals, alerts, overbuy, carryOut, excluded,
      suppliers: Object.values(supplierPPV).sort((a, b) => b.ppv - a.ppv),
    };
  }

  function fmtQ(n) { return Number(n).toLocaleString('en-US', { maximumFractionDigits: 3 }); }
  function fmtP(n) { return Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }

  const api = { compute, mapRows, parseDate, addDays, addMonths, monthRange, prevMonth, SCHEMAS, num };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RMPV = api;
})(typeof window !== 'undefined' ? window : globalThis);
