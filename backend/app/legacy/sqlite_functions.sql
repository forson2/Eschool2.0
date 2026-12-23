-- SQLite's date/time functions, rebuilt in PostgreSQL so the old app's SQL gives the same answers.
-- app/legacy/sqlite_compat.py renames datetime( date( time( strftime( julianday( to these.
-- Times are UTC text, exactly like SQLite: 'YYYY-MM-DD HH:MM:SS'. A value SQLite can't read gives NULL.

CREATE OR REPLACE FUNCTION sqlite_ts(val text, mods text[]) RETURNS timestamp
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    ts timestamp;
    m text;
    n double precision;
    unit text;
    i int := 1;
    v text := btrim(val);
BEGIN
    IF v IS NULL THEN
        RETURN NULL;
    END IF;
    -- the time value
    IF lower(v) = 'now' THEN
        ts := (clock_timestamp() AT TIME ZONE 'UTC');
        ts := date_trunc('milliseconds', ts);
    ELSIF v ~ '^[-+]?[0-9]+(\.[0-9]+)?$' THEN
        IF mods IS NOT NULL AND array_length(mods, 1) >= 1 AND lower(btrim(mods[1])) = 'unixepoch' THEN
            ts := (to_timestamp(v::double precision) AT TIME ZONE 'UTC');
            i := 2;
        ELSE
            -- a Julian day number
            ts := (to_timestamp((v::double precision - 2440587.5) * 86400.0) AT TIME ZONE 'UTC');
        END IF;
    ELSIF v ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}([ T][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?)?\s*([zZ]|[-+][0-9]{2}:?[0-9]{2})?$' THEN
        BEGIN
            IF v ~ '([zZ]|[-+][0-9]{2}:?[0-9]{2})$' AND v ~ '[ T]' THEN
                ts := (v::timestamptz AT TIME ZONE 'UTC');
            ELSE
                ts := regexp_replace(v, '\s*[zZ]$', '')::timestamp;
            END IF;
        EXCEPTION WHEN others THEN
            RETURN NULL;
        END;
    ELSIF v ~ '^[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?$' THEN
        ts := ('2000-01-01 ' || v)::timestamp;
    ELSE
        RETURN NULL;
    END IF;

    -- the modifiers, in order
    IF mods IS NOT NULL THEN
        WHILE i <= coalesce(array_length(mods, 1), 0) LOOP
            m := lower(btrim(mods[i]));
            i := i + 1;
            IF m IS NULL THEN
                RETURN NULL;
            ELSIF m ~ '^[-+]?[0-9]+(\.[0-9]+)?\s+[a-z]+$' THEN
                n := split_part(regexp_replace(m, '\s+', ' '), ' ', 1)::double precision;
                unit := regexp_replace(split_part(regexp_replace(m, '\s+', ' '), ' ', 2), 's$', '');
                IF unit = 'day' THEN ts := ts + n * interval '1 day';
                ELSIF unit = 'hour' THEN ts := ts + n * interval '1 hour';
                ELSIF unit = 'minute' THEN ts := ts + n * interval '1 minute';
                ELSIF unit = 'second' THEN ts := ts + n * interval '1 second';
                ELSIF unit = 'month' THEN ts := ts + (n::int) * interval '1 month';
                ELSIF unit = 'year' THEN ts := ts + (n::int) * interval '1 year';
                ELSE RETURN NULL;
                END IF;
            ELSIF m = 'start of day' THEN ts := date_trunc('day', ts);
            ELSIF m = 'start of month' THEN ts := date_trunc('month', ts);
            ELSIF m = 'start of year' THEN ts := date_trunc('year', ts);
            ELSIF m ~ '^weekday [0-6]$' THEN
                ts := ts + ((split_part(m, ' ', 2)::int - extract(dow FROM ts)::int + 7) % 7) * interval '1 day';
            ELSIF m = 'utc' THEN NULL;
            ELSIF m = 'localtime' THEN ts := (ts AT TIME ZONE 'UTC') AT TIME ZONE current_setting('eschool.localtime', true);
            ELSIF m = 'unixepoch' THEN RETURN NULL;   -- only valid right after a number
            ELSE RETURN NULL;
            END IF;
        END LOOP;
    END IF;
    RETURN ts;
END $$;

CREATE OR REPLACE FUNCTION sqlite_datetime(val text, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(sqlite_ts(val, mods), 'YYYY-MM-DD HH24:MI:SS') $$;
CREATE OR REPLACE FUNCTION sqlite_date(val text, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(sqlite_ts(val, mods), 'YYYY-MM-DD') $$;
CREATE OR REPLACE FUNCTION sqlite_time(val text, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT to_char(sqlite_ts(val, mods), 'HH24:MI:SS') $$;
CREATE OR REPLACE FUNCTION sqlite_julianday(val text, VARIADIC mods text[] DEFAULT NULL) RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT extract(epoch FROM sqlite_ts(val, mods))::double precision / 86400.0 + 2440587.5 $$;

CREATE OR REPLACE FUNCTION sqlite_strftime(fmt text, val text, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    ts timestamp := sqlite_ts(val, mods);
    out text := '';
    i int := 1;
    c text;
BEGIN
    IF ts IS NULL OR fmt IS NULL THEN RETURN NULL; END IF;
    WHILE i <= length(fmt) LOOP
        c := substr(fmt, i, 1);
        IF c = '%' AND i < length(fmt) THEN
            i := i + 1;
            c := substr(fmt, i, 1);
            out := out || CASE c
                WHEN 'd' THEN to_char(ts, 'DD')
                WHEN 'e' THEN lpad(extract(day FROM ts)::int::text, 2, ' ')
                WHEN 'f' THEN to_char(ts, 'SS.MS')
                WHEN 'H' THEN to_char(ts, 'HH24')
                WHEN 'I' THEN to_char(ts, 'HH12')
                WHEN 'j' THEN to_char(ts, 'DDD')
                WHEN 'J' THEN (extract(epoch FROM ts)::double precision / 86400.0 + 2440587.5)::text
                WHEN 'k' THEN lpad(extract(hour FROM ts)::int::text, 2, ' ')
                WHEN 'm' THEN to_char(ts, 'MM')
                WHEN 'M' THEN to_char(ts, 'MI')
                WHEN 'p' THEN to_char(ts, 'AM')
                WHEN 's' THEN floor(extract(epoch FROM ts))::bigint::text
                WHEN 'S' THEN to_char(ts, 'SS')
                WHEN 'u' THEN extract(isodow FROM ts)::int::text
                WHEN 'w' THEN extract(dow FROM ts)::int::text
                WHEN 'W' THEN lpad(((extract(doy FROM ts)::int + 6 - ((extract(dow FROM ts)::int + 6) % 7)) / 7)::text, 2, '0')
                WHEN 'Y' THEN to_char(ts, 'YYYY')
                WHEN 'F' THEN to_char(ts, 'YYYY-MM-DD')
                WHEN 'T' THEN to_char(ts, 'HH24:MI:SS')
                WHEN 'R' THEN to_char(ts, 'HH24:MI')
                WHEN '%' THEN '%'
                ELSE NULL
            END;
            IF out IS NULL THEN RETURN NULL; END IF;
        ELSE
            out := out || c;
        END IF;
        i := i + 1;
    END LOOP;
    RETURN out;
END $$;


-- numbers (Julian days, or Unix time with 'unixepoch')
CREATE OR REPLACE FUNCTION sqlite_datetime(val bigint, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_datetime(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_date(val bigint, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_date(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_time(val bigint, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_time(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_julianday(val bigint, VARIADIC mods text[] DEFAULT NULL) RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_julianday(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_strftime(fmt text, val bigint, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_strftime(fmt, val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_datetime(val double precision, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_datetime(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_date(val double precision, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_date(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_time(val double precision, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_time(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_julianday(val double precision, VARIADIC mods text[] DEFAULT NULL) RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_julianday(val::text, VARIADIC mods) $$;
CREATE OR REPLACE FUNCTION sqlite_strftime(fmt text, val double precision, VARIADIC mods text[] DEFAULT NULL) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_strftime(fmt, val::text, VARIADIC mods) $$;

-- round(x) / round(x, n) on any number, like SQLite (PostgreSQL has no round(double, int))
CREATE OR REPLACE FUNCTION sqlite_round(x double precision, n int DEFAULT 0) RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT round(x::numeric, greatest(n, 0))::double precision $$;
CREATE OR REPLACE FUNCTION sqlite_round(x numeric, n int DEFAULT 0) RETURNS double precision
LANGUAGE sql IMMUTABLE AS $$ SELECT round(x, greatest(n, 0))::double precision $$;

-- group_concat(x [, sep])
CREATE OR REPLACE FUNCTION sqlite_group_concat_step(state text, val anyelement, sep text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
    SELECT CASE WHEN val IS NULL THEN state WHEN state IS NULL THEN val::text ELSE state || sep || val::text END
$$;
CREATE OR REPLACE FUNCTION sqlite_group_concat_step(state text, val anyelement) RETURNS text
LANGUAGE sql IMMUTABLE AS $$ SELECT sqlite_group_concat_step(state, val, ',') $$;
DROP AGGREGATE IF EXISTS group_concat(anyelement, text);
DROP AGGREGATE IF EXISTS group_concat(anyelement);
CREATE AGGREGATE group_concat(anyelement, text) (SFUNC = sqlite_group_concat_step, STYPE = text);
CREATE AGGREGATE group_concat(anyelement) (SFUNC = sqlite_group_concat_step, STYPE = text);

-- instr(haystack, needle)
CREATE OR REPLACE FUNCTION instr(h text, n text) RETURNS int LANGUAGE sql IMMUTABLE AS $$ SELECT strpos(h, n) $$;

-- SUM(x > 0) etc.: SQLite counts true as 1
CREATE OR REPLACE FUNCTION sqlite_bool_sum_step(state bigint, val boolean) RETURNS bigint
LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN val IS NULL THEN state ELSE coalesce(state, 0) + CASE WHEN val THEN 1 ELSE 0 END END $$;
DROP AGGREGATE IF EXISTS sum(boolean);
CREATE AGGREGATE sum(boolean) (SFUNC = sqlite_bool_sum_step, STYPE = bigint);

-- SQLite's list of tables and indexes
CREATE OR REPLACE VIEW sqlite_master AS
    SELECT 'table'::text AS type, table_name::text AS name, table_name::text AS tbl_name, 0 AS rootpage, NULL::text AS sql
    FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    UNION ALL
    SELECT 'index', indexname::text, tablename::text, 0, indexdef::text FROM pg_indexes WHERE schemaname = 'public';
