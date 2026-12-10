/* ═══════════════════════════════════════════════════════════════
   invoice.js — Mac GunJon Invoice Generator
═══════════════════════════════════════════════════════════════ */

let INVOICE_WEBHOOK = (function() {
  try {
    const cfg = JSON.parse(localStorage.getItem('mgj_invoice_cfg') || '{}');
    return cfg.webhookUrl || 'https://macarlka.app.n8n.cloud/webhook/invoice-payment';
  } catch { return 'https://macarlka.app.n8n.cloud/webhook/invoice-payment'; }
})();
const PM_STORE_KEY = 'mgj_payment_methods';

let SERVICES = (function() {
  try {
    const cfg = JSON.parse(localStorage.getItem('mgj_invoice_cfg') || '{}');
    const list = cfg.services;
    if (list && list.length) {
      return [{ value: '', label: 'Select service…' },
        ...list.map(s => ({ value: s, label: s }))];
    }
  } catch {}
  return [
    { value: '',                          label: 'Select service…' },
    { value: 'n8n Automation',            label: 'n8n Automation / Workflow' },
    { value: 'Website Development',       label: 'Website Development' },
    { value: 'Django / Backend',          label: 'Django / Backend Development' },
    { value: 'Bot Development',           label: 'Bot Development' },
    { value: 'Hosting & Deployment',      label: 'Hosting & Deployment' },
    { value: 'Bug Fixing & Maintenance',  label: 'Bug Fixing & Maintenance' },
    { value: 'AI / Chatbot Integration',  label: 'AI / Chatbot Integration' },
    { value: 'Custom',                    label: 'Custom / Other' },
  ];
})();

const CURRENCY_SYMBOL = {
  BDT: '৳', USD: '$', EUR: '€',
  GBP: '£', INR: '₹', AED: 'د.إ', SAR: '﷼'
};

let items         = [];
let itemIdCounter = 0;

/* ══════════════════════════════════════════════════════════════
   INIT
══════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', async () => {
  if (window.DBS) {
    await DBS.hydrate(['mgj_invoice_cfg', 'mgj_payment_methods', 'mgj_site']);
    try {
      const cfg = JSON.parse(localStorage.getItem('mgj_invoice_cfg') || '{}');
      if (cfg.webhookUrl) INVOICE_WEBHOOK = cfg.webhookUrl;
      if (cfg.services && cfg.services.length) {
        SERVICES = [{ value: '', label: 'Select service…' }, ...cfg.services.map(s => ({ value: s, label: s }))];
      }
    } catch (e) {}
  }

  const today = new Date();
  const due   = new Date(today);
  due.setDate(due.getDate() + 7);

  document.getElementById('invoiceDate').value = _fmt(today);
  document.getElementById('dueDate').value      = _fmt(due);

  document.getElementById('invoiceNumber').value =
    'INV-' + String(Date.now()).slice(-4).padStart(3, '0');

  addItem();
  loadPaymentMethods();
  updatePreview();
});

function _fmt(d) { return d.toISOString().split('T')[0]; }

/* ══════════════════════════════════════════════════════════════
   PAYMENT METHODS — from admin localStorage
══════════════════════════════════════════════════════════════ */
function loadPaymentMethods() {
  const methods   = _getPaymentMethods();
  const container = document.getElementById('paymentMethods');
  if (!container) return;

  if (!methods.length) {
    container.innerHTML = '<p class="inv-pay-hint">Payment methods not configured.</p>';
    return;
  }

  // Local logo images from /logo/ folder
  const logos = {
    bKash:  `<img src="logo/bKash.png"  alt="bKash"  class="inv-pay-logo-img">`,
    Nagad:  `<img src="logo/nagad.png"  alt="Nagad"  class="inv-pay-logo-img">`,
    Rocket: `<img src="logo/rocket.png" alt="Rocket" class="inv-pay-logo-img">`,
    Bank: `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
      <rect width="48" height="48" rx="10" fill="#047857"/>
      <polygon points="24,10 36,17 12,17" fill="white"/>
      <rect x="14" y="18" width="4" height="12" fill="white"/>
      <rect x="20" y="18" width="4" height="12" fill="white"/>
      <rect x="26" y="18" width="4" height="12" fill="white"/>
      <rect x="32" y="18" width="3" height="12" fill="white"/>
      <rect x="12" y="31" width="24" height="2.5" fill="white"/>
    </svg>`,
    Other: `<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">
      <rect width="48" height="48" rx="10" fill="#667085"/>
      <rect x="8" y="15" width="32" height="22" rx="3" fill="white" opacity="0.9"/>
      <rect x="8" y="20" width="32" height="6" fill="#667085" opacity="0.4"/>
      <rect x="12" y="30" width="10" height="3" rx="1.5" fill="#667085" opacity="0.4"/>
    </svg>`,
  };

  container.innerHTML = methods.map(m => `
    <div class="inv-pay-method">
      <div class="inv-pay-logo">
        ${logos[m.type] || logos.Other}
      </div>
      <div class="inv-pay-method-info">
        <span class="inv-pay-method-num">${_esc(m.number)}</span>
        <span class="inv-pay-method-label">${_esc(m.label || (m.type === 'bKash' ? 'Send Money' : m.type === 'Nagad' ? 'Send Money' : m.type === 'Rocket' ? 'Send Money' : m.type))}</span>
      </div>
      <button class="inv-pay-copy-btn" onclick="copyNumber('${_esc(m.number)}',this)" title="Copy number">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
      </button>
    </div>`).join('');
}

