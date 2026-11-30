# Pulse Care Concierge – showcase app + Doctor's Dashboard (DFC #7 prototype)

A proactive, voice-first AI agent for seniors that **acts** within a **digital Vollmacht**, through four channels:
- **Pulse Home:** our own voice-only speaker with one big button and no screen. It also speaks reminders on its own.
- **Landline**
- **Feature phone**
- **App**

It:
- books appointments, including with a doctor the senior chooses
- arranges rides
- prepares paperwork
- reminds the senior of tablets, procedures and appointments
- keeps chosen contacts informed

Every action passes a rule engine (the traffic light) before it runs. All data is fictional.

There are three interfaces:
1. **Elizabeth (80, Erfurt, no smartphone):** the "Me" tab simulates what she **hears** on her Pulse Home speaker, landline or feature phone. Pick the channel at the top of the screen; the demo button **🔘 Talk via Pulse Home** starts a conversation on the speaker.
2. **Anna (her daughter):** the Family Companion App, under the "Anna" tab. It shows the live call, a timeline, reviews and dual consent.
3. **The clinic:** `dashboard.html` (Pulse Doctor's Dashboard). It handles structured requests, 1-click approval, the calendar, arrivals and delays, the consented patient record, prescriptions and demand planning.

**Live demo link for the jury:** `https://elpis-nike.github.io/Care-Concierge/demo.html`. It shows the app and the dashboard side by side, already connected. On a phone it shows two buttons instead.

## Elizabeth's day – demo with app + dashboard (about 6 minutes)
Open `index.html` **and** `dashboard.html` side by side **in the same browser**, from the GitHub Pages address or `python -m http.server`. They talk to each other live; the dashboard header shows "connected".

1. **☎ 1. Call Pulse:**
   - Pulse says it is an AI.
   - Caller ID recognises her landline. Pulse asks for **her name and her daughter's name**.
   - Say: *"I don't feel very well, I am short of breath… I should see my doctor."* Safety screening finds no red flags, so it treats this as routine.
2. Pulse offers **3 appointments**. Tick **"noisy line"** and choose *Thursday*: Pulse hears another day, **reads it back**, and you correct it. Nothing is booked before your "yes".
3. The **dashboard** receives a structured request: reason, GP on file, insurance ✓, records ✓, **no transport data**. Click **✓ Approve (1 click)**.
4. Pulse confirms: *"No paperwork – just bring your insurance card"*, and suggests when to leave home. It then asks *"public transport or door-to-door?"* (it books a taxi) and *"reminders the day before and that morning?"*.
5. Open the **Anna** tab: the live call, the category, the actions, and a timeline where every step is logged. The transcript only appears if Elizabeth allows it (Settings → consent checklist).
6. **🚌 2. Missed the bus:** a call from her feature phone. Pulse informs the clinic, and the **dashboard shows the new arrival time**. Anna sees "⚠ delayed · clinic informed".
7. **🩺 3. Physician report** (or **Post updated report** on the dashboard):
   - Pulse calls in the evening, explains **6 support programmes** (administrative guidance, not medical advice), and drafts the **home-care application**.
   - **Dual consent:** Anna reviews it in her tab (context, missing evidence, upload) and gives **consent 1 of 2**. Then Pulse asks Elizabeth: *"No personal costs. Shall I submit it?"* Her yes is **consent 2 of 2**.
8. **💊 4. Day 27 refill check:** 60 tablets ÷ 2 a day ≈ 30 days.
   - Pulse **asks** whether supply is running low; it never assumes doses were taken.
   - The request appears on the dashboard. Click **Issue e-prescription**.
9. Say *"I have chest pain"*: nothing is booked. Pulse says **112**, and Anna is alerted. Say a crisis sentence: Pulse gives the **TelefonSeelsorge** numbers (0800 111 0 111 / 0800 111 0 222).

Without the app open, the dashboard's **▶ Simulate patient requests** button fills it on its own.

## Try it on the PC
- Double-click `index.html`. It opens in Chrome or Edge.
- The **demo controls** panel on the right lets you move time forward and trigger events.
- When opened as a local file, the microphone and installing as an app don't work. Use the typing button ⌨ or the phrase buttons instead. Voice works once the app is online (see below).
- **App ↔ dashboard link:** this works best from a web address (GitHub Pages or `python -m http.server 8000` in this folder, then `http://localhost:8000`). Some browsers keep local files apart, and then the dashboard waits; use its **Simulate** button.

## Earlier demo story (app channel, about 4 minutes)
1. **⏭ Next event:** a referral arrives. The agent books a cardiologist and a car on its own (🟡), and Anna's phone is notified.
2. **Log → Why?** Shows the reason, the rule check, and the AI-to-AI call. The agent says it is an AI and shares only basic admin data.
3. **💊 Tablets due now:** the agent reminds Elizabeth. Say or tap **"taken"**.
4. **⏰ Missed dose:** Anna is informed, Peter is not, because that is what Elizabeth chose.
5. Say **"Can I take two tablets?"** The agent refuses to change a dose and offers to send the question to the doctor.
6. **📅 Live through next appointment:** contacts get messages before, during and after. Open **Health** to see the new report in the ePA.
7. Say **"Which cardiologists are there?"**, then **"Book Dr. Hoffmann"** (free choice of doctor).
8. **Health tab:**
   - Switch off ePA access, then say **"What did the doctor write?"**. The request is blocked.
   - Change what Peter may learn.
9. **💊 Treatment plan letter:** the Document Assistant drafts forms and waits for a 🔴 OK.

## How it is built
| File | Role |
|---|---|
| `js/world.js` | Simulated world: Elizabeth, contacts, Vollmacht, medication plan, ePA, appointments, timeline |
| `js/services.js` | Mock clinics, doctor directory, transport, insurer, document catalogue |
| `js/policy.js` | **Rule engine**: traffic light, cost limit, Vollmacht permissions, ePA consent. It has **no "change dose" action** |
| `js/agent.js` | Runs multi-step plans, approvals, undo, audit log |
| `js/health.js` | Medication reminders and dose log, repeat prescriptions, ePA reading, contact notifications |
| `js/brain.js` | **Swappable agent brain**: rule-based now, so an LLM can plug in later |
| `js/proactive.js` | Proactive engine: letters, rides, tablets, procedures, appointment reminders, before/during/after messages |
| `js/voice.js`, `js/ui.js`, `js/app.js` | Speech in and out, screens, wiring |
| `js/journey.js` | **Elizabeth's phone journey**: caller ID + name check, safety screening, 3 slots, confirmation loop, structured clinic request (no transport data), ride, reminders, delay, support programmes, refill check, home-care application |
| `js/link.js` | Live link between app and dashboard (BroadcastChannel + localStorage mailbox; no server) |
| `dashboard.html`, `js/dashboard.js`, `css/dashboard.css` | **Pulse Doctor's Dashboard**: requests, 1-click approval, calendar, arrivals/ETA, consented record, prescriptions, clinical updates, demand chart (simulated) |

**Tested (30 Nov 2026):**
- **38 automated logic checks pass.** They cover the name + caretaker identity check, emergency words never being booked, the misheard day never being booked without confirmation, no transport data in clinic requests, the 60 ÷ 2 = 30 → day-27 refill call, dual consent (Elizabeth alone cannot submit before Anna), the ePA blocked without consent, and no dose-change action existing.
- **End-to-end:** the app and dashboard were run side by side in Edge with no script errors.

---

## Run it on an Android phone

The app needs an **https** web address on the phone, because the microphone and "install as app" only work on secure pages. GitHub Pages provides one for free. Setup takes about 10 minutes, once.

### 1. Put the app online (on the PC)
1. Go to **https://github.com** and create a free account. Confirm your email.
2. Click **+** (top right) → **New repository**.
   - Name: `care-concierge`
   - Visibility: **Public** (free GitHub Pages needs a public repository; the app contains only fictional data)
   - Click **Create repository**.
3. On the new page, click **"uploading an existing file"**.
4. Open the folder `output\dfc-2027\app` in Windows Explorer. Select **everything inside it**: `index.html`, `dashboard.html`, `manifest.webmanifest`, `sw.js`, `README.md`, and the folders `css`, `js` and `icons`. Drag it all into the browser window.
   - Drag the **contents** of the folder, not the `app` folder itself. `index.html` must sit at the top level.
5. Click **Commit changes**.
6. Go to **Settings → Pages** (left menu). Under **Branch**, choose `main` and `/ (root)`, then click **Save**.
7. Wait 1–2 minutes and reload the page. Your address appears at the top, for example **`https://YOUR-USERNAME.github.io/care-concierge/`**.

### 2. Open and install it on the phone
1. On the phone, open **Chrome**. Samsung Internet also works, but Chrome is best for voice.
2. Type the address from step 7.
3. The app opens. Tap **Next** through the welcome screens.
4. Tap **"Tap and speak"**. When Chrome asks for the microphone, tap **Allow**.
5. Install it on the home screen: tap **⋮** (top right) → **Add to home screen** → **Install**.
6. The **Pulse** icon is now on your home screen. It opens full screen, like a real app. Once opened, it also works **offline**, which is useful at the pitch.

### 3. Tips for the demo on the phone
- **Demo controls:** the dark **"Demo controls"** button (top right) opens the panel with the time and event buttons.
- **Voice:** speak English, in short sentences, for example "What is coming up?", "taken", "Book Dr. Hoffmann". If voice fails, use the ⌨ button.
- **Sound:** turn the phone's media volume up so the spoken replies are heard. If the room is loud, switch on **Settings → Hearing support** for large captions.
- **Fresh start:** use **↺ Restart demo** at the bottom of the demo panel.

### 4. Updating the app later
1. On GitHub, open the repository → **Add file → Upload files**.
2. Drag in the changed files and click **Commit changes**.
3. Wait a minute. On the phone, open the app twice: the first time it loads the new version in the background, and the second time shows it. The version number in `sw.js` (`pulse-care-concierge-v4`) tells the phone that something changed.

### If something doesn't work
| Problem | Fix |
|---|---|
| Page shows "404" | Wait 2 minutes after enabling Pages. Check that `index.html` is at the top level of the repository, not inside an `app` folder |
| Microphone does nothing | Chrome → ⋮ → Settings → Site settings → Microphone → allow your github.io address. Make sure the address starts with **https** |
| No "Install" option | Open the page once fully and wait a few seconds; then ⋮ → Add to home screen |
| No spoken replies | Turn up media volume; check that **Settings → Silent mode** is off |
