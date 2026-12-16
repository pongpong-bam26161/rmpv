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
