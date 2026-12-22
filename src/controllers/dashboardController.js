const db = require('../config/db');


const getTotalOutSideInwardsCount = async (req, res) => {
    try {
        const office_id = req.user.office_id
        const [result] = await db.query('SELECT COUNT(*) as total_count FROM inward WHERE office_id = ?', office_id);
        res.status(200).json({
            success: true,
            total_count: result[0]?.total_count || 0,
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

const getTotalOutwardCount = async (req, res) => {
    try {
        const office_id = req.user.outward_office_id
        const [result] = await db.query('SELECT COUNT(*) as total_count FROM outward WHERE outward_office_id = ?', office_id);
        res.status(200).json({
            success: true,
            total_count: result[0]?.total_count || 0,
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

const GetTotalPendingOutwards = async (req, res) => {
    try {
        const officeId = req.user.outward_office_id;
        const [result] = await db.query(
            `
           SELECT COUNT(*) AS total_count
           FROM outward
           WHERE status = ?
           AND outward_office_id = ?
                           `,
            [1, officeId]
        );
        res.status(200).json({
            success: true,
            total_count: result[0].total_count,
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

const GetTotalInsideInwardsCount  = async (req,res)=>{
 try {
        const officeId = req.user.office_id;
        
        const [result] = await db.query(
            `
           SELECT COUNT(*) AS total_count
           FROM outward
           WHERE status = ?
           AND office_id = ?
                           `,
            [2, officeId]
        );
        res.status(200).json({
            success: true,
            total_count: result[0].total_count,
            status: 200
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message,
            status: 500
        });
    }
}

module.exports = {
    getTotalOutSideInwardsCount,
    getTotalOutwardCount,
    GetTotalPendingOutwards,
    GetTotalInsideInwardsCount
}