// The simulated world: people, the digital Vollmacht, appointments and the event timeline.
// Everything here is mock data – no real health data is used.
(function () {
  var CC = window.CC;

  CC.createWorld = function () {
    var start = new Date(2026, 10, 16, 8, 0, 0).getTime(); // Monday 16 Nov 2026, 08:00
    var at = function (d, h, m) { return CC.at(start, d, h, m); };

    return {
      start: start,
      now: start,
      paused: false,
      busy: false,
      status: { mode: 'idle', text: 'I am keeping an eye on your appointments and letters.' },

      senior: {
        name: 'Elizabeth Krüger',
        short: 'Elizabeth',
        age: 80,
        born: '12.03.1946',
        city: 'Erfurt',
        insurer: 'Musterkasse (statutory health insurance)',
        insuranceNo: 'M123456789',
        careLevel: 2, // Pflegegrad
        conditions: ['Breast cancer, under chemotherapy', 'High blood pressure'],
        mobility: 'Walks slowly (about 3 km/h), lives alone, has no car',
        walkMinutesToStop: 8,
        hasCar: false,
        // Registered devices: Pulse recognises these numbers (caller ID) – set up once by Anna at onboarding.
        landline: '0361 555 0142',
        featurePhone: '0170 555 0199',
        homeDevice: 'Pulse Home · PH-0142',
        smartphone: false,
        transportPref: 'Door-to-door when unwell, otherwise tram/bus'
      },

      relative: {
        name: 'Anna Krüger',
        short: 'Anna',
        relation: 'daughter',
        city: 'Leipzig'
      },

      consent: {
        senior: true,
        seniorAt: at(-60, 11, 0),
        relative: true,
        relativeAt: at(-60, 18, 30),
        crisisContact: true,
        proactive: true,   // Pulse may call first (reminders, refills, support programmes)
        reactive: true     // Pulse may act on requests (book, rides, paperwork)
      },

      // Onboarding consent checklist (filled once by Anna together with Elizabeth).
      sharing: { appointments: true, rides: true, medication: true, healthDetails: true },
      privacy: { transcript: 'summary' }, // 'summary' = Anna sees action summaries only; 'live' = live transcript

      channel: 'landline',       // 'home' (Pulse Home voice device) | 'app' | 'landline' | 'feature' – Elizabeth has no smartphone
      noisyLine: false,          // demo: background noise makes Pulse mishear a weekday
      call: null,                // the current phone call, if any
      liveFeed: [],              // what Anna's Companion App shows during a call
      clinic: { requests: [], lastSeen: 0 }, // structured requests sent to the clinic dashboard

      // The digital Vollmacht: what Elizabeth has authorised the agent to do on her behalf.
      vollmacht: {
        id: 'VM-2026-0417',
        grantedBy: 'Elizabeth Krüger',
        grantedAt: at(-14, 11, 0),
        validUntil: at(180, 23, 59),
        costLimit: 60, // euros per action without explicit approval
        relativeRole: 'approve', // 'inform' | 'approve' | 'none'
        permissions: {
          remind: true,
          inform: true,
          book_appointment: true,
          reschedule_appointment: true,
          cancel_appointment: true,
          book_transport: true,
          share_admin_data: true,
          share_health_data: true,
          draft_document: true,
          submit_application: true,
          notify_relative: true,
          medication: true,
          request_prescription: true,
          read_health_record: true,
          message_practice: true
        },
        preferences: { earliestHour: 9, latestHour: 15 }
      },

      // Elizabeth's usual practices (used for "my usual cardiologist").
      usual: { gp: 'gp', cardiology: 'cardio', ophthalmology: 'eye', oncology: 'onco' },

      appointments: [
        {
          id: 'ap-1', practiceId: 'gp', title: 'Routine check-up', time: at(3, 10, 30),
          status: 'booked', routine: true, transportId: null, createdBy: 'Elizabeth',
          reason: 'Quarterly check-up (blood pressure)'
        },
        {
          id: 'ap-2', practiceId: 'gp', kind: 'procedure', title: 'Fasting blood test', time: at(4, 8, 30),
          status: 'booked', routine: true, transportId: null, createdBy: 'Dr. Schneider',
          reason: 'Blood count before the next chemotherapy cycle',
          prep: 'Nothing to eat after midnight – water is fine. Take your morning tablets after the blood test, as Dr. Schneider wrote.'
        }
      ],

      // Medication plan exactly as prescribed (structured like the federal medication plan / ePA medication list).
      // The agent reminds and records – it never changes a dose.
      // packSize / perDay let Pulse estimate when a pack runs out (60 tablets ÷ 2 a day ≈ 30 days).
      medPlan: [
        { id: 'm1', drug: 'Ramipril', strength: '5 mg', dose: '1 tablet', times: [8], purpose: 'blood pressure',
          prescribedBy: 'Dr. Schneider (GP)', source: 'Federal medication plan (BMP), issued 02.11.2026', stock: 25, packSize: 100, perDay: 1, rxRequested: false },
        { id: 'm2', drug: 'Ondansetron', strength: '4 mg', dose: '1 tablet', times: [8, 20], purpose: 'nausea during chemotherapy',
          prescribedBy: 'Dr. Lange (oncologist)', source: 'ePA medication list (e-prescription of 03.11.2026)', stock: 60, packSize: 60, perDay: 2, packStart: at(-1, 8, 0), rxRequested: false },
        { id: 'm3', drug: 'Pantoprazole', strength: '20 mg', dose: '1 tablet before breakfast', times: [8], purpose: 'stomach protection',
          prescribedBy: 'Dr. Lange (oncologist)', source: 'ePA medication list (e-prescription of 03.11.2026)', stock: 38, packSize: 50, perDay: 1, rxRequested: false }
      ],
      doses: [],
      rxRequests: [],

      // Electronic patient record (ePA) – read only with Elizabeth's consent, per task, with an access log.
      epa: {
        consent: true,
        docs: [
          { id: 'e1', date: at(-5, 11, 0), from: 'Dr. Schneider (GP)', type: 'Doctor\'s letter', title: 'Quarterly check-up',
            summary: 'Blood pressure slightly high (145/90). Ramipril continued. If tired or short of breath during chemotherapy: rest, drink enough, keep taking prescribed medication; call the clinic if it gets worse.' },
          { id: 'e2', date: at(-30, 9, 0), from: 'Klinikum Erfurt – Oncology', type: 'Treatment plan', title: 'Chemotherapy cycle plan',
            summary: 'Chemotherapy every 3 weeks at the oncology day clinic. Ondansetron against nausea. Blood count before each cycle.' }
        ],
        accessLog: []
      },

      // Emergency and notification contacts – Elizabeth chooses what each person may learn.
      contacts: [
        { id: 'anna', name: 'Anna Krüger', short: 'Anna', relation: 'Daughter', phone: '+49 341 555 0101',
          detail: 'full', stages: { before: true, during: true, after: true }, missedDose: true, emergency: true },
        { id: 'peter', name: 'Peter Schulz', short: 'Peter', relation: 'Neighbour', phone: '+49 361 555 0177',
          detail: 'basic', stages: { before: false, during: true, after: true }, missedDose: false, emergency: true }
      ],
      slotsTaken: {},
      transports: [],
      inbox: [],
      documents: [],
      approvals: [],
      messages: [], // messages to Anna (relative app)
      chat: [], // conversation with Elizabeth
      log: [], // audit log
      plans: {},
      fired: {},

      // Things that will happen in the simulated world, whether or not anyone asks.
      timeline: [
        {
          time: at(1, 9, 0), type: 'referral_received', fired: false,
          data: {
            from: 'Dr. Schneider (GP)', practiceId: 'cardio', specialty: 'cardiology',
            reason: 'Shortness of breath on exertion – cardiology check-up within 4 weeks',
            referralNo: 'UEW-88213'
          }
        }
      ]
    };
  };
})();
