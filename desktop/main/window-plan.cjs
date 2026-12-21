// Rust owns the timer and decides when to run. This adapter reports policy
// changes, executes one command at a time and mirrors the deadline for display.
module.exports = function windowPlan({ prefs, persist, sync, visible, battery, error }, send) {
  const settings = {
    automatic: prefs?.automatic === true, background: prefs?.background === true,
    minutes: [1,5,15,30].includes(prefs?.minutes) ? prefs.minutes : 5,
  };
  let lastStart = Number.isSafeInteger(prefs?.lastStart) ? prefs.lastStart : 0;
  let blocked = true, closed = false, running, latest, manual;
  function publish() {
    if (!closed) send('policy ' + JSON.stringify({
      ...settings, battery:battery(), blocked, visible:visible(), lastStart,
    }));
  }
  function receive(line) {
    if (closed) return;
    if (line === 'join' || line === 'denied') {
      // A timer may already have started (and even completed) this request.
      manual?.resolve(line === 'join' && latest ? latest : error('PAUSED'));
      manual = null;
      return;
    }
    const [command,raw,kind] = line.split(' ');
    const stamp = Number(raw);
    if (running || !Number.isSafeInteger(stamp) || stamp <= 0) return;
    if (command === 'anchor') {
      lastStart = stamp;
      try { persist(settings); } catch { /* retain the in-memory deadline */ }
      publish();
      return;
    }
    // A minimize, pause or preference change can cross an automatic command.
    if (blocked || (kind !== 'manual' && (!settings.automatic ||
        (!visible() && (kind === 'visible' || !settings.background))))) {
      latest = Promise.resolve(error('PAUSED'));
      publish();
      send('skipped');
      return;
    }
    lastStart = stamp;
    latest = running = Promise.resolve().then(sync).catch(() => error('DATA_UNAVAILABLE')).finally(() => {
      running = null;
      if (closed) return;
      publish();
      send('finished');
    });
  }
  return {
    receive, publish,
    set(key,value) {
      const next = {...settings, [key]:value};
      persist(next);
      Object.assign(settings,next);
      publish();
    },
    gate(stop) { blocked = stop; publish(); },
    opened() { if (!closed && !blocked) send('opened'); },
    run() {
      if (closed || blocked) return Promise.resolve(error('PAUSED'));
      if (running) return running;
      if (!manual) {
        manual = Promise.withResolvers();
        send('manual');
      }
      return manual.promise;
    },
    lastStart: () => lastStart,
    status() {
      const syncing = !!(running || manual);
      const next = !settings.automatic || blocked || syncing ? null :
        lastStart && lastStart <= Date.now() ? lastStart + settings.minutes * 60000 : 0;
      return {...settings, syncing, next};
    },
    close() {
      closed = true;
      manual?.resolve(error('UNAVAILABLE'));
      manual = null;
      return running;
    },
  };
};

// Same rule as Policy::finish when the windowless worker owns the task.
module.exports.anchor = (start, end, minutes) =>
  end < start || end - start >= minutes * 60000 ? end : start;
