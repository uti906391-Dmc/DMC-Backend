const express = require('express');
const router = express.Router();
const {verifyToken} = require('../middleware/authMiddleware');
const Autosuggestion = require('../controllers/autoSuggestionsController');

router.get('/outward/sender-suggestions', verifyToken, Autosuggestion.getSenderSuggestions);
router.get('/outward/receiver-suggestions', verifyToken, Autosuggestion.getReceiverSuggestions);
router.get('/outward/department-suggestions', verifyToken, Autosuggestion.getDepartmentSuggestions);


router.get('/inward/sender-suggestions', verifyToken, Autosuggestion.getInwardSenderSuggestions);
router.get('/inward/receiver-suggestions', verifyToken, Autosuggestion.getInwardReceiverSuggestions);
router.get('/inward/department-suggestions', verifyToken, Autosuggestion.getInwardDepartmentSuggestions);



module.exports = router;