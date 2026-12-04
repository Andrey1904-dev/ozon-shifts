import {equalsSafe, handler, reminderHandler} from './service.mjs';
import {localTime} from './reminders.mjs';

Deno.serve(async (req:Request) => {
  if(req.method!=='POST')return new Response('Method not allowed',{status:405});
  const cron=req.headers.get('X-Ozon-Reminder-Secret');
  const reminder=cron!==null;
  const secret=reminder?Deno.env.get('OZON_REMINDER_CRON_SECRET'):Deno.env.get('OZON_TELEGRAM_WEBHOOK_SECRET');
  const provided=reminder?cron:req.headers.get('X-Telegram-Bot-Api-Secret-Token');
  if(!equalsSafe(provided,secret))return new Response('Forbidden',{status:403});
  const url=Deno.env.get('SUPABASE_URL');
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const token=Deno.env.get('OZON_TELEGRAM_BOT_TOKEN');
  if(!url||!key||!token)return new Response('Unavailable',{status:503});
  try {
    if(reminder){
      const time=localTime();
      if(time.hour!==20)return new Response('Outside reminder window',{status:200});
      const result=await reminderHandler(time.tomorrow,{url,key,token});
      return Response.json(result,{status:result.failed?502:200});
    }
    await handler(await req.json(),{url,key,token});return new Response('OK');
  } catch {return new Response('Could not process update',{status:500});}
});
