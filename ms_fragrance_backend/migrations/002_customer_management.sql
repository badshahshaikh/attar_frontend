ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS alternate_phone VARCHAR(20),
    ADD COLUMN IF NOT EXISTS customer_notes TEXT,
    ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'active';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'users_status_check'
    ) THEN
        ALTER TABLE public.users
            ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'inactive'));
    END IF;
END
$$;

CREATE INDEX IF NOT EXISTS users_status_idx ON public.users (status);

ALTER TABLE public.addresses
    ADD COLUMN IF NOT EXISTS address_type VARCHAR(20);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'addresses_address_type_check'
    ) THEN
        ALTER TABLE public.addresses
            ADD CONSTRAINT addresses_address_type_check
            CHECK (address_type IS NULL OR address_type IN ('billing', 'shipping'));
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS addresses_one_admin_type
    ON public.addresses (user_id, address_type)
    WHERE address_type IS NOT NULL;
