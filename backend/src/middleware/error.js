const { AppError } = require('../lib/errors');
const env = require('../config/env');

function notFoundHandler(req, res) {
  res.status(404).json({ message: `Không tìm thấy API: ${req.method} ${req.originalUrl}`, code: 'ROUTE_NOT_FOUND' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ message: err.message, code: err.code, details: err.details });
  }
  if (err?.name === 'MulterError') {
    return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'Ảnh vượt quá 5MB' : err.message, code: 'UPLOAD_ERROR' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'JSON không hợp lệ', code: 'INVALID_JSON' });
  }
  // Lỗi ràng buộc unique của Prisma
  if (err?.code === 'P2002') {
    return res.status(409).json({ message: 'Dữ liệu bị trùng', code: 'DUPLICATE', details: err.meta });
  }
  if (err?.code === 'P2025') {
    return res.status(404).json({ message: 'Không tìm thấy dữ liệu', code: 'NOT_FOUND' });
  }
  console.error(err);
  res.status(500).json({ message: 'Lỗi hệ thống', code: 'INTERNAL_ERROR', ...(env.isProd ? {} : { error: err.message }) });
}

module.exports = { notFoundHandler, errorHandler };
