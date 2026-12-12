CREATE TABLE integration_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(60) NOT NULL,
    event_id VARCHAR(120) NOT NULL,
    event_type VARCHAR(120) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    processed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT integration_events_provider_event_unique
        UNIQUE (provider, event_id)
);

CREATE INDEX integration_events_created_at_idx
    ON integration_events (created_at DESC);

CREATE INDEX integration_events_unprocessed_idx
    ON integration_events (created_at)
    WHERE processed_at IS NULL;
