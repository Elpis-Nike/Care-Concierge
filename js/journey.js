// Elizabeth's user journey: Pulse on the landline / feature phone.
// A small conversation state machine for the phone call (identity check, safety screening, 3 slots,
// confirmation loop, structured request to the clinic, transport choice, reminders, delay, support
// programmes, refill check). Every real-world action still goes through the policy engine.
(function () {
  var CC = window.CC;
  function W() { return CC.state; }

  var DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  var RX = {
    yes: /^(yes|yeah|yep|ok|okay|sure|correct|right|that'?s right|please do|go ahead|yes please|exactly)\b/,
    no: /^(no|nope|not|don'?t|wrong)\b/,
    unwell: /not feel(ing)? (very )?well|unwell|feel (sick|ill|bad|tired)|short of breath|breathless|aches?|pain|see (my|a|the) doctor|doctor'?s appointment|need (a|an) (appointment|doctor)/,
    delay: /missed (my|the) (bus|tram|train|connection)|(bus|tram) (has )?(gone|left)|running late|i('| a)?m late|be late|delayed/,
    door: /door|taxi|car|ride|pick me up|assist|help|drive/,
    publicT: /public|bus|tram|train|myself|walk/,
    explain: /explain|tell me|to me|myself|me please/,
    summary: /anna|daughter|summary|send it/
  };

  function feed(text) {
    var w = W();
    w.liveFeed.unshift({ id: CC.uid('feed'), time: w.now, text: text });
    CC.bus.emit('change');
  }

  function say(text, opts) {
    var w = W();
    if (w.call) { w.now += CC.MIN; w.call.transcript.push({ who: 'Pulse', text: text, time: w.now }); } // a call takes real minutes
    CC.say(text, opts);
  }

  function weekdayOf(t) { return DAYS[new Date(t).getDay()]; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function slotText(t) { return cap(weekdayOf(t)) + ' ' + new Date(t).getDate() + ' ' + new Date(t).toLocaleDateString('en-GB', { month: 'long' }) + ' at ' + CC.fmt.time(t); }

  // "Thursday please" / "the earliest" / "the second one" → a slot from the offered list.
  function parseChoice(t, slots) {
    for (var i = 0; i < DAYS.length; i++) {
      if (t.indexOf(DAYS[i]) >= 0) {
        var hit = slots.filter(function (s) { return weekdayOf(s) === DAYS[i]; })[0];
        if (hit) return { slot: hit, day: DAYS[i] };
        return { slot: null, day: DAYS[i] };
      }
    }
    if (/tomorrow|earliest|first|soonest/.test(t)) return { slot: slots[0] };
    if (/second|middle/.test(t)) return { slot: slots[1] };
    if (/third|last|latest/.test(t)) return { slot: slots[2] };
    return null;
  }

  function act(type, ctx) {
    var d = CC.policy.evaluate(W(), type, ctx || { requestedBy: 'senior' });
    if (!d.allowed) {
      CC.log({ title: 'Blocked: ' + CC.ACTIONS[type].label, level: d.level, blocked: true, why: d.reason });
      say('I am sorry, I cannot do that: ' + d.reason);
    }
    return d;
  }

  var J = CC.journey = {
    // ---------- starting and ending calls ----------
    startCall: function (channel) {
      var w = W();
      w.channel = channel || 'landline';
      if (new Date(w.now).getHours() < 9) w.now = CC.at(w.now, 0, 9, 10); // as in the user journey: 09:10
      var home = w.channel === 'home';
      var number = home ? w.senior.homeDevice : w.channel === 'feature' ? w.senior.featurePhone : w.senior.landline;
      w.call = { id: CC.uid('call'), channel: w.channel, direction: 'out', start: w.now, verified: false, attempts: 0,
        step: 'verify', category: 'Identifying caller', actions: [], transcript: [], number: number };
      if (home) CC.log({ title: 'Pulse Home device recognised', level: 'green',
        summary: number + ' is paired to Elizabeth\'s profile (voice-only speaker in her home).',
        why: 'No passwords or codes: her paired device identifies her; one personal question confirms it is really her.' });
      else CC.log({ title: 'Incoming call recognised by caller ID', level: 'green',
        summary: 'Number ' + number + ' is registered to Elizabeth\'s profile (' + (w.channel === 'feature' ? 'feature phone' : 'landline') + ').',
        why: 'No passwords or codes: her registered number identifies her; one personal question confirms it is really her.' });
      feed((home ? '🔘 Elizabeth pressed the button on her Pulse Home speaker' : '📞 Elizabeth started a Pulse call from her ' + (w.channel === 'feature' ? 'feature phone' : 'landline')) + ' · status: active conversation');
      CC.bus.emit('relative-message', { text: 'Elizabeth started a Pulse call (' + CC.fmt.time(w.now) + '). Live activity is in your Companion App.' });
      var hour = new Date(w.now).getHours();
      say((hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') + ', Elizabeth. This is your Pulse Care Concierge, an AI assistant. ' +
        'For your safety, could you tell me your full name and the name of your daughter?');
    },

    // Pulse calls Elizabeth (reminders, refill check, support programmes). Her registered number = identified.
    ring: function (step, text, extra) {
      var w = W();
      if (w.channel === 'app') w.channel = 'landline';
      w.call = { id: CC.uid('call'), channel: w.channel, direction: 'in', start: w.now, verified: true, attempts: 0,
        step: step, category: extra && extra.category || 'Pulse called Elizabeth', actions: [], transcript: [], data: extra || {} };
      feed((w.channel === 'home' ? '🔊 Pulse Home spoke to Elizabeth: ' : '📞 Pulse called Elizabeth: ') + (extra && extra.category || step));
      say(text);
    },

    hangUp: function () {
      var w = W();
      if (!w.call) return;
      var mins = Math.max(1, Math.round((w.now - w.call.start) / CC.MIN) || 1);
      feed('Call ended · ' + (w.call.actions.length ? 'actions: ' + w.call.actions.join(', ') : 'no actions taken'));
      CC.log({ title: 'Call ended', level: 'green', summary: (w.call.actions.join('; ') || 'Information only') + '.', why: 'Every call is logged so Elizabeth and Anna can see what happened.' });
      w.call = null;
      CC.bus.emit('change');
      return mins;
    },

    // ---------- the conversation ----------
    // Returns true when the journey handled the sentence. Safety words are handled by the brain before this.
    handle: function (raw, t) {
      var w = W();
      var c = w.call;
      if (!c) return false;
      c.transcript.push({ who: 'Elizabeth', text: raw, time: w.now });

      if (c.step === 'verify') {
        var own = w.senior.short.toLowerCase(), care = w.relative.short.toLowerCase();
        if (new RegExp('\\b' + own + '\\b').test(t) && new RegExp('\\b' + care + '\\b').test(t)) {
          c.verified = true; c.step = 'listen'; c.category = 'Listening';
          CC.log({ title: 'Identity confirmed', level: 'green', summary: 'Registered number + her name + her caretaker\'s name.', why: 'Simple checks instead of passwords: something she has (her registered phone) and something she knows.' });
          say('Thank you, Elizabeth. How can I help you today?');
          return true;
        }
        c.attempts += 1;
        if (c.attempts >= 2) {
          c.step = 'limited'; c.category = 'Identity not confirmed';
          CC.log({ title: 'Identity not confirmed – no actions possible', level: 'red', blocked: true, why: 'The answer did not match. Pulse gives only general information and does not act on the account.' });
          feed('⚠ Identity could not be confirmed – Pulse will not act on this call.');
          say('I am sorry, that does not match what I have. For your safety I can only give general information on this call. Please ask Anna to help, or call again.');
          return true;
        }
        say('Sorry, I did not catch that. Could you tell me your full name and your daughter\'s name, please?');
        return true;
      }
      if (c.step === 'limited') { say('I can only give general information on this call, Elizabeth. For anything else, please call again or ask Anna.'); return true; }

      if (c.step === 'listen') {
        if (RX.delay.test(t)) return J.delayStart(raw), true;
        if (RX.unwell.test(t)) return J.unwell(raw), true;
        return false; // general questions ("what is coming up?") go to the normal planner
      }
      if (c.step === 'searching' || c.step === 'waitClinic') { say('I am still on it, Elizabeth – please stay on the line, it only takes a moment.'); return true; }
      if (c.step === 'pick') return J.pick(t), true;
      if (c.step === 'confirm') return J.confirm(t), true;
      if (c.step === 'transport') return J.transport(t), true;
      if (c.step === 'reminders') return J.reminders(t), true;
      if (c.step === 'delayConfirm') return J.delayConfirm(t), true;
      if (c.step === 'support') return J.support(t), true;
      if (c.step === 'homecare') return J.homecare(t), true;
      if (c.step === 'refill') return J.refillAnswer(t), true;
      if (c.step === 'remindAck' && /\b(taken|took)\b/.test(t)) { c.step = 'listen'; return false; }
      if (c.step === 'remindAck') { c.step = 'listen'; say('You are welcome, Elizabeth. I hope everything goes smoothly today. If anything changes while you are travelling, just call me from your landline or your registered mobile phone' + (w.channel === 'home' ? ', or press the button on your Pulse Home speaker when you are back' : '') + '.'); return true; }
      return false;
    },

    // 1. "I don't feel well … I should see my doctor"
    unwell: function (raw) {
      var w = W(); var c = w.call;
      c.reason = raw.replace(/\s+/g, ' ').trim();
      c.category = 'Doctor\'s appointment (routine)';
      c.step = 'searching';
      CC.log({ title: 'Safety screening: no red-flag words → routine appointment', level: 'green', summary: '"' + raw + '"',
        why: 'Before booking, Pulse checks for emergency words (e.g. chest pain, unconscious). It does not diagnose – red flags go to 112 and a human.' });
      feed('Conversation category: doctor\'s appointment · actions considered: search appointments, transport');
      say('I understand, Elizabeth. Let me quickly check available appointments with your usual doctor, Dr. Schneider, and nearby alternatives if needed. This may take a few seconds – please stay on the line.');
      var gen = CC.gen;
      return CC.wait(CC.config.stepDelay * 1.5).then(function () {
        if (gen !== CC.gen || !W().call) return;
        var slots = CC.services.searchSlots(w, 'gp', { count: 3, onePerDay: true });
        c.slots = slots; c.step = 'pick';
        c.actions.push('appointment search');
        CC.log({ title: 'Searched appointments at ' + CC.practices.gp.name, level: 'green', summary: slots.map(CC.fmt.short).join(' · '),
          why: 'Uses what Anna set up at onboarding: GP on file, preferred hours, insurance.' });
        feed('Appointment search started → ' + slots.length + ' appointments available');
        say('I found three available appointments. The earliest is ' + slotText(slots[0]) + ' with Dr. Schneider. There is another one on ' +
          slotText(slots[1]) + ', and one on ' + slotText(slots[2]) + '. Which would you prefer?');
      });
    },

    pick: function (t) {
      var w = W(); var c = w.call;
      var ch = parseChoice(t, c.slots || []);
      if (!ch || !ch.slot) {
        say('Sorry, which day would you like: ' + c.slots.map(function (s) { return cap(weekdayOf(s)); }).join(', ') + '?');
        return;
      }
      var heard = ch.slot;
      if (w.noisyLine && ch.day && !c.misheard) {
        // Background noise: Pulse hears a different weekday – the confirmation loop catches it.
        var other = c.slots.filter(function (s) { return weekdayOf(s) !== ch.day; })[0];
        if (other) { heard = other; c.misheard = true; c.intended = ch.slot; }
      }
      c.candidate = heard; c.step = 'confirm';
      if (c.misheard && heard !== ch.slot) {
        CC.log({ title: 'Confirmation loop: unclear speech – reading back before acting', level: 'green', summary: 'Heard "' + cap(weekdayOf(heard)) + '" on a noisy line.',
          why: 'Pulse never assumes it understood. Important decisions are read back whenever speech is unclear.' });
        say('Just to confirm, Elizabeth, did you say ' + cap(weekdayOf(heard)) + ' at ' + CC.fmt.time(heard) + '?');
      } else {
        say('Just to confirm: ' + slotText(heard) + ' with Dr. Schneider. Is that correct?');
      }
    },

    confirm: function (t) {
      var w = W(); var c = w.call;
      if (RX.yes.test(t)) return J.sendRequest(c.candidate);
      var ch = parseChoice(t, c.slots || []);
      if (ch && ch.slot) {
        c.candidate = ch.slot;
        CC.log({ title: 'Corrected after read-back', level: 'green', summary: 'Now: ' + slotText(ch.slot), why: 'Confirmation loop worked – nothing was booked on the misheard day.' });
        say('Thank you for clarifying. ' + slotText(ch.slot) + ' with Dr. Schneider. Is that correct?');
        return;
      }
      c.step = 'pick';
      say('No problem. Which day would you prefer?');
    },

    // 2. Structured request to the clinic – medical data only, never transport details.
    sendRequest: function (slot) {
      var w = W(); var c = w.call;
      if (!act('book_appointment', { requestedBy: 'senior' }).allowed) { c.step = 'listen'; return; }
      var req = J.buildRequest(w, slot, c.reason, c.channel);
      w.clinic.requests.push(req);
      CC.link.post('request.new', req);
      c.step = 'waitClinic'; c.requestId = req.id;
      c.actions.push('request sent to clinic');
      CC.log({ title: 'Structured request sent to ' + CC.practices.gp.name, level: 'yellow', informed: true,
        summary: 'Patient, reason, preferred GP, insurance verified, records available (with consent), proposed slot ' + CC.fmt.short(slot) + '.',
        why: 'Instead of a long phone call the clinic gets a complete, structured request. Medical ≠ transport: no travel details are shared with the clinic.' });
      feed('Appointment request sent to Dr. Schneider\'s clinic · waiting for staff confirmation');
      say('I have sent your request to Dr. Schneider\'s clinic. They usually confirm within a moment – please stay on the line.');
      // If no clinic dashboard is open, a simulated clinic confirms after a few seconds.
      var gen = CC.gen;
      var dashboardOpen = Date.now() - (w.clinic.lastSeen || 0) < 10000;
      setTimeout(function () {
        if (gen !== CC.gen) return;
        var r = W().clinic.requests.filter(function (x) { return x.id === req.id; })[0];
        if (r && r.status === 'pending') J.clinicApproved(req.id, r.slot, 'simulated clinic');
      }, dashboardOpen ? 45000 : 3500);
    },

    buildRequest: function (w, slot, reason, channel) {
      // Built from the consented profile. Deliberately NO transport fields (data minimisation).
      return {
        id: CC.uid('req'), kind: 'appointment', status: 'pending', createdAt: w.now,
        patient: w.senior.name, born: w.senior.born, insurer: w.senior.insurer, insuranceStatus: 'Verified',
        reason: reason || 'Routine consultation', preferred: 'Dr. Schneider (GP on file)', practice: CC.practices.gp.name,
        records: w.epa.consent ? 'Available – shared with consent' : 'Not shared (no consent)',
        conditions: w.sharing.healthDetails ? w.senior.conditions.slice() : [],
        urgency: 'Routine (no red-flag words)', channel: channel === 'home' ? 'Pulse Home (voice device)' : channel === 'feature' ? 'Feature phone' : channel === 'app' ? 'App' : 'Landline',
        slot: slot
      };
    },

    clinicApproved: function (reqId, slot, by) {
      var w = W();
      var r = w.clinic.requests.filter(function (x) { return x.id === reqId; })[0];
      if (!r || r.status !== 'pending') return;
      r.status = 'approved'; r.slot = slot || r.slot; r.approvedBy = by || 'clinic staff';
      var res = CC.services.bookAppointment(w, 'gp', r.slot, { title: 'GP appointment', reason: r.reason, doctor: 'Dr. Schneider', createdBy: 'Pulse (Elizabeth asked)' });
      var appt = res.appointment;
      CC.log({ title: 'Booked GP appointment with Dr. Schneider', level: 'yellow', informed: true, undo: { type: 'appointment', id: appt.id },
        summary: CC.fmt.spoken(appt.time) + ' – confirmed by ' + r.approvedBy + ' (1 click).',
        why: 'Elizabeth chose the slot and confirmed it after the read-back; the clinic approved the structured request.' });
      CC.link.post('appt.booked', { id: appt.id, patient: w.senior.name, time: appt.time, title: appt.title, reqId: r.id });
      feed('✅ Appointment confirmed: ' + slotText(appt.time) + ', Dr. Schneider\'s clinic');
      CC.tellRelative('✅ Appointment booked for Elizabeth: ' + slotText(appt.time) + ', ' + CC.practices.gp.name + '.', 'yellow', 'appointments');
      var c = w.call;
      if (!c || c.requestId !== reqId) { CC.say('Your appointment with Dr. Schneider is confirmed for ' + slotText(appt.time) + '.'); return; }
      c.appt = appt.id; c.actions.push('appointment booked');
      var leave = appt.time - 45 * CC.MIN;
      c.step = 'transport';
      say('Elizabeth, your appointment with Dr. Schneider has been booked for ' + slotText(appt.time) + '. This is your usual family doctor. ' +
        'Your insurance details have already been verified, and the clinic already has the documents needed for your visit. ' +
        'You do not need to prepare or bring any paperwork – please only remember your health insurance card. ' +
        'To arrive comfortably, I recommend leaving home around ' + CC.fmt.time(leave) + '. That includes extra time in case the tram is delayed. ' +
        'Would you like to use public transport, or shall I arrange a door-to-door ride?');
    },

    transport: function (t) {
      var w = W(); var c = w.call;
      var appt = w.appointments.filter(function (a) { return a.id === c.appt; })[0];
      if (RX.door.test(t)) {
        var q = CC.services.quoteTransport(w, appt);
        q.provider = 'Erfurt mobility taxi'; q.vehicle = 'Car, driver helps to the door';
        if (!act('book_transport', { requestedBy: 'senior', cost: q.price }).allowed) { c.step = 'reminders'; return; }
        var tr = CC.services.bookTransport(w, appt, q);
        c.actions.push('ride booked');
        CC.log({ title: 'Booked a door-to-door ride', level: 'yellow', informed: true, undo: { type: 'transport', id: tr.id },
          summary: tr.provider + ', pick-up ' + CC.fmt.time(tr.pickup) + ', ' + CC.fmt.euro(tr.price) + '.',
          why: 'Rides are within Elizabeth\'s pre-authorised permissions and cost limit. The clinic is not told about the ride.' });
        feed('🚕 Ride booked: pick-up ' + CC.fmt.time(tr.pickup));
        CC.tellRelative('🚕 Ride booked for Elizabeth: pick-up ' + CC.fmt.time(tr.pickup) + ' at home.', 'yellow', 'rides');
        c.step = 'reminders';
        say('I have arranged a mobility taxi. It will pick you up at your front door at ' + CC.fmt.time(tr.pickup) + ' and bring you to the clinic. ' +
          'Would you like me to remind you one day before your appointment, and again on the morning of the appointment?');
        return;
      }
      if (RX.publicT.test(t)) {
        c.step = 'reminders';
        say('Fine. Tram line 3 runs from your stop every 10 minutes. Leave home at ' + CC.fmt.time(appt.time - 45 * CC.MIN) +
          ' – that includes your walk and some buffer. Would you like me to remind you one day before, and again on the morning of the appointment?');
        return;
      }
      say('Would you prefer public transport, or a door-to-door ride?');
    },

    reminders: function (t) {
      var w = W(); var c = w.call;
      var appt = w.appointments.filter(function (a) { return a.id === c.appt; })[0];
      var yes = RX.yes.test(t);
      if (appt) appt.reminderPref = yes;
      CC.log({ title: yes ? 'Reminders agreed: day before + morning of' : 'No reminders wanted', level: 'green',
        why: 'Elizabeth decides how often Pulse calls – so calls help instead of intruding.' });
      var guide = w.epa.docs.filter(function (d) { return d.id === 'e1'; })[0];
      c.step = 'listen'; c.category = 'Wrapping up';
      say((yes ? 'I will call you the day before and on the morning of your appointment. ' : 'All right, no reminders. ') +
        'According to Dr. Schneider\'s earlier guidance: when you feel like this, rest, drink enough and keep taking your prescribed medication. ' +
        'This is not a diagnosis – just what your doctor already wrote down. If your symptoms get much worse, call me or 112. Is there anything else I can do for you?');
      return guide;
    },

    // 3. On the way: missed the bus (feature phone)
    delayStart: function () {
      var w = W(); var c = w.call;
      var appt = w.appointments.filter(function (a) { return a.status === 'booked' && a.time > w.now - CC.HOUR; })
        .sort(function (a, b) { return a.time - b.time; })[0];
      c.category = 'Delay on the way';
      if (!appt) { say('I cannot see an appointment today, Elizabeth. Is there something else I can help with?'); return; }
      c.delayAppt = appt.id; c.step = 'delayConfirm';
      feed('Conversation category: delay on the way to ' + CC.practices[appt.practiceId].name);
      say('I see you might be travelling to your appointment at ' + CC.fmt.time(appt.time) + '. The next connection arrives fifteen minutes later. ' +
        'I can inform the clinic that you may be a little late. Would you like me to do that?');
    },

    delayConfirm: function (t) {
      var w = W(); var c = w.call;
      c.step = 'listen';
      if (!RX.yes.test(t)) { say('All right, I will not contact the clinic. Travel safely, Elizabeth.'); return; }
      if (!act('message_practice', { requestedBy: 'senior' }).allowed) return;
      var appt = w.appointments.filter(function (a) { return a.id === c.delayAppt; })[0];
      var eta = appt.time + 12 * CC.MIN;
      appt.eta = eta;
      CC.link.post('eta.update', { apptId: appt.id, patient: w.senior.name, time: appt.time, eta: eta, note: 'Missed connecting bus – next connection 15 min later' });
      c.actions.push('clinic informed of delay');
      CC.log({ title: 'Informed the clinic: about 12 minutes late', level: 'yellow', informed: true,
        summary: 'New arrival estimate ' + CC.fmt.time(eta) + '.', why: 'Elizabeth agreed. The clinic gets only the new arrival time – not where she is or how she travels.' });
      feed('⚠ Delayed in transit · clinic informed · expected arrival ' + CC.fmt.time(eta));
      CC.tellRelative('⚠ Elizabeth is delayed in transit. Clinic informed. Expected arrival ' + CC.fmt.time(eta) + '.', 'yellow', 'appointments');
      say('Done. The clinic knows you will arrive around ' + CC.fmt.time(eta) + '. Take your time, Elizabeth.');
    },

    // 4. After the consultation: new clinical information → support programmes → home-care application
    report: function (text, from) {
      var w = W();
      w.epa.docs.push({ id: CC.uid('e'), date: w.now, from: from || 'Klinikum Erfurt – Oncology', type: 'Physician report', title: 'Treatment update',
        summary: text || 'Chemotherapy intensified: additional medication, more frequent monitoring. Additional care needs at home likely.' });
      CC.log({ title: 'New clinical information received', level: 'green', summary: text,
        why: 'The physician\'s report arrived in the ePA. Pulse checks which administrative support may now apply – it gives no medical advice.' });
      CC.tellRelative('New clinical information received for Elizabeth: ✅ Updated physician report ✅ Chemotherapy treatment adjusted ✅ Additional care needs identified ✅ Potential eligibility for support programmes detected', 'yellow', 'healthDetails');
      feed('New clinical information received → Pulse checks support programmes');
      var eve = new Date(w.now); eve.setHours(18, 0, 0, 0);
      if (eve.getTime() > w.now) w.now = eve.getTime();
      J.ring('support', 'Hello Elizabeth, this is Pulse. Following today\'s consultation, new treatment requirements have been recorded. ' +
        'I have looked at support programmes and services that may help you. Would you like me to explain them to you, or should I only send a summary to Anna?',
        { category: 'Support programmes after the consultation' });
    },

    PROGRAMMES: [
      'Cover for taxi trips to chemotherapy (with a prescription from the clinic)',
      'Home-care assistance from the care insurance (Pflegekasse)',
      'Cancer support groups in Erfurt',
      'Psycho-oncological counselling',
      'Community wellness programmes for patients',
      'Rehabilitation after treatment (oncological rehab)'
    ],

    support: function (t) {
      var w = W(); var c = w.call;
      var list = J.PROGRAMMES.map(function (p, i) { return (i + 1) + '. ' + p; }).join('; ');
      if (RX.summary.test(t) && !RX.explain.test(t)) {
        CC.tellRelative('Support programmes that may help Elizabeth (administrative guidance, not medical advice): ' + list + '.', 'green');
        c.actions.push('summary sent to Anna');
        say('I have sent a summary to Anna.');
      } else {
        say('There are six that may fit: ' + list + '. This is administrative guidance about your rights and options – not medical advice. The insurer checks the details.');
      }
      c.step = 'homecare';
      CC.log({ title: 'Explained possible support programmes', level: 'green', summary: J.PROGRAMMES.join(' · '), why: 'Proactive: new treatment needs often mean new entitlements that people miss.' });
      setTimeout(function () { if (W().call && W().call.step === 'homecare') say('Would you like me to prepare an application for home-care assistance?'); }, 300);
    },

    homecare: function (t) {
      var w = W(); var c = w.call;
      c.step = 'listen';
      if (!RX.yes.test(t)) { say('All right. You can ask me about it any time.'); return; }
      c.actions.push('home-care application drafted');
      say('I will prepare it with the information I already have, so you do not need to give it again. Nothing is sent: first Anna reviews it, and then I ask you.');
      CC.agent.enqueue(CC.plans.homeCare(w));
    },

    // 5. Refill check: 60 tablets ÷ 2 a day ≈ 30 days → call on day 27. Never assumes doses were taken.
    refillCall: function (m) {
      var w = W();
      w.fired['refill:' + m.id + ':' + (m.packStart || 0)] = true;
      J.ring('refill', 'Hello Elizabeth, this is Pulse. Based on your prescription schedule, your ' + m.drug + ' may run low within the next few days. Is that correct?',
        { category: 'Refill check (' + m.drug + ')', medId: m.id });
    },

    refillAnswer: function (t) {
      var w = W(); var c = w.call;
      var m = CC.health.med(w, c.data.medId);
      c.step = 'listen';
      if (!RX.yes.test(t)) {
        CC.log({ title: 'Refill not needed yet', level: 'green', why: 'Elizabeth says she still has enough. Pulse never assumes doses were taken – it asks.' });
        say('Thank you, then I will not order anything. I will check with you again in a few days.');
        return;
      }
      var plan = CC.plans.repeatPrescription(w, m, 'Elizabeth confirmed her ' + m.drug + ' is running low (day ' + CC.health.refillDay(m) + ' of ' + CC.health.packDays(m) + ').');
      plan.proactive = true;
      CC.agent.enqueue(plan).then(function () {
        var req = { id: CC.uid('rx'), kind: 'prescription', status: 'pending', createdAt: W().now, patient: w.senior.name, born: w.senior.born,
          drug: m.drug + ' ' + m.strength, prescriber: m.prescribedBy, plan: m.dose + ', ' + m.perDay + '× a day', pack: m.packSize + ' tablets' };
        w.clinic.requests.push(req);
        CC.link.post('rx.request', req);
      });
      say('Thank you. I will ask ' + m.prescribedBy + ' for a new e-prescription. The pharmacy at the Domplatz has it in stock – you can collect it with your health card, or Anna can.');
    },

    rxApproved: function (id) {
      var w = W();
      var r = w.clinic.requests.filter(function (x) { return x.id === id; })[0];
      if (!r) return;
      r.status = 'approved';
      CC.log({ title: 'Repeat e-prescription issued', level: 'green', summary: r.drug + ' – ready at the pharmacy with the health card.', why: 'The clinic approved the request.' });
      CC.tellRelative('💊 New e-prescription for Elizabeth\'s ' + r.drug + ' is ready at the pharmacy.', 'green', 'medication');
      CC.say('Good news, Elizabeth: your new prescription for ' + r.drug + ' is ready at the pharmacy.');
    }
  };

  // Home-care application plan (bonus question: Proactive Document Assistant + dual consent).
  CC.tools.identify_homecare = function (w) {
    var docs = [{
      key: 'homecare', title: 'Application for home-care assistance (Pflegesachleistung)', to: 'Pflegekasse (Musterkasse)',
      why: 'Intensified chemotherapy → more help needed at home. Funded through the care insurance.',
      prefilled: ['Identity and insurance number (from onboarding)', 'Current care level: ' + w.senior.careLevel, 'Treating physicians: Dr. Schneider, Dr. Lange',
        'Updated physician report (' + CC.fmt.day(w.now) + ')'],
      missing: ['Short description of daily difficulties (Anna can add it)']
    }];
    return { data: docs, summary: 'Eligibility looks likely for: ' + docs[0].title + '. Prepared from data already held.' };
  };

  CC.plans.homeCare = function (w) {
    return {
      id: CC.uid('plan'), title: 'Home-care assistance application', requestedBy: 'senior',
      steps: [
        { action: 'inform', tool: 'identify_homecare', label: 'Check eligibility for home-care assistance', saveAs: 'identify_documents',
          why: 'New clinical information: additional care needs. Proactive Document Assistant.' },
        { action: 'draft_document', tool: 'draft_documents', label: 'Draft the application with data already held (not sent)',
          why: 'Elizabeth does not have to repeat information she already gave.', args: function (ctx) { return { docs: ctx.identify_documents }; } },
        { action: 'submit_application', tool: 'submit_documents', label: 'Submit the home-care application to the Pflegekasse',
          why: 'Legal effect and health data – dual consent: Anna reviews first, then Elizabeth decides.',
          approvalText: function () { return 'Submit the application for home-care assistance to the Pflegekasse.'; },
          review: function (a, ctx) {
            var d = ctx.identify_documents[0];
            return {
              title: 'Home-care assistance',
              context: ['Updated physician report', 'Chemotherapy treatment adjusted', 'Additional care needs identified', 'Potential eligibility for support programmes detected'],
              prefilled: d.prefilled, missing: d.missing, to: d.to,
              benefit: 'Professional help at home several times a week (amount set by the care insurance)',
              costs: 'Based on the information available, there are no personal costs. The programme is funded through existing public support provisions.'
            };
          },
          args: function (ctx) { return { docIds: ctx.draft_documents }; } },
        { action: 'notify_relative', tool: 'notify_relative', label: 'Update Anna', why: 'Application submitted.',
          args: function () { return { level: 'red', text: 'Home-care application for Elizabeth submitted to the Pflegekasse. Decision usually within 25 working days.' }; } }
      ],
      onDone: function () { CC.say('Your application has been submitted, Elizabeth. I will tell you and Anna as soon as the care insurance answers.'); }
    };
  };
})();
