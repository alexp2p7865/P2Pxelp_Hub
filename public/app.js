const tg = window.Telegram?.WebApp;
tg?.ready(); tg?.expand();
const initData = tg?.initData || '';
const $ = id => document.getElementById(id);
let access = {isMember:false,isAdmin:false};
let posts = [];
let filter = 'Все';
const safe = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(url, options={}) {
  const headers = {...(options.headers||{}), 'x-telegram-init-data':initData};
  return fetch(url,{...options,headers});
}
function showPage(id) {
  $(‘loading’).classList.add(‘hidden’);
  document.querySelectorAll('.page').forEach(p=>p.classList.add('hidden'));
  $(id)?.classList.remove('hidden');
  document.querySelectorAll('.bottom-nav button').forEach(b=>b.classList.toggle('selected',b.dataset.tab===id));
  if(id==='materials') renderPosts();
  if(id==='admin') renderAdmin();
}
function openStrategyCategory(category) {
showPage('strategies');
const section = document.getElementById('strategies');
const content = document.getElementById('strategyContent');
if (!section || !content) return;

const chooser = section.querySelector('.content-card');
if (chooser) chooser.classList.add('hidden');

content.classList.remove('hidden');
content.innerHTML = `
<button class="back-btn" onclick="closeStrategyCategory()">← Назад</button>
<h2>${category === 'local' ? 'Связки' : 'Связки международные'}</h2>
<div id="strategyPosts"></div>
`;
}

function closeStrategyCategory() {
const section = document.getElementById('strategies');
const content = document.getElementById('strategyContent');
if (!section || !content) return;

content.classList.add('hidden');
section.querySelector('.content-card').classList.remove('hidden');
}
const safetyLessons = [
{
title: 'Основы безопасной P2P-торговли',
text: 'Перед каждой сделкой проверяй условия объявления, имя контрагента и реквизиты. Не торопись подтверждать оплату. Отпускай криптовалюту только после фактического поступления денег.'
},
{
title: 'Поддельные платежи и чеки',
text: 'Не доверяй скриншотам, SMS и присланным квитанциям. Самостоятельно открой банковское приложение и проверь поступление денег. Не принимай чеки и обещания перевода через ESCROW.'
},
{
title: 'Апелляции и спорные ситуации',
text: 'Если возник спор, не отменяй ордер и не соглашайся на взаимную отмену под давлением. Сохрани переписку и подтверждения платежей. Обратись в поддержку платформы через официальный интерфейс.'
},
{
title: 'Фишинг и поддельная поддержка',
text: 'Не переходи по подозрительным ссылкам и не сообщай коды входа. Сотрудники поддержки не должны просить переводить им криптовалюту. Проверяй адрес сайта и отправителя письма.'
},
{
title: 'Посредники и схемы с участниками',
text: 'Не проводи сделки через третьих лиц. Имя отправителя платежа должно совпадать с именем контрагента на платформе. Не используй чужие реквизиты.'
},
{
title: 'Другие схемы мошенничества',
text: 'Остерегайся просьб отменить ордер после оплаты, подозрительных наличных сделок и обещаний лёгкого заработка. Не отправляй деньги ради получения бонусов или выигрышей.'
},
{
title: 'Практика защиты сделки',
text: 'Перед обменом проверь профиль контрагента, условия объявления, реквизиты и сумму. Во время сделки сохраняй подтверждения. После оплаты проверь фактическое поступление средств.'
}
];

function openSafetyModule(index) {
const content = document.getElementById('safetyModuleContent');
if (!content || !safetyLessons[index]) return;

const lesson = safetyLessons[index];
content.classList.remove('hidden');  

content.innerHTML = `<button class="back-btn" onclick="closeSafetyModule()">← Назад к модулям</button><h2>${lesson.title}</h2><p>${lesson.text}</p>`;
content.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeSafetyModule() {
const content = document.getElementById('safetyModuleContent');
if (content) {
content.classList.add('hidden');
content.innerHTML = '';
}
}
function showGate(message='') { $('loading').classList.add('hidden'); $('gate').classList.remove('hidden'); $('gateMsg').textContent=message; }
async function checkAccess() {
$('gateMsg').textContent = 'Проверяем подписку…';

try {
const controller = new AbortController();
const timer = setTimeout(() => controller.abort(), 15000);

let r;
try {
  r = await api('/api/access', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ initData }),
    signal: controller.signal
  });
} finally {
  clearTimeout(timer);
}

