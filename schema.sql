--
-- PostgreSQL database dump
--

\restrict mxFB05JkDWh32luWg7lD9MePynxklQ1xq2AIOeI0IRb5ThlfMq9hk4EFfk5epnM

-- Dumped from database version 18.4 (Debian 18.4-1.pgdg13+1)
-- Dumped by pg_dump version 18.4 (Debian 18.4-1.pgdg13+1)

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: bilingual_tsv(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.bilingual_tsv(t text) RETURNS tsvector
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE public.detect_lang(t)
           WHEN 'ml' THEN to_tsvector('simple'::regconfig, t)
           ELSE           to_tsvector('english'::regconfig, t)
         END
$$;


--
-- Name: detect_lang(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.detect_lang(t text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT CASE WHEN t ~ '[\u0D00-\u0D7F]' THEN 'ml' ELSE 'en' END
$$;


--
-- Name: ml_normalize(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.ml_normalize(t text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
  SELECT replace(replace(replace(replace(replace(replace(
           normalize(t, NFC),
           U&'\0D23\0D4D\200D', U&'\0D7A'),   -- ണ്‍ → ൺ
           U&'\0D28\0D4D\200D', U&'\0D7B'),   -- ന്‍ → ൻ
           U&'\0D30\0D4D\200D', U&'\0D7C'),   -- ര്‍ → ർ
           U&'\0D32\0D4D\200D', U&'\0D7D'),   -- ല്‍ → ൽ
           U&'\0D33\0D4D\200D', U&'\0D7E'),   -- ള്‍ → ൾ
           U&'\0D15\0D4D\200D', U&'\0D7F')    -- ക്‍ → ൿ
$$;


--
-- Name: normalize_row(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.normalize_row() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  CASE TG_TABLE_NAME
    WHEN 'authors'  THEN NEW.name  := public.ml_normalize(NEW.name);
                         NEW.name_alt := public.ml_normalize(NEW.name_alt);
    WHEN 'books'    THEN NEW.title := public.ml_normalize(NEW.title);
                         NEW.title_alt := public.ml_normalize(NEW.title_alt);
    WHEN 'excerpts' THEN NEW.text  := public.ml_normalize(NEW.text);
                         NEW.note  := public.ml_normalize(NEW.note);
  END CASE;
  RETURN NEW;
END $$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: authors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.authors (
    id bigint NOT NULL,
    name text NOT NULL,
    name_alt text
);


--
-- Name: authors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.authors_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: authors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.authors_id_seq OWNED BY public.authors.id;


--
-- Name: books; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.books (
    id bigint NOT NULL,
    author_id bigint NOT NULL,
    title text NOT NULL COLLATE pg_catalog."ml-IN-x-icu",
    title_alt text,
    title_lang text GENERATED ALWAYS AS (public.detect_lang(title)) STORED,
    read_period daterange,
    read_precision text,
    read_label text,
    CONSTRAINT books_read_precision_check CHECK ((read_precision = ANY (ARRAY['day'::text, 'month'::text, 'year'::text, 'period'::text])))
);


--
-- Name: books_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.books_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: books_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.books_id_seq OWNED BY public.books.id;


--
-- Name: excerpts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.excerpts (
    id bigint NOT NULL,
    book_id bigint NOT NULL,
    text text NOT NULL,
    page integer,
    note text,
    lang text GENERATED ALWAYS AS (public.detect_lang(text)) STORED,
    search tsvector GENERATED ALWAYS AS ((public.bilingual_tsv(text) || public.bilingual_tsv(COALESCE(note, ''::text)))) STORED
);


--
-- Name: excerpts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.excerpts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: excerpts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.excerpts_id_seq OWNED BY public.excerpts.id;


--
-- Name: authors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.authors ALTER COLUMN id SET DEFAULT nextval('public.authors_id_seq'::regclass);


--
-- Name: books id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.books ALTER COLUMN id SET DEFAULT nextval('public.books_id_seq'::regclass);


--
-- Name: excerpts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.excerpts ALTER COLUMN id SET DEFAULT nextval('public.excerpts_id_seq'::regclass);


--
-- Name: authors authors_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.authors
    ADD CONSTRAINT authors_name_key UNIQUE (name);


--
-- Name: authors authors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.authors
    ADD CONSTRAINT authors_pkey PRIMARY KEY (id);


--
-- Name: books books_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.books
    ADD CONSTRAINT books_pkey PRIMARY KEY (id);


--
-- Name: excerpts excerpts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.excerpts
    ADD CONSTRAINT excerpts_pkey PRIMARY KEY (id);


--
-- Name: authors_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX authors_name_trgm ON public.authors USING gin ((((name || ' '::text) || COALESCE(name_alt, ''::text))) public.gin_trgm_ops);


--
-- Name: books_period_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX books_period_idx ON public.books USING gist (read_period);


--
-- Name: books_title_alt_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX books_title_alt_trgm ON public.books USING gin (title_alt public.gin_trgm_ops);


--
-- Name: books_title_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX books_title_trgm ON public.books USING gin (title public.gin_trgm_ops);


--
-- Name: excerpts_search_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX excerpts_search_idx ON public.excerpts USING gin (search);


--
-- Name: excerpts_text_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX excerpts_text_trgm ON public.excerpts USING gin (text public.gin_trgm_ops);


--
-- Name: authors authors_norm; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER authors_norm BEFORE INSERT OR UPDATE ON public.authors FOR EACH ROW EXECUTE FUNCTION public.normalize_row();


--
-- Name: books books_norm; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER books_norm BEFORE INSERT OR UPDATE ON public.books FOR EACH ROW EXECUTE FUNCTION public.normalize_row();


--
-- Name: excerpts excerpts_norm; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER excerpts_norm BEFORE INSERT OR UPDATE ON public.excerpts FOR EACH ROW EXECUTE FUNCTION public.normalize_row();


--
-- Name: books books_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.books
    ADD CONSTRAINT books_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.authors(id);


--
-- Name: excerpts excerpts_book_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.excerpts
    ADD CONSTRAINT excerpts_book_id_fkey FOREIGN KEY (book_id) REFERENCES public.books(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict mxFB05JkDWh32luWg7lD9MePynxklQ1xq2AIOeI0IRb5ThlfMq9hk4EFfk5epnM

