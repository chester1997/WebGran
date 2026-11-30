-- Biblioteca de Vídeos: pastas (e subpastas) e temporadas dos episódios no produto.
-- Só tabelas novas: nada do que já existe é alterado. Vídeo sem pasta fica na raiz;
-- episódio sem temporada definida é da 1ª temporada (os produtos atuais continuam iguais).

CREATE TABLE IF NOT EXISTS "video_folders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "parent_id" uuid REFERENCES "video_folders"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "position" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "video_folders_store_parent_idx" ON "video_folders" ("store_id", "parent_id");

CREATE TABLE IF NOT EXISTS "video_folder_items" (
  "video_id" uuid PRIMARY KEY REFERENCES "product_videos"("id") ON DELETE CASCADE,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "folder_id" uuid NOT NULL REFERENCES "video_folders"("id") ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS "video_folder_items_folder_idx" ON "video_folder_items" ("folder_id");

CREATE TABLE IF NOT EXISTS "product_video_seasons" (
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "video_id" uuid NOT NULL REFERENCES "product_videos"("id") ON DELETE CASCADE,
  "season" integer NOT NULL DEFAULT 1,
  PRIMARY KEY ("product_id", "video_id")
);
