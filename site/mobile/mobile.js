// =====================================================================
// CLIMAWELL MOBILE AGENTI — PWA ULTRAVELOCE ANTI-TASTIERA
// =====================================================================
(function () {
  'use strict';

  const EURO = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });
  const DRAFT_KEY = 'clw_mobile_draft_v1';

  const State = {
    user: null,
    activeTab: 'clients',
    // Clienti
    clients: [],
    clientsSearch: '',
    clientsFilter: 'ALL', // ALL | ISSUES | FIDO
    clientsLoading: false,
    // Catalogo & Marche
    brands: [],
    catalogItems: [],
    catalogSearch: '',
    catalogBrand: 'ALL',
    catalogOnlyStock: true,
    catalogLoading: false,
    // Pratiche
    docs: [],
    docsLoading: false,
    // Wizard Nuova Offerta / Ordine (3 step)
    orderStep: 1, // 1=Cliente, 2=Articoli, 3=Riepilogo
    docType: 'offer', // offer | order
    selectedCustomer: null,
    orderCustSearch: '',
    orderCustResults: [],
    orderProdSearch: '',
    orderProdBrand: 'ALL',
    orderProdOnlyStock: true,
    orderProdResults: [],
    cart: [], // [{ code, description, brand, um, listPrice, qty, discount, discount2, discount3, maxDiscount, stock }]
    paymentMethod: 'Ri.Ba. 60 gg. f.m.',
    validityDays: 30,
    notes: '',
    submitting: false,
    lastSentDoc: null
  };

  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtEur = v => EURO.format(Number(v) || 0);

  let toastTimer = null;
  function showToast(msg) {
    const el = $('mToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  // ---------------- RILEVAMENTO INTELLIGENTE TASTIERA (iOS & Android) ----------------
  function initKeyboardDetector() {
    let baseHeight = window.innerHeight;

    const updateKb = () => {
      const active = document.activeElement;
      const isField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT');
      let shrunk = false;
      if (window.visualViewport) {
        shrunk = (baseHeight - window.visualViewport.height) > 130;
      }
      document.body.classList.toggle('keyboard-open', Boolean(isField || shrunk));
    };

    document.addEventListener('focusin', updateKb);
    document.addEventListener('focusout', () => setTimeout(updateKb, 120));
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateKb);
    }
    window.addEventListener('orientationchange', () => {
      setTimeout(() => { baseHeight = window.innerHeight; updateKb(); }, 300);
    });
  }

  // ---------------- SESSIONE & RUOLO ----------------
  function getStoredUser() {
    for (const k of ['oa_session_user', 'clw_current_user']) {
      try {
        const raw = localStorage.getItem(k);
        if (raw) {
          const u = JSON.parse(raw);
          if (u && (u.username || u.name || u.role)) return u;
        }
      } catch {}
    }
    return null;
  }

  function isAdminUser(u) {
    if (!u) return false;
    const r = String(u.role || '').toLowerCase();
    return r === 'admin' || r === 'amministrazione' || r === 'capo_area';
  }

  function getUserAgentCode(u) {
    if (!u || isAdminUser(u)) return '';
    return String(u.agentCode || u.agent_code || '').trim();
  }

  // ---------------- BOZZA OFFLINE PERSISTENTE ----------------
  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        docType: State.docType,
        selectedCustomer: State.selectedCustomer,
        cart: State.cart,
        paymentMethod: State.paymentMethod,
        validityDays: State.validityDays,
        notes: State.notes,
        orderStep: State.orderStep
      }));
    } catch {}
    updateCartBadge();
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.docType) State.docType = d.docType;
      if (d.selectedCustomer) State.selectedCustomer = d.selectedCustomer;
      if (Array.isArray(d.cart)) State.cart = d.cart;
      if (d.paymentMethod) State.paymentMethod = d.paymentMethod;
      if (d.validityDays) State.validityDays = Number(d.validityDays) || 30;
      if (typeof d.notes === 'string') State.notes = d.notes;
      if (d.orderStep) State.orderStep = d.orderStep;
    } catch {}
    updateCartBadge();
  }

  function clearDraft() {
    State.selectedCustomer = null;
    State.cart = [];
    State.notes = '';
    State.orderStep = 1;
    State.lastSentDoc = null;
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    updateCartBadge();
  }

  function updateCartBadge() {
    const badge = $('mNavCartBadge');
    if (!badge) return;
    const count = State.cart.reduce((s, it) => s + (Number(it.qty) || 0), 0);
    if (count > 0) {
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function parseDiscVal(raw) {
    const cleaned = String(raw ?? '').trim().replace(',', '.');
    if (!cleaned) return 0;
    const n = parseFloat(cleaned);
    if (!Number.isFinite(n)) return 0;
    return Math.min(99.99, Math.max(0, Math.round(n * 100) / 100));
  }

  function calcEffectiveDiscount(d1, d2, d3) {
    const f = (1 - (Number(d1) || 0) / 100) * (1 - (Number(d2) || 0) / 100) * (1 - (Number(d3) || 0) / 100);
    return Math.round((1 - f) * 10000) / 100;
  }

  function lineNetTotal(it) {
    const q = Number(it.qty ?? it.quantity) || 0;
    const p = Number(it.listPrice ?? it.list_price ?? it.unit_price) || 0;
    const d1 = Number(it.discount ?? it.discount_1) || 0;
    const d2 = Number(it.discount2 ?? it.discount_2) || 0;
    const d3 = Number(it.discount3 ?? it.discount_3) || 0;
    return q * p * (1 - d1 / 100) * (1 - d2 / 100) * (1 - d3 / 100);
  }

  function formatDiscLabel(it) {
    const parts = [
      Number(it.discount ?? it.discount_1) || 0,
      Number(it.discount2 ?? it.discount_2) || 0,
      Number(it.discount3 ?? it.discount_3) || 0
    ].filter(v => v > 0);
    if (!parts.length) return '';
    return `-${parts.join('+')}%`;
  }

  function calcCartTotals() {
    let net = 0;
    for (const it of State.cart) {
      net += lineNetTotal(it);
    }
    const vat = net * 0.22;
    return { net, vat, grand: net + vat };
  }

  // ---------------- HELPER FINANZIARI ----------------
  function getFinBadge(c) {
    const fido = Number(c.credit_limit) || 0;
    const esp = Number(c.total_exposure) || 0;
    const disp = Number(c.available_credit) || 0;
    const hasIns = Boolean(c.has_insoluti);
    const isRed = hasIns || (fido > 0 && disp < 0) || c.financial_status === 'blocked';
    const isWarn = !isRed && ((fido > 0 && disp < fido * 0.15) || c.financial_status === 'warning');

    if (fido === 0 && esp === 0 && !hasIns) {
      return { cls: 'neutral', label: 'Nessun fido', isRed: false, isWarn: false };
    }
    if (isRed) {
      return {
        cls: 'red',
        label: hasIns ? `🔴 Insoluto ${fmtEur(c.insoluti_amount)}` : `🔴 Fuori Fido`,
        isRed: true,
        isWarn: false
      };
    }
    if (isWarn) {
      return { cls: 'warn', label: `🟡 Res. ${fmtEur(disp)}`, isRed: false, isWarn: true };
    }
    return {
      cls: 'ok',
      label: fido > 0 ? `🟢 Spazio ${fmtEur(disp)}` : `🟢 Esp. ${fmtEur(esp)}`,
      isRed: false,
      isWarn: false
    };
  }

  function buildWhatsAppUrl(phone, text) {
    const digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    const full = digits.startsWith('39') || digits.length > 10 ? digits : '39' + digits;
    return `https://wa.me/${full}?text=${encodeURIComponent(text || '')}`;
  }

  // ---------------- CARICAMENTO DATI ULTRARAPIDO ----------------
  async function loadClients(forceRefresh = false) {
    State.clientsLoading = true;
    renderCurrentTab();
    try {
      const ag = getUserAgentCode(State.user);
      const list = await window.ClwData.getMobileCustomers({
        agentCode: ag,
        search: ag ? '' : State.clientsSearch,
        onlyIssues: State.clientsFilter === 'ISSUES',
        limit: ag ? 1000 : 60,
        forceRefresh
      });
      State.clients = Array.isArray(list) ? list : [];
    } catch (e) {
      console.warn('[Mobile] Errore clienti:', e);
    } finally {
      State.clientsLoading = false;
      renderCurrentTab();
    }
  }

  async function loadBrandsOnce() {
    if (State.brands.length > 0) return State.brands;
    if (window.ClwData && typeof window.ClwData.getProductBrands === 'function') {
      try {
        State.brands = await window.ClwData.getProductBrands();
      } catch (e) {
        console.warn('[Mobile] Errore marche:', e);
      }
    }
    return State.brands;
  }

  function renderBrandControlsHtml(selectId, chipAttr, selectedBrand) {
    const sel = selectedBrand || 'ALL';
    const topBrands = [...State.brands].sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 8);
    return `
      <div class="m-brand-row">
        <select id="${selectId}" class="m-brand-select" aria-label="Filtra per marca">
          <option value="ALL" ${sel === 'ALL' ? 'selected' : ''}>🏷️ Tutte le Marche (${State.brands.length})</option>
          ${State.brands.map(b => `<option value="${esc(b.name)}" ${sel === b.name ? 'selected' : ''}>${esc(b.name)} (${b.count})</option>`).join('')}
        </select>
        ${sel !== 'ALL' ? `<button type="button" class="m-clear-btn" data-clear-brand="${selectId}" title="Tutte le marche">✕</button>` : ''}
      </div>
      ${topBrands.length > 0 ? `
        <div class="m-chips" style="padding-top:6px;">
          <button type="button" class="m-chip ${sel === 'ALL' ? 'active' : ''}" ${chipAttr}="ALL">Tutte</button>
          ${topBrands.map(b => `<button type="button" class="m-chip ${sel === b.name ? 'active' : ''}" ${chipAttr}="${esc(b.name)}">${esc(b.name)}</button>`).join('')}
        </div>
      ` : ''}
    `;
  }

  async function searchCatalog(query, onlyStock, brand = State.catalogBrand) {
    State.catalogLoading = true;
    renderCatalogListOnly();
    try {
      const items = await window.ClwData.searchProductsFast({
        query,
        brand,
        onlyInStock: onlyStock,
        limit: 30
      });
      State.catalogItems = items;
    } catch (e) {
      console.warn('[Mobile] Errore catalogo:', e);
    } finally {
      State.catalogLoading = false;
      renderCatalogListOnly();
    }
  }

  async function loadDocs(forceRefresh = false) {
    State.docsLoading = true;
    renderCurrentTab();
    try {
      const allDocs = await window.ClwData.getDocuments({ limit: 60, forceRefresh });
      const ag = getUserAgentCode(State.user);
      State.docs = ag
        ? allDocs.filter(d => String(d.agent_code || '').trim() === ag)
        : allDocs;
    } catch (e) {
      console.warn('[Mobile] Errore pratiche:', e);
    } finally {
      State.docsLoading = false;
      renderCurrentTab();
    }
  }

  // ---------------- NAVIGAZIONE TAB ----------------
  const TAB_TITLES = {
    clients: 'Clienti & Fido',
    order: 'Nuova Offerta / Ordine',
    catalog: 'Catalogo & Marche',
    docs: 'Offerte & Ordini'
  };

  async function switchTab(tab) {
    State.activeTab = tab;
    $('mHeaderTitle').textContent = TAB_TITLES[tab] || 'Climawell Mobile';
    document.querySelectorAll('.m-nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    renderCurrentTab();
    $('mMain').scrollTop = 0;

    if (tab === 'clients' && State.clients.length === 0 && !State.clientsLoading) {
      loadClients(false);
    } else if (tab === 'catalog') {
      if (State.brands.length === 0) {
        await loadBrandsOnce();
        if (State.activeTab === 'catalog') renderCatalogTab();
      }
      if (State.catalogItems.length === 0 && !State.catalogLoading) {
        searchCatalog(State.catalogSearch, State.catalogOnlyStock, State.catalogBrand);
      }
    } else if (tab === 'docs' && State.docs.length === 0 && !State.docsLoading) {
      loadDocs(false);
    } else if (tab === 'order' && State.orderStep === 2) {
      if (State.brands.length === 0) {
        await loadBrandsOnce();
        if (State.activeTab === 'order' && State.orderStep === 2) renderOrderStep2();
      }
      if (State.orderProdResults.length === 0) {
        runOrderProductSearch();
      }
    }
  }

  function renderCurrentTab() {
    if (State.activeTab === 'clients') renderClientsTab();
    else if (State.activeTab === 'order') renderOrderTab();
    else if (State.activeTab === 'catalog') renderCatalogTab();
    else if (State.activeTab === 'docs') renderDocsTab();
  }

  // =====================================================================
  // TAB 1: CLIENTI & FIDO
  // =====================================================================
  let clientSearchTimer = null;

  function renderClientsTab() {
    const main = $('mMain');
    main.innerHTML = `
      <div class="m-sticky-search">
        <div class="m-search-box">
          <span>🔍</span>
          <input id="mClientSearchInput" type="search" inputmode="search" enterkeyhint="search"
                 value="${esc(State.clientsSearch)}"
                 placeholder="Cerca codice, ragione sociale o città...">
          ${State.clientsSearch ? '<button type="button" class="m-clear-btn" id="mClearClientSearch">✕</button>' : ''}
        </div>
        <div class="m-chips">
          <button type="button" class="m-chip ${State.clientsFilter === 'ALL' ? 'active' : ''}" data-cflt="ALL">Tutti</button>
          <button type="button" class="m-chip ${State.clientsFilter === 'ISSUES' ? 'active' : ''}" data-cflt="ISSUES">🔴 Blocchi &amp; Insoluti</button>
          <button type="button" class="m-chip ${State.clientsFilter === 'FIDO' ? 'active' : ''}" data-cflt="FIDO">💳 Con Fido</button>
          <button type="button" class="m-chip" id="mRefreshClientsChip">🔄 Aggiorna</button>
        </div>
      </div>
      <div id="mClientsListWrap"></div>
    `;

    const input = $('mClientSearchInput');
    input.oninput = e => {
      State.clientsSearch = e.target.value;
      clearTimeout(clientSearchTimer);
      const ag = getUserAgentCode(State.user);
      if (ag) {
        // Agente ha già i suoi 80-300 clienti in RAM: filtro istantaneo 0ms!
        clientSearchTimer = setTimeout(renderClientsListOnly, 100);
      } else {
        // Admin: ricerca mirata server-side in 50ms
        clientSearchTimer = setTimeout(() => loadClients(false), 220);
      }
    };

    const clr = $('mClearClientSearch');
    if (clr) {
      clr.onclick = () => {
        State.clientsSearch = '';
        if (!getUserAgentCode(State.user)) loadClients(false);
        else renderClientsTab();
      };
    }

    main.querySelectorAll('[data-cflt]').forEach(btn => {
      btn.onclick = () => {
        State.clientsFilter = btn.dataset.cflt;
        if (!getUserAgentCode(State.user)) loadClients(false);
        else renderClientsTab();
      };
    });

    const ref = $('mRefreshClientsChip');
    if (ref) ref.onclick = () => loadClients(true);

    renderClientsListOnly();
  }

  function getFilteredClientsLocal() {
    const q = State.clientsSearch.trim().toLowerCase();
    const flt = State.clientsFilter;
    const exact = [];
    const others = [];

    for (const c of State.clients) {
      if (q) {
        const blob = `${c.code || ''} ${c.name || ''} ${c.city || ''} ${c.vat_number || ''}`.toLowerCase();
        if (!blob.includes(q)) continue;
      }
      if (flt === 'ISSUES') {
        const b = getFinBadge(c);
        if (!b.isRed && !b.isWarn) continue;
      } else if (flt === 'FIDO') {
        if ((Number(c.credit_limit) || 0) <= 0 && (Number(c.total_exposure) || 0) === 0) continue;
      }
      if (q && String(c.code || '').toLowerCase() === q) exact.push(c);
      else others.push(c);
    }
    return exact.concat(others);
  }

  function renderClientsListOnly() {
    const wrap = $('mClientsListWrap');
    if (!wrap) return;

    if (State.clientsLoading) {
      wrap.innerHTML = '<div class="m-empty">⏳ Caricamento clienti &amp; fidi...</div>';
      return;
    }

    const list = getFilteredClientsLocal().slice(0, 60);
    if (list.length === 0) {
      wrap.innerHTML = '<div class="m-empty">Nessun cliente trovato.<br><small>Prova a cercare per codice (es. 161 o 3840) o ragione sociale.</small></div>';
      return;
    }

    wrap.innerHTML = list.map(c => {
      const badge = getFinBadge(c);
      const phone = c.mobile || c.phone || '';
      const ddt = Number(c.unbilled_ddt_amount) || 0;
      const addrQ = encodeURIComponent([c.address, c.city, c.province].filter(Boolean).join(', '));
      const waHref = phone ? buildWhatsAppUrl(phone, `Buongiorno ${c.name}, ti contatto da Climawell.`) : '';

      return `
        <div class="m-card" data-open-client="${esc(c.code)}">
          <div class="m-card-head">
            <div style="min-width:0;">
              <div class="m-card-title">[${esc(c.code)}] ${esc(c.name)}</div>
              <div class="m-card-sub">${esc([c.city, c.province].filter(Boolean).join(' ') || '—')}${ddt > 0 ? ` · <strong style="color:#b45309;">DDT ${fmtEur(ddt)}</strong>` : ''}</div>
            </div>
            <span class="m-pill ${badge.cls}">${badge.label}</span>
          </div>
          <div class="m-card-actions" onclick="event.stopPropagation()">
            ${phone ? `<a href="tel:${esc(phone)}" class="m-btn">📞 Chiama</a>` : ''}
            ${waHref ? `<a href="${waHref}" target="_blank" rel="noopener" class="m-btn">💬 WA</a>` : ''}
            ${addrQ ? `<a href="https://maps.google.com/?q=${addrQ}" target="_blank" rel="noopener" class="m-btn">📍 Maps</a>` : ''}
            <button type="button" class="m-btn primary grow" data-start-offer="${esc(c.code)}">📄 Offerta</button>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-open-client]').forEach(card => {
      card.onclick = () => openCustomerSheet(card.dataset.openClient);
    });
    wrap.querySelectorAll('[data-start-offer]').forEach(btn => {
      btn.onclick = () => startOrderForCustomer(btn.dataset.startOffer, 'offer');
    });
  }

  function startOrderForCustomer(code, docType = 'offer') {
    const c = State.clients.find(x => String(x.code) === String(code))
      || State.orderCustResults.find(x => String(x.code) === String(code));
    if (!c) return;
    State.docType = docType;
    State.selectedCustomer = c;
    if (c.payment_method) State.paymentMethod = c.payment_method;
    State.orderStep = 2;
    State.lastSentDoc = null;
    saveDraft();
    closeSheet();
    switchTab('order');
    showToast(`${docType === 'order' ? 'Ordine' : 'Offerta'} per [${c.code}]`);
  }

  // ---------------- SLIDE-UP SHEET: SCHEDA UNICA CLIENTE ----------------
  async function openCustomerSheet(code) {
    let c = State.clients.find(x => String(x.code) === String(code))
      || State.orderCustResults.find(x => String(x.code) === String(code))
      || (State.selectedCustomer && String(State.selectedCustomer.code) === String(code) ? State.selectedCustomer : null);
    if (!c) return;

    renderCustomerSheetHtml(c, true);

    if (window.ClwData && typeof window.ClwData.getCustomerFinancialDetail === 'function') {
      const detail = await window.ClwData.getCustomerFinancialDetail(code);
      if (detail) {
        Object.assign(c, detail);
      }
      if ($('mCustomerSheetActive')) {
        renderCustomerSheetHtml(c, false);
      }
    }
  }

  function renderCustomerSheetHtml(c, loadingDetail) {
    const fido = Number(c.credit_limit) || 0;
    const esp = Number(c.total_exposure) || 0;
    const disp = Number(c.available_credit) || 0;
    const saldo = Number(c.accounting_balance) || 0;
    const ddt = Number(c.unbilled_ddt_amount) || 0;
    const ord = Number(c.open_orders_amount) || 0;
    const riba = Number(c.portfolio_riba_amount) || 0;
    const hasIns = Boolean(c.has_insoluti);
    const insAmt = Number(c.insoluti_amount) || 0;
    const deadlines = Array.isArray(c.open_deadlines) ? c.open_deadlines : [];
    const ddts = Array.isArray(c.unbilled_ddts) ? c.unbilled_ddts : [];
    const badge = getFinBadge(c);
    const phone = c.mobile || c.phone || '';

    // Testo WhatsApp mirato se presenti insoluti
    const insDocs = deadlines.filter(d => d.is_insoluto).map(d => `Fatt. ${d.doc_num} (${fmtEur(d.balance)})`).join(', ');
    const waText = hasIns
      ? `Buongiorno ${c.name}, ti contatto da Climawell in merito alla situazione contabile: risultano insoluti aperti per ${fmtEur(insAmt)}${insDocs ? ' (' + insDocs + ')' : ''}. Possiamo aggiornarci per regolarizzare? Grazie.`
      : `Buongiorno ${c.name}, ti contatto da Climawell per un aggiornamento commerciale.`;
    const waHref = phone ? buildWhatsAppUrl(phone, waText) : '';

    const host = $('mSheetHost');
    host.innerHTML = `
      <div class="m-sheet-backdrop" id="mCustomerSheetActive">
        <div class="m-sheet">
          <div class="m-sheet-head">
            <div style="min-width:0;">
              <strong style="display:block; font-size:0.96rem;">[${esc(c.code)}] ${esc(c.name)}</strong>
              <small style="color:var(--muted);">${esc([c.address, c.city, c.province].filter(Boolean).join(' · '))}</small>
            </div>
            <button type="button" class="m-clear-btn" id="mCloseSheetBtn">✕</button>
          </div>
          <div class="m-sheet-body">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span class="m-pill ${badge.cls}">${badge.label}</span>
              ${fido > 0 ? `<strong style="font-size:0.9rem;">Fido: ${fmtEur(fido)}</strong>` : ''}
            </div>

            <div class="m-fin-grid">
              <div class="m-fin-cell" style="background:#f0fdf4; border-color:#86efac;">
                <small>Spazio Ordini Ora</small>
                <strong style="color:#15803d;">${fmtEur(disp)}</strong>
              </div>
              <div class="m-fin-cell">
                <small>Esposizione Totale</small>
                <strong>${fmtEur(esp)}</strong>
              </div>
              <div class="m-fin-cell" style="background:#fffbeb; border-color:#fde68a;">
                <small>Bollato DDT non fatt.</small>
                <strong style="color:#b45309;">${fmtEur(ddt)}</strong>
              </div>
              <div class="m-fin-cell">
                <small>Saldo Contabile</small>
                <strong>${fmtEur(saldo)}</strong>
              </div>
              <div class="m-fin-cell">
                <small>Ordini in corso</small>
                <strong>${fmtEur(ord)}</strong>
              </div>
              <div class="m-fin-cell">
                <small>Portafoglio Ri.Ba.</small>
                <strong>${fmtEur(riba)}</strong>
              </div>
            </div>

            ${loadingDetail ? '<div style="text-align:center; padding:10px; color:var(--muted); font-size:0.8rem;">⏳ Caricamento scadenziario e DDT...</div>' : `
              ${deadlines.length > 0 ? `
                <div style="margin-top:12px;">
                  <strong style="font-size:0.82rem; display:block; margin-bottom:6px;">📅 Scadenziario Partite Aperte (${deadlines.length})</strong>
                  <table class="m-mini-table">
                    <thead><tr><th>Scad.</th><th>Doc.</th><th style="text-align:right;">Saldo</th><th style="text-align:right;">Stato</th></tr></thead>
                    <tbody>
                      ${deadlines.map(dl => `
                        <tr style="background:${dl.is_insoluto ? '#fef2f2' : (dl.is_overdue ? '#fffbeb' : 'transparent')};">
                          <td><strong>${esc(dl.due_date || '—')}</strong><br><small style="color:var(--muted);">${esc(dl.type || '')}</small></td>
                          <td><strong>${esc(dl.doc_num || '')}</strong><br><small style="color:var(--muted);">${esc(dl.doc_date || '')}</small></td>
                          <td style="text-align:right; font-weight:800;">${fmtEur(dl.balance)}</td>
                          <td style="text-align:right;">
                            ${dl.is_insoluto ? '<span style="color:#dc2626; font-weight:800;">🔴 INS.</span>'
                              : (dl.is_overdue ? `<span style="color:#b45309; font-weight:700;">+${dl.days_overdue}gg</span>` : '<span style="color:#15803d;">OK</span>')}
                          </td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>
                </div>
              ` : '<div style="font-size:0.78rem; color:var(--muted); margin-top:8px;">Nessuna partita aperta nello scadenziario.</div>'}

              ${ddts.length > 0 ? `
                <div style="margin-top:12px;">
                  <strong style="font-size:0.82rem; color:#b45309; display:block; margin-bottom:6px;">📦 DDT da contabilizzare (${ddts.length})</strong>
                  ${ddts.map(d => `
                    <div style="display:flex; justify-content:space-between; font-size:0.78rem; padding:4px 0; border-bottom:1px solid #fef3c7;">
                      <span><strong>${esc(d.doc_num)}</strong> (${esc(d.doc_date)})</span>
                      <strong>${fmtEur(d.amount)}</strong>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            `}

            ${c.financial_notes ? `<div style="margin-top:10px; padding:8px; background:#f1f5f9; border-radius:8px; font-size:0.76rem; color:#475569;"><strong>Note Fido:</strong> ${esc(c.financial_notes)}</div>` : ''}
          </div>
          <div class="m-sheet-foot">
            ${waHref ? `<a href="${waHref}" target="_blank" rel="noopener" class="m-btn ${hasIns ? 'danger' : 'success'}">💬 ${hasIns ? 'Sollecita' : 'WA'}</a>` : ''}
            <button type="button" class="m-btn primary grow" id="mSheetStartOfferBtn">📄 Offerta</button>
            <button type="button" class="m-btn grow" id="mSheetStartOrderBtn" style="border-color:var(--brand); color:var(--brand);">📦 Ordine</button>
          </div>
        </div>
      </div>
    `;

    $('mCloseSheetBtn').onclick = closeSheet;
    $('mCustomerSheetActive').onclick = e => { if (e.target.id === 'mCustomerSheetActive') closeSheet(); };
    $('mSheetStartOfferBtn').onclick = () => startOrderForCustomer(c.code, 'offer');
    $('mSheetStartOrderBtn').onclick = () => startOrderForCustomer(c.code, 'order');
  }

  function closeSheet() {
    $('mSheetHost').innerHTML = '';
  }

  // =====================================================================
  // TAB 2: WIZARD NUOVA OFFERTA / ORDINE (3 STEP ANTI-TASTIERA)
  // =====================================================================
  let orderCustTimer = null;
  let orderProdTimer = null;

  function renderOrderTab() {
    const main = $('mMain');

    if (State.lastSentDoc) {
      const doc = State.lastSentDoc;
      const phone = doc.customer?.mobile || doc.customer?.phone || '';
      const waSummary = `Gentile ${doc.customer?.name}, confermiamo ${doc.docType === 'order' ? 'Ordine' : 'Offerta'} N. ${doc.number} (${doc.linesCount} articoli) per un totale di ${fmtEur(doc.total)} IVA inclusa. Saluti, ${State.user?.name || 'Climawell'}.`;
      const waHref = phone ? buildWhatsAppUrl(phone, waSummary) : '';

      main.innerHTML = `
        <div class="m-card" style="text-align:center; padding:24px 16px;">
          <div style="font-size:2.6rem; margin-bottom:6px;">✅</div>
          <h2 style="margin:0 0 6px; color:#15803d;">${doc.docType === 'order' ? 'Ordine Inviato!' : 'Offerta Inviata!'}</h2>
          <div style="font-size:0.9rem; color:var(--muted); margin-bottom:14px;">
            Pratica <strong>${esc(doc.number)}</strong> per <strong>${esc(doc.customer?.name || '')}</strong><br>
            Totale: <strong style="color:var(--ink);">${fmtEur(doc.total)}</strong> (IVA incl.)
          </div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            <button type="button" class="m-btn primary lg" id="mPrintPdfAfterSend">🖨️ Apri / Salva PDF ${doc.docType === 'order' ? 'Ordine' : 'Offerta'}</button>
            ${waHref ? `<a href="${waHref}" target="_blank" rel="noopener" class="m-btn success lg">💬 Invia riepilogo su WhatsApp</a>` : ''}
            <button type="button" class="m-btn lg" id="mNewDocAfterSend">➕ Nuova Offerta / Ordine</button>
            <button type="button" class="m-btn lg" id="mGoDocsAfterSend">📋 Vai alle Pratiche</button>
          </div>
        </div>
      `;
      $('mPrintPdfAfterSend').onclick = () => openOfferPrintPreview(doc);
      $('mNewDocAfterSend').onclick = () => { clearDraft(); renderOrderTab(); };
      $('mGoDocsAfterSend').onclick = () => { State.lastSentDoc = null; switchTab('docs'); loadDocs(true); };
      return;
    }

    const s1Done = Boolean(State.selectedCustomer);
    const s2Done = State.cart.length > 0;

    main.innerHTML = `
      <div class="m-type-toggle">
        <button type="button" class="${State.docType === 'offer' ? 'active' : ''}" data-dtype="offer">📄 Offerta (OFC)</button>
        <button type="button" class="${State.docType === 'order' ? 'active' : ''}" data-dtype="order">📦 Ordine (OCL)</button>
      </div>

      <div class="m-stepper">
        <button type="button" class="m-step-btn ${State.orderStep === 1 ? 'active' : (s1Done ? 'done' : '')}" data-ostep="1">1. Cliente${s1Done ? ' ✓' : ''}</button>
        <button type="button" class="m-step-btn ${State.orderStep === 2 ? 'active' : (s2Done ? 'done' : '')}" data-ostep="2">2. Articoli (${State.cart.length})</button>
        <button type="button" class="m-step-btn ${State.orderStep === 3 ? 'active' : ''}" data-ostep="3">3. Invia</button>
      </div>

      <div id="mOrderStepBody"></div>
    `;

    main.querySelectorAll('[data-dtype]').forEach(b => {
      b.onclick = () => { State.docType = b.dataset.dtype; saveDraft(); renderOrderTab(); };
    });
    main.querySelectorAll('[data-ostep]').forEach(b => {
      b.onclick = () => {
        const next = Number(b.dataset.ostep);
        if (next === 3 && !State.selectedCustomer) { showToast('Seleziona prima un cliente'); return; }
        State.orderStep = next;
        saveDraft();
        renderOrderTab();
        if (next === 2 && State.orderProdResults.length === 0) runOrderProductSearch();
      };
    });

    if (State.orderStep === 1) renderOrderStep1();
    else if (State.orderStep === 2) renderOrderStep2();
    else renderOrderStep3();
  }

  function renderOrderStep1() {
    const body = $('mOrderStepBody');
    const c = State.selectedCustomer;
    const badge = c ? getFinBadge(c) : null;

    body.innerHTML = `
      ${c ? `
        <div class="m-card" style="border-color:${badge.isRed ? '#f87171' : '#86efac'}; background:${badge.isRed ? '#fef2f2' : '#f0fdf4'};">
          <div class="m-card-head">
            <div>
              <div class="m-card-title">✓ [${esc(c.code)}] ${esc(c.name)}</div>
              <div class="m-card-sub">${esc([c.city, c.province].filter(Boolean).join(' '))} · Pag: ${esc(c.payment_method || 'Standard')}</div>
            </div>
            <span class="m-pill ${badge.cls}">${badge.label}</span>
          </div>
          ${badge.isRed ? '<div style="margin-top:6px; font-size:0.78rem; color:#b91c1c; font-weight:700;">⚠️ Attenzione: cliente fuori fido o con insoluti aperti! Verifica prima di spedire.</div>' : ''}
          <div class="m-card-actions">
            <button type="button" class="m-btn" id="mStep1InspectFin">💳 Scheda Fido</button>
            <button type="button" class="m-btn primary grow" id="mStep1NextBtn">Avanti: Articoli →</button>
          </div>
        </div>
      ` : ''}

      <div class="m-sticky-search">
        <div class="m-search-box">
          <span>👤</span>
          <input id="mOrderCustInput" type="search" inputmode="search" enterkeyhint="search"
                 value="${esc(State.orderCustSearch)}"
                 placeholder="Cerca cliente per codice o ragione sociale...">
          ${State.orderCustSearch ? '<button type="button" class="m-clear-btn" id="mClearOrderCust">✕</button>' : ''}
        </div>
      </div>
      <div id="mOrderCustList"></div>
    `;

    if ($('mStep1NextBtn')) {
      $('mStep1NextBtn').onclick = () => { State.orderStep = 2; saveDraft(); renderOrderTab(); runOrderProductSearch(); };
    }
    if ($('mStep1InspectFin')) {
      $('mStep1InspectFin').onclick = () => openCustomerSheet(c.code);
    }

    const inp = $('mOrderCustInput');
    inp.oninput = e => {
      State.orderCustSearch = e.target.value;
      clearTimeout(orderCustTimer);
      orderCustTimer = setTimeout(runOrderCustomerSearch, 180);
    };
    if ($('mClearOrderCust')) {
      $('mClearOrderCust').onclick = () => { State.orderCustSearch = ''; renderOrderStep1(); };
    }

    runOrderCustomerSearch();
  }

  async function runOrderCustomerSearch() {
    const wrap = $('mOrderCustList');
    if (!wrap) return;
    const q = State.orderCustSearch.trim();
    const ag = getUserAgentCode(State.user);

    if (ag && State.clients.length > 0) {
      const ql = q.toLowerCase();
      State.orderCustResults = State.clients.filter(c => {
        if (!ql) return true;
        return `${c.code || ''} ${c.name || ''} ${c.city || ''}`.toLowerCase().includes(ql);
      }).slice(0, 25);
    } else {
      wrap.innerHTML = '<div class="m-empty" style="padding:14px;">⏳ Ricerca clienti...</div>';
      State.orderCustResults = await window.ClwData.getMobileCustomers({
        agentCode: ag,
        search: q,
        limit: 25
      });
    }

    if (!State.orderCustResults.length) {
      wrap.innerHTML = '<div class="m-empty">Nessun cliente trovato.</div>';
      return;
    }

    wrap.innerHTML = State.orderCustResults.map(c => {
      const b = getFinBadge(c);
      return `
        <div class="m-card" style="padding:10px 12px; cursor:pointer;" data-pick-cust="${esc(c.code)}">
          <div class="m-card-head">
            <div>
              <div class="m-card-title">[${esc(c.code)}] ${esc(c.name)}</div>
              <div class="m-card-sub">${esc([c.city, c.province].filter(Boolean).join(' '))}</div>
            </div>
            <span class="m-pill ${b.cls}">${b.label}</span>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-pick-cust]').forEach(el => {
      el.onclick = () => {
        const picked = State.orderCustResults.find(x => String(x.code) === String(el.dataset.pickCust));
        if (!picked) return;
        State.selectedCustomer = picked;
        if (picked.payment_method) State.paymentMethod = picked.payment_method;
        State.orderStep = 2;
        saveDraft();
        renderOrderTab();
        runOrderProductSearch();
      };
    });
  }

  function renderOrderStep2() {
    const body = $('mOrderStepBody');
    const totals = calcCartTotals();

    if (State.brands.length === 0) {
      loadBrandsOnce().then(() => {
        if (State.activeTab === 'order' && State.orderStep === 2) renderOrderStep2();
      });
    }

    body.innerHTML = `
      <div class="m-sticky-search">
        <div class="m-search-box">
          <span>🔍</span>
          <input id="mOrderProdInput" type="search" inputmode="search" enterkeyhint="search"
                 value="${esc(State.orderProdSearch)}"
                 placeholder="Codice articolo, descrizione o EAN...">
          ${State.orderProdSearch ? '<button type="button" class="m-clear-btn" id="mClearOrderProd">✕</button>' : ''}
        </div>
        ${renderBrandControlsHtml('mOrderBrandSelect', 'data-obrand', State.orderProdBrand)}
        <div class="m-chips" style="padding-top:6px;">
          <button type="button" class="m-chip ${State.orderProdOnlyStock ? 'active' : ''}" id="mOrderStockChip">
            ${State.orderProdOnlyStock ? '✅ Solo pronta consegna' : '📦 Anche esauriti'}
          </button>
          ${State.cart.length > 0 ? `<button type="button" class="m-chip active" id="mJumpToSummary">🛒 Riepilogo (${State.cart.length}) →</button>` : ''}
        </div>
      </div>

      <div id="mOrderProdList"></div>

      ${State.cart.length > 0 ? `
        <div class="m-cart-bar">
          <div>
            <small style="opacity:0.8; display:block;">${State.cart.length} articoli · Netto</small>
            <strong style="font-size:1.05rem;">${fmtEur(totals.net)}</strong>
          </div>
          <button type="button" class="m-btn success" id="mCartBarNext">Riepilogo &amp; Invia →</button>
        </div>
      ` : ''}
    `;

    const inp = $('mOrderProdInput');
    inp.oninput = e => {
      State.orderProdSearch = e.target.value;
      clearTimeout(orderProdTimer);
      orderProdTimer = setTimeout(runOrderProductSearch, 200);
    };
    if ($('mClearOrderProd')) {
      $('mClearOrderProd').onclick = () => { State.orderProdSearch = ''; renderOrderStep2(); runOrderProductSearch(); };
    }
    const brSel = $('mOrderBrandSelect');
    if (brSel) {
      brSel.onchange = e => {
        State.orderProdBrand = e.target.value;
        renderOrderStep2();
        runOrderProductSearch();
      };
    }
    body.querySelectorAll('[data-obrand]').forEach(ch => {
      ch.onclick = () => {
        State.orderProdBrand = ch.dataset.obrand;
        renderOrderStep2();
        runOrderProductSearch();
      };
    });
    const clrBr = body.querySelector('[data-clear-brand="mOrderBrandSelect"]');
    if (clrBr) {
      clrBr.onclick = () => { State.orderProdBrand = 'ALL'; renderOrderStep2(); runOrderProductSearch(); };
    }
    $('mOrderStockChip').onclick = () => {
      State.orderProdOnlyStock = !State.orderProdOnlyStock;
      renderOrderStep2();
      runOrderProductSearch();
    };
    if ($('mJumpToSummary')) $('mJumpToSummary').onclick = () => { State.orderStep = 3; saveDraft(); renderOrderTab(); };
    if ($('mCartBarNext')) $('mCartBarNext').onclick = () => { State.orderStep = 3; saveDraft(); renderOrderTab(); };

    renderOrderProdResults();
  }

  async function runOrderProductSearch() {
    const wrap = $('mOrderProdList');
    if (wrap) wrap.innerHTML = '<div class="m-empty" style="padding:14px;">⏳ Ricerca articoli...</div>';
    State.orderProdResults = await window.ClwData.searchProductsFast({
      query: State.orderProdSearch,
      brand: State.orderProdBrand,
      onlyInStock: State.orderProdOnlyStock,
      limit: 30
    });
    renderOrderProdResults();
  }

  function renderOrderProdResults() {
    const wrap = $('mOrderProdList');
    if (!wrap) return;
    if (!State.orderProdResults.length) {
      wrap.innerHTML = '<div class="m-empty">Nessun articolo trovato.<br><small>Prova un altro codice o disattiva "Solo in pronta consegna".</small></div>';
      return;
    }

    wrap.innerHTML = State.orderProdResults.map(p => {
      const inCart = State.cart.find(it => it.code === p.code);
      const stock = Number(p.stock_qty) || 0;
      const stockPill = stock > 0
        ? `<span class="m-pill ok">✓ ${stock} ${esc(p.um || 'PZ')}</span>`
        : '<span class="m-pill red">Esaurito</span>';

      return `
        <div class="m-card" style="padding:10px 12px;">
          <div class="m-card-head">
            <div style="min-width:0;">
              <div class="m-card-title" style="color:var(--brand);">${esc(p.code)} ${p.brand ? `<small style="color:var(--muted); font-weight:600;">· ${esc(p.brand)}</small>` : ''}</div>
              <div style="font-size:0.84rem; margin-top:2px;">${esc(p.description)}</div>
            </div>
            ${stockPill}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px; gap:8px;">
            <div>
              <strong style="font-size:0.98rem;">${fmtEur(p.price)}</strong>
              ${p.max_discount ? `<small style="color:var(--muted); margin-left:4px;">Max -${p.max_discount}%</small>` : ''}
            </div>
            ${inCart ? `
              <div style="display:flex; align-items:center; gap:6px;">
                <button type="button" class="m-btn" style="padding:6px 9px;" data-edit-line="${esc(p.code)}">🏷️ ${formatDiscLabel(inCart) || 'Sc.'}</button>
                <div class="m-qty-ctrl">
                  <button type="button" data-qty-dec="${esc(p.code)}">−</button>
                  <span>${inCart.qty}</span>
                  <button type="button" data-qty-inc="${esc(p.code)}">+</button>
                </div>
              </div>
            ` : `
              <button type="button" class="m-btn primary" data-add-prod="${esc(p.code)}">+ Aggiungi</button>
            `}
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-add-prod]').forEach(btn => {
      btn.onclick = () => {
        const prod = State.orderProdResults.find(x => x.code === btn.dataset.addProd);
        if (!prod) return;
        addProductToCart(prod);
        renderOrderStep2();
      };
    });
    wrap.querySelectorAll('[data-qty-inc]').forEach(btn => {
      btn.onclick = () => { changeCartQty(btn.dataset.qtyInc, +1); renderOrderStep2(); };
    });
    wrap.querySelectorAll('[data-qty-dec]').forEach(btn => {
      btn.onclick = () => { changeCartQty(btn.dataset.qtyDec, -1); renderOrderStep2(); };
    });
    wrap.querySelectorAll('[data-edit-line]').forEach(btn => {
      btn.onclick = () => openLineEditSheet(btn.dataset.editLine, { focusDiscount: true });
    });
  }

  function addProductToCart(p) {
    const existing = State.cart.find(it => it.code === p.code);
    if (existing) {
      existing.qty += 1;
    } else {
      State.cart.push({
        code: p.code,
        description: p.description || '',
        brand: p.brand || '',
        um: p.um || 'PZ',
        listPrice: Number(p.price) || 0,
        qty: 1,
        discount: 0,
        discount2: 0,
        discount3: 0,
        maxDiscount: Number(p.max_discount) || 60,
        stock: Number(p.stock_qty) || 0
      });
    }
    saveDraft();
    showToast(`+1 ${p.code} nel carrello`);
  }

  function changeCartQty(code, delta) {
    const idx = State.cart.findIndex(it => it.code === code);
    if (idx === -1) return;
    State.cart[idx].qty = Math.round((Number(State.cart[idx].qty) + delta) * 100) / 100;
    if (State.cart[idx].qty <= 0) {
      State.cart.splice(idx, 1);
    }
    saveDraft();
  }

  // ---------------- SHEET MODIFICA RIGA (QUANTITÀ & 3 FINESTRE GRANDI SCONTO) ----------------
  function openLineEditSheet(code, opts = {}) {
    const item = State.cart.find(it => it.code === code);
    if (!item) return;

    const d1Val = Number(item.discount) > 0 ? String(item.discount) : '';
    const d2Val = Number(item.discount2) > 0 ? String(item.discount2) : '';
    const d3Val = Number(item.discount3) > 0 ? String(item.discount3) : '';
    const host = $('mSheetHost');
    host.innerHTML = `
      <div class="m-sheet-backdrop" id="mLineSheetActive">
        <div class="m-sheet">
          <div class="m-sheet-head">
            <div style="min-width:0;">
              <strong>${esc(item.code)}</strong>
              <small style="display:block; color:var(--muted);">${esc(item.description)}</small>
            </div>
            <button type="button" class="m-clear-btn" id="mCloseLineSheet">✕</button>
          </div>
          <div class="m-sheet-body">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
              <span>Listino: <strong>${fmtEur(item.listPrice)}</strong></span>
              <span style="color:#15803d; font-weight:900; font-size:1rem;" id="mLineNetPreview">Tot: ${fmtEur(lineNetTotal(item))}</span>
            </div>

            <div class="m-field">
              <div class="m-disc-head">
                <label>Sconti a cascata % (3 finestre rapide)</label>
                <button type="button" class="m-disc-clear" id="mDiscClearBtn">✕ Azzera</button>
              </div>
              <div class="m-disc-grid">
                <div class="m-disc-col">
                  <span>Sc. 1 %</span>
                  <input id="mLineDisc1Inp" class="m-disc-input" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="0" value="${esc(d1Val)}">
                </div>
                <div class="m-disc-plus">+</div>
                <div class="m-disc-col">
                  <span>Sc. 2 %</span>
                  <input id="mLineDisc2Inp" class="m-disc-input" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="0" value="${esc(d2Val)}">
                </div>
                <div class="m-disc-plus">+</div>
                <div class="m-disc-col">
                  <span>Sc. 3 %</span>
                  <input id="mLineDisc3Inp" class="m-disc-input" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" placeholder="0" value="${esc(d3Val)}">
                </div>
              </div>
              <div id="mDiscSummaryBox" class="m-disc-summary"></div>
            </div>

            <div class="m-field" style="margin-bottom:${State.cart.length > 1 ? '10px' : '0'};">
              <label>Quantità (${esc(item.um)})</label>
              <div style="display:flex; gap:8px; align-items:center;">
                <button type="button" class="m-btn" id="mLineQtyMinus" style="width:52px; height:48px; font-size:1.3rem;">−</button>
                <input id="mLineQtyInp" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" value="${item.qty}" style="text-align:center; font-weight:900; font-size:1.15rem; height:48px;">
                <button type="button" class="m-btn" id="mLineQtyPlus" style="width:52px; height:48px; font-size:1.3rem;">+</button>
              </div>
            </div>

            ${State.cart.length > 1 ? `
              <button type="button" class="m-btn" id="mApplyDiscAllBtn" style="width:100%; border-color:var(--brand-light); color:var(--brand); background:#f0f9ff;">
                📋 Applica questi 3 sconti a tutte le ${State.cart.length} righe
              </button>
            ` : ''}
          </div>
          <div class="m-sheet-foot">
            <button type="button" class="m-btn danger" id="mLineDeleteBtn">🗑️ Rimuovi</button>
            <button type="button" class="m-btn primary grow lg" id="mLineSaveBtn">✓ Conferma</button>
          </div>
        </div>
      </div>
    `;

    const qtyInp = $('mLineQtyInp');
    const disc1Inp = $('mLineDisc1Inp');
    const disc2Inp = $('mLineDisc2Inp');
    const disc3Inp = $('mLineDisc3Inp');
    const summaryBox = $('mDiscSummaryBox');

    const parseQty = () => {
      const n = parseFloat(String(qtyInp.value ?? '').trim().replace(',', '.'));
      return Number.isFinite(n) && n > 0 ? n : 0;
    };

    const updatePreview = () => {
      const q = parseQty();
      const d1 = parseDiscVal(disc1Inp.value);
      const d2 = parseDiscVal(disc2Inp.value);
      const d3 = parseDiscVal(disc3Inp.value);
      const unitNet = item.listPrice * (1 - d1 / 100) * (1 - d2 / 100) * (1 - d3 / 100);
      const totNet = q * unitNet;
      const eff = calcEffectiveDiscount(d1, d2, d3);
      $('mLineNetPreview').textContent = `Tot: ${fmtEur(totNet)}`;
      const overMax = item.maxDiscount && eff > item.maxDiscount;
      summaryBox.classList.toggle('warn', Boolean(overMax));
      summaryBox.innerHTML = `
        <span>${overMax ? '⚠️' : '🏷️'} Effettivo: <strong>-${eff.toFixed(2).replace('.', ',')}%</strong>${overMax ? ` (max ${item.maxDiscount}%)` : ''}</span>
        <span>Unit.: <strong>${fmtEur(unitNet)}</strong></span>
      `;
    };

    const commitAndClose = () => {
      const q = parseQty();
      item.qty = q > 0 ? Math.round(q * 100) / 100 : 1;
      item.discount = parseDiscVal(disc1Inp.value);
      item.discount2 = parseDiscVal(disc2Inp.value);
      item.discount3 = parseDiscVal(disc3Inp.value);
      saveDraft();
      closeSheet();
      renderOrderTab();
    };

    [disc1Inp, disc2Inp, disc3Inp, qtyInp].forEach(el => {
      el.oninput = updatePreview;
      el.onfocus = () => { try { el.select(); } catch {} };
    });

    disc1Inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); disc2Inp.focus(); } };
    disc2Inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); disc3Inp.focus(); } };
    disc3Inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commitAndClose(); } };
    qtyInp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); commitAndClose(); } };

    $('mDiscClearBtn').onclick = () => {
      disc1Inp.value = '';
      disc2Inp.value = '';
      disc3Inp.value = '';
      updatePreview();
      disc1Inp.focus();
    };

    $('mLineQtyMinus').onclick = () => {
      const cur = parseQty() || 1;
      qtyInp.value = String(Math.max(1, Math.round((cur - 1) * 100) / 100));
      updatePreview();
    };
    $('mLineQtyPlus').onclick = () => {
      const cur = parseQty() || 0;
      qtyInp.value = String(Math.round((cur + 1) * 100) / 100);
      updatePreview();
    };

    if ($('mApplyDiscAllBtn')) {
      $('mApplyDiscAllBtn').onclick = () => {
        const d1 = parseDiscVal(disc1Inp.value);
        const d2 = parseDiscVal(disc2Inp.value);
        const d3 = parseDiscVal(disc3Inp.value);
        const q = parseQty();
        item.qty = q > 0 ? Math.round(q * 100) / 100 : 1;
        State.cart.forEach(row => {
          row.discount = d1;
          row.discount2 = d2;
          row.discount3 = d3;
        });
        saveDraft();
        closeSheet();
        renderOrderTab();
        showToast(`Sconto ${formatDiscLabel(item) || '0%'} applicato a tutte le righe`);
      };
    }

    $('mCloseLineSheet').onclick = closeSheet;
    $('mLineSheetActive').onclick = e => { if (e.target.id === 'mLineSheetActive') closeSheet(); };
    $('mLineDeleteBtn').onclick = () => {
      State.cart = State.cart.filter(it => it.code !== code);
      saveDraft();
      closeSheet();
      renderOrderTab();
    };
    $('mLineSaveBtn').onclick = commitAndClose;

    updatePreview();
    if (opts.focusDiscount) {
      disc1Inp.focus();
    }
  }

  function renderOrderStep3() {
    const body = $('mOrderStepBody');
    const c = State.selectedCustomer;
    const totals = calcCartTotals();
    const badge = c ? getFinBadge(c) : null;

    if (!c) {
      body.innerHTML = '<div class="m-empty">Seleziona prima un cliente allo Step 1.</div>';
      return;
    }

    body.innerHTML = `
      <div class="m-card">
        <div class="m-card-head">
          <div>
            <div class="m-card-title">[${esc(c.code)}] ${esc(c.name)}</div>
            <div class="m-card-sub">${esc([c.address, c.city].filter(Boolean).join(' · '))}</div>
          </div>
          <span class="m-pill ${badge.cls}">${badge.label}</span>
        </div>
      </div>

      <div class="m-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <strong style="font-size:0.88rem;">Righe (${State.cart.length})</strong>
          <button type="button" class="m-btn" style="padding:4px 10px; min-height:30px;" id="mStep3AddMore">+ Aggiungi</button>
        </div>
        ${State.cart.length === 0 ? '<div class="m-empty" style="padding:14px;">Nessun articolo inserito.</div>' : State.cart.map(it => {
          const lineTot = lineNetTotal(it);
          const dLbl = formatDiscLabel(it);
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 0; border-bottom:1px solid #f1f5f9; gap:8px; cursor:pointer;" data-edit-summary="${esc(it.code)}">
              <div style="min-width:0;">
                <strong style="font-size:0.84rem; color:var(--brand);">${esc(it.code)}</strong>
                <div style="font-size:0.78rem; color:#334155; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(it.description)}</div>
                <small style="color:var(--muted);">${it.qty} ${esc(it.um)} × ${fmtEur(it.listPrice)}${dLbl ? ` (${dLbl})` : ''}</small>
              </div>
              <strong style="white-space:nowrap;">${fmtEur(lineTot)}</strong>
            </div>
          `;
        }).join('')}

        <div style="margin-top:10px; padding-top:8px; border-top:2px solid var(--line); font-size:0.86rem;">
          <div style="display:flex; justify-content:space-between;"><span>Imponibile Netto</span><strong>${fmtEur(totals.net)}</strong></div>
          <div style="display:flex; justify-content:space-between; color:var(--muted);"><span>IVA 22%</span><span>${fmtEur(totals.vat)}</span></div>
          <div style="display:flex; justify-content:space-between; font-size:1.05rem; margin-top:4px; color:var(--brand);"><strong>TOTALE DOCUMENTO</strong><strong>${fmtEur(totals.grand)}</strong></div>
        </div>
      </div>

      <div class="m-card">
        ${State.docType === 'offer' ? `
          <div class="m-field">
            <label>Validità Offerta</label>
            <div class="m-chips" style="padding-top:2px;">
              ${[15, 30, 60].map(g => `<button type="button" class="m-chip ${Number(State.validityDays) === g ? 'active' : ''}" data-val-days="${g}">${g} giorni</button>`).join('')}
            </div>
          </div>
        ` : ''}
        <div class="m-field">
          <label for="mPayInput">Condizioni di Pagamento</label>
          <input id="mPayInput" type="text" value="${esc(State.paymentMethod)}">
        </div>
        <div class="m-field" style="margin-bottom:0;">
          <label for="mNotesInput">Note Offerta / Consegna</label>
          <textarea id="mNotesInput" rows="2" placeholder="Indirizzo cantiere, referente o urgenze...">${esc(State.notes)}</textarea>
        </div>
      </div>

      <div style="display:flex; gap:8px; margin-top:10px;">
        <button type="button" class="m-btn danger" id="mClearDraftBtn">Svuota</button>
        ${State.cart.length > 0 ? '<button type="button" class="m-btn" id="mPreviewPdfBtn">🖨️ PDF</button>' : ''}
        <button type="button" class="m-btn success lg grow" id="mSubmitOrderBtn" ${State.cart.length === 0 || State.submitting ? 'disabled' : ''}>
          ${State.submitting ? '⏳ Invio in corso...' : (State.docType === 'order' ? '✅ Invia Ordine a Plus 2000' : '✅ Invia Offerta a Plus 2000')}
        </button>
      </div>
    `;

    $('mStep3AddMore').onclick = () => { State.orderStep = 2; saveDraft(); renderOrderTab(); runOrderProductSearch(); };
    body.querySelectorAll('[data-edit-summary]').forEach(el => {
      el.onclick = () => openLineEditSheet(el.dataset.editSummary);
    });
    body.querySelectorAll('[data-val-days]').forEach(b => {
      b.onclick = () => { State.validityDays = Number(b.dataset.valDays) || 30; saveDraft(); renderOrderStep3(); };
    });
    $('mPayInput').oninput = e => { State.paymentMethod = e.target.value; saveDraft(); };
    $('mNotesInput').oninput = e => { State.notes = e.target.value; saveDraft(); };
    if ($('mPreviewPdfBtn')) {
      $('mPreviewPdfBtn').onclick = () => openOfferPrintPreview({
        docType: State.docType,
        number: State.docType === 'order' ? 'BOZZA-ORD' : 'BOZZA-OFF',
        customer: State.selectedCustomer,
        lines: State.cart,
        totals,
        paymentMethod: State.paymentMethod,
        validityDays: State.validityDays,
        notes: State.notes
      });
    }
    $('mClearDraftBtn').onclick = () => {
      if (confirm('Vuoi svuotare la bozza corrente?')) {
        clearDraft();
        renderOrderTab();
      }
    };
    $('mSubmitOrderBtn').onclick = submitOrderDocument;
  }

  function isRealAgentCode(val) {
    const s = String(val || '').trim().toUpperCase();
    if (!s || s === '0') return false;
    if (/^(ADM|ADMIN|MAG|CLI|B2B|WEB|SYS|TEST|UNASS)/i.test(s)) return false;
    return /\d+/.test(s);
  }

  function resolveOrderAgentCode(user, customer) {
    const userAg = String(user?.agentCode || user?.agent_code || '').trim();
    if (isRealAgentCode(userAg)) return userAg;
    const custAg = String(customer?.agent_code || customer?.agentId || '').trim();
    if (isRealAgentCode(custAg)) return custAg;
    return '';
  }

  async function submitOrderDocument() {
    if (State.submitting || !State.selectedCustomer || State.cart.length === 0) return;
    State.submitting = true;
    renderOrderStep3();

    try {
      const totals = calcCartTotals();
      const prefix = State.docType === 'order' ? 'ORD' : 'OFF';
      const now = new Date();
      const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
      const docNumber = `${prefix}-M-${stamp}`;

      const agCode = resolveOrderAgentCode(State.user, State.selectedCustomer);
      const savedLines = State.cart.map(it => ({ ...it }));
      const linesPayload = savedLines.map(it => ({
        product: {
          code: it.code,
          description: it.description,
          price: it.listPrice,
          um: it.um
        },
        qty: it.qty,
        discounts: [Number(it.discount) || 0, Number(it.discount2) || 0, Number(it.discount3) || 0, 0],
        extraDiscount: 0,
        markup: 0,
        net: lineNetTotal(it)
      }));

      await window.ClwData.createDocument({
        documentType: State.docType,
        number: docNumber,
        customer: {
          id: State.selectedCustomer.code,
          code: State.selectedCustomer.code,
          name: State.selectedCustomer.name
        },
        agent: {
          id: agCode,
          code: agCode,
          name: State.user?.name || 'Agente'
        },
        lines: linesPayload,
        totals,
        paymentMethod: State.paymentMethod,
        validityDays: Number(State.validityDays) || 30,
        notes: State.notes
      });

      State.lastSentDoc = {
        docType: State.docType,
        number: docNumber,
        customer: State.selectedCustomer,
        lines: savedLines,
        linesCount: savedLines.length,
        totals,
        total: totals.grand,
        paymentMethod: State.paymentMethod,
        validityDays: Number(State.validityDays) || 30,
        notes: State.notes
      };
      State.cart = [];
      State.notes = '';
      State.orderStep = 1;
      try { localStorage.removeItem(DRAFT_KEY); } catch {}
      updateCartBadge();
      showToast(`${State.docType === 'order' ? 'Ordine' : 'Offerta'} inviato con successo!`);
    } catch (err) {
      alert('Errore durante l\'invio del documento: ' + (err.message || err));
    } finally {
      State.submitting = false;
      renderOrderTab();
    }
  }

  // Generatore PDF / Stampa Offerta o Ordine pronto per iPhone e Android
  function openOfferPrintPreview(doc) {
    const isOrder = doc.docType === 'order' || doc.docType === 'OCL';
    const title = isOrder ? 'ORDINE CLIENTE' : 'OFFERTA COMMERCIALE';
    const lines = doc.lines || [];
    const totals = doc.totals || { net: doc.subtotal || 0, vat: (doc.total || 0) - (doc.subtotal || 0), grand: doc.total || 0 };
    const dateStr = new Date().toLocaleDateString('it-IT');
    const cust = doc.customer || { code: doc.customer_code || '', name: doc.customer_name || 'Cliente' };

    const win = window.open('', '_blank', 'width=820,height=740');
    if (!win) {
      showToast('Consenti i pop-up per aprire il PDF');
      return;
    }

    win.document.write(`<!doctype html>
    <html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${title} ${esc(doc.number)}</title>
    <style>
      body { font-family: Arial, sans-serif; color: #0f172a; margin: 20px; font-size: 12px; }
      .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0b3b60; padding-bottom: 10px; margin-bottom: 14px; }
      h1 { margin: 0; font-size: 18px; color: #0b3b60; }
      .box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 14px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
      th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
      th { background: #f1f5f9; font-size: 11px; }
      .num { text-align: right; white-space: nowrap; }
      .tot { max-width: 280px; margin-left: auto; }
      .tot td { border: none; padding: 4px 6px; }
      .grand { font-size: 14px; font-weight: bold; color: #0b3b60; border-top: 2px solid #0b3b60 !important; }
      @media print { .no-print { display: none; } }
    </style></head><body>
    <div class="no-print" style="margin-bottom:12px; display:flex; gap:8px; justify-content:flex-end;">
      <button onclick="window.print()" style="padding:10px 16px; background:#0b3b60; color:#fff; border:none; border-radius:8px; font-weight:bold; font-size:14px;">🖨️ Stampa / Salva PDF</button>
    </div>
    <div class="top">
      <div>
        <h1>CLIMAWELL S.r.l.</h1>
        <div style="color:#475569; font-size:11px;">Via delle Tre Pietre 2/C · Firenze · Tel. 055-4289074 · info@climawell.it</div>
      </div>
      <div style="text-align:right;">
        <strong style="font-size:14px; color:#0b3b60;">${title}</strong><br>
        <span>N. <strong>${esc(doc.number)}</strong> del ${dateStr}</span><br>
        <small>Agente: ${esc(State.user?.name || 'Climawell')}</small>
      </div>
    </div>
    <div class="box">
      <strong>Spett.le ${esc(cust.name)}</strong> ${cust.code ? `(Cod. ${esc(cust.code)})` : ''}<br>
      ${esc([cust.address, [cust.postal_code, cust.city, cust.province].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}<br>
      <small>Pagamento: <strong>${esc(doc.paymentMethod || 'Concordato')}</strong>${!isOrder ? ` · Validità offerta: <strong>${doc.validityDays || 30} giorni</strong>` : ''}</small>
    </div>
    <table>
      <thead><tr><th>Codice</th><th>Descrizione</th><th class="num">Qtà</th><th class="num">Listino</th><th class="num">Sconto</th><th class="num">Netto</th></tr></thead>
      <tbody>
        ${lines.map(it => {
          const code = it.code || it.product_code || '';
          const desc = it.description || '';
          const qty = Number(it.qty || it.quantity) || 1;
          const lp = Number(it.listPrice ?? it.list_price ?? it.unit_price) || 0;
          const dLbl = formatDiscLabel(it) || '—';
          const net = it.line_total ?? it.total ?? lineNetTotal(it);
          return `<tr><td><strong>${esc(code)}</strong></td><td>${esc(desc)}</td><td class="num">${qty}</td><td class="num">${fmtEur(lp)}</td><td class="num">${esc(dLbl)}</td><td class="num"><strong>${fmtEur(net)}</strong></td></tr>`;
        }).join('')}
      </tbody>
    </table>
    <table class="tot">
      <tr><td>Imponibile Netto</td><td class="num"><strong>${fmtEur(totals.net)}</strong></td></tr>
      <tr><td>IVA 22%</td><td class="num">${fmtEur(totals.vat)}</td></tr>
      <tr><td class="grand">TOTALE</td><td class="num grand">${fmtEur(totals.grand)}</td></tr>
    </table>
    ${doc.notes ? `<div class="box"><strong>Note:</strong> ${esc(doc.notes)}</div>` : ''}
    </body></html>`);
    win.document.close();
  }

  // =====================================================================
  // TAB 3: CATALOGO & GIACENZE (SERVER-SIDE 50ms)
  // =====================================================================
  let catSearchTimer = null;

  function renderCatalogTab() {
    const main = $('mMain');
    main.innerHTML = `
      <div class="m-sticky-search">
        <div class="m-search-box">
          <span>📦</span>
          <input id="mCatSearchInput" type="search" inputmode="search" enterkeyhint="search"
                 value="${esc(State.catalogSearch)}"
                 placeholder="Cerca codice, descrizione o EAN...">
          ${State.catalogSearch ? '<button type="button" class="m-clear-btn" id="mClearCatSearch">✕</button>' : ''}
        </div>
        ${renderBrandControlsHtml('mCatBrandSelect', 'data-cbrand', State.catalogBrand)}
        <div class="m-chips" style="padding-top:6px;">
          <button type="button" class="m-chip ${State.catalogOnlyStock ? 'active' : ''}" id="mCatStockToggle">
            ${State.catalogOnlyStock ? '✅ Solo Pronta Consegna' : '📦 Tutto il Catalogo'}
          </button>
        </div>
      </div>
      <div id="mCatalogListWrap"></div>
    `;

    const inp = $('mCatSearchInput');
    inp.oninput = e => {
      State.catalogSearch = e.target.value;
      clearTimeout(catSearchTimer);
      catSearchTimer = setTimeout(() => searchCatalog(State.catalogSearch, State.catalogOnlyStock, State.catalogBrand), 200);
    };
    if ($('mClearCatSearch')) {
      $('mClearCatSearch').onclick = () => {
        State.catalogSearch = '';
        renderCatalogTab();
        searchCatalog('', State.catalogOnlyStock, State.catalogBrand);
      };
    }
    const brSel = $('mCatBrandSelect');
    if (brSel) {
      brSel.onchange = e => {
        State.catalogBrand = e.target.value;
        renderCatalogTab();
        searchCatalog(State.catalogSearch, State.catalogOnlyStock, State.catalogBrand);
      };
    }
    main.querySelectorAll('[data-cbrand]').forEach(ch => {
      ch.onclick = () => {
        State.catalogBrand = ch.dataset.cbrand;
        renderCatalogTab();
        searchCatalog(State.catalogSearch, State.catalogOnlyStock, State.catalogBrand);
      };
    });
    const clrBr = main.querySelector('[data-clear-brand="mCatBrandSelect"]');
    if (clrBr) {
      clrBr.onclick = () => {
        State.catalogBrand = 'ALL';
        renderCatalogTab();
        searchCatalog(State.catalogSearch, State.catalogOnlyStock, 'ALL');
      };
    }
    $('mCatStockToggle').onclick = () => {
      State.catalogOnlyStock = !State.catalogOnlyStock;
      renderCatalogTab();
      searchCatalog(State.catalogSearch, State.catalogOnlyStock, State.catalogBrand);
    };

    renderCatalogListOnly();
  }

  function renderCatalogListOnly() {
    const wrap = $('mCatalogListWrap');
    if (!wrap) return;
    if (State.catalogLoading) {
      wrap.innerHTML = '<div class="m-empty">⏳ Ricerca nel catalogo Plus 2000...</div>';
      return;
    }
    if (!State.catalogItems.length) {
      wrap.innerHTML = '<div class="m-empty">Nessun articolo trovato.<br><small>Digita codice, descrizione o marca.</small></div>';
      return;
    }

    wrap.innerHTML = State.catalogItems.map(p => {
      const stock = Number(p.stock_qty) || 0;
      const pill = stock > 0
        ? `<span class="m-pill ok">✓ ${stock} ${esc(p.um || 'PZ')}</span>`
        : '<span class="m-pill red">Esaurito</span>';
      return `
        <div class="m-card">
          <div class="m-card-head">
            <div style="min-width:0;">
              <div class="m-card-title" style="color:var(--brand);">${esc(p.code)}</div>
              <div style="font-size:0.86rem; margin-top:2px;">${esc(p.description)}</div>
              <div class="m-card-sub">${esc([p.brand, p.primary_location ? 'Ubic: ' + p.primary_location : '', p.barcode ? 'EAN: ' + p.barcode : ''].filter(Boolean).join(' · '))}</div>
            </div>
            ${pill}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">
            <div>
              <strong style="font-size:1rem;">${fmtEur(p.price)}</strong>
              ${p.max_discount ? `<small style="color:var(--muted); margin-left:6px;">Sc. max ${p.max_discount}%</small>` : ''}
            </div>
            <button type="button" class="m-btn primary" data-cat-add="${esc(p.code)}">+ Carrello</button>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-cat-add]').forEach(btn => {
      btn.onclick = () => {
        const prod = State.catalogItems.find(x => x.code === btn.dataset.catAdd);
        if (prod) addProductToCart(prod);
      };
    });
  }

  // =====================================================================
  // TAB 4: ULTIME PRATICHE
  // =====================================================================
  function renderDocsTab() {
    const main = $('mMain');
    main.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <small style="color:var(--muted); font-weight:700;">Ultime ${State.docs.length} pratiche</small>
        <button type="button" class="m-btn" style="padding:5px 10px; min-height:32px;" id="mRefreshDocsBtn">🔄 Aggiorna</button>
      </div>
      <div id="mDocsListWrap"></div>
    `;
    $('mRefreshDocsBtn').onclick = () => loadDocs(true);

    const wrap = $('mDocsListWrap');
    if (State.docsLoading) {
      wrap.innerHTML = '<div class="m-empty">⏳ Caricamento pratiche...</div>';
      return;
    }
    if (!State.docs.length) {
      wrap.innerHTML = '<div class="m-empty">Nessuna pratica trovata.</div>';
      return;
    }

    wrap.innerHTML = State.docs.map(d => {
      const isOrder = d.document_type === 'OCL' || d.document_type === 'order';
      const dateStr = d.created_at ? new Date(d.created_at).toLocaleDateString('it-IT') : '';
      const plusTag = d.plus_doc_id ? `<span class="m-pill ok">Plus #${esc(d.plus_doc_id)}</span>` : `<span class="m-pill neutral">${esc(d.status || 'Inviato')}</span>`;
      return `
        <div class="m-card" style="cursor:pointer;" data-open-doc="${esc(d.number)}">
          <div class="m-card-head">
            <div style="min-width:0;">
              <div class="m-card-title">${isOrder ? '📦' : '📄'} ${esc(d.number)}</div>
              <div class="m-card-sub">${esc(d.customer_name || 'Cliente')} · ${dateStr}</div>
            </div>
            ${plusTag}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px;">
            <small style="color:var(--muted);">Cod. ${esc(d.customer_code || '—')}</small>
            <strong style="font-size:0.98rem; color:var(--brand);">${fmtEur(d.total)}</strong>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-open-doc]').forEach(el => {
      el.onclick = () => openDocSheet(el.dataset.openDoc);
    });
  }

  async function openDocSheet(docNumber) {
    const doc = State.docs.find(d => String(d.number) === String(docNumber));
    if (!doc) return;
    const isOffer = doc.document_type !== 'OCL' && doc.document_type !== 'order';

    const host = $('mSheetHost');
    host.innerHTML = `
      <div class="m-sheet-backdrop" id="mDocSheetActive">
        <div class="m-sheet">
          <div class="m-sheet-head">
            <div>
              <strong>${isOffer ? '📄' : '📦'} ${esc(doc.number)}</strong>
              <small style="display:block; color:var(--muted);">${esc(doc.customer_name || '')}</small>
            </div>
            <button type="button" class="m-clear-btn" id="mCloseDocSheet">✕</button>
          </div>
          <div class="m-sheet-body" id="mDocSheetLines">⏳ Caricamento righe...</div>
          <div class="m-sheet-foot">
            <button type="button" class="m-btn" id="mDocSheetPdfBtn">🖨️ PDF</button>
            ${isOffer ? '<button type="button" class="m-btn success grow" id="mDocConvertOrderBtn">📦 Converti in Ordine</button>' : ''}
            <button type="button" class="m-btn primary ${isOffer ? '' : 'grow'}" id="mDocSheetCloseBtn">Chiudi</button>
          </div>
        </div>
      </div>
    `;
    $('mCloseDocSheet').onclick = closeSheet;
    $('mDocSheetCloseBtn').onclick = closeSheet;
    $('mDocSheetActive').onclick = e => { if (e.target.id === 'mDocSheetActive') closeSheet(); };

    const lines = await window.ClwData.getDocumentLines(docNumber);
    const body = $('mDocSheetLines');
    if (!body) return;

    $('mDocSheetPdfBtn').onclick = () => openOfferPrintPreview({
      docType: isOffer ? 'offer' : 'order',
      number: doc.number,
      customer_code: doc.customer_code,
      customer_name: doc.customer_name,
      lines,
      subtotal: Number(doc.subtotal) || 0,
      total: Number(doc.total) || 0,
      notes: doc.notes || ''
    });

    const convBtn = $('mDocConvertOrderBtn');
    if (convBtn && window.ClwData && typeof window.ClwData.convertOfferToOrder === 'function') {
      convBtn.onclick = async () => {
        if (!confirm(`Vuoi convertire l'offerta ${doc.number} in ORDINE definitivo?`)) return;
        convBtn.disabled = true;
        convBtn.textContent = '⏳ Conversione...';
        try {
          await window.ClwData.convertOfferToOrder(doc.number);
          showToast('Offerta convertita in Ordine!');
          closeSheet();
          loadDocs(true);
        } catch (err) {
          alert('Errore conversione: ' + (err.message || err));
          convBtn.disabled = false;
          convBtn.textContent = '📦 Converti in Ordine';
        }
      };
    }

    body.innerHTML = `
      <div style="margin-bottom:10px; font-size:0.84rem;">
        <div>Stato: <strong>${esc(doc.status || 'Inviato')}</strong>${doc.plus_doc_id ? ` · Rif. Plus: <strong>#${esc(doc.plus_doc_id)}</strong>` : ''}</div>
        <div>Totale: <strong style="color:var(--brand);">${fmtEur(doc.total)}</strong> (Imponibile ${fmtEur(doc.subtotal)})</div>
        ${doc.notes ? `<div style="margin-top:4px; color:var(--muted);">Note: ${esc(doc.notes)}</div>` : ''}
      </div>
      ${lines.length ? `
        <table class="m-mini-table">
          <thead><tr><th>Articolo</th><th style="text-align:right;">Qtà</th><th style="text-align:right;">Netto</th></tr></thead>
          <tbody>
            ${lines.map(l => `
              <tr>
                <td><strong>${esc(l.product_code || '')}</strong><br><small style="color:var(--muted);">${esc(l.description || '')}</small></td>
                <td style="text-align:right;">${l.quantity || 1}</td>
                <td style="text-align:right; font-weight:700;">${fmtEur(l.line_total || l.total || 0)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '<div class="m-empty" style="padding:12px;">Nessuna riga di dettaglio trovata.</div>'}
    `;
  }

  // =====================================================================
  // AVVIO & LOGIN
  // =====================================================================
  function showApp(user) {
    State.user = user;
    $('mLoginScreen').classList.add('hidden');
    $('mAppShell').classList.remove('hidden');

    const ag = getUserAgentCode(user);
    $('mHeaderUser').textContent = `${user.name || user.username}${ag ? ' · Agente ' + ag : ' · Amministrazione'}`;

    loadDraft();
    switchTab('clients');
  }

  function showLogin() {
    $('mAppShell').classList.add('hidden');
    $('mLoginScreen').classList.remove('hidden');
  }

  function init() {
    initKeyboardDetector();

    document.querySelectorAll('.m-nav-item').forEach(btn => {
      btn.onclick = () => switchTab(btn.dataset.tab);
    });

    $('mLogoutBtn').onclick = () => {
      localStorage.removeItem('oa_session_user');
      localStorage.removeItem('clw_current_user');
      State.user = null;
      State.clients = [];
      State.docs = [];
      showLogin();
    };

    $('mLoginForm').onsubmit = async e => {
      e.preventDefault();
      const errEl = $('mLoginErr');
      const btn = $('mLoginBtn');
      errEl.classList.add('hidden');
      btn.disabled = true;
      btn.textContent = '⏳ Accesso...';
      try {
        const res = await window.ClwData.login($('mLoginUser').value, $('mLoginPass').value);
        if (res && res.success && res.user) {
          showApp(res.user);
        } else {
          errEl.textContent = (res && res.message) || 'Credenziali non valide.';
          errEl.classList.remove('hidden');
        }
      } catch (err) {
        errEl.textContent = 'Errore di connessione: ' + (err.message || err);
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔓 Accedi';
      }
    };

    const existing = getStoredUser();
    if (existing) {
      showApp(existing);
    } else {
      showLogin();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
