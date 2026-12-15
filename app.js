'use strict';
const $=s=>document.querySelector(s);
const store={
  get(k,d){try{const v=localStorage.getItem('verde.'+k);return v?JSON.parse(v):d}catch{return d}},
  set(k,v){try{localStorage.setItem('verde.'+k,JSON.stringify(v));return true}catch(e){toast('Sem espaço de armazenamento. Exporta e apaga plantas antigas.');return false}}
};
const API='https://my-api.plantnet.org/v2/';
let tab='id', current=null, dx=null, dxPlant=''; // current/dx = último resultado de identificação/diagnóstico

function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>t.hidden=true,3500)}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; // data local, não UTC
const today=()=>iso(new Date());
const addDays=(d,n)=>{const x=new Date(d+'T12:00:00');x.setDate(x.getDate()+n);return iso(x)};
const daysUntil=d=>Math.round((new Date(d+'T12:00:00')-new Date(today()+'T12:00:00'))/864e5);

function resize(file,max,q){return new Promise((res,rej)=>{
  const img=new Image(),u=URL.createObjectURL(file);
  img.onload=()=>{const r=Math.min(1,max/Math.max(img.width,img.height));
    const c=document.createElement('canvas');c.width=Math.round(img.width*r);c.height=Math.round(img.height*r);
    c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(u);
    c.toBlob(b=>b?res({blob:b,url:c.toDataURL('image/jpeg',q)}):rej(new Error('imagem')),'image/jpeg',q)};
  img.onerror=()=>rej(new Error('Não consegui ler a imagem'));img.src=u})}

// Envia fotos ao Pl@ntNet. path: 'identify/<flora>' ou 'diseases/identify'. Devolve {j,thumb}.
async function plantnet(path,files,organ,notFound){
  const key=store.get('key','');
  if(!key){toast('Falta a chave Pl@ntNet nas Definições');tab='cfg';render();return null}
  const imgs=await Promise.all([...files].slice(0,5).map(f=>resize(f,1024,.85)));
  const fd=new FormData();imgs.forEach(i=>{fd.append('images',i.blob,'foto.jpg');fd.append('organs',organ||'auto')});
  const r=await fetch(`${API}${path}?api-key=${encodeURIComponent(key)}&lang=pt&nb-results=5&include-related-images=true`,{method:'POST',body:fd});
  if(r.status===429)throw new Error('Quota diária do Pl@ntNet esgotada (500). Tenta amanhã.');
  if(r.status===401||r.status===403)throw new Error('Chave inválida ou este endereço não está autorizado na tua conta Pl@ntNet (vê o README).');
  if(r.status===404)throw Object.assign(new Error(notFound),{soft:true});
  if(!r.ok)throw new Error('Erro do Pl@ntNet ('+r.status+')');
  const j=await r.json();
  const thumb=(await resize(files[0],320,.65)).url; // pequena: fica no localStorage (~5 MB)
  return {j,thumb};
}
function failCard(sel,e){
  const root=$(sel);if(!root){toast(e.message);return}
  root.innerHTML=`<div class="card"><b>${e.soft?'Sem resultado.':'Falhou.'}</b><p>${esc(e.message)}</p>${/fetch|Failed|Network/i.test(e.message)?'<p class="mut">Pode ser falta de ligação ou bloqueio do navegador (CORS). Vê o README.</p>':''}</div>`}

async function identify(files){
  $('#res').innerHTML='<div class="card">A identificar…</div>';
  try{
    const o=await plantnet('identify/'+store.get('project','all'),files,'auto','Nenhuma espécie encontrada. Tenta uma foto mais próxima de folha ou flor.');
    if(!o){$('#res')&&($('#res').innerHTML='');return}
    current={thumb:o.thumb,results:o.j.results||[]};
    showResults();
  }catch(e){failCard('#res',e)}
}

async function diagnose(files){
  $('#dxres').innerHTML='<div class="card">A analisar…</div>';
  const organ=$('#organ').value;dxPlant=$('#dxp')?.value||'';
  try{
    const o=await plantnet('diseases/identify',files,organ,'Não reconheci nenhuma doença ou praga. Pode estar saudável, ou o problema não está na lista do Pl@ntNet (que ainda é limitada).');
    if(!o){$('#dxres')&&($('#dxres').innerHTML='');return}
    dx={thumb:o.thumb,date:today(),results:o.j.results||[],left:o.j.remainingIdentificationRequests};
    showDx();
  }catch(e){failCard('#dxres',e)}
}

