export function latestRequest(){
  let generation=0;
  return {
    invalidate(){generation++;},
    async run(load,apply,report){
      const request=++generation;
      try{
        const result=await load();
        if(request===generation)apply(result);
      }catch(error){
        if(request===generation)report(error);
      }
    }
  };
}

export function watchCalendar(document,window,canRefresh,refresh){
  let pending=false;
  async function check(){
    if(document.visibilityState!=='visible'||!canRefresh()||pending)return;
    pending=true;
    try{await refresh();}
    finally{pending=false;}
  }
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  window.setInterval(check,30000);
}
