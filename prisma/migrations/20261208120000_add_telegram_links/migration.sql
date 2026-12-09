-- CreateTable
CREATE TABLE `telegram_links` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `chat_id_encrypted` VARCHAR(255) NULL,
    `code_hash` CHAR(64) NULL,
    `code_expires_at` DATETIME(3) NULL,
    `linked_at` DATETIME(3) NULL,
    `last_test_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `telegram_links_user_id_key`(`user_id`),
    UNIQUE INDEX `telegram_links_code_hash_key`(`code_hash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `telegram_links` ADD CONSTRAINT `telegram_links_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
