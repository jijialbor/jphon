/*
  Shared by the moon (moon.js) and the CV galaxies (journey.js):
  drag to turn with a mouse or finger, a little spin after letting go, and
  smooth turns to a chosen angle. Also lets the text parts of a section (.cs_pop)
  arrive one after another.
*/
(function () {
  'use strict';

  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Returns show(on): parts that are on screen get .is_in in turn, or all lose it.
  // line: how far down the screen a part starts, 1 = the bottom edge
  window.jphonReveal = function (section, line) {
    var parts = [].slice.call(section.querySelectorAll('.cs_pop'));
    var next = 0; // when the next part may arrive
    return function (on) {
      var now = performance.now();
      // at the very end of the page the last parts can not come any higher
      var end = window.innerHeight + window.pageYOffset > document.documentElement.scrollHeight - 4;
      var limit = end ? Infinity : window.innerHeight * (line || 0.95);
      parts.forEach(function (part) {
        if (part.classList.contains('is_in') === on) return;
        var box = on && part.getBoundingClientRect();
        if (on && !box.width && !box.height) return; // not shown, e.g. filtered out
        if (on && box.top > limit) return;
        var passed = on && box.bottom < 0; // above the screen: nobody waits for it
        if (!passed) next = on ? Math.max(now, next + 170) : 0;
        part.style.transitionDelay = on && !passed ? Math.round(next - now) + 'ms' : '';
        part.classList.toggle('is_in', on);
      });
    };
  };

  // Sections with nothing else to do: they arrive on the way down and start over
  // once they are below the screen again
  if (!calm.matches) {
    [].forEach.call(document.querySelectorAll('.cs_arrive'), function (section) {
      var reveal = window.jphonReveal(section, 0.85);
      var open = false; // the loading screen is still in front
      function check() {
        if (open) reveal(section.getBoundingClientRect().top < window.innerHeight);
      }
      section.classList.add('is_ready');
      window.addEventListener('scroll', check, { passive: true });
      window.addEventListener('resize', check);
      window.addEventListener('load', check);
      setTimeout(function () { open = true; check(); }, 500);
    });
  }

  // options: yaw, pitch, minPitch, maxPitch, reach() = pixels per radian, wake()
  window.jphonTurntable = function (stage, options) {
    var spinX = 0;
    var spinY = 0;
    var target = null;
    var drag = null;
    var dragged = false;

    function limit(v) {
      return Math.max(options.minPitch, Math.min(options.maxPitch, v));
    }

    var table = {
      yaw: options.yaw,
      pitch: options.pitch,
      dragging: function () { return !!drag; },

      // turn the short way round
      goTo: function (yaw, pitch) {
        var turn = yaw - table.yaw;
        turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        target = { yaw: table.yaw + turn, pitch: pitch };
        spinX = spinY = 0;
        if (calm.matches) {
          table.yaw = target.yaw;
          table.pitch = pitch;
          target = null;
        }
        options.wake();
      },

      step: function (dt) {
        if (target) {
          var ease = 1 - Math.exp(-dt * 3);
          table.yaw += (target.yaw - table.yaw) * ease;
          table.pitch += (target.pitch - table.pitch) * ease;
          if (Math.abs(target.yaw - table.yaw) + Math.abs(target.pitch - table.pitch) < 0.0005) target = null;
        } else if (!drag) {
          table.yaw += spinX * dt;
          table.pitch = limit(table.pitch + spinY * dt);
          var slow = Math.exp(-dt * 2.2);
          spinX *= slow;
          spinY *= slow;
        }
      },
    };

    stage.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || !e.isPrimary) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp };
      dragged = false;
    });
    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      var dy = e.clientY - drag.y;
      if (!dragged) {
        if (Math.abs(dx) + Math.abs(dy) < 6) return;
        dragged = true;
        target = null;
        spinX = spinY = 0;
        stage.setPointerCapture(e.pointerId);
        stage.classList.add('dragging');
      }
      var turnX = dx / options.reach();
      var turnY = dy / options.reach();
      var dt = Math.max(0.008, (e.timeStamp - drag.time) / 1000);
      table.yaw += turnX;
      table.pitch = limit(table.pitch + turnY);
      spinX = spinX * 0.6 + (turnX / dt) * 0.4;
      spinY = spinY * 0.6 + (turnY / dt) * 0.4;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.time = e.timeStamp;
      options.wake();
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      // no throw when the pointer rested before letting go
      if (calm.matches || e.timeStamp - drag.time > 80) spinX = spinY = 0;
      drag = null;
      stage.classList.remove('dragging');
    }
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // letting go over a button after a drag must not press it
    stage.addEventListener('click', function (e) {
      if (!dragged || e.detail === 0) return;
      dragged = false;
      e.stopPropagation();
      e.preventDefault();
    }, true);

    return table;
  };
})();
