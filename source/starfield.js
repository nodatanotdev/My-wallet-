/* MyWallet — original lightweight star layer.
   No reference code or assets are copied; this is a local canvas implementation. */
(() => {
  'use strict';

  const canvas = document.getElementById('starfield');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.hidden = true; return; }

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const transparencyQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-transparency: reduce)') : null;
  const palettes = {
    light: { star: '112,83,36', core: '151,110,43', glint: '166,124,45', meteor: '166,124,45', opacity: .9, headAlpha: .72 },
    dark: { star: '241,210,127', core: '255,250,240', glint: '224,184,95', meteor: '241,210,127', opacity: .92, headAlpha: .85 }
  };

  let theme = 'light';
  let width = 0;
  let height = 0;
  let dpr = 1;
  let stars = [];
  let sprites = {};
  let frame = 0;
  let resizeFrame = 0;
  let lastFrame = 0;
  let nextMeteorAt = 0;
  let meteor = null;
  const FIRST_METEOR_DELAY = 180;

  const isReduced = () => !!(motionQuery && motionQuery.matches);
  const isTransparencyReduced = () => !!(transparencyQuery && transparencyQuery.matches);
  const isStatic = () => isReduced() || isTransparencyReduced() || document.hidden;
  const currentTheme = () => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';

  function seededRandom(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeSprite(palette) {
    const sprite = document.createElement('canvas');
    sprite.width = 64;
    sprite.height = 64;
    const spriteContext = sprite.getContext('2d');
    const gradient = spriteContext.createRadialGradient(32, 32, 0, 32, 32, 30);
    gradient.addColorStop(0, `rgba(${palette.core},1)`);
    gradient.addColorStop(.16, `rgba(${palette.star},.85)`);
    gradient.addColorStop(.42, `rgba(${palette.star},.18)`);
    gradient.addColorStop(1, `rgba(${palette.star},0)`);
    spriteContext.fillStyle = gradient;
    spriteContext.fillRect(0, 0, 64, 64);
    spriteContext.strokeStyle = `rgba(${palette.glint},.55)`;
    spriteContext.lineWidth = 1;
    spriteContext.beginPath();
    spriteContext.moveTo(32, 9); spriteContext.lineTo(32, 55);
    spriteContext.moveTo(9, 32); spriteContext.lineTo(55, 32);
    spriteContext.stroke();
    return sprite;
  }

  function updateSize() {
    width = Math.max(1, window.innerWidth);
    height = Math.max(1, window.innerHeight);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function buildStars() {
    const random = seededRandom(0x4D79576C + Math.round(width) * 31 + Math.round(height));
    const count = Math.min(220, Math.max(84, Math.round((width * height) / 6800)));
    const sizes = [.70, 1.15, 1.70];
    const alphas = theme === 'light' ? [.38, .54, .72] : [.28, .42, .58];
    stars = Array.from({ length: count }, () => {
      const roll = random();
      const layer = roll < .54 ? 0 : roll < .89 ? 1 : 2;
      return {
        x: random() * width,
        y: random() * height,
        size: sizes[layer] * (.7 + random() * .6),
        alpha: alphas[layer] * (.75 + random() * .5),
        phase: random() * Math.PI * 2,
        speed: .35 + random() * .55
      };
    });
  }

  function spawnMeteor(time) {
    const fromLeft = Math.random() > .5;
    meteor = {
      start: time,
      duration: 1350 + Math.random() * 550,
      x: fromLeft ? width * .08 : width * .94,
      y: height * .06 + Math.random() * height * .28,
      dx: (fromLeft ? 1 : -1) * (170 + Math.random() * 110),
      dy: 105 + Math.random() * 80
    };
    nextMeteorAt = time + 2200 + Math.random() * 3600;
  }

  function drawMeteor(time, palette) {
    if (!meteor) return;
    const progress = (time - meteor.start) / meteor.duration;
    if (progress < 0 || progress >= 1) { meteor = null; return; }
    const x = meteor.x + meteor.dx * progress;
    const y = meteor.y + meteor.dy * progress;
    const tailX = x - meteor.dx * .68;
    const tailY = y - meteor.dy * .68;
    const gradient = ctx.createLinearGradient(tailX, tailY, x, y);
    gradient.addColorStop(0, `rgba(${palette.meteor},0)`);
    gradient.addColorStop(.65, `rgba(${palette.meteor},.24)`);
    gradient.addColorStop(1, `rgba(${palette.meteor},.82)`);
    ctx.globalAlpha = 1;
    // The longer, brighter tail and glow remain subtle but visible through glass.
    const headGlow = ctx.createRadialGradient(x, y, 0, x, y, 18);
    headGlow.addColorStop(0, `rgba(${palette.core},${palette.headAlpha})`);
    headGlow.addColorStop(.25, `rgba(${palette.meteor},.28)`);
    headGlow.addColorStop(1, `rgba(${palette.meteor},0)`);
    ctx.fillStyle = headGlow;
    ctx.beginPath();
    ctx.arc(x, y, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();
  }

  function draw(time, staticFrame = false) {
    if (!width || !height) return;
    const animate = !staticFrame && !isStatic();
    const palette = palettes[theme];
    ctx.clearRect(0, 0, width, height);

    stars.forEach((star) => {
      const twinkle = animate ? .82 + .18 * Math.sin(time * .001 * star.speed + star.phase) : 1;
      const alphaBoost = theme === 'light' ? 1.35 : 1;
      const sizeBoost = theme === 'light' ? 1.18 : 1;
      const alpha = Math.min(theme === 'light' ? .9 : .82, star.alpha * twinkle * palette.opacity * alphaBoost);
      const size = star.size * 8 * sizeBoost;
      ctx.globalAlpha = alpha;
      ctx.drawImage(sprites[theme], star.x - size / 2, star.y - size / 2, size, size);
      ctx.globalAlpha = Math.min(1, alpha * 1.8);
      ctx.fillStyle = `rgb(${palette.core})`;
      ctx.beginPath();
      ctx.arc(star.x, star.y, Math.max(.4, star.size * .42), 0, Math.PI * 2);
      ctx.fill();
    });

    if (animate) {
      if (!nextMeteorAt) nextMeteorAt = time + FIRST_METEOR_DELAY;
      if (!meteor && time >= nextMeteorAt) spawnMeteor(time);
      drawMeteor(time, palette);
    } else {
      meteor = null;
    }
    ctx.globalAlpha = 1;
    canvas.dataset.starfieldTheme = theme;
    canvas.dataset.starfieldMotion = isStatic() ? 'static' : 'animated';
  }

  function loop(time) {
    frame = 0;
    if (isStatic()) { draw(time, true); return; }
    // Cap to roughly 30 fps; stars are decorative and should not consume CPU.
    if (time - lastFrame >= 1000 / 30) {
      draw(time);
      lastFrame = time;
    }
    frame = requestAnimationFrame(loop);
  }

  function schedule() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    canvas.dataset.starfieldTheme = theme;
    canvas.dataset.starfieldMotion = isStatic() ? 'static' : 'animated';
    if (isStatic()) {
      draw(performance.now(), true);
      return;
    }
    frame = requestAnimationFrame(loop);
  }

  function refresh() {
    theme = currentTheme();
    updateSize();
    buildStars();
    if (!nextMeteorAt) nextMeteorAt = performance.now() + FIRST_METEOR_DELAY;
    draw(performance.now(), true);
    schedule();
  }

  function listen(query, callback) {
    if (!query) return;
    if (typeof query.addEventListener === 'function') query.addEventListener('change', callback);
    else if (typeof query.addListener === 'function') query.addListener(callback);
  }

  window.addEventListener('resize', () => {
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; refresh(); });
  });
  document.addEventListener('visibilitychange', refresh);
  listen(motionQuery, refresh);
  listen(transparencyQuery, refresh);

  if (window.MutationObserver) {
    const observer = new MutationObserver(() => {
      if (currentTheme() !== theme) refresh();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  sprites = { light: makeSprite(palettes.light), dark: makeSprite(palettes.dark) };
  refresh();
  canvas.dataset.starfieldReady = 'true';
})();
