const inventoryKey = 'saldo-inventory-v1';
const inventoryGroups = {
  raw: { label: 'Materias primas', icon: 'gem', units: ['g', 'ct', 'ud'] },
  finished: { label: 'Productos terminados', icon: 'tag', units: ['ud'] },
  supplies: { label: 'Insumos operativos', icon: 'box', units: ['ud'] }
};
const stockUnits = { g: 'Gramos (g)', ct: 'Quilates (ct)', ud: 'Unidades (ud)' };
const quantityFormat = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 3 });
const maxStock = 100_000;
const maxPrice = 100_000_000;
const stockFilters = { view: 'production', search: '', group: '' };
const inventoryViews = { production: 'Producción', finished: 'Productos terminados' };

function seedInventory() {
  const samples = [
    ['silver', 'Plata', 'Plata 925', 'raw', 'g', 185.5, 4100, 5200],
    ['gold', 'Oro', 'Oro de 18 quilates', 'raw', 'g', 24.75, 260000, 310000],
    ['emerald', 'Esmeraldas', 'Lote de piedras talladas', 'raw', 'ct', 6.85, 235000, 320000],
    ['ring', 'Anillo de plata', 'Anillo terminado · talla 7', 'finished', 'ud', 8, 72000, 145000],
    ['pendant', 'Dije con esmeralda', 'Dije terminado · plata 925', 'finished', 'ud', 3, 195000, 360000],
    ['boxes', 'Cajas para joyería', 'Caja pequeña', 'supplies', 'ud', 42, 4800, null],
    ['postcards', 'Tarjetas postales', 'Tarjeta impresa', 'supplies', 'ud', 75, 1200, null]
  ];
  return samples.map(([id, name, reference, group, unit, quantity, cost, estimate]) => ({
    id, name, reference, group, unit,
    quantity: Math.round(quantity * 1000),
    cost: cost * 100,
    ...(id === 'ring' ? { recipe: { size: 'Talla 7', materials: [{ itemId: 'silver', quantity: 5000 }], extra: 5150000 } } : {}),
    ...(id === 'pendant' ? { recipe: { size: '', materials: [{ itemId: 'silver', quantity: 3000 }, { itemId: 'emerald', quantity: 500 }], extra: 6520000 } } : {}),
    estimate: estimate === null ? null : estimate * 100,
    estimateDate: '',
    moves: [{ kind: 'initial', amount: Math.round(quantity * 1000), note: 'Existencias de ejemplo', date: '' }]
  }));
}

function readInventory(state = load()) {
  if (Array.isArray(state.inventory)) return state.inventory;
  const raw = localStorage.getItem(inventoryKey);
  if (raw === null) return seedInventory();
  const stored = JSON.parse(raw);
  if (!Array.isArray(stored)) throw new Error('Formato de inventario no reconocido.');
  return stored;
}

function inventoryQuantity(amount, unit) {
  return quantityFormat.format(amount / 1000) + ' ' + unit;
}

function stockValue(quantity, unitPrice) {
  const wholeUnits = Math.trunc(quantity / 1000);
  return wholeUnits * unitPrice + Math.round((quantity % 1000) * unitPrice / 1000);
}

function inventoryCost(item) {
  return item.bookValue ?? stockValue(item.quantity, item.cost);
}

function withdrawalCost(item, amount) {
  if (!item.quantity) return stockValue(amount, item.cost);
  const numerator = BigInt(inventoryCost(item)) * BigInt(amount);
  return Number((numerator + BigInt(Math.floor(item.quantity / 2))) / BigInt(item.quantity));
}