function _getPaymentMethods() {
  try { return JSON.parse(localStorage.getItem(PM_STORE_KEY)) || []; }
  catch { return []; }
}

function copyNumber(num, btn) {
  navigator.clipboard.writeText(num).then(() => {
    btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
    btn.style.color = 'var(--accent)';
    setTimeout(() => {
      btn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
      btn.style.color = '';
    }, 1800);
  });
}

/* ══════════════════════════════════════════════════════════════
   LINE ITEMS
══════════════════════════════════════════════════════════════ */
function addItem() {
  const id = ++itemIdCounter;
  items.push({ id, service: '', desc: '', rate: 0 });

  const serviceOptions = SERVICES.map(s =>
    `<option value="${_esc(s.value)}">${_esc(s.label)}</option>`
  ).join('');

  const container = document.getElementById('lineItems');
  const row       = document.createElement('div');
  row.className   = 'inv-item-row';
  row.id          = 'item-row-' + id;
  row.innerHTML   = `
    <select class="inv-item-service" onchange="updateItem(${id},'service',this.value);autoFillDesc(${id},this.value)">
      ${serviceOptions}
    </select>
    <input type="text" class="inv-item-desc" placeholder="Description (optional)" oninput="updateItem(${id},'desc',this.value)">
    <input type="number" class="inv-item-rate" placeholder="0.00" min="0" step="0.01" value="0" oninput="updateItem(${id},'rate',this.value)">
    <div class="inv-item-amount" id="item-amount-${id}">৳0.00</div>
    <button class="inv-item-del" title="Remove" onclick="removeItem(${id})">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
    </button>`;
  container.appendChild(row);
  updatePreview();
}

/* Auto-fill description when service selected */
function autoFillDesc(id, serviceVal) {
  if (!serviceVal) return;
  const row      = document.getElementById('item-row-' + id);
  const descInput = row?.querySelector('.inv-item-desc');
  if (descInput && !descInput.value) {
    const svc = SERVICES.find(s => s.value === serviceVal);
    if (svc) {
      descInput.value = svc.label;
      updateItem(id, 'desc', svc.label);
    }
  }
}

function removeItem(id) {
  items = items.filter(i => i.id !== id);
  document.getElementById('item-row-' + id)?.remove();
  updatePreview();
}

function updateItem(id, field, val) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  item[field] = (field === 'rate') ? (parseFloat(val) || 0) : val;
  const sym = getCurrencySymbol();
  const el  = document.getElementById('item-amount-' + id);
  if (el) el.textContent = sym + item.rate.toFixed(2);
  updatePreview();
}

