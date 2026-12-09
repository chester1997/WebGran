-- Coleção V2 (Tema Star): logo no lugar do nome e abas (cada aba com fundo, logo, texto e produtos).
-- Fica num JSON só, lido e gravado por SQL direto (fora do schema do Drizzle de propósito).
ALTER TABLE product_carousels ADD COLUMN IF NOT EXISTS collection_v2 jsonb;
