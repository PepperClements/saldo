const icons = {
  brand:'<path d="M4 17h3l4-9 4 6 5-9M4 21h16"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  list:'<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  wallet:'<path d="M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a1 1 0 0 1 1 1v7a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7m13 8h1"/>',
  building:'<path d="M4 21h16M6 21V7l6-4 6 4v14M10 9h4m-4 4h4m-3 8v-4h2v4"/>',
  add:'<path d="M12 5v14M5 12h14"/>',
  ingreso:'<path d="m4 16 6-6 4 4 6-7m-5 0h5v5"/>',
  gasto:'<path d="m4 8 6 6 4-4 6 7m-5 0h5v-5"/>',
  transferencia:'<path d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-6 8h4"/>',
  bank:'<path d="m3 9 9-6 9 6H3Zm2 11h14M7 10v7m5-7v7m5-7v7"/>',
  cash:'<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  phone:'<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M11 17h2"/>',
  download:'<path d="M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  box:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5M12 12v9"/>',
  gem:'<path d="m3 9 4-5h10l4 5-9 11L3 9Zm0 0h18M9 9l3 11 3-11"/>',
  tag:'<path d="M4 4h8l8 8-8 8-8-8V4Zm4 4h.01"/>',
  order:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6m-6 4h6m-6 4h4"/>'
};

const main = document.querySelector('#main');
const editor = document.querySelector('#editor');
const notice = document.querySelector('#notice');
const money = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });
const longMonth = new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const shortMonth = new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const bogota = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });
let today = bogota.format(new Date());
let currentMonth = today.slice(0, 7);
const storeKey = 'saldo-demo-v1';
const categories = ['Ventas', 'Servicios', 'Materiales', 'Arriendo', 'Transporte', 'Operación', 'Otros'];
let people = ['Camila','Daniel','Laura'];
const cloudMode = ['https:', 'http:'].includes(location.protocol);
const types = { ingreso: 'Ingreso', gasto: 'Gasto', transferencia: 'Transferencia', produccion: 'A producción' };
const filters = { search: '', type: '', account: '', month: '' };
let noticeTimer;

