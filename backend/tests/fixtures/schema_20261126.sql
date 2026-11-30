
CREATE TYPE public.applicationcategory AS ENUM (
    'FOOD',
    'MEDICINE',
    'SHELTER',
    'EMERGENCY',
    'CLOTHING',
    'HOUSEHOLD',
    'DELIVERY',
    'VOLUNTEERING',
    'SOCIAL_PROJECT'
);

CREATE TYPE public.moderationstatus AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);

CREATE TYPE public.responsestatus AS ENUM (
    'PENDING',
    'ACCEPTED',
    'COMPLETED',
    'CANCELLED'
);

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);

CREATE TABLE public.application (
    id integer NOT NULL,
    public_id uuid NOT NULL,
    description character varying(10000) NOT NULL,
    needed_help text,
    address text,
    delivery_details json,
    priority_source character varying(24) DEFAULT 'user_normal'::character varying NOT NULL,
    created_via character varying(16) DEFAULT 'web'::character varying NOT NULL,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    category public.applicationcategory NOT NULL,
    date timestamp with time zone NOT NULL,
    expires_at timestamp with time zone,
    status character varying(150),
    moderation_status public.moderationstatus NOT NULL,
    is_sos boolean NOT NULL,
    sos_count integer NOT NULL,
    is_resolved boolean NOT NULL,
    is_false_call boolean NOT NULL,
    resolved_at timestamp with time zone,
    priority integer NOT NULL,
    city character varying(200),
    region character varying(200),
    user_id integer NOT NULL,
    moderator_id integer,
    moderated_at timestamp with time zone
);

CREATE TABLE public.application_capabilities (
    application_id integer NOT NULL,
    capability_id integer NOT NULL
);

CREATE SEQUENCE public.application_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.application_id_seq OWNED BY public.application.id;

