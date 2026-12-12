/* Static showcase only: no requests, storage or order submission. */
(() => {
  'use strict';
  const buttons = document.querySelectorAll('[data-category]');
  const cards = document.querySelectorAll('[data-product-category]');
  function filter(value, updateUrl) {
    const category = ['light', 'drinkware'].includes(value) ? value : 'all';
    let count = 0;
    cards.forEach(card => {
      const visible = category === 'all' || card.dataset.productCategory === category;
      card.hidden = !visible;
      if (visible) count++;
    });
    buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.category === category)));
    const status = document.getElementById('catalog-count');
    if (status) status.textContent = `Показано: ${count} з ${cards.length}`;
    if (updateUrl) {
      const url = new URL(location.href);
      if (category === 'all') url.searchParams.delete('category');
      else url.searchParams.set('category', category);
      history.replaceState(null, '', url);
    }
  }
  if (buttons.length) {
    filter(new URLSearchParams(location.search).get('category'), false);
    buttons.forEach(button => button.addEventListener('click', () => filter(button.dataset.category, true)));
  }
  document.querySelectorAll('[data-preview-form]').forEach(form => {
    const phone = form.querySelector('[name=phone]');
    const qty = form.querySelector('[name=qty]');
    const status = form.querySelector('[role=status]');
    phone.addEventListener('input', () => phone.setCustomValidity(''));
    if (qty) {
      const total = form.querySelector('[data-total]');
      const update = () => {
        if (qty.validity.valid) total.textContent = `${Number(form.dataset.price) * Number(qty.value)} грн`;
      };
      qty.addEventListener('input', update);
      qty.addEventListener('change', update);
    }
    form.addEventListener('submit', event => {
      event.preventDefault();
      const digits = phone.value.replace(/\D/g, '');
      const normalized = digits.length === 10 && digits.startsWith('0') ? `38${digits}` : digits;
      if (!/^380\d{9}$/.test(normalized)) {
        phone.setCustomValidity('Введіть український номер: +380 і 9 цифр або 0 і 9 цифр.');
        phone.reportValidity();
        return;
      }
      if (!form.reportValidity()) return;
      status.textContent = 'Це демонстрація. Дані не надсилаються, покупка не оформлюється.';
    });
    form.querySelector('button[type=submit]').disabled = false;
  });
})();
