const stockPickerFields = '<div class="stock-line-list"></div><button type="button" class="btn add-stock-line">Agregar artículo</button>';
const saleFields = '<fieldset class="full workflow-fields" id="sale-options" hidden disabled><legend>Venta</legend>' +
  '<label>Inventario o fabricación<select name="saleMode"><option value="none">Solo registrar el ingreso</option>' +
  '<option value="stock">Entregar productos en stock</option><option value="order">Crear pedido de fabricación</option></select></label>' +
  '<fieldset class="stock-picker" hidden disabled><legend>Artículos a descontar</legend>' +
  '<p class="stock-note">Agrega el producto y los insumos que entregas, como una caja.</p>' + stockPickerFields + '</fieldset>' +
  '<fieldset id="model-fields" hidden disabled><legend>Presupuesto del encargo</legend><label>Modelo y talla de referencia<select name="model"></select></label><label>Unidades por fabricar<input name="modelCount" type="number" min="1" max="100000" value="1" step="1" required></label></fieldset>' +
  '<output id="sale-margin" aria-live="polite" hidden></output><label id="sale-order-details" hidden>Detalles del pedido (opcional)<input name="orderDetails" maxlength="180" placeholder="Ej. anillo en plata, talla 7"></label></fieldset>';

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random();
}

function setupSaleFields(form) {
  const section = form.querySelector('#sale-options');
  const picker = section.querySelector('.stock-picker');
  const details = section.querySelector('#sale-order-details');
  const fields = form.elements;
  const models = section.querySelector('#model-fields');
  fields.model.innerHTML = '<option value="">Sin referencia de inventario</option>' + options(readInventory().filter(item => item.group === 'finished').map(item => [item.id, productLabel(item)]));
  const addLine = setupStockPicker(picker, ['finished', 'supplies']);
  function update() {
    const sale = fields.type.value === 'ingreso' && fields.category.value === 'Ventas';
    section.hidden = section.disabled = !sale;
    const usesStock = sale && fields.saleMode.value === 'stock';
    picker.hidden = picker.disabled = !usesStock;
    details.hidden = !sale || fields.saleMode.value !== 'order';
    models.hidden = models.disabled = details.hidden;
    if (usesStock && !picker.querySelector('.stock-line')) addLine(false);
    updateSaleMargin(form);
  }
  form.addEventListener('input', () => updateSaleMargin(form));
  form.addEventListener('change', () => updateSaleMargin(form));
  fields.type.addEventListener('change', update);
  fields.category.addEventListener('change', update);
  fields.saleMode.addEventListener('change', update);
  update();
}

function setupStockPicker(picker, groups) {
  const list = picker.querySelector('.stock-line-list');
  const catalog = readInventory().filter(item => groups.includes(item.group));
  const byId = new Map(catalog.map(item => [item.id, item]));
  const choices = groups.map(group => {
    const items = catalog.filter(item => item.group === group);
    return items.length ? '<optgroup label="' + inventoryGroups[group].label + '">' + options(items.map(item =>
      [item.id, item.name + (item.reference ? ' · ' + item.reference : '') + ' (' + inventoryQuantity(item.quantity, item.unit) + ')'])) + '</optgroup>' : '';
  }).join('');
  const add = picker.querySelector('.add-stock-line');
  add.addEventListener('click', () => addLine(true));
  if (!catalog.length) {
    add.disabled = true;
    list.innerHTML = '<p class="stock-note">Crea un artículo en Inventario para registrar su salida.</p>';
  }

  function addLine(focus) {
    if (!catalog.length) return;
    const row = document.createElement('div');
    row.className = 'stock-line';
    row.innerHTML = '<label>Artículo<select class="picked-item" required><option value="">Seleccionar</option>' + choices + '</select></label>' +
      '<label><span>Cantidad</span><input class="picked-quantity" type="number" inputmode="decimal" min="1" step="1" value="1" required disabled></label>' +
      '<button type="button" class="btn remove-stock-line" aria-label="Quitar artículo">' + icon('close') + '</button>';
    list.append(row);
    const select = row.querySelector('select');
    const amount = row.querySelector('input');
    select.addEventListener('change', () => {
      const item = byId.get(select.value);
      amount.disabled = !item;
      row.querySelector('label span').textContent = item ? 'Cantidad (' + item.unit + ')' : 'Cantidad';
      amount.min = amount.step = item?.unit === 'ud' ? '1' : '0.001';
      amount.inputMode = item?.unit === 'ud' ? 'numeric' : 'decimal';
    });
    row.querySelector('.remove-stock-line').addEventListener('click', () => {
      row.remove();
      picker.dispatchEvent(new Event('change', { bubbles: true }));
      add.focus();
    });
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    if (focus) select.focus();
  }
  return addLine;
}

