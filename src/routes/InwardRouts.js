const express = require('express');
const router = express.Router();
const inwardController = require('../controllers/inwardController');
const { verifyToken } = require('../middleware/authMiddleware');
const upload = require('../config/multer');


router.get('/inward-records', verifyToken, inwardController.getInwardData);
router.post('/outside-inward/uploads', verifyToken, upload.array('documents', 20), inwardController.saveInward);
router.put('/update-outside-inward/:id', verifyToken, upload.array('documents', 20), inwardController.updateInward);
router.delete("/delete-inward-document/:inwardId/:documentTypeId", verifyToken, inwardController.deleteInwardDocument);
module.exports = router;