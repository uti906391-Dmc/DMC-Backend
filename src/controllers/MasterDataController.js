const db = require('../config/db');

// const getDepartments = async (req, res) => {
//     try {

//         const [rows] = await db.query(
//             `SELECT
//                 id,
//                 dept_code,
//                 dept_name
//              FROM departments
//              ORDER BY dept_name ASC`
//         );

//         res.status(200).json({
//             success: true,
//             status: 200,
//             data: rows
//         });

//     } catch (error) {

//         res.status(500).json({
//             success: false,
//             status: 500,
//             message: error.message
//         });
//     }
// };

const getDepartments = async (req,res)=>{
    try{
        const [rows] = await db.query(
            `SELECT
                id,
                dept_code,
                dept_name
             FROM departments
             ORDER BY dept_name ASC`
        );
        res.status(200).json({success: true,status: 200,data: rows});
    } catch (error) {
        res.status(500).json({success: false,status: 500,message: error.message});
    }
}

const getOffices = async(req,res)=>{
    try{
        const[rows] = await db.query(
            `SELECT
            id,
            office_name,
            office_type,
            parent_office_id,
            created_at
            FROM offices
            `
        );
        res.status(200).json({success:true,status:200,data:rows});

    }catch(error){
          res.status(500).json({success: false,status: 500,message: error.message});
    }
}

const getCouriers = async(req,res)=>{
    try{
        const[rows] = await db.query(   
            `SELECT
                id,
                courier_name
             FROM courier_types
            `
        );
        res.status(200).json({success:true,status:200,data:rows});
    }catch(error){
        res.status(500).json({success: false,status: 500,message: error.message});
    }
}

module.exports = {
    getDepartments,
    getOffices,
    getCouriers
};