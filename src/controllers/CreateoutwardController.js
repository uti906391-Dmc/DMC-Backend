const db = require('../config/db');
const {savedNumber} = require('../services/outward-importer/importer');

class ExcelValidationError extends Error {
    constructor(message) {
        super(message);
        this.name = 'ExcelValidationError';
    }
}

const normalizeHeader = (value) =>
    String(value).toLowerCase().replace(/[^a-z0-9]/g, '');

const isEmptyValue = (value) =>
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '');

const getRowValue = (row, aliases) => {
    const normalizedRow = {};

    for (const [key, value] of Object.entries(row)) {
        normalizedRow[normalizeHeader(key)] = value;
    }

    for (const alias of aliases) {
        const value = normalizedRow[normalizeHeader(alias)];
        if (value !== undefined) {
            return value;
        }
    }

    return undefined;
};

const toStringOrNull = (value) => {
    if (isEmptyValue(value)) {
        return null;
    }

    return String(value).trim();
};

const toNumberOrNull = (value, fieldName, rowNumber) => {
    if (isEmptyValue(value)) {
        return null;
    }

    const number = Number(value);
    if (!Number.isFinite(number)) {
        throw new ExcelValidationError(
            `Row ${rowNumber}: ${fieldName} must be a valid number.`
        );
    }

    return number;
};

const toIntegerOrNull = (value, fieldName, rowNumber) => {
    const number = toNumberOrNull(value, fieldName, rowNumber);

    if (number !== null && !Number.isInteger(number)) {
        throw new ExcelValidationError(
            `Row ${rowNumber}: ${fieldName} must be a whole number.`
        );
    }

    return number;
};

const toDateOrNull = (value, rowNumber, fieldName = 'Dispatch Date') => {
    if (isEmptyValue(value)) {
        return null;
    }

    if (typeof value === 'number') {
        const excelEpoch = Date.UTC(1899, 11, 30);
        const date = new Date(excelEpoch + value * 86400000);

        if (Number.isNaN(date.getTime())) {
            throw new ExcelValidationError(
                `Row ${rowNumber}: ${fieldName} is invalid.`
            );
        }

        return date.toISOString().slice(0, 10);
    }

    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) {
            throw new ExcelValidationError(
                `Row ${rowNumber}: ${fieldName} is invalid.`
            );
        }

        return value.toISOString().slice(0, 10);
    }

    const text = String(value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        const date = new Date(`${text}T00:00:00Z`);
        if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
            throw new ExcelValidationError(
                `Row ${rowNumber}: ${fieldName} is invalid.`
            );
        }

        return text;
    }

    const date = new Date(text);
    if (Number.isNaN(date.getTime())) {
        throw new ExcelValidationError(
            `Row ${rowNumber}: ${fieldName} is invalid.`
        );
    }

    return date.toISOString().slice(0, 10);
};

// const db = require('../config/db');

