'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const ExcelJS=require('exceljs');
const {parseWorkbook,runImport}=require('./src/services/outward-importer/importer');
const {template,runInward}=require('./src/services/inwardWorkbook');
const schema=require('./src/services/outward-importer/schema.json');
const masters=require('./src/services/outward-importer/masters.json');
const options={commit:true,createdBy:1,allowGenerate:true,confirmOfficeMapping:true};

function pool(fail=false){
  const events=[];
  let id=0,number;
  async function query(sql,args){
    events.push(sql);
    for(const [table,key] of Object.entries({offices:'offices',departments:'departments',courier_types:'couriers',outward_categories:'categories'})){
      if(sql.includes('FROM '+table))return [masters[key].map(r=>({id:r[0],label:r[key==='departments'?2:1]}))];
    }
    if(sql.includes('FROM users'))return [[{id:1}]];
    if(sql.includes('information_schema.TABLES'))return [[{ENGINE:'InnoDB'}]];
    if(sql.includes('information_schema.ROUTINES'))return [[{}]];
    if(sql.includes('SELECT max_seq'))return [[{max_seq:1}]];
    if(sql.includes('source_row') || sql.includes('WHERE inward_no IN'))return [[]];
    if(sql.startsWith('INSERT INTO outward_pan_card')){
      if(fail)throw Error('child failure');
      return [{}];
    }
    if(sql.startsWith('INSERT INTO ')){number='GENERATED-'+(++id);return [{insertId:id}];}
    if(sql.includes('LAST_INSERT_ID'))return [[{id:String(id)}]];
    if(sql.startsWith('UPDATE ')){number=args[0];return [{}];}
    if(sql.includes(' AS number FROM '))return [[{number}]];
    throw Error('Unexpected SQL '+sql);
  }
  return {events,query,execute:query,async getConnection(){return this;},
    beginTransaction(){events.push('begin');},commit(){events.push('commit');},
    rollback(){events.push('rollback');},release(){events.push('release');}};
}
async function outward(ref='A'){
  const wb=new ExcelJS.Workbook();
  for(const [name,headers] of Object.entries(schema))wb.addWorksheet(name).getRow(5).values=headers;
  for(const [i,no] of ['OLD-01',null].entries()){
    const row=wb.getWorksheet('Outward Entry').getRow(i+6);
    row.values=[i?'B':'A',no,i?'NORMAL_DOC':'PAN_CARD',masters.offices[0][1]];
    row.getCell(14).value=masters.statuses[0][1];
  }
  wb.getWorksheet('PAN Card Details').getRow(6).values=[ref,'Name',null,'001','01/02/2025'];
  return wb.xlsx.writeBuffer();
}
test('outward import reports actual generated and historical numbers',async()=>{
  const db=pool();
  const result=await runImport(db,await outward(),options);
  assert.deepEqual(result.mappings.map(r=>r.outwardNo),['OLD-01','GENERATED-2']);
  assert.deepEqual(db.events.slice(-2),['commit','release']);
});
test('a failed child write rolls back parent inserts',async()=>{
  const db=pool(true);
  await assert.rejects(runImport(db,await outward(),options));
  assert.ok(db.events.some(e=>e.startsWith('INSERT INTO outward_pan_card')));
  assert.deepEqual(db.events.slice(-2),['rollback','release']);
});
test('rejects unmatched detail references and missing number consent',async()=>{
  await assert.rejects(parseWorkbook(await outward('C'),options),e=>e.details.some(d=>d.message.includes('does not match')));
  await assert.rejects(parseWorkbook(await outward()),e=>e.details.some(d=>d.message.includes('Outward No missing')));
});
test('inward validation does not write and commit preserves identifiers',async()=>{
  const db=pool(),wb=await template(db);
  wb.worksheets[0].getRow(2).values=['0001','Sender','Receiver',1,1,'28/02/2025',1];
  const file=await wb.xlsx.writeBuffer();
  await runInward(db,file,{...options,commit:false});
  assert.ok(!db.events.includes('begin') && !db.events.some(q=>q.startsWith('INSERT')));
  const result=await runInward(db,file,options);
  assert.equal(result.mappings[0].inwardNo,'0001');
  assert.deepEqual(db.events.slice(-2),['commit','release']);
});
test('inward duplicate, invalid date and formula errors carry worksheet rows',async()=>{
  const db=pool(),wb=await template(db);
  for(const n of [2,3,4,5])wb.worksheets[0].getRow(n).values=['ABC','Sender','Receiver',1,1,'28/02/2025',1];
  wb.worksheets[0].getCell('A4').value='DEF';
  wb.worksheets[0].getCell('F4').value='31/02/2025';
  wb.worksheets[0].getCell('A5').value={formula:'1+1'};
  await assert.rejects(runInward(db,await wb.xlsx.writeBuffer(),options),e=>e.details[0].row===5);
  wb.worksheets[0].getRow(5).values=[];
  await assert.rejects(runInward(db,await wb.xlsx.writeBuffer(),options),e=>e.details.map(d=>d.row).join()==='3,4');
  assert.ok(!db.events.includes('begin'));
});
