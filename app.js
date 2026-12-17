// Raw material PPV: user interface.
{
  'use strict';
  const E = window.RMPV;
  const { SAMPLE, HEADERS } = window.RMPV_SAMPLE;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- formatting ----------
  const nf = (d0, d1) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d0, maximumFractionDigits: d1 });
  const F0 = nf(0, 0), F2 = nf(2, 2), FQ = nf(0, 3), FP = nf(2, 4), F1 = nf(1, 1);
  const ok = n => typeof n === 'number' && isFinite(n);
  const baht = n => ok(n) ? (n < 0 ? '−฿' : '฿') + F0.format(Math.abs(n)) : '–';
  const sBaht = n => ok(n) ? (n > 0.5 ? '+฿' : n < -0.5 ? '−฿' : '฿') + F0.format(Math.abs(n)) : '–';
  const compact = n => {
    if (!ok(n)) return '–';
    const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (a >= 1e9) return s + '฿' + F2.format(a / 1e9) + 'B';
    if (a >= 1e6) return s + '฿' + F2.format(a / 1e6) + 'M';
    return s + '฿' + F0.format(a);
  };
  const sCompact = n => ok(n) ? (n > 0.5 ? '+' : '') + compact(n) : '–';
  const pct = n => ok(n) ? (n > 0 ? '+' : n < 0 ? '−' : '') + F2.format(Math.abs(n * 100)) + '%' : '–';
  const qty = n => ok(n) ? FQ.format(n) : '–';
  const price = n => ok(n) ? FP.format(n) : '–';
  const cls = n => ok(n) ? (n > 0.5 ? 'unf' : n < -0.5 ? 'fav' : '') : '';
  const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' }); };
  const monthShort = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleString('en-US', { month: 'short' }) + ' ' + String(y).slice(2); };
  const todayMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

  const KINDS = {
    plan: { title: 'A. Material plan', scope: 'This month', desc: 'Planned qty and the dates each material will be used.' },
    pos: { title: 'B. Confirmed POs', scope: 'This month', desc: 'PO lines with price, currency and incoming date. Cancelled or draft lines are skipped.' },
    stock: { title: 'D. Opening stock', scope: 'This month', desc: 'On-hand qty at the start of the month. Used before POs, at standard price.' },
    std: { title: 'C. Standard cost', scope: 'All months', desc: 'Upload only when it changes. New rows are added; the latest effective date on or before the month end is used.' },
    uom: { title: 'F. UoM conversion', scope: 'All months', desc: '1 From UoM = Factor × To UoM. Leave material blank to apply to all.' },
  };
  const MONTH_KINDS = ['plan', 'pos', 'stock'];
  const DATE_FIELDS = { plan: ['useFrom', 'useTo'], pos: ['incoming'], std: ['eff'], stock: ['date'], uom: [] };

  // ---------- state ----------
  const S = {
    store: null, user: null, month: '', fx: '', threshold: 5,
    plan: [], pos: [], stock: [], files: {}, std: [], uom: [], masterFiles: {},
    carryIn: [], prevExists: false, result: null, sample: false, history: [], alertFilter: 'all',
    status: {}, saveTimer: null,
  };

  // ---------- small UI helpers ----------
  let toastTimer;
  function toast(msg, ms = 3200) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  function setSync(text, level = '') {
    $('syncText').textContent = text;
    $('sync').className = 'sync ' + level;
  }
  function savedLabel() { return S.store && S.store.mode === 'cloud' ? 'Synced' : 'Saved on this device'; }
  function confirmBox(title, body, yes = 'OK') {
    const d = $('dlg');
    $('dlgT').textContent = title; $('dlgB').textContent = body; $('dlgYes').textContent = yes;
    if (!d.showModal) return Promise.resolve(window.confirm(title + '\n' + body));
    return new Promise(res => {
      const done = v => { d.close(); $('dlgYes').onclick = $('dlgNo').onclick = null; res(v); };
      $('dlgYes').onclick = () => done(true); $('dlgNo').onclick = () => done(false);
      d.showModal();
    });
  }

  // ---------- routing ----------
  const VIEWS = ['dashboard', 'inputs', 'history'];
  function route() {
    if (!S.store) return;
    let v = location.hash.replace('#', '');
    if (!VIEWS.includes(v)) v = 'dashboard';
    $('v-signin').hidden = true;
    VIEWS.forEach(x => {
      $('v-' + x).hidden = x !== v;
      const a = $('nav-' + x);
      if (x === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    render();
  }
  window.addEventListener('hashchange', route);

  // ---------- data loading ----------
  async function loadMaster() {
    const [std, uom] = await Promise.all([S.store.getMaster('std'), S.store.getMaster('uom')]);
    S.std = std?.rows || []; S.uom = uom?.rows || [];
    S.masterFiles = { std: std?.file || '', uom: uom?.file || '' };
  }
  async function loadMonth(m) {
    S.month = m; setMonthUI(m);
    try { localStorage.setItem('rmpv:lastMonth', m); } catch {}
    setSync('Loading…');
    try {
      const [doc, prev] = await Promise.all([S.store.getMonth(m), S.store.getMonth(E.prevMonth(m))]);
      S.plan = doc?.plan || []; S.pos = doc?.pos || []; S.stock = doc?.stock || [];
      S.files = doc?.files || {};
      S.fx = doc?.fx ?? prev?.fx ?? '';
      S.threshold = doc?.threshold ?? prev?.threshold ?? 5;
      S.carryIn = prev?.carryOut || [];
      S.prevExists = !!prev;
      S.status = {};
      setSync(savedLabel());
      recompute();
      // carry-over or standard cost may have changed since this month was saved: refresh its saved summary
      const fresh = S.result ? S.result.totals.ppv : null;
      if (doc && !S.sample && (doc.summary?.ppv ?? null) !== fresh) scheduleSave();
      return;
    } catch (e) {
      setSync('Could not load', 'err'); toast('Could not load ' + monthName(m) + ': ' + e.message, 6000);
    }
    recompute();
  }
  async function loadHistory() {
    try { S.history = (await S.store.listMonths()).filter(d => d.summary); } catch { S.history = []; }
  }

  function recompute() {
    S.result = S.plan.length ? E.compute({
      month: S.month, fx: S.fx, threshold: S.threshold, plan: S.plan, pos: S.pos, stock: S.stock,
      std: S.std, uom: S.uom, carryIn: S.carryIn,
    }) : null;
    render();
  }

  // ---------- saving ----------
  function scheduleSave() {
    if (S.sample) return;
    clearTimeout(S.saveTimer);
    setSync('Saving…', 'warn');
    S.saveTimer = setTimeout(() => { S.saveTimer = null; saveMonth(); }, 500);
  }
  async function saveMonth() {
    const m = S.month;
    const hasData = S.plan.length || S.pos.length || S.stock.length;
    const r = S.result;
    const doc = {
      month: m, fx: S.fx === '' ? null : Number(S.fx), threshold: Number(S.threshold),
      plan: S.plan, pos: S.pos, stock: S.stock, files: S.files,
      summary: r ? {
        plannedStd: r.totals.plannedStd, ppv: r.totals.ppv, ppvPct: r.totals.ppvPct, projected: r.totals.projected,
        overbuyValue: r.totals.overbuyValue, materials: r.totals.materials, errors: r.alerts.filter(a => a.level === 'error').length,
      } : null,
      carryOut: r ? r.carryOut : [],
      savedAt: new Date().toISOString(),
    };
    try {
      if (hasData) await S.store.setMonth(m, doc);
      else await S.store.deleteMonth(m);
      const i = S.history.findIndex(h => h.month === m);
      if (doc.summary && hasData) { if (i >= 0) S.history[i] = doc; else S.history.push(doc); }
      else if (i >= 0) S.history.splice(i, 1);
      S.history.sort((a, b) => (a.month < b.month ? -1 : 1));
      setSync(savedLabel());
      if (!$('v-history').hidden) renderHistory();
    } catch (e) {
      setSync('Not saved', 'err'); toast('Save failed: ' + e.message, 6000);
    }
  }
  async function saveMaster(kind) {
    if (S.sample) return;
    setSync('Saving…', 'warn');
    try { await S.store.setMaster(kind, { rows: S[kind], file: S.masterFiles[kind] || '', savedAt: new Date().toISOString() }); setSync(savedLabel()); }
    catch (e) { setSync('Not saved', 'err'); toast('Save failed: ' + e.message, 6000); }
    scheduleSave(); // month summary depends on master data
  }

  // ---------- file reading ----------
  async function readFile(file) {
    if (!window.XLSX) throw new Error('The Excel reader did not load. Check your connection and reload.');
    const isCsv = /\.(csv|txt)$/i.test(file.name);
    const wb = isCsv
      ? XLSX.read(await file.text(), { type: 'string', raw: true })
      : XLSX.read(await file.arrayBuffer(), { type: 'array' });
    return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '', raw: true }) }));
  }
  function prepare(kind, raw) {
    const r = E.mapRows(kind, raw);
    for (const row of r.rows) {
      for (const f of DATE_FIELDS[kind]) { const d = E.parseDate(row[f]); row[f] = d || String(row[f] ?? ''); }
      for (const k of Object.keys(row)) if (typeof row[k] === 'string') row[k] = row[k].trim();
    }
    return r;
  }
  function kindFromSheet(name, raw) {
    const n = name.toLowerCase().replace(/[^a-z]/g, '');
    if (/plan|mrp/.test(n)) return 'plan';
    if (/^pos?$|^po|purchase/.test(n)) return 'pos';
    if (/std|standard/.test(n)) return 'std';
    if (/stock|inventory|onhand/.test(n)) return 'stock';
    if (/uom|conversion|unit/.test(n)) return 'uom';
    // guess from headers: best fully-mapped schema
    let best = null, score = 0;
    for (const k of Object.keys(KINDS)) {
      const r = E.mapRows(k, raw.slice(0, 3));
      if (r.missing.length) continue;
      const s = E.SCHEMAS[k].fields.length;
      if (s > score) { best = k; score = s; }
    }
    return best;
  }
  async function exitSampleIfNeeded() {
    if (!S.sample) return;
    S.sample = false; $('sampleBar').hidden = true;
    await loadMaster(); await loadMonth(S.month);
  }
  async function uploadTo(kind, file) {
    try {
      await exitSampleIfNeeded();
      const sheets = await readFile(file);
      let sheet = sheets.find(s => kindFromSheet(s.name, s.rows) === kind) || sheets.find(s => s.rows.length) || sheets[0];
      apply(kind, sheet ? sheet.rows : [], file.name);
    } catch (e) { toast('Could not read ' + file.name + ': ' + e.message, 6000); }
  }
  async function uploadWorkbook(file) {
    try {
      await exitSampleIfNeeded();
      const sheets = await readFile(file);
      const done = [];
      for (const s of sheets) {
        if (!s.rows.length) continue;
        const k = kindFromSheet(s.name, s.rows);
        if (k && apply(k, s.rows, file.name + ' › ' + s.name, true)) done.push(KINDS[k].title.slice(3));
      }
      toast(done.length ? 'Loaded: ' + done.join(', ') : 'No sheet matched the template. Use sheet names Plan, POs, StdCost, Stock, UoM.', 5000);
    } catch (e) { toast('Could not read ' + file.name + ': ' + e.message, 6000); }
  }
  function apply(kind, raw, fileName, quiet) {
    const r = prepare(kind, raw);
    if (r.missing.length) {
      const labels = r.missing.map(f => HEADERS[kind][E.SCHEMAS[kind].fields.findIndex(x => x[0] === f)]);
      S.status[kind] = { bad: true, text: `Not loaded. Missing column${labels.length > 1 ? 's' : ''}: ${labels.join(', ')}` };
      if (!quiet) toast(KINDS[kind].title.slice(3) + ': missing ' + labels.join(', '), 6000);
      render(); return false;
    }
    if (!r.rows.length) { S.status[kind] = { bad: true, text: 'Not loaded. The sheet has no data rows.' }; render(); return false; }
    if (kind === 'std' || kind === 'uom') {
      const keyOf = kind === 'std' ? x => `${String(x.material).toUpperCase()}|${x.eff}` : x => `${String(x.material).toUpperCase()}|${String(x.from).toLowerCase()}|${String(x.to).toLowerCase()}`;
      const map = new Map(S[kind].map(x => [keyOf(x), x]));
      let added = 0, replaced = 0;
      for (const x of r.rows) { const k = keyOf(x); map.has(k) ? replaced++ : added++; map.set(k, x); }
      S[kind] = [...map.values()];
      S.masterFiles[kind] = fileName;
      S.status[kind] = { text: `${added} added, ${replaced} updated from ${fileName}` };
      saveMaster(kind);
    } else {
      S[kind] = r.rows;
      S.files[kind] = fileName;
      S.status[kind] = { text: `${r.rows.length} rows from ${fileName}` + (r.unmapped.length ? ` · ignored: ${r.unmapped.slice(0, 4).join(', ')}${r.unmapped.length > 4 ? '…' : ''}` : '') };
      scheduleSave();
    }
    if (!quiet) toast(KINDS[kind].title.slice(3) + ' loaded: ' + r.rows.length + ' rows');
    recompute();
    return true;
  }

  // ---------- Excel out ----------
  function writeBook(sheets, filename) {
    if (!window.XLSX) { toast('The Excel writer did not load. Reload and try again.'); return; }
    const wb = XLSX.utils.book_new();
    for (const [name, rows] of sheets) {
      const ws = Array.isArray(rows[0]) ? XLSX.utils.aoa_to_sheet(rows) : XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': '' }]);
      XLSX.utils.book_append_sheet(wb, ws, name);
    }
    XLSX.writeFile(wb, filename);
  }
  function downloadTemplate() {
    writeBook([
      ['Read me', [
        ['Raw material PPV template'],
        ['Fill each sheet, keep the column names, and upload the workbook on the Inputs page. The example rows are made up: replace them.'],
        ['Dates: YYYY-MM-DD or DD/MM/YYYY. Currency: THB or USD. Status: Confirmed (Cancelled / Draft lines are skipped).'],
        ['PO window: a PO counts for a plan line when its incoming date is between (use from date − 2 months) and (use to date − 1 day).'],
        ['Std price is per "Price per" units (1 or 1000) of the std UoM. UoM factor: 1 From UoM = Factor × To UoM.'],
      ]],
      ['Plan', SAMPLE.plan], ['POs', SAMPLE.pos], ['StdCost', SAMPLE.std], ['Stock', SAMPLE.stock], ['UoM', SAMPLE.uom],
    ], 'rmpv-template.xlsx');
  }
  function exportResult() {
    const r = S.result; if (!r) return;
    const detail = r.rows.map(x => ({
      'Material code': x.material, Description: x.desc, UoM: x.uom, 'Planned qty': x.planned, 'Opening stock': x.openingStock,
      'Stock used': x.stockUsed, 'of which carried over-buy': x.carryUsed, 'PO qty in window': x.poQty, 'PO used': x.poUsed, 'Open qty': x.open,
      'Std price (THB)': x.std, 'Avg PO price (THB)': ok(x.avgPO) ? x.avgPO : '', 'Price diff %': ok(x.priceDiffPct) ? x.priceDiffPct : '',
      'Planned at std (THB)': x.plannedStd, 'PPV (THB)': x.ppv, 'PPV %': x.ppvPct, 'Over-buy qty': x.overbuyQty, 'Over-buy value (THB)': x.overbuyValue,
      Suppliers: x.suppliers.join(', '), Flags: x.flags.join(', '),
    }));
    writeBook([
      ['Summary', [['Month', S.month], ['USD→THB', S.fx], ['Planned at std', r.totals.plannedStd], ['PPV', r.totals.ppv], ['PPV %', r.totals.ppvPct], ['Projected cost', r.totals.projected], ['Over-buy value', r.totals.overbuyValue]]],
      ['Detail', detail],
      ['Suppliers', r.suppliers.map(s => ({ Supplier: s.supplier, 'Qty used': s.qty, 'PPV (THB)': s.ppv }))],
      ['Over-buy', r.overbuy.map(o => ({ 'Material code': o.material, Description: o.desc, 'PO no': o.poNo, 'PO line': o.poLine, Supplier: o.supplier, 'Incoming date': o.incoming, Qty: o.qty, UoM: o.uom, 'Price (THB)': o.price, 'Value (THB)': o.value }))],
      ['Alerts', r.alerts.map(a => ({ Level: a.level, Type: a.type, Material: a.material, Detail: a.text }))],
      ['Not counted', r.excluded.map(x => ({ 'PO no': x.poNo, 'PO line': x.poLine, 'Material code': x.material, Supplier: x.supplier, 'Incoming date': x.incoming, Qty: x.qtyRaw, UoM: x.uom, Price: x.priceRaw, Currency: x.currency, Reason: x.reason }))],
    ], `rmpv-${S.month}.xlsx`);
  }

  // ---------- rendering ----------
  function render() {
    if (!S.store) return;
    if (!$('v-dashboard').hidden) renderDashboard();
    if (!$('v-inputs').hidden) renderInputs();
    if (!$('v-history').hidden) renderHistory();
  }

  function renderDashboard() {
    const r = S.result;
    $('empty').hidden = !!r; $('dash').hidden = !r;
    if (!r) { $('emptyTitle').textContent = 'No plan loaded for ' + monthName(S.month); return; }
    const t = r.totals;
    $('finding').textContent = Math.abs(t.ppv) < 0.5
      ? `${monthName(S.month)} is on standard cost so far`
      : `${monthName(S.month)} PPV is ${baht(Math.abs(t.ppv))} ${t.ppv > 0 ? 'unfavorable' : 'favorable'}`;
    const carryNote = S.carryIn.length ? `${S.carryIn.length} carried over-buy lot${S.carryIn.length > 1 ? 's' : ''} from ${monthShort(E.prevMonth(S.month))}` : 'Opening stock valued at standard';
    $('findingSub').textContent = `${pct(t.ppvPct)} of ${compact(t.plannedStd)} planned at standard · ${t.materials} materials · USD→THB ${S.fx !== '' && S.fx !== null ? F2.format(Number(S.fx)) : 'not set'} · ${carryNote}`;
    const errs = r.alerts.filter(a => a.level === 'error').length;
    $('kpis').innerHTML = [
      ['big', 'Total PPV', sCompact(t.ppv), `${pct(t.ppvPct)} · locked in by POs and carried stock`, cls(t.ppv)],
      ['', 'Planned at standard', compact(t.plannedStd), `${t.valued} of ${t.materials} materials valued`, ''],
      ['', 'Projected cost', compact(t.projected), 'Standard + PPV', ''],
      ['', 'Over-buy to next month', compact(t.overbuyValue), `${t.overbuyLines} PO line${t.overbuyLines === 1 ? '' : 's'} at PO price`, ''],
      ['', 'Needs attention', String(errs), errs ? 'errors to fix in the list below' : 'no errors', errs ? 'unf' : ''],
    ].map(([c, l, v, d, vc]) => `<div class="kpi ${c}"><div class="l">${esc(l)}</div><div class="v ${vc}">${esc(v)}</div><div class="d">${esc(d)}</div></div>`).join('');
    const tot = t.stockValue + t.poValue + t.openValue || 1;
    const parts = [['c-stock', 'From stock', t.stockValue], ['c-po', 'From confirmed POs', t.poValue], ['c-open', 'Not yet bought (at std)', t.openValue]];
    $('covTrack').innerHTML = parts.map(([c, l, v]) => `<span class="${c}" style="width:${(v / tot * 100).toFixed(2)}%" title="${esc(l)}"></span>`).join('');
    $('covKeys').innerHTML = parts.map(([c, l, v]) => `<span><i class="sw ${c}"></i>${esc(l)} <b>${F1.format(v / tot * 100)}%</b> · ${esc(compact(v))}</span>`).join('');

    // top materials
    const mats = r.rows.filter(x => ok(x.ppv) && Math.abs(x.ppv) > 0.5).sort((a, b) => Math.abs(b.ppv) - Math.abs(a.ppv)).slice(0, 10);
    $('topMat').innerHTML = mats.length ? bars(mats.map(x => ({ name: x.material, sub: x.desc, v: x.ppv, note: pct(x.priceDiffPct) + ' price' }))) : '<p class="mute">No price variance yet.</p>';
    const sup = r.suppliers.filter(s => Math.abs(s.ppv) > 0.5).sort((a, b) => Math.abs(b.ppv) - Math.abs(a.ppv)).slice(0, 10);
    $('bySupp').innerHTML = sup.length ? bars(sup.map(s => ({ name: s.supplier, sub: qty(s.qty) + ' units used', v: s.ppv }))) : '<p class="mute">No supplier variance yet.</p>';

    // alerts
    const counts = { all: r.alerts.length, error: 0, warn: 0, info: 0 };
    r.alerts.forEach(a => counts[a.level]++);
    const names = { all: 'All', error: 'Errors', warn: 'Warnings', info: 'Info' };
    $('alertFilters').innerHTML = Object.keys(names).map(k => `<button class="sm ${S.alertFilter === k ? 'pri' : ''}" data-af="${k}" aria-pressed="${S.alertFilter === k}">${names[k]} ${counts[k]}</button>`).join('');
    const al = r.alerts.filter(a => S.alertFilter === 'all' || a.level === S.alertFilter);
    const tagName = { error: 'Error', warn: 'Check', info: 'Info' };
    $('alerts').innerHTML = al.length ? al.map(a => `<li><span class="tag ${a.level}">${tagName[a.level]}</span><div><span class="m">${esc(a.material)} · ${esc(a.type)}</span><br><span class="mute">${esc(a.text)}</span></div></li>`).join('') : '<li><span class="tag info">OK</span><div>Nothing here.</div></li>';

    renderDetail();

    // over-buy
    $('obNote').textContent = r.overbuy.length ? 'These quantities move into next month as stock at their PO price and are used first there.' : 'No PO quantity above this month\'s net requirement.';
    $('overbuy').innerHTML = r.overbuy.length ? `<thead><tr><th>Material</th><th>PO</th><th>Supplier</th><th>Incoming</th><th class="num">Qty</th><th>UoM</th><th class="num">Price</th><th class="num">Value</th></tr></thead><tbody>` +
      r.overbuy.map(o => `<tr><td><b>${esc(o.material)}</b><br><span class="mute">${esc(o.desc)}</span></td><td>${esc(o.poNo)}${o.poLine ? ' / ' + esc(o.poLine) : ''}</td><td>${esc(o.supplier)}</td><td>${esc(o.incoming)}</td><td class="num">${qty(o.qty)}</td><td>${esc(o.uom)}</td><td class="num">${price(o.price)}</td><td class="num">${baht(o.value)}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td colspan="7">Total</td><td class="num">${baht(t.overbuyValue)}</td></tr></tfoot>` : '';
    $('overbuy').parentElement.hidden = !r.overbuy.length;

    $('exclCount').textContent = r.excluded.length;
    $('excluded').innerHTML = `<thead><tr><th>PO</th><th>Material</th><th>Supplier</th><th>Incoming</th><th class="num">Qty</th><th>UoM</th><th>Reason</th></tr></thead><tbody>` +
      (r.excluded.map(x => `<tr><td>${esc(x.poNo)}${x.poLine ? ' / ' + esc(x.poLine) : ''}</td><td>${esc(x.material)}</td><td>${esc(x.supplier)}</td><td>${esc(x.incoming || '')}</td><td class="num">${qty(x.qtyRaw)}</td><td>${esc(x.uom)}</td><td>${esc(x.reason)}</td></tr>`).join('') || '<tr><td colspan="7" class="mute">Every PO line was counted.</td></tr>') + '</tbody>';
  }

  function bars(items) {
    const max = Math.max(...items.map(i => Math.abs(i.v))) || 1;
    return items.map(i => {
      const w = (Math.abs(i.v) / max * 50).toFixed(2);
      const pos = i.v > 0 ? `left:50%;width:${w}%` : `right:50%;width:${w}%`;
      return `<div class="hb" title="${esc(i.name)}: ${esc(sBaht(i.v))}"><div class="n">${esc(i.name)}<small>${esc(i.sub || '')}</small></div><div class="t"><span class="${i.v > 0 ? 'unf' : 'fav'}" style="${pos}"></span></div><div class="num ${cls(i.v)}"><b>${esc(sCompact(i.v))}</b>${i.note ? `<br><small class="mute">${esc(i.note)}</small>` : ''}</div></div>`;
    }).join('');
  }

  function renderDetail() {
    const r = S.result; if (!r) return;
    const q = $('q').value.trim().toLowerCase();
    const sort = $('sort').value;
    let rows = r.rows.filter(x => !q || [x.material, x.desc, ...x.suppliers].join(' ').toLowerCase().includes(q));
    const v = x => (ok(x.ppv) ? x.ppv : 0);
    rows.sort({
      ppv: (a, b) => v(b) - v(a), fav: (a, b) => v(a) - v(b), abs: (a, b) => Math.abs(v(b)) - Math.abs(v(a)),
      mat: (a, b) => a.material.localeCompare(b.material), open: (a, b) => b.open * (b.std || 0) - a.open * (a.std || 0),
    }[sort]);
    const sumPPV = rows.reduce((s, x) => s + v(x), 0), sumStd = rows.reduce((s, x) => s + (ok(x.plannedStd) ? x.plannedStd : 0), 0);
    $('detail').innerHTML = `<thead><tr><th>Material</th><th class="num">Planned</th><th class="num">Stock used</th><th class="num">PO used</th><th class="num">Open</th><th>UoM</th><th class="num">Std price</th><th class="num">Avg PO price</th><th class="num">Diff</th><th class="num">PPV</th><th class="num">PPV %</th><th class="num">Over-buy</th></tr></thead><tbody>` +
      rows.map(x => `<tr><td><b>${esc(x.material)}</b><br><span class="mute">${esc(x.desc)}</span>${x.flags.map(f => `<br><span class="flag">${esc(f)}</span>`).join('')}</td>` +
        `<td class="num">${qty(x.planned)}</td><td class="num">${qty(x.stockUsed)}${x.carryUsed > 0 ? `<br><small class="mute">${qty(x.carryUsed)} carried</small>` : ''}</td><td class="num">${qty(x.poUsed)}</td><td class="num">${qty(x.open)}</td><td>${esc(x.uom)}</td>` +
        `<td class="num">${price(x.std)}</td><td class="num">${price(x.avgPO)}</td><td class="num ${cls(x.priceDiffPct * 1e6)}">${pct(x.priceDiffPct)}</td>` +
        `<td class="num ${cls(x.ppv)}"><b>${sBaht(x.ppv)}</b></td><td class="num ${cls(x.ppv)}">${pct(x.ppvPct)}</td><td class="num">${x.overbuyQty > 0 ? qty(x.overbuyQty) : ''}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td colspan="9">${rows.length === r.rows.length ? 'Total' : `Total of ${rows.length} shown`}</td><td class="num ${cls(sumPPV)}">${sBaht(sumPPV)}</td><td class="num ${cls(sumPPV)}">${pct(sumStd ? sumPPV / sumStd : 0)}</td><td></td></tr></tfoot>`;
  }

  function renderInputs() {
    $('inMonth').textContent = monthName(S.month);
    if (document.activeElement !== $('fx')) $('fx').value = S.fx ?? '';
    if (document.activeElement !== $('thr')) $('thr').value = S.threshold;
    $('carryInfo').textContent = S.carryIn.length
      ? `Carry-in: ${S.carryIn.length} over-buy lot(s) from ${monthName(E.prevMonth(S.month))}, used first at their PO price.`
      : S.prevExists ? `No over-buy carried from ${monthName(E.prevMonth(S.month))}.` : 'First month: opening stock is valued at standard (PPV 0).';
    const order = ['plan', 'pos', 'stock', 'std', 'uom'];
    const html = order.map(k => {
      const K = KINDS[k];
      const rows = S[k];
      const st = S.status[k];
      const file = MONTH_KINDS.includes(k) ? S.files[k] : S.masterFiles[k];
      const stText = st ? st.text : rows.length ? `${rows.length} rows${file ? ' · ' + file : ''}` : 'No data yet';
      const fields = E.SCHEMAS[k].fields;
      const preview = rows.length ? `<div class="scroll"><table><thead><tr>${HEADERS[k].map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>` +
        rows.slice(0, 5).map(r => `<tr>${fields.map(([f]) => `<td>${esc(r[f])}</td>`).join('')}</tr>`).join('') + `</tbody></table></div>` +
        (rows.length > 5 ? `<p class="mute" style="font-size:13px">Showing 5 of ${rows.length} rows.</p>` : '') : '';
      return `<div class="card" data-kind="${k}">
        <div class="hd"><h3>${esc(K.title)}</h3><span class="tag">${esc(K.scope)}</span></div>
        <p class="mute" style="font-size:14px">${esc(K.desc)}</p>
        <p class="st ${st && st.bad ? 'bad' : ''}">${esc(stText)}</p>
        <div class="drop" data-drop="${k}">Drop a CSV or Excel file here</div>
        <div class="acts">
          <label class="btn" for="f-${k}" style="cursor:pointer;background:var(--g);color:#fff;border-color:var(--g)">Upload file</label>
          <input type="file" id="f-${k}" data-file="${k}" accept=".xlsx,.xls,.csv" hidden>
          ${rows.length ? `<button data-clear="${k}">Clear</button>` : ''}
        </div>
        ${preview}
      </div>`;
    }).join('');
    $('cards').innerHTML = html;
  }

  function renderHistory() {
    const h = S.history;
    if (!h.length) {
      $('trend').innerHTML = '<p class="mute">No saved months yet. Upload a plan to start.</p>';
      $('histTbl').innerHTML = ''; return;
    }
    const max = Math.max(...h.map(x => Math.abs(x.summary.ppv))) || 1;
    $('trend').innerHTML = h.map(x => {
      const v = x.summary.ppv, hgt = (Math.abs(v) / max * 100).toFixed(1);
      return `<div class="tc ${x.month === S.month ? 'cur' : ''}" data-open="${esc(x.month)}" role="button" tabindex="0" title="${esc(monthName(x.month))}: ${esc(sBaht(v))} (${esc(pct(x.summary.ppvPct))})">
        <div class="up">${v > 0 ? `<span style="height:${hgt}%"></span>` : ''}</div><div class="dn">${v < 0 ? `<span style="height:${hgt}%"></span>` : ''}</div><small>${esc(monthShort(x.month))}</small></div>`;
    }).join('');
    $('histTbl').innerHTML = `<thead><tr><th>Month</th><th class="num">Planned at std</th><th class="num">PPV</th><th class="num">PPV %</th><th class="num">Over-buy</th><th class="num">Materials</th><th>Last saved</th><th></th></tr></thead><tbody>` +
      h.slice().reverse().map(x => `<tr><td><b>${esc(monthName(x.month))}</b></td><td class="num">${baht(x.summary.plannedStd)}</td><td class="num ${cls(x.summary.ppv)}"><b>${sBaht(x.summary.ppv)}</b></td><td class="num ${cls(x.summary.ppv)}">${pct(x.summary.ppvPct)}</td><td class="num">${baht(x.summary.overbuyValue)}</td><td class="num">${esc(x.summary.materials)}</td><td class="mute">${esc(x.savedAt ? new Date(x.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')}</td><td><button class="sm" data-open="${esc(x.month)}">Open</button></td></tr>`).join('') + '</tbody>';
  }

  // ---------- events ----------
  function setMonthUI(m) { $('month').value = m; $('mLabel').textContent = monthName(m); }
  const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  async function goMonth(m) {
    if (!/^\d{4}-\d{2}$/.test(m) || !S.store) { setMonthUI(S.month || todayMonth()); return; }
    if (S.sample) { S.sample = false; $('sampleBar').hidden = true; await loadMaster(); }
    if (S.saveTimer) { clearTimeout(S.saveTimer); S.saveTimer = null; await saveMonth(); }
    loadMonth(m);
  }
  $('month').addEventListener('change', e => goMonth(e.target.value));
  $('month').addEventListener('click', e => { try { e.target.showPicker && e.target.showPicker(); } catch {} });
  $('mPrev').addEventListener('click', () => goMonth(shiftMonth(S.month || todayMonth(), -1)));
  $('mNext').addEventListener('click', () => goMonth(shiftMonth(S.month || todayMonth(), 1)));
  $('fx').addEventListener('input', e => { S.fx = e.target.value === '' ? '' : Number(e.target.value); recompute(); scheduleSave(); });
  $('thr').addEventListener('input', e => { S.threshold = e.target.value === '' ? 5 : Number(e.target.value); recompute(); scheduleSave(); });
  $('q').addEventListener('input', renderDetail);
  $('sort').addEventListener('change', renderDetail);
  $('export').addEventListener('click', exportResult);
  $('tpl').addEventListener('click', downloadTemplate);
  $('wbFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadWorkbook(f); });
  $('goInputs').addEventListener('click', () => { location.hash = 'inputs'; });
  $('trySample').addEventListener('click', startSample);
  $('exitSample').addEventListener('click', async () => { S.sample = false; $('sampleBar').hidden = true; await loadMaster(); await loadMonth(localStorage.getItem('rmpv:lastMonth') || todayMonth()); });
  document.addEventListener('click', async e => {
    const af = e.target.closest('[data-af]');
    if (af) { S.alertFilter = af.dataset.af; renderDashboard(); return; }
    const op = e.target.closest('[data-open]');
    if (op) { await loadMonth(op.dataset.open); location.hash = 'dashboard'; return; }
    const cl = e.target.closest('[data-clear]');
    if (cl) {
      const k = cl.dataset.clear;
      const scope = MONTH_KINDS.includes(k) ? 'for ' + monthName(S.month) : 'for all months';
      if (!(await confirmBox('Clear ' + KINDS[k].title.slice(3) + '?', `This removes all ${S[k].length} rows ${scope}.`, 'Clear'))) return;
      await exitSampleIfNeeded();
      S[k] = []; S.status[k] = { text: 'Cleared' };
      if (MONTH_KINDS.includes(k)) { delete S.files[k]; scheduleSave(); } else { S.masterFiles[k] = ''; saveMaster(k); }
      recompute();
    }
  });
  document.addEventListener('keydown', e => {
    const op = e.target.closest && e.target.closest('.tc[data-open]');
    if (op && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); op.click(); }
  });
  document.addEventListener('change', e => {
    const k = e.target.dataset && e.target.dataset.file;
    if (k) { const f = e.target.files[0]; e.target.value = ''; if (f) uploadTo(k, f); }
  });
  ['dragover', 'dragleave', 'drop'].forEach(type => document.addEventListener(type, e => {
    const z = e.target.closest && e.target.closest('[data-drop]');
    if (!z) return;
    e.preventDefault();
    z.classList.toggle('on', type === 'dragover');
    if (type === 'drop' && e.dataTransfer.files[0]) uploadTo(z.dataset.drop, e.dataTransfer.files[0]);
  }));

  function startSample() {
    const prep = k => prepare(k, SAMPLE[k]).rows;
    S.sample = true; $('sampleBar').hidden = false;
    clearTimeout(S.saveTimer); S.saveTimer = null;
    S.month = SAMPLE.month; setMonthUI(SAMPLE.month);
    S.plan = prep('plan'); S.pos = prep('pos'); S.stock = prep('stock'); S.std = prep('std'); S.uom = prep('uom');
    S.files = { plan: 'sample', pos: 'sample', stock: 'sample' }; S.masterFiles = { std: 'sample', uom: 'sample' };
    S.fx = SAMPLE.fx; S.threshold = SAMPLE.threshold; S.carryIn = []; S.prevExists = false; S.status = {};
    location.hash = 'dashboard';
    recompute();
  }

  // ---------- auth & start ----------
  $('signin').addEventListener('click', async () => {
    $('signinErr').textContent = '';
    try { await window.RMPV_STORE.signIn(); } catch (e) { $('signinErr').textContent = 'Sign-in failed: ' + (e.message || e.code); }
  });
  $('useLocal').addEventListener('click', () => connected({ store: window.RMPV_STORE.local(), user: null }));
  $('acct').addEventListener('click', async () => { await window.RMPV_STORE.signOut(); });

  async function connected({ store, user, needSignIn, error }) {
    if (needSignIn) {
      S.store = null;
      VIEWS.forEach(v => { $('v-' + v).hidden = true; });
      $('v-signin').hidden = false; $('acct').hidden = true;
      setSync('Signed out', 'warn');
      return;
    }
    S.store = store; S.user = user;
    $('acct').hidden = !user;
    if (error) toast('Cloud sync unavailable (' + error + '). Saving on this device.', 6000);
    await loadMaster();
    await loadHistory();
    const m = (() => { try { return localStorage.getItem('rmpv:lastMonth'); } catch { return null; } })() || todayMonth();
    route();
    await loadMonth(m);
  }

  setMonthUI(todayMonth());
  setSync(window.RMPV_STORE.configured() ? 'Connecting…' : 'Starting…');
  window.RMPV_STORE.start(connected);
}
