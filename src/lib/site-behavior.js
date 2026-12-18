
export function initializeSite(){
  const controller = new AbortController();
  function listen(target, type, callback, options = {}) { target.addEventListener(type, callback, { ...options, signal: controller.signal }); }
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ============ Portfolio data (demo works — replace with real cases) ============ */
  var works = [
    { id:'game', type:'preview', label:'Превью', title:'Игровой ролик — яркий контраст и крупный заголовок', desc:'Превью для игрового выпуска: крупная типографика, тёплый свет и акцент на динамике кадра.', price:'150 ₽', img:'/works/work-game.svg', w:1200, h:675, size:'lg', alt:'Демонстрационное превью игрового ролика «#Игра»' },
    { id:'motion', type:'edit', label:'Монтаж', title:'Короткий вертикальный ролик для Reels', desc:'Вертикальный формат 9:16: ритмичные склейки, кинетическая типографика и чистый кадр.', price:'200 ₽', img:'/works/work-motion.svg', w:900, h:1200, size:'sm', alt:'Демонстрационный вертикальный ролик MOTION для Reels и Shorts' },
    { id:'level', type:'bundle', label:'Комплект', title:'Видео до 5 минут и обложка к публикации', desc:'Единый стиль видео и превью: тёплая палитра, крупный заголовок и уверенная композиция.', price:'500 ₽', img:'/works/work-level.svg', w:1200, h:675, size:'wide', alt:'Демонстрационный комплект: видео и обложка «Новый уровень»' },
    { id:'travel', type:'preview', label:'Превью', title:'Обложка для тревел-выпуска', desc:'Атмосферная обложка с вечерним небом, дорогой вдаль и крупным вопросом в заголовке.', price:'200 ₽', img:'/works/work-travel.svg', w:1200, h:900, size:'md', alt:'Демонстрационное превью тревел-выпуска «Куда дальше?»' },
    { id:'cut', type:'edit', label:'Монтаж', title:'Динамичная нарезка до 5 минут', desc:'Ритмичный монтаж с таймлайном, акцентными вставками и графикой для удержания внимания.', price:'400 ₽', img:'/works/work-cut.svg', w:1200, h:675, size:'wide', alt:'Демонстрационный пример монтажа «Cut / Play»' },
    { id:'story', type:'bundle', label:'Комплект', title:'Монтаж до 10 минут с превью', desc:'Комплект для большого выпуска: журнальная обложка и монтаж в одном визуальном стиле.', price:'650 ₽', img:'/works/work-story.svg', w:1200, h:960, size:'md', alt:'Демонстрационный комплект «История дня»: видео до 10 минут с превью' }
  ];
  var portfolio = document.querySelector('#portfolio');
  var filterButtons = Array.prototype.slice.call(document.querySelectorAll('.filter'));

  function workCard(work) {
    return '<article class="work work--' + work.size + '" data-type="' + work.type + '" data-id="' + work.id + '" data-reveal>' +
      '<button class="work-media" type="button" aria-label="Открыть увеличенное превью: ' + work.title + '">' +
        '<img src="' + work.img + '" alt="' + work.alt + '" width="' + work.w + '" height="' + work.h + '" loading="lazy" decoding="async">' +
        '<span class="work-zoom" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg></span>' +
      '</button>' +
      '<div class="work-info">' +
        '<div class="work-meta"><span class="work-type">' + work.label + '</span><span class="work-demo">демо</span></div>' +
        '<h3>' + work.title + '</h3>' +
        '<p>' + work.desc + '</p>' +
        '<div class="work-price">' + work.price + '</div>' +
      '</div>' +
    '</article>';
  }
  portfolio.innerHTML = works.map(workCard).join('');

  function workCardEl(id) { return portfolio.querySelector('.work[data-id="' + id + '"]'); }
  function visibleWorks() { return works.filter(function(w){ var el = workCardEl(w.id); return el && !el.hidden; }); }

  /* ============ Filters with aria-pressed + gentle enter animation ============ */
  function applyFilter(filter) {
    filterButtons.forEach(function(btn){
      var active = btn.dataset.filter === filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
    const url = new URL(window.location.href);
    if (filter === 'all') url.searchParams.delete('filter'); else url.searchParams.set('filter', filter);
    window.history.replaceState({}, '', url);
    var shown = 0;
    works.forEach(function(work){
      var el = workCardEl(work.id);
      if (!el) return;
      var match = filter === 'all' || work.type === filter;
      el.hidden = !match;
      if (match) {
        el.classList.add('is-visible');
        if (!reduceMotion && typeof el.animate === 'function') {
          el.animate(
            [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
            { duration: 320, delay: shown * 45, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'backwards' }
          );
        }
        shown++;
      }
    });
  }
  applyFilter(new URL(window.location.href).searchParams.get('filter') || 'all');
  listen(window, 'popstate', function(){ applyFilter(new URL(window.location.href).searchParams.get('filter') || 'all'); });
  filterButtons.forEach(function(btn){
    listen(btn, 'click', function(){ applyFilter(btn.dataset.filter); });
  });

  /* ============ Modal preview ============ */
  var modal = document.querySelector('#work-modal');
  var modalImg = document.querySelector('#modal-img');
  var modalType = document.querySelector('#modal-type');
  var modalTitle = document.querySelector('#modal-title');
  var modalDesc = document.querySelector('#modal-desc');
  var modalPrice = document.querySelector('#modal-price');
  var modalDialog = modal.querySelector('.modal-dialog');
  var modalClose = modal.querySelector('.modal-close');
  var modalPrev = document.querySelector('#modal-prev');
  var modalNext = document.querySelector('#modal-next');
  var lastFocus = null;
  var modalList = [];
  var modalIndex = -1;

  function renderModalWork() {
    var work = modalList[modalIndex];
    if (!work) return;
    modalImg.src = work.img;
    modalImg.alt = work.alt;
    modalImg.width = work.w;
    modalImg.height = work.h;
    modalType.textContent = work.label;
    modalTitle.textContent = work.title;
    modalDesc.textContent = work.desc;
    modalPrice.textContent = work.price;
  }
  function openModal(id, trigger) {
    modalList = visibleWorks();
    modalIndex = modalList.findIndex(function(w){ return w.id === id; });
    if (modalIndex < 0) return;
    renderModalWork();
    lastFocus = trigger || document.activeElement;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    modal.getBoundingClientRect(); // flush styles so the now-visible close button can receive focus
    modalClose.focus();
  }
  function closeModal() {
    if (!modal.classList.contains('is-open')) return;
    modal.classList.remove('is-open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('modal-open');
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }
  function stepModal(delta) {
    if (!modalList.length) return;
    modalIndex = (modalIndex + delta + modalList.length) % modalList.length;
    renderModalWork();
  }
  listen(portfolio, 'click', function(event){
    var btn = event.target.closest('.work-media');
    if (!btn) return;
    var card = btn.closest('.work');
    openModal(card.dataset.id, btn);
  });
  modal.querySelectorAll('[data-modal-close]').forEach(function(el){
    listen(el, 'click', closeModal);
  });
  listen(modalPrev, 'click', function(){ stepModal(-1); });
  listen(modalNext, 'click', function(){ stepModal(1); });
  listen(document, 'keydown', function(event){
    if (!modal.classList.contains('is-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); closeModal(); }
    else if (event.key === 'ArrowLeft') stepModal(-1);
    else if (event.key === 'ArrowRight') stepModal(1);
    else if (event.key === 'Tab') {
      var focusable = Array.prototype.slice.call(modalDialog.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter(function(el){ return !el.disabled && el.offsetParent !== null; });
      if (!focusable.length) return;
      var first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });

  /* ============ Header scroll state ============ */
  var header = document.querySelector('#site-header');
  function onScroll() { header.classList.toggle('is-scrolled', window.scrollY > 8); }
  onScroll();
  listen(window, 'scroll', onScroll, { passive: true });

  /* ============ Mobile menu ============ */
  var burger = document.querySelector('#burger');
  var mobileMenu = document.querySelector('#mobilemenu');
  function menuIsOpen() { return mobileMenu.classList.contains('is-open'); }
  function setMenu(open, returnFocus) {
    mobileMenu.classList.toggle('is-open', open);
    header.classList.toggle('menu-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
    if (returnFocus) burger.focus();
  }
  listen(burger, 'click', function(){ setMenu(!menuIsOpen()); });
  mobileMenu.querySelectorAll('a').forEach(function(link){
    listen(link, 'click', function(){ setMenu(false); });
  });
  listen(document, 'keydown', function(event){
    if (event.key === 'Escape' && menuIsOpen()) setMenu(false, true);
  });
  listen(document, 'pointerdown', function(event){
    if (menuIsOpen() && !mobileMenu.contains(event.target) && !burger.contains(event.target)) setMenu(false);
  });
  listen(window, 'resize', function(){
    if (window.innerWidth > 980 && menuIsOpen()) setMenu(false);
  });

  /* ============ Theme (system preference by default, user choice persisted) ============ */
  var themeBtn = document.querySelector('#theme');
  var metaTheme = document.querySelector('#meta-theme-color');
  function currentTheme() { return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'; }
  function applyTheme(theme) {
    var dark = theme === 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.body.classList.toggle('dark', dark);
    themeBtn.setAttribute('aria-pressed', String(dark));
    if (metaTheme) metaTheme.setAttribute('content', dark ? '#10151D' : '#F2EEE6');
  }
  function saveTheme(theme) {
    try { localStorage.setItem('team-cut-theme', theme); } catch (e) {}
  }
  applyTheme(currentTheme());
  listen(themeBtn, 'click', function(){
    var next = currentTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
  });
  if (window.matchMedia) {
    var schemeQuery = window.matchMedia('(prefers-color-scheme: light)');
    var onSchemeChange = function(event){
      var stored = null;
      try { stored = localStorage.getItem('team-cut-theme'); } catch (e) {}
      if (stored === 'dark' || stored === 'light') return;
      applyTheme(event.matches ? 'light' : 'dark');
    };
    if (typeof schemeQuery.addEventListener === 'function') listen(schemeQuery, 'change', onSchemeChange);
    else if (typeof schemeQuery.addListener === 'function') schemeQuery.addListener(onSchemeChange);
  }
  document.querySelector('#year').textContent = new Date().getFullYear();

  /* ============ Forms: validation, double-submit guard, states, API /api/lead ============ */
  function fieldErrorId(control) {
    if (control.id) return control.id + '-error';
    return 'terms-error';
  }
  function messageFor(control, formType) {
    var v = control.validity;
    if (control.name === 'terms') return 'Нужно согласие с условиями предоплаты и правок.';
    if (control.name === 'name') return v.valueMissing ? 'Укажите имя.' : 'Имя не должно превышать 80 символов.';
    if (control.name === 'contact') return v.valueMissing ? 'Укажите контакт для связи.' : 'Контакт не должен превышать 120 символов.';
    if (control.name === 'service') return 'Выберите услугу из списка.';
    if (control.name === 'description') {
      if (v.valueMissing) return formType === 'support' ? 'Напишите сообщение.' : 'Заполните описание задачи.';
      return 'Описание не должно превышать 2000 символов.';
    }
    if (control.name === 'reference') return 'Введите полный адрес, начинающийся с http:// или https://';
    return 'Проверьте это поле.';
  }
  function validateControl(control, formType) {
    var field = control.closest('.field');
    var errorEl = document.getElementById(fieldErrorId(control));
    var valid = control.checkValidity();
    if (field) field.classList.toggle('has-error', !valid);
    if (valid) {
      control.removeAttribute('aria-invalid');
      if (errorEl) errorEl.textContent = '';
    } else {
      control.setAttribute('aria-invalid', 'true');
      if (errorEl) errorEl.textContent = messageFor(control, formType);
      if (errorEl && !control.getAttribute('aria-describedby')) control.setAttribute('aria-describedby', errorEl.id);
    }
    return valid;
  }
  function formControls(form) {
    return Array.prototype.slice.call(form.querySelectorAll('input:not([type="hidden"]):not([name="hp_website"]), select, textarea'));
  }
  function setStatus(form, text, state) {
    var status = form.querySelector('.status');
    if (!status) return;
    status.textContent = text || '';
    status.classList.toggle('is-success', state === 'success');
    status.classList.toggle('is-error', state === 'error');
  }
  function validateForm(form) {
    var formType = form.dataset.form;
    var firstInvalid = null;
    formControls(form).forEach(function(control){
      var ok = validateControl(control, formType);
      if (!ok && !firstInvalid) firstInvalid = control;
    });
    return firstInvalid;
  }

  document.querySelectorAll('.lead-form').forEach(function(form){
    var formType = form.dataset.form;
    var submitBtn = form.querySelector('[type="submit"]');
    var labelEl = submitBtn.querySelector('.btn-label');
    var idleLabel = labelEl.textContent;

    formControls(form).forEach(function(control){
      var eventName = control.type === 'checkbox' || control.tagName === 'SELECT' ? 'change' : 'input';
      listen(control, eventName, function(){
        if (control.getAttribute('aria-invalid') === 'true') validateControl(control, formType);
      });
      listen(control, 'blur', function(){
        if (control.getAttribute('aria-invalid') === 'true') validateControl(control, formType);
      });
    });

    listen(form, 'submit', async function(event){
      event.preventDefault();
      if (form.dataset.submitting === 'true') return;

      var firstInvalid = validateForm(form);
      if (firstInvalid) {
        firstInvalid.focus();
        setStatus(form, 'Проверьте выделенные поля.', 'error');
        return;
      }

      var payload = Object.fromEntries(new FormData(form));
      payload.terms = form.elements.terms ? Boolean(form.elements.terms.checked) : false;

      form.dataset.submitting = 'true';
      form.classList.add('is-submitting');
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      labelEl.textContent = 'Отправляем…';
      setStatus(form, '', 'pending');

      try {
        var response = await fetch('/api/lead', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        var result = await response.json().catch(function(){ return {}; });
        if (!response.ok) throw new Error(result.error || 'Не удалось отправить. Попробуйте позже.');
        setStatus(form, formType === 'support' ? 'Сообщение отправлено, менеджер ответит в Telegram.' : 'Заявка отправлена, ответим в Telegram.', 'success');
        form.reset();
        formControls(form).forEach(function(control){
          var field = control.closest('.field');
          if (field) field.classList.remove('has-error');
          control.removeAttribute('aria-invalid');
          var errorEl = document.getElementById(fieldErrorId(control));
          if (errorEl) errorEl.textContent = '';
        });
      } catch (err) {
        var message = err && err.message ? err.message : '';
        setStatus(form, message.indexOf('Failed to fetch') !== -1 ? 'Сервис заявок пока не подключён. Напишите нам в Telegram.' : (message || 'Не удалось отправить. Попробуйте позже.'), 'error');
      } finally {
        form.dataset.submitting = 'false';
        form.classList.remove('is-submitting');
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        labelEl.textContent = idleLabel;
      }
    });
  });

  /* ============ Scroll reveal with IntersectionObserver fallback ============ */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  if (typeof IntersectionObserver === 'function' && !reduceMotion) {
    revealEls.forEach(function(el){ el.classList.add('reveal'); });
    var revealObserver = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' });
    revealEls.forEach(function(el){ revealObserver.observe(el); });
  } else {
    revealEls.forEach(function(el){ el.classList.add('is-visible'); });
  }

  return function(){ controller.abort(); if (typeof revealObserver !== 'undefined' && revealObserver) revealObserver.disconnect(); document.body.style.overflow = ''; document.body.classList.remove('modal-open'); };
}
