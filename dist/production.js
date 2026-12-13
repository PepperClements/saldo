const productionAccountId = 'production-costs';
const productionGroups = ['raw', 'supplies'];

function productionFields(accounts = data.accounts) {
  return '<fieldset class="full workflow-fields production-input"><legend>Costos de producción</legend>' +
    '<fieldset class="stock-picker"><legend>Materiales e insumos utilizados</legend>' +
    '<p class="stock-note">El costo de cada salida se calcula al costo inicial por unidad.</p>' + stockPickerFields + '</fieldset>' +
    '<div class="production-form-costs"><label>Costo adicional (COP, opcional)<input name="productionExtra" type="number" inputmode="decimal" min="0" max="9999999999" step="0.01" placeholder="Ej. mano de obra"></label>' +
    '<label class="payment-account" hidden>Cuenta del pago<select name="productionAccount"><option value="">Seleccionar</option>' +
    options(accounts.map(account => [account.id, account.name])) + '</select></label></div></fieldset>';
}

function setupProductionFields(form) {
  setupStockPicker(form.querySelector('.production-input .stock-picker'), productionGroups);
  const fields = form.elements;
  const paymentLabel = form.querySelector('.production-input .payment-account');
  function updatePayment() {
    const hasCost = fields.productionExtra.valueAsNumber > 0;
    paymentLabel.hidden = fields.productionAccount.disabled = !hasCost;
    fields.productionAccount.required = hasCost;
    if (!hasCost) fields.productionAccount.value = '';
  }
  fields.productionExtra.addEventListener('input', updatePayment);
  updatePayment();
}

function readProductionInput(form) {
  const fields = form.elements;
  return {
    lines: pickedStock(form.querySelector('.production-input')),
    extraCost: fields.productionExtra.value === '' ? 0 : Math.round(fields.productionExtra.valueAsNumber * 100),
    paymentAccount: fields.productionAccount.value
  };
}

function productionTransaction({ id, title, date, by, stock, extraCost, expenseId, orderId, receipt }) {
  const materialCost = stock.reduce((sum, entry) => sum + entry.cost, 0);
  return {
    id, title, date, by, type: 'produccion', from: productionAccountId, category: 'Producción',
    amount: materialCost + extraCost, orderId, receipt,
    production: { stock, materialCost, extraCost, expenseId }
  };
}

function postProduction(state, input) {
  if (!Number.isSafeInteger(input.extraCost) || input.extraCost < 0) throw new Error('Revisa el costo adicional.');
  if (!input.lines.length && !input.extraCost) throw new Error('Agrega un material, un insumo o un costo adicional.');
  if (input.extraCost > 0 && !state.accounts.some(account => account.id === input.paymentAccount)) {
    throw new Error('Selecciona una cuenta para registrar el pago.');
  }
  const id = newId();
  const result = input.lines.length ? deductStock(readInventory(state), input.lines, productionGroups, {
    productionId: id, orderId: input.orderId, date: input.date, note: 'Producción: ' + input.title
  }) : null;
  const expense = input.extraCost > 0 ? {
    id: newId(), productionId: id, orderId: input.orderId,
    type: 'gasto', category: 'Operación', from: input.paymentAccount, amount: input.extraCost,
    title: 'Fabricación: ' + input.title, date: input.date, by: input.by
  } : null;
  const tx = productionTransaction({ ...input, id, stock: result?.entries ?? [], expenseId: expense?.id });
  return {
    state: {
      ...state,
      ...(result ? { inventory: result.inventory } : {}),
      transactions: expense ? [...state.transactions, tx, expense] : [...state.transactions, tx]
    },
    tx
  };
}

function withLegacyProduction(state) {
  if (!state.orders?.length) return state;
  const oldTransactions = new Map(state.transactions.map(tx => [tx.id, tx]));
  const migrated = [];
  const orders = state.orders.map(order => {
    const progress = order.progress.map((entry, index) => {
      if (entry.productionId) return entry;
      const stock = entry.stock ?? [];
      const expense = oldTransactions.get(entry.expenseId);
      if (!stock.length && !expense) return entry;
      const id = 'production-' + order.id + '-' + index;
      migrated.push(productionTransaction({
        id, title: order.title, date: entry.date, by: entry.by, stock,
        extraCost: expense?.amount ?? 0, expenseId: expense?.id, orderId: order.id
      }));
      return { ...entry, productionId: id };
    });
    return { ...order, progress };
  });
  return migrated.length ? { ...state, transactions: [...state.transactions, ...migrated], orders } : state;
}

function productionTotals(movements) {
  return movements.reduce((totals, tx) => ({
    materials: totals.materials + tx.production.materialCost,
    other: totals.other + tx.production.extraCost,
    total: totals.total + tx.amount
  }), { materials: 0, other: 0, total: 0 });
}

function productionAccountCard() {
  const movements = data.transactions.filter(tx => tx.type === 'produccion');
  const totals = productionTotals(movements);
  return '<section class="panel account-card"><div class="label-main">' + icon('box', 'icon account-icon') +
    '<div><h2>Producción</h2><small>Cuenta de costos</small></div></div><p class="balance">' + cop(totals.total) +
    '</p><dl><div><dt>Materiales e insumos</dt><dd>' + cop(totals.materials) + '</dd></div><div><dt>Costos adicionales</dt><dd>' +
    cop(totals.other) + '</dd></div></dl><a class="btn" href="#cuentas/produccion">Ver cuenta de producción</a></section>';
}

