function productLabel(item) {
  return [item.name, item.recipe?.size, item.reference].filter(Boolean).join(' · ');
}

function recipeLines(recipe, inventory) {
  return recipe.materials.map(line => {
    const material = inventory.find(item => item.id === line.itemId);
    if (!material) throw new Error('Revisa los materiales de la ficha del producto.');
    return { ...line, name: material.name, unit: material.unit, cost: stockValue(line.quantity, material.cost) };
  });
}

function productUnitCost(product, inventory) {
  if (!product.recipe) return product.cost;
  return recipeLines(product.recipe, inventory).reduce((sum, line) => sum + line.cost, product.recipe.extra);
}

function showRecipe(id) {
  const items = readInventory();
  const product = items.find(item => item.id === id && item.group === 'finished');
  if (!product) return;
  const recipe = product.recipe;
  const materials = items.filter(item => productionGroups.includes(item.group));
  const rows = materials.map(item => {
    const qty = recipe?.materials.find(line => line.itemId === item.id)?.quantity ?? 0;
    return '<label>' + esc(item.name) + ' (' + item.unit + ') · ' + cop(item.cost) + '/' + item.unit +
      '<input data-material="' + esc(item.id) + '" type="number" min="0" max="' + maxStock + '" step="' +
      (item.unit === 'ud' ? '1' : '0.001') + '" value="' + (qty ? qty / 1000 : '') + '" placeholder="0"></label>';
  }).join('');
  const form = dialog('Ficha de producción', '<p class="full sub">' + esc(product.name) + ' · Cantidades para fabricar una unidad</p>' +
    '<label class="full">Talla o variante<input name="size" maxlength="60" value="' + esc(recipe?.size) + '" placeholder="Ej. talla 7"></label>' +
    rows + '<label class="full">Mano de obra y otros costos por unidad (COP)<input name="extra" type="number" min="0" max="' + maxPrice +
    '" step="0.01" value="' + (recipe ? recipe.extra / 100 : '') + '" placeholder="0"></label><output class="full" aria-live="polite"></output>', 'product-recipe');
  function readRecipe() {
    const lines = Array.from(form.querySelectorAll('[data-material]'), field => ({
      itemId: field.dataset.material, quantity: Math.round((field.valueAsNumber || 0) * 1000)
    })).filter(line => line.quantity > 0);
    return { size: form.elements.size.value.trim(), materials: lines, extra: Math.round((form.elements.extra.valueAsNumber || 0) * 100) };
  }
  function preview() {
    form.querySelector('output').textContent = 'Costo por unidad · ' + cop(productUnitCost({ recipe: readRecipe() }, items));
  }
  preview();
  form.addEventListener('input', preview);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const next = readRecipe();
    if (!next.materials.length && !next.extra) {
      form.querySelector('.error').textContent = 'Agrega al menos un material o un costo asociado.';
      return;
    }
    updateStock(form, current => current.map(item => item.id === id ? { ...item, recipe: next } : item), 'Ficha de producción guardada.');
  });
}

function profitDisplay(revenue, cost, label) {
  const valid = Number.isFinite(revenue) && revenue > 0 && Number.isFinite(cost);
  const profit = revenue - cost;
  return '<dl class="margin-values"><div><dt>' + label + '</dt><dd>' + (Number.isFinite(cost) ? cop(cost) : '—') +
    '</dd></div><div><dt>Utilidad bruta</dt><dd>' + (valid ? cop(profit) : '—') +
    '</dd></div><div><dt>Margen bruto</dt><dd>' + (valid ? money.format(profit / revenue * 100) + ' %' : '—') + '</dd></div></dl>';
}

function quotedProduct(form, inventory) {
  const item = inventory.find(entry => entry.id === form.elements.model.value && entry.group === 'finished');
  if (!item) return null;
  const count = form.elements.modelCount.valueAsNumber;
  if (!Number.isInteger(count) || count < 1 || count > maxStock) return null;
  return { itemId: item.id, label: productLabel(item), count, cost: productUnitCost(item, inventory) * count,
    basis: item.recipe ? 'Ficha de producción' : 'Costo inicial del producto' };
}

function saleCosts(lines, inventory) {
  return lines.map(line => {
    const item = inventory.find(entry => entry.id === line.itemId);
    if (!item || !Number.isSafeInteger(line.quantity) || line.quantity <= 0) throw new Error('Selecciona los artículos y sus cantidades.');
    return { ...line, name: item.name, unit: item.unit, cost: stockValue(line.quantity, productUnitCost(item, inventory)) };
  });
}

function updateSaleMargin(form) {
  const mode = form.elements.saleMode.value;
  const output = form.querySelector('#sale-margin');
  output.hidden = mode === 'none';
  if (output.hidden) return;
  const inventory = readInventory();
  let cost = null;
  let hint = '';
  let breakdown = '';
  if (mode === 'stock') {
    const lines = pickedStock(form.querySelector('#sale-options'));
    if (lines.length && lines.every(line => line.itemId && line.quantity > 0)) {
      const entries = saleCosts(lines, inventory);
      cost = entries.reduce((sum, line) => sum + line.cost, 0);
      breakdown = '<ul class="workflow-list">' + entries.map(line => '<li><span>' + esc(line.name) + ' · ' +
        inventoryQuantity(line.quantity, line.unit) + '</span><strong>' + cop(line.cost) + '</strong></li>').join('') + '</ul>';
    }
  } else {
    const quote = quotedProduct(form, inventory);
    cost = quote?.cost ?? null;
    hint = quote?.basis ?? 'Selecciona un modelo y talla para estimar el margen.';
  }
  output.innerHTML = profitDisplay(Math.round(form.elements.amount.valueAsNumber * 100), cost,
    mode === 'stock' ? 'Costo de los artículos' : 'Costo estimado') + breakdown + (hint ? '<small>' + esc(hint) + '</small>' : '');
}
