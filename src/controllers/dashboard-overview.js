'use strict';
const db = require('../config/db');

// Fetch only register metadata. Do not send recipient details or document links.
async function overview(user, pool = db) {
  const office = user.office_id || null;
  const origin = user.outward_office_id || null;
  const destination = office == null ? null : String(office);
  const [[counts], [recent]] = await Promise.all([
    pool.execute(`
      SELECT
        (SELECT COUNT(*) FROM inward WHERE office_id=?) AS outsideCount,
        (SELECT COUNT(*) FROM outward WHERE office_id=? AND status=2) AS insideCount,
        COUNT(*) AS outwardCount,
        COUNT(CASE WHEN status=1 THEN 1 END) AS pending,
        COUNT(CASE WHEN status=2 THEN 1 END) AS dispatched,
        COUNT(CASE WHEN status=3 THEN 1 END) AS received
      FROM outward WHERE outward_office_id=?`, [office, destination, origin]),
    pool.execute(`
      SELECT kind, reference, status, DATE_FORMAT(created_at,'%Y-%m-%d') AS created
      FROM (
        (SELECT id, 'outside' AS kind, inward_no AS reference, 3 AS status, created_at
         FROM inward WHERE office_id=? ORDER BY created_at DESC, id DESC LIMIT 5)
        UNION ALL
        (SELECT id, 'insideinward', outward_no, status, created_at FROM outward
         WHERE office_id=? AND status IN (2,3) ORDER BY created_at DESC, id DESC LIMIT 5)
        UNION ALL
        (SELECT id, 'all', outward_no, status, created_at FROM outward
         WHERE outward_office_id=? ORDER BY created_at DESC, id DESC LIMIT 5)
      ) entries
      ORDER BY created_at DESC, id DESC, kind LIMIT 5`, [office, destination, origin])
  ]);
  return { ...counts[0], recent };
}

async function dashboardOverview(req, res) {
  try {
    res.set('Cache-Control','private, no-store');
    res.json(await overview(req.user));
  } catch (error) {
    console.error('Dashboard overview unavailable',error.code);
    res.status(500).json({message:'Could not load the dashboard.'});
  }
}
module.exports = { overview, dashboardOverview };
