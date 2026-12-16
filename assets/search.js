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
  var COLUMNS = "id,halal_status,certification_body,certificate_url";
  var CATEGORY = {"restaurant":{"en":"Restaurant","plural":"Restaurants"},"cafe":{"en":"Café","plural":"Cafés"},"bakery":{"en":"Bakery","plural":"Bakeries"},"food_truck":{"en":"Food truck","plural":"Food trucks"},"butcher":{"en":"Halal butcher","plural":"Halal butchers"},"grocery":{"en":"Grocery","plural":"Groceries"},"caterer":{"en":"Caterer","plural":"Caterers"},"other":{"en":"Other","plural":"Other"}};
  var REGION_NAMES = {"AL":"Alabama","AK":"Alaska","AZ":"Arizona","AR":"Arkansas","CA":"California","CO":"Colorado","CT":"Connecticut","DE":"Delaware","DC":"Washington DC","FL":"Florida","GA":"Georgia","HI":"Hawaii","ID":"Idaho","IL":"Illinois","IN":"Indiana","IA":"Iowa","KS":"Kansas","KY":"Kentucky","LA":"Louisiana","ME":"Maine","MD":"Maryland","MA":"Massachusetts","MI":"Michigan","MN":"Minnesota","MS":"Mississippi","MO":"Missouri","MT":"Montana","NE":"Nebraska","NV":"Nevada","NH":"New Hampshire","NJ":"New Jersey","NM":"New Mexico","NY":"New York","NC":"North Carolina","ND":"North Dakota","OH":"Ohio","OK":"Oklahoma","OR":"Oregon","PA":"Pennsylvania","RI":"Rhode Island","SC":"South Carolina","SD":"South Dakota","TN":"Tennessee","TX":"Texas","UT":"Utah","VT":"Vermont","VA":"Virginia","WA":"Washington","WV":"West Virginia","WI":"Wisconsin","WY":"Wyoming"};
  var FIELDS = ["id","name","category","cuisines","address_line1","city","region","postal_code","latitude","longitude"];
  var PAGE = 50;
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
  var said = '';
  var labelsFailed = false;
  // The note, and while the labels cannot load, a sentence that says so.
  function note(text) {
    said = text;
    noteEl.textContent = text + (labelsFailed && !labels && results.length ? ' Labels could not load just now: each place’s page shows its label.' : '');
  }

  if (!RULES || !window.fetch || !String.prototype.normalize) {
    note('Search needs a newer browser. You can still browse every state and city below.');
    return;
  }

  // Lower case, apostrophes straightened (the app's normalizeForSearch),
  // accents dropped, the punctuation the app's ilikeSearchPattern drops read
  // as a space ("Brooklyn, NY"), and spaces collapsed.
  function fold(s) {
    return RULES.normalizeForSearch(String(s || '')).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[,()%*\\]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  var places = null;   // the index, once loaded
  var labels = null;   // id → live row, once read
  var labelRead = null;
  var here = null;     // the visitor's position: in memory only, never sent
  var results = [];
  var shownCount = 0;
  var query = '';

  function loadIndex() {
    if (places) return Promise.resolve(places);
    return fetch(root.getAttribute('data-index'), { headers: { Accept: 'application/json' } })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (data) {
        var at = {};
        FIELDS.forEach(function (f, i) { at[f] = i; });
        places = (data && Array.isArray(data.places) ? data.places : []).map(function (a, i) {
          var p = {};
          FIELDS.forEach(function (f) { p[f] = a[at[f]]; });
          p.order = i;
          p.fname = fold(p.name);
          var cat = CATEGORY[p.category] || CATEGORY.other;
          var cuisines = (Array.isArray(p.cuisines) ? p.cuisines : []).map(function (c) { return String(c).replace(/_/g, ' '); });
          var region = String(p.region || '').toUpperCase();
          p.code = RULES.normalizeRegion(p.region);
          p.hay = ' ' + fold([p.name, p.city, p.region, REGION_NAMES[region] || '', cuisines.join(' '), cat.en, cat.plural].join(' ')) + ' ';
          return p;
        });
        return places;
      });
  }

  // Every word must be found: a word of three letters or more anywhere, a
  // shorter one at the start of a word ("il" finds Illinois, not Grill).
  function has(hay, words) {
    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      if (w.length < 3 ? hay.indexOf(' ' + w) < 0 : hay.indexOf(w) < 0) return false;
    }
    return true;
  }

  // The app also reads a state name, or NYC, as the state's code
  // (regionCodeForQuery): "pakistani new york" finds Pakistani places in NY,
  // and "Washington" still finds places in the town of that name.
  function parse(q) {
    var phrase = fold(q);
    var words = phrase ? phrase.split(' ') : [];
    var region = null, rest = words;
    for (var n = Math.min(3, words.length); n >= 1 && !region; n--) {
      var tail = RULES.regionCodeForQuery(words.slice(words.length - n).join(' '));
      if (tail) { region = tail; rest = words.slice(0, words.length - n); break; }
      var lead = RULES.regionCodeForQuery(words.slice(0, n).join(' '));
      if (lead) { region = lead; rest = words.slice(n); break; }
    }
    return { phrase: phrase, words: words, region: region, rest: rest };
  }

  // Name first, then everything else; A to Z within each (the index order).
  // Never by label.
  function rank(p, phrase) {
    if (!phrase) return 0;
    if (p.fname === phrase) return 0;
    if (p.fname.indexOf(phrase) === 0) return 1;
    if ((' ' + p.fname).indexOf(' ' + phrase) >= 0) return 2;
    if (p.fname.indexOf(phrase) >= 0) return 3;
    return 4;
  }

  function miles(a, b) {
    var r = Math.PI / 180, dLat = (b.latitude - a.lat) * r, dLng = (b.longitude - a.lng) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.latitude * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 3958.8 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  function search() {
    var q = parse(query);
    if (!q.words.length && !here) {
      results = [];
      render();
      note('Type a name, a town, a state or a cuisine' + (near.hidden ? '.' : ', or use Near me.'));
      return;
    }
    results = places.filter(function (p) {
      if (!q.words.length) return true;
      return has(p.hay, q.words) || (q.region !== null && p.code === q.region && has(p.hay, q.rest));
    });
    if (here) {
      results.forEach(function (p) { p.dist = miles(here, p); });
      results.sort(function (a, b) { return a.dist - b.dist || a.order - b.order; });
    } else {
      results.forEach(function (p) { p.rank = rank(p, q.phrase); });
      results.sort(function (a, b) { return a.rank - b.rank || a.order - b.order; });
    }
    render();
    readLabels();
    var n = results.length;
    var what = n === 1 ? '1 place' : n.toLocaleString('en-US') + ' places';
    if (!n) {
      note('No place matches “' + query.trim() + '”. Try a town, a state or a cuisine, or browse every state and city below.');
    } else if (q.words.length) {
      note(what + ' match “' + query.trim() + '”' + (here ? ', nearest first.' : '.'));
    } else {
      note(what + ', nearest first.');
    }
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
    label(li);
    return li;
  }

  function label(li) {
    if (!labels) return;
    var row = labels[li.getAttribute('data-id')];
    if (row) { show(li, row); return; }
    show(li, null);
    li.classList.add('area-gone');
    li.querySelector('[data-f="label"]').textContent = 'No longer listed';
  }

  function render() {
    list.textContent = '';
    shownCount = 0;
    showMore();
  }

  function showMore() {
    var next = results.slice(shownCount, shownCount + PAGE);
    next.forEach(function (p) { list.appendChild(item(p)); });
    shownCount += next.length;
    more.hidden = shownCount >= results.length;
  }

  // Every active place's label, in pages of 1,000, read when the page opens
  // whatever is searched, so it says nothing about the search or the
  // visitor. After a failure the next search tries again.
  function readLabels() {
    if (labels || labelRead || !LIVE) return;
    var out = {};
    function page(offset) {
      return read('places?select=' + COLUMNS + '&state=eq.active&order=id.asc&limit=1000&offset=' + offset).then(function (rows) {
        if (!Array.isArray(rows)) throw new Error('not a list');
        rows.forEach(function (r) { if (r && PLACE_ID.test(r.id)) out[r.id] = r; });
        return rows.length < 1000 || offset > 100000 ? out : page(offset + 1000);
      });
    }
    labelRead = page(0).then(function (all) {
      labels = all;
      labelsFailed = false;
      labelRead = null;
      [].forEach.call(list.children, label);
      note(said);
    }, function () {
      labelsFailed = true;
      labelRead = null;
      note(said);
    });
  }

  function run() {
    note('Searching…');
    loadIndex().then(search, function () {
      note('Search could not load just now. Try again, or browse every state and city below.');
    });
  }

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
  more.addEventListener('click', showMore);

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
  readLabels();
  if (start.trim()) run();
  else note('Type a name, a town, a state or a cuisine' + (near.hidden ? '.' : ', or use Near me.'));
})();