function inventoryPage() {
  const inProduction = stockFilters.view === 'production';
  const items = inventoryViewItems();
  let cost = 0;
  let estimated = 0;
  let valued = 0;
  for (const item of items) {
    cost += inventoryCost(item);
    if (item.estimate !== null) {
      estimated += stockValue(item.quantity, item.estimate);
      valued++;
    }
  }
  const groupOptions = productionGroups.map(key => [key, inventoryGroups[key].label]);
  const viewButtons = Object.entries(inventoryViews).map(([key, label]) =>
    '<button class="btn" data-action="stock-view" data-id="' + key + '" aria-pressed="' + (stockFilters.view === key) + '">' + label + '</button>').join('');
  main.innerHTML = pageHeader('Inventario', 'Existencias y valoración en pesos colombianos',
    '<div class="action-group">' + (inProduction ? '<button class="btn" data-action="production-add">A producción</button>' : '') +
    '<button class="btn primary" data-action="stock-add">' + icon('add') + 'Nuevo artículo</button></div>') +
    '<div class="action-group inventory-views" role="group" aria-label="Vistas de inventario">' + viewButtons + '</div>' +
    '<section class="metrics stock-metrics" aria-label="Indicadores de inventario">' +
    '<article class="metric"><div class="metric-head">Artículos registrados' + icon('box') + '</div><strong>' + items.length + '</strong><small>' +
    (inProduction ? 'Materias primas e insumos' : 'Productos terminados') + '</small></article>' +
    metric('Costo de existencias', cost, 'Al costo inicial por unidad', 'tag', 'feature') +
    (valued ? metric('Valor de mercado estimado', estimated, valued + ' de ' + items.length + ' artículos con estimación', 'gem') :
      '<article class="metric"><div class="metric-head">Valor de mercado estimado' + icon('gem') + '</div><strong>—</strong><small>Pendiente de estimación</small></article>') +
    '</section><section class="panel" aria-labelledby="stock-title"><div class="panel-head"><h2 id="stock-title">Existencias</h2><span class="stock-note">Estimaciones manuales en COP</span></div>' +
    '<div class="filters inventory-filters"><input type="search" name="search" aria-label="Buscar artículos" placeholder="Buscar por nombre o referencia">' +
    (inProduction ? '<select name="group" aria-label="Categoría de producción"><option value="">Todas las categorías</option>' + options(groupOptions) + '</select>' : '') + '</div>' +
    '<p id="stock-count" class="stock-note" role="status"></p><div id="stock-results"></div></section>';
  main.querySelectorAll('.inventory-filters [name]').forEach(field => { field.value = stockFilters[field.name]; });
  refreshInventory(items);
}

function inventoryViewItems() {
  const groups = stockFilters.view === 'production' ? productionGroups : ['finished'];
  return readInventory().filter(item => groups.includes(item.group));
}

function setInventoryView(view) {
  if (!Object.hasOwn(inventoryViews, view) || stockFilters.view === view) return;
  Object.assign(stockFilters, { view, search: '', group: '' });
  inventoryPage();
  main.querySelector('[data-action="stock-view"][aria-pressed="true"]').focus();
}

function refreshInventory(items = inventoryViewItems()) {
  const normalize = text => text.toLocaleLowerCase('es-CO').normalize('NFD').replace(/\p{M}/gu, '');
  const query = normalize(stockFilters.search.trim());
  const matches = items.filter(item => (!stockFilters.group || item.group === stockFilters.group) &&
    normalize(item.name + ' ' + item.reference).includes(query));
  document.querySelector('#stock-count').textContent = matches.length + (matches.length === 1 ? ' artículo' : ' artículos');
  const results = document.querySelector('#stock-results');
  if (!matches.length) {
    results.innerHTML = '<p class="empty">No se encontraron artículos.</p>';
    return;
  }
  const cards = Object.entries(inventoryGroups).map(([key, group]) => {
    const groupItems = matches.filter(item => item.group === key);
    if (!groupItems.length) return '';
    return '<section class="stock-group"><h3>' + icon(group.icon) + group.label +
      '</h3><ul class="stock-list">' + groupItems.map(inventoryRow).join('') + '</ul></section>';
  });
  results.innerHTML = cards.join('');
}

function inventoryRow(item) {
  const name = esc(item.name);
  const perUnit = ' / ' + item.unit;
  const unitCost = cop(item.cost) + perUnit;
  const estimate = item.estimate === null ? '—' : cop(item.estimate) + perUnit;
  const combinedEstimate = item.estimate === null ? '—' : cop(stockValue(item.quantity, item.estimate));
  const estimateDate = item.estimateDate ? dateLabel(item.estimateDate) + ' ' + item.estimateDate.slice(0, 4) : 'Ejemplo';
  return '<li class="stock-row"><div class="stock-item"><strong>' + name + '</strong>' +
    (item.reference ? '<small>' + esc(item.reference) + '</small>' : '') + '</div>' +
    '<dl class="stock-values"><div><dt>Existencias</dt><dd>' + inventoryQuantity(item.quantity, item.unit) + '</dd></div>' +
    '<div><dt>Costo inicial</dt><dd>' + unitCost + '</dd><dd class="stock-note">' + cop(inventoryCost(item)) + ' total</dd></div>' +
    '<div><dt>Mercado por unidad</dt><dd>' + estimate + '</dd>' +
    (item.estimate === null ? '' : '<dd class="stock-note">' + estimateDate + '</dd>') + '</div>' +
    '<div><dt>Valor estimado total</dt><dd>' + combinedEstimate + '</dd></div></dl>' +
    '<div class="action-group stock-actions"><button class="btn" data-action="stock-edit" data-id="' + esc(item.id) + '" aria-label="Editar ' + name + '">Editar</button>' +
    (item.group === 'finished' ? '<button class="btn" data-action="recipe" data-id="' + esc(item.id) + '">Ficha de producción</button>' : '') +
    '<button class="btn" data-action="stock-move" data-id="' + esc(item.id) + '" aria-label="Ajustar stock de ' + name + '">Ajustar stock</button></div></li>';
}