CREATE TABLE public.application_media (
    id integer NOT NULL,
    application_id integer NOT NULL,
    file_path character varying(500) NOT NULL,
    file_type character varying(50) NOT NULL,
    uploaded_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.application_media_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.application_media_id_seq OWNED BY public.application_media.id;

CREATE TABLE public.application_needs (
    id integer NOT NULL,
    application_id integer NOT NULL,
    resource_name character varying(160) NOT NULL,
    unit character varying(32) NOT NULL,
    quantity_needed numeric(12,3) NOT NULL,
    CONSTRAINT ck_need_positive CHECK ((quantity_needed > (0)::numeric))
);

CREATE SEQUENCE public.application_needs_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.application_needs_id_seq OWNED BY public.application_needs.id;

CREATE TABLE public.application_response (
    id integer NOT NULL,
    application_id integer NOT NULL,
    responder_id integer NOT NULL,
    status public.responsestatus NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.application_response_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.application_response_id_seq OWNED BY public.application_response.id;

CREATE TABLE public.capabilities (
    id integer NOT NULL,
    code character varying(64) NOT NULL,
    name character varying(120) NOT NULL
);

CREATE SEQUENCE public.capabilities_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.capabilities_id_seq OWNED BY public.capabilities.id;

CREATE TABLE public.contributions (
    id integer NOT NULL,
    application_id integer NOT NULL,
    need_id integer NOT NULL,
    response_id integer NOT NULL,
    quantity_delivered numeric(12,3) DEFAULT '0'::numeric NOT NULL,
    status character varying(16) DEFAULT 'delivered'::character varying NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT ck_contribution_quantities CHECK ((quantity_delivered >= (0)::numeric)),
    CONSTRAINT ck_contribution_status CHECK (((status)::text = ANY ((ARRAY['delivered'::character varying, 'cancelled'::character varying])::text[])))
);

CREATE SEQUENCE public.contributions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.contributions_id_seq OWNED BY public.contributions.id;

CREATE TABLE public.moderation_actions (
    id integer NOT NULL,
    application_id integer NOT NULL,
    admin_id integer NOT NULL,
    action character varying(24) NOT NULL,
    reason text,
    previous_status character varying(24),
    new_status character varying(24),
    previous_priority integer,
    new_priority integer,
    created_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.moderation_actions_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.moderation_actions_id_seq OWNED BY public.moderation_actions.id;

CREATE TABLE public.name_change_history (
    id integer NOT NULL,
    user_id integer NOT NULL,
    old_name character varying(150) NOT NULL,
    new_name character varying(150) NOT NULL,
    changed_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.name_change_history_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.name_change_history_id_seq OWNED BY public.name_change_history.id;

CREATE TABLE public.news (
    id integer NOT NULL,
    title character varying(200) NOT NULL,
    content text NOT NULL,
    news_type character varying(50) NOT NULL,
    author_id integer NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    is_published boolean NOT NULL
);

CREATE SEQUENCE public.news_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.news_id_seq OWNED BY public.news.id;

CREATE TABLE public.note (
    id integer NOT NULL,
    coordinates character varying(300),
    description character varying(10000),
    date timestamp with time zone,
    status character varying(150),
    user_id integer
);

CREATE SEQUENCE public.note_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.note_id_seq OWNED BY public.note.id;

CREATE TABLE public.notification (
    id integer NOT NULL,
    user_id integer NOT NULL,
    title character varying(200) NOT NULL,
    message character varying(1000) NOT NULL,
    notification_type character varying(50) NOT NULL,
    is_read boolean NOT NULL,
    related_application_id integer,
    related_user_id integer,
    created_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.notification_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.notification_id_seq OWNED BY public.notification.id;

CREATE TABLE public.rating (
    id integer NOT NULL,
    rater_id integer NOT NULL,
    rated_id integer NOT NULL,
    application_id integer NOT NULL,
    rating_value integer NOT NULL,
    comment character varying(1000),
    is_hidden boolean NOT NULL,
    created_at timestamp with time zone NOT NULL
);

CREATE SEQUENCE public.rating_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.rating_id_seq OWNED BY public.rating.id;

CREATE TABLE public.resource_confirmations (
    id integer NOT NULL,
    resource_id integer NOT NULL,
    responsible_user_id integer NOT NULL,
    reminder_sent_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    answer character varying(16),
    answered_at timestamp with time zone,
    CONSTRAINT ck_confirmation_answer CHECK (((answer IS NULL) OR ((answer)::text = ANY ((ARRAY['available'::character varying, 'unavailable'::character varying])::text[]))))
);

CREATE SEQUENCE public.resource_confirmations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.resource_confirmations_id_seq OWNED BY public.resource_confirmations.id;

CREATE TABLE public.resources (
    id integer NOT NULL,
    owner_id integer NOT NULL,
    category character varying(32) NOT NULL,
    city character varying(200) NOT NULL,
    name character varying(160) NOT NULL,
    description text,
    address text,
    moderation_status character varying(16) DEFAULT 'pending'::character varying NOT NULL,
    rejection_reason character varying(1000),
    photos json,
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    availability character varying(16) DEFAULT 'available'::character varying NOT NULL,
    last_confirmed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT ck_resource_availability CHECK (((availability)::text = ANY ((ARRAY['available'::character varying, 'unavailable'::character varying, 'outdated'::character varying])::text[]))),
    CONSTRAINT ck_resource_coordinates CHECK ((((latitude >= ('-90'::integer)::double precision) AND (latitude <= (90)::double precision)) AND ((longitude >= ('-180'::integer)::double precision) AND (longitude <= (180)::double precision)))),
    CONSTRAINT ck_resource_moderation_status CHECK (((moderation_status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);

CREATE SEQUENCE public.resources_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.resources_id_seq OWNED BY public.resources.id;

CREATE TABLE public.telegram_conversation (
    key character varying(64) NOT NULL,
    state character varying(255),
    data json NOT NULL
);

CREATE TABLE public.telegram_link_token (
    token_hash character varying(64) NOT NULL,
    user_id integer NOT NULL,
    expires_at timestamp with time zone NOT NULL
);

CREATE TABLE public.telegram_update_receipt (
    bot_id bigint NOT NULL,
    update_id bigint NOT NULL
);

CREATE TABLE public.triage_rules (
    id integer NOT NULL,
    category character varying(32),
    keyword character varying(160),
    priority character varying(16) NOT NULL,
    rule_order integer NOT NULL,
    is_active boolean NOT NULL,
    CONSTRAINT ck_triage_condition CHECK (((category IS NOT NULL) OR (keyword IS NOT NULL))),
    CONSTRAINT ck_triage_priority CHECK (((priority)::text = ANY ((ARRAY['normal'::character varying, 'high'::character varying, 'sos'::character varying])::text[])))
);

CREATE SEQUENCE public.triage_rules_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.triage_rules_id_seq OWNED BY public.triage_rules.id;

CREATE TABLE public."user" (
    id integer NOT NULL,
    email character varying(150) NOT NULL,
    password character varying(255) NOT NULL,
    first_name character varying(150) NOT NULL,
    last_name character varying(150),
    "isAdmin" boolean NOT NULL,
    is_super_admin boolean NOT NULL,
    rating_sum integer NOT NULL,
    rating_count integer NOT NULL,
    badge character varying(50),
    telegram_id character varying(100),
    telegram_username character varying(100),
    avatar character varying(500),
    city character varying(150),
    city_hidden boolean NOT NULL,
    capability_onboarding_seen boolean NOT NULL,
    social_links text,
    is_blocked boolean NOT NULL,
    blocked_until timestamp with time zone,
    blocked_reason character varying(500)
);

CREATE TABLE public.user_capabilities (
    user_id integer NOT NULL,
    capability_id integer NOT NULL
);

CREATE SEQUENCE public.user_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.user_id_seq OWNED BY public."user".id;

CREATE TABLE public.volunteer_preferences (
    user_id integer NOT NULL,
    is_available boolean DEFAULT false NOT NULL,
    latitude double precision,
    longitude double precision,
    updated_at timestamp with time zone NOT NULL
);

ALTER TABLE ONLY public.application ALTER COLUMN id SET DEFAULT nextval('public.application_id_seq'::regclass);

ALTER TABLE ONLY public.application_media ALTER COLUMN id SET DEFAULT nextval('public.application_media_id_seq'::regclass);

ALTER TABLE ONLY public.application_needs ALTER COLUMN id SET DEFAULT nextval('public.application_needs_id_seq'::regclass);

ALTER TABLE ONLY public.application_response ALTER COLUMN id SET DEFAULT nextval('public.application_response_id_seq'::regclass);

ALTER TABLE ONLY public.capabilities ALTER COLUMN id SET DEFAULT nextval('public.capabilities_id_seq'::regclass);

ALTER TABLE ONLY public.contributions ALTER COLUMN id SET DEFAULT nextval('public.contributions_id_seq'::regclass);

ALTER TABLE ONLY public.moderation_actions ALTER COLUMN id SET DEFAULT nextval('public.moderation_actions_id_seq'::regclass);

ALTER TABLE ONLY public.name_change_history ALTER COLUMN id SET DEFAULT nextval('public.name_change_history_id_seq'::regclass);

ALTER TABLE ONLY public.news ALTER COLUMN id SET DEFAULT nextval('public.news_id_seq'::regclass);

ALTER TABLE ONLY public.note ALTER COLUMN id SET DEFAULT nextval('public.note_id_seq'::regclass);

ALTER TABLE ONLY public.notification ALTER COLUMN id SET DEFAULT nextval('public.notification_id_seq'::regclass);

ALTER TABLE ONLY public.rating ALTER COLUMN id SET DEFAULT nextval('public.rating_id_seq'::regclass);

ALTER TABLE ONLY public.resource_confirmations ALTER COLUMN id SET DEFAULT nextval('public.resource_confirmations_id_seq'::regclass);

ALTER TABLE ONLY public.resources ALTER COLUMN id SET DEFAULT nextval('public.resources_id_seq'::regclass);

ALTER TABLE ONLY public.triage_rules ALTER COLUMN id SET DEFAULT nextval('public.triage_rules_id_seq'::regclass);

ALTER TABLE ONLY public."user" ALTER COLUMN id SET DEFAULT nextval('public.user_id_seq'::regclass);

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);

ALTER TABLE ONLY public.application_capabilities
    ADD CONSTRAINT application_capabilities_pkey PRIMARY KEY (application_id, capability_id);

ALTER TABLE ONLY public.application_media
    ADD CONSTRAINT application_media_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.application_needs
    ADD CONSTRAINT application_needs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.application
    ADD CONSTRAINT application_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.application
    ADD CONSTRAINT application_public_id_key UNIQUE (public_id);

ALTER TABLE ONLY public.application_response
    ADD CONSTRAINT application_response_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.capabilities
    ADD CONSTRAINT capabilities_code_key UNIQUE (code);

ALTER TABLE ONLY public.capabilities
    ADD CONSTRAINT capabilities_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.contributions
    ADD CONSTRAINT contributions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.moderation_actions
    ADD CONSTRAINT moderation_actions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.name_change_history
    ADD CONSTRAINT name_change_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.news
    ADD CONSTRAINT news_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.note
    ADD CONSTRAINT note_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.rating
    ADD CONSTRAINT rating_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.resource_confirmations
    ADD CONSTRAINT resource_confirmations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.telegram_conversation
    ADD CONSTRAINT telegram_conversation_pkey PRIMARY KEY (key);

ALTER TABLE ONLY public.telegram_link_token
    ADD CONSTRAINT telegram_link_token_pkey PRIMARY KEY (token_hash);

ALTER TABLE ONLY public.telegram_link_token
    ADD CONSTRAINT telegram_link_token_user_id_key UNIQUE (user_id);

ALTER TABLE ONLY public.telegram_update_receipt
    ADD CONSTRAINT telegram_update_receipt_pkey PRIMARY KEY (bot_id, update_id);

ALTER TABLE ONLY public.triage_rules
    ADD CONSTRAINT triage_rules_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.application_needs
    ADD CONSTRAINT uq_need_application UNIQUE (id, application_id);

ALTER TABLE ONLY public.contributions
    ADD CONSTRAINT uq_need_response UNIQUE (need_id, response_id);

ALTER TABLE ONLY public.rating
    ADD CONSTRAINT uq_rating_response_pair UNIQUE (application_id, rater_id, rated_id);

ALTER TABLE ONLY public.application_response
    ADD CONSTRAINT uq_response_application UNIQUE (id, application_id);

ALTER TABLE ONLY public.application_response
    ADD CONSTRAINT uq_response_volunteer UNIQUE (application_id, responder_id);

ALTER TABLE ONLY public.user_capabilities
    ADD CONSTRAINT user_capabilities_pkey PRIMARY KEY (user_id, capability_id);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_email_key UNIQUE (email);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT user_telegram_id_key UNIQUE (telegram_id);

ALTER TABLE ONLY public.volunteer_preferences
    ADD CONSTRAINT volunteer_preferences_pkey PRIMARY KEY (user_id);

ALTER TABLE ONLY public.application_capabilities
    ADD CONSTRAINT application_capabilities_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.application_capabilities
    ADD CONSTRAINT application_capabilities_capability_id_fkey FOREIGN KEY (capability_id) REFERENCES public.capabilities(id);

ALTER TABLE ONLY public.application_media
    ADD CONSTRAINT application_media_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.application
    ADD CONSTRAINT application_moderator_id_fkey FOREIGN KEY (moderator_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.application_needs
    ADD CONSTRAINT application_needs_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.application_response
    ADD CONSTRAINT application_response_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.application_response
    ADD CONSTRAINT application_response_responder_id_fkey FOREIGN KEY (responder_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.application
    ADD CONSTRAINT application_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.contributions
    ADD CONSTRAINT contributions_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.contributions
    ADD CONSTRAINT fk_contribution_need_application FOREIGN KEY (need_id, application_id) REFERENCES public.application_needs(id, application_id);

ALTER TABLE ONLY public.contributions
    ADD CONSTRAINT fk_contribution_response_application FOREIGN KEY (response_id, application_id) REFERENCES public.application_response(id, application_id);

ALTER TABLE ONLY public.moderation_actions
    ADD CONSTRAINT moderation_actions_admin_id_fkey FOREIGN KEY (admin_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.moderation_actions
    ADD CONSTRAINT moderation_actions_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.name_change_history
    ADD CONSTRAINT name_change_history_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.news
    ADD CONSTRAINT news_author_id_fkey FOREIGN KEY (author_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.note
    ADD CONSTRAINT note_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_related_application_id_fkey FOREIGN KEY (related_application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_related_user_id_fkey FOREIGN KEY (related_user_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT notification_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.rating
    ADD CONSTRAINT rating_application_id_fkey FOREIGN KEY (application_id) REFERENCES public.application(id);

ALTER TABLE ONLY public.rating
    ADD CONSTRAINT rating_rated_id_fkey FOREIGN KEY (rated_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.rating
    ADD CONSTRAINT rating_rater_id_fkey FOREIGN KEY (rater_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.resource_confirmations
    ADD CONSTRAINT resource_confirmations_resource_id_fkey FOREIGN KEY (resource_id) REFERENCES public.resources(id);

ALTER TABLE ONLY public.resource_confirmations
    ADD CONSTRAINT resource_confirmations_responsible_user_id_fkey FOREIGN KEY (responsible_user_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.resources
    ADD CONSTRAINT resources_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.telegram_link_token
    ADD CONSTRAINT telegram_link_token_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.user_capabilities
    ADD CONSTRAINT user_capabilities_capability_id_fkey FOREIGN KEY (capability_id) REFERENCES public.capabilities(id);

ALTER TABLE ONLY public.user_capabilities
    ADD CONSTRAINT user_capabilities_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id);

ALTER TABLE ONLY public.volunteer_preferences
    ADD CONSTRAINT volunteer_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id);

