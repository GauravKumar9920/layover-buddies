/* Detour shared conversion and guide-page behaviour.
   Primary submissions go to submit-marketing-lead; FormSubmit remains a
   temporary delivery fallback until the new endpoint has been observed in production. */
(function () {
  'use strict';

  var FALLBACK_ENDPOINT = 'https://formsubmit.co/ajax/admin@detourtrips.com';
  var endpointMeta = document.querySelector('meta[name="detour-lead-endpoint"]');
  var primaryEndpoint = endpointMeta ? endpointMeta.getAttribute('content') : '';
  var modalOpeners = {};

  function track(eventName, parameters) {
    if (window.DetourAnalytics && typeof window.DetourAnalytics.track === 'function') {
      window.DetourAnalytics.track(eventName, parameters || {});
    }
  }

  function modalTabStops(modal) {
    return Array.from(modal.querySelectorAll('button,[href],input,select,textarea,[tabindex]')).filter(function (element) {
      return !element.matches(':disabled') && element.tabIndex >= 0 && element.getClientRects().length;
    });
  }

  function openModal(id, opener) {
    var modal = document.getElementById(id);
    if (!modal) return;
    if (!modal.classList.contains('open')) modalOpeners[id] = opener || document.activeElement;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    var focusable = modalTabStops(modal);
    if (focusable.length) focusable[0].focus();
  }

  function closeModal(id, returnFocus) {
    var modal = document.getElementById(id);
    if (!modal) return;
    var wasOpen = modal.classList.contains('open');
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    var opener = modalOpeners[id];
    delete modalOpeners[id];
    if (!wasOpen || returnFocus === false) return;
    if (opener && opener.isConnected && opener.getClientRects().length && opener !== document.body) opener.focus();
    else document.querySelector('[data-site-inquiry]')?.focus();
  }

  document.querySelectorAll('.btn-trigger-booking').forEach(function (button) {
    button.addEventListener('click', function (event) {
      // Shared navigation links fall through to the homepage on pages without
      // a desktop request modal; phone requests use the mobile planner.
      if (!document.getElementById('booking-modal')) return;
      event.preventDefault();
      prefillShortlist();
      var opener = modalOpeners['route-modal'] || button;
      closeModal('route-modal', false);
      openModal('booking-modal', opener);
      track('booking_form_open', { form_type: 'detour', page_path: location.pathname });
    });
  });
  document.querySelectorAll('[data-open-modal]').forEach(function (button) {
    button.addEventListener('click', function (event) {
      event.preventDefault();
      openModal(button.dataset.openModal, button);
    });
  });
  function prefillShortlist() {
    var into = document.getElementById('bf-into');
    var names = window.DetourPlan && window.DetourPlan.places();
    if (into && !into.value && names && names.length) into.value = 'Places I would like to see: ' + names.join(', ') + '.';
  }
  document.querySelectorAll('.modal-close').forEach(function (button) {
    button.addEventListener('click', function () {
      var modal = button.closest('.modal-overlay');
      if (modal) closeModal(modal.id);
    });
  });
  document.querySelectorAll('.modal-overlay').forEach(function (modal) {
    modal.addEventListener('click', function (event) { if (event.target === modal) closeModal(modal.id); });
  });
  addEventListener('keydown', function (event) {
    var modal = document.querySelector('.modal-overlay.open');
    if (!modal) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal(modal.id);
    }
    if (event.key === 'Tab') {
      var focusable = modalTabStops(modal);
      var boundary = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
      if (!modal.contains(document.activeElement) || document.activeElement === boundary) {
        event.preventDefault();
        var next = event.shiftKey ? focusable[focusable.length - 1] : focusable[0];
        if (next) next.focus();
      }
    }
  });

  // Place field notes link to /?place=<slug>#board and the layover checker to
  // /?arrive=…&depart=…#board, so a desktop request starts with those details.
  // Mobile handles the same links in mobile.js (shortlist and planner fields).
  (function prefillRequest() {
    var into = document.getElementById('bf-into');
    if (!into || typeof URLSearchParams !== 'function') return;
    if (matchMedia('(max-width: 767px)').matches) return;
    var params = new URLSearchParams(location.search);
    var opened = ['#board', '#booking'].includes(location.hash);
    prefillShortlist();
    var shell = document.querySelector('[data-mw-places]');
    var slug = params.get('place');
    var match = slug && shell ? JSON.parse(shell.getAttribute('data-mw-places')).filter(function (place) { return place.slug === slug; })[0] : null;
    if (match) {
      if (!into.value) into.value = 'I would like to see ' + match.name + '.';
      opened = true;
    }
    var pattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    [['arrive', 'bf-arrive'], ['depart', 'bf-depart']].forEach(function (pair) {
      var parts = pattern.exec(params.get(pair[0]) || '');
      var field = document.getElementById(pair[1]);
      if (!parts || !field || field.value || !months[Number(parts[2]) - 1]) return;
      field.value = Number(parts[3]) + ' ' + months[Number(parts[2]) - 1] + ' ' + parts[1] + ', ' + parts[4] + ':' + parts[5];
      opened = true;
    });
    if (!opened) return;
    openModal('booking-modal');
    track('booking_form_open', { form_type: 'detour', page_path: location.pathname });
  })();

  // Signed in: start the desktop request form with the account's name and email.
  (function prefillAccount() {
    var account = typeof window !== 'undefined' && window.DetourAccount;
    if (!account || !account.signedIn()) return;
    var user = account.user();
    [['bf-name', user.name], ['bf-email', user.email]].forEach(function (pair) {
      var field = document.getElementById(pair[0]);
      if (field && pair[1] && !field.value) field.value = pair[1];
    });
  })();

  function attribution(source) {
    if (!source || typeof source !== 'object') return undefined;
    var allowed = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'captured_at', 'landing_page', 'referrer'];
    var result = {};
    allowed.forEach(function (key) {
      if (typeof source[key] === 'string' && source[key]) result[key] = source[key].slice(0, 2048);
    });
    return Object.keys(result).length ? result : undefined;
  }

  function buildPayload(form, requestType) {
    var fields = Object.fromEntries(new FormData(form).entries());
    var payload = {
      requestType: requestType,
      contact: {
        email: String(fields.email || '').trim(),
      },
      landingPage: location.pathname,
      firstAttribution: attribution(window.DetourUTM && window.DetourUTM.first),
      lastAttribution: attribution(window.DetourUTM && window.DetourUTM.last),
      honeypot: String(fields._honey || ''),
    };

    if (requestType === 'detour') {
      payload.contact.name = String(fields.name || '').trim();
      payload.layover = {
        arrival: String(fields.arrival || '').trim(),
        departure: String(fields.departure || '').trim(),
        flightNumbers: String(fields.flights || '').trim(),
        interests: String(fields.interests || '').trim(),
      };
    }
    return payload;
  }

  // AbortSignal.timeout needs Safari 16. Without this fallback every request
  // from iOS 15 throws before it is sent, and both transports report failure.
  async function fetchLead(url, options) {
    var signal;
    var timer;
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      signal = AbortSignal.timeout(20000);
    } else if (typeof AbortController === 'function') {
      var controller = new AbortController();
      signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, 20000);
    }
    try {
      var response = await fetch(url, Object.assign({ signal: signal }, options));
      return { response: response, body: await response.json().catch(function () { return null; }) };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  async function submitPrimary(payload) {
    if (!primaryEndpoint) {
      var missingEndpoint = new Error('primary endpoint is not configured');
      missingEndpoint.fallbackEligible = true;
      throw missingEndpoint;
    }
    var headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
    // Signed in on the website: send the access token so the request is linked to the account.
    var token = typeof window !== 'undefined' && window.DetourAccount && window.DetourAccount.signedIn() ? await window.DetourAccount.accessToken().catch(function () { return null; }) : null;
    if (token) headers.Authorization = 'Bearer ' + token;
    var result;
    try {
      result = await fetchLead(primaryEndpoint, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
      });
    } catch (networkError) {
      networkError.fallbackEligible = true;
      throw networkError;
    }
    var response = result.response;
    var responseBody = result.body;
    if (response.status === 202) return { accepted: true, synthetic: true };
    if (response.status >= 500) {
      var serverError = new Error('primary service unavailable');
      serverError.fallbackEligible = true;
      throw serverError;
    }
    if (!response.ok) {
      var requestError = new Error('primary submission rejected');
      requestError.fallbackEligible = false;
      throw requestError;
    }
    if (!responseBody || !responseBody.data || !responseBody.data.leadId || responseBody.error) {
      var contractError = new Error('primary submission returned an invalid response');
      contractError.fallbackEligible = false;
      throw contractError;
    }
    return { accepted: true, synthetic: false, leadId: responseBody.data.leadId };
  }

  async function submitFallback(form, requestType) {
    var fields = Object.fromEntries(new FormData(form).entries());
    fields._subject = requestType === 'detour' ? 'Detour request (temporary fallback)' : 'Cheat sheet request (temporary fallback)';
    fields._template = 'table';
    var result = await fetchLead(FALLBACK_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(fields),
    });
    var body = result.body;
    if (!result.response.ok || !body || (body.success !== true && body.success !== 'true')) throw new Error('fallback submission failed');
    return { accepted: true, fallback: true };
  }

  async function submitLead(form, requestType) {
    var payload = buildPayload(form, requestType);
    try {
      var result = await submitPrimary(payload);
      if (!result.synthetic) {
        track('generate_lead', { request_type: requestType, form_type: requestType, page_path: location.pathname });
      }
      return result;
    } catch (primaryError) {
      if (primaryError && primaryError.fallbackEligible === false) throw primaryError;
      return submitFallback(form, requestType);
    }
  }

  // One transport contract for the independent mobile planner and existing forms.
  window.DetourLeads = Object.freeze({ submit: submitLead });

  var bookingForm = document.getElementById('booking-form');
  if (bookingForm) enableRequestReview(bookingForm);

  function enableRequestReview(form) {
    var button = form.querySelector('#booking-submit');
    var review = document.createElement('section');
    review.className = 'booking-review';
    review.hidden = true;
    review.innerHTML = '<h3 tabindex="-1">Review your request</h3><dl></dl><p>Your hosts will reply by email, usually within a day, to confirm what fits and agree on costs.</p><button type="button">Edit details</button>';
    button.before(review);
    var edit = review.querySelector('button');
    var fields = Array.from(form.children).filter(function (node) {
      return node.matches('.form-group, .form-row');
    });
    var failure = document.getElementById('booking-error');
    var sending = false;

    function showDetails() {
      fields.forEach(function (node) { node.hidden = false; });
      review.hidden = true;
      button.textContent = 'Review my request';
      if (failure) failure.classList.remove('show');
    }
    edit.addEventListener('click', function () {
      showDetails();
      form.elements.name.focus();
    });
    showDetails();
    // Rebuild the review if another opener prefilled different route details.
    document.querySelectorAll('.btn-trigger-booking').forEach(function (opener) {
      opener.addEventListener('click', function () { if (!sending) showDetails(); });
    });

    form.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (sending || !form.reportValidity()) return;
      if (review.hidden) {
        var list = review.querySelector('dl');
        list.replaceChildren();
        var labels = {name: 'Name', email: 'Email', arrival: 'Arriving at BOM · IST', departure: 'Departing from BOM · IST', flights: 'Flight numbers', interests: 'Your preferences'};
        Object.entries(labels).forEach(function (entry) {
          var value = form.elements[entry[0]].value.trim();
          if (!value) return;
          var term = document.createElement('dt');
          var description = document.createElement('dd');
          term.textContent = entry[1];
          description.textContent = value;
          list.append(term, description);
        });
        fields.forEach(function (node) { node.hidden = true; });
        review.hidden = false;
        button.textContent = 'Send my request';
        review.querySelector('h3').focus();
        return;
      }

      sending = true;
      button.disabled = edit.disabled = true;
      form.setAttribute('aria-busy', 'true');
      if (failure) failure.classList.remove('show');
      try {
        await submitLead(form, 'detour');
        form.style.display = 'none';
        var success = document.getElementById('booking-success');
        if (success) success.classList.add('show');
      } catch (error) {
        if (failure) failure.classList.add('show');
      } finally {
        sending = false;
        button.disabled = edit.disabled = false;
        form.removeAttribute('aria-busy');
      }
    });
  }

  var captureForm = document.getElementById('capture-form');
  if (captureForm) captureForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!captureForm.reportValidity()) return;
    try {
      await submitLead(captureForm, 'cheat_sheet');
      captureForm.style.display = 'none';
      var done = document.getElementById('capture-done');
      if (done) done.style.display = 'inline';
    } catch (error) {
      var status = captureForm.querySelector('[data-form-error]');
      if (!status) {
        status = document.createElement('span');
        status.setAttribute('data-form-error', '');
        status.setAttribute('role', 'alert');
        captureForm.appendChild(status);
      }
      status.textContent = 'That did not send. Please try again or email admin@detourtrips.com.';
    }
  });

  // Shared guide-only behaviour. The homepage retains its richer route and menu interactions.
  if (document.querySelector('.guide-hero')) {
    var nav = document.getElementById('nav');
    if (nav) addEventListener('scroll', function () { nav.classList.toggle('scrolled', scrollY > 20); }, { passive: true });

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('in'); observer.unobserve(entry.target); }
      });
    }, { threshold: 0.12 });
    document.querySelectorAll('.reveal').forEach(function (element, index) {
      element.style.transitionDelay = ((index % 4) * 60) + 'ms';
      observer.observe(element);
    });

    var root = document.documentElement;
    var themeButton = document.getElementById('theme-toggle');
    if (themeButton) themeButton.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('detour-theme', next); } catch (error) {}
    });
  }

  if (!document.querySelector('.mw-shell') && !document.getElementById('route-rail')) {
    var seen = {};
    var headings = [];
    document.querySelectorAll('.guide-body h2, main h2, [data-secnav] h2').forEach(function (heading) {
      var section = heading.closest('section[id]');
      var id = heading.id || (section && section.id);
      if (!id || !/^[A-Za-z][A-Za-z0-9_.:-]*$/.test(id)) {
        id = (heading.textContent || 'section').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s-]/g, '').trim().replace(/[\s-]+/g, '-') || 'section';
        if (!/^[A-Za-z]/.test(id)) id = 'section-' + id;
        heading.id = id;
      }
      if (seen[id]) return;
      seen[id] = true;
      headings.push({ id: id, element: document.getElementById(id) || heading, label: (heading.textContent || '').trim() });
    });
    if (headings.length > 1) {
      var fab = document.createElement('button');
      fab.className = 'secnav-fab';
      fab.setAttribute('aria-expanded', 'false');
      fab.textContent = 'Jump to';
      var panel = document.createElement('div');
      panel.className = 'secnav-panel';
      panel.setAttribute('aria-hidden', 'true');
      var panelTitle = document.createElement('div');
      panelTitle.className = 'secnav-title';
      panelTitle.textContent = 'On this page';
      panel.appendChild(panelTitle);
      headings.forEach(function (heading) {
        var link = document.createElement('a');
        link.className = 'secnav-link';
        link.href = '#' + encodeURIComponent(heading.id);
        link.textContent = heading.label;
        panel.appendChild(link);
      });
      document.body.appendChild(panel);
      document.body.appendChild(fab);
      fab.addEventListener('click', function () {
        var open = !panel.classList.contains('open');
        panel.classList.toggle('open', open);
        fab.classList.toggle('open', open);
        fab.setAttribute('aria-expanded', String(open));
        panel.setAttribute('aria-hidden', String(!open));
      });
      panel.querySelectorAll('a').forEach(function (link) { link.addEventListener('click', function () { panel.classList.remove('open'); }); });
      var toggleFab = function () { fab.classList.toggle('show', scrollY > 320); };
      addEventListener('scroll', toggleFab, { passive: true });
      toggleFab();
    }
  }
})();
