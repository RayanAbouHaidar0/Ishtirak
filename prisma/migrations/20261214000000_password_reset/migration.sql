ALTER TABLE `users`
    ADD COLUMN `password_changed_at` DATETIME(0) NULL,
    ADD COLUMN `session_version` INTEGER NOT NULL DEFAULT 0;

CREATE TABLE `password_reset` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(0) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `request_ip` CHAR(64) NULL,
    `verified_at` DATETIME(0) NULL,
    `used_at` DATETIME(0) NULL,
    `invalid_at` DATETIME(0) NULL,
    `created_at` DATETIME(0) NOT NULL DEFAULT CURRENT_TIMESTAMP(0),

    INDEX `password_reset_user_id_created_at_idx`(`user_id`, `created_at`),
    INDEX `password_reset_expires_at_idx`(`expires_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `password_reset`
    ADD CONSTRAINT `password_reset_user_id_fkey`
    FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
