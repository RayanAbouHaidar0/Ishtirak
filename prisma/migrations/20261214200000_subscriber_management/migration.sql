ALTER TABLE `subscribers`
    ADD COLUMN `phone` VARCHAR(32) NULL,
    ADD COLUMN `address` TEXT NULL,
    ADD COLUMN `notes` TEXT NULL,
    ADD COLUMN `updated_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0);

CREATE INDEX `subscribers_status_idx` ON `subscribers`(`status`);
