(() => {
  'use strict';
  const CATEGORIES = ['Streaming','Music','Software','Fitness','Gaming','News','Cloud','Other'];
  const CYCLES = ['monthly','yearly','weekly'];
  const MAX_SUBSCRIPTIONS = 5000;

  function fail(message) { throw new Error(message); }
  function validDateParts(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return {year, month, day};
  }
  function localDate(year, monthIndex, day) {
    const date = new Date(0);
    date.setHours(0, 0, 0, 0);
    date.setFullYear(year, monthIndex, day);
    return date;
  }
  function makeId() {
    return globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  function normalizeSub(raw, index = 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail(`Subscription ${index + 1} is not an object.`);
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    if (!name || name.length > 80) fail(`Subscription ${index + 1} needs a name of 1–80 characters.`);
    if (typeof raw.price !== 'number' || !Number.isFinite(raw.price) || raw.price < 0 || raw.price > 1e9) fail(`Subscription “${name}” has an invalid price.`);
    if (!CYCLES.includes(raw.cycle)) fail(`Subscription “${name}” has an invalid billing cycle.`);
    if (!CATEGORIES.includes(raw.category)) fail(`Subscription “${name}” has an invalid category.`);
    if (!validDateParts(raw.date)) fail(`Subscription “${name}” has an invalid payment date.`);
    if (raw.paused !== undefined && typeof raw.paused !== 'boolean') fail(`Subscription “${name}” has an invalid paused value.`);
    if (raw.id !== undefined && (typeof raw.id !== 'string' || !raw.id.trim() || raw.id.length > 80)) fail(`Subscription “${name}” has an invalid ID.`);
    const id = raw.id || `import-${index}-${makeId()}`;
    return {id, name, price:raw.price, cycle:raw.cycle, category:raw.category, date:raw.date, paused:raw.paused === true};
  }
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('Backup must be a JSON object containing a subscriptions array.');
    if (!Array.isArray(raw.subs)) fail('Backup must contain a subscriptions array.');
    if (raw.subs.length > MAX_SUBSCRIPTIONS) fail(`A maximum of ${MAX_SUBSCRIPTIONS} subscriptions is supported.`);
    const subs = raw.subs.map(normalizeSub);
    const ids = new Set();
    for (const sub of subs) {
      if (ids.has(sub.id)) fail(`Duplicate subscription ID: ${sub.id}`);
      ids.add(sub.id);
    }
    const budget = raw.budget === undefined ? 0 : raw.budget;
    if (typeof budget !== 'number' || !Number.isFinite(budget) || budget < 0 || budget > 1e12) fail('Backup has an invalid monthly budget.');
    return {subs, budget, currency:'UGX'};
  }
  function parseImportText(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (_) { fail('That file is not valid JSON. Nothing was imported.'); }
    const raw = Array.isArray(parsed) ? {subs:parsed, budget:0} : parsed;
    return normalizeState(raw);
  }
  function nextRenewalDate(sub, today = new Date()) {
    const start = validDateParts(sub.date);
    if (!start) fail('Invalid subscription date.');
    const startOrdinal = Date.UTC(start.year, start.month - 1, start.day) / 86400000;
    const todayOrdinal = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000;
    let result;
    if (sub.cycle === 'weekly') {
      const weeks = Math.max(0, Math.ceil((todayOrdinal - startOrdinal) / 7));
      const date = new Date((startOrdinal + weeks * 7) * 86400000);
      result = localDate(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    } else if (sub.cycle === 'monthly') {
      const startMonth = start.year * 12 + start.month - 1;
      let interval = Math.max(0, today.getFullYear() * 12 + today.getMonth() - startMonth);
      for (;;) {
        const absolute = startMonth + interval;
        const year = Math.floor(absolute / 12), month = absolute % 12;
        const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        result = localDate(year, month, Math.min(start.day, lastDay));
        if (Date.UTC(result.getFullYear(), result.getMonth(), result.getDate()) / 86400000 >= todayOrdinal) break;
        interval += 1;
      }
    } else if (sub.cycle === 'yearly') {
      let interval = Math.max(0, today.getFullYear() - start.year);
      for (;;) {
        const year = start.year + interval;
        const lastDay = new Date(Date.UTC(year, start.month, 0)).getUTCDate();
        result = localDate(year, start.month - 1, Math.min(start.day, lastDay));
        if (Date.UTC(result.getFullYear(), result.getMonth(), result.getDate()) / 86400000 >= todayOrdinal) break;
        interval += 1;
      }
    } else fail('Invalid billing cycle.');
    return result;
  }

  const api = {CATEGORIES, CYCLES, MAX_SUBSCRIPTIONS, makeId, normalizeSub, normalizeState, parseImportText, nextRenewalDate};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.SUBSNAP_CORE = api;
})();
