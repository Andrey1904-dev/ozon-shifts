import {defaults,TODAY,valid,validCycleLength,RATE,dayStatus,statuses,money,shiftMonth,monthDays,summary,displayDate,toDate} from './model.mjs';
import {cloudEnabled,getSession,cloudLogin,cloudLogout,cloudMonth,cloudSetDay,cloudSetConfig,cloudLink} from './cloud.mjs';
import {latestRequest, watchCalendar} from './calendar-refresh.mjs';
import {authFlow, MIN_PASSWORD_LENGTH} from './auth-flow.mjs';
import {request,acceptSession,putSession} from './cloud.mjs';
const $=id=>document.getElementById(id);
const today=TODAY(), dateOpt={weekday:'long',day:'numeric',month:'long'};
let live=null, month=today.slice(0,7), active=today, busy=false, verified=false, loadedMonth=null, monthState='idle';
const calendarRequest=latestRequest();
function note(msg){$('alert').textContent=msg;}
function isCloud(){return cloudEnabled&&Boolean(getSession());}
function canSee(){return isCloud()&&verified;}
function monthReady(){return canSee()&&monthState==='ready'&&loadedMonth===month&&live!==null;}
function paintAccess(){
  const show=canSee();
  $('export').disabled=!monthReady();
  $('todayBtn').disabled=!monthReady();
  $('settingsBtn').disabled=!monthReady();
  $('privateView').hidden=!show;
  $('settingsBtn').hidden=!show;
  $('publicGate').hidden=show;
  $('authButtons').hidden=!cloudEnabled || isCloud();
  if(!show){
    $('days').replaceChildren();$('earned').textContent='';$('forecast').textContent='';$('worked').textContent='';$('planned').textContent='';$('todayStatus').textContent='';
    if($('dayDialog').open)$('dayDialog').close();
    if($('settingsDialog').open)$('settingsDialog').close();
  }
}
function current(){return live??{config:defaults(),overrides:{}};}
function render(){
  paintAccess();if(!canSee())return;
  const list=monthDays(month);
  $('monthLabel').textContent=displayDate(list[0],{month:'long',year:'numeric'}).replace(/ г\.$/,'');
  if(!monthReady()){
    const message=monthState==='error'?'Не удалось загрузить':'Загрузка…';
    $('earned').textContent=message;$('forecast').textContent=message;
    $('worked').textContent='';$('planned').textContent='';$('todayStatus').textContent=message;
    $('scheduleLabel').textContent='';$('setupHint').hidden=true;$('days').replaceChildren();
    return;
  }
  const {config,overrides}=current(), result=summary(month,config,overrides);
  $('earned').textContent=money(result.earned);$('forecast').textContent=money(result.planned);
  $('worked').textContent=result.worked+' отработано';$('planned').textContent=result.remaining+' ещё в плане';
  $('scheduleLabel').textContent=config.mode==='manual'?'РУЧНОЙ ГРАФИК':'ГРАФИК '+config.on+'/'+config.off;
  $('setupHint').hidden=config.mode==='manual'||valid(config.anchor);
  const tmp=document.createDocumentFragment(), offset=(toDate(list[0]).getUTCDay()+6)%7;
  for(let i=0;i<offset;i++){const blank=document.createElement('span');blank.setAttribute('aria-hidden','true');tmp.append(blank);}
  for(const k of list){
    const status=dayStatus(k,config,overrides), b=document.createElement('button');b.type='button';b.className='date '+status;
    b.dataset.day=k;b.setAttribute('aria-label',displayDate(k,dateOpt)+', '+statuses[status]);if(k===today)b.setAttribute('aria-current','date');
    b.append(String(Number(k.slice(-2))));
    if(status==='done'||status==='plan'){
      const marker=document.createElement('span');marker.className='marker';marker.textContent=status==='done'?'✓':'•';marker.setAttribute('aria-hidden','true');b.append(marker);
    }
    b.addEventListener('click',()=>openDay(k));tmp.append(b);
  }
  $('days').replaceChildren(tmp);
  const ts=dayStatus(today,config,overrides);
  $('todayStatus').textContent=(month!==today.slice(0,7)&&isCloud()?'Открой текущий месяц':statuses[ts]);
  $('todayBtn').textContent=ts==='done'?'Изменить отметку':'Отметить выход';
}
async function reload(){
  if(!isCloud()){calendarRequest.invalidate();verified=false;live=null;render();return;}
  const m=month,list=monthDays(m);
  monthState='loading';loadedMonth=null;live=null;note('');render();
  if(!verified)$('gateStatus').textContent='Загрузка…';
  await calendarRequest.run(
    ()=>cloudMonth(m,list[0],list.at(-1)),
    x=>{loadedMonth=m;monthState='ready';live={config:x.config??defaults(),overrides:x.overrides};verified=true;render();},
    e=>{
      monthState='error';loadedMonth=null;live=null;render();
      if(e.status===401||e.status===403||!getSession()){
        putSession(null);verified=false;live=null;paintAccess();
        $('gateStatus').textContent='Войди снова, чтобы открыть календарь.';
      }else if(!verified){
        $('gateStatus').textContent='Не удалось открыть календарь. Обнови страницу или попробуй позже.';
        $('authButtons').hidden=false;
      }else note('Не удалось обновить календарь: '+e.message);
    }
  );
}
function go(m){month=m;void reload();}
function openDay(k){
  if(busy||!monthReady())return;active=k;const x=current();
  $('dayTitle').textContent=displayDate(k,dateOpt);
  $('autoInfo').textContent='Сейчас: '+statuses[dayStatus(k,x.config,x.overrides)].toLowerCase()+'. Без ручной правки: '+statuses[dayStatus(k,x.config,{})].toLowerCase()+'.';
  $('dayDialog').querySelector('[data-choice="done"]').disabled=k>today;
  $('dayDialog').showModal();
}
async function setDay(v){
  if(busy||!monthReady()||v==='done'&&active>today)return;
  busy=true;const date=active;
  try{
    calendarRequest.invalidate();await cloudSetDay(date,v);
    $('dayDialog').close();await reload();
    $('days').querySelector('[data-day="'+date+'"]')?.focus({preventScroll:true});
    note(v==='auto'?'Возвращено по графику':statuses[v]+' · сохранено');
  }catch(e){$('autoInfo').textContent='Не удалось сохранить: '+e.message;}finally{busy=false;}
}
function showScheduleError(message=''){
  $('scheduleError').textContent=message;
  $('scheduleError').hidden=!message;
}
const cycleFields=[$('on'),$('off')];
const cycleError='Укажи рабочие и выходные дни целыми числами от 1 до 31.';
for(const field of cycleFields){
  field.addEventListener('invalid',()=>showScheduleError(cycleError));
  field.addEventListener('input',()=>showScheduleError());
}
function modeFields(){
  showScheduleError();
  const value=$('mode').value;
  $('anchorField').hidden=value==='manual';$('anchor').required=value!=='manual';
  $('customFields').hidden=value!=='custom';$('on').disabled=value!=='custom';$('off').disabled=value!=='custom';
}
function settings(){
  if(!monthReady())return;
  const x=current().config;
  $('mode').value=x.mode==='manual'?'manual':x.on===2&&x.off===2?'two':'custom';
  $('anchor').value=x.anchor||today;$('on').value=x.on;$('off').value=x.off;modeFields();$('settingsDialog').showModal();
}
$('prev').onclick=()=>go(shiftMonth(month,-1));$('next').onclick=()=>go(shiftMonth(month,1));$('current').onclick=()=>go(today.slice(0,7));
$('todayBtn').onclick=async()=>{if(month!==today.slice(0,7)){month=today.slice(0,7);await reload();}openDay(today);};
$('settingsBtn').onclick=$('setupBtn').onclick=settings;$('mode').onchange=modeFields;$('closeSettings').onclick=()=>$('settingsDialog').close();
$('dayDialog').querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>void setDay(b.dataset.choice));
$('scheduleForm').onsubmit=async e=>{
  e.preventDefault();if(busy||!monthReady())return;const m=$('mode').value,anchor=$('anchor').value;
  const [on,off]=cycleFields.map(field=>field.valueAsNumber);
  if(m==='custom'&&![on,off].every(validCycleLength)){
    showScheduleError(cycleError);return;
  }
  if(m!=='manual'&&!valid(anchor))return;
  const x={mode:m==='manual'?'manual':'cycle',anchor:m==='manual'?'':anchor,on:m==='custom'?on:2,off:m==='custom'?off:2};
  busy=true;
  try{
    calendarRequest.invalidate();await cloudSetConfig(x);
    $('settingsDialog').close();await reload();note('График сохранён');
  }catch(e){note('Не удалось сохранить график: '+e.message);$('settingsDialog').close();}finally{busy=false;}
};
$('export').onclick=()=>{
  if(!monthReady())return;
  const {config,overrides}=current();
  const data=['Дата;Статус;Начислено, руб.',...monthDays(month).map(k=>{const s=dayStatus(k,config,overrides);return k+';'+statuses[s]+';'+(s==='done'?RATE:0);})].join('\r\n');
  const u=URL.createObjectURL(new Blob(['\uFEFF',data],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=u;a.download='ozon-'+month+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);
};
if(cloudEnabled){
  const registration=authFlow({request,accept:acceptSession,storage:sessionStorage});
  const area=document.createElement('section');area.className='quick';
  area.innerHTML='<div><strong>Общий календарь</strong><p id="cloudLabel"></p></div><div class="cloudbuttons"><button id="linkBtn" type="button" class="quiet" hidden>Telegram</button><button id="logoutBtn" type="button" class="quiet" hidden>Выйти</button></div>';
  $('export').closest('footer').before(area);
  const auth=document.createElement('dialog');auth.id='authDialog';
  auth.innerHTML='<form class="dialogbox"><div class="dhead"><h2 id="authTitle">Вход в календарь</h2><button type="button" id="closeAuth" class="quiet close" aria-label="Закрыть">×</button></div><label>Почта<input type="email" autocomplete="username" required></label><label>Пароль<input type="password" autocomplete="current-password" required maxlength="128"></label><p id="authReceipt" class="auth-receipt" role="status" hidden></p><p id="authInfo" role="status">Локальные записи не переносятся автоматически.</p><button id="authSubmit">Войти</button></form>';
  document.body.append(auth);
  function paint(){
    const on=isCloud();$('linkBtn').hidden=!on;$('logoutBtn').hidden=!on;
    $('gateStatus').textContent=on?'Открываем твой календарь…':'График и статистика закрыты без входа.';paintAccess();
    $('cloudLabel').textContent=on?'Выполнен вход':'Войди, чтобы связать сайт с ботом';
  }
  let intent='login';
  function openAuth(next,info=''){
    intent=next;const signup=intent==='signup';
    $('authTitle').textContent=signup?'Создать аккаунт':'Вход в календарь';
    $('authSubmit').textContent=signup?'Зарегистрироваться':'Войти';
    const pw=auth.querySelector('input[type=password]');
    pw.value='';pw.autocomplete=signup?'new-password':'current-password';pw.minLength=signup?MIN_PASSWORD_LENGTH:1;$('authReceipt').hidden=true;$('authReceipt').textContent='';
    $('authInfo').textContent=info||(signup?`Пароль от ${MIN_PASSWORD_LENGTH} символов. Подтверди почту по ссылке из письма.`:'Локальные записи не переносятся автоматически.');
    if(!auth.open)auth.showModal();
  }
  $('loginBtn').onclick=()=>openAuth('login');$('registerBtn').onclick=()=>openAuth('signup');$('closeAuth').onclick=()=>auth.close();
  auth.querySelector('form').onsubmit=async e=>{
    e.preventDefault();if(busy)return;busy=true;
    const [email,pw]=auth.querySelectorAll('input');
    const formIntent=intent;
    $('authSubmit').disabled=true;
    try{
      if(formIntent==='signup'){
        const callback=new URL(location.pathname,location.origin);callback.searchParams.set('confirm','1');
        await registration.signup(email.value.trim(),pw.value,callback.href);
        const receipt='Проверь почту: письмо со ссылкой для подтверждения регистрации.';
        if(auth.open){
          openAuth('login','После перехода по ссылке можно войти. Если письма нет, проверь «Спам».');
          $('authReceipt').textContent=receipt;$('authReceipt').hidden=false;
        }else note(receipt);
      }else{await cloudLogin(email.value.trim(),pw.value);pw.value='';auth.close();paint();await reload();}
    }catch(e){$('authInfo').textContent=e.message;}finally{$('authSubmit').disabled=false;busy=false;}
  };
  $('logoutBtn').onclick=async()=>{if(busy)return;calendarRequest.invalidate();busy=true;verified=false;live=null;note('');paintAccess();try{await cloudLogout();}catch{}finally{busy=false;paint();await reload();}};
  $('linkBtn').onclick=async()=>{
    const b=$('linkBtn'),user=getSession()?.user.id;
    b.disabled=true;const old=$('cloudPair');old?.remove();
    const stillActive=()=>canSee()&&getSession()?.user.id===user;
    try{
      const url=await cloudLink();
      if(!stillActive())return;
      if(!url){note('Имя бота ещё не настроено.');return;}
      const a=document.createElement('a');a.href=url;a.rel='noreferrer';a.id='cloudPair';a.textContent='Открыть бота в Telegram';$('cloudLabel').replaceChildren(a);
      note('Ссылка одноразовая, действует 10 минут. В напоминаниях есть дружеский мат; их можно выключить в боте.');
    }catch(e){if(stillActive())note(e.message);}finally{b.disabled=false;}
  };paint();
  const url=new URL(location.href);
  if(url.searchParams.get('confirm')==='1'){
    const code=url.searchParams.get('code'), failure=url.searchParams.get('error')||new URLSearchParams(url.hash.slice(1)).get('error');
    history.replaceState(null,'',url.pathname);
    if(failure){openAuth('login','Не получилось подтвердить адрес. Проверь письмо или попробуй войти.');}
    else if(code){
      void registration.complete(code).then(active=>{
        paint();if(active){void reload();note('Почта подтверждена. Теперь выбери свой график.');}
        else openAuth('login','Теперь можно войти с почтой и паролем.');
      }).catch(()=>openAuth('login','Автовход не сработал. Попробуй войти с почтой и паролем.'));
    }else if(!isCloud())openAuth('login','Если адрес подтверждён, войди с почтой и паролем.');
  }
  watchCalendar(document,window,()=>isCloud()&&!busy,reload);
}
render();void reload();
