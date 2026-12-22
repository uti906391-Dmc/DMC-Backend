const express = require('express');
const Router = express.Router();
const dashboardController = require('../controllers/dashboardController');
 const { verifyToken }  = require('../middleware/authMiddleware')


Router.get('/dashboard/total-out-side-inwards-count',verifyToken, dashboardController.getTotalOutSideInwardsCount);
Router.get('/dashboard/total-outward-count',verifyToken,dashboardController.getTotalOutwardCount);
Router.get('/dashboard/total-pending-counts',verifyToken,dashboardController.GetTotalPendingOutwards)
Router.get('/dashboard/total-Inside-inward-counts',verifyToken,dashboardController.GetTotalInsideInwardsCount)




Router.get('/dashboard/overview', verifyToken, require('../controllers/dashboard-overview').dashboardOverview);
module.exports = Router;