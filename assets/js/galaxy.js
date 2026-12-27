/*
  Galaxy background behind the whole homepage.
  A Milky Way painted once, with twinkling stars on top. Both drift with
  scrolling, the mouse, the moon and the CV galaxies (window.JPHON_SKY_TURN).
  journey.js sends 'jphon:warp' when it travels, and the stars rush past.
*/
(function () {
  'use strict';

  var sky = document.querySelector('.cs_galaxy');
  if (!sky) return;
  var band = sky.querySelector('.cs_galaxy_band');
  var WARP = 1300; // travel time in ms
  var warpStart = -WARP;
  var starCanvas = sky.querySelector('.cs_galaxy_stars');
  var ctx = starCanvas.getContext('2d');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var TINTS = ['#ffffff', '#ffffff', '#cfe6ff', '#bff6ff', '#ffe9cf'];
  var width = 0;
  var height = 0;
  var mouse = { x: 0, y: 0, toX: 0, toY: 0 };
  var stars = [];
  var frame = 0;

  // fixed seed: the same galaxy on every visit
  var seed = 19;
  function rnd() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  function spread() {
    return (rnd() + rnd() + rnd() + rnd() - 2) / 2;
  }

  function paint() {
    seed = 19;
    var w = (band.width = band.clientWidth);
    var h = (band.height = band.clientHeight);
    var c = band.getContext('2d');
    // Clouds are blended here at a sixth of the size and scaled up. Canvas gradients
    // would dither every layer, and hundreds of layers add up to a visible grid.
    var SMALL = 6;
    var sw = Math.ceil(w / SMALL);
    var sh = Math.ceil(h / SMALL);
    var mix = new Float32Array(sw * sh * 3);
    for (var i = 0; i < mix.length; i += 3) {
      mix[i] = 11;
      mix[i + 1] = 12;
      mix[i + 2] = 16;
    }

    // x, y and r are in the scene's own space, which may be turned or squashed
    function cloud(x, y, r, color, alpha) {
      var m = c.getTransform();
      var back = m.inverse();
      var rgb = color.split(',').map(Number);
      var cx = m.a * x + m.c * y + m.e;
      var cy = m.b * x + m.d * y + m.f;
      var rx = r * Math.sqrt(m.a * m.a + m.c * m.c);
      var ry = r * Math.sqrt(m.b * m.b + m.d * m.d);
      var x1 = Math.min(sw, Math.ceil((cx + rx) / SMALL));
      var y1 = Math.min(sh, Math.ceil((cy + ry) / SMALL));
      for (var py = Math.max(0, Math.floor((cy - ry) / SMALL)); py < y1; py++) {
        for (var px = Math.max(0, Math.floor((cx - rx) / SMALL)); px < x1; px++) {
          var dx = (px + 0.5) * SMALL - cx;
          var dy = (py + 0.5) * SMALL - cy;
          var lx = back.a * dx + back.c * dy;
          var ly = back.b * dx + back.d * dy;
          var fade = 1 - Math.sqrt(lx * lx + ly * ly) / r;
          if (fade <= 0) continue;
          fade *= alpha;
          var at = (py * sw + px) * 3;
          for (var n = 0; n < 3; n++) mix[at + n] += (rgb[n] - mix[at + n]) * fade;
        }
      }
    }
    function star(x, y, bright) {
      c.globalAlpha = 0.12 + rnd() * rnd() * bright;
      c.fillStyle = TINTS[Math.floor(rnd() * TINTS.length)];
      var s = 0.5 + rnd() * 0.8;
      c.fillRect(x, y, s, s);
    }
    // Milky Way seen from the side
    var length = Math.sqrt(w * w + h * h) * 1.1;
    var thick = Math.max(260, Math.min(w, h) * 0.5);
    c.translate(w / 2, h / 2);
    c.rotate(w > h ? -0.5 : -1);
    for (i = 0; i < 150; i++) {
      cloud((rnd() - 0.5) * length, spread() * thick * 0.6, thick * (0.14 + rnd() * 0.36),
        pick(['88,132,190', '92,190,214', '150,150,190', '196,170,150']), 0.05);
    }
    for (i = 0; i < 90; i++) { // dust lanes
      var lane = (rnd() - 0.5) * length;
      cloud(lane, Math.sin(lane / 170) * thick * 0.06 + spread() * thick * 0.16, thick * (0.04 + rnd() * 0.12), '12,13,17', 0.2);
    }

    var soft = document.createElement('canvas');
    soft.width = sw;
    soft.height = sh;
    var small = soft.getContext('2d');
    var pixels = small.createImageData(sw, sh);
    for (i = 0; i < sw * sh; i++) {
      var grain = rnd(); // random rounding, so soft slopes show no steps
      for (var k = 0; k < 3; k++) pixels.data[i * 4 + k] = Math.floor(mix[i * 3 + k] + grain);
      pixels.data[i * 4 + 3] = 255;
    }
    small.putImageData(pixels, 0, 0);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingQuality = 'high';
    c.drawImage(soft, 0, 0, soft.width * SMALL, soft.height * SMALL);
    c.restore();
    var total = Math.min(9000, Math.round((w * h) / 170));
    for (i = 0; i < total; i++) {
      star((rnd() - 0.5) * length, rnd() < 0.8 ? spread() * thick : (rnd() - 0.5) * length, 0.65);
    }
  }

  function pick(list) {
    return list[Math.floor(rnd() * list.length)];
  }

  function makeStars() {
    stars = [];
    var total = Math.round(Math.max(110, Math.min(280, (width * height) / 5000)));
    for (var i = 0; i < total; i++) {
      var depth = rnd();
      stars.push({
        x: rnd(), y: rnd(), depth: depth, size: 0.5 + depth * depth * 1.2,
        beat: 0.4 + rnd() * 1.3, phase: rnd() * 7, tint: TINTS[Math.floor(rnd() * TINTS.length)],
      });
    }
  }

  function wrap(v, max) {
    return ((v % max) + max) % max;
  }

  function draw(now) {
    frame = 0;
    var still = calm.matches;
    var time = still ? 0 : now / 1000;
    var turn = still ? 0 : window.JPHON_SKY_TURN || 0;
    var scroll = still ? 0 : window.pageYOffset;
    mouse.x += (mouse.toX - mouse.x) * 0.05;
    mouse.y += (mouse.toY - mouse.y) * 0.05;

    var page = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var x = Math.sin(turn) * -1.5 - mouse.x;
    var y = -Math.min(1, scroll / page) * 9 - mouse.y;
    band.style.transform = 'translate3d(' + x.toFixed(3) + '%,' + y.toFixed(3) + '%,0)';

    // travelling: stars rush outward, then settle where they belong
    var trip = still ? 1 : Math.max(0, Math.min(1, (now - warpStart) / WARP));
    var speed = Math.sin(trip * Math.PI);
    var push = trip < 0.5 ? 1 + trip * trip * 5 : 1 - (1 - trip) * (1 - trip) * 3;

    ctx.clearRect(0, 0, width, height);
    stars.forEach(function (s) {
      ctx.globalAlpha = 0.5 + 0.4 * Math.sin(time * s.beat + s.phase);
      ctx.fillStyle = ctx.strokeStyle = s.tint;
      var sx = wrap(s.x * width + turn * (10 + s.depth * 50) - mouse.x * s.depth * 18, width);
      var sy = wrap(s.y * height - scroll * (0.03 + s.depth * 0.12) - mouse.y * s.depth * 18, height);
      ctx.beginPath();
      if (trip < 1) {
        var dx = sx - width / 2;
        var dy = sy - height / 2;
        var tail = push + speed * (0.15 + s.depth * 0.4);
        ctx.lineWidth = s.size * 1.6;
        ctx.moveTo(width / 2 + dx * push, height / 2 + dy * push);
        ctx.lineTo(width / 2 + dx * tail, height / 2 + dy * tail);
        ctx.stroke();
      } else {
        ctx.arc(sx, sy, s.size, 0, 7);
        ctx.fill();
      }
    });
    if (!still) frame = requestAnimationFrame(draw);
  }

  function resize() {
    var w = sky.clientWidth;
    var h = sky.clientHeight;
    if (w === width && h === height) return;
    width = w;
    height = h;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    starCanvas.width = Math.round(w * ratio);
    starCanvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    paint();
    makeStars();
    if (!frame) frame = requestAnimationFrame(draw);
  }

  window.addEventListener('jphon:warp', function () {
    warpStart = performance.now();
  });
  window.addEventListener('resize', resize);
  window.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch' || calm.matches) return;
    mouse.toX = e.clientX / width - 0.5;
    mouse.toY = e.clientY / height - 0.5;
  }, { passive: true });
  resize();
})();
