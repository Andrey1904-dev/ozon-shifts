import {TODAY,valid,money,defaults,monthDays,summary,dayStatus,statuses,shiftMonth,displayDate} from './model.mjs';
const dateLabel={day:'numeric',month:'long',weekday:'short'};
const btn=(text,callback_data)=>({text,callback_data});
const keyboard=(...inline_keyboard)=>({inline_keyboard});
const home=()=>keyboard([btn('Отметить выход','act:today'),btn('Календарь','act:cal')],[btn('Заработок','act:money'),btn('Помощь','act:help')],[btn('Напоминания','act:remind')]);
export const checkMonth=m=>/^20\d\d-(0[1-9]|1[012])$/.test(m);
export function equalSecret(a,b){
  if(typeof a!=='string'||typeof b!=='string'||!b.length||a.length!==b.length)return false;
  let compare=0;for(let i=0;i<b.length;i++)compare|=a.charCodeAt(i)^b.charCodeAt(i);return compare===0;
}
export async function makeHash(code){
  const u=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)));return [...u].map(i=>i.toString(16).padStart(2,'0')).join('');
}
export async function handle(update,{db,send,answer,today=TODAY}){
  const cb=update.callback_query, msg=cb?.message??update.message, who=cb?.from??msg?.from;
  if(msg?.chat?.type!=='private'||!Number.isSafeInteger(who?.id)||who.id!==msg.chat.id)return;
  if(cb?.id)await answer(cb.id);
  const chat=msg.chat.id, reply=(text,markup=home())=>send(chat,text,markup), now=today(), cm=now.slice(0,7);
  const text=typeof msg.text==='string'?msg.text.trim():'', data=typeof cb?.data==='string'?cb.data:'';
  const start=/^\/start(?:@\w+)?(?: ([0-9a-f]{48}))?$/.exec(text);
  if(!cb&&start?.[1]){
    const linked=await db.pair(await makeHash(start[1]),who.id);
    return reply(linked?'Подключено. Смены и заработок общие с сайтом.':'Не удалось привязать. Ссылка уже использована, истекла или аккаунт связан с другим Telegram.');
  }
  const uid=await db.user(who.id);
  if(!uid)return reply('Войди на сайте, нажми «Telegram» и открой одноразовую ссылку. В группах бот не работает.',keyboard());
  async function get(m){const x=await db.month(uid,m);return {config:x.config??defaults(),overrides:x.overrides};}
  async function edit(day){
    const x=await get(day.slice(0,7)), status=dayStatus(day,x.config,x.overrides);
    const options=[[btn('В план','set:plan:'+day),btn('Выходной','set:off:'+day)],[btn('По графику','set:auto:'+day),btn('К календарю','cal:'+day.slice(0,7))]];
    if(day<=now)options.unshift([btn('Отработано · 2 000 ₽','set:done:'+day)]);
    return reply(displayDate(day,dateLabel)+': '+statuses[status],keyboard(...options));
  }
  async function calendar(month){
    const x=await get(month), list=monthDays(month), week=[];
    const offset=(new Date(list[0]+'T00:00:00Z').getUTCDay()+6)%7, all=Array.from({length:offset},()=>btn('·','skip'));
    for(const day of list){const status=dayStatus(day,x.config,x.overrides);
      all.push(btn(day.slice(-2)+(status==='done'?' ✓':status==='plan'?' •':status==='off'?' –':''),'day:'+day));
    }
    for(let n=0;n<all.length;n+=7)week.push(all.slice(n,n+7));
    const a=shiftMonth(month,-1), b=shiftMonth(month,1), nav=[];
    if(checkMonth(a))nav.push(btn('Назад','cal:'+a));
    nav.push(btn('Заработок','money:'+month));
    if(checkMonth(b))nav.push(btn('Дальше','cal:'+b));
    return reply(displayDate(list[0],{month:'long',year:'numeric'})+'\nПн · Вт · Ср · Чт · Пт · Сб · Вс\n✓ отработано, • по плану, – выходной. Нажми на дату.',keyboard(...week,nav));
  }
  async function balance(month){
    const x=await get(month), s=summary(month,x.config,x.overrides);
    return reply(displayDate(month+'-01',{month:'long',year:'numeric'})+'\nОтработано: '+s.worked+' · '+money(s.earned)+'\nЕщё по плану: '+s.remaining+'\nВсего по плану: '+money(s.planned));
  }
  if(cb){
    const [kind,p,q]=data.split(':');
    if(kind==='skip')return;
    if(kind==='act'){
      if(p==='today')return edit(now);
      if(p==='cal')return calendar(cm);
      if(p==='money')return balance(cm);
      if(p==='remind')return reply('Напоминания перед сменой, в 20:00 по Екатеринбургу.',keyboard([btn('Включить','remind:on'),btn('Выключить','remind:off')]));
    }
    if(kind==='remind'&&['on','off'].includes(p)){
      await db.toggle(who.id,p==='on');return reply(p==='on'?'Вечерние напоминания включены.':'Вечерние напоминания выключены.');
    }
    if(kind==='cal'&&checkMonth(p))return calendar(p);
    if(kind==='money'&&checkMonth(p))return balance(p);
    if(kind==='day'&&valid(p))return edit(p);
    if(kind==='set'&&['plan','off','auto','done'].includes(p)&&valid(q)){
      if(p==='done'&&q>now)return reply('Будущую смену можно только запланировать.');
      await db.set(uid,q,p);return edit(q);
    }
  }else{
    const command=text.split(/\s+/)[0].split('@')[0];
    const value=text.split(/\s+/)[1]??'';
    if(command==='/today')return edit(now);
    if(command==='/calendar')return calendar(checkMonth(value)?value:cm);
    if(command==='/month')return balance(checkMonth(value)?value:cm);
    if(command==='/shift')return valid(value)?edit(value):reply('Укажи дату: /shift ГГГГ-ММ-ДД');
    if(command==='/unlink'){await db.unlink(who.id);return reply('Telegram отвязан. Смены на сайте сохранены.',keyboard());}
  }
  return reply('Смены Ozon · 2 000 ₽ за выход.\n/calendar — календарь\n/today — сегодня\n/month — итог месяца\n/shift ГГГГ-ММ-ДД — редактировать дату\n/unlink — отвязать Telegram');
}
