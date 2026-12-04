import {CLOUD} from './cloud-config.mjs';
export const cloudEnabled=/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(CLOUD.url)&&CLOUD.key.startsWith('sb_publishable_');
const sessionKey='ozon-shifts.cloud.v1';
let sessionRevision=0;
export function getSession(){try{return JSON.parse(sessionStorage.getItem(sessionKey));}catch{return null;}}
export function putSession(value){sessionRevision++;if(value) sessionStorage.setItem(sessionKey,JSON.stringify(value));else sessionStorage.removeItem(sessionKey);}
export async function request(path,{method='GET',body,bearer,prefer}={}){
  if(!cloudEnabled)throw Error('Облако пока не подключено');
  const headers={'apikey':CLOUD.key,'Content-Type':'application/json'};
  if(bearer)headers.Authorization='Bearer '+bearer;
  if(prefer)headers.Prefer=prefer;
  const r=await fetch(CLOUD.url+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  if(!r.ok){
    let payload={};try{payload=await r.json();}catch{}
    const error=new Error(r.status===401?'Нужно снова войти':'Запрос не выполнен ('+r.status+')');
    error.code=payload.error_code||payload.code||'';error.status=r.status;throw error;
  }
  if(r.status!==204){const raw=await r.text();return raw?JSON.parse(raw):null;}
}
export function acceptSession(value){
  if(!value?.user?.id||!value.access_token||!value.refresh_token||!value.expires_in)throw Error('Не удалось создать сессию');
  if(!value.user.email_confirmed_at)throw Error('Сначала подтверди почту по ссылке из письма.');
  value.expires_at=Date.now()/1000+value.expires_in;
  putSession(value);
}
export async function cloudLogin(email,password){
  let value;
  try { value=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}}); }
  catch(e) { if(e.code==='email_not_confirmed')throw Error('Сначала подтверди почту по ссылке из письма.'); if(e.code==='invalid_credentials')throw Error('Неверная почта или пароль.'); throw e; }
  acceptSession(value);
}
export async function cloudLogout(){
  const current=getSession();
  putSession(null);
  if(current)await request('/auth/v1/logout?scope=local',{method:'POST',bearer:current.access_token});
}
let pendingRefresh;
async function session(){
  const s=getSession();
  if(!s?.user?.id)throw Error('Сначала войди в аккаунт');
  if(s.expires_at>Date.now()/1000+60)return s;
  const revision=sessionRevision;
  if(pendingRefresh?.revision===revision)return pendingRefresh.promise;
  const refresh={revision,promise:(async()=>{
    try{
      const value=await request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:s.refresh_token}});
      if(revision!==sessionRevision)throw Error('Сессия уже сменилась');
      acceptSession(value);
      return value;
    }catch(error){
      if(revision===sessionRevision)putSession(null);
      throw error;
    }finally{
      if(pendingRefresh?.revision===revision)pendingRefresh=null;
    }
  })()};
  pendingRefresh=refresh;
  return refresh.promise;
}
const encode=k=>encodeURIComponent(k);
async function rest(path,opts={}){
  const s=await session();return request('/rest/v1/'+path,{...opts,bearer:s.access_token});
}
export async function cloudMonth(month,from,to){
  const [settings,days]=await Promise.all([rest('oz_settings?select=mode,anchor,on_days,off_days'),rest('oz_shifts?select=day,status&day=gte.'+encode(from)+'&day=lte.'+encode(to))]);
  const x=settings[0];
  return {config:x?{mode:x.mode,anchor:x.anchor??'',on:x.on_days,off:x.off_days}:null,overrides:Object.fromEntries(days.map(r=>[r.day,r.status]))};
}
export async function cloudSetDay(day,status){
  const s=await session();
  if(status==='auto')return rest('oz_shifts?day=eq.'+encode(day),{method:'DELETE'});
  return rest('oz_shifts?on_conflict=user_id,day',{method:'POST',body:{user_id:s.user.id,day,status},prefer:'resolution=merge-duplicates,return=minimal'});
}
export async function cloudSetConfig(x){
  const s=await session();
  return rest('oz_settings?on_conflict=user_id',{method:'POST',body:{user_id:s.user.id,mode:x.mode,anchor:x.anchor||null,on_days:x.on,off_days:x.off},prefer:'resolution=merge-duplicates,return=minimal'});
}
export async function cloudLink(){
  const s=await session();
  const code=[...crypto.getRandomValues(new Uint8Array(24))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code)))].map(x=>x.toString(16).padStart(2,'0')).join('');
  await rest('oz_pairings',{method:'POST',body:{user_id:s.user.id,code_hash:hash}});
  return /^\w{5,32}$/.test(CLOUD.bot)?'https://t.me/'+CLOUD.bot+'?start='+code:'';
}
