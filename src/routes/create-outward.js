
const express = require('express');
const router = express.Router();
const multer = require('multer');
const outwardController = require('../controllers/CreateoutwardController');
const outwardImportController = require('../controllers/OutwardImportController');
const { verifyToken } = require('../middleware/authMiddleware');
const workbookUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    fileFilter: (req, file, callback) => callback(null, /\.xlsx$/i.test(file.originalname))
});
const receiveWorkbook = (req, res, next) => {
    workbookUpload.single('file')(req, res, error => {
        if (!error) return next();
        return res.status(400).json({
            message: error instanceof multer.MulterError
                ? 'Upload rejected. Use a single .xlsx file, maximum 10 MB.'
                : 'Unable to receive workbook.'
        });
    });
};

router.post('/outward-Save', verifyToken, outwardController.createOutward);
router.post('/excel-upload', verifyToken, outwardController.saveExcelRows);
router.post('/inward-excel-upload', verifyToken, outwardController.saveInwardExcelRows);
router.post('/outward-import', verifyToken, receiveWorkbook, outwardImportController.importWorkbook);
router.get('/outward', verifyToken, outwardController.getOutwards);
router.get('/InsideOutward-records',verifyToken,outwardController.InsideOutwardrecords)
router.put('/insideoutward-update/:id', verifyToken, outwardController.insideOutwardupdate);
router.put('/update-outward/:id', verifyToken, outwardController.Outwardupdate);


router.post('/inward-import', verifyToken, receiveWorkbook, outwardImportController.importInward);
router.get('/import-template/:kind', verifyToken, outwardImportController.template);
module.exports = router;


