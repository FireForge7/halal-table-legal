(function () {
  'use strict';
  var KEY = "0x4AAAAAAG8_ZbtqCoAwhtsU";
  var SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  var loading = null;

  function failure() {
    var e = new Error("The “not a robot” check did not finish. Check your connection and try again.");
    e.code = 'captcha';
    return e;
  }

  // Cloudflare's script, fetched the first time a check is asked for.
  function load() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    if (loading) return loading;
    loading = new Promise(function (resolve, reject) {
      var tag = document.createElement('script');
      var timer = setTimeout(done, 15000);
      function done() {
        clearTimeout(timer);
        tag.onload = tag.onerror = null;
        if (window.turnstile) { resolve(window.turnstile); return; }
        loading = null; // the next try fetches it again
        if (tag.parentNode) tag.parentNode.removeChild(tag);
        reject(failure());
      }
      tag.onload = tag.onerror = done;
      tag.src = SRC;
      tag.async = true;
      document.head.appendChild(tag);
    });
    return loading;
  }

  // Shows the check in box and resolves with its token, which works once and for
  // five minutes. onReady is called when the check is on the page. Most visitors
  // pass without a tap. Anything else (no key, blocked, an error, left unsolved)
  // rejects with the message above, and the box is hidden again.
  function solve(box, onReady) {
    if (!KEY || !window.Promise) return Promise.reject(failure());
    return load().then(function (T) {
      return new Promise(function (resolve, reject) {
        var id = null;
        var over = false;
        function done(token) {
          if (over) return;
          over = true;
          box.hidden = true;
          // After Turnstile's own callback has returned.
          setTimeout(function () { try { if (id != null) T.remove(id); } catch (e) {} }, 0);
          if (typeof token === 'string' && token) resolve(token);
          else reject(failure());
        }
        function failed() { done(''); return true; }
        box.hidden = false;
        try {
          id = T.render(box, {
            sitekey: KEY,
            size: 'flexible',
            theme: 'auto',
            retry: 'never',
            'response-field': false,
            callback: done,
            'error-callback': failed,
            'timeout-callback': failed,
            'expired-callback': failed,
            'unsupported-callback': failed
          });
        } catch (e) { failed(); }
        if (id == null) failed();
        if (!over && onReady) onReady();
      });
    });
  }

  window.HalalTableCaptcha = { solve: solve };

  // app-check/: run it at once, and tell the app what came of it.
  var app = document.getElementById('app-check');
  if (app) {
    var post = function (message) {
      var bridge = window.ReactNativeWebView;
      if (bridge && bridge.postMessage) bridge.postMessage(JSON.stringify(message));
    };
    solve(app, function () { post({ type: 'ready' }); }).then(
      function (token) { post({ type: 'token', token: token }); },
      function () { post({ type: 'failed' }); }
    );
  }
})();