function productionAccountPage() {
  const movements = ordered(data.transactions.filter(tx => tx.type === 'produccion'));
  const totals = productionTotals(movements);
  const rows = movements.map(tx => '<tr><td><button class="link link-button" data-action="production-detail" data-id="' + esc(tx.id) + '">' +
    esc(tx.title) + '</button></td><td>' + dateLabel(tx.date) + ' ' + tx.date.slice(0, 4) + '</td><td class="end">' +
    cop(tx.production.materialCost) + '</td><td class="end">' + cop(tx.production.extraCost) + '</td><td class="end"><strong>' + cop(tx.amount) + '</strong></td></tr>');
  main.innerHTML = pageHeader('Cuenta de producción', 'Costos acumulados de fabricación',
    '<div class="action-group"><a class="btn" href="#cuentas">Todas las cuentas</a><button class="btn primary" data-action="production-add">' + icon('add') + 'A producción</button></div>') +
    '<section class="metrics stock-metrics" aria-label="Costos de producción">' +
    metric('Costo acumulado', totals.total, 'Materiales, insumos y costos adicionales', 'box', 'feature') +
    metric('Materiales e insumos', totals.materials, 'Al costo inicial por unidad', 'gem') +
    metric('Costos adicionales', totals.other, 'Mano de obra y otros costos', 'tag') +
    '</section><section class="panel"><h2>Movimientos a producción</h2>' + (rows.length ?
      '<div class="table-wrap" tabindex="0" role="region" aria-label="Costos por movimiento"><table><thead><tr><th scope="col">Concepto</th>' +
      '<th scope="col">Fecha</th><th scope="col" class="end">Materiales e insumos</th><th scope="col" class="end">Costos adicionales</th>' +
      '<th scope="col" class="end">Total</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>' :
      '<p class="empty">Aún no hay costos de producción registrados.</p>') + '</section>';
}

function showProductionDetail(id) {
  const state = load();
  const tx = state.transactions.find(entry => entry.id === id && entry.type === 'produccion');
  if (!tx) return;
  const { stock, materialCost, extraCost, expenseId } = tx.production;
  const expense = state.transactions.find(entry => entry.id === expenseId);
  const order = tx.orderId ? '<p><a class="link" href="#produccion/' + esc(tx.orderId) + '" data-action="close">Ver pedido</a></p>' : '';
  if (editor.open) editor.close();
  dialog('Detalle de producción', '<div class="full"><p class="sub">' + esc(tx.title) + '</p>' +
    (stock.length ? '<ul class="workflow-list">' + stock.map(entry => '<li><span>' + esc(entry.name) + ' · ' +
      inventoryQuantity(entry.quantity, entry.unit) + '</span><strong>' + cop(entry.cost) + '</strong></li>').join('') + '</ul>' : '') +
    '<dl class="production-detail"><div><dt>Materiales e insumos</dt><dd>' + cop(materialCost) +
    '</dd></div><div><dt>Costos adicionales</dt><dd>' + cop(extraCost) + '</dd></div><div><dt>Total a producción</dt><dd><strong>' +
    cop(tx.amount) + '</strong></dd></div></dl>' + (expense ? '<p class="sub">Pago registrado en ' + esc(accountName(expense.from)) + '</p>' : '') +
    order + '</div>', 'production-details', null);
}

function withStockRequests(state) {
  const standalone = state.transactions.filter(tx => tx.type === 'produccion' && !tx.orderId);
  if (!standalone.length) return state;
  const links = new Map();
  const orders = standalone.map(tx => {
    const id = 'stock-' + tx.id;
    links.set(tx.id, id);
    if (tx.production.expenseId) links.set(tx.production.expenseId, id);
    return { id, destination: 'stock', title: tx.title, date: tx.date, phase: 'received',
      progress: [{ date: tx.date, by: tx.by, productionId: tx.id }] };
  });
  return { ...state, orders: [...(state.orders ?? []), ...orders],
    transactions: state.transactions.map(tx => links.has(tx.id) ? { ...tx, orderId: links.get(tx.id) } : tx) };
}

function receiveProduction(state, order, input) {
  const inventory = readInventory(state);
  const item = inventory.find(entry => entry.id === input.outputItem && entry.group === 'finished');
  if (!item) throw new Error('Selecciona el producto terminado que ingresa al inventario.');
  const units = input.outputUnits;
  if (!Number.isSafeInteger(units) || units <= 0 || item.quantity / 1000 + units > maxStock) {
    throw new Error('Revisa la cantidad de unidades terminadas.');
  }
  const cost = productionTotals(state.transactions.filter(tx => tx.type === 'produccion' && tx.orderId === order.id)).total;
  const amount = units * 1000;
  const quantity = item.quantity + amount;
  const bookValue = inventoryCost(item) + cost;
  const unitCost = Math.round(bookValue / (quantity / 1000));
  const receipt = { itemId: item.id, name: item.name, units, cost, date: input.date };
  const move = { kind: 'in', amount, cost, orderId: order.id, date: input.date, note: 'Producción: ' + order.title };
  return { ...state, inventory: inventory.map(entry => entry.id === item.id
    ? { ...entry, quantity, cost: unitCost, bookValue, moves: [...entry.moves, move] } : entry),
    orders: state.orders.map(entry => entry.id === order.id ? { ...entry, output: receipt } : entry) };
}