exports.createOutward = async (req, res) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const {
            outward_no,
            category,
            office,
            department,
            dispatch_date,
            courier,
            consignment_no,
            weight,
            total_cost,
            remarks,
            sender_name,
            receiver_name,
            hardwareItems,
            bulkItems,
            SelectpanCards,
            status,
            outward_office_id,
            otherCourier,
            otherOffice
        } = req.body;




 
        const outwardQuery = `
        INSERT INTO outward (
             sender_name,
            receiver_name,
            outward_no,
            category_id,
            office_id,
            department_id,
            dispatch_date,
            courier_id,
            consignment_no,
            weight,
            total_cost,
            remarks,
            created_by,
            created_at,
            status,
            outward_office_id,
            otherCourier,   
            otherOffice
        )
        VALUES (?, ?,?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(),?,?,?,?)
        `;

         

        const [outwardResult] = await connection.query(
            outwardQuery,
            [
                sender_name,
                receiver_name,
                outward_no,
                category,
                office,
                department,
                dispatch_date,
                courier,
                consignment_no || null,
                weight === "" ? null : weight ?? null,
                total_cost === "" ? null : total_cost ?? null,
                remarks,
                req.user.id,
                status,
                outward_office_id,
                otherCourier,
                otherOffice
            ]
        );
        const outwardId = outwardResult.insertId;
        if (category == '2' && SelectpanCards.length > 0) {
            for (const item of SelectpanCards) {
                await connection.query(
                    `
                    INSERT INTO outward_pan_card (
                        outward_id,
                        name,
                        city,
                        coupon_no,
                        receive_date
                    )
                    VALUES (?, ?, ?, ?, COALESCE(?, CURRENT_DATE))
                    `,
                    [
                        outwardId,
                        item.person_name,
                        item.city,
                        item.coupon_no,
                        item.receive_date || null
                    ]
                );
            }
        }
        if (category == '3' && hardwareItems.length > 0) {
            for (const item of hardwareItems) {
                await connection.query(
                    `
                    INSERT INTO outward_hardware (
                        outward_id,
                        item_name,
                        serial_no,
                        responsible_person
                    )
                    VALUES (?, ?, ?, ?)
                    `,
                    [
                        outwardId,
                        item.item_name,
                        item.serial_no,
                        item.responsible_person
                    ]
                );
            }
        }
        if (category == '4' && bulkItems.length > 0) {
            for (const item of bulkItems) {
                await connection.query(
                    `
                    INSERT INTO outward_bulk_items (
                        outward_id,
                        name,
                        city,
                        given_to
                    )
                    VALUES (?, ?, ?, ?)
                    `,
                    [
                        outwardId,
                        item.name,
                        item.city,
                        item.given_to
                    ]
                );
            }
        }
        const [[{outward_no: finalOutwardNo}]] = await connection.execute(
            'SELECT outward_no FROM outward WHERE id=?', [outwardId]
        );
        await connection.commit();
        res.status(201).json({
            success: true,
            message: 'Outward saved successfully',
            outward_id: outwardId,
            outward_no: finalOutwardNo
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


exports.saveInwardExcelRows = async (req, res) => {


    try {
        if (req.body.mode !== undefined && !['import','validate'].includes(req.body.mode))
            return res.status(400).json({message:'Invalid inward import mode.'});
        const rows = req.body.rows;

        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Rows must be a non-empty array.'
            });
        }

        const normalizedRows = rows.map((row, index) => {
            const rowNumber = index + 2;

            if (!row || typeof row !== 'object' || Array.isArray(row)) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: Expected an object.`
                );
            }

            const inwardNo = getRowValue(row, [
                'inward_no',
                'inward no',
                'inward number'
            ]);

            const senderName = getRowValue(row, [
                'sender_name',
                'sender name',
                'sender'
            ]);

            const receiverName = getRowValue(row, [
                'receiver_name',
                'receiver name',
                'receiver'
            ]);

            const officeId = getRowValue(row, [
                'office_id',
                'office id',
                'office'
            ]);

            const departmentId = getRowValue(row, [
                'department_id',
                'department id',
                'department'
            ]);

            const receivedDate = getRowValue(row, [
                'received_date',
                'received date'
            ]);

            const sourceType = getRowValue(row, [
                'source_type',
                'source type'
            ]);

            const sourceOfficeId = getRowValue(row, [
                'source_office_id',
                'source office id'
            ]);

            const consignmentNo = getRowValue(row, [
                'consignment_no',
                'consignment no'
            ]);

            const scupId = getRowValue(row, [
                'scup_id',
                'letter_no',
                'letter no'
            ]);

            const mode = getRowValue(row, [
                'mode',
                'courier',
                'courier mode'
            ]);

            const remarks = getRowValue(row, [
                'remarks',
                'remark'
            ]);

            const additionalInformation = getRowValue(row, [
                'Additional_information',
                'additional information'
            ]);

            const handoverBy = getRowValue(row, [
                'handover_by',
                'handover by'
            ]);

            const otherCourier = getRowValue(row, [
                'otherCourier',
                'other courier'
            ]);

            if (
                inwardNo === undefined &&
                senderName === undefined &&
                receiverName === undefined &&
                officeId === undefined &&
                departmentId === undefined &&
                receivedDate === undefined &&
                mode === undefined &&
                sourceType === undefined &&
                sourceOfficeId === undefined &&
                consignmentNo === undefined &&
                scupId === undefined &&
                remarks === undefined &&
                additionalInformation === undefined &&
                handoverBy === undefined &&
                otherCourier === undefined
            ) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: No supported inward Excel columns were found.`
                );
            }

            return {num:rowNumber, values:[inwardNo,senderName,receiverName,officeId,departmentId,
                receivedDate,mode,consignmentNo,scupId,remarks,additionalInformation,handoverBy,
                otherCourier,sourceType,sourceOfficeId]};
        });
        const result = await require('../services/inwardWorkbook').runInward(db,null,{
            rows:normalizedRows,createdBy:req.user.id,commit:req.body.mode!=='validate',
            allowGenerate:req.body.allowGenerate===true
        });
        return res.status(result.mode==='validate'?200:201).json(result);
    } catch (error) {
        if (error instanceof ExcelValidationError || error.name==='ImportError')
            return res.status(422).json({success:false,message:error.message,errors:error.details});
        return res.status(500).json({success:false,message:'Unable to process inward records.'});
    }
};

