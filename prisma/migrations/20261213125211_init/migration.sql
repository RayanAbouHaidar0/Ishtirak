-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password_hash` TEXT NOT NULL,
    `role` ENUM('OPERATOR', 'OFFICE', 'READER', 'COLLECTOR') NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `users_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `routes` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `sort_order` INTEGER NOT NULL,

    UNIQUE INDEX `routes_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `subscribers` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(255) NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `route_id` CHAR(36) NOT NULL,
    `route_position` INTEGER NOT NULL,
    `plan_type` ENUM('METERED', 'FIXED_AMPERE') NOT NULL,
    `amperage` INTEGER NULL,
    `status` ENUM('ACTIVE', 'INACTIVE') NOT NULL DEFAULT 'ACTIVE',
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `subscribers_code_key`(`code`),
    INDEX `subscribers_route_id_idx`(`route_id`),
    UNIQUE INDEX `subscribers_route_id_route_position_key`(`route_id`, `route_position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tariffs` (
    `id` CHAR(36) NOT NULL,
    `billing_month` DATE NOT NULL,
    `kwh_rate` DECIMAL(12, 4) NOT NULL,
    `fixed_fee` DECIMAL(12, 2) NOT NULL,
    `status` ENUM('DRAFT', 'LOCKED') NOT NULL DEFAULT 'DRAFT',
    `created_by` CHAR(36) NOT NULL,

    UNIQUE INDEX `tariffs_billing_month_key`(`billing_month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tariff_amp_prices` (
    `id` CHAR(36) NOT NULL,
    `tariff_id` CHAR(36) NOT NULL,
    `amperage` INTEGER NOT NULL,
    `monthly_price` DECIMAL(12, 2) NOT NULL,

    UNIQUE INDEX `tariff_amp_prices_tariff_id_amperage_key`(`tariff_id`, `amperage`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `readings` (
    `id` CHAR(36) NOT NULL,
    `client_uuid` CHAR(36) NOT NULL,
    `subscriber_id` CHAR(36) NOT NULL,
    `billing_month` DATE NOT NULL,
    `previous_reading` INTEGER NOT NULL,
    `current_reading` INTEGER NOT NULL,
    `consumption_kwh` INTEGER NOT NULL,
    `photo_url` TEXT NULL,
    `status` ENUM('OK', 'FLAGGED', 'APPROVED') NOT NULL DEFAULT 'OK',
    `flag_reason` TEXT NULL,
    `entered_by` CHAR(36) NOT NULL,
    `entered_at` DATETIME(0) NOT NULL,
    `synced_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `readings_client_uuid_key`(`client_uuid`),
    INDEX `readings_status_idx`(`status`),
    UNIQUE INDEX `readings_subscriber_id_billing_month_key`(`subscriber_id`, `billing_month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bills` (
    `id` CHAR(36) NOT NULL,
    `subscriber_id` CHAR(36) NOT NULL,
    `billing_month` DATE NOT NULL,
    `tariff_id` CHAR(36) NOT NULL,
    `reading_id` CHAR(36) NULL,
    `consumption_kwh` INTEGER NULL,
    `energy_amount` DECIMAL(12, 2) NOT NULL,
    `fixed_fee` DECIMAL(12, 2) NOT NULL,
    `previous_balance` DECIMAL(12, 2) NOT NULL,
    `total_due` DECIMAL(12, 2) NOT NULL,
    `amount_paid` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `status` ENUM('ISSUED', 'PARTIAL', 'PAID') NOT NULL DEFAULT 'ISSUED',
    `share_token` VARCHAR(255) NOT NULL,
    `issued_by` CHAR(36) NOT NULL,
    `issued_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `bills_reading_id_key`(`reading_id`),
    UNIQUE INDEX `bills_share_token_key`(`share_token`),
    INDEX `bills_status_idx`(`status`),
    INDEX `bills_billing_month_idx`(`billing_month`),
    UNIQUE INDEX `bills_subscriber_id_billing_month_key`(`subscriber_id`, `billing_month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payments` (
    `id` CHAR(36) NOT NULL,
    `client_uuid` CHAR(36) NOT NULL,
    `bill_id` CHAR(36) NOT NULL,
    `amount` DECIMAL(12, 2) NOT NULL,
    `receipt_number` VARCHAR(255) NOT NULL,
    `received_by` CHAR(36) NOT NULL,
    `received_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    UNIQUE INDEX `payments_client_uuid_key`(`client_uuid`),
    UNIQUE INDEX `payments_receipt_number_key`(`receipt_number`),
    INDEX `payments_bill_id_idx`(`bill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bill_adjustments` (
    `id` CHAR(36) NOT NULL,
    `bill_id` CHAR(36) NOT NULL,
    `amount_delta` DECIMAL(12, 2) NOT NULL,
    `reason` TEXT NOT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `bill_adjustments_bill_id_idx`(`bill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_log` (
    `id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NOT NULL,
    `action` VARCHAR(255) NOT NULL,
    `entity` VARCHAR(100) NOT NULL,
    `entity_id` CHAR(36) NOT NULL,
    `details` JSON NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `audit_log_entity_entity_id_idx`(`entity`, `entity_id`),
    INDEX `audit_log_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `subscribers` ADD CONSTRAINT `subscribers_route_id_fkey` FOREIGN KEY (`route_id`) REFERENCES `routes`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tariffs` ADD CONSTRAINT `tariffs_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tariff_amp_prices` ADD CONSTRAINT `tariff_amp_prices_tariff_id_fkey` FOREIGN KEY (`tariff_id`) REFERENCES `tariffs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `readings` ADD CONSTRAINT `readings_subscriber_id_fkey` FOREIGN KEY (`subscriber_id`) REFERENCES `subscribers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `readings` ADD CONSTRAINT `readings_entered_by_fkey` FOREIGN KEY (`entered_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_subscriber_id_fkey` FOREIGN KEY (`subscriber_id`) REFERENCES `subscribers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_tariff_id_fkey` FOREIGN KEY (`tariff_id`) REFERENCES `tariffs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_reading_id_fkey` FOREIGN KEY (`reading_id`) REFERENCES `readings`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bills` ADD CONSTRAINT `bills_issued_by_fkey` FOREIGN KEY (`issued_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_bill_id_fkey` FOREIGN KEY (`bill_id`) REFERENCES `bills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payments` ADD CONSTRAINT `payments_received_by_fkey` FOREIGN KEY (`received_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bill_adjustments` ADD CONSTRAINT `bill_adjustments_bill_id_fkey` FOREIGN KEY (`bill_id`) REFERENCES `bills`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bill_adjustments` ADD CONSTRAINT `bill_adjustments_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_log` ADD CONSTRAINT `audit_log_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
