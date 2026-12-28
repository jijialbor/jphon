/*
  The moon that opens the homepage (#home): drag to turn it, sunlight follows the mouse,
  scrolling down sends it away until it becomes the "o" of the Jphon logo, then
  the logo leaves and About Me pops up in its place,
  scrolling up brings it back.
  Its maps are loaded only when the section is close: small ones first, then sharp ones.
*/
(function () {
  'use strict';

  var root = document.getElementById('home');
  if (!root || !window.IntersectionObserver) return;

  var stage = root.querySelector('.cs_moon_stage');
  var glCanvas = root.querySelector('.cs_moon_gl');
  var calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  var RADIUS = 0.42; // moon radius as a share of the stage width
  var size = 0; // stage width in CSS pixels
  var near = 1; // size of the moon while it flies away, 1 = full
  var shift = { x: 0, y: 0 }; // from the middle of the screen to its place in the logo
  var mark = 0; // 0 = the moon, 1 = the "o" of the logo
  var ratio = 1; // canvas pixels per CSS pixel
  var middle = { x: 0, y: 0 }; // of the moon, in CSS pixels on the canvas
  var visible = false;
  var frame = 0;
  var last = 0;
  var light = [-0.55, 0.45, 0.7];
  var lightTo = light.slice();
  var view = { sy: 0, cy: 1, sp: 0, cp: 1 };

  var table = window.jphonTurntable(stage, {
    yaw: calm.matches ? 0.4 : -2, // the moon turns into place on first view
    pitch: 0.12,
    minPitch: -1.1,
    maxPitch: 1.1,
    reach: function () { return size * RADIUS * near; },
    wake: wake,
  });
  var greeted = false;

  window.addEventListener('pointermove', function (e) {
    if (!visible || e.pointerType === 'touch') return;
    var box = stage.getBoundingClientRect();
    var x = (e.clientX - box.left - box.width / 2) / (box.width * 0.5);
    var y = (box.top + box.height / 2 - e.clientY) / (box.width * 0.5);
    var far = Math.max(1, Math.sqrt(x * x + y * y) / 1.5);
    lightTo = [x / far, y / far, 0.7];
    wake();
  }, { passive: true });

  /*------------------------------------------------------------
    Scrolling away: 0 = right here, 1 = gone. On the way the camera backs off until
    the moon is the "o" of the logo; the letters are fixed to it and come into view.
  ------------------------------------------------------------*/
  var LANDED = 0.55; // the moon is the "o" from here
  var LEAVES = 0.76; // until here, then the whole logo moves off
  var FAR = 0.88; // About Me pops up here
  // the "o" in the logo: radius as a share of the logo width, middle in radii from the logo's middle
  var O = { r: 0.09172, x: 2.208, y: -0.1103 };
  var logo = root.querySelector('.cs_moon_logo_in');
  var away = 0;
  var about = document.getElementById('about');
  var reveal = window.jphonReveal(about); // its parts arrive one after another
  root.classList.add('flies');

  function leave() {
    var top = root.getBoundingClientRect().top;
    // the trip ends when About Me reaches the top of the screen
    var trip = about.getBoundingClientRect().top - top;
    var now = calm.matches ? 0 : Math.max(0, Math.min(1, -top / trip));
    reveal(now >= FAR);
    if (now === away) return;
    table.yaw += (now - away) * 1.6; // it turns as it goes
    away = now;
    pose();
    root.classList.toggle('is_far', away >= FAR);
  }

  function ramp(from, to, x) {
    x = Math.max(0, Math.min(1, (x - from) / (to - from)));
    return x * x * (3 - 2 * x);
  }

  function pose() {
    if (!size || calm.matches) return;
    var trip = ramp(0, LANDED, away);
    var leaving = 1 - 0.7 * Math.max(0, (away - LEAVES) / (1 - LEAVES));
    var o = logo.offsetWidth * O.r; // radius of the finished "o"
    near = Math.pow(o / (size * RADIUS), trip) * leaving;
    var radius = size * RADIUS * near;
    shift.x = O.x * o * trip * leaving;
    shift.y = O.y * o * trip * leaving;
    mark = ramp(0.8, 1, trip);
    stage.style.transform = 'translate(' + shift.x.toFixed(2) + 'px,' + shift.y.toFixed(2) + 'px) scale(' + near.toFixed(5) + ')';

    var seen = ramp(0.45, 0.85, trip);
    logo.style.visibility = seen ? 'visible' : 'hidden';
    logo.style.opacity = seen.toFixed(3);
    logo.style.transform = 'translate(' + (shift.x - O.x * radius).toFixed(2) + 'px,' +
      (shift.y - O.y * radius).toFixed(2) + 'px) scale(' + (radius / o).toFixed(5) + ')';
    root.classList.toggle('is_logo', mark > 0.5);
    wake();
  }
  window.addEventListener('scroll', leave, { passive: true });
  window.addEventListener('resize', leave);
  leave();

  /*------------------------------------------------------------
    WebGL moon
  ------------------------------------------------------------*/
  var VERTEX =
    '#version 300 es\n' +
    'in vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';

  var FRAGMENT = [
    '#version 300 es',
    'precision highp float;',
    'out vec4 color;',
    'uniform sampler2D albedo, east, north;',
    'uniform vec3 place;', // middle and radius of the moon in canvas pixels
    'uniform vec3 light;',
    'uniform float mark;', // 1 = shaped and lit like the "o" of the logo
    'const vec2 ball = vec2(.416, .4737);', // the small moon in it, in moon radii
    'const vec3 glowColor = vec3(.51, .94, 1.), ground = vec3(1., .985, .96);',
    'uniform vec4 turn;', // sin/cos of yaw, sin/cos of pitch
    'const float PI = 3.14159265;',
    // view space to moon space
    'vec3 toMoon(vec3 v){',
    '  v = vec3(v.x, v.y * turn.w + v.z * turn.z, v.z * turn.w - v.y * turn.z);',
    '  return vec3(v.x * turn.y - v.z * turn.x, v.y, v.z * turn.y + v.x * turn.x);',
    '}',
    'void main(){',
    '  vec2 s = (gl_FragCoord.xy - place.xy) / place.z;',
    '  float r = place.z, b = length(s - ball), tone = .815;',
    '  float cut = mark * .5915, open = 1.;', // a round gap opens, a small moon sits in it
    '  if (mark > 0.) {',
    '    if (b < cut * .89) { r *= mark * .46; s = (s - ball) / (mark * .46); tone = .94; }',
    '    else open = smoothstep(cut - .8 / r, cut + .8 / r, b);',
    '  }',
    '  float d = length(s);',
    '  if (d > 1.18) { color = vec4(0.); return; }',
    '  vec3 sun = normalize(light);',
    '  float edge = 1. - smoothstep(1. - 1.6 / r, 1., d);',
    // soft halo, stronger on the sunlit side, gone before the canvas ends
    '  float side = .5 + .5 * dot(s / max(d, .001), sun.xy);',
    '  float halo = exp(-(max(d, 1.) - 1.) * 16.) * (.07 + .3 * side) * smoothstep(1.18, 1.05, d);',
    '  vec4 glow = vec4(glowColor * halo, halo * .5) * (1. - mark);',
    '  vec3 v = vec3(s, sqrt(max(0., 1. - d * d)));',
    '  vec3 n = toMoon(v);',
    '  vec3 sunM = toMoon(sun);',
    '  vec2 uv = vec2(atan(n.x, n.z) / (2. * PI) + .5, .5 - asin(clamp(n.y, -1., 1.)) / PI);',
    '  vec2 dx = dFdx(uv), dy = dFdy(uv);',
    '  dx.x -= round(dx.x); dy.x -= round(dy.x);', // no seam on the far side
    '  float a = textureGrad(albedo, uv, dx, dy).r;',
    '  vec2 slope = (vec2(textureGrad(east, uv, dx, dy).r, textureGrad(north, uv, dx, dy).r) - .502) * 3.2;',
    '  slope *= smoothstep(.99, .86, abs(n.y));', // the map pinches at the poles
    '  vec3 toEast = normalize(vec3(n.z, 0., -n.x) + vec3(1e-5, 0., 0.));',
    '  vec3 toNorth = cross(n, toEast);',
    '  vec3 bump = normalize(n - toEast * slope.x - toNorth * slope.y);',
    '  float day = smoothstep(-.06, .22, dot(n, sunM));',
    '  float lit = max(dot(bump, sunM), 0.) * day;',
    '  a = pow(a, 1.35) * 1.75;',
    '  vec3 c = ground * a * lit * 1.25;',
    '  c += glowColor * a * .055;', // earthshine on the night side
    '  c += glowColor * pow(1. - v.z, 4.) * (.05 + .22 * side);',
    '  c = 1. - exp(-c * 1.5);',
    '  c = mix(c, vec3(tone * (.68 + .24 * a)), mark);',
    '  color = mix(glow, vec4(c, 1.), edge) * open;',
    '}',
  ].join('\n');

  var gl = null;
  var uniforms = null;
  var UNITS = ['albedo', 'east', 'north'];
  var maps = null; // decoded images, kept so a lost context can be rebuilt

  function shader(type, source) {
    var s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    return s;
  }

  var textures = [];
  var smooth = null; // keeps the slanted edges of the globe sharp

  function texture(unit, image) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    if (textures[unit]) gl.deleteTexture(textures[unit]);
    textures[unit] = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, textures[unit]);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (smooth) {
      gl.texParameterf(gl.TEXTURE_2D, smooth.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(8, gl.getParameter(smooth.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    }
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
    [].concat(UNITS, 'place', 'light', 'turn', 'mark').forEach(function (name) {
      uniforms[name] = gl.getUniformLocation(program, name);
    });
    textures = [];
    smooth = gl.getExtension('EXT_texture_filter_anisotropic');
    UNITS.forEach(function (name, unit) {
      gl.uniform1i(uniforms[name], unit);
      texture(unit, maps[unit]);
    });
    root.classList.add('has_moon');
    wake();
  }

  glCanvas.addEventListener('webglcontextlost', function (e) {
    e.preventDefault();
    gl = null;
    root.classList.remove('has_moon');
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

  // a script with images in it, so the page also works when opened from disk
  function loadSet(url, name) {
    return new Promise(function (resolve, reject) {
      var script = document.createElement('script');
      script.src = url;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    }).then(function () {
      var src = window[name];
      delete window[name];
      return Promise.all([image(src.color), image(src.east), image(src.north)]);
    });
  }

  function loadMaps() {
    loadSet(root.dataset.maps, 'JPHON_MOON_MAPS').then(function (images) {
      maps = images;
      buildMoon();
      if (gl) sharpen();
    }).catch(function (err) {
      // the plain moon drawn in CSS stays
      console.warn('Moon maps:', err);
    });
  }

  // The sharp maps, unless the visitor saves data or the device is small on memory
  function sharpen() {
    var net = navigator.connection;
    if ((net && net.saveData) || navigator.deviceMemory < 3 || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 6144) return;
    loadSet(root.dataset.mapsHd, 'JPHON_MOON_MAPS_HD').then(function (images) {
      maps = images;
      if (!gl) return; // buildMoon uses them when the context returns
      images.forEach(function (img, unit) { texture(unit, img); });
      root.classList.add('is_sharp');
      wake();
    }).catch(function (err) {
      console.warn('Sharp moon maps:', err); // the small ones stay
    });
  }

  function drawMoon() {
    if (!gl) return;
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.uniform3f(uniforms.place, (middle.x + shift.x) * ratio, glCanvas.height - (middle.y + shift.y) * ratio, size * RADIUS * near * ratio);
    gl.uniform1f(uniforms.mark, mark);
    gl.uniform3f(uniforms.light, light[0], light[1], light[2]);
    gl.uniform4f(uniforms.turn, view.sy, view.cy, view.sp, view.cp);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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

    if (!greeted) {
      greeted = true;
      table.goTo(0.4, 0.12);
    }
    var before = table.yaw;
    table.step(dt);
    if (!still && !table.dragging()) table.yaw += dt * 0.035; // slow idle turn
    // the galaxy behind drifts along (galaxy.js)
    window.JPHON_SKY_TURN = (window.JPHON_SKY_TURN || 0) + table.yaw - before;

    var follow = still ? 1 : 1 - Math.exp(-dt * 5);
    for (var i = 0; i < 3; i++) light[i] += (lightTo[i] - light[i]) * follow;

    view.sy = Math.sin(table.yaw);
    view.cy = Math.cos(table.yaw);
    view.sp = Math.sin(table.pitch);
    view.cp = Math.cos(table.pitch);

    drawMoon();
    if (!still) wake(); // with reduced motion, draw only when something changes
    else last = 0;
  }

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = stage.clientWidth;
    middle.x = stage.offsetLeft + size / 2;
    middle.y = stage.offsetTop + size / 2;
    // one canvas pixel for every screen pixel, so nothing is stretched
    glCanvas.width = Math.round(glCanvas.clientWidth * ratio);
    glCanvas.height = Math.round(glCanvas.clientHeight * ratio);
    pose();
    wake();
  }

  resize();
  if (window.ResizeObserver) {
    var watch = new ResizeObserver(resize);
    watch.observe(stage);
    watch.observe(glCanvas);
  } else {
    window.addEventListener('resize', resize);
  }

  new IntersectionObserver(function (entries) {
    visible = entries[entries.length - 1].isIntersecting;
    last = 0;
    wake();
  }).observe(stage);

  var close = new IntersectionObserver(function (entries) {
    if (!entries.some(function (e) { return e.isIntersecting; })) return;
    close.disconnect();
    // let the hero photo and page load first
    if (document.readyState === 'complete') loadMaps();
    else window.addEventListener('load', loadMaps);
  }, { rootMargin: '600px 0px' });
  close.observe(stage);
})();
