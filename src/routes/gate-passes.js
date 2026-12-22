'use strict';

const {createHash}=require('node:crypto');
const {Router}=require('express');
const db=require('../config/db');
const {verifyToken}=require('../middleware/authMiddleware');

class InvalidPass extends Error {}

function field(value,label,max,optional=false){
  if(typeof value!=='string' || (!optional&&!value.trim()) || value.length>max)
    throw new InvalidPass('Check '+label+' (maximum '+max+' characters).');
  return value.trim();
}

function date(value){
  if(typeof value!=='string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) ||
     !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value)
    throw new InvalidPass('Enter a valid date.');
  return value;
}

function normalize(body){
  if(!body || !Array.isArray(body.items) || !body.items.length || body.items.length>200)
    throw new InvalidPass('Include between 1 and 200 items.');
  const issued=date(body.date);
  const reference=field(body.reference,'reference',32);
  if(!/^GP-\d{8}-[0-9A-F]{10}$/.test(reference) || !reference.startsWith('GP-'+issued.replaceAll('-','')+'-'))
    throw new InvalidPass('Invalid pass reference.');
  if(!['Returnable','Non-returnable'].includes(body.movement))
    throw new InvalidPass('Choose a movement type.');
  const returnDate=body.movement==='Returnable'?date(body.returnDate):'';
  if(returnDate && returnDate<issued)throw new InvalidPass('Return date precedes issue date.');
  if(!Array.isArray(body.files) || body.files.length>30)
    throw new InvalidPass('Include up to 30 supporting file names.');
  return {
    reference,date:issued,branch:field(body.branch,'branch',255),
    name:field(body.name,'issuer',100),carrier:field(body.carrier,'carrier',120),
    destination:field(body.destination,'destination',200),purpose:field(body.purpose,'purpose',160),
    movement:body.movement,returnDate,remarks:field(body.remarks??'','remarks',500,true),
    files:body.files.map(name=>field(name,'file name',255)),
    items:body.items.map((item,i)=>{
      if(!Number.isInteger(item?.quantity)||item.quantity<1||item.quantity>999999)
        throw new InvalidPass('Invalid quantity on item '+(i+1)+'.');
      return {itemName:field(item.itemName,'item '+(i+1),100),quantity:item.quantity,
        description:field(item.description??'','description',250,true)};
    })
  };
}

// Project the database timestamp on every read, including older passes and retries.
const readPass = 'SELECT details, UNIX_TIMESTAMP(created_at) AS created FROM gate_passes';
const serialize = row => ({...row.details, issuedAt:Number(row.created)*1000});

function handlers(pool){
  async function office(user){
    if(!user?.id || !user.office_id)return null;
    const [[row]]=await pool.execute('SELECT office_id FROM users WHERE id=? AND office_id=?',[user.id,user.office_id]);
    return row?.office_id;
  }

  function handle(fn){
    return async(req,res)=>{
      try {
        const id=await office(req.user);
        if(!id)return res.status(403).json({message:'A valid office assignment is required.'});
        return await fn(req,res,id);
      }catch(e){
        if(e instanceof InvalidPass)return res.status(422).json({message:e.message});
        console.error('Gate pass request failed',e.code||e.name);
        return res.status(500).json({message:'Gate pass service unavailable. Retry with the same details.'});
      }
    };
  }

  const save=handle(async(req,res,id)=>{
    const data=normalize(req.body);
    const [[branch]]=await pool.execute('SELECT id FROM offices WHERE TRIM(office_name)=?',[data.branch]);
    if(!branch)throw new InvalidPass('Choose an existing issuing branch.');
    const json=JSON.stringify(data);
    const hash=createHash('sha256').update(json).digest('hex');
    let status=201;
    try {
      await pool.execute(
        'INSERT INTO gate_passes (reference,office_id,created_by,issued_on,details,request_hash) VALUES (?,?,?,?,?,?)',
        [data.reference,id,req.user.id,data.date,json,hash]);
    }catch(e){
      if(e.code!=='ER_DUP_ENTRY')throw e;
      status=200;
    }
    const [[row]]=await pool.execute(
      readPass+' WHERE office_id=? AND created_by=? AND reference=? AND request_hash=?',
      [id,req.user.id,data.reference,hash]);
    if(row)return res.status(status).json({data:serialize(row)});
    return res.status(409).json({message:'Reference already in use. Retry to generate a new reference.'});
  });

  const list=handle(async(req,res,id)=>{
    const page=Number(req.query.page??1);
    if(!Number.isSafeInteger(page)||page<1||page>1000000)
      throw new InvalidPass('Invalid page.');
    const q=field(req.query.q??'','search',120,true);
    // JSON_SEARCH searches all stored strings including nested item names and serial numbers.
    const where=' WHERE office_id=?'+(q?" AND JSON_SEARCH(details,'one',?,'!') IS NOT NULL":'');
    const params=q?[id,'%'+q.replace(/[!%_]/g,'!$&')+'%']:[id];
    const [[{total}]]=await pool.execute('SELECT COUNT(*) AS total FROM gate_passes'+where,params);
    const [rows]=await pool.query(readPass+where+' ORDER BY id DESC LIMIT 10 OFFSET ?',
      [...params,(page-1)*10]);
    return res.json({data:rows.map(serialize),total,page});
  });
  return {save,list};
}

const router=Router();
const service=handlers(db);
router.get('/gate-passes',verifyToken,service.list);
router.post('/gate-passes',verifyToken,service.save);
module.exports={router,handlers,normalize};
