'use strict';
/* Connects TARGET bills to the online store: every new store order becomes a bill,
   which is saved in Bill History, downloaded as a PDF and sent to the printer.
   Uses the globals of bills.html (store, ui, modal, printHTML …). */
(() => {
  const KEY = 'tb-web-link';
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const save = patch => localStorage.setItem(KEY, JSON.stringify({ ...load(), ...patch }));
  const cfg = () => ({ on: true, when: 'placed', print: true, pdf: true, since: 0, ...load() });

  document.head.insertAdjacentHTML('beforeend', `<style>
    #web-link{position:fixed;right:14px;bottom:14px;z-index:30;border:1px solid #c9ced8;border-radius:999px;background:#fff;color:#1b2130;padding:9px 14px;font:600 13px system-ui;box-shadow:0 4px 16px #0002;cursor:pointer}
    #web-link::before{content:'';display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;background:#9aa1ad}
    #web-link.ok::before{background:#168a4a} #web-link.bad::before{background:#d22d2d}
    @media print{#web-link{display:none!important}}</style>`);
  const chip = document.createElement('button');
  chip.id = 'web-link'; chip.type = 'button'; chip.dataset.act = 'web-link'; chip.hidden = true;
  document.body.appendChild(chip);
  let problem = '';
  const status = (text, cls = '') => { chip.textContent = text; chip.className = cls; problem = cls === 'bad' ? text : ''; };

  async function fetchOrders() {
    const res = await fetch('api/data', { credentials: 'same-origin', cache: 'no-store' });
    if (res.status === 401) throw new Error('Sign in to the owner panel to get orders');
    if (!res.ok) throw new Error('Store is not reachable');
    return (await res.json()).orders;
  }

  const billId = o => 'web' + o.id;
  const paidStatus = o => !['pending', 'cancelled'].includes(o.status);   // owner has approved the payment
  const noteFor = o => `Online order ${o.id} · UPI ref ${o.utr}${o.status === 'pending' ? ' · Payment awaiting verification' : ''}`;
  const onlinePayment = (no, o, n, amount) => ({ id: uid(), no: `${no}-P${n}`, at: Date.now(), by: 'Online store', method: 'UPI', amount, ref: 'UTR ' + o.utr });

  async function customerFor(o) {
    const c = o.customer, digits = v => String(v || '').replace(/\D/g, '');
    const cust = { name: c.name, phone: c.phone, address: `${c.address}, ${c.city} - ${c.pin}`, gstin: '' };
    let id = '';
    await store.transact('customers', map => {
      const found = [...map.values()].find(x => digits(x.phone) === digits(c.phone) && x.name.toLowerCase() === c.name.toLowerCase());
      if (found) { id = found.id; return []; }
      id = 'cu' + billId(o);
      return [{ id, ...cust, email: c.email || '', createdAt: Date.now() }];
    });
    return { cust, customerId: id };
  }

  async function createBill(o) {
    const { cust, customerId } = await customerFor(o), s = S();
    const byName = new Map(products().map(p => [p.name.trim().toLowerCase(), p]));
    // a product with the same name in TARGET bills supplies GST, cost and stock
    const lines = o.items.map(i => {
      const p = byName.get(i.name.trim().toLowerCase());
      return { pid: p ? p.id : '', name: i.color && i.color !== 'Standard' ? `${i.name} (${i.color})` : i.name, qty: i.qty * 1000,
        rate: Math.round(i.price * 100), gst: p ? p.gst : +s.defaultGst, cost: p?.cost ?? null, disc: { type: 'pct', value: 0 } };
    });
    await store.transact('bills', map => {
      if (map.has(billId(o))) return [];
      const seq = nextSeq([...map.values()], s.seqFloor), no = invoiceNo(s.prefix, seq);
      const bill = { id: billId(o), seq, no, at: o.createdAt, by: 'Online store', status: 'active', method: 'UPI', cust, customerId, lines,
        discount: { type: 'pct', value: 0 }, charges: o.shipping > 0 ? [{ label: 'Delivery', amount: Math.round(o.shipping * 100) }] : [],
        notes: noteFor(o), inclusive: true, roundOff: false, interstate: false, tendered: 0, change: 0, returns: [], history: [], payments: [],
        web: { order: o.id, settled: paidStatus(o), output: false } };
      if (paidStatus(o)) bill.payments.push(onlinePayment(no, o, 1, computeBill(bill).total));
      return [bill];
    });
  }

  /* keep a bill in step with what happened to its order */
  async function follow(o, bill) {
    const cancel = o.status === 'cancelled' && bill.status !== 'cancelled';
    const settle = paidStatus(o) && !bill.web.settled && bill.status !== 'cancelled';
    if (!cancel && !settle) return false;
    await store.mutate('bills', bill.id, r => {
      const now = Date.now(), x = billSummary(r);
      if (cancel) {
        if (x.paid > 0) r.payments.push({ ...onlinePayment(r.no, o, r.payments.length + 1, -x.paid), ref: 'Order cancelled: send this refund' });
        r.status = 'cancelled';
        r.history.push({ at: now, by: 'Online store', action: 'Cancelled', note: o.reason || 'Order cancelled' });
      } else {
        if (x.balance > 0) r.payments.push(onlinePayment(r.no, o, r.payments.length + 1, x.balance));
        r.web.settled = true; r.notes = noteFor(o);
        r.history.push({ at: now, by: 'Online store', action: 'Payment verified', note: 'UTR ' + o.utr });
      }
    });
    return true;
  }

  async function output(bill, c) {
    // marked first, so a reload can never print the same bill twice
    await store.mutate('bills', bill.id, r => { r.web.output = true; });
    const b = store.data.bills.get(bill.id), paper = S().paper, html = invoiceHTML(b, paper);
    if (c.pdf) {
      try { await saveFile(`${b.no}-${b.web.order}.pdf`.replace(/[^\w.\- ]+/g, '-'), await htmlToPDF(html, paper)); }
      catch (e) { console.error(e); toast(`${b.no} is saved, but the PDF failed. Open it in Bill History.`, 'err'); }
    }
    if (c.print) await printHTML(html, paper);
  }

  async function run() {
    const c = cfg();
    if (!c.on) return status('Store orders: off');
    const orders = (await fetchOrders()).slice().sort((a, b) => a.createdAt - b.createdAt);
    let changed = false;
    for (const o of orders) {
      const bill = store.data.bills.get(billId(o));
      if (bill) { if (bill.web && await follow(o, bill)) changed = true; continue; }
      const wanted = c.when === 'placed' ? o.status !== 'cancelled' : paidStatus(o);
      if (wanted && o.createdAt >= c.since) { await createBill(o); changed = true; toast(`New online order ${o.id} billed`); }
    }
    if (changed) onRemoteChange();
    for (const bill of [...store.data.bills.values()].filter(b => b.web && !b.web.output && b.status !== 'cancelled').sort((a, b) => a.at - b.at)) await output(bill, c);
    status('Store orders: connected', 'ok');
  }

  let busyNow = false, again = false;
  async function sync() {
    const ready = !!(store && ui.user);
    chip.hidden = !ready;
    if (!ready) return;
    if (!cfg().since) save({ since: Date.now() });   // orders from before today are not printed on first use
    if (busyNow) { again = true; return; }
    busyNow = true;
    try {
      // one window at a time, so two open tabs cannot bill the same order twice
      if (navigator.locks) await navigator.locks.request('tb-web-bills', run); else await run();
    } catch (e) { console.warn(e); status(e.message, 'bad'); }
    busyNow = false;
    if (again) { again = false; sync(); }
  }

  ACTIONS['web-link'] = () => {
    const c = cfg();
    modal({
      title: 'Online store orders', ok: 'Save',
      body: `${problem ? `<p><b>${esc(problem)}.</b> <a href="./" target="_blank" rel="noopener">Open owner panel</a></p>` : ''}
        ${check('Make a bill for every new online order', 'on', c.on)}
        ${field('When to bill', 'when', c.when, { options: [['placed', 'As soon as the order is placed'], ['approved', 'Only after I approve the payment']] })}
        ${check('Print the bill automatically', 'print', c.print)}${check('Save a PDF copy to Downloads', 'pdf', c.pdf)}
        <p class="muted">Keep this page open on the shop computer. Bill History keeps every bill, and you can reprint from there.</p>`,
      onSubmit: f => {
        need('owner');
        save({ on: f.on.checked, when: f.when.value, print: f.print.checked, pdf: f.pdf.checked });
        sync();
      },
    });
  };

  let events;
  function listen() {
    if (events && events.readyState !== 2) return;
    events = new EventSource('api/events');
    events.onmessage = () => sync();
  }
  setInterval(() => { if (ui.user) listen(); sync(); }, 5000);
})();
