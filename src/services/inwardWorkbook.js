'use strict';
const ExcelJS = require('exceljs');
const {loadWorkbook,plain,text,isBlank,date,savedNumber,ImportError} = require('./outward-importer/importer');
const sheet = 'Inward Entry';
const headers = ['Inward No','Sender Name','Receiver Name','Office *','Department *','Received Date *',
  'Courier *','Consignment No','Letter No','Remarks','Additional Information','Handover By','Other Courier','Source Type','Source Office'];
const columns = ['inward_no','sender_name','receiver_name','office_id','department_id','received_date',
  'mode','consignment_no','scup_id','remarks','Additional_information','handover_by','otherCourier','source_type','source_office_id'];
async function lists(db) {
  const [offices]=await db.query('SELECT id,office_name AS label FROM offices ORDER BY id');
  const [departments]=await db.query('SELECT id,dept_name AS label FROM departments ORDER BY id');
  const [couriers]=await db.query('SELECT id,courier_name AS label FROM courier_types ORDER BY id');
  return {4:offices,5:departments,7:[...couriers,{id:'other',label:'Other'}],
    14:['EXTERNAL','INTERNAL'].map(label=>({id:label,label})),15:offices};
}
async function template(db) {
  const wb=new ExcelJS.Workbook();
  const ws=wb.addWorksheet(sheet,{views:[{state:'frozen',ySplit:1}]});
  const ref=wb.addWorksheet('Lists');
  ws.addRow(headers);
  headers.forEach((h,i)=>{
    const col=ws.getColumn(i+1);
    col.width=26;
    col.numFmt=i===5?'dd/mm/yyyy':'@';
  });
  ws.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
  ws.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF18476B'}};
  for(const [n,items] of Object.entries(await lists(db))){
    const col=ref.getColumn(Number(n));
    col.width=34;
    col.values=[headers[n-1],...items.map(x=>x.label.trim())];
    const name='Choices'+n;
    wb.definedNames.add('Lists!$'+col.letter+'$2:$'+col.letter+'$'+(items.length+1),name);
    const letter=ws.getColumn(Number(n)).letter;
    ws.dataValidations.add(letter+'2:'+letter+'1001',{type:'list',allowBlank:true,formulae:[name],showErrorMessage:true,error:'Choose a value from the list.'});
  }
  return wb;
}
function readRows(wb){
  const ws=wb.getWorksheet(sheet);
  if(!ws || headers.some((h,i)=>ws.getRow(1).getCell(i+1).text!==h))
    throw new ImportError('Use the original Inward Entry worksheet and column headings.');
  const rows=[];
  ws.eachRow((r,num)=>{
    if(num===1)return;
    if(num>1001)throw new ImportError('Use up to 1,000 rows per inward workbook.');
    try{
      const values=headers.map((_,i)=>plain(r.getCell(i+1)));
      r.eachCell((c,i)=>{if(i>headers.length && !isBlank(c.value))throw Error('Unexpected column '+i);});
      if(!values.every(isBlank))rows.push({num,values});
    }catch(e){throw new ImportError('Invalid inward row.',[{sheet,row:num,message:e.message}]);}
  });
  return rows;
}
async function runInward(db,buffer,options){
  const wb=buffer?await loadWorkbook(buffer):null;
  const rows=wb?readRows(wb):options.rows;
  if(!rows?.length || rows.length>1000)throw new ImportError('Provide 1 to 1,000 inward records.');
  const choices=await lists(db);
const errors=[],records=[];
  for(const {num,values:v} of rows){
    try{
      function choose(n,required=true){
        const label=text(v[n-1],headers[n-1],500,required);
        if(!label)return null;
        const hits=choices[n].filter(x=>x.label.trim().toLowerCase()===label.toLowerCase() || String(x.id)===label);
        if(hits.length!==1)throw Error('Choose a valid '+headers[n-1]);
        return hits[0].id;
      }
      const no=null;
     
      const received=date(v[5],'Received Date',!!wb?.properties.date1904);
      if(!received)throw Error('Received Date is required');
      const source=choose(14,false)||'EXTERNAL';
      const mode=choose(7);
      const values=[no,text(v[1],'Sender',255),text(v[2],'Receiver',255),choose(4),choose(5),received,mode,
        text(v[7],'Consignment No',100,false,true),text(v[8],'Letter No',100,false,true),
        text(v[9],'Remarks',65535),text(v[10],'Additional Information',250),text(v[11],'Handover By',150),
        text(v[12],'Other Courier',100,mode==='other'),source,choose(15,source==='INTERNAL')];
    
      records.push({num,values});
    }catch(e){errors.push({sheet,row:num,message:e.message});}
  }
  if(errors.length)throw new ImportError('Correct the inward rows and validate again.',errors);
  const conn=await db.getConnection();
  let tx=false,current;
  try{
    if(options.commit){await conn.beginTransaction();tx=true;}
    const [seq]=await conn.query('SELECT max_seq FROM inward_sequence'+(tx?' FOR UPDATE':''));
    if(seq.length!==1 || seq[0].max_seq==null || Number(seq[0].max_seq)+records.length>9999)
      throw new ImportError('Check inward sequence capacity before import.');
    const numbers=records.map(r=>r.values[0]).filter(Boolean);
    if(numbers.length){
      const [existing]=await conn.query('SELECT inward_no FROM inward WHERE inward_no IN (?)',[numbers]);
      const used=new Set(existing.map(r=>r.inward_no.toLowerCase()));
      if(used.size)throw new ImportError('Inward numbers already exist.',records.filter(r=>used.has(r.values[0]?.toLowerCase()))
        .map(r=>({sheet,row:r.num,message:'Inward No already exists'})));
    }
const summary={
  inward: records.length,
  generate: records.length
};
    if(!tx)return {mode:'validate',summary,message:'Validation passed. No rows were written.'};
    const mappings=[];
    for(const {num,values} of records){
      current=num;
      const [result]=await conn.query('INSERT INTO inward ('+columns.join(',')+',created_by) VALUES (?)',[[...values,options.createdBy]]);
      const inwardNo=await savedNumber(conn,'inward',result.insertId,values[0]);
      mappings.push({importRef:num,inwardNo,inwardId:result.insertId});
    }
    await conn.commit();
    return {mode:'import',summary,mappings,success:true,insertedCount:records.length,message:'Inward records imported.'};
  }catch(e){
    if(tx)await conn.rollback();
    if(e.code==='ER_DUP_ENTRY')throw new ImportError('Duplicate inward number.',[{sheet,row:current,message:'Number already used'}]);
    throw e;
  }finally{conn.release();}
}
module.exports={runInward,template,readRows};
