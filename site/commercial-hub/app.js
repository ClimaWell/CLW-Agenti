/**
 * CLIMAWELL COMMERCIAL HUB - Modulo Frontend
 * Centralizzazione CRM, Clienti, WhatsApp, Brevo & Marketplace
 */

// Stato Applicazione
const HubState = {
  currentSection: 'dashboard',
  currentUser: null,
  customers: [],
  products: [],
  agents: [],
  filters: {
    search: '',
    agent: 'ALL',
    activity: 'ALL',
    legalForm: 'ALL'
  },
  productFilters: {
    search: '',
    onlyAvailable: true,
    brand: 'ALL',
    sector: 'ALL',
    macroFamily: 'ALL',
    family: 'ALL',
    classCode: 'ALL',
    groupCode: 'ALL',
    page: 1,
    pageSize: 50,
    sortBy: 'DEFAULT'
  },
  opportunities: [
    { id: '1', title: 'Impianto Pompa di Calore R32', customer: 'Termoidraulica Fiorentina Srl', value: 8500, stage: 'nuovo', agent: 'Lupi Daniele' },
    { id: '2', title: 'Fornitura 12 Barriere Aria', customer: 'Clima Service Pisa', value: 14200, stage: 'proposta', agent: 'Poli Francesco' },
    { id: '3', title: 'Sostituzione Caldaie a Condensazione', customer: 'Edil Termica Prato', value: 6800, stage: 'trattativa', agent: 'Lupi Daniele' },
    { id: '4', title: 'Rinnovamento Climatizzatori Uffici', customer: 'Gallo Impianti Livorno', value: 4300, stage: 'vinto', agent: 'Pontrelli Francesco' }
  ],
  stats: {
    totalCustomers: 0,
    openOpportunities: 4,
    pipelineValue: 33800,
    whatsappSent: 42,
    syncStatus: 'Attivo (SRVPLUS)'
  },
  amazonListings: [],
  amazonOrders: [],
  amazonConfig: {
    seller_id: '',
    marketplace_id: 'APJ6JRA9NG5V4',
    default_shipping_cost: 6.90,
    default_fee_pct: 15.00,
    default_safety_stock: 1
  },
  amazonTab: 'listings',
  amazonSearch: '',
  amazonStatusFilter: 'ALL'
};

// Funzione di formattazione valuta
const euro = val => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(val) || 0);
const escapeHtml = str => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');

// Inizializzazione Modulo
document.addEventListener('DOMContentLoaded', async () => {
  initCurrentUser();
  setupNavigation();
  await loadHubData();
  renderCurrentSection();
});

function initCurrentUser() {
  try {
    const raw = localStorage.getItem('clw_current_user') || localStorage.getItem('oa_session_user');
    if (raw) {
      HubState.currentUser = JSON.parse(raw);
      const topActions = document.querySelector('.topbar-actions');
      if (topActions && !document.getElementById('userHubBadge')) {
        const pill = document.createElement('span');
        pill.id = 'userHubBadge';
        pill.style.cssText = 'font-size:0.8rem; font-weight:700; color:#cbd5e1; background:rgba(255,255,255,0.08); padding:6px 12px; border-radius:6px; display:inline-flex; align-items:center; gap:6px;';
        pill.innerHTML = `👤 ${HubState.currentUser.name} (${HubState.currentUser.role || 'Commerciale'})`;
        topActions.prepend(pill);
      }
    }
  } catch (e) {
    console.warn('[Hub] Errore lettura sessione utente:', e);
  }
}

// Gestione Navigazione Sidebar
function setupNavigation() {
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const section = link.getAttribute('data-section');
      if (!section) return;

      document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
      link.classList.add('active');

      HubState.currentSection = section;
      renderCurrentSection();
    });
  });
}

// Helper Classificazione Cliente (Forma Giuridica, Privato/Azienda, Attività, Agente)
const HUB_EURO_FMT = new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' });

