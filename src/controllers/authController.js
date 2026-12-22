const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
require('dotenv').config();

const login = async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                status: 400,
                message: 'Email and password are required'
            });
        }
        const [rows] = await db.query(
            `SELECT
    u.id,
    u.name,
    u.email,
    u.role_id,
    r.role_name,
    u.office_id,
    o.office_name,
    u.outward_office_id,
    oo.office_name AS outward_office_name,
    u.password
FROM users u
LEFT JOIN roles r
    ON u.role_id = r.id
LEFT JOIN offices o
    ON u.office_id = o.id
LEFT JOIN offices oo
    ON u.outward_office_id = oo.id
WHERE u.email = ?
LIMIT 1;`,
            [email]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                success: false,
                status: 401,
                message: 'Invalid Email'
            });
        }
        const user = rows[0];

        const passwordMatch = await bcrypt.compare(password, user.password);
        if (!passwordMatch) {
            return res.status(401).json({
                success: false,
                status: 401,
                message: 'Invalid Password'
            });
        }

        const payload = {
            id: user.id,
            email: user.email,
            role_id: user.role_id,
            role_name: user.role_name,
            office_id: user.office_id,
            UserName: user.name,
            outward_office_id: user.outward_office_id,
            Office_name: user.outward_office_name
        };

        const token = jwt.sign(payload, process.env.JWT_SECRET || 'change_this_secret', { expiresIn: '8h' });
        return res.status(200).json({
            success: true,
            status: 200,
            message: 'Login successful',
            token,
            // user: {
            //     id: user.id,
            //     name: user.name,
            //     email: user.email,
            //     role_id: user.role_id,
            //     role_name: user.role_name,
            //     office_id: user.office_id
            // }
        });

    } catch (error) {

        console.error('Login Error:', error);

        return res.status(500).json({
            success: false,
            status: 500,
            message: error.message
        });
    }
};

module.exports = { login };