/* ══════════════════════════════════════════════════════════════
   TOTALS
══════════════════════════════════════════════════════════════ */
function calcTotals() {
  const subtotal = items.reduce((s, i) => s + i.rate, 0);
  const tips     = parseFloat(document.getElementById('taxRate')?.value) || 0;
  return { subtotal, tips, grand: subtotal + tips };
}

function getCurrencySymbol() {
  const cur = document.getElementById('currency')?.value || 'BDT';
  return CURRENCY_SYMBOL[cur] || (cur + ' ');
}

/* ══════════════════════════════════════════════════════════════
   LIVE PREVIEW SYNC
══════════════════════════════════════════════════════════════ */
function updatePreview() {
  const sym = getCurrencySymbol();
  const { subtotal, tips, grand } = calcTotals();

  /* ── Form totals ── */
  document.getElementById('subtotalVal').textContent = sym + subtotal.toFixed(2);
  document.getElementById('taxVal').textContent      = sym + tips.toFixed(2);
  document.getElementById('grandTotal').textContent  = sym + grand.toFixed(2);
  items.forEach(item => {
    const el = document.getElementById('item-amount-' + item.id);
    if (el) el.textContent = sym + item.rate.toFixed(2);
  });

  /* ── Preview: header ── */
  _p('p-invNum',        document.getElementById('invoiceNumber')?.value || 'INV-001');
  _p('p-invDate',       _fmtDisplay(document.getElementById('invoiceDate')?.value));
  _p('p-dueDate',       _fmtDisplay(document.getElementById('dueDate')?.value));

  /* ── Preview: client ── */
  _p('p-clientName',    document.getElementById('clientName')?.value    || 'Client Name');
  _p('p-clientCompany', document.getElementById('clientCompany')?.value || '');
  _p('p-clientEmail',   document.getElementById('clientEmail')?.value   || '');
  _p('p-clientPhone', (() => {
    const code = document.getElementById('clientPhoneCode')?.value || '';
    const num  = document.getElementById('clientPhone')?.value || '';
    return code && num ? '+' + code + num : num;
  })());
  _p('p-clientAddress', document.getElementById('clientAddress')?.value || '');

  /* ── Preview: totals ── */
  _p('p-subtotal', sym + subtotal.toFixed(2));
  _p('p-tax',      tips > 0 ? sym + tips.toFixed(2) : sym + '0.00');
  _p('p-grand',    sym + grand.toFixed(2));
  _p('p-taxLabel', tips > 0 ? `Tips 🌟` : 'Tips');

  /* ── Preview: line items (service + description, no qty) ── */
  const tbody = document.getElementById('p-lineItems');
  if (tbody) {
    tbody.innerHTML = items.map(item => {
      const svcLabel = item.service
        ? `<span class="p-item-service-tag">${_esc(item.service)}</span> `
        : '';
      const descText = item.desc || item.service || '—';
      return `
        <tr>
          <td>${svcLabel}<span style="color:${item.desc || item.service ? 'inherit' : '#b0bac8'}">${_esc(descText)}</span></td>
          <td class="ta-r">${sym}${item.rate.toFixed(2)}</td>
        </tr>`;
    }).join('');
  }

  /* ── Preview: notes ── */
  const notes     = document.getElementById('invoiceNotes')?.value || '';
  const notesWrap = document.getElementById('p-notesWrap');
  if (notesWrap) {
    notesWrap.style.display = notes.trim() ? 'block' : 'none';
    _p('p-notes', notes);
  }

  /* ── Preview: payment info (live as user types) ── */
  const account = document.getElementById('payerAccount')?.value.trim() || '';
  const trxId   = document.getElementById('payTrxId')?.value.trim()     || '';
  const payWrap = document.getElementById('p-paymentWrap');
  if (payWrap) {
    payWrap.style.display = (account || trxId) ? 'block' : 'none';
    _p('p-payerAccount', account || '—');
    _p('p-trxId',        trxId   || '—');
  }

  /* ── Status badge ── */
  const badge = document.getElementById('p-statusBadge');
  if (badge) {
    if (account && trxId) {
      badge.textContent         = 'PAID';
      badge.style.background    = '#dcfce7';
      badge.style.color         = '#166534';
      badge.style.borderColor   = '#86efac';
    } else {
      badge.textContent         = 'UNPAID';
      badge.style.background    = '#fef9c3';
      badge.style.color         = '#854d0e';
      badge.style.borderColor   = '#fde68a';
    }
  }
}

