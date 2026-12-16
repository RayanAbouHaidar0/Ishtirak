CREATE TABLE `subscriptions` (
    `id` CHAR(36) NOT NULL,
    `subscriber_id` CHAR(36) NOT NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'TERMINATED') NOT NULL DEFAULT 'ACTIVE',
    `amperage` INTEGER NOT NULL,
    `monthly_price` DECIMAL(12, 2) NOT NULL,
    `tariff_amp_price_id` CHAR(36) NOT NULL,
    `start_date` DATE NOT NULL,
    `open_subscriber_id` CHAR(36) NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),
    `updated_at` DATETIME(0) NOT NULL,

    UNIQUE INDEX `subscriptions_open_subscriber_id_key`(`open_subscriber_id`),
    INDEX `subscriptions_subscriber_id_status_idx`(`subscriber_id`, `status`),
    INDEX `subscriptions_status_start_date_idx`(`status`, `start_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `subscription_history` (
    `id` CHAR(36) NOT NULL,
    `subscription_id` CHAR(36) NOT NULL,
    `event` ENUM('CREATED', 'AMPERAGE_CHANGED', 'SUSPENDED', 'REACTIVATED', 'TERMINATED') NOT NULL,
    `effective_at` DATE NOT NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'TERMINATED') NOT NULL,
    `amperage` INTEGER NOT NULL,
    `monthly_price` DECIMAL(12, 2) NOT NULL,
    `tariff_amp_price_id` CHAR(36) NOT NULL,
    `actor_id` CHAR(36) NOT NULL,
    `recorded_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `subscription_history_subscription_id_effective_at_idx`(`subscription_id`, `effective_at`),
    INDEX `subscription_history_subscription_id_recorded_at_idx`(`subscription_id`, `recorded_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `subscriptions`
    ADD CONSTRAINT `subscriptions_subscriber_id_fkey` FOREIGN KEY (`subscriber_id`) REFERENCES `subscribers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `subscriptions_tariff_amp_price_id_fkey` FOREIGN KEY (`tariff_amp_price_id`) REFERENCES `tariff_amp_prices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `subscriptions_created_by_fkey` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `subscription_history`
    ADD CONSTRAINT `subscription_history_subscription_id_fkey` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `subscription_history_tariff_amp_price_id_fkey` FOREIGN KEY (`tariff_amp_price_id`) REFERENCES `tariff_amp_prices`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT `subscription_history_actor_id_fkey` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
