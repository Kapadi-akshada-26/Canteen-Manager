-- CreateTable
CREATE TABLE `BusinessSettings` (
    `id` INTEGER NOT NULL DEFAULT 1,
    `businessName` VARCHAR(150) NOT NULL DEFAULT 'My Canteen',
    `address` TEXT NULL,
    `phone` VARCHAR(30) NULL,
    `email` VARCHAR(191) NULL,
    `gstNumber` VARCHAR(15) NULL,
    `paymentDetails` TEXT NULL,
    `invoiceFooter` TEXT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
