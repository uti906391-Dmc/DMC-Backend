const express = require('express');
const cors = require('cors');
const config = require('./src/config/config');
const inwardRoutes = require('./src/routes/InwardRouts');
const authRoutes = require('./src/routes/authRoutes');
const userRoutes = require('./src/routes/UserRoutes');
const CreateOutwardRoutes = require('./src/routes/create-outward');
const MasterRoutes = require('./src/routes/MasterDataRouts');
const Dashboard = require('./src/routes/dashboardRoutes')
const AutoSuggestionsRoutes = require('./src/routes/autoSuggestionsRoutes');
const path = require('path');

const app = express();
app.use(cors());
app.use(config.BASE_URL + '/gate-passes', express.json({limit:'512kb'}));
app.use(config.BASE_URL, require('./src/routes/gate-passes').router);
app.use(express.json());

// Routes
app.use(config.BASE_URL, inwardRoutes);
app.use(config.BASE_URL, authRoutes);
app.use(config.BASE_URL, CreateOutwardRoutes);
app.use(config.BASE_URL, userRoutes);
app.use(config.BASE_URL, MasterRoutes);
app.use(config.BASE_URL,Dashboard);
app.use(config.BASE_URL, AutoSuggestionsRoutes);

app.use('/uploads', express.static(path.join(__dirname, 'uploads')));


module.exports = app;