const prisma = require('./prisma');

/** Ghi nhật ký thao tác quan trọng (QL07) */
/** venueId mặc định là cơ sở của người thao tác (ADMIN: truyền venueId của đối tượng nếu có) */
async function audit(req, action, entity, entityId, detail, venueId) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: req?.user?.id ?? null,
        action,
        entity,
        entityId: entityId != null ? String(entityId) : null,
        detail: detail ?? undefined,
        ip: req?.ip?.slice(0, 64) ?? null,
        venueId: venueId ?? req?.user?.venueId ?? null,
      },
    });
  } catch (e) {
    console.error('[audit] failed', e.message);
  }
}

module.exports = { audit };
