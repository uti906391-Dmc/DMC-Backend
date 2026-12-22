const express = require('express');
const router = express.Router();
const MasterDataController = require('../controllers/MasterDataController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get( '/departments/master', verifyToken, MasterDataController.getDepartments);
router.get('/offices/master', verifyToken, MasterDataController.getOffices);
router.get('/couriers/master', verifyToken, MasterDataController.getCouriers);



module.exports = router;