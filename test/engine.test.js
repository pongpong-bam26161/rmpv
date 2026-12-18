const assert = require('assert');
const E = require('../engine.js');
const { SAMPLE } = require('../sample.js');
const m = k => { const r = E.mapRows(k, SAMPLE[k]); assert.deepStrictEqual(r.missing, [], k + ' missing ' + r.missing); return r.rows; };
const res = E.compute({ month: SAMPLE.month, fx: SAMPLE.fx, threshold: 5, plan: m('plan'), pos: m('pos'), stock: m('stock'), std: m('std'), uom: m('uom'), carryIn: [] });
const by = Object.fromEntries(res.rows.map(r => [r.material, r]));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} != ${b}`);
// RM-1001: stock 3000, PO 6000@43.8 + 4000@44.5 (window1: 3000 used, 1000 left) -> line2 1000@44.5 + 9000@43.2; overbuy 3000@43.2
const r1 = by['RM-1001'];
near(r1.stockUsed, 3000, 'r1 stock'); near(r1.poUsed, 19000, 'r1 po'); near(r1.open, 0, 'r1 open');
near(r1.ppv, 6000*1.8 + 4000*2.5 + 9000*1.2, 'r1 ppv'); near(r1.overbuyQty, 3000, 'r1 ob');
// RM-1002 std uses latest (46): stock 1500, PO 6500 of 7000 @44.1 -> ppv -1.9*6500, ob 500
const r2 = by['RM-1002']; near(r2.std, 46, 'r2 std'); near(r2.ppv, -1.9*6500, 'r2 ppv'); near(r2.overbuyQty, 500, 'r2 ob');
// RM-2001 ton: stock 6, PO 30 ton @29400, Jan PO excluded; open 4
const r3 = by['RM-2001']; near(r3.poUsed, 30, 'r3 po'); near(r3.avgPO, 29400, 'r3 price'); near(r3.open, 4, 'r3 open'); near(r3.ppv, 900*30, 'r3 ppv');
assert.ok(res.excluded.some(x => x.poNo === 'PO-2612-011' && /outside/.test(x.reason)));
assert.ok(res.excluded.some(x => x.poNo === 'PO-2611-041' && /Cancel/.test(x.reason)));
// RM-3001 per 1000: std 12.5
near(by['RM-3001'].std, 12.5, 'r4 std'); near(by['RM-3001'].ppv, 0.4*45000, 'r4 ppv');
// RM-4001 USD: 12.2*34 = 414.8, stock 50, need 550, PO 400 -> open 150
const r5 = by['RM-4001']; near(r5.avgPO, 414.8, 'r5 price'); near(r5.ppv, 34.8*400, 'r5 ppv'); near(r5.open, 150, 'r5 open');
near(by['RM-6001'].ppv, 0, 'r6 ppv'); near(by['RM-6001'].open, 700, 'r6 open');
near(res.totals.ppv, res.rows.reduce((s, r) => s + r.ppv, 0), 'total');
// carry-over: next month uses over-buy first at its price
const res2 = E.compute({ month: '2027-01', fx: 34, threshold: 5,
  plan: [{ material: 'RM-1001', qty: 5000, uom: 'kg', useFrom: '2027-01-01', useTo: '2027-01-31' }],
  pos: [], stock: [{ material: 'RM-1001', qty: 4000, uom: 'kg' }], std: m('std'), uom: [], carryIn: res.carryOut });
const c = res2.rows[0];
near(c.carryUsed, 3000, 'carry used'); near(c.stockUsed, 4000, 'stock total'); near(c.open, 1000, 'open');
near(c.ppv, 3000 * 1.2, 'carry ppv');
// carry capped to stock
const res3 = E.compute({ month: '2027-01', plan: [{ material: 'RM-1001', qty: 5000, uom: 'kg', useFrom: '2027-01-01', useTo: '2027-01-31' }],
  pos: [], stock: [{ material: 'RM-1001', qty: 1000, uom: 'kg' }], std: m('std'), uom: [], carryIn: res.carryOut });
near(res3.rows[0].carryUsed, 1000, 'cap'); assert.ok(res3.alerts.some(a => a.type === 'Carry-over above stock'));
// dates
assert.strictEqual(E.parseDate('31/12/2026'), '2026-12-31');
assert.strictEqual(E.parseDate(46387), '2026-12-31');
assert.strictEqual(E.addMonths('2026-12-31', -2), '2026-10-31');
assert.strictEqual(E.addMonths('2026-04-30', -2), '2026-02-28');
console.log('All tests passed. Total PPV', res.totals.ppv.toFixed(2), 'pct', (res.totals.ppvPct*100).toFixed(2));
console.log(res.alerts.map(a => a.level + ' ' + a.type + ' ' + a.material).join('\n'));

// ---------- tire cost per kg (2-step: composition x price, then volume mix) ----------
{
  const t = res.tire; // computed above with no comp -> null
  assert.strictEqual(t, null);
  const comp = m('comp');
  const r = E.compute({ month: SAMPLE.month, fx: SAMPLE.fx, plan: m('plan'), pos: m('pos'), stock: m('stock'), std: m('std'), uom: m('uom'), carryIn: [], comp, mix: SAMPLE.mix });
  const T = r.tire, rowBy = Object.fromEntries(r.rows.map(x => [x.material, x]));
  // STR std per kg = sum(comp_STR x std)  (RM-2001 std is per ton -> flagged, still counted per its unit)
  const stdOf = { 'RM-1001': 42, 'RM-1002': 46, 'RM-4001': 380, 'RM-6001': 160 };
  const actOf = k => Number.isFinite(rowBy[k].avgPO) ? rowBy[k].avgPO : stdOf[k];
  const rowsC = SAMPLE.comp;
  const sum = (col, f) => rowsC.reduce((a, x) => a + x[col] * f(x['Material code']), 0);
  near(T.types[0].std, sum('STR %', k => stdOf[k]), 'tire STR std');
  near(T.types[1].act, sum('RADIAL %', actOf), 'tire RADIAL act');
  near(T.weighted.std, 0.40 * T.types[0].std + 0.37 * T.types[1].std + 0.23 * T.types[2].std, 'tire weighted');
  // a std cost per ton is flagged when used in the composition
  const r4 = E.compute({ month: SAMPLE.month, plan: [], pos: [], stock: [], std: m('std'), uom: [], comp: [{ material: 'RM-2001', str: 1, radial: 1, bias: 1 }], mix: SAMPLE.mix });
  assert.ok(r4.alerts.some(a => a.type === 'Std cost not per kg' && a.material === 'RM-2001'));
  // percent input (26) and fraction input (0.26) give the same result
  const pctComp = comp.map(x => ({ ...x, str: x.str * 100, radial: x.radial * 100, bias: x.bias * 100 }));
  const r2 = E.compute({ month: SAMPLE.month, fx: 34, plan: [], pos: [], stock: [], std: m('std'), uom: [], comp: pctComp, mix: { STR: 0.4, RADIAL: 0.37, BIAS: 0.23 } });
  near(r2.tire.weighted.std, T.weighted.std, 'pct vs fraction');
  // mix not adding to 100 -> warning
  const r3 = E.compute({ month: SAMPLE.month, plan: [], pos: [], stock: [], std: m('std'), uom: [], comp, mix: { STR: 50, RADIAL: 37, BIAS: 23 } });
  assert.ok(r3.alerts.some(a => a.type === 'Volume mix'));
  // VTR workbook parsing on a small synthetic layout
  const sheets = {
    'Cost Monitor': [['', 'VOLUME MIX'], ['STR', 0.4], ['RADIAL', 0.37], ['BIAS', 0.23]],
    'Price Input': [['note'], ['Material', 'Oct-26', 'Nov-26', 'Dec-26'], ['  ★  KEY MATERIALS'], ['STR-20', 78.5, 81, ''], ['BR01', 75.7, 72, ''], ['  ◎  MINOR'], ['RD (TMQ)', 89.1, 2.8, 77.864]],
    'Composition': [['TIRE COMPOSITION'], ['Material', 'STR (%)', 'RADIAL (%)', 'BIAS (%)'], ['  ★  KEY'], ['STR-20', 0.26, 0.167, 0.403], ['BR01', 0.083, 0.049, 0.058], ['RD (TMQ)', 0.002, 0.002, 0.005], ['Grand Total', 1, 1, 1]],
  };
  assert.ok(E.isVTRWorkbook(sheets));
  const v = E.parseVTR(sheets);
  assert.strictEqual(v.defaultMonth, '2026-11'); // last month with every key material filled
  assert.deepStrictEqual(v.keyMaterials, ['STR-20', 'BR01']);
  assert.strictEqual(v.comp.length, 3); // Grand Total skipped
  assert.deepStrictEqual(v.mix, { STR: 0.4, RADIAL: 0.37, BIAS: 0.23 });
  const vs = E.vtrStd(v, '2026-11');
  assert.strictEqual(vs.rows.length, 3); assert.strictEqual(vs.rows[0].eff, '2026-11-01');
  assert.deepStrictEqual(vs.suspicious.map(x => x.material), ['RD (TMQ)']);
  assert.strictEqual(E.headerMonth('Nov-26'), '2026-11');
  console.log('Tire tests passed. Sample weighted std/kg', T.weighted.std.toFixed(2), 'act', T.weighted.act.toFixed(2));
}

// ---------- USD conversion on VTR import ----------
{
  const sheets = {
    'Price Input': [['Material', 'Oct-26', 'Nov-26'], ['  ★  KEY'], ['STR-20', 78.5, 81], ['  ◎  MINOR'], ['RD (TMQ)', 89.1, 2.8], ['NS (TBBS)', 154.76, 4.84]],
    'Composition': [['Material', 'STR (%)', 'RADIAL (%)', 'BIAS (%)'], ['STR-20', 0.26, 0.167, 0.403], ['RD (TMQ)', 0.002, 0.002, 0.005]],
  };
  const v = E.parseVTR(sheets);
  const plain = E.vtrStd(v, '2026-11');
  assert.ok(plain.suspicious.every(x => x.usdLike));
  const c = E.vtrStd(v, '2026-11', { rate: 33.5, add: 2, materials: ['RD (TMQ)'] });
  const rd = c.rows.find(x => x.material === 'RD (TMQ)'), ns = c.rows.find(x => x.material === 'NS (TBBS)');
  near(rd.price, 2.8 * 33.5 + 2, 'RD converted'); near(ns.price, 4.84, 'NS not ticked, unchanged');
  assert.strictEqual(c.converted.length, 1); assert.ok(/USD 2.8 x 33.5 \+ 2/.test(rd.note));
  near(c.rows.find(x => x.material === 'STR-20').price, 81, 'STR-20 unchanged');
  console.log('USD conversion tests passed');
}
