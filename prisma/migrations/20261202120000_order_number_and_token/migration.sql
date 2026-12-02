-- This is an empty migration.


-- Order numbers: OP-<year>-<5 digits> from one gap-tolerant sequence (never reused, safe under concurrency).
CREATE SEQUENCE IF NOT EXISTS "order_number_seq" START 1;