function pickedStock(form) {
  return Array.from(form.querySelectorAll('.stock-line'), line => ({
    itemId: line.querySelector('.picked-item').value,
    quantity: Math.round(line.querySelector('.picked-quantity').valueAsNumber * 1000)
  }));
}

function deductStock(items, lines, groups, movement, requireFinished = false) {
  const byId = new Map(items.map(item => [item.id, item]));
  const quantities = new Map();
  for (const line of lines) {
    const item = byId.get(line.itemId);
    if (!item || !groups.includes(item.group)) throw new Error('Selecciona un artículo de inventario válido.');
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0 || (item.unit === 'ud' && line.quantity % 1000 !== 0)) {
      throw new Error('Revisa la cantidad de ' + item.name + '.');
    }
    const total = (quantities.get(item.id) || 0) + line.quantity;
    if (total > item.quantity) throw new Error('Solo quedan ' + inventoryQuantity(item.quantity, item.unit) + ' de ' + item.name + '.');
    quantities.set(item.id, total);
  }
  if (requireFinished && !Array.from(quantities.keys()).some(id => byId.get(id).group === 'finished')) {
    throw new Error('Selecciona al menos un producto terminado para esta venta.');
  }
  const entries = [];
  const inventory = items.map(item => {
    if (!quantities.has(item.id)) return item;
    const amount = quantities.get(item.id);
    entries.push({ itemId: item.id, name: item.name, unit: item.unit, quantity: amount, cost: withdrawalCost(item, amount) });
    return { ...item, quantity: item.quantity - amount, bookValue: inventoryCost(item) - withdrawalCost(item, amount), moves: [...item.moves, { ...movement, kind: 'out', amount }] };
  });
  return { inventory, entries };
}

function applySale(state, tx, mode, form) {
  if (mode === 'stock') {
    const result = deductStock(readInventory(state), pickedStock(form.querySelector('#sale-options')), ['finished', 'supplies'],
      { txId: tx.id, date: tx.date, note: 'Venta: ' + tx.title }, true);
    tx.stockOut = saleCosts(result.entries, readInventory(state)).map((line, index) => ({ ...line, bookCost: result.entries[index].cost }));
    return { ...state, inventory: result.inventory };
  }
  if (mode === 'order') {
    const order = {
      id: newId(), saleId: tx.id, title: tx.title, date: tx.date,
      quote: quotedProduct(form, readInventory(state)), phase: 'received',
      details: form.elements.orderDetails.value.trim(), progress: []
    };
    tx.orderId = order.id;
    return { ...state, orders: [...(state.orders ?? []), order] };
  }
  return state;
}

function saleNotice(mode) {
  if (mode === 'stock') return 'Venta e inventario actualizados.';
  if (mode === 'order') return 'Venta guardada. El pedido está en Producción.';
  return 'Movimiento guardado.';
}

function transactionStockLink(tx) {
  if (tx.type === 'produccion' || tx.productionId) {
    const id = tx.productionId ?? tx.id;
    return '<small><button class="link link-button" data-action="production-detail" data-id="' + esc(id) + '">Ver costos de producción</button></small>';
  }
  if (tx.orderId) return '<small><a class="link" href="#produccion/' + esc(tx.orderId) + '">Ver pedido</a></small>';
  if (tx.stockOut?.length) {
    return '<small><button class="link link-button" data-action="sale-stock" data-id="' + esc(tx.id) + '">Ver salida de stock</button></small>';
  }
  return '';
}

function stockEntries(entries) {
  return '<ul class="workflow-list">' + entries.map(entry => '<li><span>' + esc(entry.name) + '</span><strong>' +
    inventoryQuantity(entry.quantity, entry.unit) + '</strong></li>').join('') + '</ul>';
}

function showSaleStock(id) {
  const tx = load().transactions.find(entry => entry.id === id);
  if (!tx?.stockOut?.length) return;
  dialog('Salida de inventario', '<div class="full"><p class="sub">' + esc(tx.title) + '</p>' + stockEntries(tx.stockOut) + profitDisplay(tx.amount, tx.stockOut.reduce((sum, line) => sum + line.cost, 0), 'Costo de los artículos') + '</div>',
    'sale-stock-details', null);
}

const phases = [
  ['received', 'Recibido'], ['progress', 'En proceso'], ['completed', 'Completado'],
  ['shipped', 'Enviado'], ['delivered', 'Entregado']
];

