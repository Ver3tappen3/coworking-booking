import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
export const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');
export function makeAccess(user) {
  return jwt.sign({id:user.id,email:user.email,role:user.role}, process.env.JWT_ACCESS_SECRET,
    {expiresIn:`${Number(process.env.ACCESS_TOKEN_MINUTES || 15)}m`});
}
export function makeRefresh(user) {
  return jwt.sign({id:user.id,nonce:crypto.randomUUID()}, process.env.JWT_REFRESH_SECRET,
    {expiresIn:`${Number(process.env.REFRESH_TOKEN_DAYS || 7)}d`});
}
