const db = require('../config/db');
const bcrypt = require('bcryptjs');

const getUserData = async (req, res) => {
    try {
        const userId = res;
        const [rows] = await db.query(
            `SELECT 
    u.id AS user_id,
    u.name AS user_name,
    u.email AS user_email,
    u.role_id,
    u.office_id,
    o.office_name,
    u.createdAt,
    u.updatedAt,
    r.*
FROM users u
LEFT JOIN roles r
    ON u.role_id = r.id
LEFT JOIN offices o
    ON u.office_id = o.id;`
        );

        res.status(200).json({
            success: true,
            data: rows,
            status: 200
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message,
            status: 500
        });
    }
};

const createUser = async (req, res) => {
    try {

        const { name, email, role_id, office_id, password,outward_office_id } = req.body;
        

        if (!name || !email || !role_id || !office_id || !password) {
            return res.status(400).json({
                success: false,
                status: 400,
                message: 'name, email, role_id, office_id and password are required'
            });
        }

        // Check existing email
        const [existingUser] = await db.query(
            'SELECT id FROM users WHERE email = ? LIMIT 1',
            [email]
        );

        if (existingUser.length > 0) {
            return res.status(409).json({
                success: false,
                status: 409,
                message: 'User already exists with this email'
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const [result] = await db.query(
            `INSERT INTO users
            (
                name,
                email,
                role_id,
                office_id,
                password,
                outward_office_id,
                createdAt,
                updatedAt
            )
            VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
            [
                name,
                email,
                role_id,
                office_id,
                hashedPassword,
                outward_office_id
            ]
        );

        const [user] = await db.query(
            `SELECT
                id,
                name,
                email,
                role_id,
                office_id,
                outward_office_id,
                createdAt,
                updatedAt
            FROM users
            WHERE id = ?`,
            [result.insertId]
        );

        return res.status(201).json({
            success: true,
            status: 201,
            data: user[0],
            message: 'User created successfully'
        });

    } catch (error) {

        // Duplicate email protection
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                status: 409,
                message: 'User already exists with this email'
            });
        }


        return res.status(500).json({
            success: false,
            status: 500,
            message: error.message
        });
    }
};

const updateUser = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, role_id, office_id, password } = req.body;

        if (!id) {
            return res.status(400).json({
                success: false,
                status: 400,
                message: 'User ID is required'
            });
        }

        // Check if user exists
        const [existingUser] = await db.query(
            'SELECT id FROM users WHERE id = ? LIMIT 1',
            [id]
        );

        if (existingUser.length === 0) {
            return res.status(404).json({
                success: false,
                status: 404,
                message: 'User not found'
            });
        }

        // Build update query dynamically
        const updateFields = [];
        const updateValues = [];

        if (name) {
            updateFields.push('name = ?');
            updateValues.push(name);
        }

        if (email) {
            updateFields.push('email = ?');
            updateValues.push(email);
        }

        if (role_id) {
            updateFields.push('role_id = ?');
            updateValues.push(role_id);
        }

        if (office_id) {
            updateFields.push('office_id = ?');
            updateValues.push(office_id);
        }

        if (password) {
            const hashedPassword = await bcrypt.hash(password, 10);
            updateFields.push('password = ?');
            updateValues.push(hashedPassword);
        }

        if (updateFields.length === 0) {
            return res.status(400).json({
                success: false,
                status: 400,
                message: 'At least one field is required to update'
            });
        }

        updateFields.push('updatedAt = NOW()');
        updateValues.push(id);

        const updateQuery = `UPDATE users SET ${updateFields.join(', ')} WHERE id = ?`;

        await db.query(updateQuery, updateValues);

        const [updatedUser] = await db.query(
            `SELECT
                id,
                name,
                email,
                role_id,
                office_id,
                createdAt,
                updatedAt
            FROM users
            WHERE id = ?`,
            [id]
        );

        return res.status(200).json({
            success: true,
            status: 200,
            data: updatedUser[0],
            message: 'User updated successfully'
        });

    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return res.status(409).json({
                success: false,
                status: 409,
                message: 'Email already exists'
            });
        }



        return res.status(500).json({
            success: false,
            status: 500,
            message: error.message
        });
    }
};

module.exports = {
    getUserData,
    createUser,
    updateUser
};