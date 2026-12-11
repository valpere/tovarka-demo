/* Shared presentation only: the product and form state never change with style. */
(() => {
  'use strict';
  const styles = ['cozy', 'night', 'catalog'];
  const requested = new URLSearchParams(location.search).get('style');
  let current = styles.includes(requested) ? requested : 'cozy';
  document.documentElement.dataset.style = current;

  window.tlfStyleUrl = path => {
    const target = new URL(path, location.href);
    // Keep old plain URLs plain until a style has explicitly been selected.
    if (styles.includes(new URLSearchParams(location.search).get('style'))) {
      target.searchParams.set('style', current);
    }
    return target.href;
  };
  function render() {
    document.querySelectorAll('[data-choose-style]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.chooseStyle === current));
    });
    document.querySelectorAll('[data-style-link]').forEach(link => {
      link.href = window.tlfStyleUrl(link.getAttribute('data-style-link'));
    });
    const color = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }
  document.addEventListener('DOMContentLoaded', () => {
    render();
    document.querySelectorAll('[data-choose-style]').forEach(button => {
      button.addEventListener('click', () => {
        const next = button.dataset.chooseStyle;
        if (!styles.includes(next)) return;
        const url = new URL(location.href);
        url.searchParams.set('style', next);
        // If the URL cannot be updated, leave the selection unchanged.
        history.replaceState(null, '', url);
        current = next;
        document.documentElement.dataset.style = current;
        render();
      });
    });
  });
})();
