/* One order attempt keeps its payload and event_id until confirmed acceptance. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const money = value => `${value} грн`;
  const storage = {
    get(key) { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } },
    set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
    remove(key) { try { sessionStorage.removeItem(key); } catch { /* Volatile session only. */ } }
  };
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
    const s = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
  };
  const normalizePhone = raw => {
    let digits = raw.replace(/\D/g, '');
    if (digits.length === 10 && digits.startsWith('0')) digits = `38${digits}`;
    return /^380\d{9}$/.test(digits) ? `+${digits}` : null;
  };
  function captureAttribution() {
    const saved = storage.get('tlf_attribution');
    if (saved && typeof saved === 'object') return saved;
    const params = new URLSearchParams(location.search);
    const fields = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'ttclid', 'gclid'];
    const result = Object.fromEntries(fields.map(k => [k, (params.get(k) || '').slice(0, 2048)]));
    const cookie = name => {
      try { return decodeURIComponent(document.cookie.split('; ').find(c => c.startsWith(`${name}=`))?.split('=').slice(1).join('=') || '').slice(0, 2048); }
      catch { return ''; }
    };
    result.fbp = cookie('_fbp'); result.fbc = cookie('_fbc');
    if (!result.fbc && result.fbclid) result.fbc = `fb.1.${Date.now()}.${result.fbclid}`.slice(0, 2048);
    result.landing_url = location.href.slice(0, 2048); result.referrer = document.referrer.slice(0, 2048);
    storage.set('tlf_attribution', result);
    return result;
  }
  function refreshTrackerCookies() {
    for (const [key, name] of [['fbp', '_fbp'], ['fbc', '_fbc']]) {
      try {
        const value = document.cookie.split('; ').find(c => c.startsWith(`${name}=`));
        if (value) attribution[key] = decodeURIComponent(value.slice(name.length + 1)).slice(0, 2048);
      } catch { /* Keep the captured value when a cookie is malformed. */ }
    }
    storage.set('tlf_attribution', attribution);
  }
  function initPixel(id) {
    if (window.tlfPixelBootstrapped || !/^\d{8,20}$/.test(id || '')) return;
    const fbq = window.fbq = window.fbq || function() { fbq.callMethod ? fbq.callMethod.apply(fbq, arguments) : fbq.queue.push(arguments); };
    fbq.queue = fbq.queue || []; fbq.loaded = true; fbq.version = '2.0';
    const script = document.createElement('script'); script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js'; document.head.append(script);
    fbq('init', id); fbq('track', 'PageView'); fbq('track', 'ViewContent');
  }
  function trackLead(payload) {
    const key = `tlf_lead_fired_${payload.event_id}`;
    if (storage.get(key)) return;
    if (window.fbq) {
      window.fbq('track', 'Lead', {value: payload.price_uah, currency: 'UAH'}, {eventID: payload.event_id});
      storage.set(key, true);
    }
  }
  if (document.body.dataset.page === 'thankyou') {
    const order = storage.get('tlf_order');
    fetch('offer.config.json').then(r => { if (!r.ok) throw new Error('config'); return r.json(); }).then(c => {
      document.querySelector('.demo-banner').hidden = !c.demo;
      document.querySelector('.demo-banner').textContent = c.demo_banner || '';
      $('thanks-title').textContent = order?.order_id ? c.thankyou_title : 'Підтвердженої заявки поки немає';
      const template = c.demo ? c.demo_confirmation_text : c.confirmation_text;
      $('thanks-detail').textContent = order?.order_id ? template.replace('{{order_id}}', order.order_id) : 'Поверніться до форми, щоб залишити заявку.';
    }).catch(() => {
      $('thanks-title').textContent = order?.order_id ? 'Заявку отримано' : 'Підтвердженої заявки поки немає';
      $('thanks-detail').textContent = order?.order_id ? order.order_id : 'Поверніться до форми.';
    });
    return; // Never fire Lead from the thank-you page.
  }
  const attribution = captureAttribution();
  const started = performance.now();
  let config, busy = false, checkoutFired = false;
  const pendingKey = 'tlf_pending_order';
  function totalPrice() {
    const variant = config.variants.find(v => v.id === document.querySelector('[name=variant]:checked')?.value);
    const qty = Number($('qty').value);
    const upsells = [...document.querySelectorAll('[name=upsell]:checked')].map(el => el.value);
    const extra = config.upsells.filter(u => upsells.includes(u.id)).reduce((sum, u) => sum + u.price_uah, 0);
    return {variant: variant.id, qty, upsells, price_uah: variant.price_uah * qty + extra};
  }
  function render(c) {
    document.querySelectorAll('[data-text]').forEach(el => { el.textContent = c[el.dataset.text] || ''; });
    document.title = `${c.product_name} — ${c.brand}`;
    $('privacy').textContent = c.preview_only ? 'Використовуйте тестові дані. Ця демонстраційна форма не надсилає введене ім’я й телефон і не приймає оплату.' : c.privacy;
    $('contact').textContent = [c.contact.label, c.contact.phone, c.contact.email].filter(Boolean).join(' · ');
    $('hero-price').textContent = money(c.variants[0].price_uah);
    $('old-price').textContent = money(c.old_price_uah); $('old-price').hidden = !(c.old_price_uah > c.variants[0].price_uah);
    $('hero-image').src = c.images[0].src; $('hero-image').alt = c.images[0].alt;
    if (!c.demo) document.querySelector('.demo-banner').hidden = true;
    for (const feature of c.features) {
      const article = document.createElement('article'), title = document.createElement('h3'), p = document.createElement('p');
      title.textContent = feature.title; p.textContent = feature.text; article.append(title, p); $('features').append(article);
    }
    for (const image of c.images.slice(1)) {
      const img = document.createElement('img'); img.src = image.src; img.alt = image.alt; img.loading = 'lazy'; img.width = 900; img.height = 900; $('gallery').append(img);
    }
    for (const [key, value] of c.specs) {
      const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = key; dd.textContent = value; div.append(dt, dd); $('specs').append(div);
    }
    for (const [index, variant] of c.variants.entries()) {
      const label = document.createElement('label'); label.className = 'variant';
      const input = document.createElement('input'); input.type = 'radio'; input.name = 'variant'; input.value = variant.id; input.checked = index === 0;
      const span = document.createElement('span'), small = document.createElement('small'), price = document.createElement('strong');
      span.textContent = variant.label; small.textContent = variant.detail; span.append(small); price.textContent = money(variant.price_uah);
      label.append(input, span, price); $('variants').append(label);
    }
    for (const upsell of c.upsells) {
      const label = document.createElement('label'); label.className = 'upsell'; const input = document.createElement('input');
      input.type = 'checkbox'; input.name = 'upsell'; input.value = upsell.id;
      label.append(input, document.createTextNode(`${upsell.label} (+${money(upsell.price_uah)})`)); $('upsells').append(label);
    }
    for (const review of c.reviews) {
      const article = document.createElement('article'), p = document.createElement('p'), name = document.createElement('strong');
      p.textContent = review.text; name.textContent = review.name; article.append(p, name); $('reviews').append(article);
    }
    if (c.campaign_ends_at && Number.isFinite(Date.parse(c.campaign_ends_at))) {
      const update = () => {
        const seconds = Math.max(0, Math.floor((Date.parse(c.campaign_ends_at) - Date.now()) / 1000));
        $('campaign').hidden = false;
        $('campaign').textContent = seconds ? `До завершення пропозиції: ${Math.floor(seconds / 3600)} год ${Math.floor(seconds % 3600 / 60)} хв` : 'Термін пропозиції завершився';
      }; update(); setInterval(update, 60000);
    }
    initPixel(c.meta_pixel_id);
    $('submit').disabled = false;
    const pending = storage.get(pendingKey);
    if (pending) {
      $('name').value = pending.customer.name; $('phone').value = pending.customer.phone;
      $('comment').value = pending.customer.comment; $('qty').value = pending.qty;
      document.querySelectorAll('[name=variant]').forEach(el => { el.checked = el.value === pending.variant; });
      document.querySelectorAll('[name=upsell]').forEach(el => { el.checked = pending.upsells.includes(el.value); });
      $('total').textContent = money(pending.price_uah);
      document.querySelectorAll('#order-form input, #order-form textarea').forEach(el => { el.disabled = true; });
      $('form-status').textContent = 'Є непідтверджена заявка. Повторне надсилання перевірить збережені дані, щоб не створити дубль.';
    }
  }
  $('order-form').addEventListener('change', () => { if (config) $('total').textContent = money(totalPrice().price_uah); });
  $('phone').addEventListener('input', event => {
    const raw = event.target.value;
    let digits = raw.replace(/\D/g, '');
    // Keep an unfinished country prefix while typing, rather than inserting a second +380.
    if (!digits) { event.target.value = raw.includes('+') ? '+' : ''; event.target.setCustomValidity(''); return; }
    if ((raw.startsWith('+') || digits.startsWith('3')) && digits.length <= 3 && '380'.startsWith(digits)) {
      event.target.value = `+${digits}`; event.target.setCustomValidity(''); return;
    }
    if (digits.startsWith('380')) digits = digits.slice(3);
    else if (digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length > 9) { event.target.setCustomValidity('У номері має бути рівно 12 цифр: 380 і 9 цифр номера'); return; }
    event.target.value = '+380' + (digits.length ? ` (${digits.slice(0, 2)}` : '') + (digits.length > 2 ? ') ' : '') + digits.slice(2, 5) + (digits.length > 5 ? `-${digits.slice(5, 7)}` : '') + (digits.length > 7 ? `-${digits.slice(7, 9)}` : '');
    event.target.setCustomValidity('');
  });
  $('order-form').addEventListener('focusin', () => {
    if (!checkoutFired && config) { checkoutFired = true; window.fbq?.('track', 'InitiateCheckout'); }
  });
  $('order-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || !config) return;
    let payload = storage.get(pendingKey);
    if (!payload) {
      const phone = normalizePhone($('phone').value);
      if (!phone) { $('phone').setCustomValidity('Введіть повний номер +380 і 9 цифр'); $('phone').reportValidity(); return; }
    if (config.preview_only) { $('form-status').textContent = 'Це демонстрація форми. Заявка не надсилається та оплата не здійснюється.'; return; }
      refreshTrackerCookies();
      payload = {event_id: uuid(), offer_id: config.offer_id, ...totalPrice(), customer: {name: $('name').value.trim(), phone, comment: $('comment').value.trim()}, attribution, antispam: {website: $('contact-check').value, elapsed_ms: Math.round(performance.now() - started)}};
      if (payload.antispam.elapsed_ms < 1500) { $('form-status').textContent = 'Зачекайте мить і повторіть надсилання.'; return; }
      if (!storage.set(pendingKey, payload)) { $('form-status').textContent = 'Дозвольте зберігання даних цієї вкладки для безпечного надсилання заявки.'; return; }
    }
    busy = true; $('submit').disabled = true; $('form-status').textContent = 'Надсилаємо заявку…';
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const response = await fetch(config.endpoint, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload), signal: controller.signal});
      let result;
      try { result = await response.json(); } catch { throw new Error('Сервіс тимчасово недоступний. Повторіть надсилання пізніше.'); }
      if (response.status === 200 && result.ok && !result.order_id) {
        storage.remove(pendingKey); $('contact-check').value = '';
        document.querySelectorAll('#order-form input, #order-form textarea').forEach(el => { el.disabled = false; });
      }
      if (response.status !== 200 || !result.ok || !result.order_id || result.event_id !== payload.event_id) {
        if (response.status === 400) {
          storage.remove(pendingKey);
          document.querySelectorAll('#order-form input, #order-form textarea').forEach(el => { el.disabled = false; });
        }
        const messages = {invalid_phone: 'Перевірте номер телефону.', invalid_payload: 'Перевірте дані та обраний комплект.', bot_detected: 'Зачекайте мить і повторіть надсилання.', rate_limited: 'Забагато заявок. Повторіть пізніше.', storage_unavailable: 'Заявку поки не підтверджено. Повторіть надсилання.', event_conflict: 'Попередня заявка має інші дані. Зверніться до продавця.'};
        throw new Error(messages[result.error] || 'Заявку не підтверджено. Повторіть надсилання пізніше.');
      }
      storage.set('tlf_order', {...result, demo: config.demo}); trackLead(payload); storage.remove(pendingKey);
      location.assign(window.tlfStyleUrl ? window.tlfStyleUrl('thankyou.html') : 'thankyou.html');
    } catch (error) {
      $('form-status').textContent = error.name === 'AbortError' || error instanceof TypeError ? 'Зв’язок перервався. Повторіть надсилання — номер заявки збережено.' : error.message;
    } finally {
      clearTimeout(timer); busy = false; $('submit').disabled = false;
      if (storage.get(pendingKey)) document.querySelectorAll('#order-form input, #order-form textarea').forEach(el => { el.disabled = true; });
    }
  });
  fetch('offer.config.json').then(r => { if (!r.ok) throw new Error('config'); return r.json(); }).then(c => { config = c; render(c); }).catch(() => { $('form-status').textContent = 'Не вдалося завантажити товар. Оновіть сторінку.'; });
})();