function showResults(){
  const root=$('#res');if(!current||!root)return;
  if(!current.results.length){root.innerHTML='<div class="card">Sem resultados.</div>';return}
  root.innerHTML=`<img class="preview" src="${current.thumb}" alt="">`+current.results.map((x,i)=>{
    const sp=x.species,name=sp.commonNames?.[0]||sp.scientificNameWithoutAuthor,sci=sp.scientificNameWithoutAuthor;
    const img=x.images?.[0]?.url?.s||x.images?.[0]?.url?.m||'';
    return `<div class="card"><div class="row" style="align-items:flex-start">
      ${img?`<img class="thumb" src="${esc(img)}" alt="" loading="lazy" style="flex:none">`:''}
      <div style="flex:3"><b>${esc(name)}</b> <span class="score">${Math.round(x.score*100)}%</span><div class="mut"><i>${esc(sci)}</i> · ${esc(sp.family?.scientificNameWithoutAuthor||'')}</div>
      ${(sp.commonNames||[]).slice(1,4).map(c=>`<span class="mut">${esc(c)}</span>`).join(' · ')}</div></div>
      ${careBlock(sp.genus?.scientificNameWithoutAuthor)}
      <button class="btn" onclick="savePlant(${i})">+ Adicionar às minhas plantas</button></div>`}).join('')+
    `<p class="mut">Abaixo de ~50% de confiança, confirma com uma segunda foto (folha, flor ou fruto).</p>`;
}
function careBlock(genus){const c=careFor(genus);
  return `<div class="chips"><span>💧 a cada ${c.w} dias</span><span>☀️ ${esc(c.l)}</span></div><div class="mut">${esc(c.n)}</div>`}

window.savePlant=i=>{
  const x=current.results[i],sp=x.species,genus=sp.genus?.scientificNameWithoutAuthor||'';
  const plants=store.get('plants',[]);
  const p={id:Date.now().toString(36),name:sp.commonNames?.[0]||sp.scientificNameWithoutAuthor,sci:sp.scientificNameWithoutAuthor,genus,
    thumb:current.thumb,every:careFor(genus).w,last:today(),notes:'',added:today()};
  plants.push(p);
  if(store.set('plants',plants)){toast('Adicionada');tab='plants';render()}
};

function plantsView(){
  const plants=store.get('plants',[]).slice().sort((a,b)=>daysUntil(addDays(a.last,a.every))-daysUntil(addDays(b.last,b.every)));
  if(!plants.length)return '<div class="card">Ainda não tens plantas. Identifica uma e adiciona-a.</div>';
  return plants.map(p=>{const d=daysUntil(addDays(p.last,p.every));
    const s=d<0?`<span class="due">Atrasada ${-d} d</span>`:d===0?'<span class="due">Regar hoje</span>':`Regar em ${d} d`;
    return `<div class="card"><div class="row"><img class="thumb" src="${p.thumb}" alt="" style="flex:none"><div style="flex:3"><b>${esc(p.name)}</b><div class="mut"><i>${esc(p.sci)}</i></div><div>${s}</div>${p.health?.length?`<div class="mut">🩺 ${esc(p.health[0].name)} (${esc(p.health[0].date)})</div>`:''}</div></div>
    <button class="btn" onclick="water('${p.id}')">💧 Reguei</button>
    <button class="btn sec" onclick="editPlant('${p.id}')">Editar</button></div>`}).join('')+
    `<button class="btn sec" onclick="exportIcs()">📅 Exportar lembretes para o calendário</button>
     <p class="mut">O calendário do telemóvel avisa-te mesmo com a app fechada. Reimporta depois de alterar plantas.</p>`;
}
window.water=id=>{const ps=store.get('plants',[]);const p=ps.find(x=>x.id===id);if(p){p.last=today();store.set('plants',ps);render()}};
window.editPlant=id=>{
  const ps=store.get('plants',[]);const p=ps.find(x=>x.id===id);if(!p)return;
  $('#view').innerHTML=`<div class="card"><img class="preview" src="${p.thumb}" alt="">
   <label>Nome</label><input id="e_n" value="${esc(p.name)}">
   <label>Regar a cada (dias)</label><input id="e_e" type="number" min="1" max="90" value="${p.every}">
   <label>Última rega</label><input id="e_l" type="date" value="${p.last}">
   <label>Notas</label><textarea id="e_t" rows="3">${esc(p.notes)}</textarea>
   ${careBlock(p.genus)}
   <h2>🩺 Saúde</h2>${(p.health||[]).length?(p.health).map((h,k)=>`<div class="hist"><span class="mut">${esc(h.date)}</span> ${esc(h.name)} <span class="score">${h.score}%</span> <button class="x" onclick="delHealth('${id}',${k})" aria-label="Remover">✕</button></div>`).join(''):'<p class="mut">Sem diagnósticos guardados.</p>'}
   <button class="btn sec" onclick="dxFor('${id}')">🩺 Diagnosticar esta planta</button><br>
   <button class="btn" onclick="saveEdit('${id}')">Guardar</button><button class="btn sec" onclick="render()">Cancelar</button>
   <button class="btn warn" onclick="delPlant('${id}')">Apagar</button></div>`};
