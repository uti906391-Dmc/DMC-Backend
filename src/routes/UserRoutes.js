const express = require('express');
const router = express.Router();
const userController = require('../controllers/UserController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/users', verifyToken, userController.getUserData);
router.post('/create/users', verifyToken, userController.createUser);
router.put('/update/users/:id', verifyToken, userController.updateUser);

module.exports = router;