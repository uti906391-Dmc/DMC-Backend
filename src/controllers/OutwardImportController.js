'use strict';

const db = require('../config/db');
const {
  runImport,
  ImportError
} = require('../services/outward-importer/importer');

const inward = require('../services/inwardWorkbook');
const path = require('node:path');
const fs = require('node:fs/promises');
const {loadWorkbook} = require('../services/outward-importer/importer');

exports.template = async (req,res) => {
  const kind=req.params.kind;
  if (!['inward','outward'].includes(kind)) return res.sendStatus(404);
  try {
    let wb;
    if (kind==='inward') wb=await inward.template(db);
    else {
      wb=await loadWorkbook(await fs.readFile(path.join(__dirname,'../../../Dmc_Frontend/DMC-outward-template.xlsx')));
      const schema=require('../services/outward-importer/schema.json');
      for(const ws of [...wb.worksheets]){
        if(Object.hasOwn(schema,ws.name)){
          ws.eachRow((row,n)=>{if(n>5)row.eachCell(cell=>{cell.value=null;cell.note=undefined;});});
        } else if(!['Master Data','Start Here'].includes(ws.name))wb.removeWorksheet(ws.id);
      }
    }
    const file=await wb.xlsx.writeBuffer();
    res.attachment(kind+'-template.xlsx').send(Buffer.from(file));
  }catch(e){
    console.error('Template download failed',e.message);
    res.status(500).json({message:'Unable to create template.'});
  }
};
exports.importInward = (req,res)=>processWorkbook(req,res,inward.runInward);
exports.importWorkbook = (req,res)=>processWorkbook(req,res,runImport);
async function processWorkbook(req,res,run) {

  if (!req.file) {
    return res.status(400).json({ message: 'Select a valid .xlsx workbook.' });
  }
  if (!['validate', 'import'].includes(req.body.mode)) {
    return res.status(400).json({ message: 'Invalid mode.' });
  }

  try {
    const result = await run(db, req.file.buffer, {
      commit: req.body.mode === 'import',
      allowGenerate: req.body.allowGenerate === 'true',
      createdBy: req.user.id,
      confirmOfficeMapping: process.env.CONFIRM_OFFICE_MAPPING === 'true'
    });
    return res.json(result);
  } catch (error) {
    if (error instanceof ImportError) {
      return res.status(422).json({
        message: error.message,
        errors: error.details
      });
    }

    console.error('Workbook import failed:', error.code || error.name);
    return res.status(500).json({
      message: 'Unable to import workbook. Check database connection and configuration.'
    });
  }
};
