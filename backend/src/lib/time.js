// Toàn bộ nghiệp vụ dùng giờ Việt Nam (UTC+7, không có DST)
const dayjs = require('dayjs');
const utc = require('dayjs/plugin/utc');
dayjs.extend(utc);

const VN_OFFSET = 7 * 60;

/** Tạo thời điểm từ ngày 'YYYY-MM-DD' + giờ 'HH:mm' theo giờ VN */
function vnDateTime(date, time = '00:00') {
  if (time === '24:00') return dayjs(`${date}T00:00:00+07:00`).add(1, 'day');
  return dayjs(`${date}T${time}:00+07:00`);
}

/** Chuyển Date bất kỳ sang dayjs ở giờ VN để format/đọc giờ */
const toVN = (d) => dayjs(d).utcOffset(VN_OFFSET);
const todayVN = () => toVN(new Date()).format('YYYY-MM-DD');

function timeToMinutes(t) {
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + m;
}
function minutesToTime(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Thứ trong tuần (0 = CN) của ngày 'YYYY-MM-DD' */
function dayOfWeek(date) {
  return vnDateTime(date, '12:00').utcOffset(VN_OFFSET).day();
}

/** Khoảng [start, end) bao trùm các ngày theo giờ VN */
function vnDayRange(fromDate, toDate = fromDate) {
  return { start: vnDateTime(fromDate).toDate(), end: vnDateTime(toDate).add(1, 'day').toDate() };
}

const isValidDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && dayjs(s).isValid();
const isValidTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(s);

module.exports = { dayjs, VN_OFFSET, vnDateTime, toVN, todayVN, timeToMinutes, minutesToTime, dayOfWeek, vnDayRange, isValidDate, isValidTime };
