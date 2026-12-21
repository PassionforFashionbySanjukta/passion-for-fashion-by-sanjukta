-- =============================================================================
-- PASSION FOR FASHION — Relational Database Schema (PostgreSQL / Supabase)
-- Core Philosophy: Human-led personal styling. Private-by-default customer data.
-- Zero AI styling recommendation tables. Explicit revocable marketing consent.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. COUNTRIES & CURRENCIES
CREATE TABLE currencies (
  code            VARCHAR(3) PRIMARY KEY,       -- INR, USD, GBP, EUR
  symbol          VARCHAR(8) NOT NULL,
  name            VARCHAR(64) NOT NULL,
  decimals        SMALLINT NOT NULL DEFAULT 2,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE countries (
  code            VARCHAR(2) PRIMARY KEY,       -- IN, US, GB, DE, AE, SG, AU
  name            VARCHAR(80) NOT NULL,
  default_currency VARCHAR(3) NOT NULL REFERENCES currencies(code),
  default_locale  VARCHAR(10) NOT NULL DEFAULT 'en',
  payment_methods JSONB NOT NULL DEFAULT '[]',  -- ["upi","card","netbanking"] etc.
  timezone        VARCHAR(64) NOT NULL DEFAULT 'UTC',
  is_active       BOOLEAN NOT NULL DEFAULT TRUE
);

-- 2. USERS & AUTHENTICATION
CREATE TABLE users (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role                VARCHAR(16) NOT NULL CHECK (role IN ('customer', 'founder', 'admin')) DEFAULT 'customer',
  email               VARCHAR(255) UNIQUE,
  phone               VARCHAR(32) UNIQUE,
  password_hash       TEXT,                     -- scrypt/argon2id hash; never plaintext
  auth_providers      JSONB NOT NULL DEFAULT '["email"]',
  is_verified         BOOLEAN NOT NULL DEFAULT FALSE,
  name                VARCHAR(120) NOT NULL,
  country_code        VARCHAR(2) REFERENCES countries(code) DEFAULT 'IN',
  preferred_currency  VARCHAR(3) REFERENCES currencies(code) DEFAULT 'INR',
  preferred_language  VARCHAR(10) NOT NULL DEFAULT 'en', -- en, hi (extensible)
  timezone            VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  date_of_birth       DATE,
  guardian_consent    BOOLEAN NOT NULL DEFAULT FALSE,
  guardian_contact    VARCHAR(255),
  marketing_photo_consent BOOLEAN NOT NULL DEFAULT FALSE, -- separate, explicit, revocable
  marketing_consent_at    TIMESTAMPTZ,
  referral_code       VARCHAR(24) UNIQUE,
  referred_by_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  style_preferences   JSONB NOT NULL DEFAULT '{}',        -- no body measurements required
  lifestyle_notes     TEXT DEFAULT '',
  is_suspended        BOOLEAN NOT NULL DEFAULT FALSE,
  deleted_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE auth_sessions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE otp_verifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target      VARCHAR(255) NOT NULL, -- phone or email
  purpose     VARCHAR(32) NOT NULL CHECK (purpose IN ('register','login','reset')),
  code_hash   TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  consumed    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. PERSONAL STYLE DISCOVERY
CREATE TABLE style_profiles (
  user_id               UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  aesthetics            JSONB NOT NULL DEFAULT '[]',   -- multiple allowed
  preferred_colors      JSONB NOT NULL DEFAULT '[]',
  avoided_colors        JSONB NOT NULL DEFAULT '[]',
  preferred_silhouettes JSONB NOT NULL DEFAULT '[]',
  comfort_preferences   JSONB NOT NULL DEFAULT '[]',
  clothing_preferences  JSONB NOT NULL DEFAULT '{}',
  lifestyle_needs       JSONB NOT NULL DEFAULT '[]',
  budget_comfort        VARCHAR(64),
  needs_founder_help    BOOLEAN NOT NULL DEFAULT FALSE,
  notes                 TEXT DEFAULT '',
  inspiration_urls      JSONB NOT NULL DEFAULT '[]',
  completed_at          TIMESTAMPTZ,
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. DIGITAL WARDROBE
CREATE TABLE wardrobe_collections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL,
  description TEXT DEFAULT '',
  season      VARCHAR(32) DEFAULT 'All-season',
  occasion    VARCHAR(32) DEFAULT 'Everyday',
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE wardrobe_items (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection_id UUID REFERENCES wardrobe_collections(id) ON DELETE SET NULL,
  title         VARCHAR(160) NOT NULL,
  category      VARCHAR(48) NOT NULL,  -- Tops, Shirts, T-shirts, Blouses, Bottoms, Trousers, Jeans, Skirts, Dresses, Co-ord sets, Jackets, Cardigans, Sweaters, Outerwear, Footwear, Bags, Jewellery, Accessories, Traditional clothing, Other clothing
  brand         VARCHAR(100) DEFAULT '',
  color         VARCHAR(64) DEFAULT '',
  fabric        VARCHAR(80) DEFAULT '',
  season        VARCHAR(32) NOT NULL DEFAULT 'All-season',
  occasion      VARCHAR(32) NOT NULL DEFAULT 'Everyday',
  image_url     TEXT NOT NULL,         -- private signed storage path
  cutout_url    TEXT,                  -- optional transparent PNG cutout
  is_favourite  BOOLEAN NOT NULL DEFAULT FALSE,
  notes         TEXT DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. STYLING SERVICES & COUNTRY-SPECIFIC PRICING (NO hardcoded prices)
CREATE TABLE styling_services (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                VARCHAR(80) UNIQUE NOT NULL,
  name                VARCHAR(140) NOT NULL,
  name_hi             VARCHAR(140),
  description         TEXT NOT NULL,
  description_hi      TEXT,
  inclusions          JSONB NOT NULL DEFAULT '[]',
  delivery_min_days   SMALLINT NOT NULL DEFAULT 3,
  delivery_max_days   SMALLINT NOT NULL DEFAULT 5,
  eligibility         TEXT DEFAULT 'All customers',
  image_url           TEXT,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order          INT NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE service_prices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id    UUID NOT NULL REFERENCES styling_services(id) ON DELETE CASCADE,
  country_code  VARCHAR(2) NOT NULL REFERENCES countries(code),
  currency_code VARCHAR(3) NOT NULL REFERENCES currencies(code),
  amount_minor  BIGINT NOT NULL CHECK (amount_minor >= 0), -- independent country price in minor units
  UNIQUE(service_id, country_code, currency_code)
);

-- 6. TELECOM-STYLE RECHARGE PLANS, SERVICE PACKS & SUBSCRIPTIONS
CREATE TABLE recharge_plans (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                VARCHAR(120) NOT NULL,
  name_hi             VARCHAR(120),
  description         TEXT DEFAULT '',
  validity_days       INT NOT NULL CHECK (validity_days > 0), -- 7, 14, 22, 28, 30, 56, 84, custom
  request_limit       INT NOT NULL DEFAULT 1,
  revision_limit      INT NOT NULL DEFAULT 1,
  collection_limit    INT NOT NULL DEFAULT 3,
  included_service_ids JSONB NOT NULL DEFAULT '[]',
  benefits            JSONB NOT NULL DEFAULT '[]',
  is_addon_pack       BOOLEAN NOT NULL DEFAULT FALSE,
  supports_auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  is_featured         BOOLEAN NOT NULL DEFAULT FALSE,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order          INT NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE plan_prices (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id       UUID NOT NULL REFERENCES recharge_plans(id) ON DELETE CASCADE,
  country_code  VARCHAR(2) NOT NULL REFERENCES countries(code),
  currency_code VARCHAR(3) NOT NULL REFERENCES currencies(code),
  amount_minor  BIGINT NOT NULL CHECK (amount_minor >= 0),
  UNIQUE(plan_id, country_code, currency_code)
);

CREATE TABLE customer_subscriptions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id           UUID NOT NULL REFERENCES recharge_plans(id),
  status            VARCHAR(24) NOT NULL CHECK (status IN ('active','expired','cancelled')),
  started_at        TIMESTAMPTZ NOT NULL,
  expires_at        TIMESTAMPTZ NOT NULL,
  requests_used     INT NOT NULL DEFAULT 0,
  request_limit     INT NOT NULL,
  revision_limit    INT NOT NULL,
  collection_limit  INT NOT NULL,
  auto_renew        BOOLEAN NOT NULL DEFAULT FALSE,
  payment_id        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. PAYMENTS, PROMOTIONS, REFERRALS & GIFT CARDS
CREATE TABLE payments (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_type         VARCHAR(32) NOT NULL CHECK (item_type IN ('plan','pack','service','gift_card')),
  item_id           UUID,
  provider          VARCHAR(32) NOT NULL, -- razorpay, stripe, sandbox_pending
  provider_ref      VARCHAR(160),
  method            VARCHAR(40),          -- upi, card, netbanking, gift_card
  country_code      VARCHAR(2) REFERENCES countries(code),
  currency_code     VARCHAR(3) REFERENCES currencies(code),
  gross_amount_minor BIGINT NOT NULL,
  discount_minor    BIGINT NOT NULL DEFAULT 0,
  net_amount_minor  BIGINT NOT NULL,
  promo_code        VARCHAR(40),
  gift_card_code    VARCHAR(40),
  status            VARCHAR(24) NOT NULL CHECK (status IN ('pending_verification','sandbox_authorized','paid','failed','refunded')),
  metadata          JSONB NOT NULL DEFAULT '{}',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE promotions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              VARCHAR(40) UNIQUE NOT NULL,
  title             VARCHAR(120) NOT NULL,
  promo_type        VARCHAR(32) NOT NULL, -- first_recharge, festival, limited_time, new_customer, international, referral
  discount_type     VARCHAR(16) NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value    BIGINT NOT NULL,
  currency_code     VARCHAR(3),
  country_codes     JSONB NOT NULL DEFAULT '[]', -- empty = all countries
  valid_from        TIMESTAMPTZ,
  valid_until       TIMESTAMPTZ,
  max_uses          INT,
  uses_count        INT NOT NULL DEFAULT 0,
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE referrals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_used       VARCHAR(24) NOT NULL,
  reward_status   VARCHAR(24) NOT NULL DEFAULT 'pending', -- pending, credited, revoked
  reward_note     TEXT DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE gift_cards (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                VARCHAR(32) UNIQUE NOT NULL,
  purchaser_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  recipient_email     VARCHAR(255),
  recipient_name      VARCHAR(120),
  message             TEXT DEFAULT '',
  currency_code       VARCHAR(3) NOT NULL REFERENCES currencies(code),
  initial_minor       BIGINT NOT NULL,
  balance_minor       BIGINT NOT NULL,
  eligible_service_ids JSONB NOT NULL DEFAULT '[]',
  expires_at          TIMESTAMPTZ,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. STYLING REQUESTS & SCHEDULING
CREATE TABLE styling_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_id          UUID REFERENCES styling_services(id),
  subscription_id     UUID REFERENCES customer_subscriptions(id),
  title               VARCHAR(160) NOT NULL,
  occasion            VARCHAR(80) NOT NULL,
  location            VARCHAR(120) DEFAULT '',
  weather             VARCHAR(120) DEFAULT '',
  budget              VARCHAR(80) DEFAULT '',
  dress_code          VARCHAR(80) DEFAULT '',
  comfort_preferences TEXT DEFAULT '',
  requirements        TEXT NOT NULL,
  inspiration_urls    JSONB NOT NULL DEFAULT '[]',
  comments            TEXT DEFAULT '',
  priority            VARCHAR(16) NOT NULL DEFAULT 'standard' CHECK (priority IN ('standard','priority','express')),
  requested_due_date  DATE,
  scheduled_due_date  DATE,
  revisions_used      INT NOT NULL DEFAULT 0,
  revision_notes      JSONB NOT NULL DEFAULT '[]',
  status              VARCHAR(32) NOT NULL DEFAULT 'Submitted'
                      CHECK (status IN ('Submitted','Under Review','Awaiting Customer Response','In Progress','Completed','Revision Requested','Cancelled')),
  founder_notes       TEXT DEFAULT '',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. FOUNDER STYLING STUDIO BOARDS & LOOKBOOKS
CREATE TABLE studio_boards (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      UUID REFERENCES styling_requests(id) ON DELETE SET NULL,
  customer_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  title           VARCHAR(160) NOT NULL,
  canvas_bg       VARCHAR(32) DEFAULT '#F7F4EE',
  template_name   VARCHAR(64) DEFAULT 'editorial-vertical',
  layers_json     JSONB NOT NULL DEFAULT '[]', -- positions, scale, rotation, opacity, zIndex, text
  exported_url    TEXT,                        -- flat-lay PNG or uploaded external collage
  is_external     BOOLEAN NOT NULL DEFAULT FALSE,
  status          VARCHAR(24) NOT NULL DEFAULT 'draft',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE lookbook_collections (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(120) NOT NULL, -- Minimalist Edit, Vacation Edit, Winter Essentials, etc.
  description TEXT DEFAULT '',
  is_public_sample BOOLEAN NOT NULL DEFAULT FALSE, -- ONLY true for founder sample looks, NEVER customer photos without explicit consent
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE lookbooks (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id       UUID REFERENCES lookbook_collections(id) ON DELETE SET NULL,
  request_id          UUID REFERENCES styling_requests(id) ON DELETE SET NULL,
  customer_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  board_id            UUID REFERENCES studio_boards(id) ON DELETE SET NULL,
  title               VARCHAR(160) NOT NULL,
  collage_url         TEXT NOT NULL,
  garments            JSONB NOT NULL DEFAULT '[]',
  styling_instructions TEXT NOT NULL DEFAULT '',
  footwear_suggestions TEXT DEFAULT '',
  accessory_suggestions TEXT DEFAULT '',
  finishing_suggestions TEXT DEFAULT '',
  founder_comments    TEXT DEFAULT '',
  reference_urls      JSONB NOT NULL DEFAULT '[]',
  shopping_links      JSONB NOT NULL DEFAULT '[]',
  is_favourited       BOOLEAN NOT NULL DEFAULT FALSE,
  is_saved            BOOLEAN NOT NULL DEFAULT FALSE,
  is_published        BOOLEAN NOT NULL DEFAULT TRUE,
  is_public_sample    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. CUSTOMER COMMUNICATION
CREATE TABLE conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id  UUID REFERENCES styling_requests(id) ON DELETE SET NULL,
  subject     VARCHAR(160) DEFAULT 'Personal Styling Conversation',
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_role     VARCHAR(16) NOT NULL,
  message_type    VARCHAR(16) NOT NULL DEFAULT 'text' CHECK (message_type IN ('text','image','voice','document')),
  body            TEXT DEFAULT '',
  attachment_url  TEXT,
  attachment_name VARCHAR(200),
  is_read         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. NOTIFICATIONS, REVIEWS, CALENDAR, CMS
CREATE TABLE notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category    VARCHAR(32) NOT NULL,
  title       VARCHAR(160) NOT NULL,
  body        TEXT NOT NULL,
  link_route  VARCHAR(120),
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  channel     VARCHAR(24) NOT NULL DEFAULT 'in_app', -- in_app, email, push
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id      UUID REFERENCES styling_requests(id) ON DELETE SET NULL,
  rating          SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  public_review   TEXT DEFAULT '',
  private_feedback TEXT DEFAULT '',   -- NEVER publicly exposed
  is_published    BOOLEAN NOT NULL DEFAULT FALSE, -- founder moderates before publishing
  moderation_status VARCHAR(24) NOT NULL DEFAULT 'pending',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE founder_availability (
  id              SERIAL PRIMARY KEY,
  working_days    JSONB NOT NULL DEFAULT '[1,2,3,4,5,6]',
  start_hour      VARCHAR(5) NOT NULL DEFAULT '10:00',
  end_hour        VARCHAR(5) NOT NULL DEFAULT '19:00',
  timezone        VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
  max_active_requests INT NOT NULL DEFAULT 15,
  standard_days   INT NOT NULL DEFAULT 4,
  priority_days   INT NOT NULL DEFAULT 2,
  express_days    INT NOT NULL DEFAULT 1,
  blocked_dates   JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE consultations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id  UUID REFERENCES styling_requests(id) ON DELETE SET NULL,
  starts_at   TIMESTAMPTZ NOT NULL,
  timezone    VARCHAR(64) NOT NULL,
  topic       VARCHAR(160) NOT NULL,
  status      VARCHAR(24) NOT NULL DEFAULT 'scheduled',
  notes       TEXT DEFAULT ''
);

CREATE TABLE cms_content (
  key         VARCHAR(80) PRIMARY KEY,
  content_en  JSONB NOT NULL,
  content_hi  JSONB,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- =============================================================================
-- ROW-LEVEL SECURITY (Supabase / PostgreSQL)
-- Strict tenant isolation: customers can NEVER view another customer's data.
-- =============================================================================
ALTER TABLE wardrobe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE wardrobe_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE styling_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE lookbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;

-- Example policies (when running behind Supabase Auth):
-- CREATE POLICY own_wardrobe ON wardrobe_items FOR ALL
--   USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role IN ('founder','admin')));
-- CREATE POLICY own_reviews_public ON reviews FOR SELECT
--   USING (is_published = TRUE OR user_id = auth.uid() OR EXISTS (SELECT 1 FROM users u WHERE u.id = auth.uid() AND u.role IN ('founder','admin')));