function phaseIndex(order) {
  const phase = order.phase ?? (order.completedOn ? 'completed' : order.progress.length ? 'progress' : 'received');
  return Math.max(0, phases.findIndex(([key]) => key === phase));
}

function orderStatus(order) {
  return phases[phaseIndex(order)][1];
}

function ordersPage() {
  const orders = data.orders ?? [];
  const [, id] = location.hash.split('/');
  if (id) {
    orderDetail(orders.find(order => order.id === id));
    return;
  }
  const board = phases.map(([key, label], index) => {
    const matching = orders.filter(order => phaseIndex(order) === index).reverse();
    const cards = matching.map(order => {
      const nextPhase = order.output ? null : phases[index + 1];
      return '<li class="board-order" data-id="' + esc(order.id) + '"' +
      (nextPhase ? ' draggable="true" data-next="' + nextPhase[0] + '"' : '') + '><a class="order-card" draggable="false" href="#produccion/' + esc(order.id) + '"><strong>' +
      esc(order.title) + '</strong>' + (order.output ? '<small>Ingresado a inventario</small>' : order.destination === 'stock' ? '<small>Para inventario</small>' : '') + (order.quote ? '<small>' + esc(order.quote.label) + '</small>' : '') +
      '<small>' + dateLabel(order.date) + ' ' + order.date.slice(0,4) + '</small></a>' +
      (nextPhase ? '<button type="button" class="btn advance-order" title="Arrastra la tarjeta o pulsa para avanzar" aria-label="Avanzar ' +
        esc(order.title) + ' a ' + nextPhase[1] + '">Avanzar</button>' : '') + '</li>';
    }).join('');
    return '<section class="panel phase-column" data-phase="' + key + '"><div class="panel-head"><h2>' + label + '</h2><span>' + matching.length +
      '</span></div>' + (cards ? '<ul>' + cards + '</ul>' : '<p class="empty">Sin pedidos</p>') + '</section>';
  }).join('');
  main.innerHTML = pageHeader('Producción', 'Seguimiento de pedidos y costos de fabricación', addButton) +
    '<div class="production-board">' + board + '</div>';
  setupBoardDragging(main.querySelector('.production-board'));
}

function setupBoardDragging(board) {
  let card = null;
  let destination = null;
  let touch = null;
  let suppressClick = false;

  function begin(source) {
    card = source;
    destination = board.querySelector('[data-phase="' + card.dataset.next + '"]');
    card.classList.add('moving');
    destination.classList.add('drop-ready');
  }
  function clear() {
    card?.classList.remove('moving');
    destination?.classList.remove('drop-ready', 'drop-over');
    card = destination = touch = null;
  }
  function finish(target) {
    const source = card;
    const accepted = source && destination.contains(target);
    clear();
    if (accepted) showOrderProgress(source.dataset.id, source.dataset.next);
  }
  board.addEventListener('dragstart', event => {
    const source = event.target.closest('.board-order[data-next]');
    if (!source || touch) { event.preventDefault(); return; }
    begin(source);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', source.dataset.id);
  });
  board.addEventListener('dragover', event => {
    if (!card || touch) return;
    const accepted = destination.contains(event.target);
    destination.classList.toggle('drop-over', accepted);
    if (accepted) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    }
  });
  board.addEventListener('dragleave', event => {
    if (destination && !destination.contains(event.relatedTarget)) destination.classList.remove('drop-over');
  });
  board.addEventListener('drop', event => {
    if (!card || touch) return;
    event.preventDefault();
    finish(event.target);
  });
  board.addEventListener('dragend', clear);

  // The advance button doubles as a touch grip. The rest of the card stays scrollable.
  board.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    const grip = event.target.closest('.advance-order');
    if (!grip) return;
    touch = { id: event.pointerId, x: event.clientX, y: event.clientY, grip };
    grip.setPointerCapture(event.pointerId);
  });
  board.addEventListener('pointermove', event => {
    if (touch?.id !== event.pointerId) return;
    if (!card) {
      if (Math.hypot(event.clientX - touch.x, event.clientY - touch.y) < 8) return;
      begin(touch.grip.closest('.board-order'));
    }
    if (event.clientY < 54) window.scrollBy(0, -18);
    else if (event.clientY > window.innerHeight - 54) window.scrollBy(0, 18);
    destination.classList.toggle('drop-over', destination.contains(document.elementFromPoint(event.clientX, event.clientY)));
  });
  board.addEventListener('pointerup', event => {
    if (touch?.id !== event.pointerId) return;
    if (!card) { clear(); return; }
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    finish(document.elementFromPoint(event.clientX, event.clientY));
  });
  board.addEventListener('pointercancel', event => {
    if (touch?.id === event.pointerId) clear();
  });
  board.addEventListener('click', event => {
    const button = event.target.closest('.advance-order');
    if (button && !suppressClick) {
      const source = button.closest('.board-order');
      showOrderProgress(source.dataset.id, source.dataset.next);
    }
  });
}

