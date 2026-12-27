/*
  The CV journey (homepage, #journey)

  Every category is a galaxy and every CV entry is a star in it. The entries live
  in index.html as <li data-group data-label>. Add, remove or edit one there and
  its star follows; nothing here needs to change.
*/
(function () {
  'use strict';

  var root = document.getElementById('journey');
  if (!root || !window.IntersectionObserver) return;

  var stage = root.querySelector('.cs_map_stage');
  var glCanvas = root.querySelector('.cs_map_gl');
  var pathCanvas = root.querySelector('.cs_map_path');
  var path = pathCanvas.getContext('2d');
  var tabs = [].slice.call(root.querySelectorAll('.cs_journey_tabs button'));
  var count = root.querySelector('.cs_journey_count');
  var status = root.querySelector('.cs_journey_status');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var TILT = 0.66; // 0 looks at the galaxy edge-on, 1.57 from above
  var CAMERA = 3.4; // distance, in galaxy radii
  var LEAVE = 520; // ms
  var ARRIVE = 1100;
  // the first time on screen: the galaxy unwinds, then its CV stars light up in turn
  var UNWIND = 2000;
  var FIRST = 900; // the first star
  var EACH = 260; // every next one
  var LIGHT = 420; // one star lighting up

  // Path colour and star colours (core, arms, highlights) of each galaxy.
  // The button and label colours are in moon.css.
  var GALAXIES = {
    experience: { accent: '#83f0ff', shape: spiral, colors: [[1, 0.86, 0.66], [0.36, 0.62, 1], [0.55, 0.95, 1]] },
    education: { accent: '#ffc978', shape: ring, colors: [[1, 0.8, 0.5], [1, 0.6, 0.3], [1, 0.88, 0.66]] },
    software: { accent: '#c9adff', shape: barred, colors: [[1, 0.78, 0.92], [0.56, 0.36, 1], [0.95, 0.5, 0.9]] },
  };

  /*------------------------------------------------------------
    CV entries as stars
  ------------------------------------------------------------*/
  var sites = [].slice.call(root.querySelectorAll('.cs_journey_sites > li')).map(function (el) {
    return { el: el, group: el.dataset.group, label: el.dataset.label };
  });
  if (!sites.length) return;

  function inGroup(name) {
    return sites.filter(function (s) { return s.group === name; });
  }

  Object.keys(GALAXIES).forEach(function (name) {
    var group = inGroup(name);
    group.forEach(function (site, i) {
      site.angle = (i / group.length) * 2 * Math.PI;
      site.radius = i % 2 ? 0.68 : 0.88;
    });
  });

  sites.forEach(function (site) {
    var pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'cs_map_pin';
    var dot = document.createElement('span');
    dot.className = 'cs_map_dot';
    var label = document.createElement('span');
    label.className = 'cs_map_label';
    label.textContent = site.label;
    pin.appendChild(dot);
    pin.appendChild(label);
    pin.addEventListener('click', function () { select(site); });
    stage.appendChild(pin);
    site.pin = pin;
    site.name = label;
  });

  var current = sites[0];
  var galaxy = current.group; // the galaxy on screen; follows current after the trip
  var intro = calm.matches ? Infinity : -1; // ms since the opening began, -1 = still closed
  var trip = null; // { phase: 'leave' | 'arrive', time: ms since it began }
  var visible = false;
  var frame = 0;
  var last = 0;
  var clock = 0;
  var width = 0;
  var height = 0;
  var center = { x: 0, y: 0 };
  var small = false; // phone layout
  var unit = 1; // galaxy radius in CSS pixels
  var mouse = { x: 0, y: 0, toX: 0, toY: 0 };
  var view = { sy: 0, cy: 1, sp: 0, cp: 1, zoom: 1, fade: 1, wind: 0 };

  var table = window.jphonTurntable(stage, {
    yaw: facing(current) - 1.6,
    pitch: TILT,
    minPitch: 0.15,
    maxPitch: 1.4,
    reach: function () { return unit; },
    wake: wake,
  });

  // the angle that brings a star to the front, a little off centre
  function facing(site) {
    return 0.1 - site.angle;
  }

  function select(site, silent) {
    current = site;
    if (!silent) intro = Infinity; // no waiting for the opening
    var group = inGroup(site.group);
    sites.forEach(function (s) {
      s.el.classList.toggle('active', s === site);
      s.pin.classList.toggle('active', s === site);
      s.pin.setAttribute('aria-pressed', s === site);
    });
    tabs.forEach(function (tab) {
      tab.setAttribute('aria-pressed', tab.dataset.group === site.group);
    });
    var place = group.indexOf(site) + 1 + ' of ' + group.length;
    count.textContent = place;
    if (!silent) {
      status.textContent = site.el.textContent.replace(/\s+/g, ' ').trim() + ', ' + place;
    }
    root.dataset.galaxy = site.group;

    if (site.group === galaxy && !(trip && trip.phase === 'leave')) {
      table.goTo(facing(site), TILT);
    } else if (calm.matches) {
      arrive();
    } else if (!trip || trip.phase !== 'leave') {
      trip = { phase: 'leave', time: 0 };
      window.dispatchEvent(new CustomEvent('jphon:warp')); // stars rush past, galaxy.js
    }
    wake();
  }

  function arrive() {
    galaxy = current.group;
    if (!calm.matches) table.yaw = facing(current) - 2;
    table.goTo(facing(current), TILT);
    trip = calm.matches ? null : { phase: 'arrive', time: 0 };
  }

  function step(dir) {
    var group = inGroup(current.group);
    select(group[(group.indexOf(current) + dir + group.length) % group.length]);
  }
  root.querySelector('.cs_journey_prev').addEventListener('click', function () { step(-1); });
  root.querySelector('.cs_journey_next').addEventListener('click', function () { step(1); });
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { select(inGroup(tab.dataset.group)[0]); });
  });

  window.addEventListener('pointermove', function (e) {
    if (!visible || e.pointerType === 'touch' || calm.matches) return;
    mouse.toX = e.clientX / window.innerWidth - 0.5;
    mouse.toY = e.clientY / window.innerHeight - 0.5;
  }, { passive: true });

  /*------------------------------------------------------------
    Galaxy shapes: each returns [angle, radius, thickness]
  ------------------------------------------------------------*/
  var seed = 7; // fixed, so the galaxies look the same on every visit
  function rnd() {
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function spread() {
    return (rnd() + rnd() + rnd() + rnd() - 2) / 2;
  }

  function spiral() {
    var r = 0.1 + Math.pow(rnd(), 0.8) * 0.95;
    var arm = (Math.floor(rnd() * 4) * Math.PI) / 2;
    return [arm - r * 4.6 + (spread() * 0.34) / (r + 0.25), r + spread() * 0.06, 0.05];
  }
  function ring() {
    var r = rnd() < 0.82 ? 0.78 + spread() * 0.42 : 0.35 + rnd() * 0.3;
    return [rnd() * 2 * Math.PI, r, 0.045];
  }
  function barred() {
    var side = rnd() < 0.5 ? 0 : Math.PI;
    if (rnd() < 0.15) {
      var along = rnd() * 0.42;
      return [side + spread() * 0.12 / (along + 0.12), along, 0.06];
    }
    var t = rnd();
    var r = 0.4 + t * 0.62;
    return [side - t * 3.3 + spread() * 0.36, r + spread() * 0.12, 0.06];
  }

  var STARS = 13000;
  var CLOUDS = 900;
  var CORE = 1500;
  var STRIDE = 8; // x, y, z, r, g, b, size, softness

  function build(name) {
    seed = 7;
    var type = GALAXIES[name];
    var data = new Float32Array((STARS + CLOUDS + CORE) * STRIDE);
    var at = 0;
    function put(angle, r, y, color, power, size, soft) {
      data.set([Math.sin(angle) * r, y, Math.cos(angle) * r,
        color[0] * power, color[1] * power, color[2] * power, size, soft], at);
      at += STRIDE;
    }
    // light adds up where stars crowd, so the middle is dimmed to keep its colour
    function calmed(r) {
      return Math.max(0.12, Math.min(1, r * r * 2.6));
    }
    var i;
    var p;
    for (i = 0; i < CLOUDS; i++) {
      p = type.shape();
      put(p[0], p[1], spread() * 0.03, type.colors[p[1] < 0.3 ? 0 : rnd() < 0.75 ? 1 : 2], (0.03 + rnd() * 0.025) * calmed(p[1]), 0.12 + rnd() * 0.16, 1);
    }
    for (i = 0; i < STARS; i++) {
      p = type.shape();
      var bright = rnd();
      put(p[0], p[1], spread() * p[2] * 2,
        bright > 0.93 ? [1, 1, 1] : type.colors[p[1] < 0.28 ? 0 : rnd() < 0.65 ? 1 : 2],
        (0.22 + bright * bright * 0.7) * Math.sqrt(calmed(p[1])), 0.0015 + Math.pow(bright, 14) * 0.005, 0);
    }
    for (i = 0; i < CORE; i++) {
      var r = Math.abs(spread()) * 0.34;
      var soft = i < 26;
      put(rnd() * 2 * Math.PI, soft ? r * 0.5 : r, spread() * 0.16 * (1 - r), type.colors[0],
        soft ? 0.05 : 0.2, soft ? 0.1 + rnd() * 0.24 : 0.002, soft ? 1 : 0);
    }
    return data;
  }

  /*------------------------------------------------------------
    WebGL star field. Without WebGL the CV stars and path remain.
  ------------------------------------------------------------*/
  var VERTEX = [
    '#version 300 es',
    'in vec3 place; in vec3 tint; in vec2 look;',
    'uniform vec4 turn;', // sin/cos of yaw, sin/cos of pitch
    'uniform vec2 center, screen;',
    'uniform float wind;', // how tightly the arms are still wound up
    'uniform vec4 lens;', // galaxy radius in pixels, camera, fade, pixel ratio
    'out vec4 color; out float soft;',
    'void main(){',
    '  float a = wind / (length(place.xz) + .3), s = sin(a), c = cos(a);',
    '  vec3 pos = vec3(place.x * c + place.z * s, place.y, place.z * c - place.x * s);',
    '  vec3 p = vec3(pos.x * turn.y + pos.z * turn.x, pos.y, pos.z * turn.y - pos.x * turn.x);',
    '  p = vec3(p.x, p.y * turn.w - p.z * turn.z, p.y * turn.z + p.z * turn.w);',
    '  float near = lens.y / max(.2, lens.y - p.z);',
    '  vec2 at = center + vec2(p.x, -p.y) * lens.x * near;',
    '  gl_Position = vec4(at.x / screen.x * 2. - 1., 1. - at.y / screen.y * 2., 0., 1.);',
    '  float size = look.x * lens.x * near;',
    '  gl_PointSize = max(size * 2., 1.1 * lens.w);',
    '  soft = look.y;',
    '  color = vec4(tint * lens.z * (look.y > .5 ? 1. : .55 + .45 * near), 0.);',
    '}',
  ].join('\n');
  var FRAGMENT = [
    '#version 300 es',
    'precision mediump float;',
    'in vec4 color; in float soft; out vec4 result;',
    'uniform highp vec2 screen;',
    'void main(){',
    '  float d = min(1., length(gl_PointCoord - .5) * 2.);',
    '  float glow = soft > .5 ? (1. - d) * (1. - d) : 1. - d * d;',
    // fades out before the section ends, so the galaxy is never cut off
    '  float y = gl_FragCoord.y / screen.y;',
    '  glow *= smoothstep(0., .14, y) * smoothstep(1., .88, y);',
    '  result = vec4(color.rgb * glow, 0.);', // adds light, never covers the sky
    '}',
  ].join('\n');

  var gl = null;
  var uniforms = {};
  var buffers = {};
  var attributes = [];

  function buildGalaxies() {
    gl = glCanvas.getContext('webgl2', { alpha: true, antialias: false });
    if (!gl) return;
    var program = gl.createProgram();
    [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]].forEach(function (part) {
      var shader = gl.createShader(part[0]);
      gl.shaderSource(shader, part[1]);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('Galaxy shader:', gl.getProgramInfoLog(program));
      gl = null;
      return;
    }
    gl.useProgram(program);
    ['turn', 'center', 'screen', 'lens', 'wind'].forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    attributes = [['place', 3, 0], ['tint', 3, 12], ['look', 2, 24]].map(function (a) {
      var where = gl.getAttribLocation(program, a[0]);
      gl.enableVertexAttribArray(where);
      return [where, a[1], a[2]];
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    buffers = {};
    wake();
  }
  glCanvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    gl = null;
  });
  glCanvas.addEventListener('webglcontextrestored', buildGalaxies);

  function drawGalaxy() {
    if (!gl) return;
    if (!buffers[galaxy]) {
      buffers[galaxy] = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[galaxy]);
      gl.bufferData(gl.ARRAY_BUFFER, build(galaxy), gl.STATIC_DRAW);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[galaxy]);
    attributes.forEach(function (a) {
      gl.vertexAttribPointer(a[0], a[1], gl.FLOAT, false, STRIDE * 4, a[2]);
    });
    var ratio = glCanvas.width / width;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    var drift = clock * 0.03; // the galaxy turns slowly around the CV stars
    var yaw = table.yaw + view.lean + drift;
    gl.uniform4f(uniforms.turn, Math.sin(yaw), Math.cos(yaw), view.sp, view.cp);
    gl.uniform2f(uniforms.center, center.x * ratio, center.y * ratio);
    gl.uniform2f(uniforms.screen, glCanvas.width, glCanvas.height);
    gl.uniform4f(uniforms.lens, unit * view.zoom * ratio, CAMERA, view.fade, ratio);
    gl.uniform1f(uniforms.wind, view.wind);
    gl.drawArrays(gl.POINTS, 0, STARS + CLOUDS + CORE);
  }

  function project(angle, radius) {
    var a = angle + table.yaw + view.lean;
    var x = Math.sin(a) * radius;
    var z = Math.cos(a) * radius;
    var near = CAMERA / (CAMERA - z * view.cp);
    return {
      x: center.x + x * unit * view.zoom * near,
      y: center.y + z * view.sp * unit * view.zoom * near,
      z: z,
      near: near,
    };
  }

  // 0 to 1: how far the nth star of the galaxy has lit up
  function lit(n) {
    return Math.max(0, Math.min(1, (intro - FIRST - n * EACH) / LIGHT));
  }

  function drawPins() {
    var group = inGroup(galaxy);
    sites.forEach(function (site) {
      var style = site.pin.style;
      var on = lit(group.indexOf(site));
      if (site.group !== galaxy || view.fade < 0.05 || !on) {
        style.visibility = 'hidden';
        return;
      }
      var at = project(site.angle, site.radius);
      var pop = 1 + 2.7 * Math.pow(on - 1, 3) + 1.7 * Math.pow(on - 1, 2); // a little too big, then settles
      style.visibility = 'visible';
      style.opacity = view.fade * on * (site === current ? 1 : 0.88 + 0.12 * at.z);
      style.zIndex = site === current ? 20 : Math.round(10 + at.z * 8);
      style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px) scale(' + (at.near * pop).toFixed(3) + ')';
      if (small) {
        // names sit under their star, nudged back when they would leave the screen
        var half = (site.name.offsetWidth * at.near) / 2 + 8;
        var shift = Math.max(half, Math.min(width - half, at.x)) - at.x;
        site.name.style.setProperty('--shift', (shift / at.near).toFixed(1) + 'px');
        return;
      }
      // names point inward, so they stay on screen
      if (at.x > center.x + unit * 0.2) site.pin.classList.add('flip');
      else if (at.x < center.x + unit * 0.1) site.pin.classList.remove('flip');
    });
  }

  function drawPath() {
    var ratio = pathCanvas.width / width;
    path.setTransform(ratio, 0, 0, ratio, 0, 0);
    path.clearRect(0, 0, width, height);
    path.fillStyle = GALAXIES[galaxy].accent;
    var group = inGroup(galaxy);
    var DOTS = 26;
    for (var i = 0; i < group.length - 1; i++) {
      for (var k = 1; k < DOTS; k++) {
        var t = k / DOTS;
        if (!lit(i + t)) return void (path.globalAlpha = 1); // drawn from star to star
        var at = project(
          group[i].angle * (1 - t) + group[i + 1].angle * t,
          group[i].radius * (1 - t) + group[i + 1].radius * t);
        path.globalAlpha = view.fade * (0.6 + 0.35 * at.z);
        path.beginPath();
        path.arc(at.x, at.y, 1.5 * at.near, 0, 7);
        path.fill();
      }
    }
    path.globalAlpha = 1;
  }

  /*------------------------------------------------------------
    Frame loop: runs only while the section is on screen
  ------------------------------------------------------------*/
  function wake() {
    if (visible && !frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    var still = calm.matches;

    view.zoom = view.fade = 1;
    if (trip) {
      trip.time += dt * 1000;
      if (trip.phase === 'leave' && trip.time >= LEAVE) arrive();
      var t = Math.min(1, trip.time / (trip.phase === 'leave' ? LEAVE : ARRIVE));
      if (trip.phase === 'leave') {
        view.zoom = 1 + t * t * t * 4; // fly in through the stars
        view.fade = 1 - t * t * t;
      } else {
        view.zoom = 1 - 0.92 * Math.pow(1 - t, 4);
        view.fade = Math.min(1, t * 2.5);
        if (t === 1) trip = null;
      }
    }

    view.wind = 0;
    if (intro < 0) {
      view.fade = 0;
    } else if (intro !== Infinity) {
      intro += dt * 1000;
      var open = Math.min(1, intro / UNWIND);
      var rest = Math.pow(1 - open, 3);
      view.zoom *= 1 - 0.85 * rest;
      view.fade *= Math.min(1, open * 2.5);
      view.wind = rest * 2.6;
      if (intro > Math.max(UNWIND, FIRST + EACH * sites.length + LIGHT)) intro = Infinity;
    }

    var before = table.yaw;
    table.step(dt);
    window.JPHON_SKY_TURN = (window.JPHON_SKY_TURN || 0) + (trip ? 0 : table.yaw - before);
    if (!still && !table.dragging()) clock += dt;
    var follow = 1 - Math.exp(-dt * 4);
    mouse.x += (mouse.toX - mouse.x) * follow;
    mouse.y += (mouse.toY - mouse.y) * follow;

    view.lean = still ? 0 : Math.sin(clock * 0.3) * 0.08 + mouse.x * 0.3;
    var tilt = table.pitch + (still ? 0 : mouse.y * 0.18);
    view.sp = Math.sin(tilt);
    view.cp = Math.cos(tilt);
    // seen from above the galaxy is taller: step back until its near edge fits
    var reach = (1.15 * view.sp * CAMERA) / (CAMERA - 1.15 * view.cp);
    view.zoom *= Math.min(1, (height - center.y) / (reach * unit));

    drawGalaxy();
    drawPath();
    drawPins();
    if (!still) wake(); // with reduced motion, draw only when something changes
    else last = 0;
  }

  function resize() {
    width = stage.clientWidth;
    height = stage.clientHeight;
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    pathCanvas.width = Math.round(width * ratio);
    pathCanvas.height = Math.round(height * ratio);
    // very large windows draw the glow a little smaller, to stay smooth
    var glRatio = Math.min(ratio, Math.sqrt(1700000 / (width * height)));
    glCanvas.width = Math.round(width * glRatio);
    glCanvas.height = Math.round(height * glRatio);
    // beside the text on wide screens, centred between it on small ones
    var beside = window.matchMedia('(min-width: 992px)').matches;
    small = window.matchMedia('(max-width: 575px)').matches;
    center.y = height * (beside ? 0.48 : 0.45);
    unit = beside ? Math.min(width * 0.28, height * 0.56) : Math.min(width * 0.42, height * 0.6);
    // its right side lines up with the page content
    var box = root.querySelector('.container').getBoundingClientRect();
    center.x = beside ? box.right - 16 - unit : width / 2;
    wake();
  }

  // Opens when the section is well on screen, closes again once it is below it
  var reveal = window.jphonReveal(root);
  function open() {
    var top = root.getBoundingClientRect().top / window.innerHeight;
    if (calm.matches) {
      intro = Infinity;
    } else if (top < 0.55) {
      if (intro < 0) {
        intro = 0;
        table.yaw = facing(current) - 1.6;
        table.goTo(facing(current), TILT);
      }
      reveal(true);
    } else if (top >= 1) {
      intro = -1;
      reveal(false);
    }
  }
  window.addEventListener('scroll', open, { passive: true });
  window.addEventListener('resize', open);

  root.classList.add('is_ready');
  select(current, true);
  open();
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);

  new IntersectionObserver(function (entries) {
    visible = entries[entries.length - 1].isIntersecting;
    last = 0;
    if (visible && !gl) buildGalaxies();
    wake();
  }).observe(stage);
})();
