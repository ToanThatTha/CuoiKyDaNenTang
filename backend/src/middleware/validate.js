const { badRequest } = require('../lib/errors');

/** validate(schema, 'body' | 'query' | 'params') — dùng zod, ghi đè dữ liệu đã chuẩn hóa vào req.valid */
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(badRequest(details[0]?.message || 'Dữ liệu không hợp lệ', 'VALIDATION_ERROR', details));
  }
  req.valid = { ...(req.valid || {}), [source]: result.data };
  next();
};

module.exports = { validate };
