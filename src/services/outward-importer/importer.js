'use strict';
const ExcelJS = require('exceljs');
const JSZip = require('jszip');
const masters = require('./masters.json');
const schema = require('./schema.json');
const MAX_ROWS = 10000;
const normalize = v => String(v).trim().toLowerCase();
const map = (rows, labelIndex) => new Map(rows.map(r => [normalize(r[labelIndex]), r[0]]));
const lookup = {
  category: map(masters.categories,1), office: map(masters.offices,1),
  department: map(masters.departments,2), courier: map(masters.couriers,1), status: map(masters.statuses,1)
};
class ImportError extends Error {
  constructor(message, details = []) { super(message); this.name = 'ImportError'; this.details = details; }
}
function text(v, label, max, required = false, identifier = false) {
  if (v === null || v === undefined || v === '') {
    if (required) throw Error(`${label} is required`); return null;
  }
  if (identifier && typeof v !== 'string') throw Error(`${label} must be text (preserve leading zeros)`);
  if (!['string','number'].includes(typeof v)) throw Error(`${label} must be plain text`);
  const s = String(v).trim();
  if (!s) { if (required) throw Error(`${label} is required`); return null; }
  if ([...s].length > max) throw Error(`${label} exceeds ${max} characters`);
  return s;
}
function master(v, label, values, required=false) {
  const s = text(v,label,255,required); if (s === null) return null;
  const id = values.get(normalize(s));
  if (!id) throw Error(`${label} is not a valid master value; use the dropdown`);
  return id;
}
function validDate(y,m,d,label) {
  if (y<1000 || y>9999 || m<1 || m>12 || d<1 || d>31) throw Error(`${label}: invalid date`);
  const date = new Date(Date.UTC(y,m-1,d));
  if (date.getUTCFullYear()!==y || date.getUTCMonth()!==m-1 || date.getUTCDate()!==d) throw Error(`${label}: invalid date`);
  return `${String(y).padStart(4,'0')}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
function date(v,label,date1904=false) {
  if (v === null || v === undefined || (typeof v==='string' && !v.trim())) return null;
  if (v instanceof Date) {
    if (isNaN(v.getTime()) || v.getUTCHours() || v.getUTCMinutes() || v.getUTCSeconds() || v.getUTCMilliseconds()) throw Error(`${label}: enter date only`);
    return validDate(v.getUTCFullYear(),v.getUTCMonth()+1,v.getUTCDate(),label);
  }
  if (typeof v==='number') {
    if (!Number.isInteger(v) || v<1 || (!date1904 && v===60)) throw Error(`${label}: invalid Excel date`);
    const epoch=date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,v<60?31:30);
    return date(new Date(epoch+v*86400000),label,date1904);
  }
  if (typeof v!=='string') throw Error(`${label}: invalid date`);
  const s=v.trim(); let a=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(a) return validDate(+a[1],+a[2],+a[3],label);
  a=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if(a) return validDate(+a[3],+a[2],+a[1],label);
  throw Error(`${label}: use DD/MM/YYYY or YYYY-MM-DD`);
}
function time(v) {
  if (v===null || v===undefined || v==='') return null;
  if (v instanceof Date && !isNaN(v.getTime())) {
    if (v.getUTCSeconds() || v.getUTCMilliseconds()) throw Error('Destination Received Time: use HH:MM only');
    v=`${String(v.getUTCHours()).padStart(2,'0')}:${String(v.getUTCMinutes()).padStart(2,'0')}`;
  } else if (typeof v==='number' && v>=0 && v<1) {
    const mins=Math.round(v*1440);
    if (Math.abs(v*1440-mins)>1e-6 || mins>=1440) throw Error('Destination Received Time: use HH:MM only');
    v=`${String(Math.floor(mins/60)).padStart(2,'0')}:${String(mins%60).padStart(2,'0')}`;
  }
  if (typeof v!=='string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.trim())) throw Error('Destination Received Time: use HH:MM (24-hour)');
  return v.trim();
}
function decimal(v,label) {
  if (v===null || v===undefined || (typeof v==='string' && !v.trim())) return null;
  if (!['string','number'].includes(typeof v)) throw Error(`${label}: enter numeric value`);
  const s=String(v).trim();
  if(!/^\d+(\.\d{1,2})?$/.test(s) || !Number.isFinite(Number(s)) || Number(s)>99999999.99) throw Error(`${label}: non-negative number, max 99999999.99 and 2 decimals`);
  return Number(s).toFixed(2);
}
function isBlank(v) {return v===null || v===undefined || (typeof v==='string' && !v.trim());}
function plain(cell) {
  const v=cell.value;
  if(v!==null && typeof v==='object' && !(v instanceof Date)) {
    if(v.richText) return v.richText.map(x=>x.text).join('');
    throw Error(`${cell.address}: formulas, hyperlinks and error cells are not supported; paste values only`);
  }
  return v;
}
function rows(wb,sheetName,errors,optional=false) {
  const ws=wb.getWorksheet(sheetName); const headers=schema[sheetName];
  if(!ws) {if(optional) return []; throw new ImportError(`Missing worksheet: ${sheetName}`);}
  headers.forEach((h,i)=>{if(ws.getRow(5).getCell(i+1).text!==h) throw new ImportError(`Incorrect header in ${sheetName}, column ${i+1}. Use the original template.`);});
  const result=[];
  ws.eachRow({includeEmpty:false},(row,num)=>{
    if(num<=5) return;
    if(num>MAX_ROWS+5) throw new ImportError(`${sheetName} exceeds ${MAX_ROWS} rows`);
    try {
      const v=headers.map((_,i)=>plain(row.getCell(i+1)));
      const extras=[]; row.eachCell({includeEmpty:false},(cell,i)=>{if(i>headers.length && !isBlank(cell.value)) extras.push(cell.address);});
      if(extras.length) throw Error(`Unexpected values outside template columns: ${extras.join(', ')}`);
      if(v.every(isBlank)) return;
      result.push({num,v});
    } catch(e) {errors.push({sheet:sheetName,row:num,message:e.message});}
  });
  return result;
}
async function loadWorkbook(buffer) {
  const wb=new ExcelJS.Workbook();
  try {
    const zip=await JSZip.loadAsync(buffer);
    const entries = Object.values(zip.files);
    if (entries.length > 500 || entries.reduce((size,e)=>size+(e._data?.uncompressedSize || 0),0)>64*1024*1024)
      throw Error('Workbook too large');
    const workbookXml=zip.file('xl/workbook.xml');
    if(workbookXml && /<x:workbook(?:\s|>)/.test(await workbookXml.async('string'))) {
      for(const name of Object.keys(zip.files)) {
        if(name.endsWith('.xml')) {
          const entry=zip.file(name);
          zip.file(name,(await entry.async('string')).replace(/(<\/?)x:/g,'$1').replace(/xmlns:x=/g,'xmlns='));
        }
      }
      buffer=await zip.generateAsync({type:'nodebuffer'});
    }
    await wb.xlsx.load(buffer);
  } catch { throw new ImportError('Cannot read workbook. Upload a valid .xlsx file.'); }
  return wb;
}



async function parseWorkbook(buffer,{allowGenerate=false}={}) {
  const wb=await loadWorkbook(buffer);
  const errors=[], parents=[], pan=[], bulk=[], hardware=[], refs=new Map(), outwardNos=new Set();
  const d1904=!!wb.properties.date1904;
  for(const {num,v} of rows(wb,'Outward Entry',errors)) {
    try {
      const ref=text(v[0],'Import Ref',100,true,true), key=normalize(ref);
      const outward_no=text(v[1],'Outward No',100,false,true);
      if(refs.has(key)) throw Error('Duplicate Import Ref in workbook');
      if(!outward_no && !allowGenerate) throw Error('Outward No missing. Enter historical number or explicitly allow generated numbers.');
      if(outward_no && outwardNos.has(normalize(outward_no))) throw Error('Duplicate Outward No in workbook');
      const p={row:num,ref,key,outward_no,
        category_id:master(v[2],'Category',lookup.category,true),
        outward_office_id:master(v[3],'Originating Office',lookup.office,true),
        office_id:master(v[4],'Destination Office',lookup.office),
        department_id:master(v[5],'Department',lookup.department),
        sender_name:text(v[6],'Sender Name',255),receiver_name:text(v[7],'Receiver Name',255),
        dispatch_date:date(v[8],'Dispatch Date',d1904),courier_id:master(v[9],'Courier',lookup.courier),
        consignment_no:text(v[10],'Consignment No',100,false,true),weight:decimal(v[11],'Weight'),total_cost:decimal(v[12],'Total Cost'),
        status:master(v[13],'Status',lookup.status,true),destn_recvd_dt:date(v[14],'Destination Received Date',d1904),
        destn_recvd_tm:time(v[15]),received_by:text(v[16],'Received By',100),remarks:text(v[17],'Remarks',1000000),
        destn_recvd_rmrks:text(v[18],'Destination Remarks',1000),otherCourier:text(v[19],'Other Courier',100),otherOffice:text(v[20],'Other Office',100)};
      if(p.courier_id && p.otherCourier) throw Error('Select Courier OR enter Other Courier, not both');
      if(p.office_id && p.otherOffice) throw Error('Select Destination Office OR enter Other Office, not both');
      if(p.status>=2 && !p.dispatch_date) throw Error('Dispatch Date required for Dispatched/Destination Received status');
      if(p.status===3 && !p.destn_recvd_dt) throw Error('Destination Received Date required for Destination Received status');
      if(p.destn_recvd_dt && p.status!==3) throw Error('Destination Received Date requires Destination Received status');
      if(p.destn_recvd_dt && p.dispatch_date && p.destn_recvd_dt<p.dispatch_date) throw Error('Destination Received Date precedes Dispatch Date');
      if(p.destn_recvd_tm && !p.destn_recvd_dt) throw Error('Destination Received Time requires Destination Received Date');
      refs.set(key,p); if(outward_no) outwardNos.add(normalize(outward_no)); parents.push(p);
    } catch(e) {errors.push({sheet:'Outward Entry',row:num,message:e.message});}
  }
  function child(sheet,category,target,optional=false) {
    for(const {num,v} of rows(wb,sheet,errors,optional)) {
      try {
        const ref=text(v[0],'Import Ref',100,true,true), key=normalize(ref), p=refs.get(key);
        if(!p) throw Error('Import Ref does not match a valid Outward Entry row');
        const categoryName={2:'PAN_CARD',3:'HARDWARE',4:'BULK'}[category];
        if(p.category_id!==category) throw Error(`Parent category must be ${categoryName}`);
        let item;
        if(category===2) {
          item={row:num,ref,key,name:text(v[1],'Name',255,true),city:text(v[2],'City',100),
            coupon_no:text(v[3],'Coupon No',100,false,true),receive_date:date(v[4],'Receive Date',d1904)};
        } else if(category===3) {
          item={row:num,ref,key,item_name:text(v[1],'Item Name',100,true),
            serial_no:text(v[2],'Serial No',100,false,true),responsible_person:text(v[3],'Responsible Person',255)};
        } else {
          item={row:num,ref,key,name:text(v[1],'Name',100,true),city:text(v[2],'City',255),
            given_to:text(v[3],'Given To',255)};
        }
        // Child tables use latin1: reject text not representable by MySQL latin1 (Windows-1252).
        const extras='€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
        const fields=category===3?['item_name','serial_no','responsible_person']:['name','city','coupon_no','given_to'];
        for(const field of fields) if(item[field] && [...item[field]].some(c=>c.codePointAt(0)>255 && !extras.includes(c))) throw Error(`${field} has characters not supported by the supplied latin1 child-table schema; review encoding before import`);
        target.push(item);
      } catch(e) {errors.push({sheet,row:num,message:e.message});}
    }
  }
  child('PAN Card Details',2,pan); child('Bulk Item Details',4,bulk); child('Hardware Item Details',3,hardware,true);
  const panKeys=new Set(pan.map(p=>p.key)), bulkKeys=new Set(bulk.map(p=>p.key)), hardwareKeys=new Set(hardware.map(p=>p.key));
  for(const p of parents) {
    if(p.category_id===2 && !panKeys.has(p.key)) errors.push({sheet:'Outward Entry',row:p.row,message:'PAN_CARD requires at least one valid PAN Card Details row'});
    if(p.category_id===4 && !bulkKeys.has(p.key)) errors.push({sheet:'Outward Entry',row:p.row,message:'BULK requires at least one valid Bulk Item Details row'});
    if(p.category_id===3 && !hardwareKeys.has(p.key)) errors.push({sheet:'Outward Entry',row:p.row,message:'HARDWARE requires at least one valid Hardware Item Details row'});
  }
  if(!parents.length) errors.push({sheet:'Outward Entry',row:0,message:'No valid outward records found'});
  if(errors.length) throw new ImportError('Workbook validation failed. No records imported.',errors);
  return {parents,pan,bulk,hardware,summary:{outward:parents.length,pan:pan.length,bulk:bulk.length,hardware:hardware.length,generate:parents.filter(p=>!p.outward_no).length}};
}
const COLUMNS=['sender_name','receiver_name','outward_no','category_id','office_id','department_id','dispatch_date','courier_id','consignment_no','weight','total_cost','remarks','destn_recvd_dt','destn_recvd_tm','received_by','destn_recvd_rmrks','created_by','status','outward_office_id','otherCourier','otherOffice'];
const INSERT=`INSERT INTO outward (${COLUMNS.map(c=>'`'+c+'`').join(',')}) VALUES (${COLUMNS.map(()=>'?').join(',')})`;
function validateOperator(v){if(!/^[1-9]\d{0,18}$/.test(String(v||'')) || BigInt(v)>9223372036854775807n) throw new ImportError('Configure IMPORT_CREATED_BY as an existing positive users.id');return String(v);}
async function databaseChecks(conn,data,createdBy,lock=false) {
  const [[operator]]=await conn.execute('SELECT id FROM users WHERE id=?',[createdBy]);
  if(!operator) throw new ImportError('IMPORT_CREATED_BY does not exist in users');
  // The dropdowns use a packaged snapshot. Reject stale ID/name pairs before saving.
  for (const [table,label,source,index,keys] of [
    ['offices','office_name',masters.offices,1,['office_id','outward_office_id']],
    ['departments','dept_name',masters.departments,2,['department_id']],
    ['courier_types','courier_name',masters.couriers,1,['courier_id']],
    ['outward_categories','category_name',masters.categories,1,['category_id']]
  ]) {
    const [live]=await conn.query('SELECT id,'+label+' AS label FROM '+table);
    const names=new Map(live.map(r=>[String(r.id),normalize(r.label)]));
    const snapshot=new Map(source.map(r=>[String(r[0]),normalize(r[index])]));
    for (const p of data.parents) for (const key of keys) {
      if (p[key]!=null && names.get(String(p[key]))!==snapshot.get(String(p[key])))
        throw new ImportError('Master data changed. Check '+table+' before importing.',
          [{sheet:'Outward Entry',row:p.row,message:'Invalid '+key+' mapping'}]);
    }
  }
  // Check using the database's own collation, not JS string matching.
  const named=data.parents.filter(p=>p.outward_no); const errors=[];
  for(let i=0;i<named.length;i+=200) {
    const chunk=named.slice(i,i+200);
    // One UNION ALL per batch preserves source row for case/accent-insensitive matches.
    const query=chunk.map(()=> 'SELECT ? AS source_row FROM outward WHERE outward_no=? LIMIT 1').map(q=>`(${q})`).join(' UNION ALL ');
    const [found]=await conn.execute(query,chunk.flatMap(p=>[p.row,p.outward_no]));
    for(const f of found) errors.push({sheet:'Outward Entry',row:Number(f.source_row),message:'Outward No already exists in database'});
  }
  if(errors.length) throw new ImportError('Duplicate outward numbers found. No records imported.',errors);
  { // The deployed BEFORE INSERT trigger advances the sequence for every row.
    const [[table]]=await conn.execute("SELECT ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='outward_sequence'");
    if(!table || String(table.ENGINE).toUpperCase()!=='INNODB') throw new ImportError('Generation requires outward_sequence to use InnoDB');
    const [seq]=await conn.query(`SELECT max_seq FROM outward_sequence${lock?' FOR UPDATE':''}`);
    if(seq.length!==1 || seq[0].max_seq===null || !Number.isSafeInteger(Number(seq[0].max_seq)) || Number(seq[0].max_seq)<0) throw new ImportError('Generation requires exactly one initialized outward_sequence row. Ask the DBA to verify the sequence.');
    if(Number(seq[0].max_seq)+data.parents.length>9999) throw new ImportError('The supplied LPAD(...,4,...) function truncates numbers above 9999. Ask the DBA to revise it before generation.');
    const [[fn]]=await conn.execute("SELECT ROUTINE_NAME FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=DATABASE() AND ROUTINE_NAME='fn_generate_outward_no' AND ROUTINE_TYPE='FUNCTION'");
    if(!fn) throw new ImportError('fn_generate_outward_no is missing or not visible to the import user');
  }
}
async function runImport(pool,buffer,{commit=false,allowGenerate=false,createdBy,confirmOfficeMapping=false}={}) {
  const data=await parseWorkbook(buffer,{allowGenerate});
  if(!confirmOfficeMapping) throw new ImportError('Verify the office mapping and master IDs, then set CONFIRM_OFFICE_MAPPING=true in .env.');
  createdBy=validateOperator(createdBy);
  const conn=await pool.getConnection();
  let tx=false, current=null;
  try {
    if(commit) {await conn.beginTransaction(); tx=true;}
    await databaseChecks(conn,data,createdBy,commit);
    if(!commit) return {mode:'validate',summary:data.summary,message:'Validation passed. No rows were written. Generated numbers, if enabled, are assigned only during import.'};
    const ids=new Map(), mappings=[];
    for(const p of data.parents) {
      current={sheet:'Outward Entry',row:p.row};
      // Let the database trigger allocate exactly once.
      const no=p.outward_no;
      const record={...p,outward_no:no,created_by:createdBy,office_id:p.office_id===null?null:String(p.office_id),department_id:p.department_id===null?null:String(p.department_id),courier_id:p.courier_id===null?null:String(p.courier_id)};
      await conn.execute(INSERT,COLUMNS.map(c=>record[c]??null));
      // Read the BIGINT as a string on the same connection; avoids JS precision loss.
      const [[inserted]]=await conn.query('SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id');
      const saved = await savedNumber(conn,'outward',inserted.id,no);
      ids.set(p.key,inserted.id);
      mappings.push({importRef:p.ref,outwardNo:saved,outwardId:inserted.id});
    }
    for(const p of data.pan) {
      current={sheet:'PAN Card Details',row:p.row};
      await conn.execute('INSERT INTO outward_pan_card (outward_id,name,city,coupon_no,receive_date) VALUES (?,?,?,?,?)',[ids.get(p.key),p.name,p.city,p.coupon_no,p.receive_date]);
    }
    for(const p of data.bulk) {
      current={sheet:'Bulk Item Details',row:p.row};
      await conn.execute('INSERT INTO outward_bulk_items (outward_id,name,city,given_to) VALUES (?,?,?,?)',[ids.get(p.key),p.name,p.city,p.given_to]);
    }
    for(const p of data.hardware) {
      current={sheet:'Hardware Item Details',row:p.row};
      await conn.execute('INSERT INTO outward_hardware (outward_id,item_name,serial_no,responsible_person) VALUES (?,?,?,?)',[ids.get(p.key),p.item_name,p.serial_no,p.responsible_person]);
    }
    await conn.commit(); tx=false;
    return {mode:'import',summary:data.summary,mappings,message:'Import committed successfully. Save the mapping report, especially for generated numbers.'};
  } catch(e) {
    if(tx) {try {await conn.rollback();} catch { /* connection failure: transaction state must be verified by DBA */ }}
    if(e instanceof ImportError) throw e;
    const msg=e.code==='ER_DUP_ENTRY'?'Duplicate outward number detected (possibly a concurrent import or generated number collision).':`Database operation failed (${e.code||'UNKNOWN'}). Check database permissions, schema, connection and constraints.`;
    throw new ImportError(`${msg} Import not confirmed; verify database before retrying if the connection was lost.`,current?[{...current,message:msg}]:[]);
  } finally {conn.release();}
}
// Both deployed triggers overwrite supplied numbers. Restore legacy values
// inside the transaction, and return only the number verified on this row.
async function savedNumber(conn,table,id,requested) {
  if (!['inward','outward'].includes(table)) throw Error('Unknown register');
  const column = table + '_no';
  if (requested) await conn.execute('UPDATE '+table+' SET '+column+'=? WHERE id=?',[requested,id]);
  const [[row]]=await conn.execute('SELECT '+column+' AS number FROM '+table+' WHERE id=?',[id]);
  if (!row?.number || (requested && row.number!==requested)) throw new ImportError('Unable to verify saved register number');
  return row.number;
}
module.exports={loadWorkbook,savedNumber,text,plain,isBlank,parseWorkbook,runImport,ImportError,date,time,decimal};
