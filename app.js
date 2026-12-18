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
    comp: { title: 'E. Tire composition', scope: 'All months', desc: 'Share of each material in 1 kg of tire for STR, RADIAL and BIAS. Uploading the VTR cost workbook imports standard cost, composition and volume mix in one go.' },
    uom: { title: 'F. UoM conversion', scope: 'All months', desc: '1 From UoM = Factor × To UoM. Leave material blank to apply to all.' },
  };
  const MONTH_KINDS = ['plan', 'pos', 'stock'];
  const DATE_FIELDS = { plan: ['useFrom', 'useTo'], pos: ['incoming'], std: ['eff'], stock: ['date'], uom: [], comp: [] };
  const TYPES = ['STR', 'RADIAL', 'BIAS'];
  const DEFAULT_MIX = { STR: 40, RADIAL: 37, BIAS: 23 };
  const toPct = mix => { if (!mix) return null; const t = TYPES.reduce((a, k) => a + (Number(mix[k]) || 0), 0); return Object.fromEntries(TYPES.map(k => [k, +((Number(mix[k]) || 0) * (t <= 1.5 ? 100 : 1)).toFixed(4)])); };
  const perKg = n => ok(n) ? '฿' + F2.format(n) : '–';
  const sPerKg = n => ok(n) ? (n > 0.005 ? '+฿' : n < -0.005 ? '−฿' : '฿') + F2.format(Math.abs(n)) : '–';

  // ---------- state ----------
  const S = {
    store: null, user: null, month: '', fx: '', threshold: 5,
    plan: [], pos: [], stock: [], files: {}, std: [], uom: [], comp: [], masterFiles: {},
    mix: { STR: 40, RADIAL: 37, BIAS: 23 }, mixDefault: null, stdWarn: [],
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
    const [std, uom, comp] = await Promise.all([S.store.getMaster('std'), S.store.getMaster('uom'), S.store.getMaster('comp')]);
    S.std = std?.rows || []; S.uom = uom?.rows || []; S.comp = comp?.rows || [];
    S.stdWarn = std?.warn || [];
    S.mixDefault = comp?.mix || null;
    S.masterFiles = { std: std?.file || '', uom: uom?.file || '', comp: comp?.file || '' };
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
      S.mix = { ...(doc?.mix || prev?.mix || S.mixDefault || DEFAULT_MIX) };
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
      std: S.std, uom: S.uom, carryIn: S.carryIn, comp: S.comp, mix: S.mix,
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
      month: m, fx: S.fx === '' ? null : Number(S.fx), threshold: Number(S.threshold), mix: S.mix,
      plan: S.plan, pos: S.pos, stock: S.stock, files: S.files,
      summary: r ? {
        plannedStd: r.totals.plannedStd, ppv: r.totals.ppv, ppvPct: r.totals.ppvPct, projected: r.totals.projected,
        overbuyValue: r.totals.overbuyValue, materials: r.totals.materials,
        costPerKg: r.tire ? { std: r.tire.weighted.std, act: r.tire.weighted.act } : null, errors: r.alerts.filter(a => a.level === 'error').length,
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
    const extra = kind === 'comp' ? { mix: S.mixDefault || null } : kind === 'std' ? { warn: S.stdWarn || [] } : {};
    try { await S.store.setMaster(kind, { rows: S[kind], file: S.masterFiles[kind] || '', ...extra, savedAt: new Date().toISOString() }); setSync(savedLabel()); }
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
    return wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: '', raw: true }), aoa: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }) }));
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
    if (/compos|recipe/.test(n)) return 'comp';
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
      if (vtrCheck(sheets, file.name)) return;
      let sheet = sheets.find(s => kindFromSheet(s.name, s.rows) === kind) || sheets.find(s => s.rows.length) || sheets[0];
      apply(kind, sheet ? sheet.rows : [], file.name);
    } catch (e) { toast('Could not read ' + file.name + ': ' + e.message, 6000); }
  }
  async function uploadWorkbook(file) {
    try {
      await exitSampleIfNeeded();
      const sheets = await readFile(file);
      if (vtrCheck(sheets, file.name)) return;
      const done = [];
      for (const s of sheets) {
        if (!s.rows.length) continue;
        const k = kindFromSheet(s.name, s.rows);
        if (k && apply(k, s.rows, file.name + ' › ' + s.name, true)) done.push(KINDS[k].title.slice(3));
      }
      toast(done.length ? 'Loaded: ' + done.join(', ') : 'No sheet matched the template. Use sheet names Plan, POs, StdCost, Stock, Composition, UoM.', 5000);
    } catch (e) { toast('Could not read ' + file.name + ': ' + e.message, 6000); }
  }
  // VTR cost workbook: Price Input (one month column = standard cost) + Composition + Cost Monitor volume mix
  function vtrCheck(sheets, fileName) {
    const aoa = Object.fromEntries(sheets.map(x => [x.name, x.aoa]));
    if (!E.isVTRWorkbook(aoa)) return false;
    let vtr;
    try { vtr = E.parseVTR(aoa); } catch (e) { toast('VTR workbook: ' + e.message, 6000); return true; }
    const sel = $('vtrMonth');
    sel.innerHTML = vtr.months.map(m => `<option value="${esc(m.month)}">${esc(m.label)} (${m.filled} prices)</option>`).join('');
    sel.value = vtr.defaultMonth || (vtr.months[0] || {}).month || '';
    const rateDefault = Number(S.fx) > 0 ? Number(S.fx) : 33.5;
    const conv = () => ({ rate: Number($('vtrRate') ? $('vtrRate').value : rateDefault), add: Number($('vtrAdd') ? $('vtrAdd').value : 2),
      materials: [...document.querySelectorAll('#vtrWarn input[data-conv]:checked')].map(x => x.dataset.conv) });
    const showWarn = () => {
      const { rows, suspicious } = E.vtrStd(vtr, sel.value);
      $('vtrInfo').textContent = `${rows.length} standard prices · ${vtr.comp.length} composition materials · volume mix ${vtr.mix ? TYPES.map(t => t + ' ' + F1.format(toPct(vtr.mix)[t]) + '%').join(', ') : 'not found (kept as is)'}.`;
      const usd = suspicious.filter(x => x.usdLike), other = suspicious.filter(x => !x.usdLike);
      const rate = $('vtrRate') ? $('vtrRate').value : rateDefault, add = $('vtrAdd') ? $('vtrAdd').value : 2;
      $('vtrWarn').innerHTML = (usd.length ? `<p style="font-weight:600;margin:12px 0 6px" class="unf">${usd.length} price${usd.length > 1 ? 's look' : ' looks'} like USD, far below the material's other months:</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px 12px;align-items:end;margin-bottom:8px">
          <label class="f" for="vtrRate">USD → THB rate<input id="vtrRate" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(rate)}" style="width:7em"></label>
          <label class="f" for="vtrAdd">+ THB per kg<input id="vtrAdd" type="number" step="0.01" inputmode="decimal" value="${esc(add)}" style="width:6em"></label>
          <span class="mute" style="font-size:14px;padding-bottom:10px">Same formula as the workbook: USD × rate + 2</span>
        </div>
        <ul style="list-style:none;margin:0;padding:0;display:grid;gap:4px">` +
        usd.map((x, i) => `<li><label style="display:flex;gap:10px;align-items:center;min-height:40px;cursor:pointer"><input type="checkbox" data-conv="${esc(x.material)}" id="vtrC${i}" checked style="width:22px;height:22px;min-height:0">
          <span>${esc(x.material)}: <b>${esc(price(x.value))}</b> → <b data-prev="${i}"></b> <span class="mute">(other months about ${esc(price(x.typical))})</span></span></label></li>`).join('') + '</ul>' : '') +
        (other.length ? `<p style="font-weight:600;margin:12px 0 6px" class="unf">${other.length} price${other.length > 1 ? 's look' : ' looks'} unusually high (imported as they are):</p><ul style="margin:0;padding-left:20px">` +
          other.map(x => `<li>${esc(x.material)}: <b>${esc(price(x.value))}</b> (usually about ${esc(price(x.typical))})</li>`).join('') + '</ul>' : '') +
        (!suspicious.length ? '<p class="mute" style="margin-top:10px">No unusual prices found.</p>' : '');
      const prev = () => {
        const c = conv();
        usd.forEach((x, i) => { const el = document.querySelector(`[data-prev="${i}"]`); const on = $('vtrC' + i).checked;
          el.textContent = on && c.rate > 0 ? '฿' + F2.format(x.value * c.rate + (c.add || 0)) : 'kept as is'; });
      };
      $('vtrWarn').querySelectorAll('input').forEach(el => el.addEventListener('input', prev));
      prev();
    };
    sel.onchange = showWarn; showWarn();
    const d = $('vtrDlg');
    $('vtrNo').onclick = () => d.close();
    $('vtrYes').onclick = async () => {
      d.close();
      await exitSampleIfNeeded();
      const month = sel.value, label = (vtr.months.find(m => m.month === month) || {}).label || month;
      const { rows, suspicious, converted } = E.vtrStd(vtr, month, conv());
      const convertedSet = new Set(converted.map(x => x.material));
      const keyOf = x => `${String(x.material).toUpperCase()}|${x.eff}`;
      const map = new Map(S.std.map(x => [keyOf(x), x]));
      rows.forEach(x => map.set(keyOf(x), x));
      S.std = [...map.values()]; S.stdWarn = suspicious.filter(x => !convertedSet.has(x.material));
      S.masterFiles.std = `${fileName} › ${label}`;
      S.status.std = { text: `${rows.length} prices from the ${label} column, effective ${rows[0] ? rows[0].eff : ''}` + (converted.length ? ` · ${converted.length} converted from USD (× ${conv().rate} + ${conv().add || 0}): ${converted.map(x => x.material + ' ' + F2.format(x.price)).join(', ')}` : '') };
      S.comp = vtr.comp; S.masterFiles.comp = `${fileName} › Composition`;
      S.status.comp = { text: `${vtr.comp.length} materials from ${fileName}` };
      if (vtr.mix) { S.mixDefault = toPct(vtr.mix); S.mix = { ...S.mixDefault }; }
      await saveMaster('std'); await saveMaster('comp');
      recompute(); scheduleSave();
      toast(`Imported ${label} standard cost, composition and volume mix` + (converted.length ? ` · ${converted.length} USD prices converted` : ''));
    };
    if (d.showModal) d.showModal(); else $('vtrYes').onclick();
    return true;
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
    if (kind === 'comp') {
      S.comp = r.rows; S.masterFiles.comp = fileName;
      S.status.comp = { text: `${r.rows.length} materials from ${fileName}` };
      saveMaster('comp');
    } else if (kind === 'std' || kind === 'uom') {
      const keyOf = kind === 'std' ? x => `${String(x.material).toUpperCase()}|${x.eff}` : x => `${String(x.material).toUpperCase()}|${String(x.from).toLowerCase()}|${String(x.to).toLowerCase()}`;
      const map = new Map(S[kind].map(x => [keyOf(x), x]));
      let added = 0, replaced = 0;
      for (const x of r.rows) { const k = keyOf(x); map.has(k) ? replaced++ : added++; map.set(k, x); }
      S[kind] = [...map.values()];
      S.masterFiles[kind] = fileName;
      if (kind === 'std') S.stdWarn = [];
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
        ['Composition: share of each material in 1 kg of tire per type (0.26 or 26%). Volume mix is set on the Inputs page. You can also upload the VTR cost workbook directly.'],
        ['Std price is per "Price per" units (1 or 1000) of the std UoM. UoM factor: 1 From UoM = Factor × To UoM.'],
      ]],
      ['Plan', SAMPLE.plan], ['POs', SAMPLE.pos], ['StdCost', SAMPLE.std], ['Stock', SAMPLE.stock], ['Composition', SAMPLE.comp], ['UoM', SAMPLE.uom],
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
      ...(r.tire ? [['Tire cost per kg', [
        ['Tire type', 'Volume mix', 'Std THB/kg', 'Actual THB/kg', 'Diff THB/kg', 'Diff %'],
        ...[...r.tire.types, r.tire.weighted].map(t => [t.type, t.mix, t.std, t.act, t.diff, t.pct]),
        [],
        ['Material', 'Weighted share', 'STR share', 'RADIAL share', 'BIAS share', 'Std THB/kg', 'Actual THB/kg', 'Actual from', 'Impact THB per kg tire (weighted)'],
        ...r.tire.materials.map(x => [x.material, x.share, x.w.STR, x.w.RADIAL, x.w.BIAS, x.std, x.act, x.hasPO ? 'PO this month' : 'Standard', x.impact]),
      ]]] : []),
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

    renderTire();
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

  function renderTire() {
    const t = S.result && S.result.tire;
    $('tireSec').hidden = !t;
    if (!t) return;
    const w = t.weighted;
    $('tireTitle').textContent = Math.abs(w.diff) < 0.005
      ? `Material cost is ${perKg(w.act)} per kg of tire, on standard`
      : `Material cost is ${perKg(w.act)} per kg of tire, ${sPerKg(w.diff)} vs standard`;
    $('tireNote').textContent = `Actual uses this month's average confirmed PO price where there is one (${F1.format(t.coveredShare * 100)}% of tire weight); every other material stays at standard. Weighted by volume mix ${TYPES.map(k => k + ' ' + F1.format(t.mix[k] * 100) + '%').join(' · ')}.`;
    $('tireCards').innerHTML = [...t.types, w].map(x => `<div class="tcard ${x === w ? 'w' : ''}">
      <div class="l">${esc(x === w ? 'Weighted average' : x.type)} <span>${esc(x === w ? '100% of volume' : F1.format(x.mix * 100) + '% of volume')}</span></div>
      <div class="v">${esc(perKg(x.act))}<small>/kg</small></div>
      <div class="d">Standard ${esc(perKg(x.std))} · <b class="${cls(x.diff * 1e3)}">${esc(sPerKg(x.diff))} (${esc(pct(x.pct))})</b></div></div>`).join('');
    const movers = t.materials.filter(x => ok(x.impact) && Math.abs(x.impact) >= 0.0005).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact)).slice(0, 10);
    $('tireBars').innerHTML = movers.length ? bars(movers.map(x => ({ name: x.material, sub: `${F2.format(x.share * 100)}% of weight · ${pct(x.std ? x.diff / x.std : 0)} price`, v: x.impact, label: sPerKg(x.impact) }))) : '<p class="mute">No confirmed PO price differs from standard yet.</p>';
    const top = t.materials.slice(0, 10), maxS = top.length ? top[0].share : 1;
    $('tireShare').innerHTML = top.map(x => `<div class="hb"><div class="n">${esc(x.material)}<small>${esc(perKg(x.std))} std</small></div><div class="t one"><span style="left:0;width:${(x.share / maxS * 100).toFixed(2)}%"></span></div><div class="num"><b>${F2.format(x.share * 100)}%</b></div></div>`).join('');
    $('tireTbl').innerHTML = `<thead><tr><th>Material</th><th class="num">Weighted share</th>${TYPES.map(k => `<th class="num">${k}</th>`).join('')}<th class="num">Std ฿/kg</th><th class="num">Actual ฿/kg</th><th>Actual from</th><th class="num">Impact ฿/kg tire</th></tr></thead><tbody>` +
      t.materials.map(x => `<tr><td><b>${esc(x.material)}</b></td><td class="num">${F2.format(x.share * 100)}%</td>${TYPES.map(k => `<td class="num">${x.w[k] ? F2.format(x.w[k] * 100) + '%' : ''}</td>`).join('')}<td class="num">${price(x.std)}</td><td class="num">${price(x.act)}</td><td>${x.hasPO ? 'PO this month' : 'Standard'}</td><td class="num ${cls(x.impact * 1e3)}">${ok(x.impact) && Math.abs(x.impact) >= 0.00005 ? sPerKg(x.impact) : ''}</td></tr>`).join('') +
      `</tbody><tfoot><tr><td>Total</td><td class="num">${F2.format(w.weight * 100)}%</td>${t.types.map(x => `<td class="num">${F2.format(x.weight * 100)}%</td>`).join('')}<td class="num">${price(w.std)}</td><td class="num">${price(w.act)}</td><td></td><td class="num ${cls(w.diff * 1e3)}">${sPerKg(w.diff)}</td></tr></tfoot>`;
  }

  function bars(items) {
    const max = Math.max(...items.map(i => Math.abs(i.v))) || 1;
    return items.map(i => {
      const w = (Math.abs(i.v) / max * 50).toFixed(2);
      const pos = i.v > 0 ? `left:50%;width:${w}%` : `right:50%;width:${w}%`;
      return `<div class="hb" title="${esc(i.name)}: ${esc(i.label || sBaht(i.v))}"><div class="n">${esc(i.name)}<small>${esc(i.sub || '')}</small></div><div class="t"><span class="${i.v > 0 ? 'unf' : 'fav'}" style="${pos}"></span></div><div class="num ${cls(i.label ? i.v * 1e3 : i.v)}"><b>${esc(i.label || sCompact(i.v))}</b>${i.note ? `<br><small class="mute">${esc(i.note)}</small>` : ''}</div></div>`;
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
    TYPES.forEach(k => { const el = $('mix' + k); if (document.activeElement !== el) el.value = S.mix && S.mix[k] !== undefined ? S.mix[k] : ''; });
    const mt = TYPES.reduce((a, k) => a + (Number(S.mix && S.mix[k]) || 0), 0);
    $('mixTotal').textContent = `Total ${F1.format(mt)}%`; $('mixTotal').className = Math.abs(mt - 100) > 0.5 ? 'unf' : 'mute';
    const order = ['plan', 'pos', 'stock', 'std', 'comp', 'uom'];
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
        ${k === 'std' && S.stdWarn && S.stdWarn.length ? `<p class="st bad">${S.stdWarn.length} price${S.stdWarn.length > 1 ? 's look' : ' looks'} unusual: ${S.stdWarn.map(x => `${esc(x.material)} ${esc(price(x.value))} (usually ${esc(price(x.typical))})`).join(', ')}</p>` : ''}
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
    $('histTbl').innerHTML = `<thead><tr><th>Month</th><th class="num">Planned at std</th><th class="num">PPV</th><th class="num">PPV %</th><th class="num">Over-buy</th><th class="num">Cost/kg tire</th><th class="num">Materials</th><th>Last saved</th><th></th></tr></thead><tbody>` +
      h.slice().reverse().map(x => `<tr><td><b>${esc(monthName(x.month))}</b></td><td class="num">${baht(x.summary.plannedStd)}</td><td class="num ${cls(x.summary.ppv)}"><b>${sBaht(x.summary.ppv)}</b></td><td class="num ${cls(x.summary.ppv)}">${pct(x.summary.ppvPct)}</td><td class="num">${baht(x.summary.overbuyValue)}</td><td class="num">${x.summary.costPerKg ? `${perKg(x.summary.costPerKg.act)}<br><small class="${cls((x.summary.costPerKg.act - x.summary.costPerKg.std) * 1e3)}">${sPerKg(x.summary.costPerKg.act - x.summary.costPerKg.std)}</small>` : ''}</td><td class="num">${esc(x.summary.materials)}</td><td class="mute">${esc(x.savedAt ? new Date(x.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '')}</td><td><button class="sm" data-open="${esc(x.month)}">Open</button></td></tr>`).join('') + '</tbody>';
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
  TYPES.forEach(k => $('mix' + k).addEventListener('input', e => { S.mix = { ...S.mix, [k]: e.target.value === '' ? 0 : Number(e.target.value) }; recompute(); scheduleSave(); }));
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
    S.plan = prep('plan'); S.pos = prep('pos'); S.stock = prep('stock'); S.std = prep('std'); S.uom = prep('uom'); S.comp = prep('comp'); S.mix = { ...SAMPLE.mix }; S.stdWarn = [];
    S.files = { plan: 'sample', pos: 'sample', stock: 'sample' }; S.masterFiles = { std: 'sample', uom: 'sample', comp: 'sample' };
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
