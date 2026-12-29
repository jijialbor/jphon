/* Portfolio page: filters, project panels, motion previews */
(function () {
  'use strict';

  document.documentElement.classList.add('pf_js'); // without JS, :target opens the panels

  /* Filters */
  var chips = document.querySelectorAll('.pf_filters .pf_chip');
  var cards = document.querySelectorAll('.pf_card');
  chips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var f = chip.dataset.filter;
      chips.forEach(function (c) {
        c.classList.toggle('active', c === chip);
        c.setAttribute('aria-pressed', String(c === chip));
      });
      cards.forEach(function (card) {
        card.hidden = f !== 'all' && card.dataset.cats.split(' ').indexOf(f) < 0;
        card.style.transition = 'none';
        card.classList.remove('is_in');
      });
      // the chosen projects arrive again (turntable.js looks on every scroll)
      void document.body.offsetWidth;
      cards.forEach(function (card) { card.style.transition = ''; });
      window.dispatchEvent(new Event('scroll'));
    });
  });

  /* Project panels: opened by #project-... so links and the Back button work */
  var current = null;
  var returnTo = null;
  var background = document.querySelectorAll('body > header, body > main, body > footer');

  function setPanel(panel) {
    if (panel === current) return;
    if (current) current.classList.remove('open');
    var wasOpen = current;
    current = panel;
    document.documentElement.classList.toggle('pf_lock', !!panel);
    background.forEach(function (el) { el.inert = !!panel; });
    if (panel) {
      returnTo = document.querySelector('.pf_card[href="#' + panel.id + '"]');
      panel.classList.add('open');
      panel.scrollTop = 0;
      panel.focus({ preventScroll: true });
    } else if (wasOpen && returnTo) {
      returnTo.focus({ preventScroll: true });
    }
  }

  function fromHash() {
    var hash = location.hash;
    if (hash.indexOf('#lg=') === 0 || hash.indexOf('&slide=') > -1) return; // lightbox
    setPanel(hash.indexOf('#project-') === 0 ? document.getElementById(hash.slice(1)) : null);
  }

  function open(hash, push) {
    if (push) history.pushState({ pf: true }, '', hash);
    fromHash();
  }

  function close() {
    if (!current) return;
    if (history.state && history.state.pf) {
      history.back(); // popstate closes the panel and keeps the scroll position
    } else {
      history.replaceState(null, '', location.pathname + location.search);
      fromHash();
    }
  }

  cards.forEach(function (card) {
    card.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      open(card.getAttribute('href'), true);
    });
  });
  document.querySelectorAll('.pf_close').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      close();
    });
  });
  // Escape closes the lightbox first (lightGallery handles that), then the panel
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !document.body.classList.contains('lg-on')) close();
  }, true);
  window.addEventListener('popstate', fromHash);
  window.addEventListener('hashchange', fromHash);
  fromHash();

  /* Motion previews: hover on desktop, tap or keyboard anywhere */
  var canHover = window.matchMedia('(hover: hover)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var players = document.querySelectorAll('.pf_video');

  function stop(btn) {
    btn.querySelector('video').pause();
    btn.classList.remove('playing');
    btn.setAttribute('aria-pressed', 'false');
  }
  function play(btn) {
    players.forEach(function (other) { if (other !== btn) stop(other); });
    btn.classList.add('playing');
    btn.setAttribute('aria-pressed', 'true');
    var started = btn.querySelector('video').play();
    if (started) started.catch(function () { stop(btn); });
  }
  players.forEach(function (btn) {
    if (canHover) {
      btn.addEventListener('mouseenter', function () { play(btn); });
      btn.addEventListener('mouseleave', function () { stop(btn); });
    }
    btn.addEventListener('click', function (e) {
      var hovering = canHover && e.detail > 0; // mouse users already get it on hover
      if (btn.classList.contains('playing') && !hovering) stop(btn);
      else play(btn);
    });
  });
})();
