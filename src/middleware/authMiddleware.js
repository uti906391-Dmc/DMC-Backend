const jwt = require('jsonwebtoken');

const  verifyToken = (req, res, next) => {
    
    try {
        const authHeader = req.headers.authorization || req.headers.Authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ success: false, message: 'No token provided' });
        }
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, process.env.JWT_SECRET || 'change_this_secret');
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(401).json({ success: false, message: 'Invalid or expired token' });
    }
};

module.exports = { verifyToken };


// const jwt = require('jsonwebtoken');
// const verifyToken = (req, res, next) => {
//     try {
//         const authHeader = req.headers.authorization || req.headers.Authorization;
//         if (!authHeader || !authHeader.startsWith('Bearer ')) {
//             return res.status(401).json({success: false,message: 'Token not provided' });
//         }
//         const token = authHeader.split(' ')[1];
//         jwt.verify(
//             token,
//             process.env.JWT_SECRET || 'change_this_secret',
//             (err, decoded) => {
//                 if (err) {
//                     return res.status(401).json({
//                         success: false,
//                         message: 'Token expired or invalid'
//                     });
//                 }
//                 req.user = decoded;
//                 next();
//             }
//         );
//     } catch (error) {
//         console.error('Token Verification Error:', error);
//         return res.status(401).json({
//             success: false,
//             message: 'Authentication failed'
//         });
//     }
// };

// module.exports = { verifyToken };
