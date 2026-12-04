export const RATE=2000;
export const statuses={auto:'По графику',plan:'Смена',off:'Выходной',done:'Отработано',none:'Не задано'};
export const TODAY=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Yekaterinburg'}).format(new Date());
export const money=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
export const toDate=k=>new Date(k+'T00:00:00Z');
export const iso=d=>d.toISOString().slice(0,10);
export const valid=k=>typeof k==='string'&&/^20\d\d-\d\d-\d\d$/.test(k)&&Number.isFinite(+toDate(k))&&iso(toDate(k))===k;
export const validCycleLength=n=>Number.isInteger(n)&&n>=1&&n<=31;
export const defaults=()=>({mode:'cycle',anchor:'',on:2,off:2});
export function dayStatus(k,config,overrides){
  if(Object.hasOwn(overrides,k)) return overrides[k];
  if(config.mode==='manual'||!valid(config.anchor))return 'none';
  const diff=(toDate(k)-toDate(config.anchor))/86400000;
  if(diff<0)return 'none';
  const cycle=config.on+config.off;
  return diff%cycle<config.on?'plan':'off';
}
export const monthKey=d=>iso(d).slice(0,7);
export function shiftMonth(month,step){const d=toDate(month+'-01');d.setUTCMonth(d.getUTCMonth()+step);return monthKey(d);}
export function monthDays(month){
  const first=toDate(month+'-01'), days=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  return [...Array(days)].map((_,i)=>month+'-'+String(i+1).padStart(2,'0'));
}
export function summary(month,config,overrides){
  let earned=0,planned=0,worked=0,remaining=0;
  for(const k of monthDays(month)){
    const state=dayStatus(k,config,overrides);
    if(state==='done'){earned+=RATE;worked++;}
    if(state==='plan')remaining++;
  }
  planned=(worked+remaining)*RATE;
  return {earned,planned,worked,remaining};
}
export function displayDate(k,options){return new Intl.DateTimeFormat('ru-RU',{timeZone:'UTC',...options}).format(toDate(k));}