function orderDetail(order) {
  const back = '<a class="btn" href="#produccion">Todos los pedidos</a>';
  if (!order) {
    main.innerHTML = pageHeader('Pedido', 'No se encontró el pedido.', back);
    return;
  }
  const sale = data.transactions.find(tx => tx.id === order.saleId);
  const byId = new Map(data.transactions.map(tx => [tx.id, tx]));
  const totals = productionTotals(order.progress.map(entry => byId.get(entry.productionId)).filter(Boolean));
  const record = order.output ? '' : '<button class="btn primary" data-action="order-progress" data-id="' + esc(order.id) + '">' +
    icon('add') + 'Registrar avance</button>';
  const movements = [...order.progress].reverse().map(entry => {
    const tx = byId.get(entry.productionId);
    const paid = byId.get(tx?.production.expenseId);
    return '<article class="order-entry"><h3>' + dateLabel(entry.date) + ' ' + entry.date.slice(0, 4) + ' · ' + esc(entry.by) + '</h3>' +
      (entry.note ? '<p class="sub">' + esc(entry.note) + '</p>' : '') +
      (tx?.production.stock.length ? stockEntries(tx.production.stock) : '') +
      (tx ? '<p class="sub"><button class="link link-button" data-action="production-detail" data-id="' + esc(tx.id) +
        '">Ver costos</button> · ' + cop(tx.amount) + '</p>' : '') +
      (paid ? '<p class="sub">Pago registrado: <strong>' + cop(paid.amount) + '</strong> · ' + esc(accountName(paid.from)) + '</p>' : '') +
      (entry.phase ? '<p class="sub">Fase · ' + esc(phases.find(([key]) => key === entry.phase)?.[1]) + '</p>' :
        entry.completed ? '<p class="sub">Pedido completado</p>' : '') + '</article>';
  });
  main.innerHTML = pageHeader(esc(order.title), orderStatus(order) + (order.destination === 'stock' ? ' · Para inventario' : ''), '<div class="action-group">' + back + record + '</div>') +
    (order.output ? '<section class="panel"><h2>Ingreso a productos terminados</h2><p>' + esc(order.output.name) + ' · ' +
      order.output.units + ' ud · ' + cop(order.output.cost) + ' por el lote</p></section>' : '') +
    (order.details ? '<p class="order-description">' + esc(order.details) + '</p>' : '') +
    '<section class="metrics production-order-metrics" aria-label="Costos del pedido">' +
    (sale ? metric('Ingreso de la venta', sale.amount, dateLabel(sale.date) + ' ' + sale.date.slice(0, 4), 'tag', 'feature') : '') +
    metric('Costo de stock consumido', totals.materials, 'Al costo registrado de cada artículo', 'box') +
    metric('Costos adicionales', totals.other, 'Mano de obra y otros costos', 'wallet') +
    metric('Costo total del pedido', totals.total, 'Registrado en la cuenta de producción', 'order') +
    '</section>' + (sale ? '<section class="panel order-margins"><h2>Margen del pedido</h2>' +
      (order.quote ? '<p class="sub">' + esc(order.quote.label) + ' · ' + order.quote.count + ' ud · ' + esc(order.quote.basis) + '</p>' +
        profitDisplay(sale.amount, order.quote.cost, 'Costo estimado al vender') : '<p class="sub">Sin estimación de referencia.</p>') +
      profitDisplay(sale.amount, order.progress.some(entry => entry.productionId) ? totals.total : null, 'Costo registrado hasta hoy') + '</section>' : '') +
    '<section class="panel"><h2>Historial de fabricación</h2>' +
    (movements.length ? movements.join('') : '<p class="empty">Todavía no se han registrado consumos ni gastos.</p>') + '</section>';
}