window.saveEdit=id=>{const ps=store.get('plants',[]);const p=ps.find(x=>x.id===id);
  p.name=$('#e_n').value.trim()||p.name;p.every=Math.max(1,+$('#e_e').value||p.every);p.last=$('#e_l').value||p.last;p.notes=$('#e_t').value;
  store.set('plants',ps);render()};
window.delPlant=id=>{if(confirm('Apagar esta planta?')){store.set('plants',store.get('plants',[]).filter(x=>x.id!==id));render()}};

window.exportIcs=()=>{
  const ps=store.get('plants',[]);const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const ev=ps.map(p=>{const start=addDays(p.last,p.every).replace(/-/g,'');
    return `BEGIN:VEVENT\r\nUID:${p.id}@verde\r\nDTSTAMP:${stamp}\r\nDTSTART;VALUE=DATE:${start}\r\nRRULE:FREQ=DAILY;INTERVAL=${p.every}\r\nSUMMARY:Regar ${p.name.replace(/[,;\n]/g,' ')}\r\nBEGIN:VALARM\r\nTRIGGER:PT9H\r\nACTION:DISPLAY\r\nDESCRIPTION:Regar\r\nEND:VALARM\r\nEND:VEVENT`}).join('\r\n');
  const ics=`BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Verde//PT\r\n${ev}\r\nEND:VCALENDAR`;
  dl('verde-rega.ics',new Blob([ics],{type:'text/calendar'}))};
function dl(name,blob){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)}

function dxView(){
  const ps=store.get('plants',[]);
  return `<div class="card"><p>Fotografa de perto a parte afetada: manchas, bolor, folhas enroladas, insetos. Várias fotos da mesma planta ajudam.</p>
  <label>Parte fotografada</label><select id="organ">${[['auto','Automático'],['leaf','Folha'],['fruit','Fruto'],['flower','Flor'],['bark','Caule / casca']].map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select>
  ${ps.length?`<label>Planta (opcional, para guardar no histórico)</label><select id="dxp"><option value="">—</option>${ps.map(p=>`<option value="${p.id}" ${p.id===dxPlant?'selected':''}>${esc(p.name)}</option>`).join('')}</select>`:''}
  <input id="df" type="file" accept="image/*" capture="environment" multiple hidden>
  <input id="dg" type="file" accept="image/*" multiple hidden>
  <button class="btn" onclick="df.click()">📷 Tirar foto</button><button class="btn sec" onclick="dg.click()">🖼️ Galeria</button>
  <div class="warnbox">Ajuda indicativa, não substitui um técnico. O Pl@ntNet ainda reconhece uma lista limitada de doenças e pragas.</div></div><div id="dxres"></div>`}
function showDx(){
  const root=$('#dxres');if(!dx||!root)return;
  if(!dx.results.length){root.innerHTML='<div class="card">Nada reconhecido.</div>';return}
  const ps=store.get('plants',[]),sel=$('#dxp');if(sel&&dxPlant)sel.value=dxPlant;
  root.innerHTML=`<img class="preview" src="${dx.thumb}" alt="">`+dx.results.map((x,i)=>{
    const img=x.images?.[0]?.url?.s||x.images?.[0]?.url?.m||'',pct=Math.round(x.score*100);
    return `<div class="card"><div class="row" style="align-items:flex-start">
      ${img?`<img class="thumb" src="${esc(img)}" alt="" loading="lazy" style="flex:none">`:''}
      <div style="flex:3"><b>${esc(x.description||x.name)}</b> <span class="score">${pct}%</span>
      <div class="mut">Código EPPO ${esc(x.name)} · <a href="https://gd.eppo.int/taxon/${encodeURIComponent(x.name)}" target="_blank" rel="noopener">saber mais</a></div>
      ${(x.images||[]).slice(1,4).map(m=>m.url?.s?`<img class="mini" src="${esc(m.url.s)}" alt="" loading="lazy">`:'').join('')}</div></div>
      ${ps.length?`<button class="btn sec" onclick="saveDx(${i})">📝 Guardar no histórico da planta</button>`:''}</div>`}).join('')+
    `<p class="mut">Compara as fotos de referência com a tua planta. Abaixo de ~30% é pouco fiável: tenta outra foto, mais próxima e com boa luz.${dx.left!=null?` Restam ${dx.left} pedidos hoje.`:''}</p>`;
}
window.saveDx=i=>{
  const id=$('#dxp')?.value;if(!id){toast('Escolhe a planta na lista acima');$('#dxp')?.focus();return}
  const ps=store.get('plants',[]),p=ps.find(x=>x.id===id),x=dx.results[i];if(!p)return;
  (p.health||=[]).unshift({date:dx.date,code:x.name,name:x.description||x.name,score:Math.round(x.score*100)});
  p.health=p.health.slice(0,20);
  if(store.set('plants',ps))toast('Guardado no histórico de '+p.name)};
