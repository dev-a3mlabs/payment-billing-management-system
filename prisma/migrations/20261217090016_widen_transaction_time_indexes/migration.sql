-- DropIndex
DROP INDEX `transactions_admin_id_created_at_id_idx` ON `transactions`;

-- DropIndex
DROP INDEX `transactions_agent_id_created_at_id_idx` ON `transactions`;

-- DropIndex
DROP INDEX `transactions_created_at_id_idx` ON `transactions`;

-- CreateIndex
CREATE INDEX `transactions_agent_id_created_at_id_status_payment_method_am_idx` ON `transactions`(`agent_id`, `created_at`, `id`, `status`, `payment_method`, `amount`, `ist_hour`, `ist_day_of_week`);

-- CreateIndex
CREATE INDEX `transactions_admin_id_created_at_id_status_payment_method_am_idx` ON `transactions`(`admin_id`, `created_at`, `id`, `status`, `payment_method`, `amount`, `ist_hour`, `ist_day_of_week`);

-- CreateIndex
CREATE INDEX `transactions_created_at_id_status_payment_method_amount_ist__idx` ON `transactions`(`created_at`, `id`, `status`, `payment_method`, `amount`, `ist_hour`, `ist_day_of_week`);
