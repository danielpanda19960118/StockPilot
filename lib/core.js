'use strict';
/* StockPilot core: pure logic, browser + Node. */
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function uid(p){return (p||'id')+'-'+Math.random().toString(36).slice(2,9);}
function num(v,d){const n=Number(v);return Number.isFinite(n)?n:(d||0);}
function validateProduct(p){
  const e=[]; if(!p||!String(p.sku||'').trim())e.push('SKU required');
  if(!p||!String(p.name||'').trim())e.push('Name required');
  if(num(p&&p.stock,-1)<0)e.push('Stock must be >= 0');
  if(num(p&&p.price,-1)<0)e.push('Price must be >= 0');
  if(num(p&&p.cost,-1)<0)e.push('Cost must be >= 0');
  return e;
}
function lowStock(products){return products.filter(p=>num(p.stock)<=num(p.reorderPoint));}
function stockValue(products){return products.reduce((s,p)=>s+num(p.stock)*num(p.cost),0);}
function createOrder(type,lines,meta){
  meta=meta||{}; const clean=(lines||[]).filter(l=>l&&l.sku&&num(l.qty)>0).map(l=>({sku:String(l.sku),qty:num(l.qty),unitPrice:num(l.unitPrice)}));
  if(!clean.length)throw new Error('Order needs at least one line');
  return {id:uid(type==='purchase'?'PO':'SO'),type:type,partner:String(meta.partner||''),status:'draft',
    lines:clean,total:clean.reduce((s,l)=>s+l.qty*l.unitPrice,0),createdAt:meta.createdAt||new Date().toISOString()};
}
const TRANSITIONS={draft:['confirmed','cancelled'],confirmed:['picking','cancelled'],picking:['shipped','cancelled'],
  shipped:['delivered'],delivered:[],cancelled:[],received:[]};
function transition(order,next){
  const allowed=TRANSITIONS[order.status]||[];
  // purchase orders: confirmed -> received
  if(order.type==='purchase'&&order.status==='confirmed'&&next==='received')return Object.assign({},order,{status:'received'});
  if(!allowed.includes(next))throw new Error('Cannot move '+order.status+' -> '+next);
  return Object.assign({},order,{status:next});
}
/* Apply stock effect once when order reaches received (purchase +) or shipped (sales -).
   Returns new products array; throws on insufficient stock for sales. */
function applyStock(products,order){
  const map=new Map(products.map(p=>[p.sku,Object.assign({},p)]));
  for(const l of order.lines){
    const p=map.get(l.sku); if(!p)throw new Error('Unknown SKU '+l.sku);
    if(order.type==='purchase')p.stock=num(p.stock)+l.qty;
    else { if(num(p.stock)<l.qty)throw new Error('Insufficient stock for '+l.sku); p.stock=num(p.stock)-l.qty; }
  }
  return Array.from(map.values());
}
function parseCSV(text){
  const rows=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cur+='"';i++;}else q=false;}else cur+=c;}
    else if(c==='"')q=true;
    else if(c===','){row.push(cur);cur='';}
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';if(row.some(x=>x.trim()!==''))rows.push(row);row=[];}
    else cur+=c;}
  row.push(cur); if(row.some(x=>x.trim()!==''))rows.push(row);
  if(!rows.length)return[];
  const head=rows[0].map(h=>h.trim());
  return rows.slice(1).map(r=>{const o={};head.forEach((h,i)=>o[h]=(r[i]||'').trim());return o;});
}
function productsFromCSV(text){
  return parseCSV(text).map(r=>({sku:r.sku||r.SKU||'',name:r.name||r.Name||'',barcode:r.barcode||'',
    stock:num(r.stock),reorderPoint:num(r.reorderPoint||r.reorder_point),price:num(r.price),cost:num(r.cost),
    warehouse:r.warehouse||'Main'})).filter(p=>p.sku&&p.name);
}
function toCSV(rows,cols){
  const q=v=>'"'+String(v==null?'':v).replace(/"/g,'""')+'"';
  return [cols.join(',')].concat(rows.map(r=>cols.map(c=>q(r[c])).join(','))).join('\n');
}
function analytics(products,orders){
  const sales=orders.filter(o=>o.type==='sales'&&o.status!=='cancelled');
  const purchases=orders.filter(o=>o.type==='purchase'&&o.status!=='cancelled');
  const byStatus={}; orders.forEach(o=>byStatus[o.status]=(byStatus[o.status]||0)+1);
  const top={}; sales.forEach(o=>o.lines.forEach(l=>top[l.sku]=(top[l.sku]||0)+l.qty));
  return {skuCount:products.length,units:products.reduce((s,p)=>s+num(p.stock),0),
    stockValue:stockValue(products),lowStockCount:lowStock(products).length,
    salesTotal:sales.reduce((s,o)=>s+o.total,0),purchaseTotal:purchases.reduce((s,o)=>s+o.total,0),
    byStatus:byStatus,topSellers:Object.entries(top).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([sku,qty])=>({sku,qty}))};
}

