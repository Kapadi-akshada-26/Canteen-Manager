-- Meal sessions, order times, delivery status, order change history, recurring schedules,
-- closure dates and payment allocations.
-- The order of the steps is set by hand: existing data is copied before the old column is dropped.

-- AlterTable
ALTER TABLE `Order` ADD COLUMN `deliveryStatus` ENUM('PENDING', 'DELIVERED', 'UNDELIVERED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    ADD COLUMN `mealSession` ENUM('BREAKFAST', 'MID_MORNING', 'LUNCH', 'EVENING_SNACKS', 'DINNER', 'OTHER') NOT NULL DEFAULT 'OTHER',
    ADD COLUMN `placedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    ADD COLUMN `requestedDeliveryTime` VARCHAR(5) NULL,
    ADD COLUMN `scheduleDate` DATE NULL,
    ADD COLUMN `scheduleId` INTEGER NULL;

-- AlterTable
ALTER TABLE `InvoiceItem` ADD COLUMN `mealSession` ENUM('BREAKFAST', 'MID_MORNING', 'LUNCH', 'EVENING_SNACKS', 'DINNER', 'OTHER') NULL;

-- CreateTable
CREATE TABLE `OrderChange` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `orderId` INTEGER NOT NULL,
    `action` ENUM('CREATED', 'EDITED', 'CONFIRMED', 'DELIVERED', 'UNDELIVERED', 'CANCELLED', 'REOPENED') NOT NULL,
    `changes` JSON NOT NULL,
    `snapshot` JSON NOT NULL,
    `reason` VARCHAR(500) NULL,
    `changedBy` VARCHAR(100) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `OrderChange_orderId_id_idx`(`orderId`, `id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RecurringOrderSchedule` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `companyId` INTEGER NOT NULL,
    `mealSession` ENUM('BREAKFAST', 'MID_MORNING', 'LUNCH', 'EVENING_SNACKS', 'DINNER', 'OTHER') NOT NULL,
    `weekdays` INTEGER NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NULL,
    `requestedDeliveryTime` VARCHAR(5) NULL,
    `notes` TEXT NULL,
    `autoGenerate` BOOLEAN NOT NULL DEFAULT true,
    `status` ENUM('ACTIVE', 'PAUSED', 'CANCELLED') NOT NULL DEFAULT 'ACTIVE',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RecurringOrderSchedule_companyId_status_idx`(`companyId`, `status`),
    INDEX `RecurringOrderSchedule_status_startDate_idx`(`status`, `startDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RecurringOrderScheduleItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `scheduleId` INTEGER NOT NULL,
    `foodItemId` INTEGER NOT NULL,
    `quantity` INTEGER NOT NULL,

    INDEX `RecurringOrderScheduleItem_foodItemId_idx`(`foodItemId`),
    UNIQUE INDEX `RecurringOrderScheduleItem_scheduleId_foodItemId_key`(`scheduleId`, `foodItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ClosureDate` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `date` DATE NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `type` ENUM('NATIONAL_HOLIDAY', 'CLOSURE') NOT NULL DEFAULT 'CLOSURE',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ClosureDate_date_key`(`date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PaymentAllocation` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `paymentId` INTEGER NOT NULL,
    `invoiceId` INTEGER NULL,
    `amount` DECIMAL(12, 2) NOT NULL,

    INDEX `PaymentAllocation_invoiceId_idx`(`invoiceId`),
    UNIQUE INDEX `PaymentAllocation_paymentId_invoiceId_key`(`paymentId`, `invoiceId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Order_orderDate_mealSession_idx` ON `Order`(`orderDate`, `mealSession`);

-- CreateIndex
CREATE INDEX `Order_deliveryStatus_orderDate_idx` ON `Order`(`deliveryStatus`, `orderDate`);

-- CreateIndex
CREATE UNIQUE INDEX `Order_scheduleId_scheduleDate_key` ON `Order`(`scheduleId`, `scheduleDate`);

-- AddForeignKey
ALTER TABLE `Order` ADD CONSTRAINT `Order_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `RecurringOrderSchedule`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `OrderChange` ADD CONSTRAINT `OrderChange_orderId_fkey` FOREIGN KEY (`orderId`) REFERENCES `Order`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecurringOrderSchedule` ADD CONSTRAINT `RecurringOrderSchedule_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `Company`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecurringOrderScheduleItem` ADD CONSTRAINT `RecurringOrderScheduleItem_scheduleId_fkey` FOREIGN KEY (`scheduleId`) REFERENCES `RecurringOrderSchedule`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RecurringOrderScheduleItem` ADD CONSTRAINT `RecurringOrderScheduleItem_foodItemId_fkey` FOREIGN KEY (`foodItemId`) REFERENCES `FoodItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `PaymentAllocation_paymentId_fkey` FOREIGN KEY (`paymentId`) REFERENCES `Payment`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `PaymentAllocation_invoiceId_fkey` FOREIGN KEY (`invoiceId`) REFERENCES `Invoice`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Existing orders: received time = when they were typed in, delivery status from the order status.
-- Their meal session stays OTHER, because it was never recorded.
UPDATE `Order` SET `placedAt` = `createdAt`,
    `deliveryStatus` = CASE `status` WHEN 'DELIVERED' THEN 'DELIVERED' WHEN 'CANCELLED' THEN 'CANCELLED' ELSE 'PENDING' END;

-- Existing payments: each one becomes a single allocation (NULL invoice = opening balance)
INSERT INTO `PaymentAllocation` (`paymentId`, `invoiceId`, `amount`)
SELECT `id`, `invoiceId`, `amount` FROM `Payment`;

-- Quantities and amounts must be above zero
ALTER TABLE `OrderItem` ADD CONSTRAINT `OrderItem_quantity_positive` CHECK (`quantity` > 0);
ALTER TABLE `RecurringOrderScheduleItem` ADD CONSTRAINT `ScheduleItem_quantity_positive` CHECK (`quantity` > 0);
ALTER TABLE `PaymentAllocation` ADD CONSTRAINT `PaymentAllocation_amount_positive` CHECK (`amount` > 0);

-- Payment.invoiceId is now PaymentAllocation.invoiceId
ALTER TABLE `Payment` DROP FOREIGN KEY `Payment_invoiceId_fkey`;

DROP INDEX `Payment_invoiceId_idx` ON `Payment`;

ALTER TABLE `Payment` DROP COLUMN `invoiceId`;
