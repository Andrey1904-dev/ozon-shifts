export const MIN_PASSWORD_LENGTH=6;
const key='ozon-shifts.pkce.v1';
export function authFlow({request,accept,storage}){
  return {
    async signup(email,password,redirect){
      if(!email||typeof password!=='string'||password.length<MIN_PASSWORD_LENGTH||password.length>128)throw Error(`Пароль должен содержать от ${MIN_PASSWORD_LENGTH} до 128 символов.`);
      const verifier=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
      const challenge=btoa(String.fromCharCode(...digest)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
      storage.setItem(key,verifier);
      try{
        await request('/auth/v1/signup?redirect_to='+encodeURIComponent(redirect),{method:'POST',body:{
          email,password,code_challenge:challenge,code_challenge_method:'s256'
        }});
      }catch(e){
        storage.removeItem(key);
        if(e.status===429)throw Error('Слишком много попыток. Попробуй чуть позже.');
        throw Error('Не удалось зарегистрироваться. Проверь почту и пароль или попробуй войти.');
      }
    },
    async complete(code){
      const verifier=storage.getItem(key);
      if(!verifier||!code)return false;
      storage.removeItem(key);
      const value=await request('/auth/v1/token?grant_type=pkce',{method:'POST',body:{auth_code:code,code_verifier:verifier}});
      accept(value);return true;
    }
  };
}
