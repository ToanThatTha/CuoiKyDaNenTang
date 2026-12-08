const router = require('express').Router();
const ExcelJS = require('exceljs');
const { ah, badRequest } = require('../../lib/errors');
const { requirePerm, scopedVenueId } = require('../../middleware/auth');
const { isValidDate, todayVN, dayjs } = require('../../lib/time');
const reports = require('../../services/report.service');

// Quản lý/nhân viên luôn bị giới hạn ở cơ sở của mình; quản trị hệ thống chọn được cơ sở
function range(req, defaultDays = 6) {
  const q = req.query;
  const to = isValidDate(q.to) ? q.to : todayVN();
  const from = isValidDate(q.from) ? q.from : dayjs(to).subtract(defaultDays, 'day').format('YYYY-MM-DD');
  if (from > to) throw badRequest('Ngày bắt đầu phải trước ngày kết thúc');
  if (dayjs(to).diff(dayjs(from), 'day') > 366 * 5) throw badRequest('Khoảng thời gian quá dài');
  return { from, to, venueId: scopedVenueId(req, q.venueId), courtId: q.courtId ? Number(q.courtId) : undefined };
}

const perm = requirePerm('reports.view');

// QL01 — Dashboard tổng quan
router.get('/dashboard', perm, ah(async (req, res) => res.json(await reports.dashboard(range(req)))));

// QL06 — Doanh thu theo ngày/tháng/năm
router.get(
  '/reports/revenue',
  perm,
  ah(async (req, res) => {
    const groupBy = ['day', 'month', 'year'].includes(req.query.groupBy) ? req.query.groupBy : 'day';
    res.json(await reports.revenue({ ...range(req, 29), groupBy }));
  })
);

// QL06 — So sánh giữa các sân, giờ đặt, tỷ lệ lấp đầy
router.get('/reports/courts', perm, ah(async (req, res) => res.json(await reports.byCourt(range(req, 29)))));

// QL06 — Xuất Excel / CSV
router.get(
  '/reports/export',
  perm,
  ah(async (req, res) => {
    const r = range(req, 29);
    const groupBy = ['day', 'month', 'year'].includes(req.query.groupBy) ? req.query.groupBy : 'day';
    const [rev, courts] = await Promise.all([reports.revenue({ ...r, groupBy }), reports.byCourt(r)]);
    const fname = `bao-cao-doanh-thu_${r.from}_${r.to}`;

    const revCols = [
      ['Kỳ', 'period'], ['Doanh thu (đ)', 'revenue'], ['Tiền mặt', 'cash'], ['Online (VNPAY)', 'online'], ['Chuyển khoản', 'transfer'],
      ['Số đơn', 'bookings'], ['Hoàn thành', 'completed'], ['Hủy/Từ chối', 'cancelled'], ['Giờ đã đặt', 'bookedHours'],
    ];
    const courtCols = [
      ['Cơ sở', 'venueName'], ['Sân', 'courtName'], ['Doanh thu (đ)', 'revenue'], ['Số đơn', 'bookings'], ['Giờ đã đặt', 'bookedHours'], ['Giờ khả dụng', 'capacityHours'], ['Tỷ lệ lấp đầy (%)', 'occupancyRate'],
    ];

    if (req.query.format === 'csv') {
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [];
      lines.push(esc(`Báo cáo doanh thu ${r.from} → ${r.to}`));
      lines.push(revCols.map((c) => esc(c[0])).join(','));
      for (const row of rev.rows) lines.push(revCols.map((c) => esc(row[c[1]])).join(','));
      lines.push(revCols.map((c, i) => esc(i === 0 ? 'TỔNG' : rev.totals[c[1]])).join(','));
      lines.push('');
      lines.push(courtCols.map((c) => esc(c[0])).join(','));
      for (const row of courts) lines.push(courtCols.map((c) => esc(row[c[1]])).join(','));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fname}.csv"`);
      return res.send('﻿' + lines.join('\r\n')); // BOM để Excel đọc đúng tiếng Việt
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'ShuttleUp Admin';
    const addSheet = (name, cols, rows, total) => {
      const ws = wb.addWorksheet(name);
      ws.columns = cols.map(([header, key]) => ({ header, key, width: Math.max(14, header.length + 4) }));
      ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
      rows.forEach((row) => ws.addRow(row));
      if (total) {
        const t = ws.addRow({ ...total, [cols[0][1]]: 'TỔNG' });
        t.font = { bold: true };
      }
      cols.forEach(([, key], i) => {
        if (['revenue', 'cash', 'online', 'transfer'].includes(key)) ws.getColumn(i + 1).numFmt = '#,##0';
      });
    };
    addSheet('Doanh thu', revCols, rev.rows, rev.totals);
    addSheet('Theo sân', courtCols, courts);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${fname}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  })
);

module.exports = router;
