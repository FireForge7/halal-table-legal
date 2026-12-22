(function () {
  'use strict';
  var LIVE = window.HALAL_TABLE_LIVE || null;
  var STORE = "halaltable.session";
  var RULES_SRC = "./assets/text-rules.js?v=2c192d00e9";
  var CONFIRMED_URL = "https://halaltable.app/email-confirmed.html";
  var listeners = [];
  // The refresh on its way, for each member: a member is never handed another's.
  var refreshing = {};
  var rulesLoad = null;

  function nowSec() { return Math.floor(Date.now() / 1000); }
  function failure(message, code, status) {
    var e = new Error(message);
    e.code = code || null;
    e.status = status || 0;
    return e;
  }
  function qs(pairs) { return new URLSearchParams(pairs).toString(); }

  // ---- The session ----------------------------------------------------------
  function valid(s) {
    return !!s && typeof s.access_token === 'string' && typeof s.refresh_token === 'string' &&
      typeof s.expires_at === 'number' && !!s.user && typeof s.user.id === 'string';
  }
  function read() {
    try {
      var s = JSON.parse(window.localStorage.getItem(STORE) || 'null');
      return valid(s) ? s : null;
    } catch (e) {
      return null;
    }
  }
  function write(s) {
    try {
      if (s) window.localStorage.setItem(STORE, JSON.stringify(s));
      else window.localStorage.removeItem(STORE);
    } catch (e) {
      // Storage refused (private mode): the member stays signed out.
    }
    changed();
  }
  function changed() {
    var s = read();
    listeners.slice().forEach(function (fn) { try { fn(s); } catch (e) {} });
  }
  // Signed in or out in another tab.
  window.addEventListener('storage', function (e) { if (e.key === STORE || e.key === null) changed(); });

  // ---- Requests -------------------------------------------------------------
  function messageOf(body, status) {
    if (body && typeof body === 'object') {
      var m = body.msg || body.message || body.error_description || body.error;
      if (typeof m === 'string' && m.trim()) return m.trim();
    }
    return status
      ? 'Halal Table could not do that just now (' + status + '). Try again in a minute.'
      : 'Halal Table could not be reached. Check your connection and try again.';
  }
  function send(url, init) {
    if (!LIVE || !window.fetch) return Promise.reject(failure('Halal Table could not be reached. Try again in a minute.'));
    return fetch(url, init).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        if (text) { try { body = JSON.parse(text); } catch (e) { body = text; } }
        if (!res.ok) {
          var code = body && typeof body === 'object' ? (body.code || body.error_code || null) : null;
          throw failure(messageOf(body, res.status), code == null ? null : String(code), res.status);
        }
        return body;
      });
    }, function () {
      throw failure(messageOf(null, 0));
    });
  }

  // Auth: what supabase-js sends for src/services/auth.ts.
  function auth(path, body, jwt) {
    var init = {
      method: 'POST',
      headers: {
        apikey: LIVE.key,
        Authorization: 'Bearer ' + (jwt || LIVE.key),
        'Content-Type': 'application/json;charset=UTF-8',
        'X-Supabase-Api-Version': '2024-01-01'
      }
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    return send(LIVE.url + '/auth/v1' + path, init);
  }
  function keep(body) {
    if (!body || typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string' ||
        !body.user || typeof body.user.id !== 'string') return null;
    var s = {
      access_token: body.access_token,
      refresh_token: body.refresh_token,
      expires_at: typeof body.expires_at === 'number' ? body.expires_at : nowSec() + (Number(body.expires_in) || 3600),
      user: { id: body.user.id, email: typeof body.user.email === 'string' ? body.user.email : '' }
    };
    write(s);
    return s;
  }

  // The "not a robot" check, as withCaptcha does it in src/lib/captcha.ts: a request
  // goes first without a token, and once more with one if the server refuses it for
  // that. solve shows the check and resolves with its token (assets/captcha.js).
  function withCaptcha(solve, send) {
    function refused(e) { return e.code === 'captcha_failed' || /captcha/i.test(e.message || ''); }
    function notPassed() { return failure("The “not a robot” check did not finish. Check your connection and try again.", 'captcha'); }
    return send({}).then(null, function (first) {
      if (!refused(first)) throw first;
      if (!solve) throw notPassed();
      return solve().then(function (token) {
        return send({ captcha_token: token }).then(null, function (second) {
          throw refused(second) ? notPassed() : second;
        });
      });
    });
  }

  function signIn(email, password, solve) {
    if (!LIVE) return Promise.reject(failure('Signing in is not available just now.'));
    return withCaptcha(solve, function (security) {
      return auth('/token?' + qs([['grant_type', 'password']]), { email: email, password: password, gotrue_meta_security: security });
    }).then(function (body) {
      var s = keep(body);
      if (!s) throw failure('Sign in failed. Please try again.');
      return s;
    });
  }

  // Resolves with the session, or null when the email must be confirmed first.
  function signUp(email, password, username, solve) {
    if (!LIVE) return Promise.reject(failure('Creating an account is not available just now.'));
    return rules().then(function (R) {
      // As signUpWithPassword does: the username is shown on every review.
      R.assertCleanName(username);
      return withCaptcha(solve, function (security) {
        return auth('/signup?' + qs([['redirect_to', CONFIRMED_URL]]), {
          email: email,
          password: password,
          data: { username: username },
          gotrue_meta_security: security,
          code_challenge: null,
          code_challenge_method: null
        });
      });
    }).then(keep);
  }

  // A refresh belongs to the member whose session it refreshes. What it answers is
  // kept only while that member is still the one signed in here: a member signed out,
  // or another signed in, while it was on its way is never written over. A refresh
  // token refused signs out only the session it came from, and another tab's newer
  // session for the same member is taken instead.
  function refresh(s) {
    var uid = s.user.id;
    if (refreshing[uid]) return refreshing[uid];
    var ended = function () { return failure('Your session ended. Please sign in again.', 'signed_out', 401); };
    var p = auth('/token?' + qs([['grant_type', 'refresh_token']]), { refresh_token: s.refresh_token })
      .then(function (body) {
        var now = read();
        if (!now || now.user.id !== uid) throw ended();
        // Another tab refreshed first, and kept its session: that one stays.
        if (now.refresh_token !== s.refresh_token) return now;
        var next = keep(body);
        if (!next || next.user.id !== uid) throw ended();
        return next;
      }, function (e) {
        var now = read();
        // Another tab may have used this refresh token already, and kept the new session.
        if (now && now.user.id === uid && now.refresh_token !== s.refresh_token) return now;
        if (e.status >= 400 && e.status < 500) {
          if (now && now.refresh_token === s.refresh_token) write(null);
          throw ended();
        }
        throw e;
      })
      .then(function (x) { delete refreshing[uid]; return x; }, function (e) { delete refreshing[uid]; throw e; });
    refreshing[uid] = p;
    return p;
  }

  // The session to send with, its access token current (refreshed within a minute of
  // running out), or null when signed out.
  function current() {
    var s = read();
    if (!s) return Promise.resolve(null);
    if (s.expires_at - 60 > nowSec()) return Promise.resolve(s);
    return refresh(s);
  }
  // A current access token, or null when signed out.
  function token() {
    return current().then(function (s) { return s ? s.access_token : null; });
  }

  // Signs out the member a page was drawn for (uid), never another: if someone else
  // is signed in here now, or signs in while the token is read, nothing is cleared and
  // no logout is sent (false). The logout goes only with that member's own token, so
  // it ends only their sessions everywhere, as the app's signOut does.
  function signOut(uid) {
    var had = read();
    if (!had) return Promise.resolve(true);
    if (uid !== undefined && had.user.id !== uid) return Promise.resolve(false);
    var who = had.user.id;
    return current().then(null, function () { return null; }).then(function (s) {
      var now = read();
      if (!now) return true; // signed out on the way (a refused refresh token)
      if (now.user.id !== who) return false;
      write(null);
      if (!s || s.user.id !== who) return true;
      return auth('/logout?' + qs([['scope', 'global']]), undefined, s.access_token).then(function () { return true; }, function () { return true; });
    });
  }

  // PostgREST: what supabase-js sends for src/services. With a session the
  // member's token goes, so row-level security sees the member (their own
  // rows, and the authors they blocked hidden); without one, the public key.
  // opts.as names the member a request is for (null: nobody signed in): it goes
  // only with that member's token, or the public key for nobody, and only if that
  // member is still the one stored in this browser as it leaves (after any refresh);
  // for anyone else it is not sent, and fails with the code 'other_member'. opts.member: it needs a member signed in.
  // opts.still: asked last, once the token is read (a refresh can take a while), and
  // nothing is sent unless it is still true: the code 'not_sent'.
  function rest(method, path, opts) {
    opts = opts || {};
    if (!LIVE) return Promise.reject(failure('Halal Table could not be reached. Try again in a minute.'));
    function go(s) {
      // Checked against the session stored in this browser as it leaves, not only as it
      // was when the token was read: a sign-out, or another member signed in, while the
      // token was read or refreshed (here or in another tab) is never sent for.
      var stored = read();
      if ((s ? s.user.id : null) !== (stored ? stored.user.id : null)) {
        if (opts.as !== undefined) throw failure('Someone else is signed in now, so this was not sent.', 'other_member', 0);
        if (opts.member) throw failure('Please sign in first.', 'signed_out', 401);
        s = null; // a read for nobody in particular: with the public key
      }
      var who = s ? s.user.id : null;
      if (opts.as !== undefined && who !== opts.as) throw failure('Someone else is signed in now, so this was not sent.', 'other_member', 0);
      if (opts.member && !s) throw failure('Please sign in first.', 'signed_out', 401);
      if (opts.still && !opts.still()) throw failure('This was not sent.', 'not_sent', 0);
      var jwt = s ? s.access_token : null;
      var h = { apikey: LIVE.key, Authorization: 'Bearer ' + (jwt || LIVE.key) };
      if (method === 'GET' || method === 'HEAD') h['Accept-Profile'] = 'public';
      else { h['Content-Profile'] = 'public'; h['Content-Type'] = 'application/json'; }
      if (opts.prefer) h.Prefer = opts.prefer;
      if (opts.single) h.Accept = 'application/vnd.pgrst.object+json';
      var init = { method: method, headers: h };
      if (opts.body !== undefined) init.body = JSON.stringify(opts.body);
      return send(LIVE.url + '/rest/v1/' + path, init);
    }
    return current().then(function (used) {
      return Promise.resolve(used).then(go).then(null, function (e) {
        // A token that ran out on the way (a sleeping laptop): refresh once and retry,
        // for the same member (go checks it again).
        var s = read();
        if (used && e.status === 401 && s && s.access_token === used.access_token) {
          return refresh(s).then(go);
        }
        throw e;
      });
    });
  }

  // The app's checks on what members write (assets/text-rules.js), loaded the
  // first time a form needs them. Without them nothing is sent.
  function rules() {
    var R = window.HalalTableTextRules;
    if (R && typeof R.assertCleanPost === 'function') return Promise.resolve(R);
    if (rulesLoad) return rulesLoad;
    rulesLoad = new Promise(function (resolve, reject) {
      var tag = document.createElement('script');
      var timer = setTimeout(function () { done(false); }, 20000);
      function done(ok) {
        clearTimeout(timer);
        tag.onload = tag.onerror = null;
        var loaded = window.HalalTableTextRules;
        if (ok && loaded && typeof loaded.assertClean === 'function' && typeof loaded.assertCleanName === 'function' &&
            typeof loaded.assertCleanPost === 'function' &&
            typeof loaded.containsProfanity === 'function' && loaded.USERNAME_RE instanceof RegExp) {
          resolve(loaded);
          return;
        }
        rulesLoad = null;
        if (tag.parentNode) tag.parentNode.removeChild(tag);
        reject(failure('The checks on what you write could not load, so nothing was sent. Try again in a minute.', 'rules'));
      }
      tag.onload = function () { done(true); };
      tag.onerror = function () { done(false); };
      tag.src = RULES_SRC;
      tag.async = true;
      document.head.appendChild(tag);
    });
    return rulesLoad;
  }

  // The member's username, for "Signed in as".
  function username(id) {
    return rest('GET', 'profiles?' + qs([['select', 'username'], ['id', 'eq.' + id]])).then(function (rows) {
      return Array.isArray(rows) && rows[0] && typeof rows[0].username === 'string' ? rows[0].username : '';
    });
  }

  window.HalalTableMember = {
    live: !!(LIVE && window.fetch && window.Promise && window.URLSearchParams),
    session: read,
    token: token,
    signIn: signIn,
    signUp: signUp,
    signOut: signOut,
    rest: rest,
    qs: qs,
    rules: rules,
    username: username,
    onChange: function (fn) { listeners.push(fn); }
  };
})();