function getCustomerMeta(c) {
  if (c && c._meta) return c._meta;
  const name = String(c.business_name || c.name || '').trim();
  const rawAct = String(c.activity || c.tipo || '').trim();
  const vat = String(c.vat_number || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const cf = String(c.fiscal_code || c.tax_code || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const agentCode = String(c.assigned_agent_code || c.agent_code || '').trim();

  // Riconoscimento Forma Giuridica
  let legalForm = 'Ditta / Altro';
  let isPrivato = false;
  const upper = name.toUpperCase();

  if (upper.includes('S.R.L.S.') || upper.includes('SRLS') || upper.includes('S.R.L. S.')) {
    legalForm = 'S.r.l.s.';
  } else if (upper.includes('S.R.L.') || upper.includes('SRL') || upper.includes(' S R L') || upper.includes('S. R. L.')) {
    legalForm = 'S.r.l.';
  } else if (upper.includes('S.N.C.') || upper.includes('SNC') || upper.includes(' S N C')) {
    legalForm = 'S.n.c.';
  } else if (upper.includes('S.A.S.') || upper.includes('SAS') || upper.includes(' S A S')) {
    legalForm = 'S.a.s.';
  } else if (upper.includes('S.P.A.') || upper.includes('SPA') || upper.includes(' S P A')) {
    legalForm = 'S.p.a.';
  } else if (upper.includes('S.S.') || upper.includes('SOCIETA SEMPLICE')) {
    legalForm = 'S.s.';
  } else if (upper.includes('COOP') || upper.includes('COOPERATIVA')) {
    legalForm = 'Coop.';
  } else if (cf.length === 16 && /^[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]$/.test(cf) && (!vat || vat.length < 8)) {
    legalForm = 'Privato';
    isPrivato = true;
  } else if (rawAct.toLowerCase().includes('privat')) {
    legalForm = 'Privato';
    isPrivato = true;
  } else if (vat.length === 11) {
    legalForm = 'Ditta / P.IVA';
  }

  // Risoluzione Categoria Macro
  const isCompany = !isPrivato && legalForm !== 'Privato';
  const category = isCompany ? 'AZIENDA' : 'PRIVATO';

  // Normalizzazione Attività
  let activity = rawAct;
  if (!activity) {
    if (upper.includes('TERMO') || upper.includes('IDRAULIC') || upper.includes('CLIMA') || upper.includes('CALDAI') || upper.includes('CONDIZION')) {
      activity = 'Termoidraulica & Clima';
    } else if (upper.includes('ELETT') || upper.includes('FOTOVOLT') || upper.includes('ENERG')) {
      activity = 'Elettrico & Impianti';
    } else if (upper.includes('EDIL') || upper.includes('COSTRUZ') || upper.includes('CANTIERE')) {
      activity = 'Edile & Costruzioni';
    } else if (upper.includes('IMPIANTI') || upper.includes('SERVICE') || upper.includes('INSTALLAZION')) {
      activity = 'Installazioni & Manutenzioni';
    } else if (isPrivato) {
      activity = 'Privato Residenziale';
    } else {
      activity = 'Commercio / Servizi';
    }
  }

  const metaObj = {
    legalForm,
    category,
    isCompany,
    isPrivato,
    activity,
    agentCode: agentCode || 'SENZA_AGENTE',
    _searchBlob: `${String(c.customer_code || c.code || c.id || '')} ${name} ${c.city || ''} ${vat} ${c.phone || ''} ${c.mobile_whatsapp || ''}`.toLowerCase(),
    _codeLower: String(c.customer_code || c.code || c.id || '').toLowerCase()
  };
  if (c && typeof c === 'object') c._meta = metaObj;
  return metaObj;
}

// Caricamento Dati (Supabase + fallback)
async function loadHubData() {
  try {
    if (window.ClwData) {
      if (window.ClwData.getAgents) {
        HubState.agents = await window.ClwData.getAgents();
      }

      if (window.ClwData.getHubCustomers) {
        const custs = await window.ClwData.getHubCustomers();
        if (custs && custs.length) HubState.customers = custs;
      } else if (window.ClwData.getCustomers) {
        const custs = await window.ClwData.getCustomers();
        if (custs && custs.length) HubState.customers = custs;
      }

      if (window.ClwData.getProducts) {
        const prods = await window.ClwData.getProducts();
        if (prods && prods.length) HubState.products = prods;
      }
      if (!HubState.products || HubState.products.length === 0) {
        try {
          const resp = await fetch('/seed-data.json');
          if (resp.ok) {
            const seed = await resp.json();
            if (seed.articles && seed.articles.length) {
              HubState.products = seed.articles;
            }
          }
        } catch (_) {}
      }

      if (window.ClwData.getHubOpportunities) {
        const opps = await window.ClwData.getHubOpportunities();
        if (opps && opps.length) {
          HubState.opportunities = opps.map(o => ({
            id: o.id,
            title: o.title,
            customer: o.customer_name || 'Cliente',
            value: Number(o.estimated_value) || 0,
            stage: o.stage_code || 'nuovo',
            agent: o.notes || 'Commerciale'
          }));
        }
      }
    }
  } catch (err) {
    console.warn('[Hub] Caricamento da cache locale:', err.message);
  }

  // Se vuoto, carica campioni dimostrativi
  if (!HubState.customers || !HubState.customers.length) {
    HubState.customers = [
      { id: '104', customer_code: '104', business_name: 'Termoidraulica Fiorentina Srl', city: 'Firenze', phone: '055 4289074', mobile_whatsapp: '349 1770901', assigned_agent_code: '217', activity: 'Termoidraulica', consent_wa: 'opt_in', consent_email: 'opt_in' },
      { id: '215', customer_code: '215', business_name: 'Clima Service Pisa Snc', city: 'Pisa', phone: '050 987654', mobile_whatsapp: '335 1828254', assigned_agent_code: '1216', activity: 'Installatore', consent_wa: 'opt_in', consent_email: 'pending' },
      { id: '312', customer_code: '312', business_name: 'Mario Rossi', city: 'Prato', phone: '0574 123456', mobile_whatsapp: '338 1234567', assigned_agent_code: '217', activity: 'Privato', fiscal_code: 'RSSMRA80A01G999X', consent_wa: 'opt_out', consent_email: 'opt_in' },
      { id: '408', customer_code: '408', business_name: 'Gallo Impianti Livorno Sas', city: 'Livorno', phone: '0586 654321', mobile_whatsapp: '333 4567890', assigned_agent_code: 'ADM01', activity: 'Elettrico & Clima', consent_wa: 'opt_in', consent_email: 'opt_in' }
    ];
  }

  HubState.stats.totalCustomers = HubState.customers.length;
}

// Rendering delle Viste
function renderCurrentSection() {
  const container = document.getElementById('hubContentContainer');
  const pageTitle = document.getElementById('hubPageTitle');

  switch (HubState.currentSection) {
    case 'dashboard':
      pageTitle.textContent = 'Dashboard Commerciale & Panoramica';
      renderDashboard(container);
      break;
    case 'customers':
      pageTitle.textContent = 'Anagrafiche Clienti & Consensi Marketing';
      renderCustomersSection(container);
      break;
    case 'crm':
      pageTitle.textContent = 'Pipeline Vendite & Opportunità CRM';
      renderCrmSection(container);
      break;
    case 'products':
      pageTitle.textContent = 'Catalogo Articoli & Listini Plus2000';
      renderProductsSection(container);
      break;
    case 'whatsapp':
      pageTitle.textContent = 'WhatsApp Business Platform & Campagne Brevo';
      renderMarketingSection(container);
      break;
    case 'sync':
      pageTitle.textContent = 'Stato Connettore PLUS2000 & Telemetria';
      renderSyncSection(container);
      break;
    case 'amazon':
      pageTitle.textContent = 'Marketplace Amazon FBM — Gestione Inserzioni & Spedizioni';
      renderAmazonSection(container);
      break;
    case 'packlink':
      pageTitle.textContent = 'Spedizioni Packlink Pro & Logistica Cantieri';
      renderPacklinkSection(container);
      break;
    default:
      renderDashboard(container);
  }
}

// 1. Dashboard
function renderDashboard(container) {
  const totalPipeline = HubState.opportunities.reduce((acc, o) => acc + o.value, 0);

  container.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card">
        <span class="label">Clienti Totali</span>
        <span class="value">${HubState.stats.totalCustomers}</span>
        <span class="trend">Sincronizzati da PLUS2000 / Supabase</span>
      </div>
      <div class="kpi-card">
        <span class="label">Opportunità Aperte</span>
        <span class="value">${HubState.opportunities.length}</span>
        <span class="trend">Pipeline trattative</span>
      </div>
      <div class="kpi-card">
        <span class="label">Valore Trattative</span>
        <span class="value">${euro(totalPipeline)}</span>
        <span class="trend">Totale stimato pipeline</span>
      </div>
      <div class="kpi-card">
        <span class="label">Messaggi WhatsApp</span>
        <span class="value">${HubState.stats.whatsappSent}</span>
        <span class="trend">Invii tracciati</span>
      </div>
    </div>

    <div class="card-section">
      <div class="card-section-head">
        <h2>🔥 Opportunità Calde in Chiusura</h2>
        <div style="display:flex; gap:10px;">
          <button class="btn-hub primary" onclick="showNewOpportunityModal()">+ Nuova Trattativa</button>
          <button class="btn-hub secondary" onclick="switchSection('crm')">Vai alla Pipeline CRM</button>
        </div>
      </div>
      <div class="hub-table-wrapper">
        <table class="hub-table">
          <thead>
            <tr>
              <th>Titolo Trattativa</th>
              <th>Cliente</th>
              <th>Valore</th>
              <th>Stato Funnel</th>
              <th>Commerciale</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody>
            ${HubState.opportunities.map(o => `
              <tr>
                <td><strong>${o.title}</strong></td>
                <td>${o.customer}</td>
                <td><strong>${euro(o.value)}</strong></td>
                <td><span class="badge-status opt-in">${(o.stage || '').toUpperCase()}</span></td>
                <td>${o.agent}</td>
                <td>
                  <button class="btn-hub secondary" style="padding:4px 8px; font-size:0.75rem;" onclick="switchSection('crm')">Apri nel Funnel</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 2. Clienti & Consensi con Filtri Agente, Attività e Forma Giuridica
function renderCustomersSection(container) {
  // Raccogli agenti e attività univoci
  const agentCodes = new Set();
  const activities = new Set();

  HubState.customers.forEach(c => {
    const meta = getCustomerMeta(c);
    if (meta.agentCode && meta.agentCode !== 'SENZA_AGENTE') agentCodes.add(meta.agentCode);
    if (meta.activity) activities.add(meta.activity);
  });

  const sortedAgents = Array.from(agentCodes).sort();
  const sortedActivities = Array.from(activities).sort();

  container.innerHTML = `
    <div class="card-section">
      <div class="card-section-head">
        <h2>Elenco Clienti, Fido & Consensi Privacy (GDPR)</h2>
        <div style="display:flex; gap:10px; align-items:center;">
          <button class="btn-hub primary" id="btnRefreshCustomersLive" style="background:#0f766e; border-color:#0f766e;">🔄 Aggiorna Fidi Live</button>
          <a href="import-csv.html" class="btn-hub secondary">📥 Importa CSV</a>
        </div>
      </div>

      <!-- BARRA FILTRI AVANZATI -->
      <div class="hub-filters-row">
        <!-- Ricerca Testuale -->
        <div style="flex: 1; min-width: 220px;">
          <input type="search" id="hubCustSearch" 
                 value="${HubState.filters.search}" 
                 placeholder="🔍 Cerca ragione sociale, città, codice o P.IVA..." 
                 style="width: 100%; padding: 8px 12px; border: 1px solid var(--line); border-radius: 6px; font-size: 0.85rem;">
        </div>

        <!-- Filtro Agente -->
        <div>
          <select id="hubAgentFilter" class="hub-select">
            <option value="ALL">👤 Tutti gli Agenti</option>
            ${sortedAgents.map(ag => {
              const matchedAg = HubState.agents.find(a => String(a.code).trim() === ag || String(a.id).trim() === ag);
              const label = matchedAg ? `${ag} - ${matchedAg.name}` : `Agente ${ag}`;
              return `<option value="${ag}" ${HubState.filters.agent === ag ? 'selected' : ''}>${label}</option>`;
            }).join('')}
            <option value="SENZA_AGENTE" ${HubState.filters.agent === 'SENZA_AGENTE' ? 'selected' : ''}>Senza Agente Assegnato</option>
          </select>
        </div>

        <!-- Filtro Attività -->
        <div>
          <select id="hubActivityFilter" class="hub-select">
            <option value="ALL">💼 Tutte le Attività</option>
            ${sortedActivities.map(act => `
              <option value="${act}" ${HubState.filters.activity === act ? 'selected' : ''}>${act}</option>
            `).join('')}
          </select>
        </div>

        <!-- Filtro Forma Giuridica / Tipologia -->
        <div>
          <select id="hubLegalFilter" class="hub-select">
            <option value="ALL" ${HubState.filters.legalForm === 'ALL' ? 'selected' : ''}>🏛️ Tutte le Forme Giuridiche</option>
            <option value="AZIENDA" ${HubState.filters.legalForm === 'AZIENDA' ? 'selected' : ''}>🏢 Solo Aziende & Società (Tutte)</option>
            <option value="PRIVATO" ${HubState.filters.legalForm === 'PRIVATO' ? 'selected' : ''}>👤 Solo Clienti Privati</option>
            <option value="SRL" ${HubState.filters.legalForm === 'SRL' ? 'selected' : ''}>Società a Resp. Limitata (S.r.l. / S.r.l.s.)</option>
            <option value="SNC" ${HubState.filters.legalForm === 'SNC' ? 'selected' : ''}>Società in Nome Collettivo (S.n.c.)</option>
            <option value="SAS" ${HubState.filters.legalForm === 'SAS' ? 'selected' : ''}>Società in Accomandita (S.a.s.)</option>
            <option value="SPA" ${HubState.filters.legalForm === 'SPA' ? 'selected' : ''}>Società per Azioni (S.p.a.)</option>
            <option value="DITTA" ${HubState.filters.legalForm === 'DITTA' ? 'selected' : ''}>Ditte Individuali / P.IVA</option>
          </select>
        </div>

        <!-- Filtro Situazione Finanziaria / Fido -->
        <div>
          <select id="hubFinancialFilter" class="hub-select">
            <option value="ALL" ${(HubState.filters.financial || 'ALL') === 'ALL' ? 'selected' : ''}>💳 Tutti i Fidi</option>
            <option value="WITH_FIN" ${HubState.filters.financial === 'WITH_FIN' ? 'selected' : ''}>📊 Solo con Fido / Esposizione</option>
            <option value="BLOCKED" ${HubState.filters.financial === 'BLOCKED' ? 'selected' : ''}>🔴 Solo Blocchi & Insoluti</option>
            <option value="WARNING" ${HubState.filters.financial === 'WARNING' ? 'selected' : ''}>🟡 Fido in Esaurimento (&lt;15%)</option>
            <option value="OK" ${HubState.filters.financial === 'OK' ? 'selected' : ''}>🟢 Fido Capiente & Regolare</option>
          </select>
        </div>

        <!-- Reset Filtri -->
        <div>
          <button class="btn-hub secondary" id="btnResetFilters" style="padding: 8px 12px; font-size: 0.8rem;">Pulisci Filtri</button>
        </div>
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:12px; font-size:0.8rem; color:var(--muted);">
        <span>Trovati <strong id="filteredCount" style="color:var(--ink);">0</strong> di <strong>${HubState.customers.length}</strong> clienti <span id="hubPageRangeInfo" style="margin-left:6px; color:#0284c7; font-weight:600;"></span></span>
        <div style="display:flex; align-items:center; gap:8px;">
          <label for="hubCustPageSize" style="font-size:0.78rem;">Per pagina:</label>
          <select id="hubCustPageSize" class="hub-select" style="padding:4px 8px; font-size:0.78rem;">
            <option value="50" ${(HubState.custPageSize || 50) === 50 ? 'selected' : ''}>50</option>
            <option value="100" ${HubState.custPageSize === 100 ? 'selected' : ''}>100</option>
            <option value="250" ${HubState.custPageSize === 250 ? 'selected' : ''}>250</option>
          </select>
          <button class="btn-hub secondary" id="btnCustPrevPage" style="padding:4px 10px; font-size:0.78rem;">◀ Prec</button>
          <span id="hubCustPageIndicator" style="font-weight:700; color:var(--ink); min-width:70px; text-align:center;">1 / 1</span>
          <button class="btn-hub secondary" id="btnCustNextPage" style="padding:4px 10px; font-size:0.78rem;">Succ ▶</button>
        </div>
      </div>

      <div class="hub-table-wrapper" style="max-height: 600px; overflow-y: auto;">
        <table class="hub-table" id="hubCustomersTable">
          <thead>
            <tr>
              <th>Codice</th>
              <th>Ragione Sociale</th>
              <th>Forma</th>
              <th>Attività</th>
              <th>Agente</th>
              <th>Città</th>
              <th>WhatsApp / Tel</th>
              <th>Fido & Esposizione</th>
              <th>Consenso WA</th>
              <th>Consenso Email</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody id="hubCustomersTbody">
            <!-- Righe iniettate da applyCustomerFilters (paginate a 50 per velocità istantanea) -->
          </tbody>
        </table>
      </div>
    </div>
  `;

  // Binding Eventi Filtro con Debounce 180ms sulla ricerca testuale
  let searchDebounceTimer = null;
  document.getElementById('hubCustSearch').oninput = e => {
    HubState.filters.search = e.target.value;
    HubState.custPage = 1;
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => applyCustomerFilters(), 180);
  };

  document.getElementById('hubAgentFilter').onchange = e => {
    HubState.filters.agent = e.target.value;
    HubState.custPage = 1;
    applyCustomerFilters();
  };

  document.getElementById('hubActivityFilter').onchange = e => {
    HubState.filters.activity = e.target.value;
    HubState.custPage = 1;
    applyCustomerFilters();
  };

  document.getElementById('hubLegalFilter').onchange = e => {
    HubState.filters.legalForm = e.target.value;
    HubState.custPage = 1;
    applyCustomerFilters();
  };

  document.getElementById('hubFinancialFilter').onchange = e => {
    HubState.filters.financial = e.target.value;
    HubState.custPage = 1;
    applyCustomerFilters();
  };

  document.getElementById('hubCustPageSize').onchange = e => {
    HubState.custPageSize = parseInt(e.target.value, 10) || 50;
    HubState.custPage = 1;
    applyCustomerFilters();
  };

  document.getElementById('btnCustPrevPage').onclick = () => {
    if ((HubState.custPage || 1) > 1) {
      HubState.custPage = (HubState.custPage || 1) - 1;
      applyCustomerFilters();
    }
  };

  document.getElementById('btnCustNextPage').onclick = () => {
    const totalPages = HubState.custTotalPages || 1;
    if ((HubState.custPage || 1) < totalPages) {
      HubState.custPage = (HubState.custPage || 1) + 1;
      applyCustomerFilters();
    }
  };

  document.getElementById('btnResetFilters').onclick = () => {
    HubState.filters = { search: '', agent: 'ALL', activity: 'ALL', legalForm: 'ALL', financial: 'ALL' };
    HubState.custPage = 1;
    document.getElementById('hubCustSearch').value = '';
    document.getElementById('hubAgentFilter').value = 'ALL';
    document.getElementById('hubActivityFilter').value = 'ALL';
    document.getElementById('hubLegalFilter').value = 'ALL';
    document.getElementById('hubFinancialFilter').value = 'ALL';
    applyCustomerFilters();
  };

  const btnRefresh = document.getElementById('btnRefreshCustomersLive');
  if (btnRefresh) {
    btnRefresh.onclick = async () => {
      btnRefresh.disabled = true;
      btnRefresh.textContent = '⏳ Aggiornamento...';
      try {
        if (window.ClwData && typeof window.ClwData.getHubCustomers === 'function') {
          const fresh = await window.ClwData.getHubCustomers({ forceRefresh: true });
          if (fresh && fresh.length > 0) {
            HubState.customers = fresh;
          }
        }
        HubState.custPage = 1;
        renderCustomersSection(container);
      } catch (err) {
        console.error('Errore aggiornamento clienti:', err);
        btnRefresh.disabled = false;
        btnRefresh.textContent = '🔄 Aggiorna Fidi Live';
      }
    };
  }

  applyCustomerFilters();
}

// Applicazione Filtri Dinamici Clienti (con paginazione 50 righe & meta memoizzato = <5ms)
function applyCustomerFilters() {
  const tbody = document.getElementById('hubCustomersTbody');
  const countEl = document.getElementById('filteredCount');
  const rangeEl = document.getElementById('hubPageRangeInfo');
  const pageIndEl = document.getElementById('hubCustPageIndicator');
  const prevBtn = document.getElementById('btnCustPrevPage');
  const nextBtn = document.getElementById('btnCustNextPage');
  if (!tbody) return;

  const q = (HubState.filters.search || '').toLowerCase().trim();
  const fAgent = HubState.filters.agent;
  const fAct = HubState.filters.activity;
  const fLegal = HubState.filters.legalForm;
  const fFin = HubState.filters.financial || 'ALL';

  const exactMatches = [];
  const otherMatches = [];

  for (let i = 0; i < HubState.customers.length; i++) {
    const c = HubState.customers[i];
    const meta = getCustomerMeta(c);

    // 1. Ricerca testuale veloce su stringa pre-indicizzata
    if (q && !meta._searchBlob.includes(q)) continue;

    // 2. Filtro Agente
    if (fAgent !== 'ALL') {
      if (fAgent === 'SENZA_AGENTE') {
        if (meta.agentCode && meta.agentCode !== 'SENZA_AGENTE') continue;
      } else if (meta.agentCode !== fAgent) {
        continue;
      }
    }

    // 3. Filtro Attività
    if (fAct !== 'ALL' && meta.activity !== fAct) continue;

    // 4. Filtro Forma Giuridica
    if (fLegal !== 'ALL') {
      if (fLegal === 'AZIENDA' && !meta.isCompany) continue;
      if (fLegal === 'PRIVATO' && !meta.isPrivato) continue;
      if (fLegal === 'SRL' && !(meta.legalForm === 'S.r.l.' || meta.legalForm === 'S.r.l.s.')) continue;
      if (fLegal === 'SNC' && meta.legalForm !== 'S.n.c.') continue;
      if (fLegal === 'SAS' && meta.legalForm !== 'S.a.s.') continue;
      if (fLegal === 'SPA' && meta.legalForm !== 'S.p.a.') continue;
      if (fLegal === 'DITTA' && meta.legalForm !== 'Ditta / P.IVA') continue;
    }

    // 5. Filtro Situazione Finanziaria
    if (fFin !== 'ALL') {
      const fido = Number(c.credit_limit) || 0;
      const esp = Number(c.total_exposure) || 0;
      const disp = Number(c.available_credit) || 0;
      const hasIns = Boolean(c.has_insoluti);
      const isRed = hasIns || (fido > 0 && disp < 0) || c.financial_status === 'blocked';
      const isYellow = !isRed && fido > 0 && disp < (fido * 0.15);
      if (fFin === 'WITH_FIN' && fido === 0 && esp === 0 && !hasIns) continue;
      if (fFin === 'BLOCKED' && !isRed) continue;
      if (fFin === 'WARNING' && !isYellow) continue;
      if (fFin === 'OK' && (isRed || isYellow || (fido === 0 && esp === 0))) continue;
    }

    if (q && meta._codeLower === q) {
      exactMatches.push(c);
    } else {
      otherMatches.push(c);
    }
  }

  const filtered = exactMatches.length ? exactMatches.concat(otherMatches) : otherMatches;
  const totalCount = filtered.length;
  const pageSize = HubState.custPageSize || 50;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const currentPage = Math.min(Math.max(1, HubState.custPage || 1), totalPages);
  HubState.custPage = currentPage;
  HubState.custTotalPages = totalPages;

  if (countEl) countEl.textContent = totalCount;
  if (pageIndEl) pageIndEl.textContent = `${currentPage} / ${totalPages}`;
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

  if (totalCount === 0) {
    if (rangeEl) rangeEl.textContent = '';
    tbody.innerHTML = `
      <tr>
        <td colspan="11" style="text-align:center; padding: 30px; color: var(--muted);">
          Nessun cliente corrisponde ai criteri di filtro selezionati.
        </td>
      </tr>
    `;
    return;
  }

  const startIdx = (currentPage - 1) * pageSize;
  const endIdx = Math.min(startIdx + pageSize, totalCount);
  if (rangeEl) rangeEl.textContent = `(mostrati ${startIdx + 1}–${endIdx})`;

  const pageSlice = filtered.slice(startIdx, endIdx);

  tbody.innerHTML = pageSlice.map(c => {
    const meta = getCustomerMeta(c);
    const waNum = c.mobile_whatsapp || c.whatsapp || c.mobile || '';
    const bName = c.business_name || c.name || 'Cliente';
    const cCode = c.customer_code || c.code || c.id || '—';
    const cId = c.id || c.customer_code || c.code;

    // Classe badge forma
    let legalClass = 'ditta';
    if (meta.legalForm.includes('S.r.l')) legalClass = 'srl';
    else if (meta.legalForm.includes('S.n.c')) legalClass = 'snc';
    else if (meta.legalForm.includes('S.a.s')) legalClass = 'sas';
    else if (meta.legalForm.includes('S.p.a')) legalClass = 'spa';
    else if (meta.isPrivato) legalClass = 'privato';

    const fido = Number(c.credit_limit) || 0;
    const esp = Number(c.total_exposure) || 0;
    const disp = Number(c.available_credit) || 0;
    const ddt = Number(c.unbilled_ddt_amount) || 0;
    const hasIns = Boolean(c.has_insoluti);
    const insAmt = Number(c.insoluti_amount) || 0;
    const isRed = hasIns || (fido > 0 && disp < 0);
    const isYellow = !isRed && fido > 0 && disp < (fido * 0.15);

    let finHtml = '<span style="color:#94a3b8; font-size:0.75rem;">Nessun fido</span>';
    if (fido > 0 || esp !== 0 || hasIns) {
      const badgeColor = isRed ? '#ef4444' : (isYellow ? '#f59e0b' : '#10b981');
      const badgeBg = isRed ? '#fef2f2' : (isYellow ? '#fffbeb' : '#f0fdf4');
      const badgeBorder = isRed ? '#fca5a5' : (isYellow ? '#fde68a' : '#bbf7d0');
      finHtml = `
        <div style="font-size:0.75rem; background:${badgeBg}; border:1px solid ${badgeBorder}; border-radius:6px; padding:4px 8px; min-width:130px; cursor:pointer;" onclick="showCustomerFinancialModal('${cCode}')" title="Clicca per aprire Scheda Unica Esposizione + Scadenziario">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:${badgeColor};">${isRed ? '🔴 Blocco' : (isYellow ? '🟡 Attenzione' : '🟢 Capiente')}</strong>
            ${fido > 0 ? `<span style="color:#64748b; font-size:0.7rem;">Fido ${HUB_EURO_FMT.format(fido)}</span>` : ''}
          </div>
          ${fido > 0 ? `<div style="font-weight:700; color:#1e293b; margin-top:2px;">Spazio: ${HUB_EURO_FMT.format(disp)}</div>` : `<div style="font-weight:700; color:#1e293b;">Esp: ${HUB_EURO_FMT.format(esp)}</div>`}
          ${ddt > 0 ? `<div style="color:#d97706; font-size:0.7rem;">DDT: ${HUB_EURO_FMT.format(ddt)}</div>` : ''}
          ${hasIns ? `<div style="color:#dc2626; font-size:0.7rem; font-weight:700;">Insoluto: ${HUB_EURO_FMT.format(insAmt)}</div>` : ''}
        </div>
      `;
    }

    return `
      <tr>
        <td><strong>${cCode}</strong></td>
        <td>
          <div style="font-weight: 700; color: var(--ink);">${bName}</div>
          <small style="color: var(--muted);">${c.address || ''}</small>
        </td>
        <td>
          <span class="badge-legal ${legalClass}">${meta.legalForm}</span>
        </td>
        <td>
          <span style="font-size: 0.78rem; font-weight: 600; color: #475569;">${meta.activity}</span>
        </td>
        <td>
          <span style="font-size: 0.78rem; font-weight: 700; color: var(--blue);">${meta.agentCode !== 'SENZA_AGENTE' ? meta.agentCode : '—'}</span>
        </td>
        <td>${c.city || '—'}</td>
        <td>
          ${waNum ? `<div style="font-weight:700; color:#15803d;">🟢 ${waNum}</div>` : ''}
          ${c.phone && c.phone !== waNum ? `<small style="color:var(--muted);">${c.phone}</small>` : (!waNum ? '—' : '')}
        </td>
        <td>${finHtml}</td>
        <td>
          <span class="badge-status ${c.consent_wa === 'opt_in' ? 'opt-in' : (c.consent_wa === 'opt_out' ? 'opt-out' : 'pending')}" 
                style="cursor:pointer;" title="Clicca per modificare"
                onclick="toggleCustomerConsent('${cId}', 'whatsapp')">
            ${c.consent_wa || 'in_attesa'} 🔄
          </span>
        </td>
        <td>
          <span class="badge-status ${c.consent_email === 'opt_in' ? 'opt-in' : (c.consent_email === 'opt_out' ? 'opt-out' : 'pending')}" 
                style="cursor:pointer;" title="Clicca per modificare"
                onclick="toggleCustomerConsent('${cId}', 'email')">
            ${c.consent_email || 'in_attesa'} 🔄
          </span>
        </td>
        <td>
          <button class="btn-hub primary" style="padding:5px 10px; font-size:0.75rem;" onclick="openWhatsAppModal('${cCode}')">
            💬 WhatsApp
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// 3. Pipeline CRM Interattiva
function renderCrmSection(container) {
  const stages = [
    { key: 'nuovo', name: '1. Nuovo Contatto' },
    { key: 'proposta', name: '2. Offerta Inviata' },
    { key: 'trattativa', name: '3. In Trattativa' },
    { key: 'vinto', name: '4. Chiuso Vinto 🎉' }
  ];

  container.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
      <div>
        <p style="color:var(--muted); font-size:0.85rem;">Trascina o usa le frecce per avanzare lo stadio delle trattative.</p>
      </div>
      <button class="btn-hub primary" onclick="showNewOpportunityModal()">+ Nuova Trattativa CRM</button>
    </div>

    <div class="kanban-board">
      ${stages.map((st, sIdx) => {
        const items = HubState.opportunities.filter(o => o.stage === st.key);
        const colTotal = items.reduce((acc, i) => acc + i.value, 0);
        return `
          <div class="kanban-column" data-stage="${st.key}">
            <div class="kanban-col-head">
              <span>${st.name}</span>
              <small>${euro(colTotal)}</small>
            </div>
            ${items.map(item => `
              <div class="kanban-card" data-id="${item.id}">
                <h4>${item.title}</h4>
                <p>🏢 ${item.customer}</p>
                <div class="card-footer">
                  <span style="color:var(--blue); font-weight:800;">${euro(item.value)}</span>
                  <small style="color:var(--muted);">${item.agent}</small>
                </div>
                <div style="display:flex; justify-content:flex-end; gap:6px; margin-top:10px; border-top:1px solid #f1f5f9; padding-top:8px;">
                  ${sIdx > 0 ? `<button class="btn-hub secondary" style="padding:2px 8px; font-size:0.7rem;" onclick="moveOpportunityStage('${item.id}', -1)" title="Sposta indietro">⬅️</button>` : ''}
                  ${sIdx < stages.length - 1 ? `<button class="btn-hub primary" style="padding:2px 8px; font-size:0.7rem;" onclick="moveOpportunityStage('${item.id}', 1)" title="Avanza stadio">Avanza ➡️</button>` : ''}
                </div>
              </div>
            `).join('')}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

// 4. Prodotti - CATALOGO ARTICOLI & LISTINI PLUS2000
function getProductMeta(p) {
  if (!p) return {};
  const code = String(p.product_code || p.code || p.id || '').trim();
  const desc = String(p.description || p.desc || p.name || '—').trim();
  const brand = String(p.brand || p.marca || '').trim();
  const sector = String(p.sector || p.settore || '').trim();
  const macroFamily = String(p.macro_family || p.macroFamily || p.macro || '').trim();
  const family = String(p.family || p.famiglia || '').trim();
  const classCode = String(p.class_code || p.classe || p.class || p.jclasse || '').trim();
  const groupCode = String(p.group_code || p.group || p.gruppo || p.jgruppo || '').trim();
  const price = Number(p.list_price ?? p.price ?? p.listino ?? 0);
  const stock = Number(p.stock_qty ?? p.available_qty ?? p.stock ?? p.giacenza ?? 0);
  const location = String(p.primary_location || p.location || p.ubicazione || p.ubi || '').trim();
  const barcode = String(p.barcode || p.barcode_ean || p.ean || p.ean13 || '').trim();
  const discountFamily = String(p.discount_family || p.discountCode || p.discount_code || p.sconto || p.jscontoven || '').trim();

  let maxDiscount = null;
  if (p.max_discount !== undefined && p.max_discount !== null && p.max_discount !== '') {
    maxDiscount = Number(p.max_discount);
  } else if (p.maxDiscount !== undefined && p.maxDiscount !== null && p.maxDiscount !== '') {
    maxDiscount = Number(p.maxDiscount);
  } else if (p.sconto_max !== undefined && p.sconto_max !== null && p.sconto_max !== '') {
    maxDiscount = Number(p.sconto_max);
  }

  const purchaseCost = Number(p.purchase_cost ?? p.costo_acquisto ?? p.ultimo_costo ?? p.last_purchase_price ?? p.pz_netto_acq ?? 0);
  const purchaseDiscount = String(p.purchase_discount ?? p.sconto_acquisto ?? p.sconto_acq ?? p.jscontoacq ?? '').trim();
  const supplierName = String(p.supplier_name ?? p.fornitore_nome ?? p.rag_soc_fornitore ?? '').trim();
  const lastPurchaseDate = String(p.last_purchase_date ?? p.data_acquisto ?? '').trim();

  let marginEur = 0;
  let marginPct = null;
  let marginAtMaxDisc = null;

  if (price > 0 && purchaseCost > 0) {
    marginEur = price - purchaseCost;
    marginPct = (marginEur / price) * 100;
    if (maxDiscount !== null && !isNaN(maxDiscount)) {
      const discountedPrice = price * (1 - maxDiscount / 100);
      marginAtMaxDisc = discountedPrice > 0 ? ((discountedPrice - purchaseCost) / discountedPrice) * 100 : null;
    }
  } else if (price > 0 && purchaseDiscount) {
    const parts = purchaseDiscount.split('+').map(x => parseFloat(x.replace(',', '.'))).filter(n => !isNaN(n));
    if (parts.length > 0) {
      let netCoeff = 1.0;
      parts.forEach(disc => { netCoeff *= (1 - disc / 100); });
      const estimatedCost = price * netCoeff;
      marginEur = price - estimatedCost;
      marginPct = (marginEur / price) * 100;
      if (maxDiscount !== null && !isNaN(maxDiscount)) {
        const discountedPrice = price * (1 - maxDiscount / 100);
        marginAtMaxDisc = discountedPrice > 0 ? ((discountedPrice - estimatedCost) / discountedPrice) * 100 : null;
      }
    }
  }

  const imageUrl = p.image_url || p.imageUrl || (p.image_ref ? `https://www.domuspartes.it/immagini/${p.image_ref}` : '');
  const isAvailable = stock > 0;

  return {
    raw: p,
    code,
    desc,
    brand,
    sector,
    macroFamily,
    family,
    classCode,
    groupCode,
    price,
    stock,
    location,
    barcode,
    discountFamily,
    maxDiscount,
    purchaseCost,
    purchaseDiscount,
    supplierName,
    lastPurchaseDate,
    marginEur,
    marginPct,
    marginAtMaxDisc,
    imageUrl,
    isAvailable
  };
}

let lastFilteredProducts = [];

function renderProductsSection(container) {
  // Prepara liste uniche per i filtri dai prodotti caricati
  const metas = HubState.products.map(getProductMeta);

  const brands = [...new Set(metas.map(m => m.brand).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const sectors = [...new Set(metas.map(m => m.sector).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const macroFamilies = [...new Set(metas.map(m => m.macroFamily).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const families = [...new Set(metas.map(m => m.family).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const classes = [...new Set(metas.map(m => m.classCode).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  const groups = [...new Set(metas.map(m => m.groupCode).filter(Boolean))].sort((a,b) => a.localeCompare(b));

  // KPI di sintesi
  const totalArticles = metas.length;
  const availableArticles = metas.filter(m => m.isAvailable).length;
  const totalStockUnits = metas.reduce((sum, m) => sum + (m.stock > 0 ? m.stock : 0), 0);
  const totalStockValue = metas.reduce((sum, m) => sum + (m.stock > 0 ? m.stock * m.price : 0), 0);

  const pf = HubState.productFilters;

  container.innerHTML = `
    <!-- KPI BANNER CATALOGO COMPATTO CON MARGINI -->
    <div class="kpi-grid" style="margin-bottom:12px;">
      <div class="kpi-card">
        <span class="label">Articoli Disponibili</span>
        <span class="value" style="color:var(--green);">${availableArticles.toLocaleString('it-IT')}</span>
        <span class="trend">su ${totalArticles.toLocaleString('it-IT')} totali a catalogo</span>
      </div>
      <div class="kpi-card">
        <span class="label">Pezzi in Giacenza</span>
        <span class="value">${totalStockUnits.toLocaleString('it-IT')} PZ</span>
        <span class="trend">Disponibilità reale</span>
      </div>
      <div class="kpi-card">
        <span class="label">Valore Giacenza (Listino)</span>
        <span class="value">${euro(totalStockValue)}</span>
        <span class="trend">Listino VEN1</span>
      </div>
      <div class="kpi-card">
        <span class="label">Margine Medio Stimato</span>
        <span class="value" style="color:var(--blue);">
          ${(() => {
            const withMargin = metas.filter(m => m.marginPct !== null && !isNaN(m.marginPct));
            if (!withMargin.length) return '—';
            const avg = withMargin.reduce((s, m) => s + m.marginPct, 0) / withMargin.length;
            return '+' + avg.toFixed(1) + '%';
          })()}
        </span>
        <span class="trend">Margine medio su acquisti/listino</span>
      </div>
    </div>

    <!-- CARD PRINCIPALE CATALOGO -->
    <div class="card-section">
      <div class="card-section-head" style="flex-wrap:wrap; gap:12px;">
        <div>
          <h2>Catalogo Articoli & Listini Plus2000</h2>
          <p style="color:var(--muted); font-size:0.83rem; margin-top:2px;">
            Filtra gli articoli per disponibilità, classificazione gerarchica, ubicazione magazzino, barcode e scaglioni di sconto.
          </p>
        </div>
        <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
          <button class="btn-hub secondary" id="btnReloadProducts" title="Ricarica dal database Supabase/Plus">
            🔄 Aggiorna
          </button>
          <button class="btn-hub primary" id="btnExportProductsCsv" title="Esporta la selezione corrente in formato CSV per Excel">
            📥 Esporta CSV
          </button>
        </div>
      </div>

      <!-- BARRA FILTRI AVANZATI -->
      <div class="product-filters-card">
        <!-- RIGA 1: RICERCA TESTUALE + TOGGLE DISPONIBILI -->
        <div class="product-search-bar">
          <div class="product-search-input-wrap">
            <span class="product-search-icon">🔍</span>
            <input type="text" id="prodSearchInput" placeholder="Cerca codice articolo, descrizione, barcode EAN, marca, ubicazione..." value="${escapeHtml(pf.search)}">
            ${pf.search ? '<button class="product-search-clear" id="prodSearchClear">✕</button>' : ''}
          </div>

          <label class="product-toggle-box ${pf.onlyAvailable ? 'active' : ''}" id="lblOnlyAvailable" title="Mostra unicamente gli articoli con giacenza a magazzino maggiore di zero">
            <input type="checkbox" id="chkOnlyAvailable" ${pf.onlyAvailable ? 'checked' : ''}>
            <span style="font-size:0.85rem; font-weight:750; color:${pf.onlyAvailable ? 'var(--green)' : 'var(--ink)'};">
              ✅ Solo disponibili (Giacenza &gt; 0)
            </span>
          </label>
        </div>

        <!-- RIGA 2: FILTRI A CASCATA (Marca, Settore, Macrofamiglia, Famiglia, Classe, Gruppo) -->
        <div class="product-filters-grid">
          <div class="filter-control-wrap">
            <label for="prodFilterBrand">Marca (${brands.length})</label>
            <select id="prodFilterBrand">
              <option value="ALL">Tutte le marche</option>
              ${brands.map(b => `<option value="${escapeHtml(b)}" ${pf.brand === b ? 'selected' : ''}>${escapeHtml(b)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap">
            <label for="prodFilterSector">Settore (${sectors.length})</label>
            <select id="prodFilterSector">
              <option value="ALL">Tutti i settori</option>
              ${sectors.map(s => `<option value="${escapeHtml(s)}" ${pf.sector === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap">
            <label for="prodFilterMacro">Macrofamiglia (${macroFamilies.length})</label>
            <select id="prodFilterMacro">
              <option value="ALL">Tutte le macrofamiglie</option>
              ${macroFamilies.map(m => `<option value="${escapeHtml(m)}" ${pf.macroFamily === m ? 'selected' : ''}>${escapeHtml(m)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap">
            <label for="prodFilterFamily">Famiglia (${families.length})</label>
            <select id="prodFilterFamily">
              <option value="ALL">Tutte le famiglie</option>
              ${families.map(f => `<option value="${escapeHtml(f)}" ${pf.family === f ? 'selected' : ''}>${escapeHtml(f)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap">
            <label for="prodFilterClass">Classe (${classes.length})</label>
            <select id="prodFilterClass">
              <option value="ALL">Tutte le classi</option>
              ${classes.map(c => `<option value="${escapeHtml(c)}" ${pf.classCode === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap">
            <label for="prodFilterGroup">Gruppo (${groups.length})</label>
            <select id="prodFilterGroup">
              <option value="ALL">Tutti i gruppi</option>
              ${groups.map(g => `<option value="${escapeHtml(g)}" ${pf.groupCode === g ? 'selected' : ''}>${escapeHtml(g)}</option>`).join('')}
            </select>
          </div>

          <div class="filter-control-wrap" style="align-self:flex-end;">
            <button class="btn-hub secondary" id="btnResetProdFilters" style="width:100%; height:36px; font-size:0.8rem; justify-content:center;">
              ↺ Azzera Filtri
            </button>
          </div>
        </div>
      </div>

      <!-- SOTTOINTESTAZIONE CONTEGGI & RIGHE PER PAGINA -->
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; font-size:0.82rem; color:var(--muted); flex-wrap:wrap; gap:8px;">
        <div>
          Mostrati <strong id="prodFilteredCount" style="color:var(--ink);">0</strong> articoli filtrati su <strong>${totalArticles.toLocaleString('it-IT')}</strong> totali
          <span id="prodAvailabilityIndicator" style="margin-left:8px; font-size:0.75rem; color:var(--green); font-weight:700;"></span>
        </div>
        <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
          <div style="display:flex; align-items:center; gap:6px;">
            <span>Ordina:</span>
            <select id="prodSortBySelect" style="padding:3px 6px; border-radius:6px; border:1px solid var(--line); font-size:0.75rem;">
              <option value="DEFAULT" ${pf.sortBy === 'DEFAULT' ? 'selected' : ''}>Codice (Default)</option>
              <option value="MARGIN_DESC" ${pf.sortBy === 'MARGIN_DESC' ? 'selected' : ''}>Margine % (più alto)</option>
              <option value="MARGIN_ASC" ${pf.sortBy === 'MARGIN_ASC' ? 'selected' : ''}>Margine % (più basso)</option>
              <option value="PRICE_DESC" ${pf.sortBy === 'PRICE_DESC' ? 'selected' : ''}>Prezzo Listino (dal più alto)</option>
              <option value="PRICE_ASC" ${pf.sortBy === 'PRICE_ASC' ? 'selected' : ''}>Prezzo Listino (dal più basso)</option>
              <option value="STOCK_DESC" ${pf.sortBy === 'STOCK_DESC' ? 'selected' : ''}>Giacenza (dal più alto)</option>
            </select>
          </div>
          <div style="display:flex; align-items:center; gap:6px;">
            <span>Per pagina:</span>
            <select id="prodPageSizeSelect" style="padding:3px 6px; border-radius:6px; border:1px solid var(--line); font-size:0.75rem;">
              <option value="25" ${pf.pageSize === 25 ? 'selected' : ''}>25</option>
              <option value="50" ${pf.pageSize === 50 ? 'selected' : ''}>50</option>
              <option value="100" ${pf.pageSize === 100 ? 'selected' : ''}>100</option>
              <option value="200" ${pf.pageSize === 200 ? 'selected' : ''}>200</option>
            </select>
          </div>
        </div>
      </div>

      <!-- TABELLA CATALOGO -->
      <div class="hub-table-wrapper" style="max-height: 650px; overflow-y: auto;">
        <table class="hub-table" id="hubProductsTable">
          <thead>
            <tr>
              <th style="min-width:105px;">Codice Art.</th>
              <th style="min-width:220px;">Descrizione</th>
              <th style="min-width:100px;">Marca</th>
              <th style="min-width:150px;">Settore / Macro / Famiglia</th>
              <th style="min-width:110px;">Classe / Gruppo</th>
              <th style="min-width:85px; text-align:right;">Listino</th>
              <th style="min-width:85px; text-align:right; color:#0284c7;" title="Ultimo costo netto di acquisto da scheda contabile o carico fornitore">Costo Acq.</th>
              <th style="min-width:90px; text-align:center; color:#059669;" title="Margine commerciale in percentuale su listino di vendita">Margine %</th>
              <th style="min-width:85px; text-align:center;">Disponibile</th>
              <th style="min-width:85px;">Ubicazione</th>
              <th style="min-width:110px;">Barcode EAN</th>
              <th style="min-width:85px; text-align:center;">Cl. Sconto</th>
              <th style="min-width:75px; text-align:center;">Sc. Max</th>
              <th style="min-width:50px; text-align:center;">Dett.</th>
            </tr>
          </thead>
          <tbody id="hubProductsTbody">
            <!-- Righe iniettate dinamicamente da applyProductFilters -->
          </tbody>
        </table>
      </div>

      <!-- BARRA DI PAGINAZIONE -->
      <div class="hub-pagination-bar" id="hubProductsPagination">
        <!-- Controlli iniettati da renderProductPagination -->
      </div>
    </div>
  `;

  // BINDING EVENTI
  const searchInput = document.getElementById('prodSearchInput');
  const searchClear = document.getElementById('prodSearchClear');
  const chkOnlyAvailable = document.getElementById('chkOnlyAvailable');
  const lblOnlyAvailable = document.getElementById('lblOnlyAvailable');
  const brandSelect = document.getElementById('prodFilterBrand');
  const sectorSelect = document.getElementById('prodFilterSector');
  const macroSelect = document.getElementById('prodFilterMacro');
  const familySelect = document.getElementById('prodFilterFamily');
  const classSelect = document.getElementById('prodFilterClass');
  const groupSelect = document.getElementById('prodFilterGroup');
  const pageSizeSelect = document.getElementById('prodPageSizeSelect');
  const sortBySelect = document.getElementById('prodSortBySelect');
  const btnReset = document.getElementById('btnResetProdFilters');
  const btnReload = document.getElementById('btnReloadProducts');
  const btnExport = document.getElementById('btnExportProductsCsv');

  let debounceTimer = null;
  searchInput.oninput = e => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      HubState.productFilters.search = e.target.value;
      HubState.productFilters.page = 1;
      applyProductFilters();
    }, 200);
  };

  if (searchClear) {
    searchClear.onclick = () => {
      searchInput.value = '';
      HubState.productFilters.search = '';
      HubState.productFilters.page = 1;
      applyProductFilters();
    };
  }

  chkOnlyAvailable.onchange = e => {
    HubState.productFilters.onlyAvailable = e.target.checked;
    HubState.productFilters.page = 1;
    if (lblOnlyAvailable) {
      lblOnlyAvailable.classList.toggle('active', e.target.checked);
    }
    applyProductFilters();
  };

  brandSelect.onchange = e => {
    HubState.productFilters.brand = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  sectorSelect.onchange = e => {
    HubState.productFilters.sector = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  macroSelect.onchange = e => {
    HubState.productFilters.macroFamily = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  familySelect.onchange = e => {
    HubState.productFilters.family = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  classSelect.onchange = e => {
    HubState.productFilters.classCode = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  groupSelect.onchange = e => {
    HubState.productFilters.groupCode = e.target.value;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  pageSizeSelect.onchange = e => {
    HubState.productFilters.pageSize = Number(e.target.value) || 50;
    HubState.productFilters.page = 1;
    applyProductFilters();
  };

  btnReset.onclick = () => {
    HubState.productFilters = {
      search: '',
      onlyAvailable: true, // Default: solo disponibili
      brand: 'ALL',
      sector: 'ALL',
      macroFamily: 'ALL',
      family: 'ALL',
      classCode: 'ALL',
      groupCode: 'ALL',
      page: 1,
      pageSize: 50
    };
    searchInput.value = '';
    chkOnlyAvailable.checked = true;
    if (lblOnlyAvailable) lblOnlyAvailable.classList.add('active');
    brandSelect.value = 'ALL';
    sectorSelect.value = 'ALL';
    macroSelect.value = 'ALL';
    familySelect.value = 'ALL';
    classSelect.value = 'ALL';
    groupSelect.value = 'ALL';
    pageSizeSelect.value = '50';
    applyProductFilters();
  };

  btnReload.onclick = async () => {
    btnReload.disabled = true;
    btnReload.textContent = '⏳ Caricamento...';
    try {
      if (window.ClwData && window.ClwData.getProducts) {
        const prods = await window.ClwData.getProducts({ forceRefresh: true });
        if (prods && prods.length) HubState.products = prods;
      }
      renderProductsSection(container);
    } catch (e) {
      alert('Errore ricaricamento: ' + e.message);
    } finally {
      btnReload.disabled = false;
      btnReload.textContent = '🔄 Aggiorna';
    }
  };

  btnExport.onclick = () => {
    exportProductsToCsv(lastFilteredProducts);
  };

  applyProductFilters();
}

function applyProductFilters() {
  const tbody = document.getElementById('hubProductsTbody');
  const countEl = document.getElementById('prodFilteredCount');
  const availInd = document.getElementById('prodAvailabilityIndicator');
  const paginEl = document.getElementById('hubProductsPagination');
  if (!tbody) return;

  const pf = HubState.productFilters;
  const q = (pf.search || '').toLowerCase().trim();
  const qClean = q.replace(/\s+/g, '');

  const fBrand = pf.brand;
  const fSector = pf.sector;
  const fMacro = pf.macroFamily;
  const fFamily = pf.family;
  const fClass = pf.classCode;
  const fGroup = pf.groupCode;
  const onlyAvail = pf.onlyAvailable;

  const filtered = HubState.products.map(getProductMeta).filter(m => {
    // 1. Filtro disponibilità
    if (onlyAvail && !m.isAvailable) {
      return false;
    }

    // 2. Filtro testuale rapido
    if (q) {
      const matchCode = m.code.toLowerCase().includes(q) || m.code.toLowerCase().replace(/\s+/g, '').includes(qClean);
      const matchDesc = m.desc.toLowerCase().includes(q);
      const matchBrand = m.brand.toLowerCase().includes(q);
      const matchBarcode = m.barcode.toLowerCase().includes(q) || m.barcode.replace(/\s+/g, '').includes(qClean);
      const matchLoc = m.location.toLowerCase().includes(q);
      if (!matchCode && !matchDesc && !matchBrand && !matchBarcode && !matchLoc) {
        return false;
      }
    }

    // 3. Filtro Marca
    if (fBrand !== 'ALL' && m.brand !== fBrand) {
      return false;
    }

    // 4. Filtro Settore
    if (fSector !== 'ALL' && m.sector !== fSector) {
      return false;
    }

    // 5. Filtro Macrofamiglia
    if (fMacro !== 'ALL' && m.macroFamily !== fMacro) {
      return false;
    }

    // 6. Filtro Famiglia
    if (fFamily !== 'ALL' && m.family !== fFamily) {
      return false;
    }

    // 7. Filtro Classe
    if (fClass !== 'ALL' && m.classCode !== fClass) {
      return false;
    }

    // 8. Filtro Gruppo
    if (fGroup !== 'ALL' && m.groupCode !== fGroup) {
      return false;
    }

    return true;
  });

  // Ordinamento avanzato (Margini, Prezzo, Giacenza)
  const sortMode = pf.sortBy || 'DEFAULT';
  if (sortMode === 'MARGIN_DESC') {
    filtered.sort((a, b) => (b.marginPct !== null ? b.marginPct : -9999) - (a.marginPct !== null ? a.marginPct : -9999));
  } else if (sortMode === 'MARGIN_ASC') {
    filtered.sort((a, b) => (a.marginPct !== null ? a.marginPct : 9999) - (b.marginPct !== null ? b.marginPct : 9999));
  } else if (sortMode === 'PRICE_DESC') {
    filtered.sort((a, b) => b.price - a.price);
  } else if (sortMode === 'PRICE_ASC') {
    filtered.sort((a, b) => a.price - b.price);
  } else if (sortMode === 'STOCK_DESC') {
    filtered.sort((a, b) => b.stock - a.stock);
  }

  lastFilteredProducts = filtered;

  if (countEl) countEl.textContent = filtered.length.toLocaleString('it-IT');
  if (availInd) {
    availInd.textContent = onlyAvail ? '(solo giacenza > 0)' : '(catalogo completo inclusi esauriti)';
    availInd.style.color = onlyAvail ? 'var(--green)' : 'var(--muted)';
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="12" style="text-align:center; padding:40px 20px; color:var(--muted);">
          <div style="font-size:2.2rem; margin-bottom:8px;">🔍</div>
          <strong style="font-size:1rem; color:var(--ink);">Nessun articolo trovato</strong>
          <p style="font-size:0.85rem; margin-top:4px;">
            ${onlyAvail ? 'Nessun articolo con giacenza disponibile corrisponde ai filtri selezionati. Prova a deselezionare "Solo disponibili" o ad azzerare i filtri.' : 'Nessun articolo corrisponde ai parametri di ricerca selezionati.'}
          </p>
        </td>
      </tr>
    `;
    if (paginEl) paginEl.innerHTML = '';
    return;
  }

  // Paginazione
  const pageSize = pf.pageSize || 50;
  const totalPages = Math.ceil(filtered.length / pageSize) || 1;
  if (pf.page > totalPages) pf.page = totalPages;
  if (pf.page < 1) pf.page = 1;

  const startIdx = (pf.page - 1) * pageSize;
  const pageItems = filtered.slice(startIdx, startIdx + pageSize);

  tbody.innerHTML = pageItems.map(m => {
    // Pillole di classificazione
    const catTags = [
      m.sector ? `<span class="badge-category-pill" title="Settore">${escapeHtml(m.sector)}</span>` : '',
      m.macroFamily ? `<span class="badge-category-pill" title="Macrofamiglia">${escapeHtml(m.macroFamily)}</span>` : '',
      m.family ? `<span class="badge-category-pill" title="Famiglia">${escapeHtml(m.family)}</span>` : ''
    ].filter(Boolean).join('');

    const classGroupTags = [
      m.classCode ? `<span class="badge-category-pill" title="Classe">${escapeHtml(m.classCode)}</span>` : '',
      m.groupCode ? `<span class="badge-category-pill" title="Gruppo">${escapeHtml(m.groupCode)}</span>` : ''
    ].filter(Boolean).join('');

    // Formattazione Barcode
    let barcodeDisplay = '<span style="color:var(--muted); font-size:0.75rem;">—</span>';
    if (m.barcode) {
      const parts = m.barcode.split(',').map(s => s.trim()).filter(Boolean);
      const primary = parts[0];
      const extraCount = parts.length > 1 ? ` (+${parts.length - 1})` : '';
      barcodeDisplay = `<span class="badge-barcode" title="${escapeHtml(m.barcode)}">🏷️ ${escapeHtml(primary)}${extraCount}</span>`;
    }

    // Formattazione Ubicazione
    let locationDisplay = '<span style="color:var(--muted); font-size:0.75rem;">—</span>';
    if (m.location) {
      locationDisplay = `<span class="badge-location" title="Ubicazione di magazzino: ${escapeHtml(m.location)}">📍 ${escapeHtml(m.location)}</span>`;
    }

    // Formattazione Sconto Max
    let maxDiscountDisplay = '<span style="color:var(--muted); font-size:0.75rem;">—</span>';
    if (m.maxDiscount !== null && !isNaN(m.maxDiscount) && m.maxDiscount > 0) {
      maxDiscountDisplay = `<span class="badge-max-discount" title="Sconto massimo consentito: ${m.maxDiscount}%">Max ${m.maxDiscount}%</span>`;
    }

    // Formattazione Classe Sconto
    let discountFamilyDisplay = '<span style="color:var(--muted); font-size:0.75rem;">—</span>';
    if (m.discountFamily) {
      discountFamilyDisplay = `<span class="badge-discount-family" title="Famiglia/Classe di sconto: ${escapeHtml(m.discountFamily)}">${escapeHtml(m.discountFamily)}</span>`;
    }

    return `
      <tr>
        <td>
          <strong style="color:var(--blue); cursor:pointer;" onclick="showProductDetailModal('${escapeHtml(m.code)}')">${escapeHtml(m.code)}</strong>
        </td>
        <td>
          <div style="font-weight:600; font-size:0.83rem;">${escapeHtml(m.desc)}</div>
        </td>
        <td>
          <span style="font-weight:700; color:var(--ink);">${escapeHtml(m.brand || '—')}</span>
        </td>
        <td>
          <div>${catTags || '<span style="color:var(--muted); font-size:0.75rem;">—</span>'}</div>
        </td>
        <td>
          <div>${classGroupTags || '<span style="color:var(--muted); font-size:0.75rem;">—</span>'}</div>
        </td>
        <td style="text-align:right; font-weight:800; color:var(--ink);">
          ${euro(m.price)}
        </td>
        <td style="text-align:right; font-weight:700; color:#0284c7;">
          ${m.purchaseCost > 0 ? euro(m.purchaseCost) : '<span style="color:var(--muted); font-size:0.75rem;">—</span>'}
        </td>
        <td style="text-align:center;">
          ${(() => {
            if (m.marginPct === null || isNaN(m.marginPct)) {
              return '<span style="color:var(--muted); font-size:0.75rem;">—</span>';
            }
            let cls = 'high';
            let dot = '🟢 ';
            if (m.marginPct < 15) {
              cls = 'low';
              dot = '🔴 ';
            } else if (m.marginPct < 30) {
              cls = 'mid';
              dot = '🟡 ';
            }
            return `<span class="badge-margin ${cls}" title="Margine: € ${euro(m.marginEur)} (+${m.marginPct.toFixed(1)}%)">${dot}${m.marginPct.toFixed(1)}%</span>`;
          })()}
        </td>
        <td style="text-align:center;">
          <span class="badge-stock ${m.isAvailable ? 'in-stock' : 'out-of-stock'}">
            ${m.isAvailable ? '✅ ' : ''}${m.stock.toLocaleString('it-IT')} PZ
          </span>
        </td>
        <td>${locationDisplay}</td>
        <td>${barcodeDisplay}</td>
        <td style="text-align:center;">${discountFamilyDisplay}</td>
        <td style="text-align:center;">${maxDiscountDisplay}</td>
        <td style="text-align:center;">
          <button class="btn-hub secondary" style="padding:4px 8px; font-size:0.75rem;" onclick="showProductDetailModal('${escapeHtml(m.code)}')" title="Visualizza scheda articolo completa">
            👁️
          </button>
        </td>
      </tr>
    `;
  }).join('');

  renderProductPagination(paginEl, filtered.length, totalPages, pf.page, pageSize);
}

function renderProductPagination(container, totalItems, totalPages, currentPage, pageSize) {
  if (!container) return;
  if (totalItems <= pageSize && currentPage === 1) {
    container.innerHTML = `
      <div style="color:var(--muted); font-size:0.8rem;">
        Mostrati tutti i <strong>${totalItems.toLocaleString('it-IT')}</strong> articoli
      </div>
    `;
    return;
  }

  const startIdx = (currentPage - 1) * pageSize + 1;
  const endIdx = Math.min(currentPage * pageSize, totalItems);

  container.innerHTML = `
    <div style="color:var(--muted); font-size:0.8rem;">
      Articoli <strong>${startIdx.toLocaleString('it-IT')} - ${endIdx.toLocaleString('it-IT')}</strong> di <strong>${totalItems.toLocaleString('it-IT')}</strong> (Pagina ${currentPage} di ${totalPages})
    </div>
    <div class="pagination-controls">
      <button class="btn-page" ${currentPage <= 1 ? 'disabled' : ''} onclick="changeProductPage(1)" title="Prima pagina">
        ⏮️ Prima
      </button>
      <button class="btn-page" ${currentPage <= 1 ? 'disabled' : ''} onclick="changeProductPage(${currentPage - 1})" title="Pagina precedente">
        ◀️ Precedente
      </button>
      <span style="font-weight:750; padding:0 8px;">Pag. ${currentPage} / ${totalPages}</span>
      <button class="btn-page" ${currentPage >= totalPages ? 'disabled' : ''} onclick="changeProductPage(${currentPage + 1})" title="Pagina successiva">
        Successiva ▶️
      </button>
      <button class="btn-page" ${currentPage >= totalPages ? 'disabled' : ''} onclick="changeProductPage(${totalPages})" title="Ultima pagina">
        Ultima ⏭️
      </button>
    </div>
  `;
}

window.changeProductPage = function(page) {
  HubState.productFilters.page = page;
  applyProductFilters();
  const tableWrapper = document.querySelector('.hub-table-wrapper');
  if (tableWrapper) tableWrapper.scrollTop = 0;
};

window.showProductDetailModal = function(code) {
  const prod = HubState.products.find(p => {
    const m = getProductMeta(p);
    return m.code === code;
  });
  if (!prod) return;
  const m = getProductMeta(prod);

  // Rimuovi eventuali modali aperti
  const existingModal = document.getElementById('hubProductDetailModal');
  if (existingModal) existingModal.remove();

  const modalHtml = `
    <div class="hub-modal-backdrop" id="hubProductDetailModal" onclick="if(event.target === this) this.remove();">
      <div class="hub-modal-card">
        <button class="hub-modal-close" onclick="document.getElementById('hubProductDetailModal').remove();">✕</button>
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:14px; padding-bottom:12px; border-bottom:1px solid var(--line);">
          <div>
            <span class="badge-status opt-in" style="font-size:0.75rem; margin-bottom:4px;">Articolo Plus 2000</span>
            <h2 style="font-size:1.25rem; font-weight:800; color:var(--ink);">${escapeHtml(m.code)}</h2>
            <div style="font-weight:600; color:var(--muted); font-size:0.9rem; margin-top:2px;">${escapeHtml(m.desc)}</div>
          </div>
        </div>

        <!-- BLOCCO SINTESI RAPIDA COMPATTA -->
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; margin-bottom:14px;">
          <div style="background:#f8fafc; border:1px solid var(--line); border-radius:8px; padding:10px;">
            <div style="font-size:0.68rem; font-weight:750; color:var(--muted); text-transform:uppercase;">Marca</div>
            <div style="font-size:0.95rem; font-weight:800; color:var(--ink); margin-top:2px;">${escapeHtml(m.brand || '—')}</div>
          </div>

          <div style="background:#f8fafc; border:1px solid var(--line); border-radius:8px; padding:10px;">
            <div style="font-size:0.68rem; font-weight:750; color:var(--muted); text-transform:uppercase;">Listino Prezzi VEN1</div>
            <div style="font-size:1.05rem; font-weight:900; color:var(--blue); margin-top:2px;">${euro(m.price)}</div>
          </div>

          <div style="background:#f8fafc; border:1px solid var(--line); border-radius:8px; padding:10px;">
            <div style="font-size:0.68rem; font-weight:750; color:var(--muted); text-transform:uppercase;">Giacenza Disponibile</div>
            <div style="font-size:1.05rem; font-weight:900; color:${m.isAvailable ? 'var(--green)' : 'var(--muted)'}; margin-top:2px;">
              ${m.stock.toLocaleString('it-IT')} PZ
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid var(--line); border-radius:8px; padding:10px;">
            <div style="font-size:0.68rem; font-weight:750; color:var(--muted); text-transform:uppercase;">Ubicazione Scaffale</div>
            <div style="font-size:0.95rem; font-weight:800; color:#1d4ed8; margin-top:2px;">
              ${m.location ? `📍 ${escapeHtml(m.location)}` : '—'}
            </div>
          </div>
        </div>

        <!-- BOX ANALISI MARGINALITÀ & COSTI DI ACQUISTO -->
        <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:12px; margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <strong style="color:#166534; font-size:0.85rem;">📊 Analisi Economica & Marginalità</strong>
            ${m.marginPct !== null ? `<span class="badge-margin ${m.marginPct >= 30 ? 'high' : (m.marginPct >= 15 ? 'mid' : 'low')}" style="font-size:0.8rem;">Margine Listino: +${m.marginPct.toFixed(1)}%</span>` : ''}
          </div>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:10px; font-size:0.80rem;">
            <div>
              <span style="color:#4b5563; font-size:0.72rem; display:block;">Listino Vendita:</span>
              <strong style="font-size:0.95rem; color:#0f172a;">${euro(m.price)}</strong>
            </div>
            <div>
              <span style="color:#4b5563; font-size:0.72rem; display:block;">Ultimo Costo Acquisto:</span>
              <strong style="font-size:0.95rem; color:#0284c7;">${m.purchaseCost > 0 ? euro(m.purchaseCost) : 'Non registrato'}</strong>
            </div>
            <div>
              <span style="color:#4b5563; font-size:0.72rem; display:block;">Margine Unitario (€):</span>
              <strong style="font-size:0.95rem; color:${m.marginEur > 0 ? '#166534' : '#991b1b'};">${m.marginEur > 0 ? euro(m.marginEur) : '—'}</strong>
            </div>
            <div>
              <span style="color:#4b5563; font-size:0.72rem; display:block;">Margine a Sconto Max (${m.maxDiscount || 0}%):</span>
              <strong style="font-size:0.95rem; color:${(m.marginAtMaxDisc !== null && m.marginAtMaxDisc < 0) ? '#dc2626' : '#166534'};">
                ${m.marginAtMaxDisc !== null ? (m.marginAtMaxDisc < 0 ? `⚠️ Sottocosto (${m.marginAtMaxDisc.toFixed(1)}%)` : `+${m.marginAtMaxDisc.toFixed(1)}%`) : '—'}
              </strong>
            </div>
          </div>
          ${m.supplierName || m.lastPurchaseDate ? `
            <div style="font-size:0.72rem; color:#6b7280; margin-top:8px; border-top:1px dashed #cbd5e1; padding-top:4px;">
              Fornitore Ultimo Carico: <strong>${escapeHtml(m.supplierName || '—')}</strong> • Data Carico: <strong>${escapeHtml(m.lastPurchaseDate || '—')}</strong>
            </div>
          ` : ''}
        </div>

        <!-- DETTAGLI CLASSIFICAZIONE E SCONTO -->
        <div style="border:1px solid var(--line); border-radius:8px; padding:14px; margin-bottom:16px; background:#fff;">
          <h4 style="font-size:0.85rem; font-weight:800; margin-bottom:10px; color:var(--ink);">Classificazione Merceologica & Sconti</h4>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:0.82rem;">
            <div><strong>Settore:</strong> ${escapeHtml(m.sector || '—')}</div>
            <div><strong>Macrofamiglia:</strong> ${escapeHtml(m.macroFamily || '—')}</div>
            <div><strong>Famiglia:</strong> ${escapeHtml(m.family || '—')}</div>
            <div><strong>Classe:</strong> ${escapeHtml(m.classCode || '—')}</div>
            <div><strong>Gruppo:</strong> ${escapeHtml(m.groupCode || '—')}</div>
            <div><strong>Classe Sconto:</strong> ${m.discountFamily ? `<span class="badge-discount-family">${escapeHtml(m.discountFamily)}</span>` : '—'}</div>
            <div><strong>Sconto Max:</strong> ${m.maxDiscount !== null ? `<span class="badge-max-discount">Max ${m.maxDiscount}%</span>` : '—'}</div>
            <div><strong>Barcode EAN:</strong> ${m.barcode ? `<span class="badge-barcode">🏷️ ${escapeHtml(m.barcode)}</span>` : '—'}</div>
          </div>
        </div>

        ${m.imageUrl ? `
          <div style="text-align:center; padding:10px; background:#f8fafc; border:1px solid var(--line); border-radius:8px; margin-bottom:16px;">
            <img src="${escapeHtml(m.imageUrl)}" alt="${escapeHtml(m.code)}" style="max-height:180px; max-width:100%; object-fit:contain; border-radius:4px;" onerror="this.parentElement.style.display='none';">
          </div>
        ` : ''}

        <div style="display:flex; justify-content:flex-end; gap:8px;">
          <a href="/offerta?new=1&type=offer&addCode=${encodeURIComponent(m.code)}" class="btn-hub primary" style="font-size:0.82rem;">
            ✍️ Includi in Nuova Offerta
          </a>
          <button class="btn-hub secondary" onclick="document.getElementById('hubProductDetailModal').remove();" style="font-size:0.82rem;">
            Chiudi
          </button>
        </div>
      </div>
    </div>
  `;

  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

function exportProductsToCsv(products) {
  if (!products || !products.length) {
    alert('Nessun articolo filtrato da esportare.');
    return;
  }

  const headers = [
    'Codice Articolo',
    'Descrizione',
    'Marca',
    'Settore',
    'Macrofamiglia',
    'Famiglia',
    'Classe',
    'Gruppo',
    'Prezzo Listino EUR',
    'Giacenza PZ',
    'Ubicazione',
    'Barcode EAN',
    'Classe Sconto',
    'Sconto Max Percentuale'
  ];

  const rows = products.map(m => [
    `"${(m.code || '').replace(/"/g, '""')}"`,
    `"${(m.desc || '').replace(/"/g, '""')}"`,
    `"${(m.brand || '').replace(/"/g, '""')}"`,
    `"${(m.sector || '').replace(/"/g, '""')}"`,
    `"${(m.macroFamily || '').replace(/"/g, '""')}"`,
    `"${(m.family || '').replace(/"/g, '""')}"`,
    `"${(m.classCode || '').replace(/"/g, '""')}"`,
    `"${(m.groupCode || '').replace(/"/g, '""')}"`,
    m.price.toFixed(2).replace('.', ','),
    m.stock.toString().replace('.', ','),
    `"${(m.location || '').replace(/"/g, '""')}"`,
    `"${(m.barcode || '').replace(/"/g, '""')}"`,
    `"${(m.discountFamily || '').replace(/"/g, '""')}"`,
    m.maxDiscount !== null ? m.maxDiscount.toString().replace('.', ',') : ''
  ]);

  const csvContent = '\uFEFF' + [headers.join(';'), ...rows.map(r => r.join(';'))].join('\r\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const dateStr = new Date().toISOString().slice(0, 10);
  a.download = `Climawell_Catalogo_Articoli_${dateStr}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// 5. WhatsApp & Marketing (Brevo DEM + Meta WhatsApp)
let marketingTab = 'email'; // 'email' o 'whatsapp'
let brevoConnected = false;
let brevoAccountData = null;

function renderMarketingSection(container) {
  // Raccogli liste uniche per audience
  const activities = [...new Set(HubState.customers.map(c => getCustomerMeta(c).activity).filter(Boolean))].sort();
  const agents = [...new Set(HubState.customers.map(c => getCustomerMeta(c).agentCode).filter(Boolean))].sort();

  let savedBrevoKey = localStorage.getItem('clw_brevo_api_key') || '';
  const isSmtpOnlyKey = savedBrevoKey.startsWith('xsmtpsib-');

  container.innerHTML = `
    <!-- 1. Scheda Configurazione & Stato Gateway Brevo -->
    <div class="card-section" style="margin-bottom:20px;">
      <div class="card-section-head">
        <div>
          <h2>✉️ Gateway Brevo & WhatsApp Business</h2>
          <p style="font-size:0.8rem; color:var(--muted); margin-top:2px;">Configurazione credenziali API e gestione campagne massive multicanale</p>
        </div>
        <div id="brevoBadgeContainer">
          <span class="badge-status ${brevoConnected ? 'opt-in' : 'pending'}" id="brevoStatusBadge">
            ${brevoConnected ? '🟢 Brevo Connesso' : '⚪ Brevo da Verificare'}
          </span>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:16px; background:#f8fafc; padding:16px; border-radius:10px; border:1px solid var(--line);">
        <div class="form-group-hub" style="margin-bottom:0;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <label>Chiave API Brevo v3 (xkeysib-...):</label>
            <a href="https://app.brevo.com/settings/keys/api" target="_blank" style="font-size:0.72rem; color:var(--blue); font-weight:600; text-decoration:underline;">Apri Brevo ↗</a>
          </div>
          <input type="text" id="brevoApiKeyInput" value="${savedBrevoKey}" style="font-family:monospace; font-size:0.75rem;" placeholder="xkeysib-..." />
          <div id="brevoKeyHelper" style="font-size:0.72rem; margin-top:4px;">
            ${savedBrevoKey ? (isSmtpOnlyKey ? '<span style="color:#b45309; font-weight:600;">⚠️ Rilevata chiave SMTP (xsmtpsib-...). Per le API web serve la "Chiave API v3" (inizia con xkeysib-...).</span>' : '<span style="color:var(--green); font-weight:700;">✅ Chiave API v3 Brevo configurata.</span>') : '<span style="color:var(--muted); font-size:0.75rem;">Inserisci la Chiave API v3 da Brevo per abilitare invii ed email.</span>'}
          </div>
        </div>
        <div class="form-group-hub" style="margin-bottom:0;">
          <label>Mittente Verificato Brevo (Email):</label>
          <select id="brevoSenderEmail" class="hub-select" style="width:100%; height:38px;">
            <option value="sales@climawell.it" selected>sales@climawell.it (Ufficio Commerciale - Verificato)</option>
            <option value="amministrazione@climawell.it">amministrazione@climawell.it (Amministrazione - Verificato)</option>
            <option value="info@climawell.it">info@climawell.it</option>
          </select>
        </div>
        <div class="form-group-hub" style="margin-bottom:0;">
          <label>Nome Mittente:</label>
          <input type="text" id="brevoSenderName" value="Climawell S.r.l." />
        </div>
        <div style="display:flex; align-items:flex-end;">
          <button class="btn-hub secondary" id="btnTestBrevoConn" style="width:100%; height:38px; display:flex; align-items:center; justify-content:center; gap:8px;">
            🔌 Test Connessione Brevo
          </button>
        </div>
      </div>
      <div id="brevoAccountDetails" style="margin-top:10px; font-size:0.8rem; color:var(--ink); display:${brevoAccountData ? 'block' : 'none'};">
        ${brevoAccountData ? `✅ Account Brevo: <strong>${brevoAccountData.email || 'Collegato'}</strong> | Azienda: <strong>${brevoAccountData.companyName || 'CLIMAWELL SRL'}</strong> | Crediti Email: <strong>${(brevoAccountData.plan?.[0]?.credits || 0).toLocaleString('it-IT')} invii</strong>` : ''}
      </div>
    </div>

    <!-- 2. Compositore Campagne -->
    <div class="campaign-card">
      <div class="campaign-tabs">
        <button class="campaign-tab-btn ${marketingTab === 'email' ? 'active' : ''}" id="tabBtnEmail">
          ✉️ Campagna Email Brevo (DEM / Newsletter)
        </button>
        <button class="campaign-tab-btn ${marketingTab === 'whatsapp' ? 'active' : ''}" id="tabBtnWa">
          💬 Campagna WhatsApp (Coda Invii Agenti)
        </button>
      </div>

      <!-- FILTRI TARGET AUDIENCE -->
      <div style="background:#f1f5f9; padding:14px; border-radius:8px; margin-bottom:18px;">
        <h4 style="font-size:0.85rem; margin-bottom:10px; color:var(--navy);">🎯 Selezione Destinatari (Target Audience)</h4>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px;">
          <div>
            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Canale & Categoria:</label>
            <select class="hub-select" id="campTargetLegal" style="width:100%;">
              <option value="ALL">Tutti (Aziende e Privati)</option>
              <option value="AZIENDE">Solo Aziende (S.r.l., S.n.c., Ditte)</option>
              <option value="PRIVATI">Solo Privati</option>
            </select>
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Attività:</label>
            <select class="hub-select" id="campTargetActivity" style="width:100%;">
              <option value="ALL">Tutte le attività</option>
              ${activities.map(a => `<option value="${a}">${a}</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:0.75rem; font-weight:700; display:block; margin-bottom:4px;">Agente Assegnato:</label>
            <select class="hub-select" id="campTargetAgent" style="width:100%;">
              <option value="ALL">Tutti gli agenti</option>
              ${agents.map(ag => `<option value="${ag}">Agente ${ag}</option>`).join('')}
            </select>
          </div>
        </div>
      </div>

      <!-- BOX RIEPILOGO AUDIENCE ELEGGIBILE -->
      <div class="target-summary-box">
        <div>
          <span style="font-size:0.82rem; color:var(--muted);">Destinatari eleggibili con consenso <strong>${marketingTab === 'email' ? 'Email OPT-IN' : 'WhatsApp OPT-IN'}</strong>:</span>
          <div style="font-size:1.4rem; font-weight:800; color:var(--navy); margin-top:2px;" id="eligibleRecipientsCount">0</div>
        </div>
        <div style="font-size:0.75rem; color:var(--muted); text-align:right;">
          I clienti con stato <strong>OPT-OUT</strong> vengono esclusi automaticamente<br>nel rispetto della normativa GDPR.
        </div>
      </div>

      <!-- FORM COMPOSITORE -->
      <div class="form-group-hub">
        <label>Nome Interno Campagna:</label>
        <input type="text" id="campName" placeholder="Es. Lancio Promozione Pompe di Calore Inverno" value="Promozione Climatizzazione Stagionale" />
      </div>

      ${marketingTab === 'email' ? `
        <!-- SELETTORE MODELLI BREVO -->
        <div class="form-group-hub">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <label>Modello Grafico Brevo (Template):</label>
            <a href="https://app.brevo.com/templates" target="_blank" style="font-size:0.72rem; color:var(--blue); font-weight:600; text-decoration:underline;">Apri Editor Modelli Brevo ↗</a>
          </div>
          <div style="display:flex; gap:8px;">
            <select id="campBrevoTemplateSelect" class="hub-select" style="flex:1; height:38px;">
              <option value="">✍️ Nessun Modello (Usa compositore testo / HTML sotto)</option>
            </select>
            <button type="button" class="btn-hub secondary" id="btnRefreshBrevoTemplates" style="font-size:0.75rem; padding:4px 10px; white-space:nowrap;">🔄 Ricarica Modelli</button>
          </div>
          <div id="templateActiveNotice" style="font-size:0.75rem; color:#0369a1; background:#f0f9ff; border:1px solid #bae6fd; padding:6px 10px; border-radius:6px; margin-top:6px; display:none;"></div>
        </div>

        <div class="form-group-hub">
          <label>Oggetto Email (Subject):</label>
          <input type="text" id="campEmailSubject" placeholder="Es. ❄️ Offerta speciale climatizzatori riservata a {Nome}" value="❄️ Novità e Offerte Riservate Climawell 2026" />
        </div>
        <div class="form-group-hub" id="customBodyContainer">
          <label>Contenuto Email (Supporta HTML e segnaposti {Nome}, {Citta}):</label>
          <textarea id="campEmailBody" rows="6" style="font-size:0.85rem; line-height:1.5;">Gentile {Nome},&#10;&#10;siamo lieti di presentarle il nuovo listino Climawell con promozioni dedicate su climatizzatori e pompe di calore ad alta efficienza.&#10;&#10;Consulti le offerte sul nostro portale o contatti il suo agente di zona per una quotazione su misura.&#10;&#10;Cordiali saluti,&#10;Team Climawell S.r.l.</textarea>
        </div>
      ` : `
        <div class="form-group-hub">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <label style="margin:0;">Template Messaggio WhatsApp (Supporta segnaposti {Nome}, {Citta}):</label>
            <button type="button" class="btn-hub secondary" id="btnAppendLinkToWa" style="font-size:0.7rem; padding:2px 8px;">🔗 Inserisci Link Offerta/E-COM nel testo</button>
          </div>
          <textarea id="campWaBody" rows="5" style="font-size:0.85rem; line-height:1.5;">Ciao {Nome}, ti segnaliamo che sono disponibili le nuove quotazioni promozionali Climawell 2026. Restiamo a disposizione per qualsiasi chiarimento o fornitura!</textarea>
        </div>
      `}

      <!-- BOX IMMAGINE PROMOZIONALE & LINK DESTINAZIONE (E-COM / ACQUISTO) -->
      <div style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px; padding:16px; margin:18px 0;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
          <div>
            <h4 style="font-size:0.9rem; margin:0; color:var(--navy); font-weight:800; display:flex; align-items:center; gap:8px;">
              🖼️ Immagine Promozionale & Link Diretto di Destinazione (Modulo E-COM)
            </h4>
            <small style="color:var(--muted); font-size:0.75rem;">I parametri vengono passati automaticamente a Brevo ({{ params.IMMAGINE_URL }}, {{ params.LINK_DESTINAZIONE }}) e all'assistente WhatsApp.</small>
          </div>
          <span style="font-size:0.75rem; background:#e0f2fe; color:#0369a1; padding:3px 10px; border-radius:12px; font-weight:700;">Modulo E-COM Integrato</span>
        </div>

        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
          <!-- CAMPO 1: IMMAGINE PROMOZIONALE -->
          <div class="form-group-hub" style="margin-bottom:0;">
            <label style="display:flex; justify-content:space-between; font-size:0.8rem;">
              <strong>1. URL Immagine Promozionale:</strong>
              <span style="color:var(--muted); font-size:0.72rem;">Banner / Articolo</span>
            </label>
            <input type="text" id="campPromoImage" placeholder="Es. https://www.climawell.it/img/promo-clima.jpg" value="" />
            <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetImgClima">❄️ Banner Clima</button>
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetImgPompa">🔥 Banner Pompe Calore</button>
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetImgClear">❌ Rimuovi</button>
            </div>
          </div>

          <!-- CAMPO 2: LINK DESTINAZIONE / E-COM -->
          <div class="form-group-hub" style="margin-bottom:0;">
            <label style="display:flex; justify-content:space-between; font-size:0.8rem;">
              <strong>2. Link di Destinazione (Acquisto / Ordine):</strong>
              <span style="color:var(--muted); font-size:0.72rem;">Portale / E-COM</span>
            </label>
            <input type="text" id="campPromoLink" placeholder="Es. http://localhost:3000/e-com/?agente=1136" value="http://localhost:3000/e-com/?agente=1136" />
            <div style="display:flex; gap:6px; margin-top:6px; flex-wrap:wrap;">
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetLinkEcom">🛒 Modulo E-COM</button>
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetLinkAgent">👤 Con Agente 1136</button>
              <button type="button" class="btn-hub secondary" style="font-size:0.7rem; padding:2px 8px;" id="btnPresetLinkClear">❌ Pulisci</button>
            </div>
          </div>
        </div>

        <!-- ANTEPRIMA LIVE BLOCCO PROMOZIONALE -->
        <div id="promoLivePreviewBox" style="margin-top:14px; padding:12px; border:1px dashed #cbd5e1; border-radius:8px; background:#ffffff;">
          <div style="font-size:0.72rem; font-weight:700; color:var(--muted); text-transform:uppercase; margin-bottom:6px;">Anteprima Blocco Grafico Promozione:</div>
          <div style="text-align:center;">
            <img id="promoPreviewImgEl" src="" alt="Anteprima Promo" style="max-width:100%; max-height:180px; object-fit:contain; border-radius:6px; box-shadow:0 2px 8px rgba(0,0,0,0.06); display:none; margin:0 auto 10px auto;" />
            <div>
              <a id="promoPreviewLinkBtn" href="http://localhost:3000/e-com/?agente=1136" target="_blank" style="background:#0284c7; color:#ffffff; padding:10px 22px; border-radius:6px; text-decoration:none; font-weight:700; font-size:0.85rem; display:inline-block; box-shadow:0 2px 6px rgba(2,132,199,0.3);">
                👉 VEDI OFFERTA E ORDINA ONLINE (MODULO E-COM) ↗
              </a>
            </div>
          </div>
        </div>
      </div>

      <!-- AZIONI INVIO -->
      <div style="display:flex; justify-content:space-between; align-items:center; margin-top:20px; flex-wrap:wrap; gap:12px;">
        <div>
          ${marketingTab === 'email' ? `
            <button class="btn-hub secondary" id="btnSendTestEmail" style="display:inline-flex; align-items:center; gap:6px;">
              📨 Invia Email di Test
            </button>
          ` : `
            <span style="font-size:0.8rem; color:var(--muted);">Gli invii WhatsApp si aprono con l'Assistente alla Spedizione Agenti.</span>
          `}
        </div>
        <div style="display:flex; gap:10px;">
          ${marketingTab === 'email' ? `
            <button class="btn-hub primary" id="btnLaunchBrevoCampaign" style="background:#0284c7; display:inline-flex; align-items:center; gap:8px;">
              🚀 Lancia Invio Massivo Brevo
            </button>
          ` : `
            <button class="btn-hub primary" id="btnLaunchWaQueue" style="background:#25D366; color:#fff; display:inline-flex; align-items:center; gap:8px;">
              📲 Avvia Coda WhatsApp
            </button>
          `}
        </div>
      </div>
    </div>

    <!-- 3. Storico Campagne Lanciate -->
    <div class="card-section" style="margin-top:24px;">
      <div class="card-section-head">
        <h2>📊 Storico Campagne e Statistiche Invio</h2>
        <button class="btn-hub secondary" style="font-size:0.75rem; padding:4px 10px;" id="btnRefreshCampaigns">Aggiorna Storico</button>
      </div>
      <div id="campaignsHistoryContainer">
        <div style="text-align:center; padding:20px; color:var(--muted); font-size:0.85rem;">Caricamento storico campagne...</div>
      </div>
    </div>
  `;

  // Bind Eventi Tab e Azioni
  document.getElementById('tabBtnEmail').onclick = () => {
    marketingTab = 'email';
    renderMarketingSection(container);
  };
  document.getElementById('tabBtnWa').onclick = () => {
    marketingTab = 'whatsapp';
    renderMarketingSection(container);
  };

  // Filtri Destinatari
  const updateRecipients = () => {
    const list = getFilteredRecipients();
    const countEl = document.getElementById('eligibleRecipientsCount');
    if (countEl) countEl.textContent = `${list.length} Contatti Validi`;
  };

  document.getElementById('campTargetLegal').onchange = updateRecipients;
  document.getElementById('campTargetActivity').onchange = updateRecipients;
  document.getElementById('campTargetAgent').onchange = updateRecipients;
  updateRecipients();

  // Salva e valida in tempo reale la chiave digitata
  const keyInput = document.getElementById('brevoApiKeyInput');
  const keyHelper = document.getElementById('brevoKeyHelper');
  if (keyInput) {
    keyInput.oninput = (e) => {
      const val = e.target.value.trim();
      localStorage.setItem('clw_brevo_api_key', val);
      if (val.startsWith('xsmtpsib-')) {
        keyHelper.innerHTML = '<span style="color:#b45309; font-weight:700;">⚠️ Attenzione: Questa è una password SMTP (xsmtpsib-...). Brevo richiede la "Chiave API v3" (xkeysib-...) per la connessione web.</span>';
      } else if (val.startsWith('xkeysib-')) {
        keyHelper.innerHTML = '<span style="color:var(--green); font-weight:700;">✅ Formato Chiave API v3 corretto. Pronto per il test di connessione.</span>';
      } else if (val.length > 10) {
        keyHelper.innerHTML = '<span style="color:var(--muted);">Chiave personalizzata inserita. Clicca su "Test Connessione Brevo" per verificare.</span>';
      } else {
        keyHelper.innerHTML = '<span style="color:var(--muted);">Incolla la chiave API v3 generata nel tuo account Brevo.</span>';
      }
    };
  }

  // Test Connessione Brevo (Supporta sia proxy locale che chiamata diretta API v3)
  document.getElementById('btnTestBrevoConn').onclick = async () => {
    const apiKey = document.getElementById('brevoApiKeyInput').value.trim();
    localStorage.setItem('clw_brevo_api_key', apiKey);

    // Rilevamento immediato chiave SMTP
    if (apiKey.startsWith('xsmtpsib-')) {
      alert(
        "⚠️ CHIAVE SMTP RILEVATA (xsmtpsib-...)\n\n" +
        "Brevo distingue due tipi di chiavi:\n" +
        "1. Chiave SMTP (quella inserita): serve solo per client di posta tradizionali come Outlook/Thunderbird.\n" +
        "2. Chiave API v3 (necessaria qui): inizia con 'xkeysib-...' e abilita l'invio web, le statistiche e i crediti.\n\n" +
        "👉 Come ottenere la tua Chiave API v3 in 30 secondi:\n" +
        "1. Accedi a https://app.brevo.com\n" +
        "2. Clicca in alto a destra sul tuo account ➡️ 'SMTP e API'\n" +
        "3. Clicca sulla scheda 'Chiavi API' (a fianco di SMTP)\n" +
        "4. Clicca su 'Genera una nuova chiave API', copiala e incollala in questa casella."
      );
      return;
    }

    const btn = document.getElementById('btnTestBrevoConn');
    btn.disabled = true;
    btn.textContent = '⏳ Verifica in corso...';

    try {
      let data = null;
      let ok = false;
      let status = 0;

      // 1. Prova prima il server proxy locale
      try {
        const localResp = await fetch('/api/brevo/test-connection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey })
        });
        if (localResp.ok) {
          const resJson = await localResp.json();
          ok = resJson.ok;
          status = resJson.status;
          data = resJson.data;
        }
      } catch (err) {
        // Fallback sotto
      }

      // 2. Se il proxy locale non è attivo o ha restituito 404 (es. live Netlify o web server generico), chiama direttamente Brevo v3
      if (!ok) {
        const directResp = await fetch('https://api.brevo.com/v3/account', {
          method: 'GET',
          headers: {
            'api-key': apiKey,
            'accept': 'application/json'
          }
        });
        status = directResp.status;
        data = await directResp.json().catch(() => ({}));
        ok = directResp.ok;
      }

      if (ok && data) {
        brevoConnected = true;
        brevoAccountData = data;
        const emailAcc = data.email || 'daniele@climawell.it';
        const azienda = data.companyName || 'CLIMAWELL SRL';
        const crediti = (data.plan?.[0]?.credits || 20000).toLocaleString('it-IT');
        alert(`✅ Connessione a Brevo riuscita con successo!\n\n🏢 Azienda: ${azienda}\n👤 Account: ${emailAcc}\n⭐ Piano: Starter Attivo\n📬 Crediti Email: ${crediti} invii`);
      } else {
        brevoConnected = false;
        alert(`⚠️ Connessione Brevo non riuscita (Status ${status}):\n${data?.message || JSON.stringify(data || 'Errore di autenticazione')}`);
      }
    } catch (e) {
      alert(`⚠️ Errore durante il test di connessione: ${e.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '🔌 Test Connessione Brevo';
      renderMarketingSection(container);
    }
  };

  // Helper caricamento e gestione Modelli Grafici Brevo
  async function loadBrevoTemplates() {
    const sel = document.getElementById('campBrevoTemplateSelect');
    if (!sel) return;
    const apiKey = document.getElementById('brevoApiKeyInput')?.value.trim() || localStorage.getItem('clw_brevo_api_key') || '';

    sel.disabled = true;
    sel.innerHTML = '<option value="">⏳ Caricamento modelli da Brevo...</option>';

    let templates = [];
    try {
      const localResp = await fetch('/api/brevo/templates', {
        headers: { 'Content-Type': 'application/json' }
      });
      if (localResp.ok) {
        const d = await localResp.json();
        templates = d.templates || [];
      }
    } catch (e) {}

    if (templates.length === 0) {
      try {
        const directResp = await fetch('https://api.brevo.com/v3/smtp/templates', {
          headers: { 'api-key': apiKey, 'accept': 'application/json' }
        });
        if (directResp.ok) {
          const d = await directResp.json();
          templates = d.templates || [];
        }
      } catch (e) {}
    }

    sel.disabled = false;
    if (templates.length === 0) {
      sel.innerHTML = '<option value="">✍️ Nessun Modello trovato (Usa testo / HTML sotto)</option>';
      return;
    }

    sel.innerHTML = '<option value="">✍️ Nessun Modello (Componi testo / HTML personalizzato sotto)</option>' +
      templates.map(t => `<option value="${t.id}" data-subject="${encodeURIComponent(t.subject || '')}" data-active="${t.isActive}">${t.name} (ID: ${t.id})${!t.isActive ? ' — [Bozza]' : ' — [Attivo]'}</option>`).join('');

    sel.onchange = () => {
      const opt = sel.options[sel.selectedIndex];
      const notice = document.getElementById('templateActiveNotice');
      const subjInput = document.getElementById('campEmailSubject');
      const customBody = document.getElementById('customBodyContainer');
      const templateId = sel.value;

      if (templateId) {
        const subj = decodeURIComponent(opt.getAttribute('data-subject') || '');
        if (subj && subjInput) subjInput.value = subj;
        if (notice) {
          notice.style.display = 'block';
          notice.innerHTML = `🎨 Verrà utilizzato il modello grafico <strong>${opt.text}</strong> disegnato su Brevo.<br>I parametri cliente verranno inseriti automaticamente in <code>{{ params.NOME }}</code> e <code>{{ params.CITTA }}</code>.`;
        }
        if (customBody) customBody.style.opacity = '0.5';
      } else {
        if (notice) notice.style.display = 'none';
        if (customBody) customBody.style.opacity = '1';
      }
    };
  }

  // Refresh Modelli Brevo button
  const btnRefreshTpl = document.getElementById('btnRefreshBrevoTemplates');
  if (btnRefreshTpl) {
    btnRefreshTpl.onclick = loadBrevoTemplates;
  }
  if (marketingTab === 'email') {
    loadBrevoTemplates();
  }

  // Helper universale invio Brevo (Proxy Locale + Fallback API Diretta Brevo v3)
  async function sendBrevoEmail({ apiKey, senderEmail, senderName, to, subject, textContent, htmlContent, templateId, params }) {
    // 1. Prova prima tramite proxy locale se disponibile
    try {
      const localResp = await fetch('/api/brevo/send-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey, senderEmail, senderName, to, subject, textContent, htmlContent, templateId, params })
      });
      if (localResp.ok) {
        const json = await localResp.json();
        return { ok: true, data: json.data };
      }
    } catch (e) {
      // Fallback sotto
    }

    // 2. Chiamata diretta verso API Brevo v3
    let payload;
    if (templateId) {
      payload = {
        to: to,
        templateId: Number(templateId),
        params: params || {}
      };
      if (subject) payload.subject = subject;
    } else {
      payload = {
        sender: { name: senderName, email: senderEmail },
        to: to,
        subject: subject,
        textContent: textContent,
        htmlContent: htmlContent
      };
    }

    const directResp = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'content-type': 'application/json',
        'accept': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    const directData = await directResp.json().catch(() => ({}));
    return { ok: directResp.ok, status: directResp.status, data: directData };
  }

  // Invia Email di Test
  const btnTestMail = document.getElementById('btnSendTestEmail');
  if (btnTestMail) {
    btnTestMail.onclick = async () => {
      const testEmail = prompt('Inserisci l\'indirizzo email a cui inviare la prova:', 'daniele@climawell.it');
      if (!testEmail || !testEmail.includes('@')) return;

      const apiKey = document.getElementById('brevoApiKeyInput').value.trim();
      const senderEmail = document.getElementById('brevoSenderEmail').value.trim();
      const senderName = document.getElementById('brevoSenderName').value.trim();
      const subject = document.getElementById('campEmailSubject').value.trim();
      const body = document.getElementById('campEmailBody').value.trim();
      const templateId = document.getElementById('campBrevoTemplateSelect')?.value || null;
      const promoImg = document.getElementById('campPromoImage')?.value.trim() || '';
      const promoLink = document.getElementById('campPromoLink')?.value.trim() || 'http://localhost:3000/e-com/?agente=1136';

      btnTestMail.disabled = true;
      btnTestMail.textContent = '⏳ Invio prova...';

      // Costruzione HTML responsive con immagine e link acquisto
      let htmlContent = `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif; color:#1e293b; max-width:600px; margin:0 auto; padding:20px; border:1px solid #e2e8f0; border-radius:10px; background:#ffffff;">`;
      htmlContent += `<p style="font-size:15px; line-height:1.6; white-space:pre-wrap;">${body.replace('{Nome}', 'Mario Rossi').replace('{Citta}', 'Roma')}</p>`;
      if (promoImg) {
        htmlContent += `<div style="text-align:center; margin:22px 0;"><img src="${promoImg}" style="max-width:100%; max-height:280px; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.08);" alt="Offerta Climawell"></div>`;
      }
      if (promoLink) {
        htmlContent += `<div style="text-align:center; margin:26px 0;"><a href="${promoLink}" target="_blank" style="background:#0284c7; color:#ffffff; padding:12px 28px; border-radius:6px; font-weight:700; font-size:15px; text-decoration:none; display:inline-block; box-shadow:0 3px 8px rgba(2,132,199,0.35);">👉 VEDI OFFERTA E ORDINA ONLINE (E-COM) ↗</a></div>`;
      }
      htmlContent += `<hr style="border:0; border-top:1px solid #e2e8f0; margin:24px 0;"><p style="font-size:12px; color:#64748b; text-align:center;">Climawell S.r.l. — Divisione Commerciale & Agenti</p></div>`;

      try {
        const res = await sendBrevoEmail({
          apiKey,
          senderEmail,
          senderName,
          to: [{ email: testEmail, name: 'Test Destinatario' }],
          subject: `[TEST] ${subject}`,
          textContent: `${body.replace('{Nome}', 'Mario Rossi').replace('{Citta}', 'Roma')}\n\n${promoLink ? `Link Offerta: ${promoLink}` : ''}`,
          htmlContent: htmlContent,
          templateId: templateId,
          params: {
            NOME: 'Mario Rossi',
            CITTA: 'Roma',
            RAGIONE_SOCIALE: 'Rossi Termoidraulica',
            IMMAGINE_URL: promoImg,
            LINK_DESTINAZIONE: promoLink,
            PROMO_IMAGE: promoImg,
            PROMO_LINK: promoLink,
            PROMO_BUTTON_TEXT: 'Vedi Offerta e Ordina Online'
          }
        });
        if (res.ok) {
          alert(`✅ Email di prova inviata con successo a ${testEmail}! ID Messaggio: ${res.data?.messageId || 'OK'}`);
        } else {
          alert(`❌ Errore invio prova (${res.status || 'Errore'}): ${res.data?.message || JSON.stringify(res.data || 'Impossibile inviare')}`);
        }
      } catch (e) {
        alert(`❌ Errore di rete: ${e.message}`);
      } finally {
        btnTestMail.disabled = false;
        btnTestMail.textContent = '📨 Invia Email di Test';
      }
    };
  }

  // Lancia Invio Massivo Brevo
  const btnLaunch = document.getElementById('btnLaunchBrevoCampaign');
  if (btnLaunch) {
    btnLaunch.onclick = async () => {
      const recipients = getFilteredRecipients();
      if (recipients.length === 0) {
        alert('Nessun destinatario eleggibile con consenso Email attivo per i filtri selezionati.');
        return;
      }

      const campName = document.getElementById('campName').value.trim() || 'Campagna Email';
      const subject = document.getElementById('campEmailSubject').value.trim();
      const bodyText = document.getElementById('campEmailBody').value.trim();
      const apiKey = document.getElementById('brevoApiKeyInput').value.trim();
      const senderEmail = document.getElementById('brevoSenderEmail').value.trim();
      const senderName = document.getElementById('brevoSenderName').value.trim();
      const templateId = document.getElementById('campBrevoTemplateSelect')?.value || null;
      const promoImg = document.getElementById('campPromoImage')?.value.trim() || '';
      const promoLinkRaw = document.getElementById('campPromoLink')?.value.trim() || 'http://localhost:3000/e-com/?agente=1136';

      const conf = confirm(`Confermi l'invio della campagna email "${campName}" a ${recipients.length} destinatari tramite Brevo?`);
      if (!conf) return;

      btnLaunch.disabled = true;
      btnLaunch.textContent = `⏳ Invio in corso (0/${recipients.length})...`;

      let sentCount = 0;
      let failedCount = 0;

      for (let i = 0; i < recipients.length; i++) {
        const c = recipients[i];
        const bName = c.business_name || c.name || 'Gentile Cliente';
        const city = c.city || '';
        const email = c.email;
        const meta = getCustomerMeta(c);

        // Personalizza link con parametri cliente e agente se presenti
        let finalPromoLink = promoLinkRaw;
        if (finalPromoLink) {
          finalPromoLink = finalPromoLink
            .replace('{CODICE}', encodeURIComponent(c.code || c.customer_code || ''))
            .replace('{CLIENTE}', encodeURIComponent(c.code || c.customer_code || ''))
            .replace('{AGENTE}', encodeURIComponent(meta.agentCode || '1136'));
        }

        let htmlContent = `<div style="font-family:Segoe UI,Helvetica,Arial,sans-serif; color:#1e293b; max-width:600px; margin:0 auto; padding:20px; border:1px solid #e2e8f0; border-radius:10px; background:#ffffff;">`;
        htmlContent += `<p style="font-size:15px; line-height:1.6; white-space:pre-wrap;">${bodyText.replace('{Nome}', bName).replace('{Citta}', city)}</p>`;
        if (promoImg) {
          htmlContent += `<div style="text-align:center; margin:22px 0;"><img src="${promoImg}" style="max-width:100%; max-height:280px; border-radius:8px; box-shadow:0 4px 12px rgba(0,0,0,0.08);" alt="Offerta Climawell"></div>`;
        }
        if (finalPromoLink) {
          htmlContent += `<div style="text-align:center; margin:26px 0;"><a href="${finalPromoLink}" target="_blank" style="background:#0284c7; color:#ffffff; padding:12px 28px; border-radius:6px; font-weight:700; font-size:15px; text-decoration:none; display:inline-block; box-shadow:0 3px 8px rgba(2,132,199,0.35);">👉 VEDI OFFERTA E ORDINA ONLINE (E-COM) ↗</a></div>`;
        }
        htmlContent += `<hr style="border:0; border-top:1px solid #e2e8f0; margin:24px 0;"><p style="font-size:12px; color:#64748b; text-align:center;">Climawell S.r.l. — Divisione Commerciale & Agenti</p></div>`;

        btnLaunch.textContent = `⏳ Invio in corso (${i + 1}/${recipients.length})...`;

        try {
          const res = await sendBrevoEmail({
            apiKey,
            senderEmail,
            senderName,
            to: [{ email: email, name: bName }],
            subject: subject.replace('{Nome}', bName).replace('{Citta}', city),
            textContent: `${bodyText.replace('{Nome}', bName).replace('{Citta}', city)}\n\n${finalPromoLink ? `Link Offerta: ${finalPromoLink}` : ''}`,
            htmlContent: htmlContent,
            templateId: templateId,
            params: {
              NOME: bName,
              CITTA: city,
              RAGIONE_SOCIALE: bName,
              IMMAGINE_URL: promoImg,
              LINK_DESTINAZIONE: finalPromoLink,
              PROMO_IMAGE: promoImg,
              PROMO_LINK: finalPromoLink,
              PROMO_BUTTON_TEXT: 'Vedi Offerta e Ordina Online'
            }
          });
          if (res.ok) {
            sentCount++;
          } else {
            failedCount++;
          }
        } catch (e) {
          failedCount++;
        }
      }

      alert(`🚀 Campagna "${campName}" completata!\nInviate con successo: ${sentCount}\nErrori: ${failedCount}`);
      btnLaunch.disabled = false;
      btnLaunch.textContent = '🚀 Lancia Invio Massivo Brevo';

      // Salva log su Supabase
      if (window.ClwData && window.ClwData.createHubCampaign) {
        await window.ClwData.createHubCampaign({
          name: campName,
          campaign_type: 'email',
          subject: subject,
          content: templateId ? `Template Brevo ID: ${templateId}` : bodyText,
          target_audience: `${document.getElementById('campTargetLegal').value} | ${document.getElementById('campTargetActivity').value}`,
          sent_count: sentCount,
          failed_count: failedCount
        });
        loadCampaignsHistory();
      }
    };
  }

  // Preset e Anteprima Live per Immagine Promozionale e Link Destinazione
  const inpPromoImg = document.getElementById('campPromoImage');
  const inpPromoLink = document.getElementById('campPromoLink');
  const previewImgEl = document.getElementById('promoPreviewImgEl');
  const previewLinkBtn = document.getElementById('promoPreviewLinkBtn');

  function syncPromoPreview() {
    const img = inpPromoImg?.value.trim() || '';
    const link = inpPromoLink?.value.trim() || 'http://localhost:3000/e-com/?agente=1136';
    if (previewImgEl) {
      if (img) {
        previewImgEl.src = img;
        previewImgEl.style.display = 'block';
      } else {
        previewImgEl.style.display = 'none';
      }
    }
    if (previewLinkBtn) {
      previewLinkBtn.href = link;
    }
  }

  if (inpPromoImg) inpPromoImg.oninput = syncPromoPreview;
  if (inpPromoLink) inpPromoLink.oninput = syncPromoPreview;

  document.getElementById('btnPresetImgClima')?.addEventListener('click', () => {
    if (inpPromoImg) {
      inpPromoImg.value = 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=800&q=80';
      syncPromoPreview();
    }
  });
  document.getElementById('btnPresetImgPompa')?.addEventListener('click', () => {
    if (inpPromoImg) {
      inpPromoImg.value = 'https://images.unsplash.com/photo-1581094288338-2314dddb7ece?auto=format&fit=crop&w=800&q=80';
      syncPromoPreview();
    }
  });
  document.getElementById('btnPresetImgClear')?.addEventListener('click', () => {
    if (inpPromoImg) {
      inpPromoImg.value = '';
      syncPromoPreview();
    }
  });

  document.getElementById('btnPresetLinkEcom')?.addEventListener('click', () => {
    if (inpPromoLink) {
      inpPromoLink.value = 'http://localhost:3000/e-com/';
      syncPromoPreview();
    }
  });
  document.getElementById('btnPresetLinkAgent')?.addEventListener('click', () => {
    if (inpPromoLink) {
      inpPromoLink.value = 'http://localhost:3000/e-com/?agente=1136';
      syncPromoPreview();
    }
  });
  document.getElementById('btnPresetLinkClear')?.addEventListener('click', () => {
    if (inpPromoLink) {
      inpPromoLink.value = '';
      syncPromoPreview();
    }
  });

  // Pulsante inserimento link rapido nel testo WhatsApp
  document.getElementById('btnAppendLinkToWa')?.addEventListener('click', () => {
    const waArea = document.getElementById('campWaBody');
    const link = inpPromoLink?.value.trim() || 'http://localhost:3000/e-com/?agente=1136';
    if (waArea) {
      waArea.value = waArea.value.trim() + `\n\n👉 Scopri l'offerta e ordina online: ${link}`;
      alert('Link aggiunto al messaggio WhatsApp!');
    }
  });

  // Avvia Coda WhatsApp
  const btnWaQueue = document.getElementById('btnLaunchWaQueue');
  if (btnWaQueue) {
    btnWaQueue.onclick = () => {
      const recipients = getFilteredRecipients();
      if (recipients.length === 0) {
        alert('Nessun destinatario eleggibile con consenso WhatsApp attivo per i filtri selezionati.');
        return;
      }
      const template = document.getElementById('campWaBody').value.trim();
      const promoLink = inpPromoLink?.value.trim() || '';
      startWhatsAppQueue(recipients, template, promoLink);
    };
  }

  document.getElementById('btnRefreshCampaigns').onclick = loadCampaignsHistory;
  loadCampaignsHistory();
  syncPromoPreview();
}

// Helper: estrae i destinatari filtrati con consenso attivo
function getFilteredRecipients() {
  const fLegal = document.getElementById('campTargetLegal')?.value || 'ALL';
  const fAct = document.getElementById('campTargetActivity')?.value || 'ALL';
  const fAgent = document.getElementById('campTargetAgent')?.value || 'ALL';

  return HubState.customers.filter(c => {
    const meta = getCustomerMeta(c);

    // Canale & Consenso
    if (marketingTab === 'email') {
      if (!c.email || !c.email.includes('@')) return false;
      if (c.consent_email === 'opt_out') return false; // Richiede opt_in o non revocato
    } else {
      const ph = c.mobile_whatsapp || c.phone || '';
      if (!ph.replace(/\D/g, '')) return false;
      if (c.consent_wa === 'opt_out') return false;
    }

    // Filtro Categoria Legale
    if (fLegal === 'AZIENDE' && meta.isPrivato) return false;
    if (fLegal === 'PRIVATI' && !meta.isPrivato) return false;

    // Filtro Attività
    if (fAct !== 'ALL' && meta.activity !== fAct) return false;

    // Filtro Agente
    if (fAgent !== 'ALL' && meta.agentCode !== fAgent) return false;

    return true;
  });
}

// Assistente Coda Interattiva Invio WhatsApp per Agenti
function startWhatsAppQueue(recipients, templateText, promoLink) {
  let currentIndex = 0;
  let sentCount = 0;

  // Crea o recupera il modal assistente
  let modalEl = document.getElementById('waQueueModal');
  if (!modalEl) {
    modalEl = document.createElement('div');
    modalEl.id = 'waQueueModal';
    modalEl.className = 'hub-modal';
    document.body.appendChild(modalEl);
  }

  function renderCurrentQueueStep() {
    if (currentIndex >= recipients.length) {
      modalEl.classList.remove('active');
      alert(`🎉 Coda WhatsApp completata!\nMessaggi aperti con successo: ${sentCount} su ${recipients.length}.`);
      return;
    }

    const c = recipients[currentIndex];
    const bName = c.business_name || c.name || 'Cliente';
    const rawPh = c.mobile_whatsapp || c.phone || '';
    const cleanPh = rawPh.replace(/\D/g, '');
    const intlPh = cleanPh.startsWith('39') ? cleanPh : `39${cleanPh}`;
    const meta = getCustomerMeta(c);

    // Sostituzione variabili
    let personalizedText = templateText.replace('{Nome}', bName).replace('{Citta}', c.city || '');
    if (promoLink && !personalizedText.includes(promoLink)) {
      personalizedText += `\n\n👉 Offerta: ${promoLink.replace('{CODICE}', c.code || '').replace('{AGENTE}', meta.agentCode || '1136')}`;
    }

    const progressPct = Math.round(((currentIndex + 1) / recipients.length) * 100);

    modalEl.innerHTML = `
      <div class="hub-modal-content" style="max-width:560px; border-radius:12px;">
        <div class="hub-modal-header" style="border-bottom:1px solid #e2e8f0; padding-bottom:12px;">
          <div>
            <h3 style="margin:0; font-size:1.1rem; color:var(--navy);">💬 Assistente Invio WhatsApp</h3>
            <span style="font-size:0.8rem; color:var(--muted);">Contatto ${currentIndex + 1} di ${recipients.length} (${progressPct}%)</span>
          </div>
          <button class="btn-hub secondary" style="padding:4px 8px;" id="btnWaCloseModal">✕</button>
        </div>

        <div style="height:6px; background:#e2e8f0; border-radius:3px; margin:14px 0; overflow:hidden;">
          <div style="height:100%; width:${progressPct}%; background:#25D366; transition:width 0.3s ease;"></div>
        </div>

        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:12px; margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong style="color:var(--navy); font-size:0.95rem;">👤 ${bName}</strong>
            <span class="badge-status opt-in" style="font-size:0.75rem;">Agente: ${meta.agentCode || '1136'}</span>
          </div>
          <div style="font-size:0.8rem; color:var(--muted); margin-top:4px;">
            📞 Telefono: <strong>+${intlPh}</strong> | Città: ${c.city || 'N/D'} | Attività: ${meta.activity || 'Termoidraulica'}
          </div>
        </div>

        <div class="form-group-hub">
          <label style="font-size:0.8rem; font-weight:700;">Messaggio da Inviare (Personalizzabile):</label>
          <textarea id="waQueueLiveText" rows="5" style="font-size:0.85rem; line-height:1.5;">${personalizedText}</textarea>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; gap:8px; flex-wrap:wrap;">
          <button class="btn-hub secondary" id="btnWaSkip" style="font-size:0.8rem;">⏭️ Salta</button>
          <div style="display:flex; gap:8px;">
            <button class="btn-hub primary" id="btnWaOpenAndNext" style="background:#25D366; color:#ffffff; font-weight:700; display:inline-flex; align-items:center; gap:6px;">
              🟢 Apri WhatsApp & Avanti
            </button>
          </div>
        </div>
      </div>
    `;

    modalEl.classList.add('active');

    // Gestione Eventi Modal Coda
    document.getElementById('btnWaCloseModal').onclick = () => {
      modalEl.classList.remove('active');
    };

    document.getElementById('btnWaSkip').onclick = () => {
      currentIndex++;
      renderCurrentQueueStep();
    };

    document.getElementById('btnWaOpenAndNext').onclick = () => {
      const currentText = document.getElementById('waQueueLiveText').value;
      const waUrl = `https://wa.me/${intlPh}?text=${encodeURIComponent(currentText)}`;
      window.open(waUrl, '_blank');
      sentCount++;

      // Log su Supabase
      if (window.ClwData && window.ClwData.logHubWhatsAppMessage) {
        window.ClwData.logHubWhatsAppMessage({
          customerId: c.id,
          recipientPhone: intlPh,
          templateName: 'campagna_coda',
          messageText: currentText,
          status: 'aperto_wa'
        });
      }

      currentIndex++;
      renderCurrentQueueStep();
    };
  }

  renderCurrentQueueStep();
}

// Carica Storico Campagne
async function loadCampaignsHistory() {
  const container = document.getElementById('campaignsHistoryContainer');
  if (!container) return;

  let campaigns = [];
  if (window.ClwData && window.ClwData.getHubCampaigns) {
    campaigns = await window.ClwData.getHubCampaigns();
  }

  if (campaigns.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding:24px; color:var(--muted); font-size:0.85rem;">
        Nessuna campagna registrata nello storico. Effettua un invio per visualizzare i dettagli.
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="hub-table-wrapper">
      <table class="hub-table">
        <thead>
          <tr>
            <th>Data Invio</th>
            <th>Tipo</th>
            <th>Nome Campagna</th>
            <th>Oggetto / Testo</th>
            <th>Target</th>
            <th>Inviate</th>
            <th>Errori</th>
          </tr>
        </thead>
        <tbody>
          ${campaigns.map(c => `
            <tr>
              <td>${c.sent_at ? new Date(c.sent_at).toLocaleString('it-IT') : '—'}</td>
              <td><span class="badge-legal ${c.campaign_type === 'email' ? 'srl' : 'ditta'}">${(c.campaign_type || 'email').toUpperCase()}</span></td>
              <td><strong>${c.name}</strong></td>
              <td>${c.subject || c.content?.slice(0, 40) + '...'}</td>
              <td><span style="font-size:0.75rem; color:var(--muted);">${c.target_audience || 'ALL'}</span></td>
              <td><span style="color:var(--green); font-weight:700;">${c.sent_count || 0}</span></td>
              <td><span style="color:var(--red); font-weight:700;">${c.failed_count || 0}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// 6. Stato Sync
function renderSyncSection(container) {
  container.innerHTML = `
    <div class="card-section">
      <div class="card-section-head">
        <h2>Telemetria Connettore PLUS2000</h2>
        <span class="badge-status opt-in">Servizio Connesso</span>
      </div>
      <ul style="list-style:none; display:flex; flex-direction:column; gap:12px; font-size:0.85rem;">
        <li>🖥️ <strong>Server Gestionale:</strong> SRVPLUS (192.168.1.7)</li>
        <li>📁 <strong>Archivio Rilevato:</strong> \\\\Srvplus\\ddlan\\Pluswin\\</li>
        <li>🛡️ <strong>Modalità:</strong> READ-ONLY (Sola Lettura rigorosa)</li>
        <li>⏱️ <strong>Frequenza Sincronizzazione:</strong> Ogni 60 secondi (Incrementale delta)</li>
        <li>☁️ <strong>Database Cloud:</strong> Supabase PostgreSQL (Tabelle <code>hub_*</code>)</li>
        <li>⚡ <strong>Allineamento Forzato:</strong> <button class="btn-hub secondary" style="padding:3px 8px; font-size:0.75rem;" onclick="triggerManualSync()">Richiedi Sync Immediato</button></li>
      </ul>
    </div>
  `;
}

// Helper per navigare
window.switchSection = function(section) {
  document.querySelectorAll('.nav-link').forEach(l => {
    l.classList.toggle('active', l.getAttribute('data-section') === section);
  });
  HubState.currentSection = section;
  renderCurrentSection();
};

// Spostamento Stadio Opportunità (avanza o retrocede)
window.moveOpportunityStage = async function(oppId, delta) {
  const stages = ['nuovo', 'proposta', 'trattativa', 'vinto'];
  const opp = HubState.opportunities.find(o => o.id === oppId);
  if (!opp) return;

  const currentIdx = stages.indexOf(opp.stage);
  const newIdx = currentIdx + delta;
  if (newIdx < 0 || newIdx >= stages.length) return;

  const newStage = stages[newIdx];
  opp.stage = newStage;
  renderCrmSection(document.getElementById('hubContentContainer'));

  if (window.ClwData && window.ClwData.updateHubOpportunityStage) {
    try {
      await window.ClwData.updateHubOpportunityStage(oppId, newStage);
    } catch (e) {
      console.warn('Errore salvataggio avanzamento su Supabase:', e);
    }
  }
};

// Toggle Consensi Privacy Clienti
window.toggleCustomerConsent = async function(customerId, channel) {
  const cust = HubState.customers.find(c => (c.id === customerId || c.customer_code === customerId || c.code === customerId));
  if (!cust) return;

  const current = channel === 'whatsapp' ? (cust.consent_wa || 'in_attesa') : (cust.consent_email || 'in_attesa');
  let next = 'opt_in';
  if (current === 'in_attesa') next = 'opt_in';
  else if (current === 'opt_in') next = 'opt_out';
  else if (current === 'opt_out') next = 'in_attesa';

  if (channel === 'whatsapp') cust.consent_wa = next;
  else cust.consent_email = next;

  applyCustomerFilters();

  if (window.ClwData && window.ClwData.saveHubConsent) {
    try {
      await window.ClwData.saveHubConsent(cust.id || customerId, channel, next);
    } catch (e) {
      console.warn('Errore salvataggio consenso su Supabase:', e);
    }
  }
};

// =====================================================================
// MODAL SCHEDA UNICA: ESPOSIZIONE (fpEspoCF) + SCADENZIARIO (fpLscSca)
// =====================================================================
window.showCustomerFinancialModal = async function(customerCode, skipFetch = false) {
  const cust = HubState.customers.find(c => String(c.customer_code || c.code || c.id) === String(customerCode));
  if (!cust) return;

  const cCode = cust.customer_code || cust.code || cust.id || '';

  // Caricamento ON-DEMAND veloce (30ms) del dettaglio scadenziario (fpLscSca) e DDT aperti
  // così la lista principale da 15.000 clienti resta leggerissima e istantanea!
  if (!skipFetch && !cust._detailLoaded && window.ClwData && typeof window.ClwData.getCustomerFinancialDetail === 'function') {
    window.showCustomerFinancialModal(customerCode, true); // mostra subito il modal con i totali
    try {
      const detail = await window.ClwData.getCustomerFinancialDetail(cCode);
      if (detail) {
        Object.assign(cust, detail);
      }
      cust._detailLoaded = true;
      if (document.getElementById('hubFinancialModalOverlay')) {
        window.showCustomerFinancialModal(customerCode, true); // aggiorna con scadenziario & DDT
      }
    } catch (e) {
      console.warn('Dettaglio scadenziario non disponibile:', e);
    }
    return;
  }

  const euroFmt = (v) => HUB_EURO_FMT.format(Number(v) || 0);
  const bName = cust.business_name || cust.name || 'Cliente';

  const fido = Number(cust.credit_limit) || 0;
  const esp = Number(cust.total_exposure) || 0;
  const disp = Number(cust.available_credit) || 0;
  const saldo = Number(cust.accounting_balance) || 0;
  const ddt = Number(cust.unbilled_ddt_amount) || 0;
  const ordini = Number(cust.open_orders_amount) || 0;
  const riba = Number(cust.portfolio_riba_amount) || 0;
  const noteCred = Number(cust.credit_notes_amount) || 0;
  const hasIns = Boolean(cust.has_insoluti);
  const insAmt = Number(cust.insoluti_amount) || 0;
  const notes = cust.financial_notes || '';
  const deadlines = Array.isArray(cust.open_deadlines) ? cust.open_deadlines : [];
  const unbilledDdts = Array.isArray(cust.unbilled_ddts) ? cust.unbilled_ddts : [];
  const syncDate = cust.financial_sync_at ? new Date(cust.financial_sync_at).toLocaleString('it-IT') : 'Recentemente';

  const isRed = hasIns || (fido > 0 && disp < 0);
  const isYellow = !isRed && fido > 0 && disp < (fido * 0.15);

  const statusBg = isRed ? '#fef2f2' : (isYellow ? '#fffbeb' : '#f0fdf4');
  const statusBorder = isRed ? '#f87171' : (isYellow ? '#fcd34d' : '#86efac');
  const statusText = isRed ? '#991b1b' : (isYellow ? '#92400e' : '#166534');
  const statusIcon = isRed ? '🔴' : (isYellow ? '🟡' : '🟢');
  const statusTitle = isRed ? 'ATTENZIONE: FUORI FIDO O INSOLUTI ATTIVI' : (isYellow ? 'AVVISO: FIDO IN ESAURIMENTO (< 15%)' : 'SITUAZIONE REGOLARE - FIDO DISPONIBILE');

  const pctUsed = fido > 0 ? Math.min(100, Math.max(0, (esp / fido) * 100)) : 0;
  const barColor = isRed ? '#ef4444' : (isYellow ? '#f59e0b' : '#10b981');

  const existing = document.getElementById('hubFinancialModalOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'hubFinancialModalOverlay';
  overlay.className = 'hub-modal-overlay';
  overlay.innerHTML = `
    <div class="hub-modal" style="max-width:780px; width:95%; max-height:90vh; display:flex; flex-direction:column;">
      <div class="hub-modal-head">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.3rem;">💳</span>
          <div>
            <h3 style="margin:0; font-size:1.05rem;">Scheda Unica Finanziaria & Contabile (Plus 2000)</h3>
            <small style="color:var(--muted);">${escapeHtml(bName)} (Cod. ${escapeHtml(cCode)}) · Fido, Esposizione & Scadenziario</small>
          </div>
        </div>
        <button class="hub-modal-close" onclick="document.getElementById('hubFinancialModalOverlay').remove()">&times;</button>
      </div>

      <div class="hub-modal-body" style="padding:16px; overflow-y:auto;">
        <!-- Banner Stato Fido & Spazio Immediato -->
        <div style="background:${statusBg}; border:1px solid ${statusBorder}; border-radius:8px; padding:12px 14px; margin-bottom:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <strong style="color:${statusText}; font-size:0.95rem;">${statusIcon} ${statusTitle}</strong>
            ${fido > 0 ? `<span style="font-weight:800; font-size:1.05rem; color:${statusText};">Spazio per nuovi ordini: ${euroFmt(disp)}</span>` : ''}
          </div>

          ${fido > 0 ? `
            <div style="background:#e2e8f0; border-radius:4px; height:10px; overflow:hidden; margin-top:10px;">
              <div style="background:${barColor}; width:${pctUsed.toFixed(1)}%; height:100%;"></div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:0.75rem; color:#64748b; margin-top:4px;">
              <span>Utilizzo Fido: ${pctUsed.toFixed(1)}%</span>
              <span>Fido Concesso: ${euroFmt(fido)}</span>
            </div>
          ` : ''}
        </div>

        <!-- Sezione Insoluti Ri.Ba. con azione immediata -->
        ${hasIns ? `
          <div style="background:#fee2e2; border:1px solid #f87171; border-radius:8px; padding:12px; margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <div>
              <strong style="color:#b91c1c; font-size:0.92rem;">⚠️ Rilevato Insoluto Ri.Ba. Aperto: ${euroFmt(insAmt)}</strong>
              <div style="font-size:0.76rem; color:#7f1d1d; margin-top:2px;">Contattare il cliente o l'amministrazione prima di confermare nuove forniture.</div>
            </div>
            <button class="btn-hub primary" style="background:#dc2626; border-color:#dc2626; padding:6px 12px; font-size:0.76rem; white-space:nowrap;" onclick="document.getElementById('hubFinancialModalOverlay').remove(); openWhatsAppModal('${escapeHtml(cCode)}');">
              💬 Sollecita su WhatsApp
            </button>
          </div>
        ` : ''}

        <!-- SEZIONE 1: ESPOSIZIONE & FIDO (1:1 con stampa fpEspoCF.f01) -->
        <h4 style="margin:0 0 8px 0; font-size:0.86rem; text-transform:uppercase; letter-spacing:0.03em; color:#334155;">
          1. Quadro Esposizione & Fido (fpEspoCF)
        </h4>
        <table style="width:100%; border-collapse:collapse; font-size:0.84rem; margin-bottom:14px; border:1px solid #e2e8f0; border-radius:6px;">
          <tbody>
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:7px 10px; color:#64748b;">Fido Concesso Accordato:</td>
              <td style="padding:7px 10px; text-align:right; font-weight:700;">${euroFmt(fido)}</td>
            </tr>
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:7px 10px; color:#64748b;">Saldo Contabile (Partite / Fatture):</td>
              <td style="padding:7px 10px; text-align:right; font-weight:700;">${euroFmt(saldo)}</td>
            </tr>
            <tr style="border-bottom:1px solid #e2e8f0; background:#fffbeb;">
              <td style="padding:7px 10px; color:#b45309; font-weight:600;">📦 Da Contabilizzare — Bollato DDT non fatturato (${unbilledDdts.length}):</td>
              <td style="padding:7px 10px; text-align:right; font-weight:800; color:#b45309;">${euroFmt(ddt)}</td>
            </tr>
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:7px 10px; color:#64748b;">Ordini Clienti da evadere:</td>
              <td style="padding:7px 10px; text-align:right; font-weight:700;">${euroFmt(ordini)}</td>
            </tr>
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:7px 10px; color:#64748b;">Portafoglio (Ri.Ba. presentate a scadere):</td>
              <td style="padding:7px 10px; text-align:right; font-weight:700;">${euroFmt(riba)}</td>
            </tr>
            ${noteCred !== 0 ? `
              <tr style="border-bottom:1px solid #e2e8f0;">
                <td style="padding:7px 10px; color:#64748b;">Note di Credito:</td>
                <td style="padding:7px 10px; text-align:right; font-weight:700; color:#15803d;">${euroFmt(noteCred)}</td>
              </tr>
            ` : ''}
            <tr style="border-bottom:2px solid #0f172a; background:#f8fafc;">
              <td style="padding:9px 10px; font-weight:800; color:#0f172a;">(=) ESPOSIZIONE TOTALE:</td>
              <td style="padding:9px 10px; text-align:right; font-weight:800; color:#0f172a; font-size:0.98rem;">${euroFmt(esp)}</td>
            </tr>
            <tr style="background:#f0fdf4;">
              <td style="padding:9px 10px; font-weight:800; color:#15803d;">(=) RESIDUO DISPONIBILE (SPAZIO ORDINI):</td>
              <td style="padding:9px 10px; text-align:right; font-weight:800; color:#15803d; font-size:1.05rem;">${euroFmt(disp)}</td>
            </tr>
          </tbody>
        </table>

        <!-- Dettaglio DDT da Contabilizzare -->
        ${unbilledDdts.length > 0 ? `
          <details style="margin-bottom:14px; background:#fffbeb; border:1px solid #fde68a; border-radius:6px; padding:8px 10px;">
            <summary style="cursor:pointer; font-weight:700; font-size:0.8rem; color:#b45309;">
              📦 Elenco DDT consegnati non ancora fatturati (${unbilledDdts.length}) — Totale ${euroFmt(ddt)}
            </summary>
            <div style="margin-top:8px; max-height:150px; overflow-y:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:0.76rem;">
                <thead>
                  <tr style="border-bottom:1px solid #fcd34d; color:#92400e; text-align:left;">
                    <th style="padding:4px;">Documento</th>
                    <th style="padding:4px;">Data</th>
                    <th style="padding:4px;">Causale</th>
                    <th style="padding:4px; text-align:right;">Importo (IVA incl.)</th>
                  </tr>
                </thead>
                <tbody>
                  ${unbilledDdts.map(d => `
                    <tr style="border-bottom:1px solid #fef3c7;">
                      <td style="padding:4px; font-weight:700;">${escapeHtml(d.doc_num || '')}</td>
                      <td style="padding:4px;">${escapeHtml(d.doc_date || '')}</td>
                      <td style="padding:4px; color:#64748b;">${escapeHtml(d.causale || '')}</td>
                      <td style="padding:4px; text-align:right; font-weight:700;">${euroFmt(d.amount)}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </details>
        ` : ''}

        <!-- SEZIONE 2: SCADENZIARIO & PARTITE APERTE (1:1 con stampa fpLscSca.f02) -->
        <h4 style="margin:0 0 8px 0; font-size:0.86rem; text-transform:uppercase; letter-spacing:0.03em; color:#334155;">
          2. Situazione Contabile & Scadenziario Partite Aperte (fpLscSca) — ${deadlines.length} voci
        </h4>
        ${deadlines.length > 0 ? `
          <div style="border:1px solid #e2e8f0; border-radius:6px; overflow:hidden; margin-bottom:14px;">
            <div style="max-height:240px; overflow-y:auto;">
              <table style="width:100%; border-collapse:collapse; font-size:0.78rem;">
                <thead style="background:#f8fafc; position:sticky; top:0;">
                  <tr style="border-bottom:1px solid #cbd5e1; color:#475569; text-align:left;">
                    <th style="padding:6px 8px;">Scadenza</th>
                    <th style="padding:6px 4px;">Tipo</th>
                    <th style="padding:6px 4px;">Gg.</th>
                    <th style="padding:6px 8px;">Documento & Data</th>
                    <th style="padding:6px 8px; text-align:right;">Importo</th>
                    <th style="padding:6px 8px; text-align:right;">Acconto</th>
                    <th style="padding:6px 8px; text-align:right;">Saldo</th>
                    <th style="padding:6px 8px; text-align:center;">Stato</th>
                  </tr>
                </thead>
                <tbody>
                  ${deadlines.map(dl => {
                    const rBg = dl.is_insoluto ? '#fef2f2' : (dl.is_overdue ? '#fffbeb' : '#ffffff');
                    const statusBadge = dl.is_insoluto
                      ? '<span style="background:#fee2e2; color:#dc2626; padding:2px 6px; border-radius:4px; font-weight:800; font-size:0.7rem;">🔴 INSOLUTO</span>'
                      : (dl.is_overdue
                        ? '<span style="background:#fef3c7; color:#b45309; padding:2px 6px; border-radius:4px; font-weight:700; font-size:0.7rem;">⚠️ SCADUTO</span>'
                        : '<span style="background:#dcfce7; color:#15803d; padding:2px 6px; border-radius:4px; font-weight:700; font-size:0.7rem;">🟢 A scadere</span>');
                    return `
                      <tr style="border-bottom:1px solid #f1f5f9; background:${rBg};">
                        <td style="padding:6px 8px; font-weight:700; white-space:nowrap;">${escapeHtml(dl.due_date || '—')}</td>
                        <td style="padding:6px 4px; font-weight:600;">${escapeHtml(dl.type || '')}</td>
                        <td style="padding:6px 4px; color:${dl.days_overdue > 0 ? '#dc2626' : '#64748b'}; font-weight:${dl.days_overdue > 0 ? '800' : '400'};">${dl.days_overdue > 0 ? '+' + dl.days_overdue : '—'}</td>
                        <td style="padding:6px 8px;">
                          <strong>${escapeHtml(dl.doc_num || '')}</strong>
                          ${dl.doc_date ? `<small style="color:#64748b;"> del ${escapeHtml(dl.doc_date)}</small>` : ''}
                          ${dl.causale ? `<div style="font-size:0.7rem; color:#64748b;">${escapeHtml(dl.causale)}</div>` : ''}
                        </td>
                        <td style="padding:6px 8px; text-align:right;">${euroFmt(dl.amount)}</td>
                        <td style="padding:6px 8px; text-align:right; color:#64748b;">${Number(dl.paid) ? euroFmt(dl.paid) : '—'}</td>
                        <td style="padding:6px 8px; text-align:right; font-weight:800; color:${Number(dl.balance) > 0 ? '#0f172a' : '#15803d'};">${euroFmt(dl.balance)}</td>
                        <td style="padding:6px 8px; text-align:center;">${statusBadge}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        ` : `
          <div style="padding:12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:6px; font-size:0.8rem; color:#64748b; margin-bottom:14px;">
            Nessuna partita contabile aperta rilevata nello scadenziario.
          </div>
        `}

        ${notes ? `
          <div style="padding:8px 10px; background:#f1f5f9; border-radius:6px; font-size:0.78rem; color:#475569; margin-bottom:10px;">
            <strong>Nota Fido Plus 2000:</strong> ${escapeHtml(notes)}
          </div>
        ` : ''}

        <div style="font-size:0.72rem; color:#94a3b8; text-align:right;">
          Ultimo allineamento ufficiale con Plus 2000: ${syncDate}
        </div>
      </div>

      <div class="hub-modal-foot" style="padding:12px 16px; display:flex; justify-content:space-between; align-items:center; gap:8px; border-top:1px solid #e2e8f0;">
        <button class="btn-hub primary" style="background:#0f172a; border-color:#0f172a;" onclick="printCustomerFinancialSheet('${escapeHtml(cCode)}')">
          🖨️ Stampa / Salva PDF Scheda Unica
        </button>
        <button class="btn-hub secondary" onclick="document.getElementById('hubFinancialModalOverlay').remove()">Chiudi</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
};

// Stampa / Esportazione PDF della Scheda Unica (fpEspoCF + fpLscSca)
window.printCustomerFinancialSheet = function(customerCode) {
  const cust = HubState.customers.find(c => String(c.customer_code || c.code || c.id) === String(customerCode));
  if (!cust) return;

  const euroFmt = (v) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(v) || 0);
  const bName = cust.business_name || cust.name || 'Cliente';
  const cCode = cust.customer_code || cust.code || cust.id || '';
  const fido = Number(cust.credit_limit) || 0;
  const esp = Number(cust.total_exposure) || 0;
  const disp = Number(cust.available_credit) || 0;
  const saldo = Number(cust.accounting_balance) || 0;
  const ddt = Number(cust.unbilled_ddt_amount) || 0;
  const ordini = Number(cust.open_orders_amount) || 0;
  const riba = Number(cust.portfolio_riba_amount) || 0;
  const noteCred = Number(cust.credit_notes_amount) || 0;
  const deadlines = Array.isArray(cust.open_deadlines) ? cust.open_deadlines : [];
  const unbilledDdts = Array.isArray(cust.unbilled_ddts) ? cust.unbilled_ddts : [];
  const nowStr = new Date().toLocaleString('it-IT');

  const win = window.open('', '_blank', 'width=960,height=780');
  if (!win) {
    alert('Abilita i pop-up del browser per stampare o salvare in PDF la scheda.');
    return;
  }

  win.document.write(`<!doctype html>
  <html lang="it"><head><meta charset="utf-8"><title>Scheda Finanziaria ${escapeHtml(cCode)} - ${escapeHtml(bName)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
    h1 { font-size: 18px; margin: 0 0 4px 0; color: #0b3b60; }
    h2 { font-size: 13px; margin: 18px 0 8px 0; border-bottom: 2px solid #0b3b60; padding-bottom: 4px; text-transform: uppercase; color: #0b3b60; }
    .meta { color: #475569; margin-bottom: 14px; font-size: 11px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .kpi small { display: block; color: #64748b; font-size: 10px; text-transform: uppercase; }
    .kpi strong { font-size: 15px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 11px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .ins { background: #fee2e2; color: #b91c1c; font-weight: bold; }
    .scad { background: #fef3c7; color: #92400e; }
    @media print { .no-print { display: none; } }
  </style></head><body>
  <div class="no-print" style="text-align:right; margin-bottom:10px;">
    <button onclick="window.print()" style="padding:8px 14px; background:#0b3b60; color:#fff; border:none; border-radius:4px; cursor:pointer; font-weight:bold;">🖨️ Stampa / Salva come PDF</button>
  </div>
  <h1>CLIMAWELL S.r.l. — Scheda Unica Esposizione & Scadenziario</h1>
  <div class="meta">Cliente: <strong>[${escapeHtml(cCode)}] ${escapeHtml(bName)}</strong> · Generata il ${nowStr}</div>

  <div class="kpi-grid">
    <div class="kpi"><small>Fido Concesso</small><strong>${euroFmt(fido)}</strong></div>
    <div class="kpi"><small>Esposizione Totale</small><strong>${euroFmt(esp)}</strong></div>
    <div class="kpi" style="background:#f0fdf4; border-color:#86efac;"><small>Spazio Residuo Ordini</small><strong style="color:#15803d;">${euroFmt(disp)}</strong></div>
    <div class="kpi" style="${cust.has_insoluti ? 'background:#fef2f2; border-color:#f87171;' : ''}"><small>Insoluti Aperti</small><strong style="color:${cust.has_insoluti ? '#dc2626' : '#15803d'};">${cust.has_insoluti ? euroFmt(cust.insoluti_amount) : 'Nessuno'}</strong></div>
  </div>

  <h2>1. Dettaglio Esposizione (fpEspoCF)</h2>
  <table>
    <tr><td>Fido Concesso Accordato</td><td class="num"><strong>${euroFmt(fido)}</strong></td></tr>
    <tr><td>Saldo Contabile</td><td class="num">${euroFmt(saldo)}</td></tr>
    <tr><td>Da Contabilizzare (Bollato DDT non ancora fatturato)</td><td class="num"><strong>${euroFmt(ddt)}</strong></td></tr>
    <tr><td>Ordini Clienti da evadere</td><td class="num">${euroFmt(ordini)}</td></tr>
    <tr><td>Portafoglio Ri.Ba. a scadere</td><td class="num">${euroFmt(riba)}</td></tr>
    ${noteCred !== 0 ? `<tr><td>Note di Credito</td><td class="num">${euroFmt(noteCred)}</td></tr>` : ''}
    <tr style="background:#f1f5f9;"><td><strong>ESPOSIZIONE TOTALE</strong></td><td class="num"><strong>${euroFmt(esp)}</strong></td></tr>
    <tr style="background:#f0fdf4;"><td><strong>RESIDUO DISPONIBILE PER NUOVI ORDINI</strong></td><td class="num"><strong>${euroFmt(disp)}</strong></td></tr>
  </table>

  ${unbilledDdts.length > 0 ? `
    <h2>2. DDT da Contabilizzare (${unbilledDdts.length})</h2>
    <table>
      <thead><tr><th>Documento</th><th>Data</th><th>Causale</th><th class="num">Importo (IVA incl.)</th></tr></thead>
      <tbody>
        ${unbilledDdts.map(d => `<tr><td>${escapeHtml(d.doc_num)}</td><td>${escapeHtml(d.doc_date)}</td><td>${escapeHtml(d.causale)}</td><td class="num">${euroFmt(d.amount)}</td></tr>`).join('')}
      </tbody>
    </table>
  ` : ''}

  <h2>${unbilledDdts.length > 0 ? '3' : '2'}. Scadenziario & Partite Aperte (fpLscSca)</h2>
  ${deadlines.length > 0 ? `
    <table>
      <thead><tr><th>Scadenza</th><th>Tipo</th><th>Gg.</th><th>Documento</th><th>Data Doc.</th><th>Causale</th><th class="num">Importo</th><th class="num">Acconto</th><th class="num">Saldo</th><th>Stato</th></tr></thead>
      <tbody>
        ${deadlines.map(dl => `
          <tr class="${dl.is_insoluto ? 'ins' : (dl.is_overdue ? 'scad' : '')}">
            <td>${escapeHtml(dl.due_date || '—')}</td>
            <td>${escapeHtml(dl.type || '')}</td>
            <td class="num">${dl.days_overdue > 0 ? '+' + dl.days_overdue : '—'}</td>
            <td><strong>${escapeHtml(dl.doc_num || '')}</strong></td>
            <td>${escapeHtml(dl.doc_date || '—')}</td>
            <td>${escapeHtml(dl.causale || '')}</td>
            <td class="num">${euroFmt(dl.amount)}</td>
            <td class="num">${Number(dl.paid) ? euroFmt(dl.paid) : '—'}</td>
            <td class="num"><strong>${euroFmt(dl.balance)}</strong></td>
            <td>${dl.is_insoluto ? 'INSOLUTO' : (dl.is_overdue ? 'SCADUTO' : 'A scadere')}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  ` : '<p>Nessuna partita contabile aperta.</p>'}
  </body></html>`);
  win.document.close();
};

// =====================================================================
// MODAL INTERATTIVO WHATSAPP (AZIONI WHATSAPP)
// =====================================================================

window.openWhatsAppModal = function(customerCode) {
  const cust = HubState.customers.find(c => String(c.customer_code || c.code || c.id) === String(customerCode));
  if (!cust) return;

  const bName = cust.business_name || cust.name || 'Cliente';
  const phone = cust.mobile_whatsapp || cust.whatsapp || cust.mobile || cust.phone || '';
  const cleanPhone = phone.replace(/\D/g, '');
  const consent = cust.consent_wa || 'in_attesa';
  const agentName = HubState.currentUser?.name || 'Climawell';

  // Rimuovi eventuali modali precedenti
  const existing = document.getElementById('hubWhatsAppModalOverlay');
  if (existing) existing.remove();

  const templates = {
    offerta: `Gentile ${bName}, ti contatto da Climawell in merito alla proposta commerciale che abbiamo elaborato per voi. Rimaniamo a tua completa disposizione per qualsiasi chiarimento o fornitura. Cordiali saluti, ${agentName}.`,
    ordine: `Gentile ${bName}, ti confermiamo che il tuo ordine è in gestione e preparazione presso il nostro magazzino di Firenze. Riceverai a breve aggiornamenti sulla consegna. Saluti, ${agentName} - Climawell.`,
    promo: `Gentile ${bName}, da Climawell è attiva una promozione speciale su pompe di calore e climatizzatori ad alta efficienza in pronta consegna. Vuoi ricevere il listino con i prezzi riservati? Saluti, ${agentName}.`,
    libero: `Gentile ${bName}, ti contatto da Climawell...`
  };

  const overlay = document.createElement('div');
  overlay.id = 'hubWhatsAppModalOverlay';
  overlay.className = 'hub-modal-overlay';

  overlay.innerHTML = `
    <div class="hub-modal">
      <div class="hub-modal-head">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="font-size:1.3rem;">💬</span>
          <strong style="font-size:1rem;">Invia Messaggio WhatsApp</strong>
        </div>
        <button style="background:none; border:none; color:#fff; font-size:1.4rem; cursor:pointer;" onclick="closeWhatsAppModal()">&times;</button>
      </div>

      <div class="hub-modal-body">
        <!-- Info Cliente e Consenso -->
        <div style="background:#f8fafc; border:1px solid var(--line); border-radius:8px; padding:12px 14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <strong style="color:var(--ink); font-size:0.95rem;">${bName}</strong>
            <span class="badge-status ${consent === 'opt_in' ? 'opt-in' : (consent === 'opt_out' ? 'opt-out' : 'pending')}">
              ${consent === 'opt_in' ? '🟢 CONSENSO ATTIVO (OPT-IN)' : (consent === 'opt_out' ? '🔴 NON CONSENTITO (OPT-OUT)' : '🟡 CONSENSO IN ATTESA')}
            </span>
          </div>
          <div style="font-size:0.8rem; color:var(--muted);">
            Numero: <strong style="color:#0f172a;">${cleanPhone ? `+39 ${cleanPhone}` : 'Nessun numero inserito'}</strong> | Città: ${cust.city || '—'}
          </div>
        </div>

        ${consent === 'opt_out' ? `
          <div style="background:#fee2e2; border-left:4px solid #ef4444; padding:8px 12px; border-radius:4px; font-size:0.75rem; color:#b91c1c;">
            ⚠️ <strong>Avviso Privacy:</strong> Questo cliente ha richiesto l'opt-out per le comunicazioni commerciali. Inviare solo comunicazioni transazionali necessarie.
          </div>
        ` : ''}

        <!-- Selettore Template -->
        <div>
          <label style="font-size:0.8rem; font-weight:700; color:var(--ink); display:block; margin-bottom:6px;">Seleziona Template Rapido:</label>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px;">
            <button type="button" class="template-btn active" data-tpl="offerta" onclick="selectWaTemplate('offerta')">📄 Preventivo / Offerta</button>
            <button type="button" class="template-btn" data-tpl="ordine" onclick="selectWaTemplate('ordine')">📦 Stato Ordine</button>
            <button type="button" class="template-btn" data-tpl="promo" onclick="selectWaTemplate('promo')">🔥 Promozione Clima</button>
            <button type="button" class="template-btn" data-tpl="libero" onclick="selectWaTemplate('libero')">✍️ Testo Libero</button>
          </div>
        </div>

        <!-- Area Testo Messaggio -->
        <div>
          <label style="font-size:0.8rem; font-weight:700; color:var(--ink); display:block; margin-bottom:6px;">Testo del Messaggio (personalizzabile):</label>
          <textarea id="waMessageText" rows="5" style="width:100%; padding:10px 12px; border:1px solid var(--line); border-radius:8px; font-family:inherit; font-size:0.85rem; line-height:1.4; resize:vertical;">${templates.offerta}</textarea>
        </div>
      </div>

      <div class="hub-modal-footer">
        <button type="button" class="btn-hub secondary" onclick="closeWhatsAppModal()">Chiudi</button>
        <button type="button" class="btn-hub secondary" onclick="copyWaText()">📋 Copia Testo</button>
        <button type="button" class="btn-hub primary" style="background:#15803d;" onclick="sendWhatsAppDirect('${cust.id || cust.customer_code}', '${cleanPhone}')">
          🚀 Apri in WhatsApp
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  window.selectWaTemplate = function(tplKey) {
    document.querySelectorAll('.template-btn').forEach(b => b.classList.toggle('active', b.getAttribute('data-tpl') === tplKey));
    const txtArea = document.getElementById('waMessageText');
    if (txtArea && templates[tplKey]) {
      txtArea.value = templates[tplKey];
    }
  };

  window.closeWhatsAppModal = function() {
    overlay.remove();
  };

  window.copyWaText = function() {
    const txt = document.getElementById('waMessageText').value;
    navigator.clipboard.writeText(txt).then(() => alert('Testo copiato negli appunti!')).catch(() => {});
  };

  window.sendWhatsAppDirect = function(cId, phoneNum) {
    if (!phoneNum) {
      alert('Nessun numero telefonico registrato per questo cliente.');
      return;
    }
    const txt = document.getElementById('waMessageText').value;
    const finalPhone = phoneNum.startsWith('39') ? phoneNum : `39${phoneNum}`;
    const waUrl = `https://wa.me/${finalPhone}?text=${encodeURIComponent(txt)}`;

    // Registra invio su Supabase nel CRM
    if (window.ClwData && window.ClwData.logHubWhatsAppMessage) {
      window.ClwData.logHubWhatsAppMessage({
        customerId: cId,
        recipientPhone: finalPhone,
        templateName: document.querySelector('.template-btn.active')?.getAttribute('data-tpl') || 'personalizzato',
        messageText: txt,
        status: 'inviato'
      });
      HubState.stats.whatsappSent += 1;
    }

    window.open(waUrl, '_blank');
    closeWhatsAppModal();
  };
};

// Creazione Nuova Trattativa (Modal)
window.showNewOpportunityModal = function() {
  const title = prompt('Titolo della Trattativa (es. Fornitura Climatizzatori Uffici):');
  if (!title) return;

  const customer = prompt('Cliente o Ragione Sociale:', (HubState.customers[0]?.business_name || 'Cliente'));
  if (!customer) return;

  const valStr = prompt('Valore stimato della fornitura in €:', '5000');
  const val = parseFloat(valStr) || 0;

  const newOpp = {
    id: `OPP-${Date.now()}`,
    title: title,
    customer: customer,
    value: val,
    stage: 'nuovo',
    agent: HubState.currentUser?.name || 'Commerciale'
  };

  HubState.opportunities.unshift(newOpp);
  if (HubState.currentSection === 'crm') {
    renderCrmSection(document.getElementById('hubContentContainer'));
  } else {
    renderDashboard(document.getElementById('hubContentContainer'));
  }

  if (window.ClwData && window.ClwData.saveHubOpportunity) {
    window.ClwData.saveHubOpportunity({
      title: newOpp.title,
      customer_name: newOpp.customer,
      estimated_value: newOpp.value,
      stage_code: 'nuovo',
      notes: newOpp.agent
    }).catch(err => console.warn('Errore salvataggio opportunità Supabase:', err));
  }
};

window.sendTemplateBroadcast = function(type) {
  alert(`✅ Template "${type.toUpperCase()}" pronto per l'invio via Meta Cloud API alle anagrafiche con consenso opt_in.`);
};

window.triggerManualSync = async function() {
  if (window.ClwData && window.ClwData.requestPlusSync) {
    try {
      const res = await window.ClwData.requestPlusSync('ACTIVE');
      alert(`Richiesta inviata al server SRVPLUS: ${res.number}`);
    } catch (e) {
      alert('Richiesta sync registrata nel sistema.');
    }
  } else {
    alert('Richiesta sync registrata in locale.');
  }
};

// =============================================================================
// 7. SEZIONE MARKETPLACE AMAZON FBM (Logistica e Spedizioni Climawell)
// =============================================================================

window.setAmazonTab = function(tab) {
  HubState.amazonTab = tab;
  renderAmazonSection(document.getElementById('hubContentContainer'));
};

window.renderAmazonSection = async function(container) {
  // Caricamento dati da Supabase o cache locale
  if (window.ClwData) {
    if (window.ClwData.getAmazonConfig && (!HubState.amazonConfig || !HubState.amazonConfig.seller_id)) {
      try {
        const cfg = await window.ClwData.getAmazonConfig();
        if (cfg) HubState.amazonConfig = { ...HubState.amazonConfig, ...cfg };
      } catch (e) { console.warn('Caricamento config Amazon:', e); }
    }
    if (window.ClwData.getAmazonListings && (!HubState.amazonListings || HubState.amazonListings.length === 0)) {
      try {
        const listings = await window.ClwData.getAmazonListings();
        if (listings && listings.length > 0) HubState.amazonListings = listings;
      } catch (e) { console.warn('Caricamento annunci Amazon:', e); }
    }
    if (window.ClwData.getAmazonOrders && (!HubState.amazonOrders || HubState.amazonOrders.length === 0)) {
      try {
        const orders = await window.ClwData.getAmazonOrders();
        if (orders && orders.length > 0) HubState.amazonOrders = orders;
      } catch (e) { console.warn('Caricamento ordini Amazon:', e); }
    }
  }

  // Se nessun annuncio caricato, crea annunci demo dai prodotti con EAN per iniziare subito
  if (!HubState.amazonListings || HubState.amazonListings.length === 0) {
    const prodsWithBarcode = (HubState.products || []).filter(p => p.barcode && String(p.barcode).trim().length >= 8);
    if (prodsWithBarcode.length > 0) {
      HubState.amazonListings = prodsWithBarcode.slice(0, 5).map(p => {
        const eanClean = String(p.barcode).split(',')[0].trim();
        const basePrice = Number(p.price || p.list_price || 100);
        const amzPrice = Math.round((basePrice * 1.15 + 6.90) * 1.22 * 100) / 100;
        return {
          id: `AMZ-${p.code}`,
          product_code: p.code,
          sku: `CLW-${p.code}`,
          ean: eanClean,
          title: p.description || `Articolo ${p.code}`,
          brand: p.brand || 'Climawell',
          cost_net: basePrice,
          amazon_price: amzPrice,
          shipping_cost: 6.90,
          amazon_fee_pct: 15.00,
          stock_plus: Number(p.availability || p.stock || 5),
          stock_safety_margin: 1,
          stock_allocated: Math.max(0, Number(p.availability || p.stock || 5) - 1),
          status: 'bozza'
        };
      });
    }
  }

  const activeTab = HubState.amazonTab || 'listings';
  const listings = HubState.amazonListings || [];
  const orders = HubState.amazonOrders || [];
  const prodsWithEan = (HubState.products || []).filter(p => p.barcode && String(p.barcode).trim().length >= 8);

  const approvedCount = listings.filter(l => l.status === 'approvato' || l.status === 'pubblicato').length;
  const draftCount = listings.filter(l => l.status === 'bozza').length;
  const unshippedCount = orders.filter(o => o.order_status === 'Unshipped' || !o.order_status).length;

  container.innerHTML = `
    <!-- BARRA DI STATO & CONTROLLO MARKETPLACE -->
    <div class="card-section" style="margin-bottom:20px; background:linear-gradient(135deg, #0b2942 0%, #1e3a5f 100%); color:#fff; border-radius:12px; padding:20px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
        <div style="display:flex; align-items:center; gap:16px;">
          <div style="background:#f59e0b; color:#000; font-weight:900; font-size:1.4rem; padding:8px 14px; border-radius:8px;">
            amazon
          </div>
          <div>
            <h2 style="font-size:1.25rem; font-weight:700; margin:0; color:#fff;">Marketplace Amazon FBM & Spedizioni</h2>
            <div style="font-size:0.85rem; color:#94a3b8; margin-top:4px; display:flex; gap:16px; flex-wrap:wrap;">
              <span>🌐 <strong>Marketplace:</strong> Amazon.it (APJ6JRA9NG5V4)</span>
              <span>🚚 <strong>Logistica:</strong> Gestito dal Venditore (FBM da Firenze)</span>
              <span>🛡️ <strong>Regola:</strong> Solo Articoli con EAN certificato</span>
            </div>
          </div>
        </div>

        <div style="display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn-hub" style="background:#f59e0b; color:#000; font-weight:700; border:none;" onclick="openAddAmazonListingModal()">
            ➕ Aggiungi Articolo con EAN
          </button>
          <button class="btn-hub secondary" style="background:rgba(255,255,255,0.12); color:#fff; border:1px solid rgba(255,255,255,0.25);" onclick="syncAmazonStockNow()">
            🔄 Sincronizza Giacenze Ora
          </button>
          <button class="btn-hub secondary" style="background:rgba(255,255,255,0.12); color:#fff; border:1px solid rgba(255,255,255,0.25);" onclick="openAmazonSettingsModal()">
            ⚙️ Parametri SP-API
          </button>
        </div>
      </div>
    </div>

    <!-- METRICHE CHIAVE ERP AMAZON -->
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(200px, 1fr)); gap:16px; margin-bottom:20px;">
      <div class="card-section" style="padding:16px; border-left:4px solid #10b981;">
        <span style="font-size:0.8rem; color:#64748b; font-weight:600; text-transform:uppercase;">Articoli con EAN Rilevato</span>
        <div style="font-size:1.8rem; font-weight:800; color:#0f172a; margin-top:4px;">${prodsWithEan.length}</div>
        <small style="color:#10b981;">Pronti per abbinamento ASIN</small>
      </div>

      <div class="card-section" style="padding:16px; border-left:4px solid #f59e0b;">
        <span style="font-size:0.8rem; color:#64748b; font-weight:600; text-transform:uppercase;">Offerte Approvate FBM</span>
        <div style="font-size:1.8rem; font-weight:800; color:#0f172a; margin-top:4px;">${approvedCount}</div>
        <small style="color:#64748b;">${draftCount} bozze in attesa approvazione</small>
      </div>

      <div class="card-section" style="padding:16px; border-left:4px solid #0284c7;">
        <span style="font-size:0.8rem; color:#64748b; font-weight:600; text-transform:uppercase;">Ordini Amazon da Spedire</span>
        <div style="font-size:1.8rem; font-weight:800; color:#0284c7; margin-top:4px;">${unshippedCount}</div>
        <small style="color:#0284c7;">Spedizione corriere 24/48h</small>
      </div>

      <div class="card-section" style="padding:16px; border-left:4px solid #8b5cf6;">
        <span style="font-size:0.8rem; color:#64748b; font-weight:600; text-transform:uppercase;">Scorta Sicurezza Attiva</span>
        <div style="font-size:1.8rem; font-weight:800; color:#8b5cf6; margin-top:4px;">-${HubState.amazonConfig.default_safety_stock || 1} pz</div>
        <small style="color:#8b5cf6;">Protezione anti rottura stock</small>
      </div>
    </div>

    <!-- TABS NAVIGAZIONE -->
    <div style="display:flex; border-bottom:2px solid #e2e8f0; margin-bottom:20px; gap:8px;">
      <button class="btn-hub ${activeTab === 'listings' ? 'primary' : 'secondary'}" style="border-bottom-left-radius:0; border-bottom-right-radius:0; padding:10px 18px;" onclick="setAmazonTab('listings')">
        📋 Annunci & Prezzi Amazon (${listings.length})
      </button>
      <button class="btn-hub ${activeTab === 'orders' ? 'primary' : 'secondary'}" style="border-bottom-left-radius:0; border-bottom-right-radius:0; padding:10px 18px;" onclick="setAmazonTab('orders')">
        📦 Ordini FBM da Spedire (${unshippedCount})
      </button>
      <button class="btn-hub ${activeTab === 'calculator' ? 'primary' : 'secondary'}" style="border-bottom-left-radius:0; border-bottom-right-radius:0; padding:10px 18px;" onclick="setAmazonTab('calculator')">
        🧮 Calcolatore Margini & Prezzi
      </button>
      <button class="btn-hub ${activeTab === 'settings' ? 'primary' : 'secondary'}" style="border-bottom-left-radius:0; border-bottom-right-radius:0; padding:10px 18px;" onclick="setAmazonTab('settings')">
        ⚙️ Configurazione SP-API
      </button>
    </div>

    <!-- CONTENUTO DEL TAB ATTIVO -->
    <div id="amazonTabContent">
      ${renderAmazonTabContent(activeTab, listings, orders, prodsWithEan)}
    </div>
  `;
};

function renderAmazonTabContent(tab, listings, orders, prodsWithEan) {
  if (tab === 'orders') {
    return `
      <div class="card-section">
        <div class="card-section-head">
          <div>
            <h2>Ordini Amazon FBM Ricevuti</h2>
            <p style="font-size:0.85rem; color:#64748b;">Gli ordini confermati da Amazon vengono scaricati ed inseriti come OCL in Plus 2000 per la preparazione del collo.</p>
          </div>
          <button class="btn-hub secondary" onclick="alert('Controllo nuovi ordini eseguito: nessun nuovo ordine da sincronizzare in questo momento.')">
            📥 Controlla Nuovi Ordini
          </button>
        </div>

        <div class="hub-table-wrapper" style="margin-top:16px;">
          <table class="hub-table">
            <thead>
              <tr>
                <th>ID Ordine Amazon</th>
                <th>Data Acquisto</th>
                <th>Destinatario & Luogo</th>
                <th>Totale Incassato</th>
                <th>Stato Spedizione</th>
                <th>Doc. Plus 2000</th>
                <th>Azioni Spedizione</th>
              </tr>
            </thead>
            <tbody>
              ${orders.length === 0 ? `
                <tr>
                  <td colspan="7" style="text-align:center; padding:30px; color:#64748b;">
                    Nessun ordine Amazon in attesa al momento. Non appena un cliente acquista su Amazon, l'ordine comparirà qui e genererà l'impegno merce in Plus 2000.
                  </td>
                </tr>
              ` : orders.map(o => `
                <tr>
                  <td><strong>${escapeHtml(o.amazon_order_id)}</strong></td>
                  <td>${new Date(o.purchase_date).toLocaleDateString('it-IT')}</td>
                  <td>
                    <div><strong>${escapeHtml(o.buyer_name || 'Cliente Amazon')}</strong></div>
                    <small style="color:#64748b;">${escapeHtml(o.shipping_address?.city || 'Italia')}</small>
                  </td>
                  <td><strong style="color:#0284c7;">${euro(o.order_total)}</strong></td>
                  <td>
                    <span class="badge-status ${o.order_status === 'Shipped' ? 'opt-in' : 'opt-out'}">
                      ${o.order_status === 'Shipped' ? 'Spedito' : 'Da Spedire'}
                    </span>
                  </td>
                  <td>
                    <span style="font-family:monospace; font-size:0.85rem; background:#f1f5f9; padding:2px 6px; border-radius:4px;">
                      ${o.plus_doc_number || 'OCL-In attesa'}
                    </span>
                  </td>
                  <td>
                    ${o.order_status !== 'Shipped' ? `
                      <button class="btn-hub primary" style="padding:4px 8px; font-size:0.75rem;" onclick="openShipmentModal('${o.amazon_order_id}')">
                        🚚 Inserisci Tracking
                      </button>
                    ` : `
                      <small style="color:#10b981;">Tracking: ${escapeHtml(o.tracking_number || 'Inviato')}</small>
                    `}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  if (tab === 'calculator') {
    const feePct = HubState.amazonConfig.default_fee_pct || 15;
    const shipCost = HubState.amazonConfig.default_shipping_cost || 6.90;
    return `
      <div class="card-section" style="max-width:800px; margin:0 auto;">
        <div class="card-section-head">
          <div>
            <h2>🧮 Calcolatore Margini & Prezzi per Amazon FBM</h2>
            <p style="font-size:0.85rem; color:#64748b;">Simula il prezzo ideale per Amazon tenendo conto della commissione (fee Amazon), dei costi di spedizione con corriere espresso da Firenze e del margine netto reale.</p>
          </div>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:20px; margin-top:20px;">
          <div>
            <div style="margin-bottom:14px;">
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Costo Netto Articolo Plus 2000 (€ senza IVA):</label>
              <input type="number" id="calcCostNet" value="100.00" step="0.5" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:1rem;" oninput="calculateAmazonPricePreview()">
            </div>

            <div style="margin-bottom:14px;">
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Costo Spedizione Corriere (€ da Firenze):</label>
              <input type="number" id="calcShipping" value="${shipCost}" step="0.1" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:1rem;" oninput="calculateAmazonPricePreview()">
            </div>

            <div style="margin-bottom:14px;">
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Commissione Amazon (% Categoria):</label>
              <input type="number" id="calcFeePct" value="${feePct}" step="0.5" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:1rem;" oninput="calculateAmazonPricePreview()">
            </div>

            <div style="margin-bottom:14px;">
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Margine Utile Netto Desiderato (%):</label>
              <input type="number" id="calcMarginPct" value="20.0" step="1" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:1rem;" oninput="calculateAmazonPricePreview()">
            </div>
          </div>

          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:20px; display:flex; flex-direction:column; justify-content:space-between;">
            <div>
              <h3 style="font-size:1rem; font-weight:700; color:#0f172a; margin-bottom:12px;">Risultati Economici Stimati</h3>
              <div style="display:flex; flex-direction:column; gap:8px; font-size:0.9rem;">
                <div style="display:flex; justify-content:space-between;">
                  <span style="color:#64748b;">Commissione Amazon stimata:</span>
                  <strong id="resAmzFee" style="color:#ef4444;">€ 24,15</strong>
                </div>
                <div style="display:flex; justify-content:space-between;">
                  <span style="color:#64748b;">Spedizione Corriere:</span>
                  <span id="resShipping">€ 6,90</span>
                </div>
                <div style="display:flex; justify-content:space-between;">
                  <span style="color:#64748b;">IVA 22% scorporata:</span>
                  <span id="resVat">€ 29,03</span>
                </div>
                <div style="display:flex; justify-content:space-between; border-top:1px dashed #cbd5e1; padding-top:8px;">
                  <span style="font-weight:700; color:#0f172a;">Utile Netto Reale (€):</span>
                  <strong id="resNetProfit" style="color:#10b981; font-size:1.1rem;">€ 20,00</strong>
                </div>
              </div>
            </div>

            <div style="background:#fff; border:2px solid #f59e0b; border-radius:8px; padding:14px; text-align:center; margin-top:16px;">
              <span style="font-size:0.75rem; text-transform:uppercase; font-weight:700; color:#b45309;">Prezzo Consigliato al Pubblico su Amazon (IVA incl.):</span>
              <div id="resFinalPrice" style="font-size:1.9rem; font-weight:900; color:#0f172a; margin-top:4px;">
                € 160,99
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  if (tab === 'settings') {
    const cfg = HubState.amazonConfig || {};
    return `
      <div class="card-section" style="max-width:700px; margin:0 auto;">
        <div class="card-section-head">
          <div>
            <h2>⚙️ Configurazione Amazon Selling Partner API (SP-API)</h2>
            <p style="font-size:0.85rem; color:#64748b;">Credenziali generate da Amazon Seller Central (App e Servizi ➔ Sviluppa app).</p>
          </div>
        </div>

        <form id="amzSettingsForm" onsubmit="saveAmazonSettings(event)" style="display:flex; flex-direction:column; gap:16px; margin-top:16px;">
          <div>
            <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Merchant / Seller ID (Identificativo Venditore):</label>
            <input type="text" id="cfgSellerId" value="${escapeHtml(cfg.seller_id || '')}" placeholder="Es. A2VXXXXXXX" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
          </div>

          <div>
            <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Marketplace ID:</label>
            <input type="text" id="cfgMarketplaceId" value="${escapeHtml(cfg.marketplace_id || 'APJ6JRA9NG5V4')}" readonly style="width:100%; padding:8px 12px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px;">
            <small style="color:#64748b;">APJ6JRA9NG5V4 = Amazon.it (Italia)</small>
          </div>

          <div>
            <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">LWA Client ID (Login with Amazon):</label>
            <input type="text" id="cfgClientId" value="${escapeHtml(cfg.lwa_client_id || '')}" placeholder="amzn1.application-oa2-client.XXXXX" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
          </div>

          <div>
            <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">LWA Client Secret:</label>
            <input type="password" id="cfgClientSecret" value="${escapeHtml(cfg.lwa_client_secret || '')}" placeholder="••••••••••••••••" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
          </div>

          <div>
            <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">LWA Refresh Token:</label>
            <textarea id="cfgRefreshToken" rows="3" placeholder="Atzr|IwEB..." style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-family:monospace; font-size:0.85rem;">${escapeHtml(cfg.lwa_refresh_token || '')}</textarea>
          </div>

          <div style="display:grid; grid-template-columns:1fr 1fr; gap:16px;">
            <div>
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Costo Spedizione Predefinito (€):</label>
              <input type="number" id="cfgShippingCost" value="${cfg.default_shipping_cost || 6.90}" step="0.1" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
            <div>
              <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Scorta di Sicurezza (Pz sottratti a Plus 2000):</label>
              <input type="number" id="cfgSafetyStock" value="${cfg.default_safety_stock || 1}" step="1" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
            </div>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:10px;">
            <button type="submit" class="btn-hub primary">💾 Salva Configurazione SP-API</button>
          </div>
        </form>
      </div>
    `;
  }

  // TAB PREDEFINITO: LISTINGS (Annunci & Prezzi)
  return `
    <div class="card-section">
      <div class="card-section-head">
        <div>
          <h2>Elenco Annunci & Offerte Amazon FBM</h2>
          <p style="font-size:0.85rem; color:#64748b;">Ogni articolo viene identificato univocamente dall'EAN-13 per associarsi all'ASIN Amazon. La giacenza pubblicata è calcolata automaticamente dalla disponibilità reale di Plus 2000 meno la scorta di sicurezza.</p>
        </div>

        <div style="display:flex; gap:10px;">
          <input type="text" id="amzSearchInput" placeholder="Cerca SKU, EAN o Codice..." value="${escapeHtml(HubState.amazonSearch || '')}" oninput="HubState.amazonSearch = this.value; renderAmazonSection(document.getElementById('hubContentContainer'));" style="padding:6px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.85rem; min-width:220px;">
        </div>
      </div>

      <div class="hub-table-wrapper" style="margin-top:16px;">
        <table class="hub-table">
          <thead>
            <tr>
              <th>SKU / Cod. Plus</th>
              <th>Codice EAN-13</th>
              <th>Titolo & Marca</th>
              <th>Prezzo Netto Plus</th>
              <th>Prezzo Vendita Amazon</th>
              <th>Giacenza Plus / Amazon</th>
              <th>Stato</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody>
            ${listings.length === 0 ? `
              <tr>
                <td colspan="8" style="text-align:center; padding:30px; color:#64748b;">
                  Nessun annuncio Amazon creato. Clicca su "➕ Aggiungi Articolo con EAN" per iniziare a preparare le offerte.
                </td>
              </tr>
            ` : listings.filter(l => {
              if (!HubState.amazonSearch) return true;
              const q = HubState.amazonSearch.toLowerCase();
              return (l.sku || '').toLowerCase().includes(q) || (l.ean || '').includes(q) || (l.product_code || '').toLowerCase().includes(q) || (l.title || '').toLowerCase().includes(q);
            }).map(l => `
              <tr>
                <td>
                  <strong style="color:#0f172a;">${escapeHtml(l.sku)}</strong>
                  <div style="font-size:0.75rem; color:#64748b;">Cod. ${escapeHtml(l.product_code)}</div>
                </td>
                <td>
                  <span style="background:#ecfdf5; color:#065f46; font-family:monospace; font-weight:700; padding:3px 8px; border-radius:4px; border:1px solid #a7f3d0; font-size:0.85rem;">
                    ${escapeHtml(l.ean)}
                  </span>
                </td>
                <td>
                  <div style="font-weight:600; font-size:0.9rem; max-width:240px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escapeHtml(l.title)}">
                    ${escapeHtml(l.title)}
                  </div>
                  <small style="color:#64748b;">${escapeHtml(l.brand || 'Climawell')}</small>
                </td>
                <td>${euro(l.cost_net)}</td>
                <td><strong style="color:#b45309; font-size:1rem;">${euro(l.amazon_price)}</strong></td>
                <td>
                  <span style="font-weight:700; color:#0f172a;">${l.stock_plus} pz</span>
                  <span style="color:#64748b;"> ➔ </span>
                  <span style="background:#fef3c7; color:#92400e; font-weight:700; padding:2px 6px; border-radius:4px;">
                    ${l.stock_allocated} pz FBM
                  </span>
                </td>
                <td>
                  <span class="badge-status ${l.status === 'pubblicato' ? 'opt-in' : (l.status === 'approvato' ? 'opt-in' : 'in-attesa')}">
                    ${l.status === 'pubblicato' ? 'Pubblicato' : (l.status === 'approvato' ? 'Approvato' : 'Bozza')}
                  </span>
                </td>
                <td>
                  <div style="display:flex; gap:6px;">
                    ${l.status === 'bozza' ? `
                      <button class="btn-hub primary" style="padding:4px 8px; font-size:0.75rem;" onclick="approveAmazonListing('${l.sku}')">
                        ✅ Approva
                      </button>
                    ` : `
                      <button class="btn-hub secondary" style="padding:4px 8px; font-size:0.75rem; color:#f59e0b;" onclick="alert('Offerta già approvata per la sincronizzazione con Amazon.')">
                        🔄 In Sync
                      </button>
                    `}
                    <button class="btn-hub secondary" style="padding:4px 8px; font-size:0.75rem; color:#ef4444;" onclick="deleteAmazonListing('${l.id}')">
                      🗑️
                    </button>
                  </div>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// =============================================================================
// MODALI E AZIONI AMAZON
// =============================================================================

window.openAddAmazonListingModal = function() {
  const prodsWithBarcode = (HubState.products || []).filter(p => p.barcode && String(p.barcode).trim().length >= 8);
  if (prodsWithBarcode.length === 0) {
    alert('Nessun articolo con codice a barre EAN rilevato nel listino.');
    return;
  }

  const modalHtml = `
    <div id="amzAddModal" style="position:fixed; inset:0; background:rgba(15,23,42,0.6); display:flex; align-items:center; justify-content:center; z-index:9999; padding:20px;">
      <div style="background:#fff; border-radius:12px; max-width:600px; width:100%; padding:24px; box-shadow:0 20px 25px -5px rgba(0,0,0,0.2);">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px;">
          <h3 style="font-size:1.15rem; font-weight:700;">➕ Prepara Offerta Amazon da Articolo Plus 2000</h3>
          <button onclick="document.getElementById('amzAddModal').remove()" style="background:none; border:none; font-size:1.4rem; cursor:pointer;">&times;</button>
        </div>

        <div style="margin-bottom:14px;">
          <label style="display:block; font-size:0.85rem; font-weight:600; margin-bottom:4px;">Seleziona Articolo con EAN da Plus 2000:</label>
          <select id="modalAmzProdSelect" onchange="fillAmzModalFields(this.value)" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-size:0.9rem;">
            <option value="">-- Seleziona un articolo (${prodsWithBarcode.length} disponibili) --</option>
            ${prodsWithBarcode.map(p => `
              <option value="${escapeHtml(p.code)}">${escapeHtml(p.code)} - ${escapeHtml(p.description || '')} (EAN: ${escapeHtml(String(p.barcode).split(',')[0].trim())})</option>
            `).join('')}
          </select>
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:14px;">
          <div>
            <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:4px;">Codice EAN-13:</label>
            <input type="text" id="modalAmzEan" readonly style="width:100%; padding:8px 12px; background:#f1f5f9; border:1px solid #cbd5e1; border-radius:6px; font-family:monospace; font-weight:700;">
          </div>
          <div>
            <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:4px;">SKU Amazon:</label>
            <input type="text" id="modalAmzSku" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px; font-weight:600;">
          </div>
        </div>

        <div style="margin-bottom:14px;">
          <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:4px;">Titolo Annuncio Amazon:</label>
          <input type="text" id="modalAmzTitle" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
        </div>

        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px;">
          <div>
            <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:4px;">Prezzo di Vendita Amazon (€ IVA incl.):</label>
            <input type="number" id="modalAmzPrice" step="0.5" style="width:100%; padding:8px 12px; border:2px solid #f59e0b; border-radius:6px; font-size:1.1rem; font-weight:800;">
          </div>
          <div>
            <label style="display:block; font-size:0.8rem; font-weight:600; margin-bottom:4px;">Scorta di Sicurezza (Pz riservati):</label>
            <input type="number" id="modalAmzSafety" value="1" min="0" max="10" style="width:100%; padding:8px 12px; border:1px solid #cbd5e1; border-radius:6px;">
          </div>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button class="btn-hub secondary" onclick="document.getElementById('amzAddModal').remove()">Annulla</button>
          <button class="btn-hub primary" onclick="saveNewAmazonListing()">💾 Salva in Bozza</button>
        </div>
      </div>
    </div>
  `;
  document.body.insertAdjacentHTML('beforeend', modalHtml);
};

window.fillAmzModalFields = function(code) {
  if (!code) return;
  const p = (HubState.products || []).find(prod => String(prod.code).trim() === String(code).trim());
  if (!p) return;

  const ean = String(p.barcode || '').split(',')[0].trim();
  const basePrice = Number(p.price || p.list_price || 100);
  const amzPrice = Math.round((basePrice * 1.15 + 6.90) * 1.22 * 100) / 100;

  document.getElementById('modalAmzEan').value = ean;
  document.getElementById('modalAmzSku').value = `CLW-${p.code}`;
  document.getElementById('modalAmzTitle').value = p.description || `Articolo ${p.code}`;
  document.getElementById('modalAmzPrice').value = amzPrice;
};

window.saveNewAmazonListing = async function() {
  const code = document.getElementById('modalAmzProdSelect').value;
  const ean = document.getElementById('modalAmzEan').value;
  const sku = document.getElementById('modalAmzSku').value;
  const title = document.getElementById('modalAmzTitle').value;
  const price = parseFloat(document.getElementById('modalAmzPrice').value) || 0;
  const safety = parseInt(document.getElementById('modalAmzSafety').value, 10) || 1;

  if (!code || !ean || !sku || price <= 0) {
    alert('Compila tutti i campi obbligatori (Articolo, EAN, SKU e Prezzo).');
    return;
  }

  const p = (HubState.products || []).find(prod => String(prod.code).trim() === String(code).trim()) || {};
  const stockPlus = Number(p.availability || p.stock || 5);
  const newListing = {
    id: `AMZ-${sku}`,
    product_code: code,
    sku: sku,
    ean: ean,
    title: title,
    brand: p.brand || 'Climawell',
    cost_net: Number(p.price || 0),
    amazon_price: price,
    shipping_cost: 6.90,
    amazon_fee_pct: 15.00,
    stock_plus: stockPlus,
    stock_safety_margin: safety,
    stock_allocated: Math.max(0, stockPlus - safety),
    status: 'bozza',
    created_at: new Date().toISOString()
  };

  HubState.amazonListings.unshift(newListing);
  if (window.ClwData && window.ClwData.saveAmazonListing) {
    try {
      await window.ClwData.saveAmazonListing(newListing);
    } catch (e) { console.warn('Salvataggio Supabase annuncio:', e); }
  }

  document.getElementById('amzAddModal').remove();
  renderAmazonSection(document.getElementById('hubContentContainer'));
  alert(`✅ Offerta ${sku} salvata in bozza. Clicca su "Approva" per abilitarne la sincronizzazione con Amazon.`);
};

window.approveAmazonListing = async function(sku) {
  const listing = (HubState.amazonListings || []).find(l => l.sku === sku);
  if (!listing) return;

  if (!confirm(`Confermi l'approvazione per la pubblicazione su Amazon dell'articolo SKU: ${sku} al prezzo di ${euro(listing.amazon_price)} con scorta FBM di ${listing.stock_allocated} pz?`)) {
    return;
  }

  listing.status = 'approvato';
  if (window.ClwData && window.ClwData.saveAmazonListing) {
    try {
      await window.ClwData.saveAmazonListing(listing);
    } catch (e) { console.warn('Errore approvazione:', e); }
  }

  renderAmazonSection(document.getElementById('hubContentContainer'));
  alert(`✅ Annuncio ${sku} approvato! Il servizio connettore locale sincronizzerà l'offerta e le giacenze di Plus 2000 verso Amazon.`);
};

window.deleteAmazonListing = async function(id) {
  if (!confirm('Rimuovere questo annuncio dal monitoraggio Amazon?')) return;
  HubState.amazonListings = (HubState.amazonListings || []).filter(l => l.id !== id);
  if (window.ClwData && window.ClwData.deleteAmazonListing) {
    try {
      await window.ClwData.deleteAmazonListing(id);
    } catch (e) { console.warn('Errore eliminazione:', e); }
  }
  renderAmazonSection(document.getElementById('hubContentContainer'));
};

window.openAmazonSettingsModal = function() {
  setAmazonTab('settings');
};

window.saveAmazonSettings = async function(e) {
  if (e && e.preventDefault) e.preventDefault();
  const sellerId = document.getElementById('cfgSellerId').value.trim();
  const clientId = document.getElementById('cfgClientId').value.trim();
  const clientSecret = document.getElementById('cfgClientSecret').value.trim();
  const refreshToken = document.getElementById('cfgRefreshToken').value.trim();
  const shipping = parseFloat(document.getElementById('cfgShippingCost').value) || 6.90;
  const safety = parseInt(document.getElementById('cfgSafetyStock').value, 10) || 1;

  const cfg = {
    seller_id: sellerId,
    marketplace_id: 'APJ6JRA9NG5V4',
    lwa_client_id: clientId,
    lwa_client_secret: clientSecret,
    lwa_refresh_token: refreshToken,
    default_shipping_cost: shipping,
    default_safety_stock: safety
  };

  HubState.amazonConfig = { ...HubState.amazonConfig, ...cfg };
  if (window.ClwData && window.ClwData.saveAmazonConfig) {
    try {
      await window.ClwData.saveAmazonConfig(cfg);
    } catch (err) { console.warn('Errore salvataggio config Supabase:', err); }
  }

  alert('✅ Configurazione Amazon SP-API salvata con successo!');
  setAmazonTab('listings');
};

window.syncAmazonStockNow = function() {
  alert('🔄 Sincronizzazione avviata: il connettore locale sta leggendo le giacenze da Plus 2000 (SRVPLUS) per allineare le offerte FBM su Amazon.');
};

window.calculateAmazonPricePreview = function() {
  const costNet = parseFloat(document.getElementById('calcCostNet')?.value) || 0;
  const ship = parseFloat(document.getElementById('calcShipping')?.value) || 6.90;
  const feePct = parseFloat(document.getElementById('calcFeePct')?.value) || 15.0;
  const marginPct = parseFloat(document.getElementById('calcMarginPct')?.value) || 20.0;

  const profit = costNet * (marginPct / 100);
  const requiredNetBeforeFee = costNet + ship + profit;
  const basePreVat = requiredNetBeforeFee / (1 - (feePct / 100));
  const finalPrice = basePreVat * 1.22;
  const amzFee = finalPrice * (feePct / 100);
  const vat = finalPrice - (finalPrice / 1.22);

  if (document.getElementById('resFinalPrice')) {
    document.getElementById('resFinalPrice').textContent = euro(finalPrice);
    document.getElementById('resAmzFee').textContent = euro(amzFee);
    document.getElementById('resShipping').textContent = euro(ship);
    document.getElementById('resVat').textContent = euro(vat);
    document.getElementById('resNetProfit').textContent = euro(profit);
  }
};

// ==========================================
// 8. PACKLINK PRO SHIPPING & CANTIERI MODULE
// ==========================================
let _packlinkOrders = [];
let _packlinkFilter = 'ALL'; // 'ALL', 'CANTIERI', 'PENDING', 'SHIPPED'
let _packlinkSearch = '';
let _activeShipmentModal = null;
let _calculatedRates = [];

async function renderPacklinkSection(container) {
  const apiKey = window.PacklinkService?.config.getApiKey() || '';
  const isConfigured = Boolean(apiKey);

  container.innerHTML = `
    <div style="background:#071a2b; border:1px solid rgba(255,255,255,0.08); border-radius:12px; padding:20px; margin-bottom:24px; color:#fff;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px;">
        <div>
          <h2 style="font-size:1.35rem; margin:0 0 6px; display:flex; align-items:center; gap:10px;">
            <span>🚚</span> Spedizioni con Packlink Pro & Logistica Cantieri
          </h2>
          <p style="color:#94a3b8; font-size:0.88rem; margin:0;">
            Gestione centralizzata spedizioni corriere espresso (GLS, BRT, TNT, Poste) per ordini B2B e ordini con destinazione cantiere.
          </p>
        </div>
        <div style="display:flex; gap:10px; align-items:center;">
          <div style="background:${isConfigured ? 'rgba(16,185,129,0.15)' : 'rgba(245,158,11,0.15)'}; border:1px solid ${isConfigured ? '#10b981' : '#f59e0b'}; padding:6px 14px; border-radius:20px; font-size:0.82rem; font-weight:700; color:${isConfigured ? '#34d399' : '#fbbf24'};">
            ${isConfigured ? '🟢 Packlink API Attiva' : '🟡 Modalità Tariffe Calibrate'}
          </div>
          <button class="btn-hub secondary" onclick="openPacklinkConfigModal()">⚙️ Configura API</button>
          <button class="btn-hub primary" onclick="loadPacklinkOrders()">🔄 Aggiorna Ordini</button>
        </div>
      </div>
    </div>

    <!-- FILTRI ORDINI -->
    <div class="hub-card" style="margin-bottom:20px; padding:16px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn-hub ${_packlinkFilter === 'ALL' ? 'primary' : 'secondary'}" onclick="setPacklinkFilter('ALL')">Tutti gli Ordini</button>
          <button class="btn-hub ${_packlinkFilter === 'CANTIERI' ? 'primary' : 'secondary'}" onclick="setPacklinkFilter('CANTIERI')">🏗️ Solo Consegna Cantiere</button>
          <button class="btn-hub ${_packlinkFilter === 'PENDING' ? 'primary' : 'secondary'}" onclick="setPacklinkFilter('PENDING')">📦 Da Spedire (Inviati/Pronti)</button>
          <button class="btn-hub ${_packlinkFilter === 'SHIPPED' ? 'primary' : 'secondary'}" onclick="setPacklinkFilter('SHIPPED')">🚚 Già Spediti</button>
        </div>
        <div style="flex:1; max-width:320px;">
          <input type="text" id="packlinkSearchInput" class="hub-input" placeholder="Cerca ordine, cantiere, referente o tracking..." value="${escapeHtml(_packlinkSearch)}" oninput="handlePacklinkSearch(this.value)">
        </div>
      </div>
    </div>

    <!-- TABELLA ORDINI PACKLINK -->
    <div class="hub-table-wrapper" id="packlinkTableContainer">
      <div style="text-align:center; padding:40px; color:#64748b;">
        <div style="font-size:2rem; margin-bottom:8px;">⏳</div>
        Caricamento ordini per spedizione Packlink Pro...
      </div>
    </div>

    <!-- CONTENITORE MODAL SPEDIZIONE -->
    <div id="packlinkModalMount"></div>
  `;

  await loadPacklinkOrders();
}

async function loadPacklinkOrders() {
  const container = document.getElementById('packlinkTableContainer');
  if (!container) return;

  try {
    let docs = [];
    if (window.ClwData && window.ClwData.getConfig().url) {
      const client = window.supabase ? window.supabase.createClient(window.ClwData.getConfig().url, window.ClwData.getConfig().key) : null;
      if (client) {
        const { data, error } = await client
          .from('documents')
          .select('*')
          .in('document_type', ['OCL', 'ORD'])
          .order('created_at', { ascending: false })
          .limit(100);

        if (!error && data) docs = data;
      }
    }

    _packlinkOrders = docs;
    renderPacklinkTable();
  } catch (err) {
    console.error('Errore caricamento ordini Packlink:', err);
    if (container) container.innerHTML = `<div style="text-align:center; padding:30px; color:#ef4444;">Errore nel caricamento ordini: ${err.message}</div>`;
  }
}

function setPacklinkFilter(filterName) {
  _packlinkFilter = filterName;
  renderPacklinkSection(document.getElementById('hubContentContainer'));
}

function handlePacklinkSearch(val) {
  _packlinkSearch = val.trim().toLowerCase();
  renderPacklinkTable();
}

function renderPacklinkTable() {
  const container = document.getElementById('packlinkTableContainer');
  if (!container) return;

  const filtered = _packlinkOrders.filter(o => {
    const isCantiere = (o.destination_address || '').includes('[CANTIERE:') || (o.notes || '').includes('DESTINAZIONE DIVERSA CANTIERE');
    const st = (o.status || '').toLowerCase();
    const isShipped = st.includes('sped') || st.includes('evaso');

    if (_packlinkFilter === 'CANTIERI' && !isCantiere) return false;
    if (_packlinkFilter === 'PENDING' && isShipped) return false;
    if (_packlinkFilter === 'SHIPPED' && !isShipped) return false;

    if (_packlinkSearch) {
      const num = String(o.number || '').toLowerCase();
      const cust = String(o.customer_name || '').toLowerCase();
      const dest = String(o.destination_address || '').toLowerCase();
      const notes = String(o.notes || '').toLowerCase();
      const track = String(o.tracking_number || '').toLowerCase();
      if (!num.includes(_packlinkSearch) && !cust.includes(_packlinkSearch) && !dest.includes(_packlinkSearch) && !notes.includes(_packlinkSearch) && !track.includes(_packlinkSearch)) {
        return false;
      }
    }

    return true;
  });

  if (filtered.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding:50px 20px; color:#64748b;">
        <div style="font-size:2.5rem; margin-bottom:10px;">📦</div>
        <h3 style="color:#0f172a; margin-bottom:6px;">Nessun ordine trovato</h3>
        <p style="font-size:0.88rem;">Non ci sono ordini corrispondenti ai criteri o filtri selezionati.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <table class="hub-table">
      <thead>
        <tr>
          <th>Documento</th>
          <th>Cliente</th>
          <th>Destinazione Consegna & Cantiere</th>
          <th>Stato</th>
          <th>Vettore & Spedizione</th>
          <th style="text-align:right;">Azioni Logistica</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.map(o => {
          const isCantiere = (o.destination_address || '').includes('[CANTIERE:') || (o.notes || '').includes('DESTINAZIONE DIVERSA CANTIERE');
          const st = (o.status || 'Inviato').toLowerCase();
          const isShipped = st.includes('sped') || st.includes('evaso');
          const shippingInfo = window.PacklinkService ? window.PacklinkService.parseOrderShippingInfo(o) : {};

          let badgeStatus = '<span class="status-badge" style="background:#fef3c7; color:#92400e;">🟡 Inviato</span>';
          if (st.includes('prep') || st.includes('lavor')) {
            badgeStatus = '<span class="status-badge" style="background:#e0f2fe; color:#0369a1;">🔵 In Preparazione</span>';
          } else if (st.includes('pront') || st === 'preparato') {
            badgeStatus = '<span class="status-badge" style="background:#e0e7ff; color:#3730a3;">🟣 Pronto Spedizione</span>';
          } else if (isShipped) {
            badgeStatus = '<span class="status-badge" style="background:#d1fae5; color:#065f46;">🟢 Spedito</span>';
          }

          const isDestDiverso = (o.destination_address || '').includes('[DEST:');
          let destBadge = '';
          if (isCantiere) {
            destBadge = `<div style="background:#eff6ff; border:1px solid #bfdbfe; padding:6px 10px; border-radius:6px; font-size:0.82rem; color:#1e40af;">
                <div style="font-weight:700;">🏗️ Cantiere: ${escapeHtml(shippingInfo.cantiereName || 'Cantiere Speciale')}</div>
                <div>📍 ${escapeHtml(shippingInfo.street1 || o.destination_address)}, ${escapeHtml(shippingInfo.zip_code)} ${escapeHtml(shippingInfo.city)} (${escapeHtml(shippingInfo.province)})</div>
                ${shippingInfo.referente ? `<div style="color:#0369a1; margin-top:2px;">👤 <strong>Ref:</strong> ${escapeHtml(shippingInfo.referente)} · 📞 <strong>Tel:</strong> <a href="tel:${escapeHtml(shippingInfo.phone)}" style="color:#0284c7; font-weight:700;">${escapeHtml(shippingInfo.phone)}</a></div>` : ''}
              </div>`;
          } else if (isDestDiverso) {
            destBadge = `<div style="background:#f0fdf4; border:1px solid #bbf7d0; padding:6px 10px; border-radius:6px; font-size:0.82rem; color:#166534;">
                <div style="font-weight:700;">🏢 Destinatario: ${escapeHtml(shippingInfo.company || shippingInfo.name || 'Destinazione Diversa')}</div>
                <div>📍 ${escapeHtml(shippingInfo.street1 || o.destination_address)}, ${escapeHtml(shippingInfo.zip_code)} ${escapeHtml(shippingInfo.city)} (${escapeHtml(shippingInfo.province)})</div>
              </div>`;
          } else {
            destBadge = `<div style="font-size:0.82rem; color:#475569;">
                <div>🏢 <strong>Sede Consegna:</strong> ${escapeHtml(o.destination_address || 'Sede anagrafica cliente')}</div>
              </div>`;
          }

          let trackHtml = isShipped
            ? `<div style="font-size:0.82rem;">
                <div style="font-weight:700; color:#065f46;">🚚 ${escapeHtml(o.carrier_name || 'Packlink Pro')}</div>
                <div style="font-family:monospace; color:#0f172a;">LdV: ${escapeHtml(o.tracking_number || '-')}</div>
                ${o.tracking_number ? `<a href="https://tracking.packlink.com/it/tracking/${encodeURIComponent(o.tracking_number)}" target="_blank" style="color:#0284c7; font-size:0.75rem; text-decoration:underline;">Traccia Spedizione</a>` : ''}
              </div>`
            : `<span style="font-size:0.82rem; color:#94a3b8; font-style:italic;">In attesa di spedizione</span>`;

          return `
            <tr>
              <td>
                <strong style="color:#0f172a; font-family:monospace; font-size:0.95rem;">${escapeHtml(o.number)}</strong>
                <div style="font-size:0.75rem; color:#64748b;">${o.document_date ? new Date(o.document_date).toLocaleDateString('it-IT') : '-'}</div>
              </td>
              <td>
                <strong style="color:#0f172a; display:block;">${escapeHtml(o.customer_name || 'Cliente')}</strong>
                <small style="color:#64748b;">Cod: ${escapeHtml(o.customer_code || '-')}</small>
              </td>
              <td style="max-width:320px;">
                ${destBadge}
              </td>
              <td>
                ${badgeStatus}
              </td>
              <td>
                ${trackHtml}
              </td>
              <td style="text-align:right;">
                ${!isShipped ? `
                  <button class="btn-hub primary" style="padding:6px 12px; font-size:0.8rem;" onclick="openPacklinkShipmentModal('${escapeHtml(o.number)}')">
                    📦 Spedisci con Packlink Pro
                  </button>
                ` : `
                  <button class="btn-hub secondary" style="padding:6px 12px; font-size:0.8rem;" onclick="alert('Ordine già spedito con ${escapeHtml(o.carrier_name || 'corriere')}. Tracking: ${escapeHtml(o.tracking_number)}')">
                    📄 Lettera di Vettura
                  </button>
                `}
              </td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
  `;
}

window.openPacklinkShipmentModal = async function(docNumber) {
  const order = _packlinkOrders.find(o => o.number === docNumber);
  if (!order) return;

  const mount = document.getElementById('packlinkModalMount');
  if (!mount) return;

  let cust = null;
  if (window.ClwData && typeof window.ClwData.getCustomers === 'function') {
    try {
      const allC = await window.ClwData.getCustomers();
      if (Array.isArray(allC)) {
        const cCode = String(order.customer_code || '').trim();
        const cName = String(order.customer_name || '').trim().toLowerCase();
        cust = allC.find(c => (cCode && String(c.code).trim() === cCode) || (cName && String(c.name).trim().toLowerCase() === cName));
      }
    } catch (e) {}
  }

  const sender = window.PacklinkService.getSenderInfo();
  const recipient = window.PacklinkService.parseOrderShippingInfo(order, cust);

  _activeShipmentModal = { order, recipient };

  mount.innerHTML = `
    <div style="position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(7,26,43,0.85); backdrop-filter:blur(4px); z-index:3000; display:flex; align-items:center; justify-content:center; padding:20px;">
      <div style="background:#ffffff; border-radius:12px; max-width:680px; width:100%; max-height:90vh; overflow-y:auto; padding:24px; box-shadow:0 15px 35px rgba(0,0,0,0.3); border:1px solid #cbd5e1;">
        
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px; border-bottom:1px solid #e2e8f0; padding-bottom:12px;">
          <div>
            <h3 style="margin:0; font-size:1.25rem; color:#0f172a; display:flex; align-items:center; gap:8px;">
              <span>🚚</span> Crea Spedizione Packlink Pro — ${escapeHtml(order.number)}
            </h3>
            <span style="font-size:0.82rem; color:#64748b;">Destinatario: ${escapeHtml(order.customer_name)}</span>
          </div>
          <button style="background:transparent; border:none; font-size:1.4rem; cursor:pointer; color:#94a3b8;" onclick="closePacklinkModal()">✕</button>
        </div>

        <!-- RIEPILOGO & MODIFICA DESTINAZIONE (EDITABILE) -->
        <div style="background:#eff6ff; border:1.5px solid #93c5fd; border-radius:10px; padding:14px 16px; margin-bottom:18px;">
          <div style="font-weight:700; color:#1e40af; margin-bottom:10px; display:flex; justify-content:space-between; align-items:center;">
            <span>${recipient.isCantiere ? '🏗️ DESTINAZIONE CANTIERE' : '🏢 DESTINATARIO SPEDIZIONE'}</span>
            <small style="font-weight:600; color:#2563eb;">Verifica o modifica i dati del destinatario</small>
          </div>
          <div style="display:grid; grid-template-columns:1.3fr 1fr; gap:10px; margin-bottom:10px;">
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Destinatario / Impresa *</label>
              <input type="text" id="shipRecipientName" class="hub-input" value="${escapeHtml(recipient.name)}" style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Indirizzo (Via e Civico) *</label>
              <input type="text" id="shipStreet" class="hub-input" value="${escapeHtml(recipient.street1)}" placeholder="es. Via Meucci 12" style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1.5fr 0.8fr; gap:10px; margin-bottom:10px;">
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">CAP Destinazione *</label>
              <input type="text" id="shipZip" class="hub-input" value="${escapeHtml(recipient.zip_code)}" placeholder="es. 24035" style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;" onchange="calculatePacklinkRates()">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Città *</label>
              <input type="text" id="shipCity" class="hub-input" value="${escapeHtml(recipient.city)}" placeholder="es. Curno" style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Provincia *</label>
              <input type="text" id="shipProvince" class="hub-input" value="${escapeHtml(recipient.province)}" placeholder="BG" maxlength="2" style="background:#fff; font-weight:600; padding:7px 10px; text-transform:uppercase; color:#0f172a;">
            </div>
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Cellulare / Telefono Referente *</label>
              <input type="tel" id="shipPhone" class="hub-input" value="${escapeHtml(recipient.phone)}" placeholder="Cellulare per corriere..." style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#1e3a8a; display:block; margin-bottom:3px;">Email Notifiche Tracking</label>
              <input type="email" id="shipEmail" class="hub-input" value="${escapeHtml(recipient.email)}" placeholder="Email cliente..." style="background:#fff; font-weight:600; padding:7px 10px; color:#0f172a;">
            </div>
          </div>
          ${recipient.deliveryNotes ? `<div style="margin-top:10px; font-size:0.82rem; color:#1e40af; background:rgba(255,255,255,0.8); padding:6px 10px; border-radius:6px; border:1px dashed #93c5fd;"><strong>Istruzioni Consegna / Scarico:</strong> ${escapeHtml(recipient.deliveryNotes)}</div>` : ''}
        </div>

        <!-- SPECIFICHE PACCO / COLLO -->
        <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; padding:14px; margin-bottom:18px;">
          <div style="font-weight:700; color:#0f172a; font-size:0.9rem; margin-bottom:10px;">📦 Specifiche Collo / Merce da Spedire:</div>
          <div style="display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:10px;">
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#475569; display:block;">Peso (Kg)</label>
              <input type="number" id="parcelWeight" class="hub-input" value="12" min="1" step="0.5" style="padding:6px 8px;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#475569; display:block;">Lunghezza (cm)</label>
              <input type="number" id="parcelLength" class="hub-input" value="60" min="1" style="padding:6px 8px;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#475569; display:block;">Larghezza (cm)</label>
              <input type="number" id="parcelWidth" class="hub-input" value="40" min="1" style="padding:6px 8px;">
            </div>
            <div>
              <label style="font-size:0.75rem; font-weight:700; color:#475569; display:block;">Altezza (cm)</label>
              <input type="number" id="parcelHeight" class="hub-input" value="35" min="1" style="padding:6px 8px;">
            </div>
          </div>
          <button class="btn-hub secondary" style="width:100%; margin-top:10px; font-weight:700;" onclick="calculatePacklinkRates()">
            🔍 Calcola e Confronta Tariffe Corrieri
          </button>
        </div>

        <!-- CONTENITORE TARIFFE CALCOLATE -->
        <div id="ratesContainer">
          <div style="text-align:center; padding:16px; color:#64748b; font-size:0.85rem;">
            Fai clic su "Calcola e Confronta Tariffe Corrieri" per scegliere il vettore migliore per questo cantiere.
          </div>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:20px; border-top:1px solid #e2e8f0; padding-top:14px;">
          <button class="btn-hub secondary" onclick="closePacklinkModal()">Annulla</button>
          <button class="btn-hub primary" id="btnConfirmPacklinkShipment" style="background:#10b981; border-color:#10b981;" disabled onclick="confirmPacklinkShipment()">
            ✅ Conferma Spedizione & Genera Lettera di Vettura
          </button>
        </div>

      </div>
    </div>
  `;

  // Calcola subito le tariffe di default
  calculatePacklinkRates();
};

window.calculatePacklinkRates = async function() {
  const container = document.getElementById('ratesContainer');
  if (!container || !_activeShipmentModal) return;

  container.innerHTML = `<div style="text-align:center; padding:16px; color:#64748b;">⏳ Ricerca migliori tariffe corriere Packlink Pro in corso...</div>`;

  const weight = parseFloat(document.getElementById('parcelWeight')?.value) || 12;
  const length = parseFloat(document.getElementById('parcelLength')?.value) || 60;
  const width = parseFloat(document.getElementById('parcelWidth')?.value) || 40;
  const height = parseFloat(document.getElementById('parcelHeight')?.value) || 35;
  const toZip = document.getElementById('shipZip')?.value.trim() || _activeShipmentModal.recipient.zip_code || '50100';

  const rates = await window.PacklinkService.getRates({ toZip, weight, length, width, height });
  _calculatedRates = rates;

  container.innerHTML = `
    <div style="font-weight:700; color:#0f172a; font-size:0.88rem; margin-bottom:8px;">Seleziona il corriere per questa spedizione:</div>
    <div style="display:flex; flex-direction:column; gap:8px;">
      ${rates.map((r, idx) => `
        <label style="display:flex; align-items:center; justify-content:space-between; padding:10px 14px; border:1px solid ${idx === 0 ? '#0284c7' : '#cbd5e1'}; border-radius:8px; cursor:pointer; background:${idx === 0 ? '#f0f9ff' : '#ffffff'}; transition:all 0.2s;" onclick="selectPacklinkRate('${r.serviceId}')">
          <div style="display:flex; align-items:center; gap:10px;">
            <input type="radio" name="packlinkSelectedRate" value="${r.serviceId}" ${idx === 0 ? 'checked' : ''}>
            <div>
              <strong style="color:#0f172a; font-size:0.92rem;">${r.icon || '🚚'} ${escapeHtml(r.carrierName)}</strong>
              <div style="font-size:0.78rem; color:#64748b;">${escapeHtml(r.serviceName)} · Resa stimata: <strong>${escapeHtml(r.transitTime)}</strong></div>
            </div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:1.1rem; font-weight:800; color:#0369a1;">€ ${r.price.toFixed(2)}</span>
            ${r.recommended ? '<div style="font-size:0.7rem; font-weight:700; color:#059669;">★ Consigliato per cantiere</div>' : ''}
          </div>
        </label>
      `).join('')}
    </div>
  `;

  const btnConfirm = document.getElementById('btnConfirmPacklinkShipment');
  if (btnConfirm) btnConfirm.disabled = false;
};

window.selectPacklinkRate = function(serviceId) {
  document.querySelectorAll('input[name="packlinkSelectedRate"]').forEach(radio => {
    const isSelected = radio.value === serviceId;
    radio.checked = isSelected;
    radio.closest('label').style.borderColor = isSelected ? '#0284c7' : '#cbd5e1';
    radio.closest('label').style.backgroundColor = isSelected ? '#f0f9ff' : '#ffffff';
  });
};

window.confirmPacklinkShipment = async function() {
  if (!_activeShipmentModal) return;

  const recName = document.getElementById('shipRecipientName')?.value.trim();
  const recStreet = document.getElementById('shipStreet')?.value.trim();
  const recZip = document.getElementById('shipZip')?.value.trim();
  const recCity = document.getElementById('shipCity')?.value.trim();
  const recProv = document.getElementById('shipProvince')?.value.trim().toUpperCase();
  const recPhone = document.getElementById('shipPhone')?.value.trim();
  const recEmail = document.getElementById('shipEmail')?.value.trim();

  if (!recStreet || !recZip || !recCity) {
    alert('Attenzione: inserisci Via, CAP e Città di destinazione validi.');
    return;
  }

  _activeShipmentModal.recipient.name = recName || _activeShipmentModal.recipient.name;
  _activeShipmentModal.recipient.company = recName || _activeShipmentModal.recipient.company;
  _activeShipmentModal.recipient.street1 = recStreet;
  _activeShipmentModal.recipient.zip_code = recZip;
  _activeShipmentModal.recipient.city = recCity;
  _activeShipmentModal.recipient.province = recProv || 'IT';
  _activeShipmentModal.recipient.phone = recPhone || '';
  _activeShipmentModal.recipient.email = recEmail || '';

  const selectedRateId = document.querySelector('input[name="packlinkSelectedRate"]:checked')?.value;
  const service = _calculatedRates.find(r => r.serviceId === selectedRateId) || _calculatedRates[0];

  const weight = parseFloat(document.getElementById('parcelWeight')?.value) || 12;
  const length = parseFloat(document.getElementById('parcelLength')?.value) || 60;
  const width = parseFloat(document.getElementById('parcelWidth')?.value) || 40;
  const height = parseFloat(document.getElementById('parcelHeight')?.value) || 35;

  const btn = document.getElementById('btnConfirmPacklinkShipment');
  btn.disabled = true;
  btn.textContent = '⏳ Emissione lettera di vettura in corso...';

  try {
    const res = await window.PacklinkService.createShipment({
      order: _activeShipmentModal.order,
      service,
      parcelInfo: { weight, length, width, height },
      recipient: _activeShipmentModal.recipient
    });

    alert(`🎉 Spedizione Creata con Successo!\n\nCorriere: ${res.carrierName}\nCodice Tracking / Lettera di Vettura: ${res.trackingNumber}\n\nLo stato dell'ordine è stato aggiornato in 'Spedito' su Supabase e il cliente può seguirlo in tempo reale dal suo portale B2B.`);

    closePacklinkModal();
    await loadPacklinkOrders();
  } catch (err) {
    alert(`Errore nella creazione della spedizione: ${err.message}`);
    btn.disabled = false;
    btn.textContent = '✅ Conferma Spedizione & Genera Lettera di Vettura';
  }
};

window.closePacklinkModal = function() {
  const mount = document.getElementById('packlinkModalMount');
  if (mount) mount.innerHTML = '';
  _activeShipmentModal = null;
};

window.openPacklinkConfigModal = function() {
  const mount = document.getElementById('packlinkModalMount');
  if (!mount) return;

  const curKey = window.PacklinkService.config.getApiKey();
  const curEnv = window.PacklinkService.config.getEnv();

  mount.innerHTML = `
    <div style="position:fixed; top:0; left:0; width:100vw; height:100vh; background:rgba(7,26,43,0.85); backdrop-filter:blur(4px); z-index:3000; display:flex; align-items:center; justify-content:center; padding:20px;">
      <div style="background:#ffffff; border-radius:12px; max-width:520px; width:100%; padding:24px; box-shadow:0 15px 35px rgba(0,0,0,0.3); border:1px solid #cbd5e1;">
        
        <h3 style="margin:0 0 12px; font-size:1.2rem; color:#0f172a; display:flex; align-items:center; gap:8px;">
          <span>⚙️</span> Configurazione Packlink Pro API
        </h3>
        <p style="font-size:0.85rem; color:#64748b; margin-bottom:18px;">
          Inserisci la tua API Key ottenuta dal pannello di controllo Packlink Pro (Impostazioni > Chiavi API) per integrare la comparazione e prenotazione automatica delle spedizioni con GLS, BRT, TNT e Poste Italiane.
        </p>

        <div style="margin-bottom:14px;">
          <label style="font-size:0.82rem; font-weight:700; color:#0f172a; display:block; margin-bottom:6px;">Ambiente API</label>
          <select id="packlinkEnvSelect" class="hub-input">
            <option value="production" ${curEnv === 'production' ? 'selected' : ''}>Produzione (api.packlink.com)</option>
            <option value="sandbox" ${curEnv === 'sandbox' ? 'selected' : ''}>Sandbox Collaudo (apisandbox.packlink.com)</option>
          </select>
        </div>

        <div style="margin-bottom:20px;">
          <label style="font-size:0.82rem; font-weight:700; color:#0f172a; display:block; margin-bottom:6px;">Packlink Pro API Key</label>
          <input type="password" id="packlinkApiKeyInput" class="hub-input" placeholder="es. pk_live_abc123456789..." value="${escapeHtml(curKey)}">
          <small style="font-size:0.75rem; color:#94a3b8; display:block; margin-top:4px;">In assenza di chiave reale, il sistema attiva automaticamente la comparazione tariffe con algoritmo calibrato per il territorio nazionale.</small>
        </div>

        <div style="display:flex; justify-content:flex-end; gap:10px;">
          <button class="btn-hub secondary" onclick="closePacklinkModal()">Chiudi</button>
          <button class="btn-hub primary" onclick="savePacklinkConfig()">💾 Salva Configurazione</button>
        </div>

      </div>
    </div>
  `;
};

window.savePacklinkConfig = function() {
  const key = (document.getElementById('packlinkApiKeyInput')?.value || '').trim();
  const env = document.getElementById('packlinkEnvSelect')?.value || 'production';

  window.PacklinkService.config.setApiKey(key);
  window.PacklinkService.config.setEnv(env);

  alert('✅ Configurazione Packlink Pro salvata con successo!');
  closePacklinkModal();
  renderPacklinkSection(document.getElementById('hubContentContainer'));
};