const saveOutwardWorkbook = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const sheets = req.body.sheets;
        const outwardRows = sheets?.outwardRows;
        const panCardRows = sheets?.panCardRows;
        const hardwareRows = sheets?.hardwareRows;
        const bulkRows = sheets?.bulkRows;

        if (
            !Array.isArray(outwardRows) ||
            outwardRows.length === 0 ||
            !Array.isArray(panCardRows) ||
            !Array.isArray(hardwareRows) ||
            !Array.isArray(bulkRows)
        ) {
            return res.status(400).json({
                success: false,
                message: 'The outward workbook is missing one or more required sheets.'
            });
        }

        await connection.beginTransaction();

        const categoryByImportId = new Map();
        const normalizedRows = outwardRows.map((row, index) => {
            const rowNumber = index + 2;
            if (!row || typeof row !== 'object' || Array.isArray(row)) {
                throw new ExcelValidationError(
                    `Outward row ${rowNumber}: Expected an object.`
                );
            }

            const importId = toStringOrNull(
                getRowValue(row, ['import_id', 'import id'])
            );
            if (!importId) {
                throw new ExcelValidationError(
                    `Outward row ${rowNumber}: Import_ID is required.`
                );
            }
            if (categoryByImportId.has(importId)) {
                throw new ExcelValidationError(
                    `Outward row ${rowNumber}: Import_ID "${importId}" is duplicated.`
                );
            }

            const categoryValue = getRowValue(row, [
                'category_id',
                'category',
                'category_name'
            ]);
            const normalizedCategory = normalizeHeader(categoryValue);
            const categoryIdByName = {
                pancard: 2,
                hardwareitem: 3,
                bulk: 4
            };
            const categoryId = categoryIdByName[normalizedCategory] ??
                toIntegerOrNull(categoryValue, 'Category ID', rowNumber);

            if (![2, 3, 4].includes(categoryId)) {
                throw new ExcelValidationError(
                    `Outward row ${rowNumber}: Category must be PAN_CARD, HARDWARE_ITEM, or BULK.`
                );
            }

            const senderName = getRowValue(row, ['sender_name', 'sender name']);
            const receiverName = getRowValue(row, ['receiver_name', 'receiver name']);
            const office = getRowValue(row, ['office_id', 'office id']);
            const department = getRowValue(row, [
                'department_id',
                'department id'
            ]);
            const dispatchDate = getRowValue(row, [
                'dispatch_date',
                'dispatch date'
            ]);
            const courier = getRowValue(row, ['courier_id', 'courier id']);
            const requiredValues = [
                ['Sender Name', senderName],
                ['Receiver Name', receiverName],
                ['Office ID', office],
                ['Department ID', department],
                ['Dispatch Date', dispatchDate],
                ['Courier ID', courier]
            ];
            for (const [fieldName, value] of requiredValues) {
                if (isEmptyValue(value)) {
                    throw new ExcelValidationError(
                        `Outward row ${rowNumber}: ${fieldName} is required.`
                    );
                }
            }

            categoryByImportId.set(importId, categoryId);
            const outwardOfficeId = getRowValue(row, [
                'outward_office_id',
                'outward office id'
            ]);

            return {
                importId,
                categoryId,
                values: [
                    toStringOrNull(senderName),
                    toStringOrNull(receiverName),
                    toStringOrNull(getRowValue(row, [
                        'outward_no',
                        'outward no',
                        'outward number'
                    ])),
                    categoryId,
                    toStringOrNull(office),
                    toStringOrNull(department),
                    toDateOrNull(dispatchDate, rowNumber),
                    toStringOrNull(courier),
                    toStringOrNull(getRowValue(row, [
                        'consignment_no',
                        'consignment no'
                    ])),
                    toNumberOrNull(getRowValue(row, ['weight']), 'Weight', rowNumber),
                    toNumberOrNull(
                        getRowValue(row, ['total_cost', 'total cost', 'cost']),
                        'Total Cost',
                        rowNumber
                    ),
                    toStringOrNull(getRowValue(row, ['remarks', 'remark'])),
                    req.user.id,
                    toIntegerOrNull(
                        getRowValue(row, ['status']),
                        'Status',
                        rowNumber
                    ) ?? 1,
                    outwardOfficeId !== undefined
                        ? toIntegerOrNull(
                            outwardOfficeId,
                            'Outward Office ID',
                            rowNumber
                        )
                        : toIntegerOrNull(
                            req.user.outward_office_id,
                            'Outward Office ID',
                            rowNumber
                        ),
                    toStringOrNull(getRowValue(row, [
                        'otherCourier',
                        'other courier'
                    ])),
                    toStringOrNull(getRowValue(row, ['otherOffice', 'other office']))
                ]
            };
        });

        const childSheets = [
            {
                name: 'PAN_CARD',
                categoryId: 2,
                rows: panCardRows,
                required: [
                    ['Person Name', ['person_name', 'person name']],
                    ['City', ['city']],
                    ['Coupon No', ['coupon_no', 'coupon no']]
                ]
            },
            {
                name: 'HARDWARE_ITEM',
                categoryId: 3,
                rows: hardwareRows,
                required: [
                    ['Serial No', ['serial_no', 'serial no']],
                    ['Item Name', ['item_name', 'item name']],
                    ['Responsible Person', [
                        'responsible_person',
                        'responsible person'
                    ]]
                ]
            },
            {
                name: 'BULK',
                categoryId: 4,
                rows: bulkRows,
                required: [
                    ['Name', ['name']],
                    ['City', ['city']],
                    ['Given To', ['given_to', 'given to']]
                ]
            }
        ];
        const childRows = [];
        const childCountByImportId = new Map();

        for (const sheet of childSheets) {
            for (let index = 0; index < sheet.rows.length; index++) {
                const rowNumber = index + 2;
                const row = sheet.rows[index];
                if (!row || typeof row !== 'object' || Array.isArray(row)) {
                    throw new ExcelValidationError(
                        `${sheet.name} row ${rowNumber}: Expected an object.`
                    );
                }

                const importId = toStringOrNull(
                    getRowValue(row, ['import_id', 'import id'])
                );
                const parentCategoryId = categoryByImportId.get(importId);
                if (!importId || parentCategoryId === undefined) {
                    throw new ExcelValidationError(
                        `${sheet.name} row ${rowNumber}: Import_ID does not match an Outward row.`
                    );
                }
                if (parentCategoryId !== sheet.categoryId) {
                    throw new ExcelValidationError(
                        `${sheet.name} row ${rowNumber}: Import_ID "${importId}" has a different category in Outward.`
                    );
                }

                const values = sheet.required.map(([fieldName, aliases]) => {
                    const value = getRowValue(row, aliases);
                    if (isEmptyValue(value)) {
                        throw new ExcelValidationError(
                            `${sheet.name} row ${rowNumber}: ${fieldName} is required.`
                        );
                    }
                    return toStringOrNull(value);
                });
                childRows.push({ importId, categoryId: sheet.categoryId, values });
                childCountByImportId.set(
                    importId,
                    (childCountByImportId.get(importId) || 0) + 1
                );
            }
        }

        for (const { importId } of normalizedRows) {
            if (!childCountByImportId.has(importId)) {
                throw new ExcelValidationError(
                    `Import_ID "${importId}" needs at least one matching category detail row.`
                );
            }
        }

        const outwardIdByImportId = new Map();
        for (const row of normalizedRows) {
            const [result] = await connection.query(
                `
                INSERT INTO outward (
                    sender_name,
                    receiver_name,
                    outward_no,
                    category_id,
                    office_id,
                    department_id,
                    dispatch_date,
                    courier_id,
                    consignment_no,
                    weight,
                    total_cost,
                    remarks,
                    created_by,
                    status,
                    outward_office_id,
                    otherCourier,
                    otherOffice
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `,
                row.values
            );
            await savedNumber(connection, 'outward', result.insertId, row.values[2]);
            outwardIdByImportId.set(row.importId, result.insertId);
        }

        for (const row of childRows) {
            const outwardId = outwardIdByImportId.get(row.importId);

            if (row.categoryId === 2) {
                await connection.query(
                    `INSERT INTO outward_pan_card
                        (outward_id, name, city, coupon_no, receive_date)
                     VALUES (?, ?, ?, ?, NOW())`,
                    [outwardId, ...row.values]
                );
            } else if (row.categoryId === 3) {
                await connection.query(
                    `INSERT INTO outward_hardware
                        (outward_id, serial_no, item_name, responsible_person)
                     VALUES (?, ?, ?, ?)`,
                    [outwardId, row.values[0], row.values[1], row.values[2]]
                );
            } else {
                await connection.query(
                    `INSERT INTO outward_bulk_items
                        (outward_id, name, city, given_to)
                     VALUES (?, ?, ?, ?)`,
                    [outwardId, ...row.values]
                );
            }
        }

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Outward Excel workbook saved successfully.',
            insertedCount: normalizedRows.length,
            insertedItemCount: childRows.length
        });
    } catch (error) {
        await connection.rollback();

        if (error instanceof ExcelValidationError) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message
        });
    } finally {
        connection.release();
    }
};

