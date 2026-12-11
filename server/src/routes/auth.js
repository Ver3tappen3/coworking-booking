import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db/pool.js';
import { hashToken, makeAccess, makeRefresh } from '../utils/tokens.js';
const router = Router();
const safeUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role});
async function issue(user,res) {
  const refresh = makeRefresh(user);
  const days = Number(process.env.REFRESH_TOKEN_DAYS || 7);
  const expires = new Date(Date.now()+days*86400000).toISOString().slice(0,19).replace('T',' ');
  await pool.query('INSERT INTO refresh_tokens(user_id,token_hash,expires_at) VALUES(?,?,?)',
    [user.id,hashToken(refresh),expires]);
  res.json({accessToken:makeAccess(user),refreshToken:refresh,user:safeUser(user)});
}
router.post('/register', async (req,res,next) => {
  try {
    const {name,email,password} = req.body;
    if (!name || !/^\S+@\S+\.\S+$/.test(email||'') || !password || password.length<8)
      return res.status(400).json({error:'Укажите имя, корректный email и пароль от 8 символов'});
    const hash=await bcrypt.hash(password,10);
    const [r]=await pool.query("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'client')",[name,email.toLowerCase(),hash]);
    const user={id:r.insertId,name,email:email.toLowerCase(),role:'client'};
    await issue(user,res);
  } catch(e) { if(e.code==='ER_DUP_ENTRY') return res.status(409).json({error:'Email уже зарегистрирован'}); next(e); }
});
router.post('/login', async (req,res,next) => {
  try {
    const [rows]=await pool.query('SELECT * FROM users WHERE email=?',[String(req.body.email||'').toLowerCase()]);
    if(!rows[0] || !(await bcrypt.compare(req.body.password||'',rows[0].password_hash)))
      return res.status(401).json({error:'Неверный email или пароль'});
    if (rows[0].is_blocked)
      return res.status(403).json({ error: 'Аккаунт заблокирован. Обратитесь к администратору.' });
    await issue(rows[0],res);
  } catch(e){next(e);}
});
router.post('/refresh', async (req,res,next) => {
  try {
    const token=req.body.refreshToken;
    if(!token) return res.status(401).json({error:'Нет refresh-токена'});
    let payload;
    try { payload=jwt.verify(token,process.env.JWT_REFRESH_SECRET); } catch { return res.status(401).json({error:'Refresh-токен недействителен'}); }
    const [rows]=await pool.query('SELECT * FROM refresh_tokens WHERE token_hash=? AND user_id=? AND revoked_at IS NULL AND expires_at>NOW()',
      [hashToken(token),payload.id]);
    if(!rows[0]) return res.status(401).json({error:'Refresh-токен отозван или истёк'});
    await pool.query('UPDATE refresh_tokens SET revoked_at=NOW() WHERE id=?',[rows[0].id]);
    const [[user]]=await pool.query('SELECT id,name,email,role,is_blocked FROM users WHERE id=?',[payload.id]);
    if (!user || user.is_blocked) return res.status(403).json({ error: 'Аккаунт заблокирован' });
    await issue(user,res);
  } catch(e){next(e);}
});
router.post('/logout', async (req,res,next) => {
  try {
    if(req.body.refreshToken) await pool.query('UPDATE refresh_tokens SET revoked_at=NOW() WHERE token_hash=? AND revoked_at IS NULL',[hashToken(req.body.refreshToken)]);
    res.json({message:'Выход выполнен'});
  } catch(e){next(e);}
});
export default router;
