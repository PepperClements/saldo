function ledgerSlice(transactions, accountId, cutoff) {
  return transactions.filter(tx => tx.date <= cutoff && tx.type !== 'produccion' && (tx.from === accountId || tx.to === accountId));
}

function postingSignature(rows) {
  return JSON.stringify(rows.map(tx => [tx.id, tx.date, tx.type, tx.amount, tx.from, tx.to]));
}

function flagReconciliations(previous, next) {
  if (previous.transactions === next.transactions) return next;
  return { ...next, accounts: next.accounts.map(account => {
    const prior = previous.accounts.find(a => a.id === account.id);
    function flag(check) {
      if (!check || check.review || !(prior?.checks ?? [prior?.check]).some(old => old && old.id === check.id && old.date === check.date)) return check;
      const signature = rows => postingSignature(ledgerSlice(rows, account.id, check.date));
      return signature(previous.transactions) === signature(next.transactions) ? check : { ...check, review: true };
    }
    return { ...account, check: flag(account.check), checks: account.checks?.map(flag) };
  }) };
}

function productionFor(state, tx) {
  return tx.production ? tx : state.transactions.find(row => row.production?.expenseId === tx.id);
}

function previousVersion(tx) {
  const { revisions, ...version } = tx;
  return version;
}

function correctMovement(state, id, original, input) {
  const tx = state.transactions.find(row => row.id === id);
  if (!tx || JSON.stringify(tx) !== original) throw new Error('El movimiento cambió. Vuelve a abrirlo.');
  if (!input.title || !input.reason) throw new Error('Escribe el concepto y el motivo.');
  const prod = productionFor(state, tx);
  const order = prod && state.orders?.find(o => o.id === prod.orderId);
  if (tx.billId && tx.amount !== input.amount) throw new Error('El importe corresponde a un pago pendiente ya liquidado.');
  const isProduction = tx.type === 'produccion';
  if (!isProduction && (!Number.isSafeInteger(input.amount) || input.amount <= 0 || !state.accounts.some(a => a.id === input.from))) throw new Error('Revisa el monto y la cuenta.');
  if (tx.type === 'transferencia' && (input.from === input.to || !state.accounts.some(a=>a.id===input.to))) throw new Error('Selecciona dos cuentas distintas.');
  if (!input.date || input.date > today) throw new Error('Revisa la fecha.');
  let replacement = { ...tx, title: input.title, date: input.date, receipt: input.receipt ?? tx.receipt };
  if (!isProduction) Object.assign(replacement, { amount: input.amount, from: input.from, to: input.to });
  if (prod && order?.output && replacement.amount !== tx.amount) throw new Error('El costo ya forma parte del lote terminado de ' + order.title + '.');
  const entries = tx.stockOut ?? tx.production?.stock ?? [];
  let inventory = readInventory(state);
  const adjusted = entries.map((entry, index) => {
    const quantity = input.quantities[index];
    if (quantity === entry.quantity) return entry;
    if (order?.output) throw new Error('El material ya forma parte del lote terminado de ' + order.title + '.');
    const item = inventory.find(i => i.id === entry.itemId);
    const delta = quantity - entry.quantity;
    if (!item || !Number.isSafeInteger(quantity) || quantity <= 0 || (item.unit === 'ud' && quantity % 1000) ||
        delta > item.quantity || item.quantity - delta > maxStock) throw new Error('Revisa las existencias y la cantidad de ' + entry.name + '.');
    const originalBook = entry.bookCost ?? entry.cost;
    if (tx.stockOut && item.bookValue != null && entry.bookCost == null) throw new Error('Esta venta antigua carece del costo contable necesario para ajustar unidades.');
    const changeCost = delta > 0 ? withdrawalCost(item, delta) : -Math.round(originalBook * (-delta / entry.quantity));
    const bookCost = originalBook + changeCost;
    const cost = tx.stockOut ? Math.round(entry.cost * (quantity / entry.quantity)) : bookCost;
    inventory = inventory.map(i => i.id === item.id ? { ...i, quantity: i.quantity - delta,
      bookValue: inventoryCost(i) - changeCost,
      moves: [...i.moves,{kind:delta > 0 ? 'out':'in',amount:Math.abs(delta),date:input.date,note:'Corrección: '+input.reason,txId:id}] } : i);
    return { ...entry, quantity, cost, bookCost };
  });
  if (tx.stockOut) replacement.stockOut = adjusted;
  if (tx.production) {
    const materialCost = adjusted.reduce((sum,line)=>sum+line.cost,0);
    replacement.production = {...tx.production,stock:adjusted,materialCost};
    replacement.amount = materialCost + tx.production.extraCost;
  }
  const stamp = {id:newId(),at:new Date().toISOString(),by:input.by,reason:input.reason};
  function revised(old, value) {
    return {...value, revisions:[...(old.revisions ?? []),{...stamp,reversal:previousVersion(old),replacement:previousVersion(value)}]};
  }
  const transactions = state.transactions.map(row => {
    if (row.id === id) return revised(tx,replacement);
    if (row.id === prod?.id && tx.amount !== replacement.amount) {
      const production = {...row.production,extraCost:replacement.amount};
      return revised(row,{...row,production,amount:production.materialCost+production.extraCost});
    }
    return row;
  });
  return {...state, transactions, ...(entries.length ? {inventory} : {})};
}