const saveOutwardCategoryRows = async (req, res) => {
    const connection = await db.getConnection();

    try {
        const rows = req.body.rows;
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Rows must be a non-empty array.'
            });
        }

        await connection.beginTransaction();
        let insertedItems = 0;

        for (let index = 0; index < rows.length; index++) {
            const row = rows[index];
            const rowNumber = index + 2;
            if (!row || typeof row !== 'object' || Array.isArray(row)) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: Expected an object.`
                );
            }

            const categoryValue = getRowValue(row, [
                'category_id',
                'category',
                'category_name'
            ]);
            const categoryName = normalizeHeader(categoryValue);
            const categoryIds = {
                pancard: 2,
                hardwareitem: 3,
                bulk: 4
            };
            const categoryId = categoryIds[categoryName] ??
                toIntegerOrNull(categoryValue, 'Category ID', rowNumber);
            if (![2, 3, 4].includes(categoryId)) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: Category must be PAN_CARD, HARDWARE_ITEM, or BULK.`
                );
            }

            const senderName = getRowValue(row, ['sender_name', 'sender name']);
            const receiverName = getRowValue(row, ['receiver_name', 'receiver name']);
            const office = getRowValue(row, ['office_id', 'office id']);
            const department = getRowValue(row, [
                'department_id',
                'department id'
            ]);
            const dispatchDate = getRowValue(row, [
                'dispatch_date',
                'dispatch date'
            ]);
            const courier = getRowValue(row, ['courier_id', 'courier id']);
            const requiredValues = [
                ['Sender Name', senderName],
                ['Receiver Name', receiverName],
                ['Office ID', office],
                ['Department ID', department],
                ['Dispatch Date', dispatchDate],
                ['Courier ID', courier]
            ];
            for (const [fieldName, value] of requiredValues) {
                if (isEmptyValue(value)) {
                    throw new ExcelValidationError(
                        `Row ${rowNumber}: ${fieldName} is required.`
                    );
                }
            }

            let detailValues;
            if (categoryId === 2) {
                detailValues = [
                    getRowValue(row, ['pan_person_name']),
                    getRowValue(row, ['pan_city']),
                    getRowValue(row, ['pan_coupon_no'])
                ];
            } else if (categoryId === 3) {
                detailValues = [
                    getRowValue(row, ['hardware_serial_no']),
                    getRowValue(row, ['hardware_item_name']),
                    getRowValue(row, ['hardware_responsible_person'])
                ];
            } else {
                detailValues = [
                    getRowValue(row, ['bulk_name']),
                    getRowValue(row, ['bulk_city']),
                    getRowValue(row, ['bulk_given_to'])
                ];
            }

            const detailNames = categoryId === 2
                ? ['PAN person name', 'PAN city', 'PAN coupon number']
                : categoryId === 3
                    ? ['Hardware serial number', 'Hardware item name', 'Responsible person']
                    : ['Bulk name', 'Bulk city', 'Given to'];
            for (let detailIndex = 0; detailIndex < detailValues.length; detailIndex++) {
                if (isEmptyValue(detailValues[detailIndex])) {
                    throw new ExcelValidationError(
                        `Row ${rowNumber}: ${detailNames[detailIndex]} is required for this category.`
                    );
                }
            }

            const outwardOfficeId = getRowValue(row, [
                'outward_office_id',
                'outward office id'
            ]);
            const [outwardResult] = await connection.query(
                `
                INSERT INTO outward (
                    sender_name,
                    receiver_name,
                    outward_no,
                    category_id,
                    office_id,
                    department_id,
                    dispatch_date,
                    courier_id,
                    consignment_no,
                    weight,
                    total_cost,
                    remarks,
                    created_by,
                    status,
                    outward_office_id,
                    otherCourier,
                    otherOffice
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `,
                [
                    toStringOrNull(senderName),
                    toStringOrNull(receiverName),
                    toStringOrNull(getRowValue(row, [
                        'outward_no',
                        'outward no',
                        'outward number'
                    ])),
                    categoryId,
                    toStringOrNull(office),
                    toStringOrNull(department),
                    toDateOrNull(dispatchDate, rowNumber),
                    toStringOrNull(courier),
                    toStringOrNull(getRowValue(row, [
                        'consignment_no',
                        'consignment no'
                    ])),
                    toNumberOrNull(getRowValue(row, ['weight']), 'Weight', rowNumber),
                    toNumberOrNull(
                        getRowValue(row, ['total_cost', 'total cost', 'cost']),
                        'Total Cost',
                        rowNumber
                    ),
                    toStringOrNull(getRowValue(row, ['remarks', 'remark'])),
                    req.user.id,
                    toIntegerOrNull(
                        getRowValue(row, ['status']),
                        'Status',
                        rowNumber
                    ) ?? 1,
                    outwardOfficeId !== undefined
                        ? toIntegerOrNull(
                            outwardOfficeId,
                            'Outward Office ID',
                            rowNumber
                        )
                        : toIntegerOrNull(
                            req.user.outward_office_id,
                            'Outward Office ID',
                            rowNumber
                        ),
                    toStringOrNull(getRowValue(row, [
                        'otherCourier',
                        'other courier'
                    ])),
                    toStringOrNull(getRowValue(row, ['otherOffice', 'other office']))
                ]
            );
            const outwardId = outwardResult.insertId;
            await savedNumber(connection, 'outward', outwardId, toStringOrNull(getRowValue(row,['outward_no','outward number'])));
            const detailValuesForInsert = [
                outwardId,
                ...detailValues.map((value) => toStringOrNull(value))
            ];

            if (categoryId === 2) {
                await connection.query(
                    `INSERT INTO outward_pan_card
                        (outward_id, name, city, coupon_no, receive_date)
                     VALUES (?, ?, ?, ?, NOW())`,
                    detailValuesForInsert
                );
            } else if (categoryId === 3) {
                await connection.query(
                    `INSERT INTO outward_hardware
                        (outward_id, serial_no, item_name, responsible_person)
                     VALUES (?, ?, ?, ?)`,
                    detailValuesForInsert
                );
            } else {
                await connection.query(
                    `INSERT INTO outward_bulk_items
                        (outward_id, name, city, given_to)
                     VALUES (?, ?, ?, ?)`,
                    detailValuesForInsert
                );
            }

            insertedItems++;
        }

        await connection.commit();
        return res.status(201).json({
            success: true,
            message: 'Outward Excel rows saved successfully.',
            insertedCount: rows.length,
            insertedItemCount: insertedItems
        });
    } catch (error) {
        await connection.rollback();

        if (error instanceof ExcelValidationError) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message
        });
    } finally {
        connection.release();
    }
};

