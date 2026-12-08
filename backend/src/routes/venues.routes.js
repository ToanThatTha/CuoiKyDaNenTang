const router = require('express').Router();
const { z } = require('zod');
const prisma = require('../lib/prisma');
const { ah, notFound } = require('../lib/errors');
const { validate } = require('../middleware/validate');
const { todayVN, toVN, timeToMinutes, isValidDate } = require('../lib/time');
const bookingService = require('../services/booking.service');
const settings = require('../lib/settings');

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function ratingsFor(venueIds) {
  const groups = await prisma.review.groupBy({ by: ['venueId'], where: { venueId: { in: venueIds }, hidden: false }, _avg: { rating: true }, _count: { _all: true } });
  return Object.fromEntries(groups.map((g) => [g.venueId, { avg: g._avg.rating ? +g._avg.rating.toFixed(1) : null, count: g._count._all }]));
}

const listSchema = z.object({
  q: z.string().trim().optional(),
  district: z.string().trim().optional(),
  minPrice: z.coerce.number().int().optional(),
  maxPrice: z.coerce.number().int().optional(),
  amenities: z.string().optional(), // "Wifi,Gửi xe"
  openNow: z.enum(['true', 'false']).optional(),
  sort: z.enum(['price_asc', 'price_desc', 'distance', 'rating', 'name']).optional(),
  lat: z.coerce.number().optional(),
  lng: z.coerce.number().optional(),
});

// KH02 — Danh sách / tìm kiếm / lọc / sắp xếp cơ sở sân
router.get(
  '/',
  validate(listSchema, 'query'),
  ah(async (req, res) => {
    const { q, district, minPrice, maxPrice, amenities, openNow, sort, lat, lng } = req.valid.query;
    const where = { status: 'ACTIVE' };
    if (q) where.OR = [{ name: { contains: q } }, { address: { contains: q } }, { district: { contains: q } }, { city: { contains: q } }];
    if (district) where.district = { contains: district };

    const venues = await prisma.venue.findMany({
      where,
      include: {
        courts: { where: { status: { not: 'INACTIVE' } }, select: { id: true, name: true, status: true } },
        priceRules: { where: { active: true }, select: { pricePerHour: true } },
      },
    });
    const ratings = await ratingsFor(venues.map((v) => v.id));
    const nowMin = timeToMinutes(toVN(new Date()).format('HH:mm'));
    const wanted = amenities ? amenities.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : [];

    let items = venues.map((v) => {
      const prices = v.priceRules.map((r) => r.pricePerHour);
      const minP = prices.length ? Math.min(...prices) : null;
      const maxP = prices.length ? Math.max(...prices) : null;
      return {
        id: v.id,
        name: v.name,
        address: v.address,
        district: v.district,
        city: v.city,
        phone: v.phone,
        images: v.images || [],
        amenities: v.amenities || [],
        latitude: v.latitude,
        longitude: v.longitude,
        openTime: v.openTime,
        closeTime: v.closeTime,
        isOpenNow: nowMin >= timeToMinutes(v.openTime) && nowMin < timeToMinutes(v.closeTime),
        activeCourts: v.courts.filter((c) => c.status === 'ACTIVE').length,
        totalCourts: v.courts.length,
        minPrice: minP,
        maxPrice: maxP,
        rating: ratings[v.id]?.avg ?? null,
        reviewCount: ratings[v.id]?.count ?? 0,
        distanceKm: lat != null && lng != null && v.latitude != null && v.longitude != null ? +haversineKm(lat, lng, v.latitude, v.longitude).toFixed(2) : null,
      };
    });

    if (minPrice != null) items = items.filter((v) => v.maxPrice != null && v.maxPrice >= minPrice);
    if (maxPrice != null) items = items.filter((v) => v.minPrice != null && v.minPrice <= maxPrice);
    if (wanted.length) items = items.filter((v) => wanted.every((w) => v.amenities.some((a) => String(a).toLowerCase() === w)));
    if (openNow === 'true') items = items.filter((v) => v.isOpenNow && v.activeCourts > 0);

    const cmp = {
      price_asc: (a, b) => (a.minPrice ?? Infinity) - (b.minPrice ?? Infinity),
      price_desc: (a, b) => (b.minPrice ?? -Infinity) - (a.minPrice ?? -Infinity),
      distance: (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity),
      rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
      name: (a, b) => a.name.localeCompare(b.name, 'vi'),
    }[sort || (lat != null ? 'distance' : 'name')];
    items.sort(cmp);
    res.json({ items, total: items.length });
  })
);