function submitLedger(form, apply, message) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button=form.querySelector('.primary');
    if (button.disabled) return;
    button.disabled=true;
    try {
      const change=await apply();
      if (!await commitData(change,form)) return;
      editor.close();render();showNotice(message);focusHeading();
    } catch(error) {form.querySelector('.error').textContent=error.message;}
    finally {button.disabled=false;}
  });
}

function showCorrection(id) {
  const state=load(), tx=state.transactions.find(row=>row.id===id);
  if (!tx) return;
  const original=JSON.stringify(tx), prod=productionFor(state,tx);
  const order=state.orders?.find(o=>o.id===(prod?.orderId ?? tx.orderId));
  const entries=tx.stockOut ?? tx.production?.stock ?? [];
  const locked=Boolean(prod && order?.output);
  const history=(tx.revisions??[]).map(r=>'<li>'+esc(r.at.slice(0,10))+' · '+esc(r.by)+' · '+esc(r.reason)+'<br>'+
    esc(r.reversal.title)+' → '+esc(r.replacement.title)+' · '+cop(r.reversal.amount)+' → '+cop(r.replacement.amount)+' · '+
    esc(accountName(r.reversal.from))+' → '+esc(accountName(r.replacement.from))+
    '<details><summary>Detalle anterior y corregido</summary>'+[r.reversal,r.replacement].map(version=>'<p>'+esc(version.date)+' · '+esc(version.title)+' · '+cop(version.amount)+' · '+esc(accountName(version.from))+
      (version.to?' → '+esc(accountName(version.to)):'')+' · Soporte: '+esc(version.receipt?.name??'—')+'</p>'+stockEntries(version.stockOut??version.production?.stock??[])).join('')+'</details></li>').join('');
  const form=dialog('Corregir movimiento',
    (order?'<p class="sub full">Pedido vinculado · '+esc(order.title)+(locked?' · Costo incorporado al inventario terminado':'')+'</p>':'')+
    '<label class="full">Concepto<input name="concept" maxlength="90" required value="'+esc(tx.title)+'"></label>'+
    '<label>Fecha<input type="date" name="date" required max="'+today+'" value="'+tx.date+'"></label>'+
    '<label>Responsable<select name="actor">'+options(people.map(p=>[p,p]))+'</select></label>'+
    (tx.production?'':'<label>Monto (COP)<input name="amount" type="number" required min=".01" max="9999999999" step=".01" value="'+tx.amount/100+'" '+(locked||tx.billId?'readonly':'')+'></label>'+
    '<label>Cuenta<select name="from">'+accountOptions()+'</select></label>')+
    (tx.to?'<label>Cuenta destino<select name="to">'+accountOptions()+'</select></label>':'')+
    entries.map(line=>'<label>'+esc(line.name)+' ('+line.unit+')<input data-quantity type="number" required min="'+(line.unit==='ud'?1:.001)+'" step="'+(line.unit==='ud'?1:.001)+'" value="'+line.quantity/1000+'" '+(locked?'readonly':'')+'></label>').join('')+
    '<label class="full">Reemplazar soporte (opcional, hasta 1 MB)<input type="file" name="attachment" accept="image/png,image/jpeg,image/webp,application/pdf"></label>'+
    '<label class="full">Motivo de la corrección<input name="reason" required maxlength="180"></label>'+
    '<output class="full" aria-live="polite"></output>'+(history?'<details class="full"><summary>Correcciones anteriores</summary><ul>'+history+'</ul></details>':''),'correction-form','Confirmar corrección');
  const f=form.elements;
  if(f.from)f.from.value=tx.from;if(f.to)f.to.value=tx.to;
  function values(){return {title:f.concept.value.trim(),date:f.date.value,amount:f.amount?Math.round(f.amount.valueAsNumber*100):tx.amount,
    from:f.from?.value,to:f.to?.value,by:f.actor.value,reason:f.reason.value.trim(),quantities:Array.from(form.querySelectorAll('[data-quantity]'),el=>Math.round(el.valueAsNumber*1000))};}
  function preview(){
    const input=values();
    try {
      const next=correctMovement(state,id,original,{...input,reason:input.reason||'Vista previa'});
      const changes=state.accounts.map(a=>[a.name,balance(a,next.transactions)-balance(a,state.transactions)]).filter(([,v])=>v);
      const stock=entries.map((line,i)=>[line.name,line.quantity-input.quantities[i],line.unit]).filter(([,v])=>v);
      form.querySelector('output').textContent=[...changes.map(([n,v])=>n+' '+(v>0?'+':'')+cop(v)),...stock.map(([n,v,u])=>n+' '+inventoryQuantity(v,u))].join(' · ')||'Sin variación de saldo ni existencias.';
    }catch(error){form.querySelector('output').textContent=error.message;}
  }
  preview();form.addEventListener('input',preview);
  submitLedger(form,async()=>{
    const input=values(), file=f.attachment.files[0];
    if(file){if(file.size>1048576 || !['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Revisa el formato y tamaño del soporte.');input.receipt=await readReceipt(file);}
    return current=>correctMovement(current,id,original,input);
  },'Corrección registrada.');
}

function showCheck(account) {
  const records=account.checks??(account.check?[account.check]:[]);
  const history=records.slice().reverse().map(c=>'<li>'+c.date+' · Extracto '+cop(c.observed)+' · Diferencia '+cop(c.observed-c.recorded)+(c.review?' · Revisar':'')+'</li>').join('');
  const form=dialog('Conciliar cuenta','<p class="sub full">'+esc(account.name)+'</p>'+
    '<label>Fecha de corte<input name="cutoff" type="date" required max="'+today+'" value="'+today+'"></label>'+
    '<label>Saldo del extracto (COP)<input type="number" name="observed" required step=".01" min="-9999999999" max="9999999999"></label>'+
    '<output class="full"></output><details class="full"><summary>Movimientos hasta el corte</summary><div class="statement-lines"></div></details>'+
    '<label class="full">Resolver diferencia<select name="resolution"><option value="open">Guardar comparación</option><option value="adjust">Registrar ajuste en Movimientos</option></select></label>'+
    '<label class="full">Motivo del ajuste<input name="reason" maxlength="180"></label>'+
    '<label>Responsable<select name="actor">'+options(people.map(p=>[p,p]))+'</select></label>'+
    (history?'<details class="full"><summary>Historial de conciliación</summary><ul>'+history+'</ul></details>':''),'check-form','Guardar conciliación');
  const f=form.elements;
  const state=load();
  function amounts(current){
    const recorded=balance(account,current.transactions,f.cutoff.value);
    const observed=Math.round(f.observed.valueAsNumber*100);
    return {recorded,observed,diff:observed-recorded};
  }
  function preview(){
    const {recorded,diff}=amounts(state);
    form.querySelector('output').textContent='Saldo al corte '+cop(recorded)+(Number.isFinite(diff)?' · Diferencia '+cop(diff):'');
    f.reason.required=f.resolution.value==='adjust';
    form.querySelector('.statement-lines').innerHTML=table(ordered(ledgerSlice(state.transactions,account.id,f.cutoff.value)),true);
  }
  preview();form.addEventListener('input',preview);
  submitLedger(form,async()=>current=>{
    const {recorded,observed,diff}=amounts(current);
    if(postingSignature(ledgerSlice(state.transactions,account.id,f.cutoff.value))!==postingSignature(ledgerSlice(current.transactions,account.id,f.cutoff.value)))throw new Error('Los movimientos cambiaron. Abre nuevamente la conciliación.');
    const adjust=f.resolution.value==='adjust', reason=f.reason.value.trim();
    if(adjust&&(!diff||!reason))throw new Error('Para ajustar debe haber una diferencia y un motivo.');
    const id=newId(),date=f.cutoff.value,by=f.actor.value;
    const check={id,date,observed,recorded:adjust?observed:recorded,before:recorded,by,reason,at:new Date().toISOString()};
    const adjustment={id:newId(),type:diff>0?'ingreso':'gasto',title:'Ajuste: '+reason,category:'Conciliación',date,from:account.id,amount:Math.abs(diff),by,checkId:id};
    return {...current,transactions:adjust?[...current.transactions,adjustment]:current.transactions,accounts:current.accounts.map(a=>a.id===account.id?{...a,check,checks:[...(a.checks??(a.check?[a.check]:[])),check]}:a)};
  },'Conciliación registrada.');
}
