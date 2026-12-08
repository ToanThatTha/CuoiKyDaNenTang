-- DropIndex
DROP INDEX `Holiday_date_key` ON `Holiday`;

-- DropIndex
DROP INDEX `Promotion_code_key` ON `Promotion`;

-- AlterTable
ALTER TABLE `AuditLog` ADD COLUMN `venueId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Holiday` ADD COLUMN `venueId` INTEGER NULL;

-- AlterTable
ALTER TABLE `Promotion` ADD COLUMN `venueId` INTEGER NULL;

-- AlterTable
ALTER TABLE `SupportRequest` ADD COLUMN `venueId` INTEGER NULL;

-- AlterTable
ALTER TABLE `User` ADD COLUMN `venueId` INTEGER NULL,
    MODIFY `role` ENUM('CUSTOMER', 'STAFF', 'MANAGER', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER';

-- CreateTable
CREATE TABLE `CustomerVenueStatus` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `venueId` INTEGER NOT NULL,
    `status` ENUM('ACTIVE', 'RESTRICTED', 'LOCKED') NOT NULL,
    `reason` VARCHAR(255) NULL,
    `updatedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `CustomerVenueStatus_userId_venueId_key`(`userId`, `venueId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `AuditLog_venueId_idx` ON `AuditLog`(`venueId`);

-- CreateIndex
CREATE UNIQUE INDEX `Holiday_date_venueId_key` ON `Holiday`(`date`, `venueId`);

-- CreateIndex
CREATE UNIQUE INDEX `Promotion_code_venueId_key` ON `Promotion`(`code`, `venueId`);

-- CreateIndex
CREATE INDEX `SupportRequest_venueId_idx` ON `SupportRequest`(`venueId`);

-- CreateIndex
CREATE INDEX `User_venueId_idx` ON `User`(`venueId`);

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerVenueStatus` ADD CONSTRAINT `CustomerVenueStatus_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerVenueStatus` ADD CONSTRAINT `CustomerVenueStatus_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Holiday` ADD CONSTRAINT `Holiday_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Promotion` ADD CONSTRAINT `Promotion_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SupportRequest` ADD CONSTRAINT `SupportRequest_venueId_fkey` FOREIGN KEY (`venueId`) REFERENCES `Venue`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- ================= Chuyển dữ liệu cũ sang mô hình phân quyền theo cơ sở =================
-- Trước đây MANAGER quản lý mọi cơ sở → giữ nguyên quyền đó bằng vai trò ADMIN (quản trị hệ thống)
UPDATE `User` SET `role` = 'ADMIN' WHERE `role` = 'MANAGER' AND `venueId` IS NULL;

-- Nếu hệ thống chỉ có 1 cơ sở: tự gán nhân viên cũ vào cơ sở đó
-- (nhiều cơ sở thì quản trị hệ thống gán thủ công ở trang Nhân viên)
UPDATE `User` SET `venueId` = (SELECT MIN(`id`) FROM `Venue`)
WHERE `role` = 'STAFF' AND `venueId` IS NULL AND (SELECT COUNT(*) FROM `Venue`) = 1;

-- Yêu cầu hỗ trợ cũ: lấy cơ sở theo đơn đặt sân
UPDATE `SupportRequest` sr
  JOIN `Booking` b ON sr.`bookingId` = b.`id`
  JOIN `Court` c ON b.`courtId` = c.`id`
SET sr.`venueId` = c.`venueId`
WHERE sr.`venueId` IS NULL;
