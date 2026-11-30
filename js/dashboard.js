// Pulse Doctor's Dashboard – the clinic dashboard. Receives structured requests from the Pulse app over the
// live link (js/link.js), lets staff approve with one click, shows arrivals/delays, the consented patient
// view, prescription requests and a demand chart. All data is fictional.
(function () {
  var CC = window.CC;
  var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  var SLOT_TIMES = [[9, 0], [10, 30], [11, 45], [14, 0], [16, 30]];
  var KEY = 'pulse-dash-state';
  var START = new Date(2026, 10, 16, 8, 0, 0).getTime(); // same simulated start as the app

  function fresh() {
    return { requests: [], rx: [], booked: [], etas: [], patient: null, access: [], weekStart: monday(START), simNow: START,
      lastApp: 0, table: false };
  }
  var D = load() || fresh();

  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function save() { try { var c = Object.assign({}, D); localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) { /* ignore */ } }

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function monday(t) { var d = new Date(t); var k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); d.setHours(0, 0, 0, 0); return d.getTime(); }
  function at(day, hh, mm) { var d = new Date(day); d.setHours(hh, mm || 0, 0, 0); return d.getTime(); }
  function addDays(t, n) { var d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }
  var fmt = {
    time: function (t) { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); },
    day: function (t) { return new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }); },
    full: function (t) { return fmt.day(t) + ', ' + fmt.time(t); }
  };
  function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }
  function hash(n) { n = Math.sin(n) * 10000; return n - Math.floor(n); }
  function busy(t) { return hash(Math.floor(t / MIN)) < 0.38; } // deterministic "already booked" pattern

  var toastTimer;
  function toast(text) {
    var t = $('toast'); t.textContent = text; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 4500);
  }
  function access(text) { D.access.unshift({ at: Date.now(), text: text }); D.access = D.access.slice(0, 30); }

  // ---------- messages from the Pulse app ----------
  function handle(type, d) {
    if (type !== 'hello') D.lastApp = Date.now();
    if (type === 'app.reset') {
      var keepTable = D.table; D = fresh(); D.table = keepTable; D.lastApp = Date.now();
      if (d && d.patient) { D.patient = d.patient; D.simNow = d.patient.simNow || START; D.weekStart = monday(D.simNow); }
    } else if (type === 'patient.snapshot') {
      if (!D.patient) access('Consented record of ' + d.name + ' received');
      D.patient = d; if (d.simNow) D.simNow = Math.max(D.simNow, d.simNow);
    } else if (type === 'request.new') {
      if (D.requests.some(function (r) { return r.id === d.id; })) return;
      d.isNew = true; D.requests.unshift(d);
      D.simNow = Math.max(D.simNow, d.createdAt || 0);
      D.weekStart = monday(d.slot);
      access('Structured request received: ' + d.patient + ' (' + d.channel + ')');
      toast('New Pulse request: ' + d.patient + ' – ' + fmt.full(d.slot));
    } else if (type === 'appt.booked') {
      var r = D.requests.filter(function (x) { return x.id === d.reqId; })[0];
      if (r && r.status !== 'approved') { r.status = 'approved'; r.approvedBy = 'simulated clinic'; }
      if (!D.booked.some(function (b) { return b.id === d.id || (b.time === d.time && b.patient === d.patient); })) D.booked.push({ id: d.id, time: d.time, patient: d.patient, title: d.title });
    } else if (type === 'eta.update') {
      D.etas = D.etas.filter(function (e) { return e.apptId !== d.apptId; }); D.etas.unshift(d);
      access('Arrival update: ' + d.patient + ' – ETA ' + fmt.time(d.eta));
      toast('⚠ ' + d.patient + ' delayed – new ETA ' + fmt.time(d.eta));
    } else if (type === 'rx.request') {
      if (!D.rx.some(function (x) { return x.id === d.id; })) { D.rx.unshift(d); toast('Repeat prescription request: ' + d.patient + ' – ' + d.drug); }
    }
    save(); render();
  }

  // Replay what happened before this window was opened (mailbox), then listen live.
  if (CC.link) {
    CC.link.history().forEach(function (m) { if (m.type !== 'hello' && !/approved|report\.posted/.test(m.type)) handle(m.type, m.data); });
    ['app.reset', 'patient.snapshot', 'request.new', 'appt.booked', 'eta.update', 'rx.request'].forEach(function (t) {
      CC.link.on(t, function (d) { handle(t, d); });
    });
    CC.link.post('hello', {});
    setInterval(function () { CC.link.post('hello', {}); renderStatus(); }, 3000);
  }

  // ---------- staff actions ----------
  function approve(id, slot, how) {
    var r = D.requests.filter(function (x) { return x.id === id; })[0];
    if (!r || r.status !== 'pending') return;
    r.status = 'approved'; r.slot = slot || r.slot; r.isNew = false; r.approvedBy = 'You (1 click)';
    if (!r.simulated) CC.link.post('request.approved', { id: r.id, slot: r.slot, by: 'clinic staff (1 click)' });
    D.booked.push({ id: 'b-' + r.id, time: r.slot, patient: r.patient, title: 'GP appointment' });
    access((how || 'Approved') + ': ' + r.patient + ', ' + fmt.full(r.slot));
    toast('✅ Confirmed – ' + (r.simulated ? 'patient informed (simulated)' : 'Pulse is telling ' + r.patient.split(' ')[0] + ' right now'));
    save(); render();
  }

  function alternatives(r) {
    var out = [], base = monday(r.slot);
    for (var d = 0; d < 10 && out.length < 4; d++) {
      var day = addDays(base, d); var dow = new Date(day).getDay(); if (dow === 0 || dow === 6) continue;
      SLOT_TIMES.forEach(function (s) { var t = at(day, s[0], s[1]); if (t > r.slot && !busy(t) && out.length < 4) out.push(t); });
    }
    return out;
  }

  function simulate() {
    var base = Math.max(D.simNow, START);
    var day = addDays(base, 1);
    var people = [
      ['Heinz Becker', '04.07.1941', 'Landline', 'Dizziness when standing up, wants a check-up'],
      ['Fatma Yildiz', '22.01.1950', 'App', 'Follow-up after hospital discharge'],
      ['Werner Wolf', '09.11.1938', 'Feature phone', 'Repeat blood pressure check'],
      ['Gisela Hartmann', '17.05.1943', 'Pulse Home (voice device)', 'Swollen ankles for three days, wants to be seen']
    ];
    people.forEach(function (p, i) {
      var d = addDays(day, i); while ([0, 6].indexOf(new Date(d).getDay()) >= 0) d = addDays(d, 1);
      var slot = at(d, SLOT_TIMES[(i + 1) % 5][0], SLOT_TIMES[(i + 1) % 5][1]);
      D.requests.unshift({ id: 'sim-' + Date.now() + i, kind: 'appointment', status: 'pending', simulated: true, isNew: true, patient: p[0], born: p[1],
        insurer: 'Statutory insurance', insuranceStatus: 'Verified', reason: p[3], preferred: 'Dr. Schneider (GP on file)', records: 'Available – shared with consent',
        conditions: [], urgency: 'Routine (no red-flag words)', channel: p[2], slot: slot, createdAt: base });
    });
    D.weekStart = monday(D.requests[0].slot);
    toast(people.length + ' simulated requests added');
    save(); render();
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var act = el.dataset.act;
    if (act === 'approve') approve(el.dataset.id);
    else if (act === 'alt') { var sel = $('alt-' + el.dataset.id); approve(el.dataset.id, +sel.value, 'Offered another slot'); }
    else if (act === 'rx') {
      var x = D.rx.filter(function (r) { return r.id === el.dataset.id; })[0];
      if (x && x.status === 'pending') { x.status = 'approved'; CC.link.post('rx.approved', { id: x.id }); access('E-prescription issued: ' + x.patient + ', ' + x.drug); toast('💊 E-prescription issued – Pulse informs the patient'); save(); render(); }
    } else if (act === 'report') {
      var text = $('report-text').value.trim(); if (!text) return;
      CC.link.post('report.posted', { text: text, from: 'Dr. Schneider\'s clinic' });
      access('Clinical update posted for ' + (D.patient ? D.patient.name : 'patient'));
      toast('Report sent to the patient\'s ePA – Pulse follows up with administrative support');
      save(); render();
    } else if (act === 'week') { D.weekStart = addDays(D.weekStart, 7 * +el.dataset.d); save(); render(); }
    else if (act === 'table') { D.table = !D.table; save(); render(); }
    else if (act === 'simulate') simulate();
    else if (act === 'reset') { D = fresh(); save(); render(); toast('Dashboard reset'); }
  });

  // ---------- rendering ----------
  function renderStatus() {
    var on = Date.now() - (D.lastApp || 0) < 12000;
    $('link-status').classList.toggle('on', on);
    $('link-text').textContent = on ? 'Live link to the Pulse app: connected' : (CC.link && CC.link.available ? 'Waiting for the Pulse app (open it in this browser)…' : 'Live link not available – use “Simulate”');
  }

  function renderKpis() {
    var all = D.requests;
    var appr = all.filter(function (r) { return r.status === 'approved'; }).length;
    var ch = { 'Pulse Home (voice device)': 0, Landline: 0, 'Feature phone': 0, App: 0 };
    all.forEach(function (r) { ch[r.channel] = (ch[r.channel] || 0) + 1; });
    var tiles = [
      [all.length, 'Requests received', 'structured, via Pulse'],
      [appr, 'Approved with 1 click', 'no phone call needed'],
      [D.etas.length, 'Delays announced early', 'new arrival time sent by Pulse'],
      [Math.round(appr * 5.5) + ' min', 'Staff time saved', 'est.: 6 min call vs. 30 s review'],
      [ch['Pulse Home (voice device)'] + ' · ' + ch.Landline + ' · ' + ch['Feature phone'] + ' · ' + ch.App, 'Pulse Home · Landline · Feature phone · App', 'no smartphone needed']
    ];
    $('kpis').innerHTML = tiles.map(function (k) { return '<div class="kpi"><b>' + h(k[0]) + '</b><span>' + h(k[1]) + '</span><small>' + h(k[2]) + '</small></div>'; }).join('');
  }

  function renderRequests() {
    var pend = D.requests.filter(function (r) { return r.status === 'pending'; }).length;
    $('req-count').textContent = pend || '';
    $('requests').innerHTML = D.requests.length ? D.requests.map(function (r) {
      var alts = alternatives(r);
      return '<article class="req ' + (r.status === 'pending' ? (r.isNew ? 'new' : '') : 'done') + '">' +
        '<div class="who"><b>' + h(r.patient) + '</b><span class="meta">' + h(r.channel) + (r.simulated ? ' · simulated' : '') + '</span></div>' +
        '<div class="meta">born ' + h(r.born) + ' · ' + h(r.insurer || '') + '</div>' +
        '<div class="chips"><span class="chip">' + h(r.reason) + '</span><span class="chip">' + h(r.preferred) + '</span>' +
        '<span class="chip ok">Insurance ' + h(r.insuranceStatus) + ' ✓</span><span class="chip ' + (/Available/.test(r.records) ? 'ok' : 'warn') + '">Records: ' + h(r.records) + '</span>' +
        '<span class="chip">' + h(r.urgency) + '</span>' + (r.conditions && r.conditions.length ? '<span class="chip">' + h(r.conditions.join(', ')) + '</span>' : '') + '</div>' +
        '<div class="slot">Proposed slot: <b>' + h(fmt.full(r.slot)) + '</b> · patient already confirmed this time</div>' +
        (r.status === 'pending' ? '<div class="row"><button class="btn ok" data-act="approve" data-id="' + r.id + '">✓ Approve (1 click)</button>' +
          (alts.length ? '<select id="alt-' + r.id + '" aria-label="Other slot">' + alts.map(function (t) { return '<option value="' + t + '">' + h(fmt.full(t)) + '</option>'; }).join('') +
          '</select><button class="btn small" data-act="alt" data-id="' + r.id + '">Offer instead</button>' : '') + '</div>'
          : '<div class="meta">✅ Confirmed by ' + h(r.approvedBy || 'clinic') + ' · synced to all systems</div>') +
        '</article>';
    }).join('') : '<p class="empty">No requests yet. In the Pulse app, call Pulse as Elizabeth – or press “Simulate patient requests”.</p>';

    $('rx').innerHTML = D.rx.length ? D.rx.map(function (x) {
      return '<article class="req ' + (x.status === 'pending' ? 'new' : 'done') + '"><div class="who"><b>' + h(x.patient) + '</b><span class="meta">' + h(x.prescriber) + '</span></div>' +
        '<div class="chips"><span class="chip">' + h(x.drug) + '</span><span class="chip">' + h(x.plan) + '</span><span class="chip">Pack: ' + h(x.pack) + '</span><span class="chip ok">Patient confirmed supply is low</span></div>' +
        (x.status === 'pending' ? '<button class="btn ok" data-act="rx" data-id="' + x.id + '">Issue e-prescription</button>' : '<div class="meta">✅ E-prescription issued</div>') + '</article>';
    }).join('') : '<p class="empty">No prescription requests.</p>';
  }

  function renderCalendar() {
    var days = [0, 1, 2, 3, 4].map(function (i) { return addDays(D.weekStart, i); });
    $('week-label').textContent = 'Week of ' + fmt.day(D.weekStart);
    var html = '<div></div>' + days.map(function (d) { return '<div class="hd">' + h(fmt.day(d)) + '</div>'; }).join('');
    SLOT_TIMES.forEach(function (s) {
      html += '<div class="tm">' + (s[0] < 10 ? '0' : '') + s[0] + ':' + (s[1] < 10 ? '0' : '') + s[1] + '</div>';
      days.forEach(function (d) {
        var t = at(d, s[0], s[1]);
        var req = D.requests.filter(function (r) { return r.slot === t; })[0];
        var bk = D.booked.filter(function (b) { return b.time === t; })[0];
        var cls = '', txt = '';
        if (req && req.status === 'pending') { cls = 'proposed'; txt = 'Pulse · ' + req.patient.split(' ').slice(-1)[0]; }
        else if (req || bk) { cls = 'approved'; txt = (req ? req.patient : bk.patient).split(' ').slice(-1)[0]; }
        else if (busy(t)) { cls = 'booked'; txt = 'Booked'; }
        html += '<div class="cell ' + cls + '" title="' + h(fmt.full(t) + (txt ? ' – ' + txt : ' – free')) + '">' + h(txt) + '</div>';
      });
    });
    $('calendar').innerHTML = html;

    var list = D.booked.slice().sort(function (a, b) { return a.time - b.time; });
    $('arrivals').innerHTML = list.length ? list.map(function (b) {
      var eta = D.etas.filter(function (e) { return e.time === b.time && e.patient === b.patient; })[0];
      return '<li><span><b>' + h(b.patient) + '</b><br><span class="muted">' + h(fmt.full(b.time)) + '</span></span>' +
        (eta ? '<span class="late">⚠ ETA ' + h(fmt.time(eta.eta)) + '<br><span class="muted">' + h(eta.note) + '</span></span>' : '<span class="muted">on time</span>') + '</li>';
    }).join('') : '<li class="muted">No Pulse appointments yet.</li>';
  }

  function renderPatient() {
    var p = D.patient;
    if (!p) { $('patient').innerHTML = '<p class="empty">Opens when a Pulse patient sends a request.</p>'; return; }
    $('report-name').textContent = p.name;
    $('patient').innerHTML = '<div class="pat"><dl>' +
      '<dt>Name</dt><dd><b>' + h(p.name) + '</b></dd><dt>Born</dt><dd>' + h(p.born) + '</dd>' +
      '<dt>Insurance</dt><dd>' + h(p.insurer) + ' – ' + h(p.insuranceStatus) + ' ✓</dd><dt>GP on file</dt><dd>' + h(p.gp) + '</dd>' +
      '<dt>Conditions</dt><dd>' + (p.conditions.length ? h(p.conditions.join('; ')) : '<span class="hidden">not shared by the patient</span>') + '</dd>' +
      '<dt>Medication</dt><dd>' + (p.medication.length ? h(p.medication.join('; ')) : '<span class="hidden">not shared by the patient</span>') + '</dd>' +
      '<dt>Records</dt><dd>' + h(p.records) + '</dd><dt>Transport</dt><dd><span class="hidden">not shown – not clinically relevant</span></dd>' +
      '</dl><p class="hint">' + h(p.consentNote) + '</p></div>';
  }

  // Demand chart: one series (Pulse requests per day), hover tooltip per bar, table view available.
  function demand() {
    var out = [];
    for (var i = 0; i < 14; i++) {
      var d = addDays(D.weekStart, i), dow = new Date(d).getDay();
      var base = (dow === 0 || dow === 6) ? 0 : 3 + Math.floor(hash(i + 7) * 6);
      var real = D.requests.filter(function (r) { return sameDay(r.slot, d); }).length;
      out.push({ day: d, n: base + real, real: real });
    }
    return out;
  }

  function renderChart() {
    var data = demand();
    var W = 900, H = 220, L = 34, B = 26, T = 10, R = 10;
    var max = Math.max(4, Math.ceil(Math.max.apply(null, data.map(function (d) { return d.n; })) / 2) * 2);
    var bw = (W - L - R) / data.length;
    var y = function (v) { return T + (H - T - B) * (1 - v / max); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Pulse requests per day for two weeks"><g class="axis">';
    for (var g = 0; g <= max; g += max / 4) {
      svg += '<line class="grid-line" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text x="' + (L - 6) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '</text>';
    }
    data.forEach(function (d, i) {
      var x = L + i * bw;
      svg += '<text x="' + (x + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + h(new Date(d.day).toLocaleDateString('en-GB', { weekday: 'narrow', day: 'numeric' })) + '</text>';
    });
    svg += '</g>';
    data.forEach(function (d, i) {
      var x = L + i * bw + 6, w = bw - 12, top = y(d.n), hgt = y(0) - top;
      var tip = fmt.day(d.day) + ': ' + d.n + ' requests' + (d.real ? ' (incl. ' + d.real + ' just received)' : '');
      svg += '<g data-tip="' + h(tip) + '">' + '<rect class="hit" x="' + (L + i * bw) + '" y="' + T + '" width="' + bw + '" height="' + (H - T - B) + '"/>' +
        (d.n ? '<path class="bar' + (sameDay(d.day, D.simNow) ? ' today' : '') + '" d="M' + x + ',' + (top + 4) + ' q0,-4 4,-4 h' + (w - 8) + ' q4,0 4,4 v' + (hgt - 4) + ' h-' + w + 'z"/>' : '') + '</g>';
    });
    svg += '</svg>';
    $('chart').innerHTML = svg;
    $('chart').hidden = D.table;
    $('chart-table').hidden = !D.table;
    $('table-btn').textContent = D.table ? 'Show chart' : 'Show table';
    $('table-btn').setAttribute('aria-pressed', D.table ? 'true' : 'false');
    $('chart-table').innerHTML = '<table><thead><tr><th>Day</th><th>Pulse requests</th></tr></thead><tbody>' +
      data.map(function (d) { return '<tr><td>' + h(fmt.day(d.day)) + '</td><td>' + d.n + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  // tooltip
  document.addEventListener('mousemove', function (e) {
    var g = e.target.closest && e.target.closest('[data-tip]');
    var tip = $('tip');
    if (!g) { tip.classList.remove('show'); return; }
    tip.textContent = g.dataset.tip; tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; tip.classList.add('show');
  });

  function renderAccess() {
    $('access').innerHTML = D.access.length ? D.access.slice(0, 8).map(function (a) {
      return '<li>' + h(new Date(a.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })) + ' – ' + h(a.text) + '</li>'; }).join('') : '<li>No access yet.</li>';
  }

  function render() { renderStatus(); renderKpis(); renderRequests(); renderCalendar(); renderPatient(); renderChart(); renderAccess(); }
  render();
})();