function icon(name, className = 'icon') {
  return '<i class="' + className + '" aria-hidden="true">' + vector(name) + '</i>';
}
function vector(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
}
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
}
function cop(cents) {
  return '$' + money.format(cents / 100);
}
function monthDate(offset, day = 1) {
  const [year, month] = currentMonth.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, day)).toISOString().slice(0, 10);
}
function dateLabel(date) {
  return shortDate.format(new Date(date));
}
function addDays(days) {
  const date = new Date(today);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function seed() {
  const accounts = [
    { id:'bank', name:'Banco principal', kind:'Cuenta bancaria', opening:195000000 },
    { id:'cash', name:'Caja menor', kind:'Efectivo', opening:26000000 },
    { id:'phone', name:'Billetera digital', kind:'Billetera digital', opening:30500000 }
  ];
  const transactions = [];
  const income = [1900000, 2400000, 1900000, 2700000, 2250000, 2860000];
  const spend = [1450000, 1700000, 1560000, 1980000, 1750000, 1725000];
  for (let index = 0; index < income.length; index++) {
    const offset = index - 5;
    const day = offset ? 12 : Math.min(12, Number(today.slice(-2)));
    transactions.push(
      { id:'sale-'+index, type:'ingreso', title:'Ventas del taller', category:'Ventas', from:'bank', amount:(income[index] - 720000) * 100, date:monthDate(offset, day), by:'Camila' },
      { id:'rent-'+index, type:'gasto', title:'Arriendo del local', category:'Arriendo', from:'bank', amount:(spend[index] - 325000) * 100, date:monthDate(offset, Math.max(1, day - 2)), by:'Daniel' }
    );
    if (offset) transactions.push(
      { id:'work-'+index, type:'ingreso', title:'Servicios del taller', category:'Servicios', from:'bank', amount:72000000, date:monthDate(offset, 18), by:'Camila' },
      { id:'stock-'+index, type:'gasto', title:'Compra de insumos', category:'Materiales', from:'bank', amount:32500000, date:monthDate(offset, 20), by:'Laura' }
    );
  }
  transactions.push(
    { id:'tr-1', type:'transferencia', title:'Recarga de caja menor', category:'', from:'bank', to:'cash', amount:25000000, date:today, by:'Daniel' },
    { id:'ex-1', type:'gasto', title:'Compra de insumos', category:'Materiales', from:'cash', amount:32500000, date:today, by:'Laura' },
    { id:'in-1', type:'ingreso', title:'Pago de cliente', category:'Servicios', from:'phone', amount:72000000, date:today, by:'Camila' }
  );
  return { accounts, transactions, bills:[
    { id:'internet', title:'Internet del taller', due:addDays(4), amount:9800000 },
    { id:'supplies', title:'Pago a proveedor', due:addDays(9), amount:46000000 }
  ] };
}
function load() {
  if (cloudMode) {
    if (!data) throw new Error('Inicia sesión para acceder al negocio.');
    return structuredClone(data);
  }
  try {
    const value = JSON.parse(localStorage.getItem(storeKey));
    if (value?.accounts && value?.transactions && value?.bills) return withStockRequests(withLegacyProduction(value));
  } catch { throw new Error('No se pudo leer el registro guardado.'); }
  if (localStorage.getItem(storeKey) !== null) throw new Error('Formato de registro no reconocido.');
  return seed();
}
let sharedCommit = async () => { throw new Error('Inicia sesión.'); };
let data;
try {
  data = cloudMode ? null : load();
} catch (error) {
  main.textContent = error.message + ' Los datos guardados se conservan. Revisa el almacenamiento del navegador.';
  throw error;
}
function commitData(change, form) {
  if (cloudMode) return sharedCommit(change, form);
  function commit() {
    if (!editor.open || !form.isConnected) return false;
    const current = load();
    const next = flagReconciliations(current, change(current));
    try {
      localStorage.setItem(storeKey, JSON.stringify(next));
    } catch {
      throw new Error('No se pudo guardar. Verifica el espacio disponible en el navegador.');
    }
    data = next;
    return true;
  }
  const locks = globalThis.navigator?.locks;
  return locks ? locks.request(storeKey, commit) : commit();
}
function accountName(id) {
  if (id === productionAccountId) return 'Producción';
  return data.accounts.find(account => account.id === id)?.name ?? '';
}
function balance(account, transactions = data.transactions, cutoff = today) {
  return transactions.reduce((total, tx) => {
    if (tx.date > cutoff || tx.type === 'produccion') return total;
    if (tx.type === 'transferencia' && tx.to === account.id) total += tx.amount;
    if (tx.from === account.id) total += tx.type === 'ingreso' ? tx.amount : -tx.amount;
    return total;
  }, account.opening);
}
function monthly(month) {
  return data.transactions.reduce((sum, tx) => {
    if (tx.date.startsWith(month) && tx.date <= today && (tx.type === 'ingreso' || tx.type === 'gasto')) sum[tx.type] += tx.amount;
    return sum;
  }, { ingreso: 0, gasto: 0 });
}
function ordered(txs) {
  return [...txs].reverse().sort((a,b) => b.date.localeCompare(a.date));
}
function pageHeader(title, subtitle, actions = '') {
  return '<div class="page-head"><div><h1>' + title + '</h1><p class="sub">' + subtitle + '</p></div>' + actions + '</div>';
}
const addButton = '<button class="btn primary" data-action="add">' + icon('add') + 'Nuevo movimiento</button>';
function metric(label, amount, context, symbol, className = '') {
  return '<article class="metric ' + className + '"><div class="metric-head">' + label + icon(symbol) + '</div><strong>' + cop(amount) + '</strong><small>' + context + '</small></article>';
}
function chart() {
  const series = Array.from({ length:6 }, (_, index) => {
    const date = monthDate(index - 5);
    return { name:shortMonth.format(new Date(date)).replace('.', ''), ...monthly(date.slice(0,7)) };
  });
  const ceiling = Math.max(100000000, Math.ceil(Math.max(...series.flatMap(m => [m.ingreso,m.gasto])) / 100000000) * 100000000);
  const axis = [1,.75,.5,.25,0].map(step => '<span>' + (step ? '$' + money.format(ceiling * step / 100000000) + ' M' : '$0') + '</span>').join('');
  const bars = series.map((item,index) => {
    const label = item.name + ', ingresos ' + cop(item.ingreso) + ', gastos ' + cop(item.gasto);
    return '<div class="chart-month' + (index === 5 ? ' current' : '') + '" role="img" aria-label="' + label + '" title="' + label + '"><div class="bars"><span class="bar" style="height:' + (100 * item.ingreso / ceiling) + '%"></span><span class="bar out" style="height:' + (100 * item.gasto / ceiling) + '%"></span></div><span>' + item.name + '</span></div>';
  }).join('');
  return '<div class="chart"><div class="axis" aria-hidden="true">' + axis + '</div><div class="plot">' + bars + '</div></div>';
}
function accountRows() {
  return data.accounts.map(account => '<li>' + icon(account.id, 'icon account-icon') + '<strong>' + account.name + '</strong><span class="amount">' + cop(balance(account)) + '</span></li>').join('');
}
function bills() {
  const pending = data.bills.filter(bill => !bill.paid);
  const rows = pending.map(bill => '<li>' + icon('calendar','icon txicon') + '<span class="bill-label"><strong>' + bill.title + '</strong><small>Vence el ' + dateLabel(bill.due) + '</small></span><span class="amount">' + cop(bill.amount) + '</span><button class="btn bill-action" data-action="pay" data-id="' + bill.id + '" aria-label="Registrar pago de ' + bill.title + '">Registrar</button></li>');
  return '<section class="panel bills"><div class="panel-head"><h2>Próximos pagos</h2></div>' + (rows.length ? '<ul class="bills-list">' + rows.join('') + '</ul>' : '<p class="empty">No hay pagos pendientes.</p>') + '</section>';
}
function table(txs, full = false) {
  if (!txs.length) return '<p class="empty">No se encontraron movimientos.</p>';
  const rows = txs.map(tx => {
    const amount = (tx.type === 'ingreso' ? '+' : tx.type === 'gasto' ? '−' : '') + cop(tx.amount);
    const tone = tx.type === 'ingreso' ? 'positive' : tx.type === 'gasto' ? 'negative' : '';
    const account = accountName(tx.from) + (tx.to ? ' → ' + accountName(tx.to) : '');
    const receipt = full && tx.receipt ? '<button class="btn bill-action" data-action="receipt" data-id="' + esc(tx.id) + '">Descargar</button>' : '';
    return '<tr><td><div class="label-main">' + icon(tx.type === 'produccion' ? 'box' : tx.type,'icon txicon '+tx.type) + '<span>' + esc(tx.title) + '<small>' + esc(tx.category || types[tx.type]) + '</small>' + transactionStockLink(tx) + (full ? '<small><button class="link link-button" data-action="correct" data-id="' + esc(tx.id) + '">Corregir</button></small>' : '') + '</span></div></td><td>' + dateLabel(tx.date) + (full ? ' ' + tx.date.slice(0,4) : '') + '</td><td>' + esc(account) + '</td>' + (full ? '<td>' + esc(tx.by) + '</td><td>' + (receipt || '—') + '</td>' : '') + '<td class="end ' + tone + '"><strong>' + amount + '</strong></td></tr>';
  }).join('');
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de movimientos"><table><thead><tr><th scope="col">Concepto</th><th scope="col">Fecha</th><th scope="col">Cuenta</th>' + (full ? '<th scope="col">Registró</th><th scope="col">Soporte</th>' : '') + '<th scope="col" class="end">Monto</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
}
function summary() {
  const cash = data.accounts.reduce((sum, a) => sum + balance(a), 0);
  const pending = data.bills.filter(b => !b.paid).reduce((sum,b) => sum + b.amount, 0);
  const month = monthly(currentMonth);
  main.innerHTML = pageHeader('Resumen de caja', 'Control de caja en COP · ' + longMonth.format(new Date(today)), addButton) +
    '<section class="metrics" aria-label="Indicadores de caja">' +
    metric('Saldo registrado',cash,'Todas las cuentas','wallet','feature') + metric('Ingresos del mes',month.ingreso,'Entradas de dinero','ingreso') +
    metric('Gastos del mes',month.gasto,'Salidas de dinero','gasto','exp') + metric('Disponible estimado',cash-pending,'Después de pagos pendientes','calendar') +
    '</section><div class="layout"><section class="panel"><div class="panel-head"><h2>Flujo de caja</h2><div class="legend"><span><i></i>Ingresos</span><span><i></i>Gastos</span></div></div>' + chart() +
    '</section><section class="panel"><div class="panel-head"><h2>Saldos por cuenta</h2><a class="link" href="#cuentas">Ver cuentas</a></div><ul class="account-list">' + accountRows() +
    '</ul></section></div><div class="layout"><section class="panel"><div class="panel-head"><h2>Movimientos recientes</h2><a class="link" href="#movimientos">Ver todos</a></div>' + table(ordered(data.transactions.filter(tx => tx.type !== 'produccion')).slice(0,4)) + '</section>' + bills() + '</div>';
}
function options(items) {
  return items.map(([value,label]) => '<option value="' + esc(value) + '">' + esc(label) + '</option>').join('');
}
function accountOptions() {
  return options(data.accounts.map(account => [account.id,account.name]));
}
function filtered() {
  const search = filters.search.trim().toLocaleLowerCase('es-CO');
  return ordered(data.transactions.filter(tx =>
    (!filters.type || tx.type === filters.type) &&
    (!filters.account || tx.from === filters.account || tx.to === filters.account) &&
    (!filters.month || tx.date.startsWith(filters.month)) &&
    (!search || [tx.title,tx.category,tx.by,accountName(tx.from),accountName(tx.to)].some(field => field.toLocaleLowerCase('es-CO').includes(search)))));
}
function refreshHistory() {
  const matches = filtered();
  document.querySelector('#results').innerHTML = table(matches,true);
  document.querySelector('#count').textContent = matches.length + (matches.length === 1 ? ' movimiento' : ' movimientos');
}
function historyPage() {
  main.innerHTML = pageHeader('Movimientos','Consulta las entradas, salidas y transferencias.', '<div class="action-group"><button class="btn" data-action="csv">' + icon('download') + 'Exportar CSV</button>' + addButton + '</div>') +
    '<section class="panel"><div class="filters"><input type="search" name="search" aria-label="Buscar movimientos" placeholder="Buscar concepto, categoría o persona"><select name="type" aria-label="Tipo de movimiento"><option value="">Todos los tipos</option>' + options(Object.entries(types)) +
    '</select><select name="account" aria-label="Filtrar por cuenta"><option value="">Todas las cuentas</option>' + accountOptions() + options([[productionAccountId, 'Producción']]) +
    '</select><input type="month" name="month" aria-label="Filtrar por mes"></div><p id="count" class="sub" role="status"></p><div id="results"></div></section>';
  main.querySelectorAll('.filters [name]').forEach(field => { field.value = filters[field.name]; });
  refreshHistory();
}
function accountsPage() {
  if (location.hash === '#cuentas/produccion') {
    productionAccountPage();
    return;
  }
  main.innerHTML = pageHeader('Cuentas','Compara los saldos registrados con el extracto o el efectivo contado.',addButton) +
    '<div class="account-grid">' + data.accounts.map(account => {
      const check = account.check;
      return '<section class="panel account-card"><div class="label-main">' + icon(account.id,'icon account-icon') + '<div><h2>' + account.name + '</h2><small>' + account.kind + '</small></div></div><p class="balance">' + cop(balance(account)) +
        '</p><dl><div><dt>Saldo inicial</dt><dd>' + cop(account.opening) + '</dd></div><div><dt>Última comparación</dt><dd>' + (check ? dateLabel(check.date) + (check.review ? ' · Revisar' : '') : 'Pendiente') +
        '</dd></div>' + (check ? '<div><dt>Saldo observado</dt><dd>' + cop(check.observed) + '</dd></div><div><dt>Diferencia al comparar</dt><dd>' + cop(check.observed-check.recorded) + '</dd></div>' : '') +
        '</dl><button class="btn" data-action="check" data-id="' + account.id + '">Conciliar cuenta</button></section>';
    }).join('') + productionAccountCard() + '</div>';
}
function render() {
  if (cloudMode && !data) return;
  const [route] = location.hash.slice(1).split('/');
  const pages = new Map([['resumen', summary], ['movimientos', historyPage], ['cuentas', accountsPage], ['inventario', inventoryPage], ['produccion', ordersPage]]);
  const page = route === 'pedidos' ? 'produccion' : pages.has(route) ? route : 'resumen';
  document.querySelectorAll('[data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  pages.get(page)();
}
function dialog(title, fields, id, submitText = 'Guardar') {
  editor.innerHTML = '<div class="dialog-head"><h2 id="dialog-title">' + title + '</h2><button class="btn" type="button" data-action="close" aria-label="Cerrar">' + icon('close') + '</button></div>' +
    '<form id="' + id + '"><div class="form-grid">' + fields + '</div><p class="error" role="alert"></p>' +
    (submitText === null ? '' : '<div class="form-actions"><button class="btn" type="button" data-action="close">Cancelar</button><button class="btn primary">' + submitText + '</button></div>') + '</form>';
  editor.showModal();
  return editor.querySelector('form');
}
function showMovement(bill, initialType) {
  const form = dialog(bill ? 'Registrar pago' : 'Nuevo movimiento',
    (bill ? '<input type="hidden" name="type" value="gasto">' : '<label>Tipo<select name="type">' + options(Object.entries(types)) + '</select></label>') +
    '<label>Fecha<input type="date" name="date" value="' + today + '" max="' + today + '" required></label>' +
    '<label class="full">Concepto<input name="title" maxlength="90" value="' + esc(bill?.title) + '" required></label>' +
    '<label id="cash-amount">Monto en COP<input name="amount" type="number" inputmode="decimal" min="0.01" max="9999999999" step="0.01" value="' + (bill ? bill.amount/100 : '') + '" required></label>' +
    '<label id="cash-account">Cuenta<select name="from">' + accountOptions() + '</select></label>' +
    '<label id="destination" hidden>Cuenta destino<select name="to">' + accountOptions() + '</select></label>' +
    '<label id="category">Categoría<select name="category">' + options(categories.map(item => [item,item])) + '</select></label>' +
    '<label>Registrado por<select name="by">' + options(people.map(item => [item,item])) + '</select></label>' +
    (bill ? '' : saleFields + productionFields()) + '<label class="full">Soporte opcional (PDF o imagen, máx. 1 MB)<input type="file" name="receipt" accept="application/pdf,image/jpeg,image/png,image/webp"></label>',
    'movement-form', bill ? 'Guardar pago' : 'Guardar movimiento');
  const fields = form.elements;
  if (bill) { fields.category.value = 'Operación'; fields.amount.readOnly = true; }
  fields.to.selectedIndex = 1;
  if (initialType) fields.type.value = initialType;
  function updateType() {
    const transfer = fields.type.value === 'transferencia';
    const production = fields.type.value === 'produccion';
    form.querySelector('#destination').hidden = !transfer;
    form.querySelector('#category').hidden = transfer || production;
    form.querySelector('#cash-amount').hidden = fields.amount.disabled = production;
    form.querySelector('#cash-account').hidden = fields.from.disabled = production;
    const productionSection = form.querySelector('.production-input');
    if (productionSection) productionSection.hidden = productionSection.disabled = !production;
  }
  fields.type.addEventListener('change', () => {
    fields.category.value = fields.type.value === 'ingreso' ? 'Ventas' : 'Operación';
    updateType();
  });
  updateType();
  if (!bill) {
    setupSaleFields(form);
    setupProductionFields(form);
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = form.querySelector('.error');
    const title = fields.title.value.trim();
    const type = fields.type.value;
    const from = fields.from.value;
    const to = type === 'transferencia' ? fields.to.value : undefined;
    const file = fields.receipt.files[0];
    if (!title) { error.textContent = 'Escribe un concepto.'; return; }
    if (to === from) { error.textContent = 'Elige una cuenta de destino distinta.'; return; }
    if (file && (file.size > 1024 * 1024 || !['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type))) {
      error.textContent = 'Selecciona un PDF o una imagen de hasta 1 MB.';
      return;
    }
    const button = form.querySelector('.form-actions .primary');
    if (button.disabled) return;
    const date = fields.date.value;
    const by = fields.by.value;
    const category = to ? '' : fields.category.value;
    const saleMode = type === 'ingreso' && category === 'Ventas' ? fields.saleMode?.value : 'none';
    const production = type === 'produccion' ? readProductionInput(form) : null;
    const amount = production ? 0 : Math.round(fields.amount.valueAsNumber * 100);
    button.disabled = true;
    try {
      const receipt = file ? await readReceipt(file) : null;
      if (!editor.open || !form.isConnected) return;
      const saved = await commitData(state => {
        if (production) return withStockRequests(postProduction(state, { ...production, title, date, by, receipt }).state);
        if (bill && state.bills.find(item => item.id === bill.id)?.paid) throw new Error('Este pago ya fue registrado.');
        if (bill && amount !== bill.amount) throw new Error('Revisa el monto del pago pendiente.');
        const tx = { id: newId(), title, type, from, to, category, amount, date, by, receipt, billId: bill?.id };
        const next = { ...state, transactions:[...state.transactions,tx], bills:state.bills.map(item => item.id === bill?.id ? {...item,paid:true} : item) };
        return applySale(next, tx, saleMode, form);
      }, form);
      if (!saved) return;
      editor.close();
      render();
      showNotice(type === 'produccion' ? 'Pedido para inventario creado en Producción.' :
        bill ? 'Pago registrado.' : saleNotice(saleMode));
      focusHeading();
    } catch (failure) {
      error.textContent = failure.message || 'No se pudo leer el soporte.';
    } finally {
      button.disabled = false;
    }
  });
}
function readReceipt(file) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name:file.name, url:reader.result });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function showNotice(message) {
  notice.hidden = false;
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 3200);
}
function focusHeading() {
  const heading = main.querySelector('h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({preventScroll:true});
}
function download(url, name) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}
function exportCsv() {
  const rows = [['Fecha','Tipo','Concepto','Categoría','Cuenta','Cuenta destino','Monto COP','Registrado por']];
  for (const tx of filtered()) rows.push([tx.date,types[tx.type],tx.title,tx.category,accountName(tx.from),accountName(tx.to),tx.amount/100,tx.by]);
  const cell = value => {
    const field = String(value);
    return '"' + (/^\s*[=+@-]/.test(field) && typeof value === 'string' ? "'" : '') + field.replaceAll('"','""') + '"';
  };
  const csv = rows.map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], { type:'text/csv;charset=utf-8' }));
  download(url, 'saldo-movimientos.csv');
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.querySelectorAll('[data-icon]').forEach(el => { el.innerHTML = vector(el.dataset.icon); });
function refreshBusinessDate() {
  const date = bogota.format(new Date());
  if (today === date) return;
  today = date;
  currentMonth = date.slice(0, 7);
  if (!editor.open) render();
}
window.addEventListener('focus', refreshBusinessDate);
document.addEventListener('click', event => {
  refreshBusinessDate();
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'add') showMovement();
  if (action === 'production-add') showMovement(null, 'produccion');
  if (action === 'production-detail') showProductionDetail(id);
  if (action === 'pay') showMovement(data.bills.find(bill => bill.id === id));
  if (action === 'correct') showCorrection(id);
  if (action === 'check') showCheck(data.accounts.find(account => account.id === id));
  if (action === 'close') editor.close();
  if (action === 'csv') exportCsv();
  if (action === 'stock-add') showInventoryItem();
  if (action === 'recipe') showRecipe(id);
  if (action === 'stock-edit') showInventoryItem(id);
  if (action === 'stock-move') showStockMovement(id);
  if (action === 'stock-view') setInventoryView(id);
  if (action === 'sale-stock') showSaleStock(id);
  if (action === 'order-progress') showOrderProgress(id);
  if (action === 'receipt') {
    const receipt = data.transactions.find(tx => tx.id === id)?.receipt;
    if (receipt) download(receipt.url,receipt.name);
  }
});
function updateFilter(event) {
  if (event.target.closest('.inventory-filters')) {
    updateInventoryFilter(event.target);
    return;
  }
  if (!event.target.closest('.filters')) return;
  filters[event.target.name] = event.target.value;
  refreshHistory();
}
main.addEventListener('input', event => { if (event.target.type === 'search') updateFilter(event); });
main.addEventListener('change', event => { if (event.target.type !== 'search') updateFilter(event); });
window.addEventListener('hashchange', () => { render(); focusHeading(); window.scrollTo(0,0); });
window.addEventListener('storage', event => {
  if (cloudMode) return;
  if (editor.open) return;
  if (event.key === storeKey) {
    data = load();
    render();
  }
  if (event.key === inventoryKey && location.hash === '#inventario') render();
});
if (cloudMode) {
  import('./firebase-client.js').then(module => module.connectSaldo({
    ready: (state, user) => {
      data = withStockRequests(withLegacyProduction(state));
      people = [user.email];
      document.documentElement.classList.remove('auth-pending');
      if (!editor.open) render();
    },
    lock: () => {
      document.documentElement.classList.add('auth-pending');
      if (editor.open) editor.close();
      editor.replaceChildren();
      main.replaceChildren();
      data = null;
      people = [];
    },
    transform: (current, change) => flagReconciliations(current, change(current)),
    initialize: () => ({
      accounts: seed().accounts.map(account => ({ ...account, opening: 0 })),
      transactions: [], bills: [], inventory: [], orders: []
    }),
    registerWriter: writer => { sharedCommit = writer; }
  })).catch(() => {
    document.getElementById('auth-status').textContent = 'No se pudo conectar con Firebase. Verifica la configuración y recarga.';
  });
} else {
  render();
}
