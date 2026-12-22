'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const pool=require('./src/config/db');
const {handlers,normalize}=require('./src/routes/gate-passes');
test.after(()=>pool.end());

const pass={
  date:'2026-12-18',reference:'GP-20261218-'+randomBytes(5).toString('hex').toUpperCase(),
  branch:'Sample',name:'Sample issuer',destination:'Test destination',carrier:'Courier',
  movement:'Returnable',returnDate:'2026-12-21',purpose:'Repair',remarks:'Test only',
  files:['Example.pdf'],items:[{itemName:'Test device',quantity:2,description:'XYZ_50%'}]
};

test('validates items, return dates and pass references',()=>{
  assert.throws(()=>normalize({...pass,items:[]}));
  assert.throws(()=>normalize({...pass,items:[{itemName:'test',quantity:0}]}));
  assert.throws(()=>normalize({...pass,returnDate:'2026-02-30'}));
  assert.throws(()=>normalize({...pass,reference:'X'}));
});

test('save, retry, conflict, search and office isolation inside a rolled back transaction',async()=>{
  const c=await pool.getConnection();
  try{
    const [offices]=await c.query('SELECT MIN(u.id) AS id,u.office_id,MIN(o.office_name) AS branch FROM users u JOIN offices o ON o.id=u.office_id GROUP BY u.office_id LIMIT 2');
    assert.ok(offices.length);
    const user=offices[0];
    const service=handlers(c);
    const body={...pass,branch:user.branch.trim()};
    const query={q:pass.reference};
    const invoke=async(fn,req)=>{
      const res={code:200,status(n){this.code=n;return this;},json(value){this.value=value;return this;}};
      await fn({body,user,query,...req},res);
      return res;
    };
    await c.beginTransaction();
    const first=await invoke(service.save);
    assert.equal(first.code,201);
    const issuedAt=first.value.data.issuedAt;
    assert.ok(Number.isSafeInteger(issuedAt) && issuedAt>0);
    const retry=await invoke(service.save);
    assert.equal(retry.code,200);
    assert.equal(retry.value.data.issuedAt,issuedAt);
    assert.equal((await invoke(service.save,{body:{...body,name:'Conflict'}})).code,409);
    const saved=await invoke(service.list);
    assert.equal(saved.value.total,1);
    assert.deepEqual(saved.value.data[0],{...body,issuedAt});
    const byItem=await invoke(service.list,{query:{q:'XYZ_50%'}});
    assert.ok(byItem.value.data.some(p=>p.reference===pass.reference));
    assert.equal((await invoke(service.list,{user:null})).code,403);
    if(offices.length>1)assert.equal((await invoke(service.list,{user:offices[1]})).value.total,0);
  }finally{
    await c.rollback();
    c.release();
  }
  const [[{n}]]=await pool.execute('SELECT COUNT(*) n FROM gate_passes WHERE reference=?',[pass.reference]);
  assert.equal(n,0);
});
