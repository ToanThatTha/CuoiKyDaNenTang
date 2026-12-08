class AppError extends Error {
  constructor(status, message, code = 'ERROR', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (msg, code = 'BAD_REQUEST', details) => new AppError(400, msg, code, details);
const unauthorized = (msg = 'Chưa đăng nhập hoặc phiên đã hết hạn', code = 'UNAUTHORIZED') => new AppError(401, msg, code);
const forbidden = (msg = 'Bạn không có quyền thực hiện thao tác này', code = 'FORBIDDEN') => new AppError(403, msg, code);
const notFound = (msg = 'Không tìm thấy dữ liệu', code = 'NOT_FOUND') => new AppError(404, msg, code);
const conflict = (msg, code = 'CONFLICT', details) => new AppError(409, msg, code, details);

// Bọc handler async để lỗi được chuyển tới error middleware
const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, ah };
