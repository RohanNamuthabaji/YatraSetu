-- Optional PostGIS layer.
-- If PostGIS is installed (it is in the provided docker-compose image), this adds
-- geography columns kept in sync by triggers plus GiST spatial indexes.
-- If PostGIS is NOT installed, the migration still succeeds and the API falls
-- back to Haversine distance calculations on latitude/longitude columns.

DO $$
BEGIN
  BEGIN
    CREATE EXTENSION IF NOT EXISTS postgis;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'PostGIS extension not available (%). Falling back to Haversine distance.', SQLERRM;
  END;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') THEN
    EXECUTE 'ALTER TABLE temples ADD COLUMN IF NOT EXISTS geom geography(Point, 4326)';
    EXECUTE 'ALTER TABLE cities  ADD COLUMN IF NOT EXISTS geom geography(Point, 4326)';
    EXECUTE 'ALTER TABLE places  ADD COLUMN IF NOT EXISTS geom geography(Point, 4326)';

    EXECUTE $f$
      CREATE OR REPLACE FUNCTION ys_set_geom() RETURNS trigger AS $t$
      BEGIN
        NEW.geom := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
        RETURN NEW;
      END;
      $t$ LANGUAGE plpgsql;
    $f$;

    EXECUTE 'DROP TRIGGER IF EXISTS temples_geom_trg ON temples';
    EXECUTE 'CREATE TRIGGER temples_geom_trg BEFORE INSERT OR UPDATE OF latitude, longitude ON temples FOR EACH ROW EXECUTE FUNCTION ys_set_geom()';
    EXECUTE 'DROP TRIGGER IF EXISTS cities_geom_trg ON cities';
    EXECUTE 'CREATE TRIGGER cities_geom_trg BEFORE INSERT OR UPDATE OF latitude, longitude ON cities FOR EACH ROW EXECUTE FUNCTION ys_set_geom()';
    EXECUTE 'DROP TRIGGER IF EXISTS places_geom_trg ON places';
    EXECUTE 'CREATE TRIGGER places_geom_trg BEFORE INSERT OR UPDATE OF latitude, longitude ON places FOR EACH ROW EXECUTE FUNCTION ys_set_geom()';

    EXECUTE 'CREATE INDEX IF NOT EXISTS temples_geom_gix ON temples USING GIST (geom)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS cities_geom_gix  ON cities  USING GIST (geom)';
    EXECUTE 'CREATE INDEX IF NOT EXISTS places_geom_gix  ON places  USING GIST (geom)';
  END IF;
END
$$;
