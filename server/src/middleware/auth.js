import jwt from 'jsonwebtoken';
export function authenticate(req,res,next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    if (!token) throw new Error('Missing token');
    req.user = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Требуется авторизация' }); }
}
export const allow = (...roles) => (req,res,next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({error:'Недостаточно прав'});
