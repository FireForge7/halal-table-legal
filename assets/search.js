(function () {
  'use strict';
  var root = document.getElementById('search');
  if (!root) return;
  var LIVE = window.HALAL_TABLE_LIVE || null;
  var RULES = window.HalalTableSearchRules || null;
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
  function call(name, body) {
    if (!LIVE) return Promise.reject(new Error('no database'));
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 10000);
    return fetch(LIVE.url + '/rest/v1/rpc/' + name, { method: 'POST', headers: { apikey: LIVE.key, Authorization: 'Bearer ' + LIVE.key, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl ? ctrl.signal : undefined })
      .then(function (res) { clearTimeout(timer); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); },
        function (e) { clearTimeout(timer); throw e; })
      .then(function (answer) { if (!answer || !Array.isArray(answer.places)) throw new Error('not an answer'); return answer; });
  }
  function roughly(n) { return Math.round(n * 100) / 100; }
  var CATEGORY = {"restaurant":{"en":"Restaurant","plural":"Restaurants"},"cafe":{"en":"Café","plural":"Cafés"},"bakery":{"en":"Bakery","plural":"Bakeries"},"food_truck":{"en":"Food truck","plural":"Food trucks"},"butcher":{"en":"Halal butcher","plural":"Halal butchers"},"grocery":{"en":"Grocery","plural":"Groceries"},"caterer":{"en":"Caterer","plural":"Caterers"},"other":{"en":"Other","plural":"Other"}};
  var REGION_NAMES = {"AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"Washington DC","FL":"Florida","GA":"Georgia","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"};
  var MOST = 250;
  // The build's own functions, so a result reads as on its place page.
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

  var form = root.querySelector('form');
  var input = form.querySelector('input[name="q"]');
  var list = root.querySelector('[data-f="list"]');
  var more = root.querySelector('[data-f="more"]');
  var near = root.querySelector('[data-f="near"]');
  var noteEl = root.querySelector('[data-f="note"]');
  function note(text) { noteEl.textContent = text; }

  if (!RULES || !window.fetch || !String.prototype.normalize) {
    note('Search needs a newer browser. You can still browse every state and city below.');
    return;
  }

  // Lower case, apostrophes straightened (the app's normalizeForSearch),
  // accents dropped, the punctuation the app's ilikeSearchPattern drops read
  // as a space ("Brooklyn, NY"), and spaces collapsed. web_search_fold() in the
  // database does the same to what is stored.
  function fold(s) {
    return RULES.normalizeForSearch(String(s || '')).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // A word of three letters or more is found anywhere, a shorter one at the
  // start of a word ("il" finds Illinois, not Grill).
  function has(text, w) {
    var hay = ' ' + fold(text) + ' ';
    return w.length < 3 ? hay.indexOf(' ' + w) >= 0 : hay.indexOf(w) >= 0;
  }
  // Each word with the kinds and states it names, whose words the database does not store.
  function terms(words) {
    return words.map(function (w) {
      return {
        w: w,
        k: Object.keys(CATEGORY).filter(function (k) { return has(CATEGORY[k].en + ' ' + CATEGORY[k].plural, w); }),
        r: Object.keys(REGION_NAMES).filter(function (c) { return has(REGION_NAMES[c], w); })
      };
    });
  }

  // The app also reads a state name, or NYC, as the state's code
  // (regionCodeForQuery): "pakistani new york" finds Pakistani places in NY,
  // and "Washington" still finds places in the town of that name.
  function parse(q) {
    var phrase = fold(q).slice(0, 200).trim();
    var words = phrase ? phrase.split(' ').slice(0, 12) : [];
    var region = null, rest = words;
    for (var n = Math.min(3, words.length); n >= 1 && !region; n--) {
      var tail = RULES.regionCodeForQuery(words.slice(words.length - n).join(' '));
      if (tail) { region = tail; rest = words.slice(0, words.length - n); break; }
      var lead = RULES.regionCodeForQuery(words.slice(0, n).join(' '));
      if (lead) { region = lead; rest = words.slice(n); break; }
    }
    return { phrase: phrase, words: words, region: region, rest: rest };
  }
  function question(q) {
    var body = { in_words: terms(q.words), in_phrase: q.phrase, in_offset: 0 };
    if (q.region) { body.in_state = [q.region, String(REGION_NAMES[q.region] || q.region).toUpperCase()]; body.in_rest = terms(q.rest); }
    return body;
  }

  var here = null;     // the visitor's position: only its rounding is ever sent
  var asked = null;    // the search on show, for Show more
  var shownCount = 0;
  var turn = 0;        // a slow answer to an older search is dropped
  var query = '';

  function miles(a, b) {
    var r = Math.PI / 180, dLat = (b.latitude - a.lat) * r, dLng = (b.longitude - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.latitude * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 3958.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function clear() { list.textContent = ''; shownCount = 0; more.hidden = true; asked = null; }

  function run() {
    var q = parse(query), mine = ++turn, words = query.trim();
    if (!q.words.length && !here) {
      clear();
      note('Type a name, a town, a state or a cuisine' + (near.hidden ? '.' : ', or use Near me.'));
      return;
    }
    note('Searching…');
    var body = question(q);
    if (here) { body.in_lat = roughly(here.lat); body.in_lng = roughly(here.lng); }
    call('web_search', body).then(function (answer) {
      if (mine !== turn) return;
      clear();
      asked = body;
      add(answer);
      var n = answer.total;
      var what = n === 1 ? '1 place' : n.toLocaleString('en-US') + ' places';
      var first = n > MOST ? ' The first ' + MOST + ' are listed: add a word to narrow it down.' : '';
      if (!n) {
        note('No place matches “' + words + '”. Try a town, a state or a cuisine, or browse every state and city below.');
      } else if (q.words.length) {
        note(what + (n === 1 ? ' matches “' : ' match “') + words + '”' + (here ? ', nearest first.' : '.') + first);
      } else {
        note(what + ', nearest first.' + (n > MOST ? ' The nearest ' + MOST + ' are listed.' : ''));
      }
    }).catch(function () {
      if (mine !== turn) return;
      clear();
      note('Search could not load just now. Try again, or browse every state and city below.');
    });
  }

  // One answer's places, after those already shown. Nearest first was worked
  // out from a rounded position, so each 50 are put in order by the exact one.
  function add(answer) {
    var rows = answer.places.filter(function (p) { return p && PLACE_ID.test(p.id); });
    if (here) {
      rows.forEach(function (p) { p.dist = miles(here, p); });
      rows.sort(function (a, b) { return a.dist - b.dist; });
    }
    rows.forEach(function (p) { list.appendChild(item(p)); });
    shownCount += answer.places.length;
    more.hidden = !answer.places.length || shownCount >= Math.min(answer.total, MOST);
  }

  function item(p) {
    var li = document.createElement('li'); li.className = 'area-place';
    li.setAttribute('data-id', p.id);
    var a = document.createElement('a'); a.className = 'area-name'; a.href = 'place/' + p.id; a.textContent = clean(p.name);
    var kind = document.createElement('span'); kind.className = 'area-kind';
    kind.textContent = categoryLine(p) + (here && isFinite(p.dist) ? ' · ' + (p.dist < 10 ? p.dist.toFixed(1) : Math.round(p.dist)) + ' mi' : '');
    li.appendChild(a); li.appendChild(kind);
    var addr = addressLine(p);
    if (addr) { var at = document.createElement('span'); at.className = 'area-addr'; at.textContent = addr; li.appendChild(at); }
    var slot = document.createElement('span'); slot.className = 'area-label'; slot.setAttribute('data-f', 'label'); li.appendChild(slot);
    show(li, p);
    return li;
  }

  more.addEventListener('click', function () {
    if (!asked) return;
    var mine = turn, body = {};
    Object.keys(asked).forEach(function (k) { body[k] = asked[k]; });
    body.in_offset = shownCount;
    more.disabled = true;
    call('web_search', body).then(function (answer) {
      more.disabled = false;
      if (mine === turn) add(answer);
    }, function () {
      more.disabled = false;
      if (mine === turn) note('The next places could not load just now. Press Show more to try again.');
    });
  });

  // The query lives after the # (search/#q=…), which a browser never sends.
  // A search/?q=… address (a form sent without JavaScript) moves there.
  function fromAddress() {
    var q = new URLSearchParams(location.hash.replace(/^#/, '')).get('q');
    if (q === null) q = new URLSearchParams(location.search).get('q');
    return q || '';
  }
  function remember(q) {
    history.replaceState(null, '', location.pathname + (q.trim() ? '#q=' + encodeURIComponent(q.trim()) : ''));
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    query = input.value;
    remember(query);
    run();
  });
  window.addEventListener('hashchange', function () {
    query = fromAddress();
    input.value = query;
    run();
  });

  if (navigator.geolocation) {
    near.hidden = false;
    near.addEventListener('click', function () {
      note('Finding where you are…');
      near.disabled = true;
      navigator.geolocation.getCurrentPosition(function (pos) {
        near.disabled = false;
        here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        near.setAttribute('aria-pressed', 'true');
        query = input.value;
        run();
      }, function () {
        near.disabled = false;
        note('Your location is not available. Allow it for this site in your browser, or search by town.');
      }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
    });
  }

  var start = fromAddress();
  if (location.search) remember(start);
  input.value = start;
  query = start;
  run();
})();
