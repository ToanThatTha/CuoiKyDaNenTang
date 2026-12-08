import 'package:flutter_test/flutter_test.dart';
import 'package:shuttleup_app/core/format.dart';

void main() {
  test('Định dạng thời lượng', () {
    expect(durationText(60), '1 giờ');
    expect(durationText(90), '1h30');
    expect(durationText(30), '30 phút');
  });

  test('Nhãn thứ trong tuần', () {
    expect(weekdayLabel(DateTime(2026, 10, 18)), 'CN'); // Chủ nhật
    expect(weekdayLabel(DateTime(2026, 10, 19)), 'T2');
  });
}
