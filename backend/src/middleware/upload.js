const path = require('path');
const multer = require('multer');
const { randomCode } = require('../lib/codes');
const { badRequest } = require('../lib/errors');

const storage = multer.diskStorage({
  destination: path.join(__dirname, '../../uploads'),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    cb(null, `${Date.now()}_${randomCode(8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) return cb(badRequest('Chỉ chấp nhận ảnh JPG, PNG, WEBP, GIF'));
    cb(null, true);
  },
});

module.exports = upload;
