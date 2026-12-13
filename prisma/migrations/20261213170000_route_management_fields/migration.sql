ALTER TABLE `routes`
    ADD COLUMN `description` TEXT NULL,
    ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true;