const d = await r.json();
if (!r.ok) throw new Error(d.error || 'Не удалось проверить доступ');

access = d;
$('gate').classList.add('hidden');
$('loading').classList.add('hidden');


if (access.isAdmin) $('adminTop').classList.remove('hidden');
await loadPosts();} catch (e) {
showGate(e.name === 'AbortError'
? 'Сервер не ответил за 15 секунд. Попробуйте ещё раз.'
: e.message);
}
}
async function loadPosts(){try{const r=await fetch('/api/posts');posts=await r.json();renderPosts();renderAdmin()}catch{posts=[]}}
function renderPosts(){
  const q=($('search')?.value||'').toLowerCase();
  const list=posts.filter(p=>(filter==='Все'||p.category===filter)&&(`${p.title} ${p.description} ${p.body}`).toLowerCase().includes(q));
  $('postList').innerHTML=list.length?list.map((p,i)=>`<button class="post-item" data-post="${p.id}"><span class="post-num">${String(i+1).padStart(2,'0')}</span><span><b>${safe(p.title)}</b><small>${safe(p.description||p.category)}</small></span><span class="arrow">›</span></button>`).join(''):'<div class="content-card"><p>Материалов пока нет. Новые уроки появятся здесь.</p></div>';
  document.querySelectorAll('[data-post]').forEach(b=>b.onclick=()=>openPost(Number(b.dataset.post)));
}
function openPost(id){const p=posts.find(x=>x.id===id);if(!p)return;$('modalContent').innerHTML=`<h2>${safe(p.title)}</h2><small class="muted">${safe(p.category)}</small><p>${safe(p.description)}</p><p>${safe(p.body).replace(/\n/g,'<br>')}</p>${(p.media||[]).map(src=>src.match(/\.(mp4|mov|webm)$/i)?`<video class="modal-media" controls src="${safe(src)}"></video>`:`<img class="modal-media" src="${safe(src)}">`).join('')}`;$('modal').classList.remove('hidden')}
function renderAdmin(){
  if(!access.isAdmin)return;
  $('adminPosts').innerHTML=posts.length?posts.map(p=>`<div class="admin-row"><span>${safe(p.title)}</span><button data-delete="${p.id}">Удалить</button></div>`).join(''):'<p class="muted">Публикаций пока нет.</p>';
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{if(!confirm('Удалить публикацию?'))return;const r=await api('/api/posts/'+b.dataset.delete,{method:'DELETE'});if(r.ok)loadPosts();else alert((await r.json()).error||'Ошибка')});
}
document.querySelectorAll('[data-tab]').forEach(b => {
  b.addEventListener('click', () => {
    const tab = b.dataset.tab;
    if (tab === 'searchTab') {
      showPage('materials');
      $('search').focus();
    } else {
      showPage(tab);
    }
  });
});
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===b));renderPosts()});
$('search').addEventListener('input',renderPosts);
$('checkAccess').onclick=checkAccess;
$('adminTop').onclick=()=>showPage('admin');
$('closeModal').onclick=()=>$('modal').classList.add('hidden');
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').classList.add('hidden')};
const tasks=['Проверил репутацию и историю контрагента','Сверил сумму, курс и условия','Использую только собственные реквизиты','Проверил адрес сайта и защиту аккаунта','Сохранил подтверждения операции'];
$('checklist').innerHTML=tasks.map((t,i)=>`<label style="display:flex;gap:10px;align-items:center;color:#ddd;margin:12px 0"><input type="checkbox" style="accent-color:#e8c36c;width:18px;height:18px">${t}</label>`).join('');
$('postForm').addEventListener('change',e=>{if(e.target.name!=='media')return;const files=[...e.target.files];$('preview').innerHTML=files.map(f=>{const u=URL.createObjectURL(f);return f.type.startsWith('video')?`<video src="${u}" controls></video>`:`<img src="${u}">`}).join('')});
$('postForm').addEventListener('submit',async e=>{e.preventDefault();if(!access.isAdmin)return;const fd=new FormData(e.target);fd.append('initData',initData);$('adminMsg').textContent='Публикуем…';try{const r=await fetch('/api/posts',{method:'POST',headers:{'x-telegram-init-data':initData},body:fd});const d=await r.json();if(!r.ok)throw new Error(d.error||'Ошибка');e.target.reset();$('preview').innerHTML='';$('adminMsg').textContent='Материал опубликован.';await loadPosts()}catch(err){$('adminMsg').textContent=err.message}});
checkAccess();
