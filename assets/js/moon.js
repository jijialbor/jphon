/*
  The moon that opens the homepage (#home): drag to turn it, sunlight follows the mouse.
  Its maps are loaded only when the section is close.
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
    reach: function () { return size * RADIUS; },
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
    'const vec3 glowColor = vec3(.51, .94, 1.), ground = vec3(1., .985, .96);',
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
    '  vec4 glow = vec4(glowColor * halo, halo * .5);',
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
    '  vec3 c = ground * a * lit * 1.25;',
    '  c += glowColor * a * .055;', // earthshine on the night side
    '  c += glowColor * pow(1. - v.z, 4.) * (.05 + .22 * side);',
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
        // the plain moon drawn in CSS stays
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
    var ratio = Math.min(window.devicePixelRatio || 1, 2);
    size = stage.clientWidth;
    // the maps hold no more detail than this, so spare the graphics card
    glCanvas.width = glCanvas.height = Math.min(1700, Math.round(size * ratio));
    wake();
  }

  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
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
