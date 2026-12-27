/*
  Interactive CV moon (homepage, #journey)

  The CV entries live in index.html as <li data-lat data-lon data-label data-group>.
  Add, remove or edit an entry there and its landing site follows; nothing here
  needs to change. The moon maps are loaded only when the section is close.
*/
(function () {
  'use strict';

  var root = document.getElementById('journey');
  if (!root || !window.IntersectionObserver) return;

  var stage = root.querySelector('.cs_moon_stage');
  var glCanvas = root.querySelector('.cs_moon_gl');
  var routeCanvas = root.querySelector('.cs_moon_route');
  var starCanvas = root.querySelector('.cs_journey_stars');
  var tabs = [].slice.call(root.querySelectorAll('.cs_journey_tabs button'));
  var prev = root.querySelector('.cs_journey_prev');
  var next = root.querySelector('.cs_journey_next');
  var count = root.querySelector('.cs_journey_count');
  var status = root.querySelector('.cs_journey_status');
  var route = routeCanvas.getContext('2d');
  var starCtx = starCanvas.getContext('2d');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var RAD = Math.PI / 180;
  var RADIUS = 0.42; // moon radius as a share of the stage width
  var ACCENT = '#83f0ff';

  var sites = [].slice.call(root.querySelectorAll('.cs_journey_sites > li')).map(function (el) {
    var lat = el.dataset.lat * RAD;
    var lon = el.dataset.lon * RAD;
    return {
      el: el,
      group: el.dataset.group,
      label: el.dataset.label,
      lat: lat,
      lon: lon,
      pos: [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)],
    };
  });
  if (!sites.length) return;

  var current = sites[0];
  var size = 0; // stage width in CSS pixels
  var yaw = -current.lon - 2.4; // the moon turns into place on first view
  var pitch = 0;
  var target = null;
  var spinX = 0;
  var spinY = 0;
  var clock = 0;
  var light = [-0.55, 0.45, 0.7];
  var lightTo = light.slice();
  var view = { sy: 0, cy: 1, sp: 0, cp: 1 };

  /*------------------------------------------------------------
    Landing sites and details panel
  ------------------------------------------------------------*/
  sites.forEach(function (site) {
    var pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'cs_moon_pin';
    var dot = document.createElement('span');
    dot.className = 'cs_moon_dot';
    var label = document.createElement('span');
    label.className = 'cs_moon_label';
    label.textContent = site.label;
    pin.appendChild(dot);
    pin.appendChild(label);
    pin.addEventListener('click', function () { select(site); });
    stage.appendChild(pin);
    site.pin = pin;
  });

  function groupOf(site) {
    return sites.filter(function (s) { return s.group === site.group; });
  }

  function select(site, silent) {
    current = site;
    var group = groupOf(site);
    sites.forEach(function (s) {
      s.el.classList.toggle('active', s === site);
      s.pin.classList.toggle('active', s === site);
      s.pin.classList.toggle('in_group', s.group === site.group);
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

    // turn the short way round
    var turn = -site.lon - yaw;
    turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
    target = { yaw: yaw + turn, pitch: site.lat * 0.7 };
    spinX = spinY = 0;
    if (calm.matches) {
      yaw = target.yaw;
      pitch = target.pitch;
      target = null;
    }
    wake();
  }

  function step(dir) {
    var group = groupOf(current);
    select(group[(group.indexOf(current) + dir + group.length) % group.length]);
  }
  prev.addEventListener('click', function () { step(-1); });
  next.addEventListener('click', function () { step(1); });
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      select(sites.filter(function (s) { return s.group === tab.dataset.group; })[0]);
    });
  });

  /*------------------------------------------------------------
    Drag to turn, and sunlight that follows the mouse
  ------------------------------------------------------------*/
  var drag = null;
  var dragged = false;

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
    var turnX = dx / (size * RADIUS);
    var turnY = dy / (size * RADIUS);
    var dt = Math.max(0.008, (e.timeStamp - drag.time) / 1000);
    yaw += turnX;
    pitch = clampPitch(pitch + turnY);
    spinX = spinX * 0.6 + (turnX / dt) * 0.4;
    spinY = spinY * 0.6 + (turnY / dt) * 0.4;
    drag.x = e.clientX;
    drag.y = e.clientY;
    drag.time = e.timeStamp;
    wake();
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    // no throw when the pointer rested before letting go
    if (calm.matches || e.timeStamp - drag.time > 80) spinX = spinY = 0;
    drag = null;
    stage.classList.remove('dragging');
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  // letting go over a landing site after a drag must not select it
  stage.addEventListener('click', function (e) {
    if (!dragged || e.detail === 0) return;
    dragged = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  window.addEventListener('pointermove', function (e) {
    if (!visible || e.pointerType === 'touch') return;
    var box = stage.getBoundingClientRect();
    var x = (e.clientX - box.left - box.width / 2) / (box.width * 0.5);
    var y = (box.top + box.height / 2 - e.clientY) / (box.width * 0.5);
    var far = Math.max(1, Math.sqrt(x * x + y * y) / 1.5);
    lightTo = [x / far, y / far, 0.7];
    wake();
  }, { passive: true });

  function clampPitch(v) {
    return Math.max(-1.1, Math.min(1.1, v));
  }

  /*------------------------------------------------------------
    WebGL moon
  ------------------------------------------------------------*/
  var VERTEX =
    '#version 300 es\n' +
    'in vec2 p; out vec2 q; void main(){ q = p; gl_Position = vec4(p, 0., 1.); }';

  var FRAGMENT = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 q; out vec4 color;',
    'uniform sampler2D albedo, relief;',
    'uniform float radius, pixel;',
    'uniform vec3 light;',
    'uniform vec4 turn;', // sin/cos of yaw, sin/cos of pitch
    'const float PI = 3.14159265;',
    // view space to moon space
    'vec3 toMoon(vec3 v){',
    '  v = vec3(v.x, v.y * turn.w + v.z * turn.z, v.z * turn.w - v.y * turn.z);',
    '  return vec3(v.x * turn.y - v.z * turn.x, v.y, v.z * turn.y + v.x * turn.x);',
    '}',
    'void main(){',
    '  vec2 s = q / radius;',
    '  float d = length(s);',
    '  vec3 sun = normalize(light);',
    '  float edge = 1. - smoothstep(1. - pixel, 1., d);',
    // soft halo, stronger on the sunlit side, gone before the canvas ends
    '  float side = .5 + .5 * dot(s / max(d, .001), sun.xy);',
    '  float halo = exp(-(max(d, 1.) - 1.) * 16.) * (.07 + .3 * side) * smoothstep(1.18, 1.05, d);',
    '  vec4 glow = vec4(vec3(.51, .94, 1.) * halo, halo * .5);',
    '  vec3 v = vec3(s, sqrt(max(0., 1. - d * d)));',
    '  vec3 n = toMoon(v);',
    '  vec3 sunM = toMoon(sun);',
    '  vec2 uv = vec2(atan(n.x, n.z) / (2. * PI) + .5, .5 - asin(clamp(n.y, -1., 1.)) / PI);',
    '  vec2 dx = dFdx(uv), dy = dFdy(uv);',
    '  dx.x -= round(dx.x); dy.x -= round(dy.x);', // no seam on the far side
    '  float a = textureGrad(albedo, uv, dx, dy).r;',
    '  vec2 slope = (textureGrad(relief, uv, dx, dy).rg - .502) * 3.2;',
    '  slope *= smoothstep(.99, .86, abs(n.y));', // the map pinches at the poles
    '  vec3 east = normalize(vec3(n.z, 0., -n.x) + vec3(1e-5, 0., 0.));',
    '  vec3 north = cross(n, east);',
    '  vec3 bump = normalize(n - east * slope.x - north * slope.y);',
    '  float day = smoothstep(-.06, .22, dot(n, sunM));',
    '  float lit = max(dot(bump, sunM), 0.) * day;',
    '  a = pow(a, 1.35) * 1.75;',
    '  vec3 c = vec3(1., .985, .96) * a * lit * 1.25;',
    '  c += vec3(.36, .6, .72) * a * .085;', // earthshine on the night side
    '  c += vec3(.51, .94, 1.) * pow(1. - v.z, 4.) * (.05 + .22 * side);',
    '  c = 1. - exp(-c * 1.5);',
    '  color = mix(glow, vec4(c, 1.), edge);',
    '}',
  ].join('\n');

  var gl = null;
  var uniforms = null;
  var maps = null; // decoded images, kept so a lost context can be rebuilt

  function shader(type, source) {
    var s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }

  function texture(unit, image) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  function buildMoon() {
    gl = glCanvas.getContext('webgl2', { alpha: true, antialias: false });
    if (!gl) return;
    var program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) console.warn('Moon shader:', gl.getProgramInfoLog(program));
      gl = null;
      return;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var p = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(p);
    gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    uniforms = {};
    ['albedo', 'relief', 'radius', 'pixel', 'light', 'turn'].forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    texture(0, maps.color);
    texture(1, maps.relief);
    gl.uniform1i(uniforms.albedo, 0);
    gl.uniform1i(uniforms.relief, 1);
    stage.classList.add('has_moon');
    wake();
  }

  glCanvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    gl = null;
    stage.classList.remove('has_moon');
  });
  glCanvas.addEventListener('webglcontextrestored', buildMoon);

  function image(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = reject;
      img.src = src;
    });
  }

  function loadMaps() {
    var script = document.createElement('script');
    script.src = root.dataset.maps;
    script.onload = function () {
      var src = window.JPHON_MOON_MAPS;
      Promise.all([image(src.color), image(src.relief)]).then(function (images) {
        maps = { color: images[0], relief: images[1] };
        delete window.JPHON_MOON_MAPS;
        buildMoon();
      }).catch(function (err) {
        // the plain moon drawn in CSS stays, with working landing sites
        console.warn('Moon maps:', err);
      });
    };
    document.head.appendChild(script);
  }

  function drawMoon() {
    if (!gl) return;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.uniform1f(uniforms.radius, RADIUS * 2);
    gl.uniform1f(uniforms.pixel, 2 / (glCanvas.width * RADIUS));
    gl.uniform3f(uniforms.light, light[0], light[1], light[2]);
    gl.uniform4f(uniforms.turn, view.sy, view.cy, view.sp, view.cp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /*------------------------------------------------------------
    Landing site positions, flight path and stars
  ------------------------------------------------------------*/
  function project(p) {
    var x = p[0] * view.cy + p[2] * view.sy;
    var z = p[2] * view.cy - p[0] * view.sy;
    return {
      x: size / 2 + x * size * RADIUS,
      y: size / 2 - (p[1] * view.cp - z * view.sp) * size * RADIUS,
      z: p[1] * view.sp + z * view.cp,
    };
  }

  function drawPins() {
    sites.forEach(function (site) {
      var at = project(site.pos);
      var show = Math.max(0, Math.min(1, (at.z - 0.08) * 5));
      site.pin.style.transform = 'translate(' + at.x.toFixed(1) + 'px,' + at.y.toFixed(1) + 'px)';
      site.pin.style.opacity = show;
      site.pin.style.visibility = show ? 'visible' : 'hidden';
      // keep names inside the stage
      if (at.x > size * 0.6) site.pin.classList.add('flip');
      else if (at.x < size * 0.54) site.pin.classList.remove('flip');
    });
  }

  function drawRoute() {
    var ratio = routeCanvas.width / size;
    route.setTransform(ratio, 0, 0, ratio, 0, 0);
    route.clearRect(0, 0, size, size);
    route.lineWidth = 2;
    route.strokeStyle = 'rgba(17, 17, 17, 0.7)';
    route.fillStyle = ACCENT;
    var group = groupOf(current);
    var DOTS = 22;
    for (var i = 0; i < group.length - 1; i++) {
      var a = group[i].pos;
      var b = group[i + 1].pos;
      for (var k = 1; k < DOTS; k++) {
        var t = k / DOTS;
        var m = [0, 1, 2].map(function (n) { return a[n] * (1 - t) + b[n] * t; });
        var lift = (1 + 0.07 * Math.sin(t * Math.PI)) / Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
        var at = project(m.map(function (v) { return v * lift; }));
        if (at.z < 0.05) continue;
        // dark edge keeps the path readable on sunlit ground
        route.globalAlpha = Math.min(1, at.z * 2);
        route.beginPath();
        route.arc(at.x, at.y, 1.8, 0, 7);
        route.stroke();
        route.fill();
      }
    }
  }

  var stars = [];
  for (var n = 0; n < 170; n++) {
    var depth = Math.random();
    stars.push({
      x: Math.random(), y: Math.random(), depth: depth,
      size: 0.4 + depth * 1.1, beat: 0.4 + Math.random() * 1.2, phase: Math.random() * 7,
    });
  }
  var starW = 0;
  var starH = 0;
  function drawStars() {
    var ratio = starCanvas.width / starW;
    starCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
    starCtx.clearRect(0, 0, starW, starH);
    starCtx.fillStyle = '#fff';
    stars.forEach(function (s) {
      var x = (s.x * starW + yaw * (10 + s.depth * 50)) % starW;
      if (x < 0) x += starW;
      starCtx.globalAlpha = 0.35 + 0.3 * Math.sin(clock * s.beat + s.phase);
      starCtx.beginPath();
      starCtx.arc(x, s.y * starH, s.size, 0, 7);
      starCtx.fill();
    });
  }

  /*------------------------------------------------------------
    Frame loop: runs only while the section is on screen
  ------------------------------------------------------------*/
  var visible = false;
  var frame = 0;
  var last = 0;

  function wake() {
    if (visible && !frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    var dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    var still = calm.matches;

    if (target) {
      var ease = 1 - Math.exp(-dt * 3);
      yaw += (target.yaw - yaw) * ease;
      pitch += (target.pitch - pitch) * ease;
      if (Math.abs(target.yaw - yaw) + Math.abs(target.pitch - pitch) < 0.0005) target = null;
    } else if (!drag) {
      yaw += spinX * dt;
      pitch = clampPitch(pitch + spinY * dt);
      var slow = Math.exp(-dt * 2.2);
      spinX *= slow;
      spinY *= slow;
    }
    if (!still && !drag) clock += dt;

    var follow = still ? 1 : 1 - Math.exp(-dt * 5);
    for (var i = 0; i < 3; i++) light[i] += (lightTo[i] - light[i]) * follow;

    var sway = still ? 0 : Math.sin(clock * 0.35) * 0.09;
    view.sy = Math.sin(yaw + sway);
    view.cy = Math.cos(yaw + sway);
    view.sp = Math.sin(pitch);
    view.cp = Math.cos(pitch);

    drawMoon();
    drawRoute();
    drawPins();
    drawStars();
    if (!still) wake(); // with reduced motion, draw only when something changes
    else last = 0;
  }

  function resize() {
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = stage.clientWidth;
    glCanvas.width = glCanvas.height = routeCanvas.width = routeCanvas.height = Math.round(size * ratio);
    starW = root.clientWidth;
    starH = root.clientHeight;
    starCanvas.width = Math.round(starW * ratio);
    starCanvas.height = Math.round(starH * ratio);
    wake();
  }

  root.classList.add('is_ready');
  select(current, true);
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(root);
  else window.addEventListener('resize', resize);

  new IntersectionObserver(function (entries) {
    visible = entries[entries.length - 1].isIntersecting;
    last = 0;
    wake();
  }).observe(stage);

  var near = new IntersectionObserver(function (entries) {
    if (!entries.some(function (e) { return e.isIntersecting; })) return;
    near.disconnect();
    // let the hero photo and page load first
    if (document.readyState === 'complete') loadMaps();
    else window.addEventListener('load', loadMaps);
  }, { rootMargin: '600px 0px' });
  near.observe(stage);
})();
