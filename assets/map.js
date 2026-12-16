(function () {
  'use strict';
  var root = document.getElementById('map');
  if (!root) return;
  var hashSearch = document.querySelector('form.site-search[data-hash-search]');
  if (hashSearch) hashSearch.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = String(hashSearch.elements.namedItem('q').value || '').trim();
    location.href = hashSearch.action + (q ? '#q=' + encodeURIComponent(q) : '');
  });
  var LIVE = window.HALAL_TABLE_LIVE || null;
  var CONFIG = window.HALAL_TABLE_MAPKIT || null;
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
  var FIELDS = ["id","name","category","cuisines","address_line1","city","region","postal_code","latitude","longitude"];
  var PAGE = 50;
  var ORDER = ['certified', 'community_confirmed', 'unverified', 'disputed'];
  // Clusters: the site's ink, never a label's colour.
  var CLUSTER = '#10231B';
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

  function part(name) { return root.querySelector('[data-f="' + name + '"]'); }
  var noteEl = part('note'), retry = part('retry'), near = part('near'), canvas = part('canvas'), legend = part('legend');
  var placeBox = part('place'), inview = part('inview'), countEl = part('count'), list = part('list'), more = part('more');
  function note(text) { noteEl.textContent = text; }

  var places = null;   // the index, once loaded
  var labels = null;   // id → live row, once read
  var labelRead = null;
  var labelsFailed = false;
  var map = null, pins = [], inView = [], shown = 0, failed = false;

  // The map could not load: say so, and point to search and the lists.
  function fail() {
    if (failed) return;
    failed = true;
    [canvas, legend, placeBox, inview, near, retry].forEach(function (el) { el.hidden = true; });
    note('The map could not load just now. ');
    var a = document.createElement('a'); a.href = 'search/'; a.textContent = 'Search every place';
    noteEl.appendChild(a);
    noteEl.appendChild(document.createTextNode(', or browse by state and city below.'));
  }

  // A place's label for its pin, or null for a plain pin: none read yet, or
  // Certified without its certifier.
  function statusOf(p) {
    var row = labels && labels[p.id];
    if (!row || !LABELS[row.halal_status]) return null;
    if (row.halal_status === 'certified' && !clean(row.certification_body)) return null;
    return row.halal_status;
  }
  function paint(el, status, selected) {
    el.className = 'map-pin ' + (status ? (status === 'community_confirmed' ? 'confirmed' : status) : 'plain') + (selected ? ' is-selected' : '');
    el.setAttribute('data-pin', status || 'plain');
    var dot = document.createElement('span'); dot.className = 'map-pin-dot';
    if (status) dot.innerHTML = LABELS[status].svg; // a fixed icon from this script, never data
    el.textContent = '';
    el.appendChild(dot);
    return el;
  }

  function drawLegend() {
    legend.textContent = '';
    ORDER.concat([null]).forEach(function (s) {
      var li = document.createElement('li');
      li.appendChild(paint(document.createElement('span'), s, false));
      var word = document.createElement('span');
      word.textContent = s ? LABELS[s].en : 'No label shown';
      li.appendChild(word);
      if (s) { var ar = document.createElement('span'); ar.className = 'ar'; ar.lang = 'ar'; ar.textContent = LABELS[s].ar; li.appendChild(ar); }
      legend.appendChild(li);
    });
    legend.hidden = false;
  }

  function loadIndex() {
    return fetch(root.getAttribute('data-index'), { headers: { Accept: 'application/json' } })
      .then(function (res) { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then(function (data) {
        var at = {};
        FIELDS.forEach(function (f, i) { at[f] = i; });
        places = (data && Array.isArray(data.places) ? data.places : []).map(function (a) {
          var p = {};
          FIELDS.forEach(function (f) { p[f] = a[at[f]]; });
          return p;
        }).filter(function (p) { return PLACE_ID.test(p.id) && isFinite(p.latitude) && isFinite(p.longitude); });
      });
  }

  // Every active place's label, in pages of 1,000, when the page opens: the
  // read search makes, the same whatever the map shows.
  function readLabels() {
    if (labels || labelRead || !LIVE) { if (!LIVE) labelsFailed = true; return; }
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
      repaint();
    }, function () {
      labelsFailed = true;
      labelRead = null;
      status();
    });
  }

  function labelLine() {
    if (labels) return 'Labels read from Halal Table just now. Select a pin, or use the list below the map.';
    if (labelsFailed) return 'Labels could not load just now, so every pin is plain. Each place’s page shows its label.';
    return 'Reading labels from Halal Table…';
  }
  function status() {
    if (failed) return;
    retry.hidden = !labelsFailed || !LIVE;
    if (!map) return;
    note(labelLine());
  }
  // A line about something else (Near me) keeps a failed read's explanation
  // in front of it, while Try again is still offered.
  function aside(text) { note(labelsFailed && !labels ? labelLine() + ' ' + text : text); }

  // After the read: a colour and icon for each pin, and places no longer
  // listed leave the map.
  function repaint() {
    if (failed) return;
    if (!map || !labels) { status(); return; }
    var gone = [];
    pins = pins.filter(function (a) {
      var p = a.data.place;
      if (!labels[p.id]) { p.gone = true; gone.push(a); return false; }
      if (a.data.el) paint(a.data.el, statusOf(p), a.selected);
      return true;
    });
    if (gone.length) map.removeAnnotations(gone);
    [].forEach.call(list.children, label);
    [].forEach.call(placeBox.querySelector('ul').children, label);
    visible();
    status();
  }

  function item(p) {
    var li = document.createElement('li'); li.className = 'area-place';
    li.setAttribute('data-id', p.id);
    var a = document.createElement('a'); a.className = 'area-name'; a.href = 'place/' + p.id; a.textContent = clean(p.name);
    var kind = document.createElement('span'); kind.className = 'area-kind'; kind.textContent = categoryLine(p);
    li.appendChild(a); li.appendChild(kind);
    var addr = addressLine(p);
    if (addr) { var at = document.createElement('span'); at.className = 'area-addr'; at.textContent = addr; li.appendChild(at); }
    var slot = document.createElement('span'); slot.className = 'area-label'; slot.setAttribute('data-f', 'label'); li.appendChild(slot);
    label(li);
    return li;
  }
  function label(li) { if (labels) show(li, labels[li.getAttribute('data-id')] || null); }

  function choose(p) {
    var ul = placeBox.querySelector('ul');
    ul.textContent = '';
    if (p) ul.appendChild(item(p));
    placeBox.hidden = !p;
  }

  // The places inside the map's view, A to Z (the index's order).
  function visible() {
    if (!map || failed) return;
    var r = map.region, b = r.toBoundingRegion ? r.toBoundingRegion() : null;
    var n = b ? b.northLatitude : r.center.latitude + r.span.latitudeDelta / 2;
    var s = b ? b.southLatitude : r.center.latitude - r.span.latitudeDelta / 2;
    var e = b ? b.eastLongitude : r.center.longitude + r.span.longitudeDelta / 2;
    var w = b ? b.westLongitude : r.center.longitude - r.span.longitudeDelta / 2;
    inView = places.filter(function (p) {
      return !p.gone && p.latitude <= n && p.latitude >= s && (w <= e ? p.longitude >= w && p.longitude <= e : p.longitude >= w || p.longitude <= e);
    });
    list.textContent = '';
    shown = 0;
    showMore();
    var count = inView.length;
    countEl.textContent = count ? (count === 1 ? '1 place' : count.toLocaleString('en-US') + ' places') + ' in view, A to Z.' : 'No place in view. Zoom out or move the map.';
    inview.hidden = false;
  }
  function showMore() {
    var next = inView.slice(shown, shown + PAGE);
    next.forEach(function (p) { list.appendChild(item(p)); });
    shown += next.length;
    more.hidden = shown >= inView.length;
  }

  function loadMapKit() {
    return new Promise(function (resolve, reject) {
      if (window.mapkit && window.mapkit.Map) { resolve(window.mapkit); return; }
      var timer = setTimeout(function () { reject(new Error('timeout')); }, 20000);
      window.HalalTableMapKitReady = function () {
        clearTimeout(timer);
        if (window.mapkit && window.mapkit.Map && window.mapkit.Annotation) resolve(window.mapkit);
        else reject(new Error('MapKit JS did not load'));
      };
      var s = document.createElement('script');
      s.src = root.getAttribute('data-loader');
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.setAttribute('data-callback', 'HalalTableMapKitReady');
      s.setAttribute('data-libraries', 'map,annotations');
      s.onerror = function () { clearTimeout(timer); reject(new Error('MapKit JS did not load')); };
      document.head.appendChild(s);
    });
  }

  function start(mapkit) {
    if (failed) return;
    mapkit.addEventListener('error', fail);
    mapkit.init({ authorizationCallback: function (done) { done(CONFIG.token); }, language: 'en' });
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var schemes = mapkit.Map.ColorSchemes || {};
    map = new mapkit.Map(canvas, {
      showsPointsOfInterest: false,
      showsMapTypeControl: false,
      isRotationEnabled: false,
      colorScheme: dark ? schemes.Dark : schemes.Light,
    });
    map.annotationForCluster = function (cluster) {
      var n = cluster.memberAnnotations.length;
      cluster.color = CLUSTER;
      cluster.glyphColor = '#FFFFFF';
      // The count is on the marker; the title is for screen readers.
      cluster.title = n.toLocaleString('en-US') + ' places';
      cluster.subtitle = '';
      if (mapkit.FeatureVisibility) cluster.titleVisibility = mapkit.FeatureVisibility.Hidden;
      return cluster;
    };
    pins = places.map(function (p) {
      var data = { place: p, el: null };
      return new mapkit.Annotation(new mapkit.Coordinate(p.latitude, p.longitude), function () {
        data.el = paint(document.createElement('div'), statusOf(p), false);
        return data.el;
      }, { title: clean(p.name), clusteringIdentifier: 'places', calloutEnabled: false, data: data });
    });
    map.addEventListener('select', function (event) {
      var a = event.annotation;
      if (a.memberAnnotations) {
        map.showItems(a.memberAnnotations, { animate: true, padding: new mapkit.Padding(60, 60, 60, 60) });
        return;
      }
      if (!a.data || !a.data.place) return;
      if (a.data.el) a.data.el.classList.add('is-selected');
      choose(a.data.place);
    });
    map.addEventListener('deselect', function (event) {
      var a = event.annotation;
      if (a && a.data && a.data.el) a.data.el.classList.remove('is-selected');
      choose(null);
    });
    map.addEventListener('region-change-end', visible);
    map.addAnnotations(pins);
    map.showItems(pins, { animate: false, padding: new mapkit.Padding(40, 40, 40, 40) });
    drawLegend();
    repaint();
    if (navigator.geolocation) near.hidden = false;
  }

  // Near me: the places nearest the visitor, found here in the page, and the map
  // moved to show them. The position itself never goes to MapKit (so never to
  // Apple) nor to us; Apple loads the area the map then shows.
  var NEAR = 10;
  function nearest(lat, lon) {
    var k = Math.cos(lat * Math.PI / 180);
    return pins.map(function (pin) {
      var p = pin.data.place, dy = p.latitude - lat, dx = (p.longitude - lon) * k;
      return { pin: pin, d: dx * dx + dy * dy };
    }).sort(function (a, b) { return a.d - b.d; }).slice(0, NEAR).map(function (x) { return x.pin; });
  }

  more.addEventListener('click', showMore);
  retry.addEventListener('click', function () { retry.hidden = true; note('Reading labels from Halal Table…'); readLabels(); });
  near.addEventListener('click', function () {
    if (!map) return;
    aside('Finding where you are…');
    near.disabled = true;
    navigator.geolocation.getCurrentPosition(function (pos) {
      near.disabled = false;
      var lat = Number(pos && pos.coords && pos.coords.latitude), lon = Number(pos && pos.coords && pos.coords.longitude);
      var close = isFinite(lat) && isFinite(lon) ? nearest(lat, lon) : [];
      if (!close.length) { aside('No places to show near you.'); return; }
      map.showItems(close, {
        animate: true,
        padding: new window.mapkit.Padding(60, 60, 60, 60),
        minimumSpan: new window.mapkit.CoordinateSpan(0.05, 0.05)
      });
      aside('The ' + close.length + (close.length === 1 ? ' place' : ' places') + ' nearest you.');
    }, function () {
      near.disabled = false;
      aside('Your location is not available. Allow it for this site in your browser, or move the map.');
    }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
  });

  if (!CONFIG || typeof CONFIG.token !== 'string' || !window.fetch || !window.Promise) { fail(); return; }
  readLabels();
  Promise.all([loadMapKit(), loadIndex()]).then(function (got) { start(got[0]); }).catch(fail);
})();
