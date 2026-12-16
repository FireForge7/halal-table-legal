(function () {
  'use strict';
  var root = document.getElementById('area');
  if (!root) return;
  var LIVE = window.HALAL_TABLE_LIVE || null;
  var LABELS = {"certified":{"en":"Certified halal","ar":"حلال معتمد","svg":"<svg class=\"icon\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 3l7 3v5c0 4.6-3 8.4-7 10-4-1.6-7-5.4-7-10V6l7-3z\"/><path d=\"M9 12l2 2 4-4\"/></svg>"},"community_confirmed":{"en":"Community confirmed","ar":"مؤكد من المجتمع","svg":"<svg class=\"icon\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"9\" cy=\"8\" r=\"3\"/><path d=\"M3.5 19c.6-3 2.8-5 5.5-5s4.9 2 5.5 5\"/><circle cx=\"17\" cy=\"9\" r=\"2.4\"/><path d=\"M15.5 14.2c2.3.3 4 2.1 4.5 4.8\"/></svg>"},"unverified":{"en":"Not yet verified","ar":"غير مؤكد","svg":"<svg class=\"icon\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.6\"/><path d=\"M12 17.2h.01\"/></svg>"},"disputed":{"en":"Disputed","ar":"محل خلاف","svg":"<svg class=\"icon\" width=\"22\" height=\"22\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7.5v5.5\"/><path d=\"M12 16.4h.01\"/></svg>"}};
  var STALE_MS = 3 * 24 * 60 * 60 * 1000;
  var PLACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var CERT_HOSTS = /^https:\/\/(www\.hfsaa\.org|hmsusa\.org)\//;
  function clean(s) { return typeof s === 'string' ? s.trim() : ''; }
  function day(ms) { return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); }
  function read(query) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
    return fetch(LIVE.url + '/rest/v1/' + query, { headers: { apikey: LIVE.key, Authorization: 'Bearer ' + LIVE.key, Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) { clearTimeout(timer); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); },
        function (e) { clearTimeout(timer); throw e; });
  }

  // One place's label, or none. Certified only with its certifier.
  function show(item, row) {
    var slot = item.querySelector('[data-f="label"]');
    slot.textContent = '';
    item.removeAttribute('data-shown');
    var meta = row && LABELS[row.halal_status];
    var certifier = row && typeof row.certification_body === 'string' ? row.certification_body.trim() : '';
    if (!meta || (row.halal_status === 'certified' && !certifier)) return;
    var pill = document.createElement('span');
    pill.className = 'pill small ' + (row.halal_status === 'community_confirmed' ? 'confirmed' : row.halal_status);
    pill.innerHTML = meta.svg; // a fixed icon from this script, never data
    pill.appendChild(document.createTextNode(meta.en));
    var sep = document.createElement('span'); sep.className = 'sep'; sep.setAttribute('aria-hidden', 'true'); sep.textContent = '|';
    var ar = document.createElement('span'); ar.className = 'ar'; ar.lang = 'ar'; ar.textContent = meta.ar;
    pill.appendChild(sep); pill.appendChild(ar);
    slot.appendChild(pill);
    if (row.halal_status === 'certified') {
      var by = document.createElement('span'); by.className = 'area-certifier';
      var url = typeof row.certificate_url === 'string' ? row.certificate_url.trim() : '';
      if (CERT_HOSTS.test(url)) {
        var a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.textContent = certifier; by.appendChild(a);
      } else {
        by.textContent = certifier;
      }
      slot.appendChild(by);
    }
    item.setAttribute('data-shown', row.halal_status);
  }
  var COLUMNS = "id,halal_status,certification_body,certificate_url";
  var LIST_COLUMNS = "id,name,category,cuisines,address_line1,city,region,postal_code,halal_status,certification_body,certificate_url";
  var CATEGORY = {"restaurant":{"en":"Restaurant"},"cafe":{"en":"Café"},"bakery":{"en":"Bakery"},"food_truck":{"en":"Food truck"},"butcher":{"en":"Halal butcher"},"grocery":{"en":"Grocery"},"caterer":{"en":"Caterer"},"other":{"en":"Other"}};
  // The build's own functions, so a listed place reads as on its page.
  function categoryLine(row) {
  const cat = (CATEGORY[row.category] ?? CATEGORY.other).en;
  const first = Array.isArray(row.cuisines) ? clean(row.cuisines[0]) : '';
  if (!first) return cat;
  const cuisine = first
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
  return `${cat} · ${cuisine}`;
}
  function addressLine(row) {
  const cityRegion = [clean(row.city), clean(row.region)].filter(Boolean).join(', ');
  const tail = [cityRegion, clean(row.postal_code)].filter(Boolean).join(' ');
  return [clean(row.address_line1), tail].filter(Boolean).join(', ');
}
  function postgrestIn(values) {
  return encodeURIComponent(
    'in.(' +
      values
        .map(function (v) {
          return '"' + String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
        })
        .join(',') +
      ')'
  );
}
  function note(text) { var el = root.querySelector('[data-f="note"]'); if (el) el.textContent = text; }

  if (root.getAttribute('data-kind') === 'certified') {
    certifiedList();
    return;
  }

  var items = [].slice.call(root.querySelectorAll('li[data-id]'));
  if (!items.length) return;

  var toggle = null;
  function offerFilter() {
    var certified = items.filter(function (i) { return i.getAttribute('data-shown') === 'certified'; }).length;
    var tools = root.querySelector('[data-f="tools"]');
    if (!tools) return;
    if (!toggle) {
      var label = document.createElement('label'); label.className = 'area-toggle';
      toggle = document.createElement('input'); toggle.type = 'checkbox';
      toggle.addEventListener('change', filter);
      var words = document.createElement('span');
      label.appendChild(toggle); label.appendChild(words);
      tools.appendChild(label);
    }
    toggle.parentNode.lastChild.textContent = 'Certified only (' + certified + ')';
    toggle.disabled = certified === 0;
    if (!certified) toggle.checked = false;
    tools.hidden = false;
    filter();
  }
  function filter() {
    var only = toggle && toggle.checked;
    items.forEach(function (i) { i.hidden = !!only && i.getAttribute('data-shown') !== 'certified'; });
  }

  var built = Date.parse(root.getAttribute('data-built') || '');
  if (isFinite(built) && Date.now() - built <= STALE_MS) {
    items.forEach(function (i) {
      show(i, { halal_status: i.getAttribute('data-status'), certification_body: i.getAttribute('data-certifier'), certificate_url: i.getAttribute('data-cert-url') });
    });
    note('Labels as of ' + day(built) + '. Open a place, or the app, for today’s.');
    offerFilter();
  }

  if (!LIVE || !window.fetch) return;
  var ids = items.map(function (i) { return i.getAttribute('data-id'); }).filter(function (id) { return PLACE_ID.test(id); });
  var chunks = [];
  for (var k = 0; k < ids.length; k += 80) chunks.push(ids.slice(k, k + 80));
  Promise.all(chunks.map(function (chunk) {
    return read('places?select=' + COLUMNS + '&id=in.(' + chunk.join(',') + ')');
  })).then(function (pages) {
    var live = {};
    pages.forEach(function (rows) { (Array.isArray(rows) ? rows : []).forEach(function (r) { live[r.id] = r; }); });
    items.forEach(function (i) {
      var row = live[i.getAttribute('data-id')];
      if (row) { show(i, row); return; }
      // No longer active: say so instead of showing an old label.
      show(i, null);
      i.classList.add('area-gone');
      i.querySelector('[data-f="label"]').textContent = 'No longer listed';
    });
    note('Current labels, read from Halal Table just now.');
    offerFilter();
  }, function () {
    // Keep fresh built-in labels; stale ones were never shown.
  });

  // "Certified halal in X": the HTML lists nothing; this reads the town's
  // certified places live, by the names the town is stored under, and shows
  // each with its certifier. Nothing from the build is ever shown as a label.
  function certifiedList() {
    var list = root.querySelector('[data-f="list"]');
    var city = root.getAttribute('data-city') || '';
    function parse(s) {
      try { var v = JSON.parse(s || '[]'); return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && x; }) : []; } catch (e) { return []; }
    }
    var regions = parse(root.getAttribute('data-regions'));
    var towns = parse(root.getAttribute('data-towns'));
    function item(r) {
      var li = document.createElement('li'); li.className = 'area-place';
      var name = document.createElement('a'); name.className = 'area-name'; name.href = 'place/' + r.id; name.textContent = clean(r.name);
      var kind = document.createElement('span'); kind.className = 'area-kind'; kind.textContent = categoryLine(r);
      li.appendChild(name); li.appendChild(kind);
      var addr = addressLine(r);
      if (addr) { var at = document.createElement('span'); at.className = 'area-addr'; at.textContent = addr; li.appendChild(at); }
      var slot = document.createElement('span'); slot.className = 'area-label'; slot.setAttribute('data-f', 'label'); li.appendChild(slot);
      show(li, r);
      return li;
    }
    function failed() {
      list.textContent = '';
      note('The list could not load just now. Each place’s own page, and the app, show its label.');
      var again = document.createElement('button'); again.type = 'button'; again.className = 'button area-retry'; again.textContent = 'Try again';
      again.addEventListener('click', function () { again.parentNode.removeChild(again); load(); });
      list.parentNode.insertBefore(again, list);
    }
    function load() {
      note('Reading the list from Halal Table…');
      if (!LIVE || !window.fetch || !regions.length || !towns.length) { failed(); return; }
      read('places?select=' + LIST_COLUMNS + '&halal_status=eq.certified&region=' + postgrestIn(regions) + '&city=' + postgrestIn(towns)).then(function (rows) {
        var shown = (Array.isArray(rows) ? rows : []).filter(function (r) {
          return r && PLACE_ID.test(r.id) && r.halal_status === 'certified' && clean(r.certification_body);
        });
        shown.sort(function (a, b) {
          return clean(a.name).localeCompare(clean(b.name), 'en', { sensitivity: 'base' }) || addressLine(a).localeCompare(addressLine(b), 'en') || a.id.localeCompare(b.id);
        });
        list.textContent = '';
        shown.forEach(function (r) { list.appendChild(item(r)); });
        note(shown.length
          ? (shown.length === 1 ? '1 place' : shown.length + ' places') + ', A to Z, read from Halal Table just now.'
          : 'No place in ' + city + ' is on a certifier’s list right now.');
      }, failed);
    }
    load();
  }
})();
