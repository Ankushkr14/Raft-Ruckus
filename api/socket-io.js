// Vercel WebSocket function entry point.
const { server } = require('../server');
module.exports = server;
module.exports.config = { maxDuration: 300 };
