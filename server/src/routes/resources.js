import { Router } from 'express';
import { pool } from '../db/pool.js';
const router=Router();
router.get('/',async(req,res,next)=>{
  try{
    const page=Math.max(1,Number(req.query.page)||1), limit=Math.min(50,Math.max(1,Number(req.query.limit)||10));
    const q=`%${String(req.query.search||'').slice(0,80)}%`;
    const type=['desk','meeting_room'].includes(req.query.type)?req.query.type:null;
    const where='WHERE is_active=1 AND name LIKE ?'+(type?' AND type=?':'');
    const params=type?[q,type]:[q];
    const [[{total}]] = await pool.query(`SELECT COUNT(*) AS total FROM resources ${where}`,params);
    const [items]=await pool.query(`SELECT id,name,type,description,capacity,image_url FROM resources ${where} ORDER BY id LIMIT ? OFFSET ?`,[...params,limit,(page-1)*limit]);
    res.json({items,page,limit,total});
  }catch(e){next(e);}
});
// Занятые интервалы конкретного ресурса на выбранную дату.
router.get('/:id/bookings',async(req,res,next)=>{
  try{
    const date=String(req.query.date||'');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){
      return res.status(400).json({error:'Укажите дату в формате ГГГГ-ММ-ДД'});
    }
    const [rows]=await pool.query(
      `SELECT id,
              DATE_FORMAT(start_at,'%H:%i') AS start_time,
              DATE_FORMAT(end_at,'%H:%i') AS end_time,
              status
       FROM bookings
       WHERE resource_id=?
         AND status IN ('created','confirmed')
         AND start_at < DATE_ADD(?, INTERVAL 1 DAY)
         AND end_at > ?
       ORDER BY start_at`,
      [req.params.id,date,date]
    );
    res.json(rows);
  }catch(e){next(e);}
});

router.get('/:id',async(req,res,next)=>{
  try{const [r]=await pool.query('SELECT id,name,type,description,capacity,image_url FROM resources WHERE id=? AND is_active=1',[req.params.id]); if(!r[0])return res.status(404).json({error:'Не найдено'});res.json(r[0]);}
  catch(e){next(e);}
});
export default router;
