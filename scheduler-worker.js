'use strict';
let timerId = 0;
let intervalMs = 25;

self.onmessage = function(e) {
  const msg = e.data || {};
  if (msg.cmd === 'start') {
    if (typeof msg.intervalMs === 'number' && msg.intervalMs >= 10 && msg.intervalMs <= 200) {
      intervalMs = msg.intervalMs;
    }
    clearInterval(timerId);
    timerId = setInterval(() => {
      self.postMessage({ type: 'tick', now: Date.now() });
    }, intervalMs);
  } else if (msg.cmd === 'stop') {
    clearInterval(timerId);
    timerId = 0;
  } else if (msg.cmd === 'setInterval') {
    if (typeof msg.intervalMs === 'number' && msg.intervalMs >= 10 && msg.intervalMs <= 200) {
      intervalMs = msg.intervalMs;
      if (timerId) {
        clearInterval(timerId);
        timerId = setInterval(() => {
          self.postMessage({ type: 'tick', now: Date.now() });
        }, intervalMs);
      }
    }
  }
};