exports.saveExcelRows = async (req, res) => {
    if (req.body?.includeCategoryDetails === true) {
        return saveOutwardCategoryRows(req, res);
    }
    if (req.body?.sheets) {
        return saveOutwardWorkbook(req, res);
    }

    const connection = await db.getConnection();

    try {
        const rows = req.body.rows;
        if (!Array.isArray(rows) || rows.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'Rows must be a non-empty array.'
            });
        }

        await connection.beginTransaction();

        const normalizedRows = rows.map((row, index) => {
            const rowNumber = index + 2;

            if (!row || typeof row !== 'object' || Array.isArray(row)) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: Expected an object.`
                );
            }

            const outwardNo = getRowValue(row, [
                'outward_no',
                'outward no',
                'outward number',
                'inward no'
            ]);
            const senderName = getRowValue(row, ['sender_name', 'sender name', 'sender']);
            const receiverName = getRowValue(row, [
                'receiver_name',
                'receiver name',
                'receiver'
            ]);
            const category = getRowValue(row, [
                'category_id',
                'category',
                'category_name'
            ]);
            const categoryIds = {
                pancard: 2,
                hardwareitem: 3,
                bulk: 4
            };
            const parsedCategoryId = categoryIds[normalizeHeader(category)] ?? Number(category);
            const categoryId = [2, 3, 4].includes(parsedCategoryId)
                ? parsedCategoryId
                : null;

            const office = getRowValue(row, ['office_id', 'office', 'office_name']);
            const department = getRowValue(row, [
                'department_id',
                'department',
                'department_name'
            ]);
            const dispatchDate = getRowValue(row, ['dispatch_date', 'date']);
            const courier = getRowValue(row, [
                'courier_id',
                'courier',
                'courier_name'
            ]);
            const consignmentNo = getRowValue(row, [
                'consignment_no',
                'consignment no'
            ]);
            const weight = getRowValue(row, ['weight']);
            const totalCost = getRowValue(row, [
                'total_cost',
                'total cost',
                'cost'
            ]);
            const remarks = getRowValue(row, ['remarks', 'remark']);
            const status = getRowValue(row, ['status']);
            const outwardOfficeId = getRowValue(row, [
                'outward_office_id',
                'outward office id'
            ]);
            const otherCourier = getRowValue(row, ['otherCourier', 'other courier']);
            const otherOffice = getRowValue(row, ['otherOffice', 'other office']);
            const detailConfig = categoryId === null ? null : {
                2: {
                    property: 'SelectpanCards',
                    fields: [
                        ['PAN person name', ['person_name']],
                        ['PAN city', ['city']],
                        ['PAN coupon number', ['coupon_no']]
                    ]
                },
                3: {
                    property: 'hardwareItems',
                    fields: [
                        ['Hardware item name', ['item_name']],
                        ['Hardware serial number', ['serial_no']],
                        ['Responsible person', ['responsible_person']]
                    ]
                },
                4: {
                    property: 'bulkItems',
                    fields: [
                        ['Bulk name', ['name']],
                        ['Bulk city', ['city']],
                        ['Given to', ['given_to']]
                    ]
                }
            }[categoryId];
            const details = detailConfig ? row[detailConfig.property] : undefined;
            if (details !== undefined && !Array.isArray(details)) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: Category details must be an array.`
                );
            }

            const normalizedDetails = (details || []).map((detail, detailIndex) => {
                if (!detail || typeof detail !== 'object' || Array.isArray(detail)) {
                    throw new ExcelValidationError(
                        `Row ${rowNumber}: Category detail ${detailIndex + 1} must be an object.`
                    );
                }

                return detailConfig.fields.map(([fieldName, aliases]) => {
                    const value = getRowValue(detail, aliases);
                    if (isEmptyValue(value)) {
                        throw new ExcelValidationError(
                            `Row ${rowNumber}: ${fieldName} is required for category detail ${detailIndex + 1}.`
                        );
                    }
                    return toStringOrNull(value);
                });
            });

            if (
                outwardNo === undefined &&
                senderName === undefined &&
                receiverName === undefined &&
                category === undefined &&
                office === undefined &&
                department === undefined &&
                dispatchDate === undefined &&
                courier === undefined &&
                consignmentNo === undefined &&
                weight === undefined &&
                totalCost === undefined &&
                remarks === undefined &&
                status === undefined &&
                outwardOfficeId === undefined &&
                otherCourier === undefined &&
                otherOffice === undefined
            ) {
                throw new ExcelValidationError(
                    `Row ${rowNumber}: No supported Excel columns were found.`
                );
            }

            const parsedOutwardOfficeId =
                outwardOfficeId !== undefined
                    ? toIntegerOrNull(outwardOfficeId, 'Outward Office ID', rowNumber)
                    : toIntegerOrNull(
                        req.user.outward_office_id,
                        'Outward Office ID',
                        rowNumber
                    );

            return {
                values: [
                    toStringOrNull(senderName),
                    toStringOrNull(receiverName),
                    toStringOrNull(outwardNo),
                    toStringOrNull(category),
                    toStringOrNull(office),
                    toStringOrNull(department),
                    toDateOrNull(dispatchDate, rowNumber),
                    toStringOrNull(courier),
                    toStringOrNull(consignmentNo),
                    toNumberOrNull(weight, 'Weight', rowNumber),
                    toNumberOrNull(totalCost, 'Total Cost', rowNumber),
                    toStringOrNull(remarks),
                    req.user.id,
                    toIntegerOrNull(status, 'Status', rowNumber) ?? 1,
                    parsedOutwardOfficeId,
                    toStringOrNull(otherCourier),
                    toStringOrNull(otherOffice)
                ],
                categoryId,
                details: normalizedDetails
            };
        });

        for (const row of normalizedRows) {
            const [result] = await connection.query(
                `
                INSERT INTO outward (
                    sender_name,
                    receiver_name,
                    outward_no,
                    category_id,
                    office_id,
                    department_id,
                    dispatch_date,
                    courier_id,
                    consignment_no,
                    weight,
                    total_cost,
                    remarks,
                    created_by,
                    status,
                    outward_office_id,
                    otherCourier,
                    otherOffice
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                `,
                row.values
            );

            await savedNumber(connection, 'outward', result.insertId, row.values[2]);
            for (const detail of row.details) {
                if (row.categoryId === 2) {
                    await connection.query(
                        `INSERT INTO outward_pan_card
                            (outward_id, name, city, coupon_no, receive_date)
                         VALUES (?, ?, ?, ?, NOW())`,
                        [result.insertId, ...detail]
                    );
                } else if (row.categoryId === 3) {
                    await connection.query(
                        `INSERT INTO outward_hardware
                            (outward_id, item_name, serial_no, responsible_person)
                         VALUES (?, ?, ?, ?)`,
                        [result.insertId, ...detail]
                    );
                } else {
                    await connection.query(
                        `INSERT INTO outward_bulk_items
                            (outward_id, name, city, given_to)
                         VALUES (?, ?, ?, ?)`,
                        [result.insertId, ...detail]
                    );
                }
            }
        }

        await connection.commit();

        return res.status(201).json({
            success: true,
            message: 'Excel rows saved successfully.',
            insertedCount: normalizedRows.length
        });
    } catch (error) {
        await connection.rollback();

        if (error instanceof ExcelValidationError) {
            return res.status(400).json({
                success: false,
                message: error.message
            });
        }

        return res.status(500).json({
            success: false,
            message: error.message
        });
    } finally {
        connection.release();
    }
};


