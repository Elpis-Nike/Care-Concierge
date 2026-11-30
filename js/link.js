// Live link between the senior app and the clinic dashboard (same website, two browser windows).
// Uses BroadcastChannel for live messages and localStorage as a mailbox, so a dashboard opened later
// still sees open requests. No server, no real patient data – everything is the fictional demo world.
(function () {
  var CC = window.CC = window.CC || {};
  var NAME = 'pulse-cc';
  var KEY = 'pulse-cc-mailbox';
  var chan = null;
  try { chan = new BroadcastChannel(NAME); } catch (e) { chan = null; }
  var handlers = {};
  var me = 'w' + Math.random().toString(36).slice(2, 8);

  function deliver(msg) {
    if (!msg || msg.from === me) return;
    (handlers[msg.type] || []).forEach(function (fn) { fn(msg.data, msg); });
    (handlers['*'] || []).forEach(function (fn) { fn(msg.type, msg.data, msg); });
  }

  function readBox() {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; }
  }
  function writeBox(box) {
    try { localStorage.setItem(KEY, JSON.stringify(box.slice(-200))); } catch (e) { /* storage blocked: live channel only */ }
  }

  CC.link = {
    available: !!chan,
    post: function (type, data) {
      var msg = { type: type, data: data, from: me, at: Date.now(), id: me + '-' + Math.random().toString(36).slice(2, 8) };
      if (chan) { try { chan.postMessage(msg); } catch (e) { /* ignore */ } }
      if (type !== 'hello') { var box = readBox(); box.push(msg); writeBox(box); }
      return msg;
    },
    on: function (type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    history: function () { return readBox(); },
    clear: function () { writeBox([]); }
  };

  if (chan) chan.onmessage = function (e) { deliver(e.data); };
  // Fallback when BroadcastChannel is missing: the storage event also fires in other windows.
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || chan) return;
    var box = readBox();
    if (box.length) deliver(box[box.length - 1]);
  });
})();
