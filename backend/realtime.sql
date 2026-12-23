-- REALTIME SYNC — France Justice
-- Garantit que TOUTES les tables publiques sont publiées dans supabase_realtime
-- et en REPLICA IDENTITY FULL (requis pour recevoir old_record / UPDATE/DELETE).
-- Couvre notamment toutes les tables *_just et les tables legacy
-- (notifications, profiles, appointments) utilisées par les subscriptions
-- postgres_changes du frontend.

DO $$
DECLARE
    tab text;
BEGIN
    FOR tab IN SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'
    LOOP
        BEGIN
            EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL', tab);
        EXCEPTION WHEN others THEN
            -- Table sans PK ou contrainte : on ignore REPLICA IDENTITY
            NULL;
        END;
        BEGIN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tab);
        EXCEPTION WHEN duplicate_object OR undefined_object THEN
            -- Déjà publiée ou publication absente : ignoré
            NULL;
        WHEN others THEN
            NULL;
        END;
    END LOOP;
END $$;

-- Vérification rapide (optionnel) : liste les tables publiées
-- SELECT tablename FROM pg_publication_tables WHERE pubname = 'supabase_realtime';
