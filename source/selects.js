/* MyWallet — progressive custom select presentation.
   The native select remains the value owner, focus target, and keyboard fallback. */
(() => {
  'use strict';

  let activeSelect = null;
  let activePopup = null;
  let activeIndex = -1;
  let popupSequence = 0;

  const root = document.documentElement;
  const touchQuery = window.matchMedia ? window.matchMedia('(pointer: coarse), (hover: none)') : null;
  function syncTouchMode() {
    const touch = !!((touchQuery && touchQuery.matches) || (navigator.maxTouchPoints || 0) > 0 || ('ontouchstart' in window));
    root.classList.toggle('touch-input', touch);
  }
  syncTouchMode();
  if (touchQuery) {
    if (typeof touchQuery.addEventListener === 'function') touchQuery.addEventListener('change', syncTouchMode);
    else if (typeof touchQuery.addListener === 'function') touchQuery.addListener(syncTouchMode);
  }
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.pointerType === 'pen') root.classList.add('touch-input');
  }, true);

  const optionElements = (select) => [...select.options].map((option, index) => ({
    option,
    index,
    disabled: option.disabled || (option.parentElement && option.parentElement.tagName === 'OPTGROUP' && option.parentElement.disabled)
  }));

  function selectedLabel(select) {
    const option = select.options[select.selectedIndex] || select.options[0];
    return option ? option.textContent.trim() : '';
  }

  function syncSelect(select) {
    const control = select.closest('.select-control');
    if (!control) return;
    const label = control.querySelector('.select-control-label');
    const nextLabel = selectedLabel(select);
    if (label && label.textContent !== nextLabel) label.textContent = nextLabel;
    control.classList.toggle('is-disabled', select.disabled);
    if (activeSelect !== select) select.setAttribute('aria-expanded', 'false');
  }

  function closePopup(restoreFocus = false) {
    const select = activeSelect;
    const popup = activePopup;
    activeSelect = null;
    activePopup = null;
    activeIndex = -1;
    if (popup) popup.remove();
    if (select && select.isConnected) {
      select.setAttribute('aria-expanded', 'false');
      select.removeAttribute('aria-controls');
      select.removeAttribute('aria-activedescendant');
      const control = select.closest('.select-control');
      if (control) control.classList.remove('is-open');
      if (restoreFocus) {
        try { select.focus({ preventScroll: true }); } catch (e) { select.focus(); }
      }
    }
  }

  function positionPopup(select, popup) {
    const rect = select.getBoundingClientRect();
    const viewport = window.visualViewport;
    // Fixed elements use layout-viewport coordinates. VisualViewport describes
    // the part actually visible when an on-screen keyboard is open.
    const visibleLeft = viewport ? viewport.offsetLeft : 0;
    const visibleTop = viewport ? viewport.offsetTop : 0;
    const visibleWidth = viewport ? viewport.width : window.innerWidth;
    const visibleHeight = viewport ? viewport.height : window.innerHeight;
    const visibleRight = visibleLeft + visibleWidth;
    const visibleBottom = visibleTop + visibleHeight;
    const margin = 8;
    const gap = 6;
    const availableWidth = Math.max(140, visibleWidth - margin * 2);
    const width = Math.max(140, Math.min(Math.max(rect.width, 180), availableWidth));
    const left = Math.max(visibleLeft + margin, Math.min(rect.left, visibleRight - width - margin));
    const belowTop = rect.bottom + gap;
    const aboveBottom = rect.top - gap;
    const belowSpace = Math.max(0, visibleBottom - margin - belowTop);
    const aboveSpace = Math.max(0, aboveBottom - visibleTop - margin);

    // Measure the natural list first. A long category list must not become a
    // full-screen overlay: doing so makes an outside tap select an option.
    popup.style.width = `${width}px`;
    popup.style.left = `${left}px`;
    popup.style.maxHeight = `${Math.max(48, visibleHeight - margin * 2)}px`;
    popup.style.visibility = 'hidden';
    const naturalHeight = popup.offsetHeight;
    const openBelow = naturalHeight <= belowSpace || belowSpace >= aboveSpace;
    const available = openBelow ? belowSpace : aboveSpace;
    const maxHeight = Math.max(48, Math.min(naturalHeight, available, visibleHeight - margin * 2));
    popup.style.maxHeight = `${maxHeight}px`;
    const height = Math.min(popup.offsetHeight, maxHeight);
    let top = openBelow ? belowTop : aboveBottom - height;
    top = Math.max(visibleTop + margin, Math.min(top, visibleBottom - height - margin));
    popup.style.top = `${top}px`;
    popup.style.visibility = 'visible';
  }

  function setActive(index) {
    if (!activePopup || !activeSelect) return;
    const items = [...activePopup.querySelectorAll('[role="option"]')];
    if (!items.length) return;
    const item = items[index];
    if (!item || item.getAttribute('aria-disabled') === 'true') return;
    activeIndex = index;
    items.forEach((element, elementIndex) => element.classList.toggle('is-active', elementIndex === index));
    const option = items[index];
    activeSelect.setAttribute('aria-activedescendant', option.id);
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < activePopup.scrollTop) activePopup.scrollTop = top;
    else if (bottom > activePopup.scrollTop + activePopup.clientHeight) activePopup.scrollTop = bottom - activePopup.clientHeight;
  }

  function moveActive(direction) {
    if (!activePopup || !activeSelect) return;
    const items = [...activePopup.querySelectorAll('[role="option"]')];
    if (!items.length) return;
    let index = activeIndex;
    for (let step = 0; step < items.length; step += 1) {
      index = (index + direction + items.length) % items.length;
      if (items[index].getAttribute('aria-disabled') !== 'true') {
        setActive(index);
        return;
      }
    }
  }

  function chooseOption(index) {
    if (!activeSelect) return;
    const select = activeSelect;
    const items = optionElements(select);
    const item = items[index];
    if (!item || item.disabled) return;
    const id = select.id;
    closePopup();
    select.selectedIndex = item.index;
    syncSelect(select);
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    const current = select.isConnected ? select : (id ? document.getElementById(id) : null);
    if (current && current.tagName === 'SELECT') {
      try { current.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  function optionNode(item, popupId) {
    const element = document.createElement('div');
    element.className = 'select-option';
    element.id = `${popupId}-option-${item.index}`;
    element.setAttribute('role', 'option');
    element.setAttribute('aria-selected', item.option.selected ? 'true' : 'false');
    element.setAttribute('tabindex', '-1');
    if (item.disabled) {
      element.classList.add('is-disabled');
      element.setAttribute('aria-disabled', 'true');
    }
    const check = document.createElement('span');
    check.className = 'select-option-check';
    check.setAttribute('aria-hidden', 'true');
    check.textContent = '✓';
    const label = document.createElement('span');
    label.className = 'select-option-label';
    label.textContent = item.option.textContent.trim();
    element.append(check, label);
    element.addEventListener('mousedown', (event) => event.preventDefault());
    element.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      chooseOption(item.index);
    });
    return element;
  }

  function buildPopup(select) {
    const popup = document.createElement('div');
    popup.className = 'select-popup';
    popup.id = `mywallet-select-popup-${++popupSequence}`;
    popup.setAttribute('role', 'listbox');
    const label = select.getAttribute('aria-label') || (select.labels && select.labels[0] ? select.labels[0].textContent.trim() : 'Pilih opsi');
    popup.setAttribute('aria-label', label);
    let group = null;
    let groupName = '';
    optionElements(select).forEach((item) => {
      const parent = item.option.parentElement;
      const nextGroupName = parent && parent.tagName === 'OPTGROUP' ? parent.label : '';
      if (nextGroupName !== groupName) {
        group = null;
        groupName = nextGroupName;
        if (groupName) {
          group = document.createElement('div');
          group.className = 'select-option-group';
          group.setAttribute('role', 'group');
          group.setAttribute('aria-label', groupName);
          const heading = document.createElement('div');
          heading.className = 'select-option-group-label';
          heading.setAttribute('aria-hidden', 'true');
          heading.textContent = groupName;
          group.appendChild(heading);
          popup.appendChild(group);
        }
      }
      (group || popup).appendChild(optionNode(item, popup.id));
    });
    return popup;
  }

  function openPopup(select) {
    if (select.disabled || !select.options.length) return;
    closePopup();
    const popup = buildPopup(select);
    activeSelect = select;
    activePopup = popup;
    document.body.appendChild(popup);
    select.setAttribute('aria-expanded', 'true');
    select.setAttribute('aria-controls', popup.id);
    const control = select.closest('.select-control');
    if (control) control.classList.add('is-open');
    const items = [...popup.querySelectorAll('[role="option"]')];
    const selected = items.findIndex((item) => item.getAttribute('aria-selected') === 'true' && item.getAttribute('aria-disabled') !== 'true');
    const firstEnabled = items.findIndex((item) => item.getAttribute('aria-disabled') !== 'true');
    setActive(selected >= 0 ? selected : firstEnabled);
    positionPopup(select, popup);
  }

  function togglePopup(select) {
    if (activeSelect === select) closePopup(true);
    else openPopup(select);
  }

  function bindSelect(select) {
    const control = select.closest('.select-control');
    const trigger = control || select;
    // Open on click, after the browser has determined the original tap target.
    // Opening on pointerdown can make the compatibility click choose an option
    // underneath the user's finger on touch devices.
    trigger.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (select.disabled) return;
      if (event.detail === 0 && activeSelect === select && activePopup) return;
      try { select.focus({ preventScroll: true }); } catch (e) { select.focus(); }
      togglePopup(select);
    });
    select.addEventListener('input', () => syncSelect(select));
    select.addEventListener('change', () => syncSelect(select));
    select.addEventListener('keydown', (event) => {
      const open = activeSelect === select && activePopup;
      if (open) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          event.stopPropagation();
          moveActive(event.key === 'ArrowDown' ? 1 : -1);
          return;
        }
        if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault();
          event.stopPropagation();
          const items = [...activePopup.querySelectorAll('[role="option"]')];
          const index = event.key === 'Home' ? items.findIndex((item) => item.getAttribute('aria-disabled') !== 'true') : items.map((item) => item.getAttribute('aria-disabled') !== 'true').lastIndexOf(true);
          if (index >= 0) setActive(index);
          return;
        }
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          chooseOption(activeIndex);
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closePopup(true);
          return;
        }
        if (event.key === 'Tab') closePopup();
        return;
      }
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        openPopup(select);
      }
      // Arrow keys deliberately retain the native select behavior when closed.
    });
  }

  function enhance(root = document) {
    if (activeSelect && !activeSelect.isConnected) closePopup();
    const selects = [];
    if (root && root.matches && root.matches('select')) selects.push(root);
    if (root && root.querySelectorAll) selects.push(...root.querySelectorAll('select'));
    selects.forEach((select) => {
      if (select.closest('.select-control') || select.dataset.selectEnhanced === 'true') {
        syncSelect(select);
        return;
      }
      const wrap = select.parentElement;
      const leadingIcon = wrap
        ? Array.from(wrap.children).find((child) => child.classList && child.classList.contains('ic'))
        : null;
      const control = document.createElement('span');
      control.className = 'select-control';
      select.parentNode.insertBefore(control, select);
      control.appendChild(select);
      const face = document.createElement('span');
      face.className = 'select-control-face';
      face.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'select-control-label';
      label.textContent = selectedLabel(select);
      const chevron = document.createElement('span');
      chevron.className = 'select-control-chevron';
      // Keep the leading icon inside the visible control. An absolutely
      // positioned sibling can escape the field when themes or zoom change.
      if (leadingIcon) {
        leadingIcon.classList.add('select-control-icon');
        face.append(leadingIcon);
      }
      face.append(label, chevron);
      control.insertBefore(face, select);
      select.classList.add('select-enhanced');
      select.dataset.selectEnhanced = 'true';
      select.setAttribute('aria-haspopup', 'listbox');
      select.setAttribute('aria-expanded', 'false');
      bindSelect(select);
      syncSelect(select);
    });
  }

  document.addEventListener('pointerdown', (event) => {
    if (!activePopup) return;
    const target = event.target;
    if (activePopup.contains(target) || (activeSelect && activeSelect.contains(target))) return;
    if (activeSelect && activeSelect.closest('.select-control') && activeSelect.closest('.select-control').contains(target)) return;
    closePopup();
  }, true);
  window.addEventListener('resize', () => closePopup());
  if (window.visualViewport) {
    const reposition = () => {
      if (activeSelect && activePopup && activeSelect.isConnected) positionPopup(activeSelect, activePopup);
      else closePopup();
    };
    window.visualViewport.addEventListener('resize', reposition);
    window.visualViewport.addEventListener('scroll', reposition);
  }
  document.addEventListener('scroll', (event) => {
    if (!activePopup || activePopup.contains(event.target)) return;
    // Keep the popup anchored while a sheet or the page scrolls into view.
    // Closing here makes touch and automated taps lose the option mid-click.
    if (activeSelect && activeSelect.isConnected) positionPopup(activeSelect, activePopup);
    else closePopup();
  }, true);

  if (window.MutationObserver) {
    const observer = new MutationObserver(() => enhance(document));
    observer.observe(document.body, { childList: true, subtree: true });
  }
  window.MyWalletSelects = { enhance, close: closePopup };
  enhance(document);
})();
