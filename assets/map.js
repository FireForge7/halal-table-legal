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
  var CLUSTER = '#10231B'; // the site's ink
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
  var MK = null, map = null, inView = [], shown = 0, failed = false;

  // Only the markers in and around the view are on the map, never one per
  // place: the world is cut into a grid fixed to it (so a pan never moves a
  // cluster), a place alone in its cell is a pin, a cell of several is a
  // cluster, and from street level every place is a pin. The markers are
  // swapped when the map stops moving.
  var CELL = 48;       // px: the smallest a grid cell gets (48 to 96 at the zoom shown)
  var MARGIN = 0.3;    // of the view on each side, so a short pan finds its markers there
  var ALL_PINS = 16;   // zoom from which no place is clustered
  var NAMES = 12;      // zoom from which names show under the pins: about a city
  var NAME_MAX = 140;  // px, as .map-pin-name's max-width
  var SELECTED = 1.2;  // as .map-pin.is-selected's scale, which its name takes too
  var pinOf = {};      // id → its annotation, made when first needed
  var cellsAt = {};    // grid level → its cells
  var lessOf = {};     // a cell without the selected place, while it is selected
  var clusterOf = {};  // a cell → its annotation
  var onMap = [];      // the annotations on the map now
  var chosen = null;   // the selected pin: a swap never takes it off
  var swaps = 0;
  var widthOf = {};    // id → its name's width in px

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
  // A pin, and under it the place's name and nothing else: the pin's colour and
  // icon carry the label. Screen readers have the name already, as the title.
  function paint(el, status, selected, name) {
    el.className = 'map-pin ' + (status ? (status === 'community_confirmed' ? 'confirmed' : status) : 'plain') + (selected ? ' is-selected' : '');
    el.setAttribute('data-pin', status || 'plain');
    var dot = document.createElement('span'); dot.className = 'map-pin-dot';
    if (status) dot.innerHTML = LABELS[status].svg; // a fixed icon from this script, never data
    el.textContent = '';
    el.appendChild(dot);
    if (name) {
      var tag = document.createElement('span'); tag.className = 'map-pin-name is-hidden';
      tag.setAttribute('aria-hidden', 'true');
      tag.textContent = name;
      el.appendChild(tag);
    }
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

  // Web Mercator, as the map draws: x and y from 0 to 1, north at y = 0.
  function mercX(lon) { return (lon + 180) / 360; }
  function mercY(lat) { var s = Math.sin(Math.max(-85, Math.min(85, lat)) * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); }
  function lonOf(x) { return x * 360 - 180; }
  function latOf(y) { return Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI; }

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
        places.forEach(function (p) { p.mx = mercX(p.longitude); p.my = mercY(p.latitude); });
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
    say();
  }
  // Near me's last line stays when the label read lands after it; a failed
  // read's explanation stays in front of it while Try again is offered.
  var nearLine = '';
  function aside(text) { nearLine = text; say(); }
  function say() {
    if (failed) return; // "The map could not load just now…" and its link stay
    if (!nearLine) note(labelLine());
    else note(labelsFailed && !labels ? labelLine() + ' ' + nearLine : nearLine);
  }

  // After the read: a colour and icon for each pin made so far (the rest take
  // theirs when made), and places no longer listed leave the map and its clusters.
  function repaint() {
    if (failed) return;
    if (!map || !labels) { status(); return; }
    var gone = false;
    places.forEach(function (p) { if (!p.gone && !labels[p.id]) { p.gone = true; gone = true; } });
    if (gone) { cellsAt = {}; lessOf = {}; clusterOf = {}; }
    if (chosen && chosen.data.place.gone) { chosen = null; choose(null); }
    Object.keys(pinOf).forEach(function (k) {
      var d = pinOf[k].data;
      paint(d.el, statusOf(d.place), pinOf[k] === chosen, clean(d.place.name));
    });
    [].forEach.call(list.children, label);
    [].forEach.call(placeBox.querySelector('ul').children, label);
    update();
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

  // What the map shows now, in degrees, in the grid's terms and in pixels.
  function view() {
    var r = map.region, b = r.toBoundingRegion ? r.toBoundingRegion() : null;
    var n = b ? b.northLatitude : r.center.latitude + r.span.latitudeDelta / 2;
    var s = b ? b.southLatitude : r.center.latitude - r.span.latitudeDelta / 2;
    var e = b ? b.eastLongitude : r.center.longitude + r.span.longitudeDelta / 2;
    var w = b ? b.westLongitude : r.center.longitude - r.span.longitudeDelta / 2;
    var x0 = mercX(w), x1 = mercX(e);
    if (x1 <= x0) x1 += 1; // across the 180th meridian
    var y0 = mercY(n), y1 = mercY(s), W = canvas.clientWidth || 800, px = W / (x1 - x0);
    // The height from the region itself, which covers the canvas.
    return { n: n, s: s, e: e, w: w, x0: x0, x1: x1, y0: y0, y1: y1, W: W, H: (y1 - y0) * px, px: px, zoom: Math.log(px / 256) / Math.LN2 };
  }

  // The places by grid cell at one level, worked out once for it.
  function cells(level) {
    if (cellsAt[level]) return cellsAt[level];
    var k = Math.pow(2, level), at = {}, out = [];
    places.forEach(function (p) {
      if (p.gone) return;
      var key = level + ':' + Math.floor(p.mx * k) + ':' + Math.floor(p.my * k), c = at[key];
      if (!c) { c = at[key] = { key: key, members: [], mx: 0, my: 0 }; out.push(c); }
      c.members.push(p);
      c.mx += p.mx;
      c.my += p.my;
    });
    out.forEach(function (c) { c.mx /= c.members.length; c.my /= c.members.length; });
    return (cellsAt[level] = out);
  }
  // A cell without one place (the selected one, which has its own pin), worked out once.
  function without(c, p) {
    var key = c.key + '/' + p.id;
    if (lessOf[key]) return lessOf[key];
    var members = c.members.filter(function (q) { return q !== p; }), mx = 0, my = 0;
    members.forEach(function (q) { mx += q.mx; my += q.my; });
    return (lessOf[key] = { key: key, members: members, mx: members.length ? mx / members.length : 0, my: members.length ? my / members.length : 0 });
  }

  function pin(p) {
    if (pinOf[p.id]) return pinOf[p.id];
    var data = { place: p, el: paint(document.createElement('div'), statusOf(p), false, clean(p.name)) };
    return (pinOf[p.id] = new MK.Annotation(new MK.Coordinate(p.latitude, p.longitude), function () { return data.el; }, { title: clean(p.name), calloutEnabled: false, data: data }));
  }
  // Clusters: the site's ink with a count, never a label's colour.
  function cluster(c) {
    if (clusterOf[c.key]) return clusterOf[c.key];
    var n = c.members.length;
    var options = {
      color: CLUSTER, glyphColor: '#FFFFFF', glyphText: n < 1000 ? String(n) : Math.floor(n / 100) / 10 + 'k',
      // The count is on the marker; the title is for screen readers.
      title: n.toLocaleString('en-US') + ' places', subtitle: '', calloutEnabled: false, data: { cluster: c }
    };
    if (MK.FeatureVisibility) options.titleVisibility = MK.FeatureVisibility.Hidden;
    return (clusterOf[c.key] = new MK.MarkerAnnotation(new MK.Coordinate(latOf(c.my), lonOf(c.mx)), options));
  }

  // When the map has moved: its markers, and the list and count of what is in view.
  function update() {
    var v = swap();
    if (v) { visible(v); countLine(v); }
  }
  // The markers for the view and a margin around it, put on the map in place
  // of the last ones: only those that changed are added or taken off. Then the
  // names under them.
  function swap() {
    if (!map || failed || !places) return null;
    var v = view(), want = [], stamp = ++swaps;
    var level = Math.max(0, Math.floor(Math.log(v.px / CELL) / Math.LN2)), k = Math.pow(2, level);
    // A cluster stands at its places' centre, up to a cell away from a place
    // in view, so the margin is never less than a cell (a narrow phone's 30%
    // can be less than one).
    var cell = v.zoom >= ALL_PINS ? 0 : 1 / k;
    var dx = Math.max((v.x1 - v.x0) * MARGIN, cell), dy = Math.max((v.y1 - v.y0) * MARGIN, cell);
    var ax = v.x0 - dx, bx = v.x1 + dx, ay = v.y0 - dy, by = v.y1 + dy;
    function around(x, y) { return y >= ay && y <= by && ((x >= ax && x <= bx) || (x + 1 >= ax && x + 1 <= bx) || (x - 1 >= ax && x - 1 <= bx)); }
    function take(a) { if (a.data.stamp !== stamp) { a.data.stamp = stamp; want.push(a); } }
    if (v.zoom >= ALL_PINS) places.forEach(function (p) { if (!p.gone && around(p.mx, p.my)) take(pin(p)); });
    else {
      // The selected place has its own pin, so its cell's cluster counts it no more while it is selected.
      var cp = chosen ? chosen.data.place : null;
      var ck = cp ? level + ':' + Math.floor(cp.mx * k) + ':' + Math.floor(cp.my * k) : '';
      cells(level).forEach(function (c) {
        if (c.key === ck) c = without(c, cp);
        if (c.members.length && around(c.mx, c.my)) take(c.members.length === 1 ? pin(c.members[0]) : cluster(c));
      });
    }
    if (chosen) take(chosen);
    var off = onMap.filter(function (a) { return a.data.stamp !== stamp; });
    var add = want.filter(function (a) { return !a.data.on; });
    off.forEach(function (a) { a.data.on = false; });
    add.forEach(function (a) { a.data.on = true; });
    if (off.length) map.removeAnnotations(off);
    if (add.length) map.addAnnotations(add);
    onMap = want;
    names(v);
    return v;
  }

  // Names under the pins from about a city's zoom, each only where it covers
  // no marker and no other name; the selected pin's first, then a fixed order,
  // so a name does not come and go as the map pans.
  function names(v) {
    var on = v.zoom >= NAMES;
    root.classList.toggle('map-names', on);
    if (!on) return;
    var marks = [], tags = [];
    onMap.forEach(function (a) {
      var d = a.data, x = d.place ? d.place.mx : d.cluster.mx, y = d.place ? d.place.my : d.cluster.my;
      if (x < v.x0 - 0.5) x += 1;
      // The selected pin is drawn larger, from its point, and its name with it.
      var s = a === chosen ? SELECTED : 1;
      var px = (x - v.x0) * v.px, py = (y - v.y0) * v.px, half = (d.place ? 15 : 18) * s;
      marks.push([px - half, py - (d.place ? 37 : 46) * s, px + half, py]);
      if (d.place) tags.push({ el: d.el.querySelector('.map-pin-name'), id: d.place.id, x: px, y: py, s: s, first: a === chosen ? 1 : 0 });
    });
    measure(tags);
    tags.sort(function (a, b) { return b.first - a.first || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    var placed = [];
    tags.forEach(function (t) {
      if (!t.el) return;
      var w = widthOf[t.id] * t.s, box = [t.x - w / 2 - 2, t.y, t.x + w / 2 + 2, t.y + 17 * t.s];
      var fits = box[0] >= 0 && box[2] <= v.W && box[1] >= 0 && box[3] <= v.H && !overlaps(box, marks) && !overlaps(box, placed);
      t.el.classList.toggle('is-hidden', !fits);
      if (fits) placed.push(box);
    });
  }
  function overlaps(box, all) {
    for (var i = 0; i < all.length; i++) {
      var b = all[i];
      if (box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]) return true;
    }
    return false;
  }
  // Each new name's width, read in one pass from a hidden copy of the names.
  function measure(tags) {
    var need = tags.filter(function (t) { return t.el && widthOf[t.id] == null; });
    if (!need.length) return;
    var box = document.createElement('div'); box.className = 'map-measure'; box.setAttribute('aria-hidden', 'true');
    var spans = need.map(function (t) {
      var s = document.createElement('span'); s.className = 'map-pin-name'; s.textContent = t.el.textContent;
      box.appendChild(s);
      return s;
    });
    root.appendChild(box);
    need.forEach(function (t, i) {
      var w = spans[i].offsetWidth;
      widthOf[t.id] = Math.min(NAME_MAX, w > 0 ? w : 6.5 * t.el.textContent.length + 4);
    });
    root.removeChild(box);
  }

  // The places inside the map's view, A to Z (the index's order).
  function visible(v) {
    if (!map || failed) return;
    v = v || view();
    inView = places.filter(function (p) {
      return !p.gone && p.latitude <= v.n && p.latitude >= v.s && (v.w <= v.e ? p.longitude >= v.w && p.longitude <= v.e : p.longitude >= v.w || p.longitude <= v.e);
    });
    list.textContent = '';
    shown = 0;
    showMore();
    inview.hidden = false;
  }
  // A cluster stands at its places' centre, so near an edge a count in view can
  // take in places just past it: the line says so when one on the map does.
  function countLine(v) {
    var count = inView.length;
    var past = onMap.some(function (a) {
      var c = a.data.cluster;
      return c && inside(v, c.mx, c.my) && c.members.some(function (p) { return !inside(v, p.mx, p.my); });
    });
    countEl.textContent = count ? (count === 1 ? '1 place' : count.toLocaleString('en-US') + ' places') + ' in view, A to Z.' + (past ? ' A count on the map can include places just past its edge.' : '') : 'No place in view. Zoom out or move the map.';
  }
  function inside(v, x, y) { return y >= v.y0 && y <= v.y1 && ((x >= v.x0 && x <= v.x1) || (x + 1 >= v.x0 && x + 1 <= v.x1)); }
  function showMore() {
    var next = inView.slice(shown, shown + PAGE);
    next.forEach(function (p) { list.appendChild(item(p)); });
    shown += next.length;
    more.hidden = shown >= inView.length;
  }

  // A region around some places (never around the visitor), padded.
  function regionOf(some, pad, least) {
    var n = -90, s = 90, e = -180, w = 180;
    some.forEach(function (p) {
      n = Math.max(n, p.latitude); s = Math.min(s, p.latitude);
      e = Math.max(e, p.longitude); w = Math.min(w, p.longitude);
    });
    return new MK.CoordinateRegion(
      new MK.Coordinate((n + s) / 2, (e + w) / 2),
      new MK.CoordinateSpan(Math.max((n - s) * (1 + pad), least), Math.max((e - w) * (1 + pad), least))
    );
  }

  function loadMapKit() {
    return new Promise(function (resolve, reject) {
      if (window.mapkit && window.mapkit.Map) { resolve(window.mapkit); return; }
      var timer = setTimeout(function () { reject(new Error('timeout')); }, 20000);
      window.HalalTableMapKitReady = function () {
        clearTimeout(timer);
        if (window.mapkit && window.mapkit.Map && window.mapkit.Annotation && window.mapkit.MarkerAnnotation) resolve(window.mapkit);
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
    MK = mapkit;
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
    map.addEventListener('select', function (event) {
      var a = event.annotation, d = a && a.data;
      if (!d) return;
      // A cluster: zoom to its places.
      if (d.cluster) { a.selected = false; map.setRegionAnimated(regionOf(d.cluster.members, 0.4, 0.004), true); return; }
      if (!d.place) return;
      chosen = a;
      d.el.classList.add('is-selected');
      choose(d.place);
      // The map has not moved, so the list stays as it is, Show more and all.
      var v = swap();
      if (v) countLine(v);
    });
    map.addEventListener('deselect', function (event) {
      var a = event.annotation, d = a && a.data;
      if (!d || !d.place) return;
      d.el.classList.remove('is-selected');
      if (a !== chosen) return;
      chosen = null;
      choose(null);
      // Nothing leaves the map until it next moves. A tap on another marker
      // deselects this pin before it selects that one, so the marker tapped
      // must still be there; and this pin's cluster still leaves it out, so each
      // place is counted once meanwhile. Its name is placed again at 1x.
      if (!failed) names(view());
    });
    map.addEventListener('region-change-end', update);
    if (places.length) map.region = regionOf(places, 0.1, 0.05);
    drawLegend();
    update();
    repaint();
    if (navigator.geolocation) near.hidden = false;
    // Names measured before the site's font came are measured again.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { widthOf = {}; if (map && !failed) names(view()); });
  }

  // Near me: the places nearest the visitor, found here in the page, and the map
  // moved to show them. The position itself never goes to MapKit (so never to
  // Apple) nor to us; Apple loads the area the map then shows.
  var NEAR = 10;
  function nearest(lat, lon) {
    var k = Math.cos(lat * Math.PI / 180);
    return places.filter(function (p) { return !p.gone; }).map(function (p) {
      var dy = p.latitude - lat, dx = (p.longitude - lon) * k;
      return { p: p, d: dx * dx + dy * dy };
    }).sort(function (a, b) { return a.d - b.d; }).slice(0, NEAR).map(function (x) { return x.p; });
  }
  function showNearest(pos) {
    if (failed) return;
    var lat = Number(pos && pos.coords && pos.coords.latitude), lon = Number(pos && pos.coords && pos.coords.longitude);
    var close = isFinite(lat) && isFinite(lon) ? nearest(lat, lon) : [];
    if (!close.length) { aside('No places to show near you.'); return; }
    // The map moves to them, and its markers come when it stops, as after any
    // move: none is put on here, so none is counted twice by a cluster still
    // there (when the map is already in place, it does not move at all).
    map.setRegionAnimated(regionOf(close, 0.5, 0.05), true);
    aside('The ' + close.length + (close.length === 1 ? ' place' : ' places') + ' nearest you.');
  }

  // Asking for the position: quickly first, from a reading up to ten minutes
  // old; then once more, taking longer for a fresh one, if the device could not
  // tell or took too long. A browser can leave a prompt unanswered with no
  // callback at all, so each try also has its own limit.
  var TRIES = [
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 },
    { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
  ];
  var GRACE = 10000;
  var nearRun = 0;
  function locate(run, attempt) {
    var settled = false, timer = null;
    function settle() {
      if (settled || run !== nearRun) return false;
      settled = true;
      clearTimeout(timer);
      return true;
    }
    timer = setTimeout(function () { if (settle()) lost(run, attempt, 3); }, TRIES[attempt].timeout + GRACE);
    try {
      navigator.geolocation.getCurrentPosition(
        function (pos) { if (settle()) { near.disabled = false; showNearest(pos); } },
        function (err) { if (settle()) lost(run, attempt, err && err.code); },
        TRIES[attempt]
      );
    } catch (e) {
      if (settle()) lost(run, attempt, 2);
    }
  }
  function lost(run, attempt, code) {
    if ((code === 2 || code === 3) && attempt === 0) { aside('Still finding where you are…'); locate(run, 1); return; }
    explain(code).then(function (text) {
      if (run !== nearRun) return;
      near.disabled = false;
      aside(text);
    });
  }

  // Why the position is missing, in words for this device and browser.
  function agent() { return navigator.userAgent || ''; }
  function onIos() { return /iPhone|iPad|iPod/.test(agent()) || (/Macintosh/.test(agent()) && navigator.maxTouchPoints > 1); }
  // An app's own browser asks for location as that app: Instagram's, Messenger's
  // and Facebook's by name; any other (an Android app's web view, the Google
  // app on an iPhone) as this app.
  function inApp() {
    var ua = agent();
    if (/Instagram/.test(ua)) return 'Instagram';
    if (/MessengerForiOS|FB_IAB\/(MESSENGER|Orca-Android)/.test(ua)) return 'Messenger';
    if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'Facebook';
    if (/; wv\)| GSA\//.test(ua)) return 'this app';
    return '';
  }
  function browser() {
    var ua = agent();
    if (inApp()) return inApp();
    if (/SamsungBrowser\//.test(ua)) return 'Samsung Internet';
    if (/OPR\/|OPiOS\/|OPT\//.test(ua)) return 'Opera';
    if (/Edg(A|iOS)?\//.test(ua)) return 'Edge';
    if (/Firefox\/|FxiOS\//.test(ua)) return 'Firefox';
    if (/Chrome\/|CriOS\//.test(ua)) return 'Chrome';
    if (/Safari\//.test(ua)) return 'Safari';
    return '';
  }
  function siteHelp() {
    var b = browser(), how;
    if (inApp()) return 'This app is not sharing your location with this site. Open this page in your browser instead, then press Near me there.';
    if (b === 'Safari' && onIos()) how = 'tap the page menu in the address bar, then Website Settings, and set Location to Allow';
    else if (b === 'Safari') how = 'in Safari, open Settings, then Websites, then Location, and set halaltable.app to Allow';
    else if (/^(Chrome|Edge|Firefox)$/.test(b) && /Android/.test(agent())) how = 'tap the icon at the left of the address bar, then Permissions, and allow Location';
    else if (b && b !== 'Samsung Internet' && !onIos() && !/Android/.test(agent())) how = 'click the icon at the left of the address bar and allow Location';
    else how = 'allow location for halaltable.app in your browser’s settings';
    return 'Your browser is not sharing your location with this site. To share it, ' + how + ', then press Near me again.';
  }
  function systemHelp() {
    var b = browser();
    if (onIos()) {
      var app = b === 'Safari' || !b ? 'Safari Websites' : b;
      return 'Location Services may be off for ' + app + '. On an iPhone or iPad, open Settings > Privacy & Security > Location Services, turn it on, and set ' + app + ' to While Using the App.';
    }
    if (/Macintosh|Mac OS X/.test(agent())) {
      var mac = b === 'Chrome' ? 'Google Chrome' : b === 'Edge' ? 'Microsoft Edge' : b || 'your browser';
      return 'Location Services may be off for ' + mac + '. On a Mac, open System Settings > Privacy & Security > Location Services, and turn it on for ' + mac + '.';
    }
    if (/Android/.test(agent())) return 'Location may be off on this phone. Open Settings > Location, turn it on, and allow it for ' + (b || 'your browser') + '.';
    return 'Location may be off for this browser in your device’s settings.';
  }
  // The browser's word on the site's setting, or '' (cannot tell): never waited
  // on for more than 2 seconds, so "Finding where you are…" always ends.
  var ASK_PERMISSION = 2000;
  function permission() {
    return new Promise(function (resolve) {
      var timer = setTimeout(function () { resolve(''); }, ASK_PERMISSION);
      function done(state) { clearTimeout(timer); resolve(state || ''); }
      try {
        navigator.permissions.query({ name: 'geolocation' }).then(function (s) { done(s && s.state); }, function () { done(''); });
      } catch (e) {
        done('');
      }
    });
  }
  function explain(code) {
    if (code === 3) return Promise.resolve('Finding where you are took too long. Press Near me to try again, or move the map.');
    if (code !== 1) return Promise.resolve('Your device could not tell where you are. ' + systemHelp() + ' Or move the map.');
    // Refused: by the site's setting, or by the device while the site is
    // allowed. Safari reports Location Services switched off for it as a
    // refusal too, whatever the site's setting says, so the device's switch is
    // named every time.
    return permission().then(function (state) {
      if (state === 'granted') return 'This site may use your location, but your device did not share it. ' + systemHelp();
      // In an app's own browser, the browser and the app are two ways, either may do.
      return siteHelp() + (inApp() ? ' ' : ' If it is already allowed: ') + systemHelp();
    });
  }

  more.addEventListener('click', showMore);
  // Try again starts over the line too: once the labels land, it says so;
  // while Near me is still finding where the visitor is, its line stays.
  retry.addEventListener('click', function () { retry.hidden = true; if (!near.disabled) nearLine = ''; note('Reading labels from Halal Table…'); readLabels(); });
  near.addEventListener('click', function () {
    if (!map) return;
    var run = ++nearRun;
    near.disabled = true;
    aside('Finding where you are…');
    locate(run, 0);
  });

  if (!CONFIG || typeof CONFIG.token !== 'string' || !window.fetch || !window.Promise) { fail(); return; }
  readLabels();
  Promise.all([loadMapKit(), loadIndex()]).then(function (got) { start(got[0]); }).catch(fail);
})();