exports.getOutwards = async (req, res) => {
    try {
        const [outwards] = await db.query(`
     SELECT
    o.*, DATE_FORMAT(o.dispatch_date, "%Y-%m-%d") AS dispatch_date, DATE_FORMAT(o.destn_recvd_dt, "%Y-%m-%d") AS destn_recvd_dt,
    off.office_name,
    oc.category_name,
    ct.courier_name,
    o.department_id,
    d.dept_name, COALESCE(d.dept_name,o.department_id) AS department_name,
    d.dept_code
FROM outward o

LEFT JOIN offices off
    ON o.office_id = off.id

LEFT JOIN outward_categories oc
    ON o.category_id = oc.id

LEFT JOIN courier_types ct
    ON o.courier_id = ct.id

LEFT JOIN departments d
    ON o.department_id = d.id

ORDER BY o.id DESC;
        `);
        for (const item of outwards) {
            // PAN CARD
            if (item.category_id == 2) {
                const [panCards] = await db.query(`
                    SELECT *, DATE_FORMAT(receive_date,'%Y-%m-%d') AS receive_date
                    FROM outward_pan_card
                    WHERE outward_id = ?
                `, [item.id]);
                item.SelectpanCards = panCards;
            }
            // HARDWARE
            if (item.category_id == 3) {
                const [hardwareItems] = await db.query(`
                    SELECT *
                    FROM outward_hardware
                    WHERE outward_id = ?
                `, [item.id]);
                item.hardwareItems = hardwareItems;
            }
            // BULK ITEMS
            if (item.category_id == 4) {

                const [bulkItems] = await db.query(`
                    SELECT *
                    FROM outward_bulk_items
                    WHERE outward_id = ?
                `, [item.id]);

                item.bulkItems = bulkItems;
            }
        }
        res.status(200).json({
            success: true,
            data: outwards
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// exports.getOutwards = async (req, res) => {
//     try {
//         const [rows] = await db.query(`
//             SELECT * FROM outward
//             ORDER BY id DESC
//         `);
//         res.status(200).json({
//             success: true,
//             data: rows
//         });
//     } catch (error) {
//         res.status(500).json({
//             success: false,
//             message: error.message
//         });
//     }

// };


exports.insideOutwardupdate = async (req,res) => {
    const {status,destn_recvd_dt,destn_recvd_tm,received_by,destn_recvd_rmrks}=req.body;
    let received;
    try {
        received=require('../services/outward-importer/importer').date(destn_recvd_dt,'Receipt date');
    } catch { received=null; }
    if(Number(status)!==3 || !received || !/^([01]\d|2[0-3]):[0-5]\d$/.test(destn_recvd_tm)
        || !received_by?.trim?.() || received_by.length>100 || destn_recvd_rmrks?.length>1000)
        return res.status(422).json({message:'Enter destination receipt status, date, time and receiver.'});
    try {
        // Receiving a dispatch must never replace its original category details.
        const [result]=await db.execute(
            'UPDATE outward SET status=3,destn_recvd_dt=?,destn_recvd_tm=?,received_by=?,destn_recvd_rmrks=? '+
            'WHERE id=? AND office_id=? AND status=2 AND (dispatch_date IS NULL OR dispatch_date<=?)',
            [received,destn_recvd_tm,received_by.trim(),destn_recvd_rmrks||null,req.params.id,String(req.user.office_id),received]);
        if(!result.affectedRows)return res.status(409).json({message:'Check destination, dispatch status and receipt date.'});
        return res.json({success:true,message:'Destination receipt saved.'});
    } catch {
        return res.status(500).json({message:'Unable to save receipt.'});
    }
};
exports.Outwardupdate = async (req, res) => {
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const { id } = req.params;

        const {
            outward_no,
            dispatch_date,
            consignment_no,
            weight,
            total_cost,
            remarks,
            sender_name,
            receiver_name,
            hardwareItems = [],
            bulkItems = [],
            SelectpanCards = [],
            otherCourier,
            otherOffice,
            status
        } = req.body;

        // Helper functions
        const toNumberOrNull = (value) => {
            if (value === "" || value === null || value === undefined) {
                return null;
            }

            const num = Number(value);
            return Number.isNaN(num) ? null : num;
        };

        const toStringOrNull = (value) => {
            if (value === "" || value === null || value === undefined) {
                return null;
            }

            return String(value).trim();
        };

        // Accept alternate field names
        const rawCategory = req.body.category_id ?? req.body.category;
        const rawOffice = req.body.office_id ?? req.body.office;
        const rawDept = req.body.department_id ?? req.body.department;
        const rawCourier = req.body.courier_id ?? req.body.courier;

        // Convert values
        const category_id = toNumberOrNull(rawCategory);
        const office_id = toStringOrNull(rawOffice);

        // VARCHAR columns
        const department_id = toStringOrNull(rawDept);
        const courier_id = toStringOrNull(rawCourier);

        // DECIMAL columns
        const finalWeight = toNumberOrNull(weight);
        const finalTotalCost = toNumberOrNull(total_cost);

        const updateQuery = `
            UPDATE outward
            SET
                sender_name = COALESCE(?, sender_name),
                receiver_name = COALESCE(?, receiver_name),
                category_id = COALESCE(?, category_id),
                office_id = COALESCE(?, office_id),
                department_id = COALESCE(?, department_id),
                dispatch_date = COALESCE(?, dispatch_date),
                courier_id = COALESCE(?, courier_id),
                consignment_no = COALESCE(?, consignment_no),
                weight = COALESCE(?, weight),
                total_cost = COALESCE(?, total_cost),
                remarks = COALESCE(?, remarks),
                status = COALESCE(?, status),
                otherCourier = COALESCE(?, otherCourier),
                otherOffice = COALESCE(?, otherOffice)
            WHERE id = ? AND outward_office_id = ? AND status = 1
        `;

        const [updated] = await connection.query(updateQuery, [
            toStringOrNull(sender_name),
            toStringOrNull(receiver_name),
            category_id,
            office_id,
            department_id,
            dispatch_date || null,
            courier_id,
            toStringOrNull(consignment_no),
            finalWeight,
            finalTotalCost,
            toStringOrNull(remarks),
            toNumberOrNull(status),
            toStringOrNull(otherCourier),
            toStringOrNull(otherOffice),
            id, req.user.office_id
        ]);

        if (!updated.affectedRows) {
            await connection.rollback();
            return res.status(404).json({message:'Outward record unavailable.'});
        }
        // A partial edit must not erase children that the caller omitted.
        const detailKey = {2:'SelectpanCards',3:'hardwareItems',4:'bulkItems'}[category_id];
        if (!category_id || (detailKey && !Array.isArray(req.body[detailKey]))) {
            await connection.rollback();
            return res.status(422).json({message:'Include the category and its detail rows.'});
        }
        // Delete existing details
        await connection.query(
            `DELETE FROM outward_pan_card WHERE outward_id = ?`,
            [id]
        );

        await connection.query(
            `DELETE FROM outward_hardware WHERE outward_id = ?`,
            [id]
        );

        await connection.query(
            `DELETE FROM outward_bulk_items WHERE outward_id = ?`,
            [id]
        );

        // PAN Cards
        if (
            category_id === 2 &&
            Array.isArray(SelectpanCards) &&
            SelectpanCards.length > 0
        ) {
            for (const item of SelectpanCards) {
                await connection.query(
                    `
                    INSERT INTO outward_pan_card
                    (
                        outward_id,
                        name,
                        city,
                        coupon_no,
                        receive_date
                    )
                    VALUES (?, ?, ?, ?, ?)
                    `,
                    [
                        id,
                        item.person_name,
                        item.city,
                        item.coupon_no,
                        item.receive_date || new Date()
                    ]
                );
            }
        }

        // Hardware Items
        if (
            category_id === 3 &&
            Array.isArray(hardwareItems) &&
            hardwareItems.length > 0
        ) {
            for (const item of hardwareItems) {
                await connection.query(
                    `
                    INSERT INTO outward_hardware
                    (
                        outward_id,
                        item_name,
                        serial_no,
                        responsible_person
                    )
                    VALUES (?, ?, ?, ?)
                    `,
                    [
                        id,
                        item.item_name,
                        item.serial_no,
                        item.responsible_person
                    ]
                );
            }
        }

        // Bulk Items
        if (
            category_id === 4 &&
            Array.isArray(bulkItems) &&
            bulkItems.length > 0
        ) {
            for (const item of bulkItems) {
                await connection.query(
                    `
                    INSERT INTO outward_bulk_items
                    (
                        outward_id,
                        name,
                        city,
                        given_to
                    )
                    VALUES (?, ?, ?, ?)
                    `,
                    [
                        id,
                        item.name,
                        item.city,
                        item.given_to
                    ]
                );
            }
        }

        await connection.commit();

        return res.status(200).json({
            success: true,
            message: "Outward updated successfully"
        });

    } catch (error) {
        await connection.rollback();
        console.error("Outward Update Error:", error);

        return res.status(500).json({
            success: false,
            message: error.message
        });

    } finally {
        connection.release();
    }
};
exports.InsideOutwardrecords = async (req, res) => {
    try {
        const [outwards] = await db.query(`
                     SELECT
    o.*, DATE_FORMAT(o.dispatch_date, "%Y-%m-%d") AS dispatch_date, DATE_FORMAT(o.destn_recvd_dt, "%Y-%m-%d") AS destn_recvd_dt,
    oc.category_name,
    off.office_name,
    ct.courier_name,
    
    d.dept_name, COALESCE(d.dept_name,o.department_id) AS department_name,
    d.dept_code
FROM outward o
LEFT JOIN outward_categories oc
    ON o.category_id = oc.id
LEFT JOIN offices off
    ON o.office_id = off.id
LEFT JOIN courier_types ct
    ON o.courier_id = ct.id
LEFT JOIN departments d
    ON o.department_id = d.id
WHERE o.status = 2
ORDER BY o.id DESC;
        `);

        for (const item of outwards) {

            // PAN CARD

            if (item.category_id == 2) {

                const [panCards] = await db.query(`
                    SELECT *, DATE_FORMAT(receive_date,'%Y-%m-%d') AS receive_date
                    FROM outward_pan_card
                    WHERE outward_id = ?
                `, [item.id]);

                item.SelectpanCards = panCards;

            }

            // HARDWARE

            if (item.category_id == 3) {

                const [hardwareItems] = await db.query(`
                    SELECT *
                    FROM outward_hardware
                    WHERE outward_id = ?
                `, [item.id]);

                item.hardwareItems = hardwareItems;

            }

            // BULK ITEMS

            if (item.category_id == 4) {

                const [bulkItems] = await db.query(`
                    SELECT *
                    FROM outward_bulk_items
                    WHERE outward_id = ?
                `, [item.id]);

                item.bulkItems = bulkItems;

            }

        }

        res.status(200).json({
            success: true,
            data: outwards
        });

    } catch (error) {

        res.status(500).json({
            success: false,
            message: error.message
        });

    }
};