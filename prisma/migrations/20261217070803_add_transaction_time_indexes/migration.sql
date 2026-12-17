-- CreateIndex
CREATE INDEX `transactions_agent_id_created_at_id_idx` ON `transactions`(`agent_id`, `created_at`, `id`);

-- CreateIndex
CREATE INDEX `transactions_admin_id_created_at_id_idx` ON `transactions`(`admin_id`, `created_at`, `id`);

-- CreateIndex
CREATE INDEX `transactions_created_at_id_idx` ON `transactions`(`created_at`, `id`);
