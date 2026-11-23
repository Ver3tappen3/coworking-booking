import { Router } from 'express';
import { pool } from '../db/pool.js';
const router=Router();
router.get('/my',async(req,res,next)=>{
  try{const [rows]=await pool.query(`SELECT b.*,r.name AS resource_name,r.type AS resource_type FROM bookings b JOIN resources r ON r.id=b.resource_id WHERE b.user_id=? ORDER BY b.start_at DESC`,[req.user.id]);res.json(rows);}
  catch(e){next(e);}
});
router.post('/',async(req,res,next)=>{
  const {resourceId,startAt,endAt}=req.body;
  const start=new Date(startAt),end=new Date(endAt);
  if(!resourceId || !startAt || !endAt || !Number.isFinite(+start) || !Number.isFinite(+end) || end<=start)
    return res.status(400).json({error:'Проверьте ресурс и интервал времени'});
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [[user]]=await conn.query('SELECT penalty_count,booking_blocked_until FROM users WHERE id=? FOR UPDATE',[req.user.id]);
    if(user.booking_blocked_until && new Date(user.booking_blocked_until)>new Date()){
      await conn.rollback();return res.status(403).json({error:'Бронирование временно заблокировано'});
    }
    const [resource]=await conn.query('SELECT id FROM resources WHERE id=? AND is_active=1 FOR UPDATE',[resourceId]);
    if(!resource[0]){await conn.rollback();return res.status(404).json({error:'Место не найдено'});}
    const [conflicts]=await conn.query(`SELECT id FROM bookings WHERE resource_id=? AND status IN ('created','confirmed') AND start_at < ? AND end_at > ? LIMIT 1`,
      [resourceId,endAt,startAt]);
    if(conflicts.length){await conn.rollback();return res.status(409).json({error:'Это время уже занято'});}
    const [r]=await conn.query("INSERT INTO bookings(user_id,resource_id,start_at,end_at,status) VALUES(?,?,?,?,'created')",
      [req.user.id,resourceId,startAt,endAt]);
    await conn.commit();res.status(201).json({id:r.insertId,message:'Бронирование создано'});
  }catch(e){await conn.rollback();next(e);}finally{conn.release();}
});
router.patch('/:id/cancel',async(req,res,next)=>{
  const conn=await pool.getConnection();
  try{
    await conn.beginTransaction();
    const [rows]=await conn.query('SELECT * FROM bookings WHERE id=? AND user_id=? FOR UPDATE',[req.params.id,req.user.id]);
    if(!rows[0]){await conn.rollback();return res.status(404).json({error:'Бронь не найдена'});}
    const b=rows[0];
    if(!['created','confirmed'].includes(b.status)){await conn.rollback();return res.status(409).json({error:'Эту бронь нельзя отменить'});}
    await conn.query("UPDATE bookings SET status='cancelled' WHERE id=?",[b.id]);
    const hours=(new Date(b.start_at)-new Date())/3600000;
    if(hours<2 && hours>=0){
      await conn.query('INSERT IGNORE INTO penalties(user_id,booking_id,reason) VALUES(?,?,?)',[req.user.id,b.id,'Отмена менее чем за 2 часа']);
      const [[u]]=await conn.query('SELECT penalty_count FROM users WHERE id=? FOR UPDATE',[req.user.id]);
      const count=Number(u.penalty_count)+1;
      const blocked=count>=3?new Date(Date.now()+7*86400000):null;
      await conn.query('UPDATE users SET penalty_count=?,booking_blocked_until=? WHERE id=?',[count,blocked,req.user.id]);
    }
    await conn.commit();res.json({message:'Бронь отменена'});
  }catch(e){await conn.rollback();next(e);}finally{conn.release();}
});
export default router;
