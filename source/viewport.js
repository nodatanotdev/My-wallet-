/* MyWallet — visual viewport and focused-editor visibility.
   No dependencies. Browsers without VisualViewport keep the native layout. */
(() => {
  'use strict';

  const root = document.documentElement;
  let frame = 0;
  let keyboardOpen = false;

  function activeEditor() {
    const element = document.activeElement;
    if (!element || element.disabled || !/^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName)) return null;
    if (element.type === 'hidden') return null;
    return element;
  }

  function metrics() {
    const viewport = window.visualViewport;
    const layoutHeight = window.innerHeight || root.clientHeight || 0;
    const height = viewport ? viewport.height : layoutHeight;
    const offsetTop = viewport ? viewport.offsetTop : 0;
    const bottomInset = Math.max(0, layoutHeight - offsetTop - height);
    const editor = activeEditor();
    const keyboard = !!editor && (layoutHeight - height > 120 || bottomInset > 120);
    return { viewport, layoutHeight, height, offsetTop, bottomInset, keyboard, editor };
  }

  function scrollByInstant(top) {
    // `auto` follows the page's CSS smooth-scroll setting. Keyboard correction
    // must not start another animation while the browser is already scrolling.
    const previous = root.style.scrollBehavior;
    root.style.scrollBehavior = 'auto';
    try {
      window.scrollBy({ top, left: 0, behavior: 'auto' });
    } catch (e) {
      window.scrollBy(0, top);
    } finally {
      root.style.scrollBehavior = previous;
    }
  }

  function ensureEditorVisible(state) {
    const editor = state.editor;
    if (!editor || !editor.isConnected) return;
    // The assistant floating panel is positioned by index.html from the same
    // visualViewport metrics. Other fixed/inline editors retain Smart Input behavior.
    if (editor.id === 'ai-assistant-input' || editor.id !== 'smart-text') return;
    const editorRect = editor.getBoundingClientRect();
    const shell = editor.closest('.smart-input-shell, .smart-input-wrap');
    // Keep the whole input surface reachable, including its action buttons.
    // A static home card can extend below the editor even when the editor
    // itself is already inside the visible viewport.
    const rect = shell ? shell.getBoundingClientRect() : editorRect;
    const topbar = document.querySelector('.mobile-topbar');
    const nav = document.querySelector('.bottom-nav');
    const topbarVisible = topbar && getComputedStyle(topbar).display !== 'none';
    const navVisible = nav && getComputedStyle(nav).display !== 'none' && !state.keyboard;
    const topReserve = (topbarVisible ? topbar.getBoundingClientRect().height : 0) + 8;
    const bottomReserve = state.keyboard ? 16 : (navVisible ? nav.getBoundingClientRect().height + 24 : 16);
    const visibleTop = state.offsetTop + topReserve;
    const visibleBottom = state.offsetTop + state.height - bottomReserve;
    let delta = 0;
    if (rect.bottom > visibleBottom) delta = rect.bottom - visibleBottom + 12;
    else if (editorRect.top < visibleTop) delta = editorRect.top - visibleTop - 12;
    if (delta) scrollByInstant(delta);
  }

  function sync() {
    frame = 0;
    const state = metrics();
    root.style.setProperty('--vv-bottom-inset', `${state.bottomInset}px`);
    root.style.setProperty('--vv-top-inset', `${state.offsetTop}px`);
    const nav = document.querySelector('.bottom-nav');
    const navHeight = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().height : 0;
    const dock = document.querySelector('#smart-card');
    const dockStyle = dock ? getComputedStyle(dock) : null;
    const floatingDock = !!(dock && dockStyle.display !== 'none' && dockStyle.position === 'fixed');
    const dockHeight = floatingDock ? dock.getBoundingClientRect().height : 0;
    root.style.setProperty('--smart-dock-height', `${dockHeight}px`);
    const reserve = state.bottomInset + (state.keyboard
      ? (floatingDock ? dockHeight + 24 : 24)
      : navHeight + (floatingDock ? dockHeight + 32 : 32));
    root.style.setProperty('--focus-bottom-reserve', `${reserve}px`);
    const changed = keyboardOpen !== state.keyboard;
    keyboardOpen = state.keyboard;
    root.classList.toggle('keyboard-open', keyboardOpen);
    if (state.editor && (changed || keyboardOpen)) ensureEditorVisible(state);
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(sync);
  }

  document.addEventListener('focusin', (event) => {
    if (event.target && (event.target.id === 'smart-text' || event.target.id === 'ai-assistant-input')) schedule();
  });
  document.addEventListener('focusout', (event) => {
    if (event.target && (event.target.id === 'smart-text' || event.target.id === 'ai-assistant-input')) schedule();
  });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('scroll', schedule, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', schedule);
    window.visualViewport.addEventListener('scroll', schedule);
  }

  window.MyWalletViewport = { refresh: schedule, metrics };
  schedule();
})();