function showOrderProgress(id, requestedPhase) {
  const state = load();
  const order = state.orders?.find(entry => entry.id === id);
  if (!order || order.output) return;
  const currentIndex = phaseIndex(order);
  if (requestedPhase && requestedPhase !== phases[currentIndex + 1]?.[0]) {
    data = state;
    render();
    showNotice('La fase del pedido cambió. Revisa el tablero.');
    return;
  }
  const form = dialog('Registrar avance', '<p class="sub full">' + esc(order.title) + '</p>' +
    '<label>Fecha<input name="date" type="date" value="' + today + '" max="' + today + '" required></label>' +
    '<label>Registrado por<select name="by">' + options(people.map(person => [person, person])) + '</select></label>' +
    productionFields(state.accounts) +
    '<label class="full">Nota (opcional)<input name="note" maxlength="180"></label>' +
    '<label class="full">Fase al guardar<select name="phase">' + options(phases.slice(currentIndex, currentIndex + 2)) + '</select></label>' +
    '<fieldset class="full workflow-fields" id="finished-output" disabled hidden><legend>Destino del producto terminado</legend>' +
    '<label>Destino<select name="outputDestination">' + (order.destination === 'stock' ? '' : '<option value="client">Cliente del pedido</option>') +
    '<option value="stock">Inventario de productos terminados</option></select></label>' +
    '<div id="receipt-fields"><label>Producto terminado<select name="outputItem"><option value="">Seleccionar producto</option>' +
    options(readInventory(state).filter(item => item.group === 'finished').map(item => [item.id, productLabel(item)])) +
    '</select></label><label>Unidades terminadas<input type="number" name="outputUnits" min="1" step="1" max="' + maxStock +
    '" value="' + (order.quote?.count ?? 1) + '"></label></div></fieldset>', 'production-progress', 'Guardar avance');
  setupProductionFields(form);
  const fields = form.elements;
  if (requestedPhase) fields.phase.value = requestedPhase;
  if (order.quote) fields.outputItem.value = order.quote.itemId;
  const output = form.querySelector('#finished-output');
  function updateOutput() {
    const completing = fields.phase.value === 'completed' && currentIndex < 2;
    output.hidden = output.disabled = !completing;
    const stocking = completing && fields.outputDestination.value === 'stock';
    form.querySelector('#receipt-fields').hidden = !stocking;
    fields.outputUnits.required = fields.outputItem.required = stocking;
    fields.outputUnits.disabled = fields.outputItem.disabled = !stocking;
  }
  fields.phase.addEventListener('change', updateOutput);
  fields.outputDestination.addEventListener('change', updateOutput);
  updateOutput();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const error = form.querySelector('.error');
    const button = form.querySelector('.form-actions .primary');
    if (button.disabled) return;
    error.textContent = '';
    button.disabled = true;
    const input = {
      ...readProductionInput(form),
      destination: output.disabled ? null : fields.outputDestination.value,
      outputItem: fields.outputItem.value, outputUnits: fields.outputUnits.valueAsNumber,
      date: fields.date.value, by: fields.by.value, note: fields.note.value.trim(), phase: fields.phase.value, priorPhase: phases[currentIndex][0]
    };
    try {
      const saved = await commitData(current => recordOrderProgress(current, id, input), form);
      if (!saved) return;
      editor.close();
      render();
      showNotice('Avance registrado.');
      focusHeading();
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      button.disabled = false;
    }
  });
}

function recordOrderProgress(state, id, input) {
  const order = state.orders?.find(entry => entry.id === id);
  if (!order || order.output) throw new Error('El pedido ya ingresó al inventario o no está disponible.');
  const current = phaseIndex(order);
  const next = phases.findIndex(([key]) => key === input.phase);
  if (input.priorPhase !== phases[current][0] || next < current || next > current + 1) throw new Error('Revisa la fase actual del pedido.');
  const changed = next !== current;
  if (changed && input.date < (order.phaseDate ?? order.completedOn ?? order.date)) throw new Error('La fecha debe ser igual o posterior al cambio de fase anterior.');
  const hasCost = input.lines.length || input.extraCost !== 0;
  if (!hasCost && !input.note && !changed) {
    throw new Error('Agrega un consumo, un costo, una nota o cambia la fase.');
  }
  const result = hasCost ? postProduction(state, { ...input, title: order.title, orderId: id }) : { state };
  const progress = {
    date: input.date, by: input.by, note: input.note, productionId: result.tx?.id, phase: changed ? input.phase : undefined
  };
  const updated = { ...order, phase: input.phase, progress: [...order.progress, progress],
    phaseDate: changed ? input.date : order.phaseDate,
    completedOn: changed && input.phase === 'completed' ? input.date : order.completedOn };
  const nextState = { ...result.state, orders: state.orders.map(entry => entry.id === id ? updated : entry) };
  if (changed && input.phase === 'completed' && (order.destination === 'stock' || input.destination === 'stock')) {
    return receiveProduction(nextState, updated, input);
  }
  return nextState;
}