/* --- MCP additions: pure helpers built on the product logic above --- */
function duplicateValues(products,key){
  const seen=new Map();
  for(const p of products){const v=String(p[key]||'').trim();if(!v)continue;
    if(!seen.has(v))seen.set(v,[]);seen.get(v).push(p.sku||'');}
  return Array.from(seen.entries()).filter(([,skus])=>skus.length>1)
    .map(([value,skus])=>({value,count:skus.length,skus}));
}
function validateCatalog(products){
  const issues=[];
  products.forEach((p,i)=>{const errors=validateProduct(p);
    if(errors.length)issues.push({index:i,sku:p.sku||'',errors});});
  return {productCount:products.length,valid:issues.length===0,issues,
    duplicateSkus:duplicateValues(products,'sku'),
    duplicateBarcodes:duplicateValues(products,'barcode')};
}
function reorderSuggestions(products){
  return lowStock(products).map(p=>{
    const stock=num(p.stock),point=num(p.reorderPoint);
    const suggestedQty=Math.max(point*2-stock,point,1);
    return {sku:p.sku,name:p.name,warehouse:p.warehouse||'Main',stock,
      reorderPoint:point,shortfall:Math.max(point-stock,0),suggestedQty,
      unitCost:num(p.cost),estimatedCost:Math.round(suggestedQty*num(p.cost)*100)/100};
  }).sort((a,b)=>b.shortfall-a.shortfall);
}
function checkOrder(products,input){
  input=input||{};
  const order=createOrder(input.type==='purchase'?'purchase':'sales',input.lines,{partner:input.partner});
  const bySku=new Map(products.map(p=>[p.sku,p]));
  const wanted=new Map();
  for(const l of order.lines)wanted.set(l.sku,(wanted.get(l.sku)||0)+l.qty);
  const lines=Array.from(wanted.entries()).map(([sku,qty])=>{
    const p=bySku.get(sku);
    if(!p)return {sku,qty,known:false,available:null,shortage:qty};
    const available=num(p.stock);
    return {sku,name:p.name,qty,known:true,available,
      shortage:order.type==='sales'?Math.max(qty-available,0):0};
  });
  const canFulfill=lines.every(l=>l.known&&l.shortage===0);
  let projectedStock=null;
  if(canFulfill){
    const after=applyStock(products,order);
    projectedStock=Array.from(wanted.keys()).map(sku=>{
      const p=after.find(x=>x.sku===sku);return {sku,stockAfter:num(p.stock)};});
  }
  return {order,canFulfill,lines,projectedStock,
    note:'Read-only check: no stock was changed.'};
}

const api={esc,uid,validateProduct,lowStock,stockValue,createOrder,transition,applyStock,parseCSV,productsFromCSV,toCSV,analytics,duplicateValues,reorderSuggestions,checkOrder,validateCatalog};
if(typeof module!=='undefined')module.exports=api;
if(typeof window!=='undefined')window.StockCore=api;
