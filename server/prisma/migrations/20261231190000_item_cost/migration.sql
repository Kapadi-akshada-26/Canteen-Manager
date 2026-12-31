-- AlterTable
ALTER TABLE `FoodItem` ADD COLUMN `costPrice` DECIMAL(10, 2) NULL;

-- AlterTable
ALTER TABLE `OrderItem` ADD COLUMN `unitCost` DECIMAL(10, 2) NULL;