function updateInventoryFilter(field) {
  stockFilters[field.name] = field.value;
  refreshInventory();
}

function showInventoryItem(id) {
  const item = id ? readInventory().find(entry => entry.id === id) : null;
  if (id && !item) return;
  const groupKeys = item ? [item.group] : stockFilters.view === 'production' ? productionGroups : ['finished'];
  const groupOptions = groupKeys.map(key => [key, inventoryGroups[key].label]);
  const form = dialog(item ? 'Editar artículo' : 'Nuevo artículo',
    '<label class="full">Nombre<input name="itemName" maxlength="80" value="' + esc(item?.name) + '" required></label>' +
    '<label class="full">Referencia o detalle (opcional)<input name="reference" maxlength="100" value="' + esc(item?.reference) + '"></label>' +
    '<label>Categoría<select name="group"' + (item ? ' disabled' : '') + '>' + options(groupOptions) + '</select></label>' +
    '<label>Unidad<select name="unit"' + (item ? ' disabled' : '') + '></select></label>' +
    (item ? '' : '<label>Existencias iniciales<input name="quantity" type="number" inputmode="decimal" min="0" max="' + maxStock + '" value="0" required></label>') +
    '<label>Costo inicial por unidad (COP)<input name="cost" type="number" inputmode="decimal" min="0" max="' + maxPrice + '" step="0.01" value="' + (item ? item.cost / 100 : '') + '" required></label>' +
    '<label>Estimación de mercado por unidad (COP)<input name="estimate" type="number" inputmode="decimal" min="0" max="' + maxPrice + '" step="0.01" value="' +
    (item?.estimate == null ? '' : item.estimate / 100) + '"></label>' +
    '<label id="estimate-date">Fecha de estimación<input name="estimateDate" type="date" value="' + (item?.estimateDate ?? today) + '" max="' + today + '"></label>',
    'stock-item-form', 'Guardar artículo');
  const fields = form.elements;
  fields.group.value = item?.group ?? (stockFilters.view === 'finished' ? 'finished' : 'raw');

  function updateUnits() {
    const oldUnit = item?.unit ?? fields.unit.value;
    const units = inventoryGroups[fields.group.value].units;
    fields.unit.innerHTML = options(units.map(unit => [unit, stockUnits[unit]]));
    fields.unit.value = units.includes(oldUnit) ? oldUnit : units[0];
    if (fields.quantity) fields.quantity.step = fields.unit.value === 'ud' ? '1' : '0.001';
  }
  function updateEstimateDate() {
    const hasEstimate = fields.estimate.value !== '';
    const changed = Math.round(fields.estimate.valueAsNumber * 100) !== item?.estimate;
    fields.estimateDate.required = hasEstimate && (changed || Boolean(item?.estimateDate));
    fields.estimateDate.disabled = !hasEstimate;
    form.querySelector('#estimate-date').hidden = !hasEstimate;
  }
  updateUnits();
  updateEstimateDate();
  fields.group.addEventListener('change', updateUnits);
  fields.unit.addEventListener('change', updateUnits);
  fields.estimate.addEventListener('input', () => {
    fields.estimateDate.value = Math.round(fields.estimate.valueAsNumber * 100) === item?.estimate
      ? item.estimateDate : today;
    updateEstimateDate();
  });
  fields.itemName.addEventListener('input', () => fields.itemName.setCustomValidity(''));

  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = fields.itemName.value.trim();
    if (!name) {
      fields.itemName.setCustomValidity('Escribe el nombre del artículo.');
      fields.itemName.reportValidity();
      return;
    }
    const hasEstimate = fields.estimate.value !== '';
    const details = {
      name, reference: fields.reference.value.trim(),
      cost: Math.round(fields.cost.valueAsNumber * 100),
      estimate: hasEstimate ? Math.round(fields.estimate.valueAsNumber * 100) : null,
      estimateDate: hasEstimate ? fields.estimateDate.value : ''
    };
    updateStock(form, items => {
      if (item) {
        if (!items.some(entry => entry.id === item.id)) throw new Error('Este artículo ya no está disponible.');
        return items.map(entry => entry.id === item.id ? { ...entry, ...details, bookValue: details.cost === entry.cost ? entry.bookValue : undefined } : entry);
      }
      const quantity = Math.round(fields.quantity.valueAsNumber * 1000);
      const newItem = {
        id: globalThis.crypto.randomUUID?.() ?? Date.now() + '-' + Math.random(),
        ...details, group: fields.group.value, unit: fields.unit.value, quantity,
        moves: quantity ? [{ kind: 'initial', amount: quantity, note: '', date: today }] : []
      };
      return [...items, newItem];
    }, 'Artículo guardado.');
  });
}