// Danh sách tiện ích có trong hệ thống (cho bộ lọc)
router.get(
  '/amenities',
  ah(async (req, res) => {
    const venues = await prisma.venue.findMany({ where: { status: 'ACTIVE' }, select: { amenities: true, district: true } });
    const amenities = [...new Set(venues.flatMap((v) => v.amenities || []))].sort();
    const districts = [...new Set(venues.map((v) => v.district).filter(Boolean))].sort();
    res.json({ amenities, districts });
  })
);

// KH02 — Chi tiết cơ sở: hình ảnh, địa chỉ, giờ mở cửa, bảng giá, nội quy
router.get(
  '/:id',
  ah(async (req, res) => {
    const id = Number(req.params.id);
    const v = await prisma.venue.findFirst({
      where: { id, status: 'ACTIVE' },
      include: {
        courts: { where: { status: { not: 'INACTIVE' } }, orderBy: { name: 'asc' } },
        priceRules: { where: { active: true }, orderBy: [{ startTime: 'asc' }], include: { court: { select: { name: true } } } },
      },
    });
    if (!v) throw notFound('Không tìm thấy cơ sở');
    const ratings = await ratingsFor([id]);
    const dist = await prisma.review.groupBy({ by: ['rating'], where: { venueId: id, hidden: false }, _count: { _all: true } });
    res.json({
      ...v,
      images: v.images || [],
      amenities: v.amenities || [],
      priceTable: v.priceRules.map((r) => ({
        id: r.id,
        name: r.name,
        courtName: r.court?.name ?? 'Tất cả sân',
        daysOfWeek: r.daysOfWeek.split(',').map(Number),
        startTime: r.startTime,
        endTime: r.endTime,
        pricePerHour: r.pricePerHour,
        isPeak: r.isPeak,
        applyOnHoliday: r.applyOnHoliday,
      })),
      priceRules: undefined,
      rating: ratings[id]?.avg ?? null,
      reviewCount: ratings[id]?.count ?? 0,
      ratingDistribution: Object.fromEntries(dist.map((d) => [d.rating, d._count._all])),
      // Quy tắc đặt sân riêng của cơ sở (thời lượng, đặt trước tối đa...) cho app hiển thị
      bookingRules: await settings.get('booking', id),
    });
  })
);

// KH09 — Xem đánh giá
router.get(
  '/:id/reviews',
  ah(async (req, res) => {
    const venueId = Number(req.params.id);
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Number(req.query.pageSize) || 10);
    const where = { venueId, hidden: false };
    const [items, total] = await Promise.all([
      prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { user: { select: { fullName: true, avatarUrl: true } }, court: { select: { name: true } } },
      }),
      prisma.review.count({ where }),
    ]);
    res.json({ items, total, page, pageSize });
  })
);

// KH04 — Lịch trống của tất cả sân trong cơ sở theo ngày
router.get(
  '/:id/availability',
  ah(async (req, res) => {
    const date = isValidDate(req.query.date) ? req.query.date : todayVN();
    const courts = await prisma.court.findMany({ where: { venueId: Number(req.params.id), status: { not: 'INACTIVE' } }, orderBy: { name: 'asc' } });
    const data = await Promise.all(courts.map((c) => bookingService.courtAvailability(c.id, date)));
    res.json({ date, courts: data });
  })
);

module.exports = router;
