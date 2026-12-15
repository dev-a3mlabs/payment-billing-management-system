-- CreateTable
CREATE TABLE `agent_payment_limits` (
    `agent_id` INTEGER NOT NULL,
    `total_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `used_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `remaining_amount` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`agent_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `payment_limit_adjustments` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `reference_no` VARCHAR(24) NOT NULL,
    `idempotency_key` VARCHAR(64) NOT NULL,
    `agent_id` INTEGER NOT NULL,
    `admin_id` INTEGER NOT NULL,
    `type` ENUM('add', 'reduce') NOT NULL,
    `amount` DECIMAL(15, 2) NOT NULL,
    `remaining_before` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `remaining_after` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `total_after` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `note` VARCHAR(255) NULL,
    `created_by_id` INTEGER NOT NULL,
    `ip_address` VARCHAR(45) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `payment_limit_adjustments_uuid_key`(`uuid`),
    UNIQUE INDEX `payment_limit_adjustments_reference_no_key`(`reference_no`),
    INDEX `payment_limit_adjustments_agent_id_id_idx`(`agent_id`, `id`),
    INDEX `payment_limit_adjustments_admin_id_id_idx`(`admin_id`, `id`),
    UNIQUE INDEX `payment_limit_adjustments_agent_id_idempotency_key_key`(`agent_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `transactions` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `uuid` CHAR(36) NOT NULL,
    `reference_no` VARCHAR(24) NOT NULL,
    `idempotency_key` VARCHAR(64) NOT NULL,
    `agent_id` INTEGER NOT NULL,
    `admin_id` INTEGER NOT NULL,
    `amount` DECIMAL(15, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'INR',
    `payment_method` ENUM('cash', 'upi', 'card', 'net_banking', 'wallet', 'cheque', 'bank_transfer') NOT NULL,
    `status` ENUM('pending', 'success', 'failed') NOT NULL DEFAULT 'success',
    `remaining_before` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `remaining_after` DECIMAL(15, 2) NOT NULL DEFAULT 0,
    `external_ref` VARCHAR(64) NULL,
    `payer_name` VARCHAR(100) NULL,
    `payer_mobile` VARCHAR(15) NULL,
    `note` VARCHAR(255) NULL,
    `failure_reason` VARCHAR(100) NULL,
    `ip_address` VARCHAR(45) NULL,
    `user_agent` VARCHAR(512) NULL,
    `ist_hour` TINYINT NOT NULL DEFAULT 0,
    `ist_day_of_week` TINYINT NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `transactions_uuid_key`(`uuid`),
    UNIQUE INDEX `transactions_reference_no_key`(`reference_no`),
    INDEX `transactions_agent_id_id_idx`(`agent_id`, `id`),
    INDEX `transactions_admin_id_id_idx`(`admin_id`, `id`),
    UNIQUE INDEX `transactions_agent_id_idempotency_key_key`(`agent_id`, `idempotency_key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `transaction_hourly_stats` (
    `agent_id` INTEGER NOT NULL,
    `admin_id` INTEGER NOT NULL,
    `hour_start` DATETIME(3) NOT NULL,
    `ist_date` DATE NOT NULL,
    `ist_hour` TINYINT NOT NULL,
    `ist_day_of_week` TINYINT NOT NULL,
    `payment_method` ENUM('cash', 'upi', 'card', 'net_banking', 'wallet', 'cheque', 'bank_transfer') NOT NULL,
    `status` ENUM('pending', 'success', 'failed') NOT NULL,
    `transaction_count` INTEGER NOT NULL,
    `total_amount` DECIMAL(18, 2) NOT NULL,

    INDEX `transaction_hourly_stats_admin_id_hour_start_idx`(`admin_id`, `hour_start`),
    INDEX `transaction_hourly_stats_hour_start_idx`(`hour_start`),
    PRIMARY KEY (`agent_id`, `hour_start`, `payment_method`, `status`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `agent_payment_limits` ADD CONSTRAINT `agent_payment_limits_agent_id_fkey` FOREIGN KEY (`agent_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_limit_adjustments` ADD CONSTRAINT `payment_limit_adjustments_agent_id_fkey` FOREIGN KEY (`agent_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_limit_adjustments` ADD CONSTRAINT `payment_limit_adjustments_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payment_limit_adjustments` ADD CONSTRAINT `payment_limit_adjustments_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_agent_id_fkey` FOREIGN KEY (`agent_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `transactions` ADD CONSTRAINT `transactions_admin_id_fkey` FOREIGN KEY (`admin_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------
-- Banking rules. The application only inserts rows; everything below runs inside MySQL and
-- can't be skipped, even by a direct insert into the database.
-- ---------------------------------------------------------------------------------------------

-- Amounts can never be negative, and remaining is always total - used (so used can't pass total).
ALTER TABLE `agent_payment_limits`
    ADD CONSTRAINT `agent_payment_limits_amounts_check`
        CHECK (`total_amount` >= 0 AND `used_amount` >= 0 AND `remaining_amount` >= 0),
    ADD CONSTRAINT `agent_payment_limits_balance_check`
        CHECK (`remaining_amount` = `total_amount` - `used_amount`);

ALTER TABLE `payment_limit_adjustments`
    ADD CONSTRAINT `payment_limit_adjustments_amount_check` CHECK (`amount` > 0);

ALTER TABLE `transactions`
    ADD CONSTRAINT `transactions_amount_check` CHECK (`amount` > 0);

-- Add: the new total is what was left plus the amount added, and used starts again from 0.
-- Reduce: total and remaining go down by the amount, never below 0.
-- The agent's row is locked (FOR UPDATE), so concurrent changes and payments run one after another.
CREATE TRIGGER `payment_limit_adjustments_before_insert`
BEFORE INSERT ON `payment_limit_adjustments`
FOR EACH ROW
BEGIN
    DECLARE v_total DECIMAL(15, 2);
    DECLARE v_remaining DECIMAL(15, 2);

    -- The agent's first add creates their account.
    INSERT IGNORE INTO `agent_payment_limits` (`agent_id`, `created_at`, `updated_at`)
    VALUES (NEW.`agent_id`, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3));

    SELECT `total_amount`, `remaining_amount` INTO v_total, v_remaining
      FROM `agent_payment_limits`
     WHERE `agent_id` = NEW.`agent_id`
       FOR UPDATE;

    IF NEW.`type` = 'add' THEN
        SET NEW.`total_after` = v_remaining + NEW.`amount`;
        SET NEW.`remaining_after` = v_remaining + NEW.`amount`;

        UPDATE `agent_payment_limits`
           SET `total_amount` = NEW.`total_after`,
               `used_amount` = 0,
               `remaining_amount` = NEW.`remaining_after`,
               `updated_at` = UTC_TIMESTAMP(3)
         WHERE `agent_id` = NEW.`agent_id`;
    ELSE
        IF NEW.`amount` > v_remaining THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_LIMIT_REDUCE_EXCEEDED';
        END IF;

        SET NEW.`total_after` = v_total - NEW.`amount`;
        SET NEW.`remaining_after` = v_remaining - NEW.`amount`;

        UPDATE `agent_payment_limits`
           SET `total_amount` = NEW.`total_after`,
               `remaining_amount` = NEW.`remaining_after`,
               `updated_at` = UTC_TIMESTAMP(3)
         WHERE `agent_id` = NEW.`agent_id`;
    END IF;

    SET NEW.`remaining_before` = v_remaining;
END;

-- A successful payment is rejected when its amount is more than the remaining limit, or when the
-- agent has no limit yet; otherwise it's deducted. The agent's row is locked, so two payments at
-- the same moment can never both pass.
CREATE TRIGGER `transactions_before_insert`
BEFORE INSERT ON `transactions`
FOR EACH ROW
BEGIN
    DECLARE v_remaining DECIMAL(15, 2) DEFAULT NULL;
    DECLARE v_ist DATETIME(3);
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_remaining = NULL;

    -- IST is UTC+05:30 all year (no daylight saving), so a fixed offset is exact.
    SET v_ist = CONVERT_TZ(NEW.`created_at`, '+00:00', '+05:30');
    SET NEW.`ist_hour` = HOUR(v_ist);
    SET NEW.`ist_day_of_week` = DAYOFWEEK(v_ist) - 1;

    SELECT `remaining_amount` INTO v_remaining
      FROM `agent_payment_limits`
     WHERE `agent_id` = NEW.`agent_id`
       FOR UPDATE;

    IF NEW.`status` = 'success' THEN
        IF v_remaining IS NULL OR NEW.`amount` > v_remaining THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PAYMENT_LIMIT_EXCEEDED';
        END IF;

        SET NEW.`remaining_before` = v_remaining;
        SET NEW.`remaining_after` = v_remaining - NEW.`amount`;

        UPDATE `agent_payment_limits`
           SET `used_amount` = `used_amount` + NEW.`amount`,
               `remaining_amount` = NEW.`remaining_after`,
               `updated_at` = UTC_TIMESTAMP(3)
         WHERE `agent_id` = NEW.`agent_id`;
    ELSE
        SET NEW.`remaining_before` = COALESCE(v_remaining, 0);
        SET NEW.`remaining_after` = COALESCE(v_remaining, 0);
    END IF;
END;

-- Adds every payment to the hourly totals that the charts read.
CREATE TRIGGER `transactions_after_insert`
AFTER INSERT ON `transactions`
FOR EACH ROW
BEGIN
    DECLARE v_ist_hour_start DATETIME;
    SET v_ist_hour_start = DATE_FORMAT(CONVERT_TZ(NEW.`created_at`, '+00:00', '+05:30'), '%Y-%m-%d %H:00:00');

    INSERT INTO `transaction_hourly_stats` (
        `agent_id`, `admin_id`, `hour_start`, `ist_date`, `ist_hour`, `ist_day_of_week`,
        `payment_method`, `status`, `transaction_count`, `total_amount`
    )
    VALUES (
        NEW.`agent_id`, NEW.`admin_id`, CONVERT_TZ(v_ist_hour_start, '+05:30', '+00:00'), DATE(v_ist_hour_start),
        NEW.`ist_hour`, NEW.`ist_day_of_week`, NEW.`payment_method`, NEW.`status`, 1, NEW.`amount`
    )
    ON DUPLICATE KEY UPDATE
        `transaction_count` = `transaction_count` + 1,
        `total_amount` = `total_amount` + NEW.`amount`;
END;

-- History is never changed or deleted, like a bank statement. Corrections are new entries.
CREATE TRIGGER `payment_limit_adjustments_before_update`
BEFORE UPDATE ON `payment_limit_adjustments`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IMMUTABLE_RECORD';

CREATE TRIGGER `payment_limit_adjustments_before_delete`
BEFORE DELETE ON `payment_limit_adjustments`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IMMUTABLE_RECORD';

CREATE TRIGGER `transactions_before_update`
BEFORE UPDATE ON `transactions`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IMMUTABLE_RECORD';

CREATE TRIGGER `transactions_before_delete`
BEFORE DELETE ON `transactions`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IMMUTABLE_RECORD';

-- An account is never deleted, so its balance can't be lost.
CREATE TRIGGER `agent_payment_limits_before_delete`
BEFORE DELETE ON `agent_payment_limits`
FOR EACH ROW
SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'IMMUTABLE_RECORD';
