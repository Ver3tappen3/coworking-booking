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
router.get('/:id',async(req,res,next)=>{
  try{const [r]=await pool.query('SELECT id,name,type,description,capacity,image_url FROM resources WHERE id=? AND is_active=1',[req.params.id]); if(!r[0])return res.status(404).json({error:'Не найдено'});res.json(r[0]);}
  catch(e){next(e);}
});
export default router;
