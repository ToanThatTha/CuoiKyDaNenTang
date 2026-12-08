// Các model đơn giản ánh xạ JSON từ backend.

int _int(dynamic v) => v is int ? v : (v is num ? v.toInt() : int.tryParse('$v') ?? 0);
double? _dbl(dynamic v) => v == null ? null : (v is num ? v.toDouble() : double.tryParse('$v'));
List<String> _strList(dynamic v) => v is List ? v.map((e) => e.toString()).toList() : <String>[];

class AppUser {
  final int id;
  final String fullName;
  final String? email;
  final String? phone;
  final String status;
  final String? avatarUrl;
  AppUser({required this.id, required this.fullName, this.email, this.phone, required this.status, this.avatarUrl});
  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: _int(j['id']),
        fullName: j['fullName'] ?? '',
        email: j['email'],
        phone: j['phone'],
        status: j['status'] ?? 'ACTIVE',
        avatarUrl: j['avatarUrl'],
      );
}

class Venue {
  final int id;
  final String name;
  final String address;
  final String? district;
  final String? phone;
  final List<String> images;
  final List<String> amenities;
  final double? latitude;
  final double? longitude;
  final String openTime;
  final String closeTime;
  final bool isOpenNow;
  final int activeCourts;
  final int? minPrice;
  final int? maxPrice;
  final double? rating;
  final int reviewCount;
  final double? distanceKm;
  final String? description;
  final String? rules;
  final List<Court> courts;
  final List<PriceRow> priceTable;
  final Map<String, dynamic> ratingDistribution;
  /// Quy tắc đặt sân riêng của cơ sở (thời lượng, số ngày đặt trước tối đa...)
  final Map<String, dynamic> bookingRules;

  Venue({
    required this.id,
    required this.name,
    required this.address,
    this.district,
    this.phone,
    this.images = const [],
    this.amenities = const [],
    this.latitude,
    this.longitude,
    required this.openTime,
    required this.closeTime,
    this.isOpenNow = false,
    this.activeCourts = 0,
    this.minPrice,
    this.maxPrice,
    this.rating,
    this.reviewCount = 0,
    this.distanceKm,
    this.description,
    this.rules,
    this.courts = const [],
    this.priceTable = const [],
    this.ratingDistribution = const {},
    this.bookingRules = const {},
  });

  bool get hasLocation => latitude != null && longitude != null;

  factory Venue.fromJson(Map<String, dynamic> j) => Venue(
        id: _int(j['id']),
        name: j['name'] ?? '',
        address: j['address'] ?? '',
        district: j['district'],
        phone: j['phone'],
        images: _strList(j['images']),
        amenities: _strList(j['amenities']),
        latitude: _dbl(j['latitude']),
        longitude: _dbl(j['longitude']),
        openTime: j['openTime'] ?? '06:00',
        closeTime: j['closeTime'] ?? '22:00',
        isOpenNow: j['isOpenNow'] == true,
        activeCourts: _int(j['activeCourts'] ?? (j['courts'] is List ? (j['courts'] as List).where((c) => c['status'] == 'ACTIVE').length : 0)),
        minPrice: j['minPrice'] == null ? null : _int(j['minPrice']),
        maxPrice: j['maxPrice'] == null ? null : _int(j['maxPrice']),
        rating: _dbl(j['rating']),
        reviewCount: _int(j['reviewCount']),
        distanceKm: _dbl(j['distanceKm']),
        description: j['description'],
        rules: j['rules'],
        courts: j['courts'] is List ? (j['courts'] as List).map((c) => Court.fromJson(Map<String, dynamic>.from(c))).toList() : const [],
        priceTable: j['priceTable'] is List ? (j['priceTable'] as List).map((c) => PriceRow.fromJson(Map<String, dynamic>.from(c))).toList() : const [],
        ratingDistribution: j['ratingDistribution'] is Map ? Map<String, dynamic>.from(j['ratingDistribution']) : const {},
        bookingRules: j['bookingRules'] is Map ? Map<String, dynamic>.from(j['bookingRules']) : const {},
      );
}

class Court {
  final int id;
  final String name;
  final String status;
  final String? courtType;
  Court({required this.id, required this.name, required this.status, this.courtType});
  factory Court.fromJson(Map<String, dynamic> j) => Court(id: _int(j['id']), name: j['name'] ?? '', status: j['status'] ?? 'ACTIVE', courtType: j['courtType']);
}

