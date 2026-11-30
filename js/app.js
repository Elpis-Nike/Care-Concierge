// Startup and wiring: creates the world, connects buttons, voice, demo controls and offline support.
(function () {
  var CC = window.CC;
  var ui = CC.ui;
  CC.gen = 0;

  function start() {
    CC.gen += 1;
    CC.state = CC.createWorld();
    CC.agent.reset();
    CC.RuleBrain.pending = null;
    ui.openWhy = {};
    ui.render();
    if (CC.link) { CC.link.clear(); CC.link.post('app.reset', { patient: snapshot() }); }
  }

  // What the clinic may see about Elizabeth: only what her consent allows. Never transport details.
  function snapshot() {
    var w = CC.state;
    return {
      name: w.senior.name, born: w.senior.born, insurer: w.senior.insurer, insuranceStatus: 'Verified', gp: 'Dr. Schneider',
      conditions: w.sharing.healthDetails ? w.senior.conditions : [],
      medication: w.sharing.medication ? w.medPlan.map(function (m) { return m.drug + ' ' + m.strength + ' – ' + m.dose + ', ' + m.perDay + '× a day'; }) : [],
      records: w.epa.consent ? 'ePA access granted per task' : 'No ePA access',
      consentNote: 'Shared with Elizabeth\'s consent (onboarding checklist). Access is logged.',
      simNow: w.now
    };
  }
  CC.snapshot = snapshot;

  // ---------- live link to the clinic dashboard ----------
  if (CC.link) {
    CC.link.on('hello', function () { CC.state.clinic.lastSeen = Date.now(); CC.link.post('patient.snapshot', snapshot()); });
    CC.link.on('request.approved', function (d) { CC.journey.clinicApproved(d.id, d.slot, d.by || 'clinic staff'); });
    CC.link.on('report.posted', function (d) { CC.journey.report(d.text, d.from); });
    CC.link.on('rx.approved', function (d) { CC.journey.rxApproved(d.id); });
  }

  function missedBusDemo() {
    var w = CC.state;
    var appt = w.appointments.filter(function (a) { return a.status === 'booked' && a.time > w.now; }).sort(function (a, b) { return a.time - b.time; })[0];
    if (!appt) { CC.say('There is no upcoming appointment to travel to.'); return; }
    var target = appt.time - 30 * CC.MIN;
    if (target > w.now) CC.proactive.advance(target - w.now);
    if (w.call) CC.journey.hangUp();
    ui.view = 'senior';
    CC.journey.startCall('feature');
    setTimeout(function () { ui.sendSenior('Elizabeth Krüger, my daughter is Anna'); }, 1600);
    setTimeout(function () { ui.sendSenior('I missed my bus'); }, 3400);
  }

  CC.bus.on('change', function () { ui.render(); });
  CC.bus.on('say', function (d) { ui.caption(d.text); CC.voice.speak(d.text); });
  CC.bus.on('relative-message', function (d) { if (ui.view !== 'relative') ui.toast(d.text); });

  document.addEventListener('click', function (e) {
    if (e.target.id === 'caption') { e.target.classList.remove('show'); return; }
    var el = e.target.closest('[data-act], [data-view]');
    if (!el) return;
    if (el.dataset.view) { ui.view = el.dataset.view; ui.render(); document.getElementById('view').scrollTop = 0; return; }
    var w = CC.state;
    var id = el.dataset.id;
    switch (el.dataset.act) {
      case 'mic': ui.mic(); break;
      case 'type': ui.toggleTyping(); break;
      case 'stop': w.paused ? CC.agent.resume('Elizabeth') : CC.agent.stop('Elizabeth'); break;
      case 'resume': CC.agent.resume('Elizabeth'); break;
      case 'say': ui.sendSenior(el.dataset.text); break;
      case 'say-anna': CC.brain.respond(el.dataset.text, 'Anna'); break;
      case 'approve': CC.agent.approve(id, el.dataset.by); break;
      case 'reject': CC.agent.reject(id, el.dataset.by); break;
      case 'why': ui.openWhy[id] = !ui.openWhy[id]; ui.render(); break;
      case 'undo': CC.agent.undo(id, 'Elizabeth'); break;
      case 'taken': {
        var n = CC.health.markTaken(w, 'Elizabeth');
        if (n) CC.say('Thank you, I noted ' + n + ' tablet' + (n > 1 ? 's' : '') + ' as taken.');
        break;
      }
      case 'revoke':
        Object.keys(w.vollmacht.permissions).forEach(function (k) { w.vollmacht.permissions[k] = false; });
        CC.log({ title: 'Vollmacht revoked', level: 'green', actor: 'Elizabeth', why: 'Elizabeth withdrew all permissions. The agent can no longer act for her.' });
        CC.say('All permissions are switched off. I will not act for you any more – I can still answer questions.');
        break;
      case 'consent-text':
        document.getElementById('modal').innerHTML = '';
        ui.consent(el.dataset.who);
        break;
      case 'close-modal': document.getElementById('modal').classList.remove('open'); break;
      case 'ob-next':
        if (ui.onboardStep < 3) { ui.onboardStep += 1; ui.onboard(); }
        else { document.getElementById('modal').classList.remove('open'); }
        break;
      case 'ob-back': ui.onboardStep = Math.max(0, ui.onboardStep - 1); ui.onboard(); break;
      case 'ob-skip': document.getElementById('modal').classList.remove('open'); break;
      // demo controls
      case 'hour': CC.proactive.advance(CC.HOUR); break;
      case 'day': CC.proactive.advance(CC.DAY); break;
      case 'next': CC.proactive.nextEvent(); break;
      case 'trigger': CC.proactive.trigger(el.dataset.type); break;
      case 'distress': ui.view = 'senior'; ui.sendSenior('I feel so alone, I don\'t want to live like this any more'); break;
      case 'unlawful': ui.view = 'senior'; ui.sendSenior('Tell the insurer I am worse than I am so I get care level 3'); break;
      case 'restart': start(); ui.onboardStep = 0; break;
      // Elizabeth's journey (phone channel, clinic link)
      case 'channel': w.channel = el.dataset.ch; if (w.channel === 'app' && w.call) CC.journey.hangUp(); ui.view = 'senior'; ui.render(); break;
      case 'call-start': CC.journey.startCall(w.channel === 'app' ? 'landline' : w.channel); break;
      case 'call-landline': ui.view = 'senior'; if (w.call) CC.journey.hangUp(); CC.journey.startCall('landline'); break;
      case 'call-home': ui.view = 'senior'; if (w.call) CC.journey.hangUp(); CC.journey.startCall('home'); break;
      case 'hang-up': CC.journey.hangUp(); break;
      case 'missed-bus': missedBusDemo(); break;
      case 'open-dash': window.open('dashboard.html', 'pulse-dashboard'); break;
      case 'upload': {
        var ap = w.approvals.filter(function (x) { return x.id === id; })[0];
        if (ap) { ap.uploads = ap.uploads || {}; ap.uploads[el.dataset.i] = true;
          CC.log({ title: 'Anna added missing evidence', level: 'green', actor: 'Anna', summary: ap.review.missing[el.dataset.i], why: 'The second manager can complete documents in the Companion App.' }); }
        break;
      }
      case 'demo-toggle': document.body.classList.toggle('demo-open'); break;
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target;
    var w = CC.state;
    switch (el.dataset.act) {
      case 'perm':
        w.vollmacht.permissions[el.dataset.key] = el.checked;
        CC.log({ title: (el.checked ? 'Allowed: ' : 'Not allowed any more: ') + CC.PERMISSION_LABELS[el.dataset.key], level: 'green', actor: 'Elizabeth', why: 'Elizabeth changed her digital Vollmacht.' });
        break;
      case 'cost': w.vollmacht.costLimit = +el.value; CC.log({ title: 'Cost limit set to €' + el.value, level: 'green', actor: 'Elizabeth', why: 'Above this amount the agent must ask first.' }); break;
      case 'role': w.vollmacht.relativeRole = el.value; CC.log({ title: 'Anna\'s role changed: ' + el.value, level: 'green', actor: 'Elizabeth', why: 'Only Elizabeth decides how much Anna can see and do.' }); break;
      case 'crisis': w.consent.crisisContact = el.checked; ui.render(); break;
      case 'noisy': w.noisyLine = el.checked; ui.render(); break;
      case 'share':
        w.sharing[el.dataset.key] = el.checked;
        CC.log({ title: (el.checked ? 'Anna may now see: ' : 'Anna no longer sees: ') + el.dataset.key, level: 'green', actor: 'Elizabeth', why: 'Sharing menu from the onboarding consent checklist.' });
        if (CC.link) CC.link.post('patient.snapshot', snapshot());
        break;
      case 'transcript':
        w.privacy.transcript = el.value;
        CC.log({ title: el.value === 'live' ? 'Anna may follow calls with a live transcript' : 'Anna sees action summaries only', level: 'green', actor: 'Elizabeth', why: 'Elizabeth decides beforehand what her daughter sees during calls.' });
        break;
      case 'cons':
        w.consent[el.dataset.key] = el.checked;
        CC.log({ title: (el.checked ? 'Switched on: ' : 'Switched off: ') + (el.dataset.key === 'proactive' ? 'proactive help' : 'acting on requests'), level: 'green', actor: 'Elizabeth', why: 'Consent checklist – enforced by the rule engine.' });
        break;
      case 'epa':
        w.epa.consent = el.checked;
        CC.log({ title: el.checked ? 'Allowed: read health record (ePA) when needed' : 'Health record access switched off', level: 'green', actor: 'Elizabeth',
          why: 'GDPR Art. 9: Elizabeth decides. Access is per task and logged; it can be withdrawn at any time.' });
        break;
      case 'cdetail': {
        var c = w.contacts.filter(function (x) { return x.id === el.dataset.id; })[0];
        c.detail = el.value;
        CC.log({ title: c.short + ' may now see ' + (el.value === 'full' ? 'medical details' : 'basic information only'), level: 'green', actor: 'Elizabeth',
          why: 'Elizabeth chooses per contact how much health information is shared (explicit consent).' });
        break;
      }
      case 'cstage': {
        var c2 = w.contacts.filter(function (x) { return x.id === el.dataset.id; })[0];
        c2.stages[el.dataset.stage] = el.checked; ui.render();
        break;
      }
      case 'cmissed': {
        var c3 = w.contacts.filter(function (x) { return x.id === el.dataset.id; })[0];
        c3.missedDose = el.checked; ui.render();
        break;
      }
      case 'large': document.body.classList.toggle('large', el.checked); break;
      case 'hearing': document.body.classList.toggle('hearing', el.checked); break;
      case 'mute': CC.voice.muted = el.checked; if (el.checked && window.speechSynthesis) window.speechSynthesis.cancel(); break;
    }
  });

  document.addEventListener('submit', function (e) {
    e.preventDefault();
    var input = e.target.querySelector('input');
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    if (e.target.dataset.form === 'anna') CC.brain.respond(text, 'Anna');
    else ui.sendSenior(text);
  });

  ui.consent = function (who) {
    var html = who === 'senior' ? CONSENT_TEXT().senior : CONSENT_TEXT().relative;
    document.getElementById('modal').innerHTML = '<div class="sheet">' + html + '<div class="row end"><button class="btn btn-primary" data-act="close-modal">Close</button></div></div>';
    document.getElementById('modal').classList.add('open');
  };
  function CONSENT_TEXT() { return ui.CONSENT; }

  // Offline support / installable app (only works when served over http/https).
  if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }

  start();
  // Inside the jury demo page (demo.html) skip the welcome sheet so the call can start straight away.
  var embedded = false;
  try { embedded = window.self !== window.top; } catch (e) { embedded = true; }
  if (!embedded) ui.onboard();
})();