function showStockMovement(id) {
  const item = readInventory().find(entry => entry.id === id);
  if (!item) return;
  const labels = { initial: 'Existencias iniciales', in: 'Entrada', out: 'Salida' };
  const rows = [...item.moves].reverse().map(move => {
    return '<li><span><strong>' + labels[move.kind] + '</strong>' +
      (move.note ? '<small>' + esc(move.note) + '</small>' : '') +
      (move.orderId ? '<small><a class="link" href="#produccion/' + esc(move.orderId) + '" data-action="close">Ver pedido</a></small>' : '') +
      (move.productionId ? '<small><button class="link link-button" type="button" data-action="production-detail" data-id="' +
        esc(move.productionId) + '">Ver costos</button></small>' : '') +
      '</span><span><strong>' + (move.kind === 'out' ? '−' : '+') +
      inventoryQuantity(move.amount, item.unit) + '</strong><small>' + (move.date ? dateLabel(move.date) + ' ' + move.date.slice(0, 4) : 'Ejemplo') + '</small></span></li>';
  });
  const history = rows.length ? '<ul class="stock-history">' + rows.join('') + '</ul>' : '<p class="empty">Aún no hay movimientos.</p>';
  const step = item.unit === 'ud' ? '1' : '0.001';
  const form = dialog('Ajustar stock', '<p class="sub full">' + esc(item.name) + ' · ' + inventoryQuantity(item.quantity, item.unit) + ' en existencia</p>' +
    '<label>Movimiento<select name="kind"><option value="in">Entrada</option><option value="out">Salida</option></select></label>' +
    '<label>Cantidad (' + item.unit + ')<input name="amount" type="number" inputmode="decimal" min="' + step + '" max="' + maxStock + '" step="' + step + '" required></label>' +
    '<label class="full">Motivo (opcional)<input name="note" maxlength="120" placeholder="Ej. compra, venta o consumo"></label>' +
    '<details class="full stock-details"><summary>Historial de stock (' + rows.length + ')</summary>' + history + '</details>',
    'stock-movement-form', 'Registrar movimiento');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const fields = form.elements;
    const move = {
      kind: fields.kind.value, amount: Math.round(fields.amount.valueAsNumber * 1000),
      note: fields.note.value.trim(), date: today
    };
    updateStock(form, items => {
      const current = items.find(entry => entry.id === id);
      if (!current) throw new Error('Este artículo ya no está disponible.');
      const quantity = current.quantity + (move.kind === 'out' ? -move.amount : move.amount);
      if (quantity < 0) throw new Error('La salida supera las existencias disponibles.');
      if (quantity > maxStock * 1000) throw new Error('Las existencias superan el máximo de ' + inventoryQuantity(maxStock * 1000, item.unit) + '.');
      const bookValue = inventoryCost(current) +
        (move.kind === 'out' ? -withdrawalCost(current, move.amount) : stockValue(move.amount, current.cost));
      return items.map(entry => entry.id === id ? { ...entry, quantity, bookValue, moves: [...entry.moves, move] } : entry);
    }, 'Movimiento de stock registrado.', id);
  });
}

async function updateStock(form, change, message, focusId) {
  const error = form.querySelector('.error');
  error.textContent = '';
  const button = form.querySelector('.form-actions .primary');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const saved = await commitData(state => ({ ...state, inventory: change(readInventory(state)) }), form);
    if (!saved) return;
  } catch (failure) {
    error.textContent = failure.message;
    return;
  } finally {
    button.disabled = false;
  }
  editor.close();
  inventoryPage();
  showNotice(message);
  const target = focusId ? main.querySelector('[data-action="stock-move"][data-id="' + CSS.escape(focusId) + '"]') : null;
  if (target) target.focus();
  else focusHeading();
}