class PriceRow {
  final String name;
  final String courtName;
  final List<int> daysOfWeek;
  final String startTime;
  final String endTime;
  final int pricePerHour;
  final bool isPeak;
  final bool applyOnHoliday;
  PriceRow({required this.name, required this.courtName, required this.daysOfWeek, required this.startTime, required this.endTime, required this.pricePerHour, required this.isPeak, required this.applyOnHoliday});
  factory PriceRow.fromJson(Map<String, dynamic> j) => PriceRow(
        name: j['name'] ?? '',
        courtName: j['courtName'] ?? '',
        daysOfWeek: j['daysOfWeek'] is List ? (j['daysOfWeek'] as List).map(_int).toList() : <int>[],
        startTime: j['startTime'] ?? '',
        endTime: j['endTime'] ?? '',
        pricePerHour: _int(j['pricePerHour']),
        isPeak: j['isPeak'] == true,
        applyOnHoliday: j['applyOnHoliday'] == true,
      );
}

class Slot {
  final String start;
  final String end;
  final String status; // AVAILABLE | BOOKED | BLOCKED | PAST | CLOSED
  final int? pricePerHour;
  final bool isPeak;
  final String? reason;
  Slot({required this.start, required this.end, required this.status, this.pricePerHour, this.isPeak = false, this.reason});
  bool get available => status == 'AVAILABLE';
  factory Slot.fromJson(Map<String, dynamic> j) {
    final p = j['price'];
    return Slot(
      start: j['start'],
      end: j['end'],
      status: j['status'],
      pricePerHour: p is Map ? _int(p['pricePerHour']) : null,
      isPeak: p is Map && p['isPeak'] == true,
      reason: j['reason'],
    );
  }
}

class CourtAvailability {
  final Court court;
  final List<Slot> slots;
  final bool holiday;
  final int slotMinutes;
  CourtAvailability({required this.court, required this.slots, required this.holiday, required this.slotMinutes});
  factory CourtAvailability.fromJson(Map<String, dynamic> j) => CourtAvailability(
        court: Court.fromJson(Map<String, dynamic>.from(j['court'])),
        slots: (j['slots'] as List).map((s) => Slot.fromJson(Map<String, dynamic>.from(s))).toList(),
        holiday: j['holiday'] == true,
        slotMinutes: _int(j['slotMinutes'] ?? 30),
      );
}

class Booking {
  final Map<String, dynamic> raw;
  Booking(this.raw);

  int get id => _int(raw['id']);
  String get code => raw['code'] ?? '';
  String get status => raw['status'] ?? '';
  String get paymentStatus => raw['paymentStatus'] ?? 'UNPAID';
  String get paymentMethod => raw['paymentMethod'] ?? 'CASH';
  String get date => raw['date'] ?? '';
  String get startTime => raw['startTime'] ?? '';
  String get endTime => raw['endTime'] ?? '';
  int get durationMinutes => _int(raw['durationMinutes']);
  int get subtotal => _int(raw['subtotal']);
  int get discount => _int(raw['discount']);
  int get total => _int(raw['total']);
  int get deposit => _int(raw['deposit']);
  int get paidAmount => _int(raw['paidAmount']);
  int get remaining => _int(raw['remaining']);
  String? get note => raw['note'];
  String? get statusReason => raw['statusReason'];
  String get courtName => raw['court']?['name'] ?? '';
  String get venueName => raw['court']?['venue']?['name'] ?? '';
  String get venueAddress => raw['court']?['venue']?['address'] ?? '';
  double? get venueLat => _dbl(raw['court']?['venue']?['latitude']);
  double? get venueLng => _dbl(raw['court']?['venue']?['longitude']);
  int? get venueId => raw['court']?['venue']?['id'] == null ? null : _int(raw['court']['venue']['id']);
  bool get canCancel => raw['canCancel'] == true;
  bool get canPay => raw['canPay'] == true;
  bool get canReview => raw['canReview'] == true;
  bool get hasReview => raw['review'] != null;
  String? get promoCode => raw['promotion']?['code'];
  List<Map<String, dynamic>> get payments => raw['payments'] is List ? (raw['payments'] as List).map((e) => Map<String, dynamic>.from(e)).toList() : [];
  List<Map<String, dynamic>> get segments {
    final pb = raw['priceBreakdown'];
    if (pb is Map && pb['segments'] is List) return (pb['segments'] as List).map((e) => Map<String, dynamic>.from(e)).toList();
    return [];
  }

  List<Map<String, dynamic>> get logs => raw['logs'] is List ? (raw['logs'] as List).map((e) => Map<String, dynamic>.from(e)).toList() : [];
}

class AppNotification {
  final int id;
  final String type;
  final String title;
  final String body;
  final bool isRead;
  final int? bookingId;
  final String createdAt;
  AppNotification({required this.id, required this.type, required this.title, required this.body, required this.isRead, this.bookingId, required this.createdAt});
  factory AppNotification.fromJson(Map<String, dynamic> j) => AppNotification(
        id: _int(j['id']),
        type: j['type'] ?? '',
        title: j['title'] ?? '',
        body: j['body'] ?? '',
        isRead: j['isRead'] == true,
        bookingId: j['bookingId'] == null ? null : _int(j['bookingId']),
        createdAt: j['createdAt'] ?? '',
      );
}
