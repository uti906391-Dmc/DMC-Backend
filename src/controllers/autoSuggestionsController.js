const db = require('../config/db');

exports.getSenderSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();
        if (keyword.length < 1) {
            return res.json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT sender_name
            FROM outward
            WHERE sender_name LIKE CONCAT(?, '%')
            ORDER BY sender_name
            LIMIT 10
            `,
            [keyword]
        );

        res.json(rows);

    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

exports.getReceiverSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();


        if (keyword.length < 2) {
            return res.json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT receiver_name
            FROM outward
            WHERE receiver_name LIKE CONCAT(?, '%')
            ORDER BY receiver_name
            LIMIT 10
            `,
            [keyword]
        );

        res.json(rows);

    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};

exports.getDepartmentSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();
console.log(req.query);

        if (keyword.length < 1) {
            return res.json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT department_id
            FROM outward
            WHERE department_id LIKE CONCAT(?, '%')
            ORDER BY department_id
            LIMIT 10
            `,
            [keyword]
        );

        res.json(rows);

    } catch (err) {
        res.status(500).json({
            success: false,
            message: err.message
        });
    }
};


// Inward Suggestions


exports.getInwardDepartmentSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();


        if (keyword.length < 1) {
            return res.status(200).json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT department_id
            FROM inward
            WHERE CAST(department_id AS CHAR) LIKE CONCAT(?, '%')
            ORDER BY department_id
            LIMIT 10
            `,
            [keyword]
        );
console.log(rows);

        return res.status(200).json(rows);

    } catch (err) {

        console.error(err);

        return res.status(500).json({
            success: false,
            message: err.message
        });

    }
};

exports.getInwardSenderSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();

        if (keyword.length < 1) {
            return res.status(200).json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT sender_name
            FROM inward
            WHERE sender_name LIKE ?
            ORDER BY sender_name ASC
            LIMIT 10
            `,
            [`${keyword}%`]
        );

        return res.status(200).json(rows);

    } catch (err) {

        console.error(err);

        return res.status(500).json({
            success: false,
            message: err.message
        });

    }
};

exports.getInwardReceiverSuggestions = async (req, res) => {
    try {

        const keyword = (req.query.keyword || '').trim();

        if (keyword.length < 1) {
            return res.status(200).json([]);
        }

        const [rows] = await db.query(
            `
            SELECT DISTINCT receiver_name
            FROM inward
            WHERE receiver_name LIKE ?
            ORDER BY receiver_name ASC
            LIMIT 10
            `,
            [`${keyword}%`]
        );

        return res.status(200).json(rows);

    } catch (err) {

        console.error(err);

        return res.status(500).json({
            success: false,
            message: err.message
        });

    }
};