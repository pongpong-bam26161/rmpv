// Sample data (made up) used by "Try sample data" and by the downloadable template.
(function (root) {
  'use strict';
  const HEADERS = {
    plan: ['Material code', 'Description', 'Planned qty', 'UoM', 'Use from date', 'Use to date'],
    pos: ['PO no', 'PO line', 'Material code', 'Supplier', 'PO qty', 'UoM', 'Unit price', 'Currency', 'Incoming date', 'Status'],
    std: ['Material code', 'Std price', 'Price per', 'UoM', 'Currency', 'Effective from date'],
    stock: ['Material code', 'Stock qty', 'UoM', 'Stock date'],
    uom: ['Material code (blank = all)', 'From UoM', 'To UoM', 'Factor'],
    comp: ['Material code', 'STR %', 'RADIAL %', 'BIAS %'],
  };
  const T = (kind, arr) => arr.map(a => Object.fromEntries(HEADERS[kind].map((h, i) => [h, a[i] ?? ''])));

  const SAMPLE = {
    month: '2026-12',
    fx: 34.0,
    threshold: 5,
    plan: T('plan', [
      ['RM-1001', 'PP resin', 12000, 'kg', '2026-12-01', '2026-12-15'],
      ['RM-1001', 'PP resin', 10000, 'kg', '2026-12-16', '2026-12-31'],
      ['RM-1002', 'HDPE resin', 8000, 'kg', '2026-12-01', '2026-12-31'],
      ['RM-2001', 'Steel coil', 40, 'ton', '2026-12-01', '2026-12-31'],
      ['RM-3001', 'Carton box', 60000, 'pcs', '2026-12-01', '2026-12-31'],
      ['RM-4001', 'Pigment blue', 600, 'kg', '2026-12-05', '2026-12-31'],
      ['RM-5001', 'Label roll', 300, 'roll', '2026-12-01', '2026-12-31'],
      ['RM-6001', 'Adhesive', 900, 'kg', '2026-12-10', '2026-12-31'],
    ]),
    pos: T('pos', [
      ['PO-2611-001', 10, 'RM-1001', 'Siam Polymer', 6000, 'kg', 43.8, 'THB', '2026-11-25', 'Confirmed'],
      ['PO-2611-014', 10, 'RM-1001', 'Eastern Resin', 4000, 'kg', 44.5, 'THB', '2026-12-08', 'Confirmed'],
      ['PO-2612-003', 10, 'RM-1001', 'Siam Polymer', 12000, 'kg', 43.2, 'THB', '2026-12-18', 'Confirmed'],
      ['PO-2611-020', 10, 'RM-1002', 'Eastern Resin', 7000, 'kg', 44.1, 'THB', '2026-11-28', 'Confirmed'],
      ['PO-2611-008', 10, 'RM-2001', 'Thai Steel Works', 30000, 'kg', 29.4, 'THB', '2026-11-20', 'Confirmed'],
      ['PO-2612-011', 10, 'RM-2001', 'Thai Steel Works', 10000, 'kg', 30.1, 'THB', '2027-01-05', 'Confirmed'],
      ['PO-2611-031', 10, 'RM-3001', 'Bangkok Pack', 45000, 'pcs', 12.9, 'THB', '2026-11-29', 'Confirmed'],
      ['PO-2611-040', 10, 'RM-4001', 'ColorTech Asia', 400, 'kg', 12.2, 'USD', '2026-11-18', 'Confirmed'],
      ['PO-2611-041', 10, 'RM-4001', 'ColorTech Asia', 100, 'kg', 11.0, 'USD', '2026-12-01', 'Cancelled'],
      ['PO-2611-052', 10, 'RM-5001', 'LabelPro', 150, 'roll', 248, 'THB', '2026-11-30', 'Confirmed'],
    ]),
    std: T('std', [
      ['RM-1001', 42.0, 1, 'kg', 'THB', '2026-01-01'],
      ['RM-1002', 45.0, 1, 'kg', 'THB', '2026-01-01'],
      ['RM-1002', 46.0, 1, 'kg', 'THB', '2026-12-01'],
      ['RM-2001', 28500, 1, 'ton', 'THB', '2026-01-01'],
      ['RM-3001', 12500, 1000, 'pcs', 'THB', '2026-01-01'],
      ['RM-4001', 380, 1, 'kg', 'THB', '2026-01-01'],
      ['RM-5001', 250, 1, 'roll', 'THB', '2026-01-01'],
      ['RM-6001', 160, 1, 'kg', 'THB', '2026-01-01'],
    ]),
    stock: T('stock', [
      ['RM-1001', 3000, 'kg', '2026-12-01'],
      ['RM-1002', 1500, 'kg', '2026-12-01'],
      ['RM-2001', 6, 'ton', '2026-12-01'],
      ['RM-3001', 15000, 'pcs', '2026-12-01'],
      ['RM-4001', 50, 'kg', '2026-12-01'],
      ['RM-5001', 120, 'roll', '2026-12-01'],
      ['RM-6001', 200, 'kg', '2026-12-01'],
    ]),
    uom: T('uom', [
      ['', 'kg', 'ton', 0.001],
      ['', 'g', 'kg', 0.001],
    ]),
    // share of each material in 1 kg of tire, by tire type (made up)
    comp: T('comp', [
      ['RM-1001', 0.55, 0.40, 0.55],
      ['RM-1002', 0.25, 0.40, 0.20],
      ['RM-4001', 0.02, 0.02, 0.03],
      ['RM-6001', 0.18, 0.18, 0.22],
    ]),
    mix: { STR: 40, RADIAL: 37, BIAS: 23 },
  };

  const api = { SAMPLE, HEADERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RMPV_SAMPLE = api;
})(typeof window !== 'undefined' ? window : globalThis);