window.dxFor=id=>{dxPlant=id;dx=null;tab='dx';render()};
window.delHealth=(id,k)=>{const ps=store.get('plants',[]),p=ps.find(x=>x.id===id);if(!p)return;p.health.splice(k,1);store.set('plants',ps);editPlant(id)};

function idView(){return `<div class="card"><p>Tira uma ou mais fotos (folha, flor, fruto). Fotos de órgãos diferentes melhoram o resultado.</p>
  <input id="f" type="file" accept="image/*" capture="environment" multiple hidden>
  <input id="g" type="file" accept="image/*" multiple hidden>
  <button class="btn" onclick="f.click()">📷 Tirar foto</button><button class="btn sec" onclick="g.click()">🖼️ Galeria</button></div><div id="res"></div>`}
function cfgView(){return `<div class="card"><label>Chave da API Pl@ntNet (grátis em my.plantnet.org)</label>
  <input id="k" type="password" autocomplete="off" value="${esc(store.get('key',''))}" placeholder="2b10…">
  <label>Flora</label><select id="p">${[['all','Mundial'],['weurope','Europa Ocidental'],['useful','Plantas úteis'],['weeds','Infestantes']].map(([v,t])=>`<option value="${v}" ${store.get('project','all')===v?'selected':''}>${t}</option>`).join('')}</select>
  <button class="btn" onclick="saveCfg()">Guardar</button>
  <p class="mut">A chave fica só neste dispositivo. Não a partilhes: a quota é de 500 identificações por dia por conta.</p></div>
  <div class="card"><b>Dados</b><p class="mut">Tudo é guardado neste telemóvel/navegador.</p>
  <button class="btn sec" onclick="exportJson()">⬇️ Exportar cópia</button><button class="btn sec" onclick="imp.click()">⬆️ Importar</button>
  <input id="imp" type="file" accept=".json" hidden></div>`}
window.saveCfg=()=>{store.set('key',$('#k').value.trim());store.set('project',$('#p').value);toast('Guardado')};
window.exportJson=()=>dl('verde-backup.json',new Blob([JSON.stringify({plants:store.get('plants',[]),key:undefined})],{type:'application/json'}));

function render(){
  document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('on',b.dataset.tab===tab));
  $('#view').innerHTML=tab==='id'?idView():tab==='dx'?dxView():tab==='plants'?plantsView():cfgView();
  if(tab==='id'){const h=e=>e.target.files.length&&identify(e.target.files);$('#f').onchange=h;$('#g').onchange=h;showResults()}
  if(tab==='dx'){const h=e=>e.target.files.length&&diagnose(e.target.files);$('#df').onchange=h;$('#dg').onchange=h;$('#dxp')&&($('#dxp').onchange=e=>dxPlant=e.target.value);showDx()}
  if(tab==='cfg')$('#imp').onchange=async e=>{try{const j=JSON.parse(await e.target.files[0].text());if(Array.isArray(j.plants)){store.set('plants',j.plants);toast('Importado')}}catch{toast('Ficheiro inválido')}};
  const due=store.get('plants',[]).filter(p=>daysUntil(addDays(p.last,p.every))<=0).length;
  const b=$('#badge');b.hidden=!due;b.textContent=`💧 ${due} para regar`;
}
window.render=render;
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;render()});
navigator.storage?.persist?.().catch(()=>{}); // pede ao navegador para não apagar os dados
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
render();
