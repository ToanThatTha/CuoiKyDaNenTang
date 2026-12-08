import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

final _money = NumberFormat.decimalPattern('vi_VN');

String money(num? v) => '${_money.format(v ?? 0)}đ';

const weekdayShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/// DateTime.weekday: 1 = Thứ 2 ... 7 = CN
String weekdayLabel(DateTime d) => weekdayShort[d.weekday % 7];

String ymd(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
String dmy(DateTime d) => DateFormat('dd/MM/yyyy').format(d);

DateTime? parseDate(dynamic s) => s == null ? null : DateTime.tryParse(s.toString())?.toLocal();
String dateTimeText(dynamic s) {
  final d = parseDate(s);
  return d == null ? '' : DateFormat('HH:mm dd/MM/yyyy').format(d);
}

String durationText(int minutes) {
  final h = minutes ~/ 60;
  final m = minutes % 60;
  if (m == 0) return '$h giờ';
  if (h == 0) return '$m phút';
  return '${h}h$m';
}

class StatusStyle {
  final String label;
  final Color color;
  const StatusStyle(this.label, this.color);
}

const bookingStatus = {
  'PENDING': StatusStyle('Chờ xác nhận', Color(0xFFD97706)),
  'CONFIRMED': StatusStyle('Đã xác nhận', Color(0xFF2563EB)),
  'CHECKED_IN': StatusStyle('Đã đến sân', Color(0xFF0891B2)),
  'IN_USE': StatusStyle('Đang chơi', Color(0xFF7C3AED)),
  'COMPLETED': StatusStyle('Hoàn thành', Color(0xFF16A34A)),
  'CANCELLED': StatusStyle('Đã hủy', Color(0xFF6B7280)),
  'REJECTED': StatusStyle('Bị từ chối', Color(0xFFDC2626)),
};

const paymentStatus = {
  'UNPAID': StatusStyle('Chưa thanh toán', Color(0xFF6B7280)),
  'DEPOSIT_PAID': StatusStyle('Đã đặt cọc', Color(0xFFEA580C)),
  'PAID': StatusStyle('Đã thanh toán', Color(0xFF16A34A)),
  'REFUNDED': StatusStyle('Đã hoàn tiền', Color(0xFF7C3AED)),
};

const txnStatus = {
  'PENDING': StatusStyle('Chờ xử lý', Color(0xFFD97706)),
  'SUCCESS': StatusStyle('Thành công', Color(0xFF16A34A)),
  'FAILED': StatusStyle('Thất bại', Color(0xFFDC2626)),
  'VOIDED': StatusStyle('Đã hủy', Color(0xFF6B7280)),
};

const methodLabel = {'CASH': 'Tiền mặt', 'VNPAY': 'VNPAY', 'BANK_TRANSFER': 'Chuyển khoản'};
