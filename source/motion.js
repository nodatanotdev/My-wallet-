/* MyWallet — local motion utilities. No dependencies, no network requests.
   UI entrances use transform/opacity. Chart values are interpolated separately
   so donut paths and progress bars can morph without replacing their nodes. */
(() => {
  'use strict';

  const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const NAVIGATION_DISTANCE = 32;
  const NAVIGATION_FADE_FROM = .35;
  const NAVIGATION_STAGGER_DISTANCE = 12;
  const NAVIGATION_STAGGER_DELAY = 40;
  const NAVIGATION_STAGGER_MAX = 6;
  const D = {
    press: 100,
    row: 200,
    quick: 220,
    navigation: 725,
    swipe: 260,
    balance: 250,
    update: 300,
    counter: 400,
    chart: 450
  };
  const CIRCUMFERENCE = 2 * Math.PI * 70;
  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(motionQuery && motionQuery.matches);
  const booting = () => document.documentElement.classList.contains('booting');
  const onboardingOpen = () => {
    const root = document.getElementById('onboarding-root');
    return !!(root && !root.hidden);
  };
  const numberFormat = new Intl.NumberFormat('id-ID');
  const formatRp = (value) => {
    const n = Math.round(Number(value) || 0);
    return (n < 0 ? '-Rp' : 'Rp') + numberFormat.format(Math.abs(n));
  };
  const formatSignedRp = (value) => {
    const n = Math.round(Number(value) || 0);
    return (n > 0 ? '+Rp' : n < 0 ? '-Rp' : 'Rp') + numberFormat.format(Math.abs(n));
  };
  const lerp = (from, to, amount) => from + (to - from) * amount;

  // JavaScript counterpart of the requested CSS cubic-bezier.
  function cubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1;
    const bx = 3 * (x2 - x1) - cx;
    const ax = 1 - cx - bx;
    const cy = 3 * y1;
    const by = 3 * (y2 - y1) - cy;
    const ay = 1 - cy - by;
    const xAt = (t) => ((ax * t + bx) * t + cx) * t;
    const yAt = (t) => ((ay * t + by) * t + cy) * t;
    const dxAt = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      let t = x;
      for (let i = 0; i < 8; i += 1) {
        const error = xAt(t) - x;
        if (Math.abs(error) < 0.00001) return yAt(t);
        const derivative = dxAt(t);
        if (Math.abs(derivative) < 0.000001) break;
        t -= error / derivative;
      }
      let low = 0;
      let high = 1;
      t = x;
      for (let i = 0; i < 24; i += 1) {
        const value = xAt(t);
        if (Math.abs(value - x) < 0.00001) break;
        if (value > x) high = t;
        else low = t;
        t = (low + high) / 2;
      }
      return yAt(t);
    };
  }
  const easeOut = cubicBezier(0.22, 1, 0.36, 1);

  /* ---------- Counters ---------- */
  const counterValues = new Map();
  const counterAnimations = new Map();

  function counterFormat(element) {
    return element.dataset.counterFormat === 'signed-rp' ? formatSignedRp : formatRp;
  }

  function setCounterFinal(element, key, value, format, label) {
    const rounded = Math.round(Number(value) || 0);
    counterValues.set(key, rounded);
    element.textContent = format(rounded);
    element.dataset.counterCurrent = String(rounded);
    element.dataset.motionCounter = 'idle';
    element.setAttribute('aria-live', 'off');
    if (label || element.hasAttribute('aria-label')) {
      element.setAttribute('aria-label', label ? `${label} ${format(rounded)}` : format(rounded));
    }
  }

  function cancelCounter(key) {
    const active = counterAnimations.get(key);
    if (!active) return;
    active.cancel();
    counterAnimations.delete(key);
  }

  function animateCounter(element, target, options = {}) {
    if (!element) return;
    const key = options.key || element.dataset.counterKey;
    if (!key) return;
    const value = Math.round(Number(target) || 0);
    const format = counterFormat(element);
    const label = options.label || element.dataset.counterLabel || '';
    cancelCounter(key);
    const from = options.from !== undefined
      ? Math.round(Number(options.from) || 0)
      : Math.round(counterValues.has(key) ? counterValues.get(key) : 0);
    if (reduced() || document.hidden || from === value) {
      setCounterFinal(element, key, value, format, label);
      return;
    }
    // The accessible name stays at the final value while the visible number moves.
    if (label || element.hasAttribute('aria-label')) {
      element.setAttribute('aria-label', label ? `${label} ${format(value)}` : format(value));
    }
    element.setAttribute('aria-live', 'off');
    element.dataset.motionCounter = 'running';
    const startedAt = performance.now();
    let frame = 0;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const active = { cancel };
    counterAnimations.set(key, active);
    const tick = (now) => {
      if (cancelled || !element.isConnected || counterAnimations.get(key) !== active) {
        if (counterAnimations.get(key) === active) counterAnimations.delete(key);
        return;
      }
      const progress = Math.min(1, (now - startedAt) / D.counter);
      const current = lerp(from, value, easeOut(progress));
      counterValues.set(key, current);
      element.textContent = format(current);
      element.dataset.counterCurrent = String(Math.round(current));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        if (counterAnimations.get(key) === active) counterAnimations.delete(key);
        setCounterFinal(element, key, value, format, label);
      }
    };
    frame = requestAnimationFrame(tick);
  }

  /* ---------- Dashboard entrance: once per app session ---------- */
  let initialScreenPending = true;
  let dashboardRevealed = false;

  function animateIn(element, name, delay, duration, options = {}) {
    if (!element || reduced() || document.hidden || typeof element.animate !== 'function') return;
    const y = options.y || 0;
    const scale = options.scale || 1;
    element.dataset.motionState = 'entering';
    element.dataset.motionDelay = String(delay);
    element.dataset.motionDuration = String(duration);
    element.dataset.motionEase = EASE;
    element.style.willChange = 'transform, opacity';
    const animation = element.animate([
      { opacity: 0, transform: `translateY(${y}px) scale(${scale})` },
      { opacity: 1, transform: 'translateY(0) scale(1)' }
    ], { delay, duration, easing: EASE, fill: 'both' });
    const finish = () => {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
      element.style.willChange = '';
      if (element.isConnected) element.dataset.motionState = 'idle';
    };
    animation.onfinish = finish;
    animation.oncancel = finish;
  }

  function revealDashboard(root) {
    if (dashboardRevealed) return;
    dashboardRevealed = true;
    const home = root && root.querySelector ? root.querySelector('.home-page') : root;
    if (!home) return;
    if (reduced() || document.hidden) {
      home.dataset.dashboardReveal = 'complete';
      return;
    }
    home.dataset.dashboardReveal = 'running';
    const balance = home.querySelector('.area-hero .balance-card');
    const quickActions = [
      ...home.querySelectorAll('.area-stats .stat-card, .welcome-actions .btn, .page-head-actions [data-action="open-add"]')
    ].filter((element) => element.getClientRects().length);
    const recent = [...home.querySelectorAll('.area-recent .tx-item')].slice(0, 8);
    animateIn(balance, 'balance', 0, D.balance, { scale: 0.96 });
    quickActions.forEach((element) => animateIn(element, 'quick-action', 50, D.quick, { y: 8 }));
    // Approved timing: +80 ms + 30 ms stagger + 200 ms = 490 ms for item 8.
    recent.forEach((element, index) => animateIn(element, 'recent-item', 80 + index * 30, D.row, { y: 8 }));
    const end = recent.length ? 80 + (recent.length - 1) * 30 + D.row : D.balance;
    setTimeout(() => {
      if (home.isConnected) home.dataset.dashboardReveal = 'complete';
    }, end);
  }

  /* ---------- Page navigation entrance ---------- */
  // Directional tab changes own one page-shell animation and, when present,
  // a capped arrival stagger for the main content groups. The index-based
  // direction is supplied by index.html; distance, fade, and timing stay here.
  let navigationDirection = 0;
  const pageMotionAnimations = new WeakMap();
  const NAVIGATION_STAGGER_SELECTORS = {
    home: [
      '.home-layout > .area-hero',
      '.home-layout > .area-stats',
      '.home-layout > .area-smart',
      '.home-layout > .area-due',
      '.home-layout > .area-recent'
    ].join(', '),
    history: [
      '.history-toolbar',
      '#history-results > .result-summary',
      '#history-results .date-group',
      '#history-results > .empty-state'
    ].join(', '),
    reports: [
      '.report-toolbar',
      '.report-summary',
      '.report-grid > .chart-card',
      '.daily-chart-card',
      '.debt-snapshot'
    ].join(', '),
    settings: [
      '.settings-stack > .settings-card',
      '.settings-stack > .about-card',
      '.settings-stack > .foot-note'
    ].join(', ')
  };

  function clearStaggerElement(element) {
    if (!element) return;
    element.style.willChange = '';
    if (element.isConnected) element.dataset.pageStagger = 'idle';
  }

  function finishPageMotion(page, animation) {
    const active = pageMotionAnimations.get(page);
    if (!active) return;
    const info = active.animations.get(animation);
    if (!info) return;
    active.animations.delete(animation);
    // Detach stale callbacks before cancellation so they cannot clean up a
    // newer animation on the same page.
    animation.onfinish = null;
    animation.oncancel = null;
    animation.cancel();
    if (info.kind === 'stagger') clearStaggerElement(info.element);
    // The shell can finish before the last delayed group. Keep the page marked
    // as running until every tracked animation has settled or been cancelled.
    if (!active.animations.size) {
      pageMotionAnimations.delete(page);
      if (page.isConnected) {
        page.dataset.pageMotion = 'idle';
        page.style.willChange = '';
      }
    }
  }

  function trackPageMotion(page, animation, element, kind) {
    let active = pageMotionAnimations.get(page);
    if (!active) {
      active = { animations: new Map() };
      pageMotionAnimations.set(page, active);
    }
    active.animations.set(animation, { element, kind });
    animation.onfinish = () => finishPageMotion(page, animation);
    animation.oncancel = () => finishPageMotion(page, animation);
  }

  function cancelPageMotion(page) {
    if (!page) return;
    const active = pageMotionAnimations.get(page);
    if (active) {
      pageMotionAnimations.delete(page);
      active.animations.forEach((info, animation) => {
        // Detach stale callbacks before cancellation so they cannot clean up a
        // newer animation on the same page.
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
        if (info.kind === 'stagger') clearStaggerElement(info.element);
      });
    }
    // Also remove any untracked shell animation left by an interrupted render.
    page.getAnimations().forEach((animation) => animation.cancel());
    // A render can replace the page between WAAPI creation and callback
    // delivery. Clean any remaining stagger on its descendants as a safeguard.
    page.querySelectorAll('[data-page-stagger="running"]').forEach((element) => {
      element.getAnimations().forEach((animation) => animation.cancel());
      clearStaggerElement(element);
    });
    if (page.isConnected) {
      page.dataset.pageMotion = 'idle';
      page.style.willChange = '';
    }
  }

  function setNavigationDirection(direction) {
    navigationDirection = direction === 1 || direction === -1 ? direction : 0;
  }

  function navigationStaggerGroups(page) {
    const selector = NAVIGATION_STAGGER_SELECTORS[page.dataset.page] || '';
    if (!selector) return [];
    return [...page.querySelectorAll(selector)]
      .filter((element) => element.getClientRects().length && typeof element.animate === 'function')
      .slice(0, NAVIGATION_STAGGER_MAX);
  }

  function animatePageNavigation(app, snapshot) {
    const currentPage = pageName(app);
    const previousPage = snapshot && snapshot.page;
    const direction = snapshot && snapshot.direction;
    const horizontal = direction === 1 || direction === -1;
    // Initial renders, same-page renders, unknown directions, hidden documents,
    // and reduced motion intentionally do not animate the page or its groups.
    if (!previousPage || previousPage === currentPage || !horizontal || reduced() || document.hidden) return false;
    const page = app.querySelector('.page');
    if (!page || typeof page.animate !== 'function') return false;
    cancelPageMotion(page);
    const from = `translateX(${direction * NAVIGATION_DISTANCE}px)`;
    page.dataset.pageMotion = 'running';
    page.dataset.pageDirection = String(direction);
    page.style.willChange = 'transform, opacity';
    const animation = page.animate([
      { transform: from, opacity: NAVIGATION_FADE_FROM },
      { transform: 'translateX(0)', opacity: 1 }
    ], {
      duration: D.navigation,
      easing: EASE,
      fill: 'both'
    });
    trackPageMotion(page, animation, page, 'page');

    // Closest reference pattern: reading-order rise, a 40 ms step, capped at
    // six groups, arrival-only, with no layout shift or spring/bounce.
    navigationStaggerGroups(page).forEach((element, index) => {
      const delay = index * NAVIGATION_STAGGER_DELAY;
      element.dataset.pageStagger = 'running';
      element.dataset.pageStaggerIndex = String(index);
      element.dataset.pageStaggerDelay = String(delay);
      element.dataset.pageStaggerDuration = String(D.navigation);
      element.dataset.pageStaggerEase = EASE;
      element.style.willChange = 'transform, opacity';
      const staggerAnimation = element.animate([
        { opacity: 0, transform: `translateY(${NAVIGATION_STAGGER_DISTANCE}px)` },
        { opacity: 1, transform: 'translateY(0)' }
      ], {
        delay,
        duration: D.navigation,
        easing: EASE,
        fill: 'both'
      });
      trackPageMotion(page, staggerAnimation, element, 'stagger');
    });
    return true;
  }

  /* ---------- SVG donut charts ---------- */
  const donutAnimations = new WeakMap();
  const seenCharts = new Set();

  function donutModel(wrap, current = false) {
    if (!wrap) return { total: 0, segments: [] };
    return {
      total: Number(wrap.dataset.total) || 0,
      segments: [...wrap.querySelectorAll('.donut-segment')].map((element) => ({
        category: element.dataset.category || '',
        start: Number(current ? (element.dataset.currentStart ?? element.dataset.start) : element.dataset.start) || 0,
        length: Number(current ? (element.dataset.currentLength ?? element.dataset.length) : element.dataset.length) || 0,
        color: element.dataset.color || element.getAttribute('stroke') || '',
        opacity: Number(element.style.opacity || 1)
      }))
    };
  }

  function donutGroup(svg) {
    let group = svg.querySelector('.donut-segments');
    if (group) return group;
    group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', 'donut-segments');
    group.setAttribute('transform', 'rotate(-90 90 90)');
    svg.appendChild(group);
    return group;
  }

  function setDonutSegment(element, start, length, opacity) {
    const safeLength = Math.max(0, Math.min(CIRCUMFERENCE, length));
    element.setAttribute('stroke-dasharray', `${safeLength} ${CIRCUMFERENCE - safeLength}`);
    element.setAttribute('stroke-dashoffset', String(-start));
    element.style.opacity = String(Math.max(0, Math.min(1, opacity)));
    element.dataset.currentStart = String(start);
    element.dataset.currentLength = String(safeLength);
  }

  function finishDonut(wrap, target) {
    if (!wrap) return;
    const svg = wrap.querySelector('.donut-svg');
    if (!svg) return;
    const group = donutGroup(svg);
    const wanted = new Set(target.segments.map((segment) => segment.category));
    [...group.querySelectorAll('.donut-segment')].forEach((element) => {
      if (!wanted.has(element.dataset.category)) element.remove();
    });
    target.segments.forEach((segment) => {
      let element = [...group.querySelectorAll('.donut-segment')].find((item) => item.dataset.category === segment.category);
      if (!element) {
        element = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        element.setAttribute('class', 'donut-segment');
        element.setAttribute('cx', '90');
        element.setAttribute('cy', '90');
        element.setAttribute('r', '70');
        element.setAttribute('fill', 'none');
        element.setAttribute('stroke-width', '25');
        group.appendChild(element);
      }
      element.dataset.category = segment.category;
      element.dataset.color = segment.color;
      element.dataset.start = String(segment.start);
      element.dataset.length = String(segment.length);
      element.setAttribute('stroke', segment.color);
      setDonutSegment(element, segment.start, segment.length, 1);
    });
    wrap.dataset.total = String(target.total);
    wrap.dataset.motionInitialized = 'true';
    wrap.dataset.motionState = 'idle';
  }

  function animateDonut(wrap, target, from, duration) {
    if (!wrap) return;
    wrap.__motionTarget = target;
    const svg = wrap.querySelector('.donut-svg');
    if (!svg) return;
    const previous = donutAnimations.get(svg);
    if (previous) previous.cancel();
    if (reduced() || document.hidden) {
      finishDonut(wrap, target);
      return;
    }
    const group = donutGroup(svg);
    const fromByCategory = new Map(from.segments.map((segment) => [segment.category, segment]));
    const toByCategory = new Map(target.segments.map((segment) => [segment.category, segment]));
    const categories = [...new Set([...fromByCategory.keys(), ...toByCategory.keys()])];
    const items = categories.map((category) => {
      const old = fromByCategory.get(category);
      const next = toByCategory.get(category);
      let element = [...group.querySelectorAll('.donut-segment')].find((item) => item.dataset.category === category);
      if (!element) {
        element = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        element.setAttribute('class', 'donut-segment');
        element.setAttribute('cx', '90');
        element.setAttribute('cy', '90');
        element.setAttribute('r', '70');
        element.setAttribute('fill', 'none');
        element.setAttribute('stroke-width', '25');
        group.appendChild(element);
      }
      element.dataset.category = category;
      const color = (next || old).color;
      element.dataset.color = color;
      element.setAttribute('stroke', color);
      return {
        element,
        fromStart: old ? old.start : (next ? next.start : 0),
        fromLength: old ? old.length : 0,
        fromOpacity: old ? old.opacity : 0,
        toStart: next ? next.start : (old ? old.start : 0),
        toLength: next ? next.length : 0,
        toOpacity: next ? 1 : 0,
        remove: !next
      };
    });
    wrap.dataset.motionInitialized = 'true';
    wrap.dataset.motionState = 'running';
    wrap.dataset.motionDuration = String(duration);
    wrap.dataset.motionEase = EASE;
    const startedAt = performance.now();
    let frame = 0;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const active = { cancel };
    donutAnimations.set(svg, active);
    const tick = (now) => {
      if (cancelled || !wrap.isConnected || donutAnimations.get(svg) !== active) {
        if (donutAnimations.get(svg) === active) donutAnimations.delete(svg);
        return;
      }
      const progress = Math.min(1, (now - startedAt) / duration);
      const amount = easeOut(progress);
      items.forEach((item) => setDonutSegment(
        item.element,
        lerp(item.fromStart, item.toStart, amount),
        lerp(item.fromLength, item.toLength, amount),
        lerp(item.fromOpacity, item.toOpacity, amount)
      ));
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        if (donutAnimations.get(svg) === active) donutAnimations.delete(svg);
        items.filter((item) => item.remove).forEach((item) => item.element.remove());
        finishDonut(wrap, target);
      }
    };
    // Set the from state synchronously to avoid a final-value flash.
    items.forEach((item) => setDonutSegment(item.element, item.fromStart, item.fromLength, item.fromOpacity));
    frame = requestAnimationFrame(tick);
  }

  /* ---------- Breakdown progress bars ---------- */
  const barAnimations = new WeakMap();

  function barTarget(fill) {
    const fromData = Number(fill.dataset.targetWidth);
    if (Number.isFinite(fromData)) return fromData;
    return Number.parseFloat(fill.style.width) || 0;
  }

  function barCurrent(fill) {
    const current = Number(fill.dataset.currentWidth);
    return Number.isFinite(current) ? current : barTarget(fill);
  }

  function finishBar(fill) {
    const target = barTarget(fill);
    fill.style.width = `${target}%`;
    fill.style.transform = 'none';
    fill.dataset.currentWidth = String(target);
    fill.dataset.motionState = 'idle';
  }

  function animateBar(fill, fromWidth, duration) {
    if (!fill) return;
    const previous = barAnimations.get(fill);
    if (previous) previous.cancel();
    const target = barTarget(fill);
    const from = Math.max(0, Math.min(fromWidth, 100));
    if (reduced() || document.hidden || Math.abs(from - target) < 0.01) {
      finishBar(fill);
      return;
    }
    fill.style.width = `${target}%`;
    fill.dataset.motionState = 'running';
    fill.dataset.motionDuration = String(duration);
    fill.dataset.motionEase = EASE;
    const startedAt = performance.now();
    let frame = 0;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    const active = { cancel };
    barAnimations.set(fill, active);
    const tick = (now) => {
      if (cancelled || !fill.isConnected || barAnimations.get(fill) !== active) {
        if (barAnimations.get(fill) === active) barAnimations.delete(fill);
        return;
      }
      const progress = Math.min(1, (now - startedAt) / duration);
      const current = lerp(from, target, easeOut(progress));
      fill.dataset.currentWidth = String(current);
      fill.style.transform = target > 0 ? `scaleX(${Math.max(0, current / target)})` : 'scaleX(0)';
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        frame = 0;
        if (barAnimations.get(fill) === active) barAnimations.delete(fill);
        finishBar(fill);
      }
    };
    fill.dataset.currentWidth = String(from);
    fill.style.transform = target > 0 ? `scaleX(${target > 0 ? from / target : 0})` : 'scaleX(0)';
    frame = requestAnimationFrame(tick);
  }

  function finishBreakdown(list) {
    if (!list) return;
    list.querySelectorAll('.breakdown-fill').forEach(finishBar);
    list.dataset.motionInitialized = 'true';
    list.dataset.motionState = 'idle';
  }

  /* ---------- Render snapshots and node reuse ---------- */
  function pageName(app) {
    const page = app && app.querySelector('.page');
    return page ? page.dataset.page || '' : '';
  }

  function captureDonut(card) {
    const wrap = card.querySelector('[data-donut-chart]');
    return {
      node: card.querySelector('.donut-svg'),
      model: donutModel(wrap, true),
      wrap
    };
  }

  function captureBars(card) {
    return [...card.querySelectorAll('.breakdown-row')].map((row) => {
      const fill = row.querySelector('.breakdown-fill');
      return {
        category: row.dataset.category || '',
        node: fill,
        width: fill ? barCurrent(fill) : 0
      };
    }).filter((bar) => bar.node);
  }

  function beforeRender(app) {
    if (!app) return null;
    // The old page is about to be replaced. Cancel both its shell and any
    // delayed groups so interrupted navigation cannot leave stale callbacks.
    const previousPage = app.querySelector('.page');
    if (previousPage) cancelPageMotion(previousPage);
    app.querySelectorAll('[data-counter-key]').forEach((element) => {
      const key = element.dataset.counterKey;
      if (counterAnimations.has(key)) {
        const current = Number(element.dataset.counterCurrent);
        if (Number.isFinite(current)) counterValues.set(key, current);
        cancelCounter(key);
      }
    });
    const charts = [...app.querySelectorAll('[data-chart]')].map((card) => {
      const donut = captureDonut(card);
      if (donut.node) {
        const active = donutAnimations.get(donut.node);
        if (active) active.cancel();
      }
      const bars = captureBars(card);
      bars.forEach((bar) => {
        const active = barAnimations.get(bar.node);
        if (active) active.cancel();
      });
      return {
        key: card.dataset.chart || '',
        donut,
        bars
      };
    });
    const direction = navigationDirection;
    navigationDirection = 0;
    return { page: pageName(app), charts, direction };
  }

  function adoptDonut(wrap, oldChart) {
    const newSvg = wrap.querySelector('.donut-svg');
    const oldSvg = oldChart && oldChart.donut && oldChart.donut.node;
    if (!newSvg || !oldSvg || oldSvg === newSvg) return newSvg;
    // Move the existing SVG (and its circle nodes) into the new render tree.
    newSvg.replaceWith(oldSvg);
    return oldSvg;
  }

  function reconcileBreakdown(list, oldBars, duration, initial) {
    if (!list) return;
    const oldByCategory = new Map((oldBars || []).map((bar) => [bar.category, bar]));
    list.querySelectorAll('.breakdown-row').forEach((row) => {
      const newFill = row.querySelector('.breakdown-fill');
      if (!newFill) return;
      const target = barTarget(newFill);
      const color = newFill.style.background;
      const old = oldByCategory.get(row.dataset.category || '');
      const fill = old && old.node ? old.node : newFill;
      if (fill !== newFill) {
        fill.style.background = color;
        newFill.replaceWith(fill);
      }
      fill.dataset.targetWidth = String(target);
      fill.dataset.currentWidth = String(old ? old.width : 0);
      const from = old ? old.width : 0;
      animateBar(fill, from, duration);
    });
    list.dataset.motionInitialized = 'true';
    list.dataset.motionState = reduced() ? 'idle' : 'running';
    setTimeout(() => {
      if (list.isConnected) list.dataset.motionState = 'idle';
    }, duration + 30);
  }

  function initCharts(app, snapshot, settle = false) {
    const currentPage = pageName(app);
    const oldCharts = snapshot && snapshot.page === currentPage ? snapshot.charts : [];
    app.querySelectorAll('[data-chart]').forEach((card) => {
      const key = card.dataset.chart || '';
      const old = oldCharts.find((chart) => chart.key === key);
      const donutWrap = card.querySelector('[data-donut-chart]');
      const targetDonut = donutModel(donutWrap, false);
      const alreadySeen = !old && seenCharts.has(key);
      const list = card.querySelector('[data-breakdown-chart]');
      if (donutWrap) {
        if (settle || alreadySeen) {
          // A directional tab switch arrives with final data, never a second
          // chart animation competing with the page/group entrance.
          finishDonut(donutWrap, targetDonut);
        } else {
          if (old) adoptDonut(donutWrap, old);
          const from = old && old.donut ? old.donut.model : { total: 0, segments: [] };
          const duration = old ? D.update : D.chart;
          animateDonut(donutWrap, targetDonut, from, duration);
        }
      }
      if (list) {
        if (settle || alreadySeen) finishBreakdown(list);
        else reconcileBreakdown(list, old ? old.bars : [], old ? D.update : D.chart, !old);
      }
      seenCharts.add(key);
    });
  }

  function initCounters(app, initial, settle = false) {
    app.querySelectorAll('[data-counter-key]').forEach((element) => {
      const key = element.dataset.counterKey;
      const target = Number(element.dataset.counterValue) || 0;
      if (settle) {
        cancelCounter(key);
        setCounterFinal(element, key, target, counterFormat(element), element.dataset.counterLabel || '');
        return;
      }
      const from = initial && !counterValues.has(key) ? 0 : (counterValues.has(key) ? counterValues.get(key) : 0);
      animateCounter(element, target, { key, from });
    });
  }

  function afterRender(app, snapshot) {
    if (!app) return;
    if (booting() || onboardingOpen()) {
      pendingRender = { app, snapshot };
      return;
    }
    pendingRender = null;
    const initial = initialScreenPending;
    initialScreenPending = false;
    // Start the directional entrance first, then synchronously settle data
    // motion on that arrival. This prevents chart/counter animations from
    // competing with the page shell or the approved card stagger.
    const directional = animatePageNavigation(app, snapshot);
    initCharts(app, snapshot, directional);
    initCounters(app, initial, directional);
    if (initial && app.querySelector('.home-page')) revealDashboard(app);
  }

  let pendingRender = null;

  function flush() {
    if (!pendingRender || booting() || onboardingOpen()) return;
    const pending = pendingRender;
    pendingRender = null;
    afterRender(pending.app, pending.snapshot);
  }

  /* ---------- Delete collapse and FLIP ---------- */
  function captureRowPositions(app) {
    const positions = new Map();
    if (!app) return positions;
    app.querySelectorAll('.tx-item[data-id]').forEach((row) => {
      positions.set(row.dataset.id, row.getBoundingClientRect().top);
    });
    return positions;
  }

  function collapse(row) {
    if (!row || reduced() || document.hidden || typeof row.animate !== 'function') return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      row.dataset.motionState = 'collapsing';
      row.style.transformOrigin = 'center top';
      const animation = row.animate([
        { opacity: 1, transform: 'scaleY(1) translateY(0)' },
        { opacity: 0, transform: 'scaleY(0) translateY(-8px)' }
      ], { duration: D.row, easing: EASE, fill: 'both' });
      const finish = () => {
        if (settled) return;
        settled = true;
        animation.onfinish = null;
        animation.oncancel = null;
        animation.cancel();
        resolve();
      };
      animation.onfinish = finish;
      animation.oncancel = finish;
      setTimeout(finish, D.row + 60);
    });
  }

  function flipRows(positions) {
    if (!positions || reduced() || document.hidden) return;
    document.querySelectorAll('.tx-item[data-id]').forEach((row) => {
      const previousTop = positions.get(row.dataset.id);
      if (previousTop == null || row.dataset.motionState === 'entering') return;
      const delta = previousTop - row.getBoundingClientRect().top;
      if (Math.abs(delta) < 1 || typeof row.animate !== 'function') return;
      const animation = row.animate([
        { transform: `translateY(${delta}px)` },
        { transform: 'translateY(0)' }
      ], { duration: D.row, easing: EASE, fill: 'both' });
      row.dataset.motionState = 'flipping';
      animation.onfinish = () => {
        animation.cancel();
        if (row.isConnected) row.dataset.motionState = 'idle';
      };
      animation.oncancel = () => { if (row.isConnected) row.dataset.motionState = 'idle'; };
    });
  }

  function finishAll() {
    counterAnimations.forEach((active) => active.cancel());
    counterAnimations.clear();
    document.querySelectorAll('.donut-svg').forEach((svg) => {
      const active = donutAnimations.get(svg);
      if (active) active.cancel();
    });
    document.querySelectorAll('.breakdown-fill').forEach((fill) => {
      const active = barAnimations.get(fill);
      if (active) active.cancel();
    });
    document.querySelectorAll('[data-counter-key]').forEach((element) => {
      const key = element.dataset.counterKey;
      setCounterFinal(element, key, Number(element.dataset.counterValue) || 0, counterFormat(element), element.dataset.counterLabel || '');
    });
    document.querySelectorAll('[data-donut-chart]').forEach((wrap) => finishDonut(wrap, wrap.__motionTarget || donutModel(wrap, false)));
    document.querySelectorAll('[data-breakdown-chart]').forEach(finishBreakdown);
    document.querySelectorAll('.page').forEach(cancelPageMotion);
    const home = document.querySelector('.home-page');
    if (home) home.dataset.dashboardReveal = 'complete';
  }

  if (motionQuery) {
    const onChange = () => { if (reduced()) finishAll(); };
    if (typeof motionQuery.addEventListener === 'function') motionQuery.addEventListener('change', onChange);
    else if (typeof motionQuery.addListener === 'function') motionQuery.addListener(onChange);
  }

  /* ---------- Pointer swipe navigation (mobile only) ---------- */
  const swipeQuery = window.matchMedia ? window.matchMedia('(max-width: 1023px)') : null;
  const gesture = {
    active: false, pointerId: null, startX: 0, startY: 0, dx: 0, dy: 0,
    horizontal: false, main: null, page: null, nav: null, captureElement: null,
    captured: false, startTarget: null, frame: 0, lastX: 0, lastY: 0,
    lastTime: 0, velocity: 0, suppressClick: null
  };

  function swipeEnabled() {
    const narrow = swipeQuery ? swipeQuery.matches : window.innerWidth < 1024;
    const app = document.getElementById('app');
    return narrow && !!document.getElementById('main-content') && (!app || !app.hasAttribute('inert')) &&
      !document.body.classList.contains('modal-open') && !document.querySelector('#modal-root .modal-backdrop, .select-popup');
  }

  function horizontalScroller(target, root) {
    let node = target;
    while (node && node !== root) {
      const style = getComputedStyle(node);
      if ((style.overflowX === 'auto' || style.overflowX === 'scroll') && node.scrollWidth > node.clientWidth + 1) return true;
      node = node.parentElement;
    }
    return false;
  }

  function canSwipe(target, main) {
    if (!target || target.nodeType !== 1) return false;
    const nav = document.querySelector('.bottom-nav');
    const inNav = !!(nav && nav.contains(target));
    if (!main.contains(target) && !inNav) return false;
    // Keep form controls and horizontal scrollers out of page gestures. Nav
    // buttons are allowed to start a swipe, but a normal tap still clicks.
    if (!inNav && target.closest('input, textarea, select, a, [contenteditable="true"], .select-control, .select-popup, .modal-backdrop, .smart-examples, .filter-chips, [data-no-swipe]')) return false;
    if (inNav && target.closest('.select-popup, .modal-backdrop, [data-no-swipe]')) return false;
    return !horizontalScroller(target, inNav ? nav : main);
  }

  function swipeOffset(dx) {
    return reduced() ? 0 : Math.max(-72, Math.min(72, dx * .32));
  }

  function updateVelocity(x, y, now) {
    const elapsed = now - gesture.lastTime;
    if (elapsed <= 0) return;
    const instant = (x - gesture.lastX) / elapsed;
    gesture.velocity = gesture.velocity * .55 + instant * .45;
    gesture.lastX = x;
    gesture.lastY = y;
    gesture.lastTime = now;
  }

  function scheduleSwipeFrame() {
    if (gesture.frame || !gesture.active || !gesture.horizontal || !gesture.page) return;
    gesture.frame = requestAnimationFrame(() => {
      gesture.frame = 0;
      if (!gesture.active || !gesture.horizontal || !gesture.page) return;
      gesture.page.style.setProperty('--swipe-offset', `${swipeOffset(gesture.dx)}px`);
    });
  }

  function settleSwipe(page, offset) {
    if (!page || reduced() || typeof page.animate !== 'function' || !offset) return;
    cancelPageMotion(page);
    page.dataset.pageMotion = 'settling';
    page.style.willChange = 'transform';
    const animation = page.animate([
      { transform: `translateX(${offset}px)` },
      { transform: 'translateX(0)' }
    ], { duration: D.swipe, easing: EASE, fill: 'both' });
    trackPageMotion(page, animation, page, 'page');
  }

  function resetGesture() {
    if (gesture.frame) {
      cancelAnimationFrame(gesture.frame);
      gesture.frame = 0;
    }
    const captureElement = gesture.captureElement;
    if (gesture.captured && captureElement && captureElement.hasPointerCapture && captureElement.hasPointerCapture(gesture.pointerId)) {
      try { captureElement.releasePointerCapture(gesture.pointerId); } catch (e) { /* ignore */ }
    }
    if (gesture.page) {
      gesture.page.classList.remove('is-swiping');
      gesture.page.style.removeProperty('--swipe-offset');
    }
    if (gesture.main) gesture.main.classList.remove('is-swiping');
    if (gesture.nav) gesture.nav.classList.remove('is-swiping');
    gesture.active = false;
    gesture.pointerId = null;
    gesture.horizontal = false;
    gesture.main = null;
    gesture.page = null;
    gesture.nav = null;
    gesture.captureElement = null;
    gesture.captured = false;
    gesture.startTarget = null;
    gesture.velocity = 0;
  }

  document.addEventListener('pointerdown', (event) => {
    if (gesture.active || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0) || !swipeEnabled()) return;
    const main = document.getElementById('main-content');
    const target = event.target;
    if (!main || !canSwipe(target, main)) return;
    const page = main.querySelector('.page');
    if (!page) return;
    const nav = document.querySelector('.bottom-nav');
    gesture.active = true;
    gesture.pointerId = event.pointerId;
    gesture.startX = event.clientX;
    gesture.startY = event.clientY;
    gesture.dx = 0;
    gesture.dy = 0;
    gesture.horizontal = false;
    gesture.main = main;
    gesture.page = page;
    gesture.nav = nav;
    gesture.captureElement = nav && nav.contains(target) ? nav : main;
    gesture.captured = false;
    gesture.startTarget = target;
    gesture.lastX = event.clientX;
    gesture.lastY = event.clientY;
    gesture.lastTime = performance.now();
    gesture.velocity = 0;
  }, true);

  document.addEventListener('pointermove', (event) => {
    if (!gesture.active || event.pointerId !== gesture.pointerId || !gesture.main || !gesture.page) return;
    updateVelocity(event.clientX, event.clientY, performance.now());
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    gesture.dx = dx;
    gesture.dy = dy;
    if (!gesture.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dy) > Math.abs(dx)) { resetGesture(); return; }
      if (Math.abs(dx) < 10) return;
      gesture.horizontal = true;
      // A drag takes ownership of the shell transform immediately. Cancel an
      // entrance already in flight so drag and settling never stack WAAPI.
      cancelPageMotion(gesture.page);
      gesture.main.classList.add('is-swiping');
      gesture.page.classList.add('is-swiping');
      if (gesture.nav) gesture.nav.classList.add('is-swiping');
      const captureElement = gesture.captureElement;
      if (captureElement && captureElement.setPointerCapture) {
        try { captureElement.setPointerCapture(event.pointerId); gesture.captured = true; } catch (e) { /* ignore */ }
      }
    }
    scheduleSwipeFrame();
  }, true);

  document.addEventListener('pointerup', (event) => {
    if (!gesture.active || event.pointerId !== gesture.pointerId) return;
    const endX = Number.isFinite(event.clientX) ? event.clientX : gesture.lastX;
    const endY = Number.isFinite(event.clientY) ? event.clientY : gesture.lastY;
    if (endX !== gesture.lastX || endY !== gesture.lastY) updateVelocity(endX, endY, performance.now());
    const dx = endX - gesture.startX;
    const dy = endY - gesture.startY;
    const horizontal = gesture.horizontal;
    const main = gesture.main;
    const page = gesture.page;
    const startTarget = gesture.startTarget;
    const offset = swipeOffset(dx);
    const current = page && page.dataset.page;
    const distance = Math.abs(dx);
    const flick = distance >= 24 && Math.abs(gesture.velocity) >= .15 && Math.sign(gesture.velocity) === Math.sign(dx);
    const shouldNavigate = horizontal && distance > Math.abs(dy) * 1.2 &&
      (distance >= Math.max(44, (main ? main.clientWidth : 0) * .12) || flick);
    let nextPage = '';
    if (shouldNavigate && current) {
      const items = [...document.querySelectorAll('.bottom-nav .nav-item[data-page]')];
      const order = items.map((item) => item.dataset.page);
      const index = order.indexOf(current);
      const nextIndex = index + (dx < 0 ? 1 : -1);
      if (index >= 0 && nextIndex >= 0 && nextIndex < order.length) nextPage = order[nextIndex];
    }
    resetGesture();
    if (nextPage) {
      // Only the compatibility click from this gesture may be cancelled. A
      // later tap on the same control must remain a normal click.
      gesture.suppressClick = startTarget ? { target: startTarget, x: endX, y: endY, until: Date.now() + 500 } : null;
      // handleRoute() derives the final direction from the two tab indices.
      window.location.hash = `#/${nextPage}`;
    } else if (horizontal) {
      settleSwipe(page, offset);
    }
  }, true);
  document.addEventListener('pointercancel', (event) => {
    if (gesture.active && event.pointerId === gesture.pointerId) resetGesture();
  }, true);
  document.addEventListener('click', (event) => {
    const pending = gesture.suppressClick;
    if (!pending) return;
    if (Date.now() > pending.until) { gesture.suppressClick = null; return; }
    // Keyboard-generated clicks have no useful pointer coordinates.
    if (event.detail === 0) return;
    const target = event.target && event.target.nodeType === 1 ? event.target : null;
    const sameTarget = !!(target && pending.target &&
      (target === pending.target || target.contains(pending.target) || pending.target.contains(target)));
    const distance = Math.hypot(event.clientX - pending.x, event.clientY - pending.y);
    if (!sameTarget || distance > 40) {
      // This was a separate interaction, not the swipe's compatibility click.
      gesture.suppressClick = null;
      return;
    }
    gesture.suppressClick = null;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  window.MyWalletMotion = {
    beforeRender,
    afterRender,
    flush,
    revealDashboard,
    captureRowPositions,
    collapse,
    flipRows,
    reduced,
    setNavigationDirection,
    ease: EASE,
    durations: D
  };
})();
