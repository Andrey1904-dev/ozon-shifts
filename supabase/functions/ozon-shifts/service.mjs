import {handle,equalSecret} from './bot.mjs';
import {monthDays} from './model.mjs';
import {runReminders} from './reminders.mjs';
export const equalsSafe=equalSecret;
function connect({url,key,token}){
  async function dbreq(path,{method='GET',body,prefer}={}){
    const headers={apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'};
    if(prefer)headers.Prefer=prefer;
    const r=await fetch(url+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    if(!r.ok)throw Error('Database request failed');
    if(r.status===204)return;
    const text=await r.text();return text?JSON.parse(text):undefined;
  }
  async function tg(method,body){
    const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result=await r.json();
    if(r.status===429||result.error_code===429){
      const error=Error('Telegram rate limit');
      error.retryAfter=result.parameters?.retry_after;
      throw error;
    }
    if(!r.ok||!result.ok)throw Error('Telegram request failed');
  }
  const db={
    pair:(hash,id)=>dbreq('rpc/oz_consume_pairing',{method:'POST',body:{p_hash:hash,p_tg:id}}),
    async user(id){const rows=await dbreq('oz_links?select=user_id&tg_user_id=eq.'+id);return rows[0]?.user_id;},
    toggle:(id,enabled)=>dbreq('oz_links?tg_user_id=eq.'+id,{method:'PATCH',body:{reminders_enabled:enabled}}),
    unlink:id=>dbreq('rpc/oz_unlink_telegram',{method:'POST',body:{p_tg:id}}),
    async month(id,m){
      const list=monthDays(m), user=encodeURIComponent(id);
      const [settings,days]=await Promise.all([
        dbreq('oz_settings?select=mode,anchor,on_days,off_days&user_id=eq.'+user),
        dbreq('oz_shifts?select=day,status&user_id=eq.'+user+'&day=gte.'+list[0]+'&day=lte.'+list.at(-1))
      ]);
      const s=settings[0];
      return {config:s?{mode:s.mode,anchor:s.anchor??'',on:s.on_days,off:s.off_days}:null,overrides:Object.fromEntries(days.map(r=>[r.day,r.status]))};
    },
    set:(id,day,status)=>status==='auto'?dbreq('oz_shifts?user_id=eq.'+encodeURIComponent(id)+'&day=eq.'+day,{method:'DELETE'}):dbreq('oz_shifts?on_conflict=user_id,day',{method:'POST',body:{user_id:id,day,status},prefer:'resolution=merge-duplicates,return=minimal'})
  };
  return {db,dbreq,tg};
}
export async function handler(update,config){
  const {db,tg}=connect(config);
  return handle(update,{db,send:(id,text,reply_markup)=>tg('sendMessage',{chat_id:id,text,reply_markup}),answer:id=>tg('answerCallbackQuery',{callback_query_id:id}).catch(()=>{})});
}

export async function reminderHandler(day,config){
  const {db,dbreq,tg}=connect(config);
  return runReminders({
    day,
    list:offset=>dbreq('oz_links?select=tg_user_id,user_id&reminders_enabled=eq.true&order=tg_user_id.asc&limit=100&offset='+offset),
    lookup:(id,d)=>db.month(id,d.slice(0,7)),
    claim:(id,d)=>dbreq('rpc/oz_claim_reminder',{method:'POST',body:{p_uid:id,p_day:d}}),
    async stillLinked(user){
      const rows=await dbreq('oz_links?select=tg_user_id&reminders_enabled=eq.true'
        +'&user_id=eq.'+encodeURIComponent(user.user_id)+'&tg_user_id=eq.'+user.tg_user_id);
      return rows.length===1;
    },
    send:(id,text)=>tg('sendMessage',{chat_id:id,text}),
    report:()=>console.warn('Ozon shift reminder failed without exposing account or message data')
  });
}
