ALTER TABLE `bills`
    ADD COLUMN `bill_number` VARCHAR(64) NULL,
    ADD COLUMN `account_number_snapshot` VARCHAR(255) NULL,
    ADD COLUMN `subscriber_name_snapshot` VARCHAR(255) NULL,
    ADD COLUMN `phone_snapshot` VARCHAR(32) NULL,
    ADD COLUMN `route_id_snapshot` CHAR(36) NULL,
    ADD COLUMN `route_name_snapshot` VARCHAR(255) NULL,
    ADD COLUMN `plan_type_snapshot` ENUM('METERED', 'FIXED_AMPERE') NULL,
    ADD COLUMN `tariff_amp_price_id` CHAR(36) NULL,
    ADD COLUMN `previous_reading_snapshot` INTEGER NULL,
    ADD COLUMN `current_reading_snapshot` INTEGER NULL,
    ADD COLUMN `kwh_rate_snapshot` DECIMAL(12, 4) NULL,
    ADD COLUMN `amperage_snapshot` INTEGER NULL,
    ADD COLUMN `fixed_monthly_price_snapshot` DECIMAL(12, 2) NULL;

UPDATE `bills`
SET `bill_number` = CONCAT('BILL-LEGACY-', `id`)
WHERE `bill_number` IS NULL;

ALTER TABLE `bills`
    MODIFY COLUMN `bill_number` VARCHAR(64) NOT NULL,
    MODIFY COLUMN `status` ENUM('ISSUED', 'PARTIAL', 'PAID', 'UNPAID', 'PARTIALLY_PAID') NOT NULL DEFAULT 'UNPAID',
    ADD CONSTRAINT `bills_tariff_amp_price_id_fkey`
        FOREIGN KEY (`tariff_amp_price_id`) REFERENCES `tariff_amp_prices`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE UNIQUE INDEX `bills_bill_number_key` ON `bills`(`bill_number`);

CREATE TABLE `bill_balance_transfers` (
    `id` CHAR(36) NOT NULL,
    `source_bill_id` CHAR(36) NOT NULL,
    `target_bill_id` CHAR(36) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `bill_balance_transfers_source_bill_id_target_bill_id_key`(`source_bill_id`, `target_bill_id`),
    INDEX `bill_balance_transfers_source_bill_id_created_at_idx`(`source_bill_id`, `created_at`),
    INDEX `bill_balance_transfers_target_bill_id_created_at_idx`(`target_bill_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `bill_balance_transfers`
    ADD CONSTRAINT `bill_balance_transfers_source_bill_id_fkey`
        FOREIGN KEY (`source_bill_id`) REFERENCES `bills`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `bill_balance_transfers_target_bill_id_fkey`
        FOREIGN KEY (`target_bill_id`) REFERENCES `bills`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `bill_balance_transfers_created_by_fkey`
        FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
        ON DELETE RESTRICT ON UPDATE CASCADE;
