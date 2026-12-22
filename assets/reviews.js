(function () {
  'use strict';
  var place = document.getElementById('place');
  var box = document.getElementById('reviews');
  var M = window.HalalTableMember;
  var T = window.HalalTableReviewRules;
  if (!place || !box || !M || !M.live || !T) return;

  var PLACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var id = place.dataset.mode === 'built' ? place.dataset.id : '';
  if (!id) {
    var m = /^\/place\/([0-9a-fA-F-]{36})\/?$/.exec(location.pathname);
    id = m ? m[1].toLowerCase() : '';
  }
  if (!PLACE_ID.test(id)) return;

  var REASONS = [{"key":"not_halal","en":"Not actually halal","ar":"ليس حلالًا في الواقع"},{"key":"incorrect_info","en":"Incorrect information","ar":"معلومات غير صحيحة"},{"key":"closed_permanently","en":"Permanently closed","ar":"مغلق نهائيًا"},{"key":"profanity","en":"Inappropriate language or image","ar":"لغة أو صورة غير لائقة"},{"key":"harassment","en":"Harassment","ar":"مضايقة"},{"key":"spam","en":"Spam","ar":"إزعاج"},{"key":"other","en":"Other","ar":"أخرى"}];
  var PHOTOS_NOTE = {"en":"Its published photos will be taken down too.","ar":"ستُزال صورها المنشورة أيضًا."};
  var MAX_BODY = 3000;
  var MAX_DETAILS = 1000;
  var PAGE = 20;
  var SIGN_IN = './account/#next=' + encodeURIComponent('place/' + id);
  var AUTHOR = '*,author:profiles!reviews_user_id_fkey(id,username,display_name,avatar_url)';
  // The app's PLACE_PHOTO_COLUMNS (src/types/database.ts).
  var PHOTO_COLUMNS = 'id,place_id,user_id,storage_path,width,height,caption,kind,status,review_id,created_at';
  var qs = M.qs;

  // One rule: a form belongs to one member, and every write reads first.
  // drawnFor: the member the page is drawn for (null: signed out). Whenever the member
  // signed in here is someone else, signed in or out here or in another tab, and
  // whether or not this tab has heard of it yet, the page starts again for them
  // (same(), reset()) before anything more is drawn, read or sent.
  // flash: one line about what the member just did, shown once, by the reread that follows.
  // signedOut: the line for a save or a delete stopped because the member was signed
  // out on the way; shown while nobody is signed in.
  // listFailed: the reviews could not load, and the note's Try again reads everything.
  // mineFor: the member whose own review the newest answered read found (or found none
  // of). Until one has, that member's review is unknown: not read yet, or the read failed
  // (mineUnknown, which says so). While it is unknown there is no Write or Edit button,
  // since a new review would replace one we could not see. helpfulFor, nameFor: the
  // members the Helpful marks and the username were read for. formNode: the open form,
  // kept while the page around it is drawn again, so nothing typed into it is lost; it
  // belongs to the member it was opened for (formNode.owner), is never shown to another,
  // and sends nothing for another.
  // formNote, formTyped: a line, and the words typed into a new-review form that became
  // the edit form, which the next form shows at its top. opening: the member whose Write
  // or Edit is reading their review before the form opens.
  var state = { reviews: [], helpful: null, helpfulFor: null, mine: null, mineUnknown: false, mineFor: null, shown: PAGE, drawnFor: null, listFailed: false, signedOut: '', name: '', nameFor: null, open: null, opening: null, formNode: null, formNote: '', formTyped: '', flash: '' };
  var FOUND_MINE = 'You already have a review of this place, written since this form opened. Here it is, to edit.';
  var FOUND_ON_OPEN = 'You already have a review of this place, written since this page opened. Here it is, to edit.';
  var MINE_GONE = 'Your review of this place was deleted since this page opened, so this is a new one.';
  var MINE_UNCHECKED = 'Not saved: your own review could not be read just now, and saving could replace it. Press Try again, then save.';
  var SAVE_GONE = 'Your review of this place was deleted since this form opened, so nothing was saved. This is a new one.';
  var SAVE_CHANGED = 'Your review of this place changed since this form opened, so nothing was saved. Here it is now, to edit.';
  var DELETE_UNCHECKED = 'Not deleted: your own review could not be read just now. Press Try again, then delete.';
  var DELETE_CHANGED = 'Your review of this place was replaced since this form opened, so nothing was deleted. Here it is now, to edit.';
  var SIGNED_OUT_SAVE = 'You were signed out, so nothing was saved.';
  var SIGNED_OUT_DELETE = 'You were signed out, so nothing was deleted.';
  var SWITCHED = 'Nothing was sent: another member was signed in here just then. Try again.';
  // Why a save, a delete or a report stopped before it was sent: it is no longer this
  // member's, their own review is not the one the form is for (SWAP), or theirs could
  // not be read.
  var STOPPED = {}, UNCHECKED = {};
  // Not sent: stopped here, or by member.js's last check (opts.still) once the token was read.
  function stopped(e) { return e === STOPPED || !!(e && e.code === 'not_sent'); }
  function Swap(line, carry) { this.line = line; this.carry = carry; }
  var loading = 0, opening = 0, ownSeq = 0, ownSeen = 0;
  // How many times the page has started again (reset), and whether a read of the list is on its way.
  var resets = 0, reading = false;

  function r(name) { return box.querySelector('[data-r="' + name + '"]'); }
  function show(el, on) { if (el) el.hidden = !on; }
  // Elements from fixed tags, attributes and text: never markup from data.
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') el.textContent = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { el.addEventListener(ev, v[ev]); });
      else if (k === 'hidden') el.hidden = !!v;
      else el.setAttribute(k, v === true ? '' : String(v));
    });
    (kids || []).forEach(function (kid) { if (kid != null) el.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid); });
    return el;
  }
  function bilingual(en, ar, cls) {
    return h('span', { class: cls || null }, [en, ' ', h('span', { class: 'ar', lang: 'ar', text: ar })]);
  }
  function stars(value, size) {
    var n = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
    var el = h('span', { class: 'stars' + (size ? ' ' + size : ''), role: 'img', 'aria-label': n + ' out of 5 stars' });
    for (var i = 1; i <= 5; i += 1) el.appendChild(h('span', { class: i <= n ? 'on' : 'off', 'aria-hidden': 'true', text: '★' }));
    return el;
  }
  function day(iso) {
    var d = new Date(iso);
    return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function nameOf(review) {
    var u = review && review.author && typeof review.author.username === 'string' ? review.author.username.trim() : '';
    return u || 'Community member';
  }
  function tagList(tags) {
    var keep = (Array.isArray(tags) ? tags : []).filter(function (t) { return T.isReviewTag(t); });
    if (!keep.length) return null;
    return h('ul', { class: 'review-tags', 'aria-label': 'Quick tags' }, keep.map(function (t) {
      var meta = T.REVIEW_TAG_META[t];
      return h('li', null, [bilingual(meta.label, meta.ar)]);
    }));
  }
  function note(text) {
    var el = r('note');
    el.textContent = text || '';
    show(el, !!text);
  }
  // A line about what the member just did. While the reviews could not load it goes
  // after that line, so its Try again stays (one such line at a time).
  function say(text) {
    if (!state.listFailed) { note(text); return; }
    var el = r('note');
    var old = el.querySelector('[data-said]');
    if (old) el.removeChild(old);
    el.appendChild(h('span', { 'data-said': '', text: ' ' + text }));
    show(el, true);
  }
  // As say(), for a line that must not be lost: while a read of the list is on its way,
  // the list it draws says it (or, if it fails, says it after its Try again).
  function tell(text) {
    if (reading) { state.flash = text; return; }
    say(text);
  }
  // The line about what the member just did goes; while the reviews could not load, the
  // note's Try again stays.
  function unsay() {
    if (!state.listFailed) { note(''); return; }
    var old = r('note').querySelector('[data-said]');
    if (old) old.parentNode.removeChild(old);
  }
  function signedOutError(err) { return err && err.code === 'signed_out'; }
  // A request member.js did not send, because another member (or nobody) was signed in.
  function otherMember(err) { return err && err.code === 'other_member'; }
  function goSignIn() { location.href = SIGN_IN; }
  function nowId() { var s = M.session(); return s ? s.user.id : null; }

  // ---- The member's own review ------------------------------------------------
  // Read as the app's query is. Each read takes a number when it starts, and its answer is
  // taken only if no read begun later has been taken already: an older answer never
  // overrides a newer one. A failed read leaves the review unknown.
  function readOwn(uid) {
    var n = (ownSeq += 1);
    var p = M.rest('GET', 'reviews?' + qs([['select', '*'], ['place_id', 'eq.' + id], ['user_id', 'eq.' + uid]]), { as: uid }).then(function (rows) {
      return { n: n, row: Array.isArray(rows) && rows[0] ? rows[0] : null };
    }, function (e) {
      if (signedOutError(e) || otherMember(e)) throw e;
      return { n: n, failed: true };
    });
    p.n = n;
    return p;
  }
  function takeOwn(uid, got) {
    if (got.n <= ownSeen) return;
    ownSeen = got.n;
    state.mineUnknown = !!got.failed;
    state.mineFor = got.failed ? null : uid;
    if (!got.failed) state.mine = got.row;
  }
  // What the member has just saved or deleted: known without a read, and newer than any read begun before.
  function knowOwn(uid, row) { takeOwn(uid, { n: (ownSeq += 1), row: row }); }
  // Unknown again, until a read answers (a read already on its way may).
  function unknownOwn() { state.mineUnknown = true; state.mineFor = null; }

  // ---- One member at a time ----------------------------------------------------
  // True while the page is drawn for the member signed in now. Otherwise the page
  // starts again for whoever is (reset), and this is false: the caller does nothing more.
  function same() {
    if (nowId() === state.drawnFor) return true;
    reset();
    return false;
  }
  // Nothing drawn for the last member stays (their form, Edit or Write, their lines,
  // "Your review", their Helpful marks, an open report or block, their name and the
  // line about what they just did), nothing of theirs can be sent (every request names
  // its member), and the new member's own read follows.
  function reset() {
    resets += 1;
    state.drawnFor = nowId();
    state.open = null;
    state.formNode = null;
    state.formNote = '';
    state.formTyped = '';
    state.flash = '';
    if (state.drawnFor) state.signedOut = '';
    state.mine = null;
    state.mineFor = null;
    state.mineUnknown = false;
    state.helpful = null;
    state.helpfulFor = null;
    state.opening = null;
    opening += 1;
    state.name = '';
    state.nameFor = null;
    state.listFailed = false;
    // The last member's list goes too: it was read with their token, so without the
    // authors they blocked. The new member's own read draws theirs.
    state.reviews = [];
    state.shown = PAGE;
    render();
    load();
    note('Reading reviews from Halal Table…');
  }

  // ---- Reading ----------------------------------------------------------------
  function load() {
    if (!same()) return; // reset reads, for the member signed in now
    var ticket = (loading += 1);
    reading = true;
    var uid = nowId();
    if (state.nameFor !== uid) who();
    // Every read is sent as the member it is for (or as nobody), never as another.
    var list = M.rest('GET', 'reviews?' + qs([['select', AUTHOR], ['place_id', 'eq.' + id], ['status', 'eq.published'], ['order', 'created_at.desc']]), { as: uid });
    // Without counts the reviews still show, with no Helpful (as in the app).
    var counts = M.rest('POST', 'rpc/review_helpful_counts', { body: { in_place_id: id }, as: uid }).then(null, function (e) {
      if (otherMember(e)) throw e;
      return null;
    });
    // The member's own review is its own read, as in the app: if it fails, the list still shows.
    var own = uid ? readOwn(uid) : null;
    var reads = [list, counts, own || Promise.resolve(null)];
    return Promise.all(reads).then(function (out) {
      if (ticket !== loading) return;
      reading = false;
      // Read for a member who is no longer the one signed in: the page starts again for
      // the one who is, or (drawn for them already) reads again.
      if (nowId() !== uid) { if (same()) load(); return; }
      state.listFailed = false;
      state.reviews = Array.isArray(out[0]) ? out[0].filter(function (x) { return x && typeof x.id === 'string'; }) : [];
      state.helpful = null;
      state.helpfulFor = uid;
      if (Array.isArray(out[1])) setCounts(out[1]);
      if (own) takeOwn(uid, out[2]);
      else { state.mine = null; state.mineFor = null; state.mineUnknown = false; }
      render();
    }, function (err) {
      if (ticket !== loading) return;
      reading = false;
      // The session ended, or another member signed in, while reading (or for a moment,
      // so a read was not sent): as above.
      if (nowId() !== uid || otherMember(err)) { if (same()) load(); return; }
      state.reviews = [];
      state.listFailed = true;
      // The member's own review is unknown again: no Write button until a read finds it.
      if (own) takeOwn(uid, { n: own.n, failed: true });
      r('list').textContent = '';
      r('summary').textContent = '';
      show(r('more'), false);
      // An open form stays, as it is, with what was typed and whatever it is
      // holding; the rest of the member's lines come back with the next read.
      // Only this member's form: the page is drawn for them (same() above).
      if (!state.formNode || state.formNode.owner !== uid || state.open !== 'form') state.formNode = null;
      var keep = state.formNode;
      Array.prototype.slice.call(r('me').childNodes).forEach(function (n) { if (n !== keep) r('me').removeChild(n); });
      note('Reviews could not load just now.');
      r('note').appendChild(document.createTextNode(' '));
      r('note').appendChild(h('button', { type: 'button', class: 'link', text: 'Try again', on: { click: function () { if (!same()) return; note('Reading reviews from Halal Table…'); load(); } } }));
      // What the member just did, waiting for this read to say it: said after the Try again.
      if (state.flash) { var said = state.flash; state.flash = ''; say(said); }
      reveal();
    });
  }

  function reveal() {
    // Never for a place that is no longer listed (assets/place.js says so).
    var gone = place.querySelector('[data-f="gone"]');
    show(box, !(gone && !gone.hidden));
  }

  // ---- Showing ----------------------------------------------------------------
  function render() {
    if (!same()) return;
    var list = state.reviews;
    var count = list.length;
    var summary = r('summary');
    summary.textContent = '';
    if (count) {
      var avg = list.reduce(function (sum, x) { return sum + (Number(x.rating) || 0); }, 0) / count;
      summary.appendChild(stars(avg, 'big'));
      summary.appendChild(document.createTextNode(' ' + avg.toFixed(1) + ' · ' + count + (count === 1 ? ' review' : ' reviews')));
    }
    var flash = state.flash;
    state.flash = '';
    note(flash || (count ? '' : 'No reviews yet. Share your experience to help others decide.'));
    renderMe();
    var ol = r('list');
    ol.textContent = '';
    list.slice(0, state.shown).forEach(function (review) { ol.appendChild(item(review)); });
    var more = r('more');
    show(more, count > state.shown);
    reveal();
  }

  function renderMe() {
    if (!same()) return;
    var me = r('me');
    var s = M.session();
    var uid = s ? s.user.id : null;
    // A form belongs to the member it was opened for, and is never shown to another.
    if (state.formNode && state.formNode.owner !== uid) state.open = null;
    if (!s || state.open !== 'form') state.formNode = null;
    // An open form stays where it is, with what the member typed and where they are typing.
    var keep = state.formNode;
    var known = !!s && state.mineFor === uid;
    var mine = known ? state.mine : null;
    var typing = false;
    // A new-review form, and the read has found a review of the member's own (written
    // in the app since the form opened): saving would replace it unseen, so the form
    // becomes the edit form for that review, with what was typed shown above it to copy.
    // Never while it holds a save, whose own answer decides what comes next.
    if (keep && mine && !keep.forReview && !keep.isHeld()) {
      typing = keep.contains(document.activeElement);
      state.formTyped = keep.typed();
      if (keep.parentNode === me) me.removeChild(keep);
      keep = state.formNode = null;
      state.formNote = FOUND_MINE;
    }
    // A guard only: nothing takes an open form off the page now (a failed read keeps it).
    // The same form, never a fresh one: a fresh form would not be holding a save or a delete.
    if (keep && keep.parentNode !== me) me.appendChild(keep);
    Array.prototype.slice.call(me.childNodes).forEach(function (n) { if (n !== keep) me.removeChild(n); });
    function add(el) { me.insertBefore(el, keep); }
    if (!s) {
      if (state.signedOut) {
        add(h('p', { class: 'reviews-status', role: 'status' }, [state.signedOut + ' ', h('a', { href: SIGN_IN, text: 'Sign in' })]));
      }
      add(h('p', { class: 'reviews-write' }, [
        h('a', { class: 'button line', href: SIGN_IN, text: 'Sign in to write a review' }),
        ' ',
        h('span', { class: 'muted', text: 'The same account as the Halal Table app.' })
      ]));
      return;
    }
    var line = h('p', { class: 'reviews-who muted' }, ['Signed in', state.name && state.nameFor === uid ? ' as @' + state.name : '', '. ',
      // Signs out only the member the page is drawn for: never another signed in since.
      h('button', { type: 'button', class: 'link', text: 'Sign out', on: { click: function () {
        if (!same()) return;
        M.signOut(uid).then(function (done) { if (!done) same(); });
      } } })]);
    add(line);
    if (mine && mine.status === 'pending') {
      add(h('p', { class: 'reviews-status' }, [bilingual(T.REVIEW_AWAITING_MODERATOR.en, T.REVIEW_AWAITING_MODERATOR.ar)]));
    } else if (mine && mine.status === 'removed') {
      add(h('p', { class: 'reviews-status', text: 'A moderator removed your review, so others do not see it.' }));
    }
    // Above an open form too, whose Save asks for it (MINE_UNCHECKED). Not while the
    // reviews could not load: the note's Try again reads this too.
    if (state.mineUnknown && !state.listFailed) {
      add(h('p', { class: 'reviews-status' }, ['Your own review could not load just now. ',
        h('button', { type: 'button', class: 'link', text: 'Try again', on: { click: function () { load(); } } })]));
    }
    if (state.open === 'form') {
      if (keep) return;
      // A form only for a review this member's read has answered for.
      if (known) { state.formNode = form(uid); me.appendChild(state.formNode); if (typing) focusForm(); return; }
      state.open = null;
    }
    if (!known) return; // not read yet, or the read failed (said above)
    var had = !!mine;
    var open = h('button', { type: 'button', class: 'button solid', text: had ? 'Edit your review' : 'Write a review', disabled: state.opening === uid });
    open.addEventListener('click', function () { openForm(uid, had, open); });
    add(h('p', { class: 'reviews-write' }, [open]));
  }

  // Write or Edit: the member's own review is read first, as the app's sheet reads it
  // when it opens (once its read is a minute old), so the form is for the review the
  // member has now, written here or in the app: found, the edit form; none, a new one;
  // failed, the line that offers Try again.
  function openForm(owner, had, button) {
    if (!same()) return;
    if (nowId() !== owner) { renderMe(); return; }
    var ticket = (opening += 1);
    state.opening = owner;
    button.disabled = true;
    unsay();
    readOwn(owner).then(function (got) {
      if (ticket !== opening) return;
      state.opening = null;
      if (nowId() !== owner) { renderMe(); return; }
      takeOwn(owner, got);
      if (state.mineFor === owner) {
        state.open = 'form';
        state.formNode = null;
        if (state.mine && !had) state.formNote = FOUND_ON_OPEN;
        else if (!state.mine && had) state.formNote = MINE_GONE;
      }
      renderMe();
      if (state.open === 'form') { focusForm(); return; }
      var again = Array.prototype.filter.call(r('me').querySelectorAll('button'), function (b) { return b.textContent === 'Try again'; })[0];
      if (again) again.focus();
    }, function () {
      // The session ended on the way: the page is drawn again, signed out.
      if (ticket !== opening) return;
      state.opening = null;
      renderMe();
    });
  }

  function item(review) {
    // Drawn for the member signed in now, whoever the list was read for.
    var me = nowId();
    var mineToo = !!me && review.user_id === me;
    var name = nameOf(review);
    var head = h('div', { class: 'review-head' }, [
      h('span', { class: 'review-avatar', 'aria-hidden': 'true', text: name.charAt(0).toUpperCase() || '?' }),
      h('span', { class: 'review-author', text: name }),
      mineToo ? h('span', { class: 'review-you', text: 'Your review' }) : null,
      h('time', { class: 'review-date', datetime: review.created_at || null, text: day(review.created_at) })
    ]);
    var li = h('li', { class: 'review', 'data-review': review.id }, [
      head,
      stars(review.rating),
      tagList(review.tags),
      typeof review.body === 'string' && review.body.trim() ? h('p', { class: 'review-body', text: review.body.trim() }) : null
    ]);
    var actions = h('div', { class: 'review-actions' });
    var control = helpfulControl(review);
    if (control) actions.appendChild(control);
    if (!mineToo) {
      actions.appendChild(h('button', { type: 'button', class: 'link', text: 'Report', on: { click: function () { openPanel(li, 'report', review); } } }));
      if (review.author && typeof review.author.id === 'string') {
        actions.appendChild(h('button', { type: 'button', class: 'link', text: 'Block ' + name, on: { click: function () { openPanel(li, 'block', review); } } }));
      }
    }
    if (actions.childNodes.length) li.appendChild(actions);
    li.appendChild(h('div', { class: 'review-panel', 'data-panel': '' }));
    return li;
  }

  // Helpful: a count on the member's own review, a button on anyone else's; none without counts.
  // A member's marks are drawn only for that member.
  function helpfulControl(review) {
    var me = nowId();
    if (!state.helpful || state.helpfulFor !== me) return null;
    var counts = state.helpful[review.id];
    var count = counts ? counts.count : 0;
    if (me && review.user_id === me) return count ? h('span', { class: 'helpful', text: 'Helpful · ' + count }) : null;
    var marked = !!(counts && counts.mine);
    return h('button', {
      type: 'button',
      class: 'helpful' + (marked ? ' is-marked' : ''),
      'aria-pressed': String(marked),
      'aria-label': marked ? 'Helpful, marked. ' + count + ' in all. Take it back' : 'Mark helpful. ' + count + ' so far',
      text: count ? 'Helpful · ' + count : 'Helpful',
      on: { click: function (e) { helpful(review, marked, e.currentTarget); } }
    });
  }
  function setCounts(rows) {
    if (!Array.isArray(rows)) throw new Error('no counts');
    state.helpful = {};
    rows.forEach(function (row) {
      if (row && typeof row.review_id === 'string') state.helpful[row.review_id] = { count: Number(row.helpful_count) || 0, mine: !!row.marked_by_me };
    });
  }
  // Every Helpful control in the list drawn again from the counts, nothing else.
  function refreshHelpful(focusId) {
    if (!same()) return;
    Array.prototype.forEach.call(r('list').querySelectorAll('li[data-review]'), function (li) {
      var rid = li.getAttribute('data-review');
      var review = state.reviews.filter(function (x) { return x.id === rid; })[0];
      if (!review) return;
      var old = li.querySelector('.review-actions > .helpful');
      var next = helpfulControl(review);
      if (old && next) old.parentNode.replaceChild(next, old);
      else if (old) old.parentNode.removeChild(old);
      else if (next) {
        var actions = li.querySelector('.review-actions');
        if (!actions) { actions = h('div', { class: 'review-actions' }); li.insertBefore(actions, li.querySelector('[data-panel]')); }
        actions.insertBefore(next, actions.firstChild);
      }
      if (rid === focusId && next && next.tagName === 'BUTTON') next.focus();
    });
  }

  // ---- Writing a review -----------------------------------------------------
  function focusForm() {
    var first = r('me').querySelector('input[name="rating"]:checked') || r('me').querySelector('input[name="rating"]');
    if (first) first.focus();
  }

  // Built only for a member whose own review has been read (renderMe's known), so it is that review.
  function form(owner) {
    var mine = state.mine;
    var picked = mine && Array.isArray(mine.tags) ? mine.tags.filter(function (t) { return T.isReviewTag(t); }) : [];
    var f = h('form', { class: 'member-form review-form', novalidate: true, 'aria-label': mine ? 'Edit your review' : 'Write a review' });
    f.owner = owner;
    f.forReview = mine ? mine.id : null;
    f.isHeld = function () { return busy; };
    // What the member put into the form: the stars, the tags and the words, shown above
    // the form that takes its place (they are not put into it).
    f.typed = function () {
      var c = chosenStars();
      var t = Array.prototype.map.call(f.querySelectorAll('input[name="tag"]:checked'), function (x) { return T.REVIEW_TAG_META[x.value] ? T.REVIEW_TAG_META[x.value].label : ''; }).filter(Boolean);
      var words = area.value.trim();
      return [c ? c + (c === 1 ? ' star' : ' stars') : '', t.join(', '), words].filter(Boolean).join(' · ');
    };
    if (state.formNote) {
      f.appendChild(h('p', { class: 'reviews-status', role: 'status', text: state.formNote }));
      state.formNote = '';
    }
    if (state.formTyped) {
      f.appendChild(h('p', { class: 'review-typed' }, [h('span', { class: 'muted', text: 'What you had typed: ' }), h('span', { text: state.formTyped })]));
      state.formTyped = '';
    }

    var rate = h('fieldset', { class: 'stars-input' }, [h('legend', { text: 'Your rating' })]);
    var starRow = h('div', { class: 'star-row' });
    for (var i = 1; i <= 5; i += 1) {
      var rid = 'rate-' + i;
      starRow.appendChild(h('input', { type: 'radio', name: 'rating', id: rid, value: String(i), checked: mine && Number(mine.rating) === i }));
      starRow.appendChild(h('label', { for: rid, title: i + (i === 1 ? ' star' : ' stars'), 'data-star': String(i) }, [
        h('span', { 'aria-hidden': 'true', text: '★' }),
        h('span', { class: 'sr', text: i + (i === 1 ? ' star' : ' stars') })
      ]));
    }
    rate.appendChild(starRow);
    f.appendChild(rate);
    // Brass up to the chosen star (or the one under the pointer).
    function paint(upTo) {
      Array.prototype.forEach.call(starRow.querySelectorAll('label'), function (l) {
        l.classList.toggle('on', Number(l.getAttribute('data-star')) <= upTo);
      });
    }
    function chosenStars() { var c = starRow.querySelector('input:checked'); return c ? Number(c.value) : 0; }
    starRow.addEventListener('change', function () { paint(chosenStars()); });
    starRow.addEventListener('mouseover', function (e) {
      if (busy) return; // held: the stars do not answer the pointer either
      var l = e.target && e.target.closest ? e.target.closest('label') : null;
      if (l) paint(Number(l.getAttribute('data-star')));
    });
    starRow.addEventListener('mouseleave', function () { paint(chosenStars()); });
    paint(chosenStars());

    var tags = h('fieldset', { class: 'tags-input' }, [h('legend', null, ['Quick tags ', h('span', { class: 'muted', text: '(optional, up to ' + T.MAX_REVIEW_TAGS + ')' })])]);
    var tagBox = h('div', { class: 'tag-choices' });
    T.REVIEW_TAG_ORDER.forEach(function (t) {
      var meta = T.REVIEW_TAG_META[t];
      var tid = 'tag-' + t;
      tagBox.appendChild(h('span', { class: 'tag-choice' }, [
        h('input', { type: 'checkbox', id: tid, name: 'tag', value: t, checked: picked.indexOf(t) >= 0 }),
        h('label', { for: tid }, [bilingual(meta.label, meta.ar)])
      ]));
    });
    tags.appendChild(tagBox);
    f.appendChild(tags);
    tagBox.addEventListener('change', function (e) {
      var on = tagBox.querySelectorAll('input:checked');
      if (on.length > T.MAX_REVIEW_TAGS && e.target && e.target.checked) e.target.checked = false;
    });

    var area = h('textarea', { id: 'review-body', name: 'body', rows: '5', maxlength: String(MAX_BODY), placeholder: 'What did you eat, and how did you find the halal status?', 'aria-describedby': 'review-count' });
    area.value = mine && typeof mine.body === 'string' ? mine.body : '';
    var counter = h('p', { class: 'hint', id: 'review-count', text: area.value.length + ' / ' + MAX_BODY });
    area.addEventListener('input', function () { counter.textContent = area.value.length + ' / ' + MAX_BODY; });
    f.appendChild(h('label', { for: 'review-body' }, ['Your review ', h('span', { class: 'muted', text: '(optional)' })]));
    f.appendChild(area);
    f.appendChild(counter);

    var err = h('p', { class: 'form-error', role: 'alert', hidden: true });
    f.appendChild(err);
    var save = h('button', { type: 'submit', class: 'button solid', text: mine ? 'Save changes' : 'Post review' });
    var cancel = h('button', { type: 'button', class: 'button line', text: 'Cancel', on: { click: function () { if (busy) return; state.open = null; renderMe(); } } });
    var row = h('p', { class: 'form-actions' }, [save, ' ', cancel]);
    f.appendChild(row);

    function fail(message) { err.textContent = message; show(err, !!message); }
    // Still the open form, for the member signed in now: else it sends nothing, and closes.
    function live() { return state.formNode === f && nowId() === owner; }
    function stop() { if (state.formNode === f) { state.open = null; renderMe(); } }
    // Every save and every delete reads the member's own review first, and goes ahead
    // only if it is the review this form is for (none, for a new one), by the answer to
    // that read and by any newer one already taken (reads can answer out of order).
    // Anything else is shown instead, as it is now, and nothing is sent.
    function decide(got, deleting) {
      takeOwn(owner, got);
      if (got.failed) { unknownOwn(); throw UNCHECKED; }
      function fits(row) { return mine ? !!row && row.id === mine.id && (deleting || row.updated_at === mine.updated_at) : !row; }
      var gotFits = fits(got.row);
      if (gotFits && (state.mineFor !== owner || fits(state.mine))) return;
      var now = gotFits ? state.mine : got.row;
      knowOwn(owner, now);
      if (!mine) throw new Swap(FOUND_MINE, true);
      if (!now) throw new Swap(deleting ? MINE_GONE : SAVE_GONE, !deleting);
      throw new Swap(deleting ? DELETE_CHANGED : SAVE_CHANGED, !deleting);
    }
    // The form for the review as it is now, with the line that says why, and what was typed above it.
    function swap(e) {
      state.formTyped = e.carry ? f.typed() : '';
      state.formNote = e.line;
      state.formNode = null;
      state.open = 'form';
      renderMe();
      focusForm();
    }
    // A save or a delete pressed for a member who is no longer the one signed in, or for
    // a form no longer open: nothing more happens here, and if the member was signed
    // out on the way before anything was sent, the page says so. True when handled.
    function gone(e, signedOutLine) {
      if (nowId() === owner && !stopped(e)) {
        if (!otherMember(e)) return false;
        fail(SWITCHED); // signed in again since: the form is theirs, and stays
        return true;
      }
      if (!nowId() && (stopped(e) || otherMember(e) || signedOutError(e))) state.signedOut = signedOutLine;
      if (same()) { if (state.formNode === f) state.open = null; renderMe(); }
      return true;
    }

    // While a save or a delete is on its way nothing in the form answers, as
    // with the app's busy (Submit, Delete review, Delete and Keep held, the
    // sheet and its stars and words locked). So a save can never land after a
    // delete and bring the review back, nor a delete after a save. What was
    // live comes back if the request fails.
    var busy = false, held = [];
    function hold(on) {
      busy = on;
      if (on) {
        held = Array.prototype.filter.call(f.querySelectorAll('button, input, textarea, select'), function (el) { return !el.disabled; });
        held.forEach(function (el) { el.disabled = true; });
      } else {
        held.forEach(function (el) { el.disabled = false; });
        held = [];
      }
    }

    if (mine) {
      var del = h('button', { type: 'button', class: 'link danger', text: 'Delete review' });
      var confirmRow = h('p', { class: 'confirm-row', hidden: true }, ['Delete your rating and review for good? ']);
      // Deleting a review takes its published photos down too (0019). As in the
      // app, the place's published photos are read as fetchPlacePhotos does
      // (src/services/photos.ts), each time Delete review is pressed, so a photo
      // a moderator published since the form opened is counted. The line is
      // left out only once the latest read says this review has none; before
      // it answers, or if it fails, the line is shown.
      var photosNote = bilingual(PHOTOS_NOTE.en, PHOTOS_NOTE.ar, 'confirm-note');
      photosNote.setAttribute('data-r', 'photos-note');
      confirmRow.appendChild(photosNote);
      var photoRead = 0;
      function readPhotos() {
        var mineNow = ++photoRead;
        show(photosNote, true);
        M.rest('GET', 'place_photos?' + qs([['select', PHOTO_COLUMNS], ['place_id', 'eq.' + id], ['status', 'eq.published'], ['order', 'created_at.desc']]), { as: owner }).then(function (rows) {
          if (mineNow !== photoRead) return;
          var some = !Array.isArray(rows) || rows.some(function (p) { return p && p.review_id === mine.id && p.status === 'published'; });
          show(photosNote, some);
        }, function () { if (mineNow === photoRead) show(photosNote, true); });
      }
      var yes = h('button', { type: 'button', class: 'button danger', text: 'Delete' });
      var no = h('button', { type: 'button', class: 'button line', text: 'Keep' });
      confirmRow.appendChild(yes); confirmRow.appendChild(document.createTextNode(' ')); confirmRow.appendChild(no);
      del.addEventListener('click', function () {
        if (busy) return;
        if (!live()) { stop(); return; }
        readPhotos();
        show(confirmRow, true);
        show(del, false);
        no.focus();
      });
      no.addEventListener('click', function () { if (busy) return; show(confirmRow, false); show(del, true); });
      yes.addEventListener('click', function () {
        if (busy) return;
        if (!live()) { stop(); return; }
        hold(true);
        fail('');
        // Read first (fetchMyReview's request): deleted only if it is still this review,
        // so the photos line above was for the review that goes.
        readOwn(owner).then(function (got) {
          if (!live()) throw STOPPED;
          decide(got, true);
          // deleteReview (src/services/reviews.ts)
          return M.rest('DELETE', 'reviews?' + qs([['place_id', 'eq.' + id], ['user_id', 'eq.' + owner]]), { member: true, as: owner, still: live });
        }).then(function () {
          if (nowId() !== owner) { same(); return; } // another member's page now, drawn by their own read
          state.open = null;
          knowOwn(owner, null);
          state.flash = 'Your review was deleted.';
          load();
        }, function (e) {
          hold(false);
          if (gone(e, SIGNED_OUT_DELETE)) return;
          if (e instanceof Swap) { swap(e); return; }
          if (e === UNCHECKED) { renderMe(); fail(DELETE_UNCHECKED); return; }
          if (signedOutError(e)) { goSignIn(); return; }
          fail(e && e.message ? e.message : 'Your review could not be deleted. Try again in a minute.');
        });
      });
      f.appendChild(h('p', { class: 'form-delete' }, [del]));
      f.appendChild(confirmRow);
    }

    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy || save.disabled) return;
      fail('');
      // Opened for another member than the one signed in now: it closes, and sends nothing.
      if (!live()) { stop(); return; }
      var checked = f.querySelector('input[name="rating"]:checked');
      var rating = checked ? Number(checked.value) : 0;
      // upsertReview's own check, in its words.
      if (!(rating >= 1 && rating <= 5 && Math.floor(rating) === rating)) { fail('Rating must be between 1 and 5 stars.'); return; }
      var chosen = Array.prototype.map.call(f.querySelectorAll('input[name="tag"]:checked'), function (x) { return x.value; });
      // As the app: tags go only once there is something to say about them.
      var sendTags = chosen.length > 0 || (mine && Array.isArray(mine.tags) && mine.tags.length > 0);
      var next = { rating: rating, body: area.value.trim(), tags: sendTags ? chosen : undefined };
      if (mine && !T.reviewChanged({ rating: Number(mine.rating), body: mine.body, tags: mine.tags || [] }, next)) {
        state.open = null;
        renderMe();
        return;
      }
      hold(true);
      save.textContent = 'Saving…';
      M.rules().then(function (R) {
        R.assertCleanPost(next.body || null);
        // The member's own review is read once more, just before the save (and only while
        // the form is still theirs), so one written or changed since (in the app, or
        // another tab) is never replaced unseen.
        if (!live()) throw STOPPED;
        return readOwn(owner);
      }).then(function (got) {
        if (!live()) throw STOPPED;
        decide(got, false);
        // upsertReview (src/services/reviews.ts), field for field.
        var row = { place_id: id, user_id: owner, rating: rating, body: next.body || null };
        if (sendTags) row.tags = T.normalizeTags(chosen);
        return M.rest('POST', 'reviews?' + qs([['on_conflict', 'place_id,user_id'], ['select', '*']]), {
          body: row,
          prefer: 'resolution=merge-duplicates, return=representation',
          single: true,
          member: true,
          as: owner,
          still: live
        });
      }).then(function (saved) {
        if (nowId() !== owner) { same(); return; } // another member's page now, drawn by their own read
        state.open = null;
        if (saved && typeof saved === 'object') knowOwn(owner, saved);
        state.flash = saved && saved.status === 'pending' ? '' : 'Thanks. Your review is saved.';
        load();
      }, function (e) {
        hold(false);
        save.textContent = mine ? 'Save changes' : 'Post review';
        if (gone(e, SIGNED_OUT_SAVE)) return;
        // Not the review this form is for: the form for the one there is now, with what was typed shown.
        if (e instanceof Swap) { swap(e); return; }
        // Unknown: the line with Try again is drawn above the form.
        if (e === UNCHECKED) { renderMe(); fail(MINE_UNCHECKED); return; }
        if (signedOutError(e)) { goSignIn(); return; }
        fail(e && e.message ? e.message : 'Your review could not be saved. Try again in a minute.');
      });
    });
    return f;
  }

  // ---- Helpful ----------------------------------------------------------------
  function helpful(review, marked, button) {
    if (!same()) return;
    var s = M.session();
    if (!s) { goSignIn(); return; }
    var uid = s.user.id;
    // Drawn for another member (signed out or in since): drawn again, and nothing sent.
    if (state.helpfulFor !== uid) { refreshHelpful(); return; }
    button.disabled = true;
    var done = marked
      // unmarkHelpful (src/services/helpful.ts)
      ? M.rest('DELETE', 'review_helpful_votes?' + qs([['review_id', 'eq.' + review.id], ['user_id', 'eq.' + uid]]), { member: true, as: uid })
      // markHelpful: a mark already there (23505) counts as done.
      : M.rest('POST', 'review_helpful_votes', { body: { review_id: review.id, user_id: uid }, member: true, as: uid }).then(null, function (e) {
          if (e && e.code === '23505') return null;
          throw e;
        });
    // Then the counts read again, as the app's query is; only the Helpful controls change,
    // so an open form or report keeps what was typed into it.
    done.then(function () {
      if (nowId() !== uid) return; // another member's page now
      return M.rest('POST', 'rpc/review_helpful_counts', { body: { in_place_id: id }, as: uid }).then(function (rows) {
        if (nowId() === uid) setCounts(rows);
      }).then(null, function () {
        if (nowId() !== uid || !state.helpful) return;
        var c = state.helpful[review.id] || { count: 0, mine: false };
        state.helpful[review.id] = { count: Math.max(0, c.count + (marked ? -1 : 1)), mine: !marked };
      });
    }).then(function () { refreshHelpful(review.id); }, function (e) {
      button.disabled = false;
      // For a member no longer signed in (or not sent): the page is theirs no more.
      if (nowId() !== uid || otherMember(e)) { refreshHelpful(); return; }
      if (signedOutError(e)) { goSignIn(); return; }
      say(e.message);
    });
  }

  // ---- Report and Block -----------------------------------------------------
  // A report or a block belongs, like a review form, to the member who opened it: for
  // anyone else it closes and sends nothing.
  function openPanel(li, kind, review) {
    if (!same()) return;
    var owner = nowId();
    if (!owner) { goSignIn(); return; }
    var panel = li.querySelector('[data-panel]');
    if (panel.getAttribute('data-panel') === kind) { closePanel(panel); return; }
    Array.prototype.forEach.call(box.querySelectorAll('[data-panel]'), closePanel);
    panel.setAttribute('data-panel', kind);
    panel.appendChild(kind === 'report' ? reportForm(review, panel, owner) : blockConfirm(review, panel, owner));
    var first = panel.querySelector('input, button');
    if (first) first.focus();
  }
  function closePanel(panel) { panel.setAttribute('data-panel', ''); panel.textContent = ''; }

  function reportForm(review, panel, owner) {
    var f = h('form', { class: 'member-form report-form', novalidate: true, 'aria-label': 'Report this review' });
    var set = h('fieldset', null, [h('legend', { text: 'Why are you reporting this review?' })]);
    REASONS.forEach(function (reason) {
      var rid = 'reason-' + review.id + '-' + reason.key;
      set.appendChild(h('span', { class: 'reason' }, [
        h('input', { type: 'radio', name: 'reason', id: rid, value: reason.key }),
        h('label', { for: rid }, [bilingual(reason.en, reason.ar)])
      ]));
    });
    f.appendChild(set);
    var did = 'details-' + review.id;
    var details = h('textarea', { id: did, name: 'details', rows: '3', maxlength: String(MAX_DETAILS) });
    f.appendChild(h('label', { for: did }, ['Details ', h('span', { class: 'muted', text: '(optional)' })]));
    f.appendChild(details);
    var err = h('p', { class: 'form-error', role: 'alert', hidden: true });
    f.appendChild(err);
    var send = h('button', { type: 'submit', class: 'button solid', text: 'Send report' });
    f.appendChild(h('p', { class: 'form-actions' }, [send, ' ', h('button', { type: 'button', class: 'button line', text: 'Cancel', on: { click: function () { closePanel(panel); } } })]));
    function fail(message) { err.textContent = message; show(err, !!message); }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (send.disabled) return;
      fail('');
      var picked = f.querySelector('input[name="reason"]:checked');
      if (!picked) { fail('Please choose a reason.'); return; }
      if (nowId() !== owner) { closePanel(panel); same(); return; }
      send.disabled = true;
      send.textContent = 'Sending…';
      // Pressed by this member, and the page has not started again since (for them or for
      // another): it is sent, even if the list was drawn again on the way and took the
      // panel with it. Otherwise it is not sent, and the member is told.
      var at = resets;
      function here() { return at === resets && nowId() === owner; }
      M.rules().then(function (R) {
        // submitReport (src/services/reports.ts)
        var text = details.value.trim() || null;
        R.assertClean(text);
        if (!here()) throw STOPPED;
        return M.rest('POST', 'reports', {
          body: { reporter_id: owner, target_type: 'review', target_id: review.id, reason: picked.value, details: text },
          member: true,
          as: owner,
          still: here
        });
      }).then(function () {
        // Sent. The page is brought up to date first (same()): another member's now, nothing of it
        // is shown; this member's, started again on the way, it is said in the note.
        same();
        if (nowId() !== owner) return;
        if (!box.contains(f)) {
          // Sent, and the panel was taken away on the way: said in the note instead.
          tell('Your report was sent. A moderator will take a look.');
          return;
        }
        panel.textContent = '';
        panel.appendChild(h('p', { class: 'reviews-status', role: 'status' }, [
          h('strong', null, [bilingual('Report submitted', 'تم إرسال البلاغ')]),
          ' A moderator will take a look. Thank you for keeping the listings honest.'
        ]));
      }, function (e) {
        send.disabled = false;
        send.textContent = 'Send report';
        if (stopped(e) || nowId() !== owner || otherMember(e)) {
          if (box.contains(f)) closePanel(panel);
          // Never dropped in silence: the member who pressed it, if they are the one signed in
          // now (the page drawn for them by same()), is told.
          same();
          if (nowId() === owner) tell('Your report was not sent. Try again.');
          return;
        }
        if (signedOutError(e)) { goSignIn(); return; }
        fail(e && e.message ? e.message : 'The report could not be sent. Try again in a minute.');
      });
    });
    return f;
  }

  function blockConfirm(review, panel, owner) {
    var name = nameOf(review);
    var wrap = h('div', { class: 'confirm-row', role: 'group', 'aria-label': 'Block ' + name + '?' }, [
      h('p', { text: 'Block ' + name + '? You will no longer see their reviews, replies, photos or confirmations. You can unblock them in the Halal Table app, from your profile.' })
    ]);
    var err = h('p', { class: 'form-error', role: 'alert', hidden: true });
    var yes = h('button', { type: 'button', class: 'button danger', text: 'Block' });
    var no = h('button', { type: 'button', class: 'button line', text: 'Cancel', on: { click: function () { closePanel(panel); } } });
    wrap.appendChild(err);
    wrap.appendChild(h('p', { class: 'form-actions' }, [yes, ' ', no]));
    yes.addEventListener('click', function () {
      if (nowId() !== owner) { closePanel(panel); same(); return; }
      yes.disabled = true;
      yes.textContent = 'Blocking…';
      // As a report: sent unless the page has started again since it was pressed.
      var at = resets;
      // blockUser (src/services/blocks.ts): already blocked (23505) is done.
      M.rest('POST', 'user_blocks', { body: { blocker_id: owner, blocked_id: review.author.id }, member: true, as: owner, still: function () { return at === resets && nowId() === owner; } }).then(null, function (e) {
        if (e && e.code === '23505') return null;
        throw e;
      }).then(function () {
        var fresh = same(); // false: the page started again, and its own read is on its way
        if (nowId() !== owner) return; // another member's page now, drawn by their own read
        state.flash = 'You blocked ' + name + '.';
        if (fresh) load();
      }, function (e) {
        yes.disabled = false;
        yes.textContent = 'Block';
        if (stopped(e) || nowId() !== owner || otherMember(e)) {
          if (box.contains(wrap)) closePanel(panel);
          same();
          if (nowId() === owner) tell(name + ' was not blocked. Try again.');
          return;
        }
        if (signedOutError(e)) { goSignIn(); return; }
        err.textContent = e.message;
        show(err, true);
      });
    });
    return wrap;
  }

  // The next page added below the ones shown, which stay as they are.
  r('more').addEventListener('click', function () {
    if (!same()) return;
    var from = state.shown;
    state.shown += PAGE;
    state.reviews.slice(from, state.shown).forEach(function (review) { r('list').appendChild(item(review)); });
    show(r('more'), state.reviews.length > state.shown);
  });

  // The member's username, for the line above their review; read with every read for a new member.
  function who() {
    var uid = nowId();
    state.name = '';
    state.nameFor = uid;
    if (!uid) return;
    M.username(uid).then(function (name) {
      if (nowId() === uid && state.nameFor === uid && state.name !== name) { state.name = name; renderMe(); }
    }, function () {});
  }
  // Signed in or out, here or in another tab: the page starts again at once if the
  // member is not the one it is drawn for (reset). The same check runs before anything
  // is drawn or read, so a change this tab has not heard of yet is met there too.
  M.onChange(function () { same(); });
  state.drawnFor = nowId();
  load();
})();
