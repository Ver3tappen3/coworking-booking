import { Router } from 'express';
import { pool } from '../db/pool.js';
const router=Router();
const transitions={created:['confirmed','cancelled'],confirmed:['completed','cancelled'],completed:[],cancelled:[]};
router.get('/bookings',async(req,res,next)=>{
 try{const [rows]=await pool.query(`SELECT b.*,u.name AS client_name,r.name AS resource_name FROM bookings b JOIN users u ON u.id=b.user_id JOIN resources r ON r.id=b.resource_id WHERE DATE(b.start_at)=COALESCE(?,CURDATE()) ORDER BY b.start_at`,[req.query.date||null]);res.json(rows);}
 catch(e){next(e);}
});
router.patch('/bookings/:id/status',async(req,res,next)=>{
 const {status}=req.body,conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  const [rows]=await conn.query('SELECT * FROM bookings WHERE id=? FOR UPDATE',[req.params.id]);
  if(!rows[0]){await conn.rollback();return res.status(404).json({error:'Бронь не найдена'});}
  const old=rows[0].status;
  if(!transitions[old]?.includes(status)){await conn.rollback();return res.status(409).json({error:'Недопустимый переход статуса'});}
  await conn.query('UPDATE bookings SET status=? WHERE id=?',[status,req.params.id]);
  await conn.query('INSERT INTO booking_status_logs(booking_id,changed_by,old_status,new_status) VALUES(?,?,?,?)',[req.params.id,req.user.id,old,status]);
  await conn.commit();res.json({message:'Статус обновлён'});
 }catch(e){await conn.rollback();next(e);}finally{conn.release();}
});
export default router;
