-- AlterTable
ALTER TABLE `DeletedRecord` MODIFY `type` ENUM('ORDER', 'INVOICE', 'PAYMENT', 'COMPANY', 'FOOD_ITEM', 'CUSTOMER', 'CUSTOMER_PURCHASE', 'CUSTOMER_PAYMENT') NOT NULL;

-- CreateTable
CREATE TABLE `Customer` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `notes` TEXT NULL,
    `openingBalance` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Customer_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerPurchase` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `purchaseDate` DATE NOT NULL,
    `totalAmount` DECIMAL(12, 2) NOT NULL,
    `notes` VARCHAR(500) NULL,
    `createdBy` VARCHAR(100) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CustomerPurchase_customerId_purchaseDate_idx`(`customerId`, `purchaseDate`),
    INDEX `CustomerPurchase_purchaseDate_idx`(`purchaseDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerPurchaseItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `purchaseId` INTEGER NOT NULL,
    `foodItemId` INTEGER NULL,
    `itemName` VARCHAR(100) NOT NULL,
    `unitPrice` DECIMAL(10, 2) NOT NULL,
    `unitCost` DECIMAL(10, 2) NULL,
    `quantity` INTEGER NOT NULL,
    `lineTotal` DECIMAL(12, 2) NOT NULL,

    INDEX `CustomerPurchaseItem_purchaseId_idx`(`purchaseId`),
    INDEX `CustomerPurchaseItem_foodItemId_idx`(`foodItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CustomerPayment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `customerId` INTEGER NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `paymentDate` DATE NOT NULL,
    `method` ENUM('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER') NOT NULL,
    `notes` VARCHAR(500) NULL,
    `createdBy` VARCHAR(100) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CustomerPayment_customerId_paymentDate_idx`(`customerId`, `paymentDate`),
    INDEX `CustomerPayment_paymentDate_idx`(`paymentDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CustomerPurchase` ADD CONSTRAINT `CustomerPurchase_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPurchaseItem` ADD CONSTRAINT `CustomerPurchaseItem_purchaseId_fkey` FOREIGN KEY (`purchaseId`) REFERENCES `CustomerPurchase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPurchaseItem` ADD CONSTRAINT `CustomerPurchaseItem_foodItemId_fkey` FOREIGN KEY (`foodItemId`) REFERENCES `FoodItem`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CustomerPayment` ADD CONSTRAINT `CustomerPayment_customerId_fkey` FOREIGN KEY (`customerId`) REFERENCES `Customer`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

