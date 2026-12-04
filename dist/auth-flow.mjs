export const MIN_PASSWORD_LENGTH=6;

export function loginAddress(login){
  const normalized=login.trim();
  if(!/^[A-Za-z0-9_]{3,32}$/.test(normalized)){
    throw Error('Логин: от 3 до 32 символов, только латинские буквы, цифры и _.');
  }
  return normalized.toLowerCase()+'@ozon-shifts.example.com';
}

export function authFlow({request,accept}){
  return {
    async signup(login,password){
      const email=loginAddress(login);
      if(typeof password!=='string'||password.length<MIN_PASSWORD_LENGTH||password.length>128){
        throw Error('Пароль должен содержать от 6 до 128 символов.');
      }
      let session;
      try{
        session=await request('/auth/v1/signup',{method:'POST',body:{email,password}});
      }catch(e){
        if(e.code==='user_already_exists'||e.code==='email_exists')throw Error('Этот логин уже занят.');
        if(e.status===429)throw Error('Слишком много попыток. Попробуй чуть позже.');
        throw Error('Не удалось зарегистрироваться. Попробуй ещё раз.');
      }
      accept(session);
    }
  };
}
