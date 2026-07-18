-- Add kdf_version to profiles to track which key-derivation function protects each user's private key.
-- 1 = PBKDF2-SHA256 (legacy), 2 = Argon2id (current default for new & migrated accounts).
-- Existing rows default to 1; the client upgrades them to 2 on next successful unlock.

alter table public.profiles
  add column if not exists kdf_version smallint not null default 1;

comment on column public.profiles.kdf_version is
  '1 = PBKDF2-SHA256 (legacy), 2 = Argon2id. Client upgrades on next successful unlock.';