/* ══════════════════════════════════════════════════════════════
   PRINT / PDF
══════════════════════════════════════════════════════════════ */
function printInvoice() { window.print(); }

/* ══════════════════════════════════════════════════════════════
   PAYMENT SUBMIT → n8n webhook
══════════════════════════════════════════════════════════════ */
async function submitPayment() {
  const btn      = document.getElementById('paySubmitBtn');
  const statusEl = document.getElementById('payStatus');

  const clientName    = document.getElementById('clientName')?.value.trim();
  const clientEmail   = document.getElementById('clientEmail')?.value.trim();
  const clientCompany = document.getElementById('clientCompany')?.value.trim() || '';
  const phoneCode     = document.getElementById('clientPhoneCode')?.value || '';
  const phoneNum      = document.getElementById('clientPhone')?.value.replace(/\D/g, '').trim() || '';
  const clientPhone   = phoneCode && phoneNum ? '+' + phoneCode + phoneNum : phoneNum;
  const clientAddress = document.getElementById('clientAddress')?.value.trim() || '';
  const invoiceNumber = document.getElementById('invoiceNumber')?.value.trim() || 'INV-001';
  const invoiceDate   = document.getElementById('invoiceDate')?.value   || '';
  const dueDate       = document.getElementById('dueDate')?.value       || '';
  const currency      = document.getElementById('currency')?.value      || 'BDT';
  const notes         = document.getElementById('invoiceNotes')?.value.trim() || '';
  const payerAccount  = document.getElementById('payerAccount')?.value.trim();
  const payTrxId      = document.getElementById('payTrxId')?.value.trim();

  const { subtotal, tips, grand } = calcTotals();
  const sym = getCurrencySymbol();

  if (!clientName)
    return _payStatus('error', '⚠ Client name is required.');
  if (!clientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail))
    return _payStatus('error', '⚠ Enter a valid client email.');
  if (items.length === 0 || grand <= 0)
    return _payStatus('error', '⚠ Add line items with a valid total.');
  if (!payerAccount)
    return _payStatus('error', '⚠ Enter your account number.');
  if (!payTrxId || !/^(?=.*[A-Z])[A-Za-z0-9]{10}$/.test(payTrxId))
    return _payStatus('error', '⚠ Enter a valid transaction ID (10 alphanumeric characters, at least one capital letter).');

  btn.disabled  = true;
  btn.innerHTML = `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" style="animation:spin .8s linear infinite">
      <path d="M21 12a9 9 0 1 1-6.219-8.56"/>
    </svg> Sending…`;
  statusEl.textContent = '';

  const payload = {
    invoice_number:  invoiceNumber,
    invoice_date:    _fmtDisplay(invoiceDate),
    due_date:        _fmtDisplay(dueDate),
    currency,
    currency_symbol: sym,
    client_name:     clientName,
    client_email:    clientEmail,
    client_company:  clientCompany,
    client_phone:    clientPhone,
    client_address:  clientAddress,
    items: items.map(i => ({
      service:     i.service,
      description: i.desc || i.service,
      rate:        parseFloat(i.rate).toFixed(2),
      amount:      parseFloat(i.rate).toFixed(2)
    })),
    subtotal:        subtotal.toFixed(2),
    tips:            tips.toFixed(2),
    grand_total:     grand.toFixed(2),
    notes,
    payer_account:   payerAccount,
    transaction_id:  payTrxId,
    paid_at:         new Date().toLocaleString('en-GB', {
                       day: '2-digit', month: 'short', year: 'numeric',
                       hour: '2-digit', minute: '2-digit', hour12: true
                     })
  };

  try {
    const res = await fetch(INVOICE_WEBHOOK, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload)
    });

    if (res.ok || res.status === 0) {
      btn.style.display  = 'none';

      // Hide the payment input area — only show confirm screen
      const paymentMethods = document.getElementById('paymentMethods');
      const payDivider     = document.querySelector('.inv-pay-divider');
      const payerAccGrp    = document.getElementById('payerAccount')?.closest('.form-group');
      const payTrxGrp      = document.getElementById('payTrxId')?.closest('.form-group');
      const payHeader      = document.querySelector('.inv-payment-header');
      if (paymentMethods) paymentMethods.style.display = 'none';
      if (payDivider)     payDivider.style.display     = 'none';
      if (payerAccGrp)    payerAccGrp.style.display    = 'none';
      if (payTrxGrp)      payTrxGrp.style.display      = 'none';
      if (payHeader)      payHeader.style.display       = 'none';

      statusEl.className = '';
      const { grand } = calcTotals();
      const sym = getCurrencySymbol();
      statusEl.innerHTML = `
        <div class="pay-confirm-screen">
          <div class="pay-confirm-anim">
            <svg class="pay-confirm-circle" viewBox="0 0 52 52" width="64" height="64">
              <circle cx="26" cy="26" r="24" fill="none" stroke="#d1fae5" stroke-width="3"/>
              <circle class="pay-circle-fill" cx="26" cy="26" r="24" fill="none" stroke="#047857" stroke-width="3"
                stroke-dasharray="150.8" stroke-dashoffset="150.8" style="transform:rotate(-90deg);transform-origin:center;transition:stroke-dashoffset .7s ease;"/>
              <polyline class="pay-check" points="14,26 22,34 38,18" fill="none" stroke="#047857" stroke-width="3.5"
                stroke-linecap="round" stroke-linejoin="round"
                stroke-dasharray="34" stroke-dashoffset="34" style="transition:stroke-dashoffset .4s ease .65s;"/>
            </svg>
          </div>
          <div class="pay-confirm-title">Payment Submitted!</div>
          <div class="pay-confirm-sub">Your invoice will be sent to<br><strong>${_esc(clientEmail)}</strong></div>
          <div class="pay-confirm-details">
            <div class="pay-confirm-row"><span>Invoice</span><span>#${_esc(invoiceNumber)}</span></div>
            <div class="pay-confirm-row"><span>Amount</span><span style="color:#047857;font-weight:700;">${sym}${grand.toFixed(2)}</span></div>
            <div class="pay-confirm-row"><span>Transaction ID</span><span>${_esc(payTrxId)}</span></div>
            <div class="pay-confirm-row"><span>From</span><span>${_esc(payerAccount)}</span></div>
          </div>
          <div class="pay-confirm-note">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            We'll verify your payment and email your invoice shortly.
          </div>
        </div>`;
      // Animate after render
      requestAnimationFrame(() => setTimeout(() => {
        const c = statusEl.querySelector('.pay-circle-fill');
        const k = statusEl.querySelector('.pay-check');
        if (c) c.style.strokeDashoffset = '0';
        if (k) k.style.strokeDashoffset = '0';
      }, 30));
    } else {
      throw new Error('HTTP ' + res.status);
    }
  } catch (err) {
    console.error('[Payment] error:', err);
    _payStatus('error', '✗ Could not submit. Check connection or webhook URL.');
    btn.disabled  = false;
    btn.innerHTML = `
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
      Confirm Payment & Get Invoice`;
  }
}

function _payStatus(type, msg) {
  const el = document.getElementById('payStatus');
  if (!el) return;
  el.className   = type === 'error' ? 'status-error' : 'status-success';
  el.textContent = msg;
}

/* ── Helpers ── */
function _p(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
function _fmtDisplay(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
function _esc(str) {
  return String(str || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
