(function () {
  'use strict';
  var root = document.getElementById('account');
  var M = window.HalalTableMember;
  if (!root) return;
  function a(name) { return root.querySelector('[data-a="' + name + '"]'); }
  function field(form, name) { return form.elements.namedItem(name); }
  function show(el, on) { if (el) el.hidden = !on; }
  var NEXT = /^place\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  var MIN_PASSWORD = 8;
  var note = a('note');
  if (!M || !M.live) {
    note.textContent = 'Signing in on the web is not available just now. You can always sign in in the app.';
    show(note, true);
    return;
  }

  // Where to go after signing in: a place page, and nothing else.
  var next = '';
  var m = /(?:^|&)next=([^&]*)/.exec(location.hash.slice(1));
  if (m) { try { next = decodeURIComponent(m[1]); } catch (e) { next = ''; } }
  if (!NEXT.test(next)) next = '';
  if (next) a('back').href = './' + next;

  // The member the page is drawn for: Sign out is theirs, and their name is shown only to them.
  var shownFor = null;
  function signedIn(s) {
    shownFor = s.user.id;
    show(a('forms'), false);
    show(a('signed-in'), true);
    show(a('back'), !!next);
    document.querySelector('[data-a="title"]').textContent = 'Your account';
    var who = a('who');
    who.textContent = s.user.email || 'your account';
    M.username(s.user.id).then(function (name) {
      var now = M.session();
      if (name && now && now.user.id === s.user.id && shownFor === s.user.id) who.textContent = '@' + name + (s.user.email ? ' (' + s.user.email + ')' : '');
    }, function () {});
  }
  function signedOut() {
    shownFor = null;
    show(a('signed-in'), false);
    show(a('forms'), true);
    document.querySelector('[data-a="title"]').textContent = 'Sign in';
  }
  function render() { var s = M.session(); if (s) signedIn(s); else signedOut(); }

  function tab(which) {
    var up = which === 'up';
    a('tab-in').setAttribute('aria-selected', String(!up));
    a('tab-up').setAttribute('aria-selected', String(up));
    a('tab-in').tabIndex = up ? -1 : 0;
    a('tab-up').tabIndex = up ? 0 : -1;
    show(a('sign-in'), !up);
    show(a('sign-up'), up);
    show(a('created'), false);
    if (up) M.rules().then(null, function () {}); // ready for the username check
  }
  a('tab-in').addEventListener('click', function () { tab('in'); });
  a('tab-up').addEventListener('click', function () { tab('up'); });
  root.querySelector('[role="tablist"]').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    var up = a('tab-in').getAttribute('aria-selected') === 'true';
    tab(up ? 'up' : 'in');
    (up ? a('tab-up') : a('tab-in')).focus();
  });
  if (/(?:^|&)tab=up(?:&|$)/.test(location.hash.slice(1))) tab('up');

  function error(name, message) {
    var el = a(name);
    el.textContent = message || '';
    show(el, !!message);
  }
  // Shows the "not a robot" check in a form, when M asks for it.
  function check(name) {
    var C = window.HalalTableCaptcha;
    return C ? function () { return C.solve(a(name)); } : null;
  }
  function busy(button, on, label) {
    button.disabled = on;
    button.textContent = label;
  }

  a('sign-in').addEventListener('submit', function (e) {
    e.preventDefault();
    var button = a('in-submit');
    if (button.disabled) return;
    error('in-error', '');
    var email = field(a('sign-in'), 'email').value.trim();
    var password = field(a('sign-in'), 'password').value;
    if (!email || !password) { error('in-error', 'Enter your email and password.'); return; }
    busy(button, true, 'Signing in…');
    M.signIn(email, password, check('in-check')).then(function () {
      field(a('sign-in'), 'password').value = '';
      if (next) { location.replace('./' + next); return; }
      render();
    }, function (err) {
      error('in-error', err && err.message ? err.message : 'Sign in failed. Please try again.');
    }).then(function () { busy(button, false, 'Sign in'); });
  });

  var nameField = field(a('sign-up'), 'username');
  nameField.addEventListener('input', function () {
    var R = window.HalalTableTextRules;
    var name = nameField.value.trim();
    show(a('up-name-warning'), !!(R && name && R.containsProfanityInName(name)));
  });

  a('sign-up').addEventListener('submit', function (e) {
    e.preventDefault();
    var button = a('up-submit');
    if (button.disabled) return;
    error('up-error', '');
    var form = a('sign-up');
    var name = field(form, 'username').value.trim();
    var email = field(form, 'email').value.trim();
    var password = field(form, 'password').value;
    busy(button, true, 'Creating account…');
    M.rules().then(function (R) {
      // The app's order and words (src/app/auth/sign-up.tsx).
      if (!R.USERNAME_RE.test(name)) throw new Error('Username must be 3–24 characters: letters, digits, and underscores only.');
      if (!email) throw new Error('Enter your email address.');
      if (password.length < MIN_PASSWORD) throw new Error('Password must be at least ' + MIN_PASSWORD + ' characters.');
      try {
        R.assertCleanName(name);
      } catch (err) {
        throw new Error(err instanceof R.ProfanityError ? err.message : 'Please choose a different username.');
      }
      return M.signUp(email, password, name, check('up-check'));
    }).then(function (s) {
      field(form, 'password').value = '';
      if (s) {
        if (next) { location.replace('./' + next); return; }
        render();
        return;
      }
      a('created-text').textContent = 'We sent a confirmation link to ' + email + '. Open it to confirm your account, then come back and sign in. Not there in a minute or two? Check your spam folder.';
      show(form, false);
      show(a('created'), true);
      field(a('sign-in'), 'email').value = email;
    }, function (err) {
      error('up-error', err && err.message ? err.message : 'Sign up failed. Please try again.');
    }).then(function () { busy(button, false, 'Create account'); });
  });
  a('to-sign-in').addEventListener('click', function () { tab('in'); field(a('sign-in'), 'password').focus(); });

  a('sign-out').addEventListener('click', function () {
    var button = a('sign-out');
    var s = M.session();
    // Drawn for another member (or nobody) than the one signed in now: drawn again, and nothing sent.
    if (!s || s.user.id !== shownFor) { render(); return; }
    busy(button, true, 'Signing out…');
    M.signOut(shownFor).then(function () { busy(button, false, 'Sign out'); render(); });
  });

  M.onChange(render);
  render();
})();
