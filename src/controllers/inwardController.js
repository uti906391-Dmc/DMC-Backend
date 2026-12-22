const db = require('../config/db');
const fs = require('fs');
const path = require('path');

// const getInwardData = async (req, res) => {
//     try {
//         const [rows] = await db.query('SELECT * FROM inward');
//         res.status(200).json({
//             success: true,
//             data: rows,
//             status: 200
//         });
//     } catch (error) {
//         res.status(500).json({
//             success: false,
//             message: error.message,
//             status: 500
//         });
//     }
// };
const getInwardData = async (req, res) => {
    try {
        const [rows] = await db.query(`
      SELECT
    i.*, DATE_FORMAT(i.received_date, "%Y-%m-%d") AS received_date,
    o.office_name,
    ct.courier_name,
    u.name AS created_by_name,
    IF(COUNT(d.id)=0, JSON_ARRAY(),
        JSON_ARRAYAGG(
            CASE
                WHEN d.id IS NOT NULL THEN
                    JSON_OBJECT(
                        'document_type_id', d.document_type_id,
                        'document_url', d.upload_document_url,
                        'inward_id', d.inward_id
                    )
            END
        )
    ) AS documents
FROM inward i

LEFT JOIN inward_documents d
    ON i.id = d.inward_id

LEFT JOIN offices o
    ON i.office_id = o.id

LEFT JOIN courier_types ct
    ON i.mode = ct.id


LEFT JOIN users u
    ON i.created_by = u.id

GROUP BY
    i.id,
    o.office_name,
    ct.courier_name,
       
    u.name

ORDER BY
    i.id DESC;
        `);
    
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

const saveInward = async (req, res) => {

    const connection = await db.getConnection();

    try {

        await connection.beginTransaction();
        const {
            sender_name,
            receiver_name,
            inward_no,
            office_id,
            received_date,
            source_type,
            source_office_id,
            consignment_no,
            scup_id,
            mode,
            remarks,
            Additional_information,
            handover_by,
            otherCourier,
            department_id
        } = req.body;
       
        
        const created_by = req.user.id;
     

        const [inwardResult] = await connection.query(
            `INSERT INTO inward
            (
                sender_name,
                receiver_name,
                inward_no,
                office_id,
                received_date,
                source_type,
                source_office_id,
                consignment_no,
                scup_id,
                mode,
                remarks,
                created_by,
                Additional_information,
                handover_by,
                otherCourier,
                department_id
            )
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
            [
                sender_name,
                receiver_name,
                inward_no,
                office_id,
                received_date,
                source_type,
                source_office_id,
                consignment_no,
                scup_id,
                mode,
                remarks,
                req.user.id,
                Additional_information,
                handover_by,
                otherCourier,
                department_id
            ]
        );

        const documentTypeIds = Array.isArray(req.body.document_type_id)
            ? req.body.document_type_id
            : [req.body.document_type_id];
        const inwardId = inwardResult.insertId;
        if (req.files?.length) {
            for (let i = 0; i < req.files.length; i++) {
                await connection.query(
                    `INSERT INTO inward_documents
            (
                inward_id,
                document_type_id,
                upload_document_url
            )
            VALUES (?, ?, ?)`,
                    [
                        inwardId,
                        Number(documentTypeIds[i]),
                        req.files[i].path
                    ]
                );
            }
        }
        const [[saved]] = await connection.execute("SELECT inward_no FROM inward WHERE id=?", [inwardId]);
        await connection.commit();
        res.status(200).json({
            success: true,
            message: 'OutSide inward data saved successfully',
            inward_no: saved.inward_no,
            inward_id: inwardId
        });

    } catch (error) {
        await connection.rollback();
        res.status(500).json({
            success: false,
            message: error.message
        });
    } finally {
        connection.release();
    }
};


const updateInward = async (req, res) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const { id } = req.params;

        const {
            sender_name,
            receiver_name,
            inward_no,
            office_id,
            received_date,
            source_type,
            source_office_id,
            consignment_no,
            scup_id,
            mode,
            remarks,
            Additional_information,
            handover_by,
            otherCourier,
            department_id
        } = req.body;

        const [updated] = await connection.query(
            `UPDATE inward SET
                sender_name = ?,
                receiver_name = ?,
                office_id = ?,
                received_date = ?,
                consignment_no = ?,
                scup_id = ?,
                mode = ?,
                remarks = ?,
                Additional_information = ?,
                handover_by = ?,
                otherCourier = ?,
                department_id = ?
            WHERE id = ? AND office_id = ?`,
            [
                sender_name,
                receiver_name,
                req.user.office_id,
                received_date,
                consignment_no,
                scup_id,
                mode,
                remarks,
                Additional_information,
                handover_by || null,
                otherCourier,
                department_id,
                id, req.user.office_id
            ]
        );

        if (!updated.affectedRows) {
            await connection.rollback();
            return res.status(404).json({message:'Inward record unavailable.'});
        }
        // If new files are uploaded, replace old files
        // if (req.files?.length) {
        //     const documentTypeIds = Array.isArray(req.body.document_type_id)
        //         ? req.body.document_type_id
        //         : [req.body.document_type_id];

        //     for (let i = 0; i < req.files.length; i++) {
        //         await connection.query(
        //             `INSERT INTO inward_documents
        //             (
        //                 inward_id,
        //                 document_type_id,
        //                 upload_document_url
        //             )
        //             VALUES (?, ?, ?)`,
        //             [
        //                 id,
        //                 Number(documentTypeIds[i]) + 1,
        //                 req.files[i].path
        //             ]
        //         );
        //     }

if (req.files?.length) {

    // Get the current maximum document_type_id
    const [rows] = await connection.query(
        `SELECT MAX(document_type_id) AS maxDocumentTypeId
         FROM inward_documents
         WHERE inward_id = ?`,
        [id]
    );

    let nextDocumentTypeId = rows[0].maxDocumentTypeId
        ? Number(rows[0].maxDocumentTypeId) + 1
        : 1;

    for (const file of req.files) {

        // Check whether this document_type_id exists in document_types
        const [typeRows] = await connection.query(
            `SELECT id
             FROM document_types
             WHERE id = ?`,
            [nextDocumentTypeId]
        );

        // If not found, stop and throw an error
        if (typeRows.length === 0) {
            throw new Error(
                `document_type_id ${nextDocumentTypeId} does not exist in document_types table`
            );
        }

        await connection.query(
            `INSERT INTO inward_documents
            (
                inward_id,
                document_type_id,
                upload_document_url
            )
            VALUES (?, ?, ?)`,
            [
                id,
                nextDocumentTypeId,
                file.path
            ]
        );

        // Increase for next file
        nextDocumentTypeId++;
    }
}       await connection.commit();
        res.status(200).json({
            success: true,
            status: 200,
            message: 'Inward updated successfully'
        });

    } catch (error) {
        
        await connection.rollback();
        res.status(500).json({
            success: false,
            status: 500,
            message: error.message
        });
    } finally {
        connection.release();
    }
};

const deleteInwardDocument = async (req, res) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const { inwardId, documentTypeId } = req.params;


        const [rows] = await connection.query(
            `SELECT upload_document_url
             FROM inward_documents
             WHERE inward_id IN (SELECT id FROM inward WHERE office_id=?) AND inward_id = ?
             AND document_type_id = ?`,
            [req.user.office_id, inwardId, documentTypeId]
        );

        if (!rows.length) {
            await connection.rollback();

            return res.status(404).json({
                success: false,
                message: "Document not found"
            });
        }

        const filePath = rows[0].upload_document_url;

        if (filePath) {
            const fullPath = path.resolve(filePath);


            if (fs.existsSync(fullPath)) {
                fs.unlinkSync(fullPath);
            }
        }

        const [result] = await connection.query(
            `DELETE FROM inward_documents
             WHERE inward_id = ?
             AND document_type_id = ?`,
            [inwardId, documentTypeId]
        );


        await connection.commit();

        return res.json({
            success: true,
            affectedRows: result.affectedRows
        });

    } catch (err) {

        await connection.rollback();


        return res.status(500).json({
            success: false,
            message: err.message
        });

    } finally {

        connection.release();

    }
};
module.exports = {
    getInwardData,
    saveInward,
    updateInward,
    deleteInwardDocument
};