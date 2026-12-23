"use server";

import { requireSeller, getCurrentStore } from "@/lib/auth";
import { db } from "@/db";
import { products, productVideos, productCarousels, carouselProducts, comboProducts, cartItems, productBotVisibility, telegramBots } from "@/db/schema";
import { revalidatePath } from "next/cache";
import { eq, and, count, inArray, min, sql } from "drizzle-orm";
import { DELETED, notDeleted } from "@/lib/webstore/scope";
import { getStorageProvider, generateMultiTenantStoragePath } from "@/lib/storage/provider";
import { checkLimit } from "@/lib/entitlements/entitlement-service";
import { MediaLifecycleService } from "@/lib/storage/lifecycle-service";
import { StorageUsageService } from "@/lib/storage/storage-usage-service";
import { ProductVideoService } from "@/lib/videos/product-video-service";
import { ProductManualDeepLinkService } from "@/lib/products/manual-deep-link-service";

async function processImageUrl(
  rawUrl: string | null,
  storeId: string,
  sellerId: string,
  entityType: "products" | "banners" | "categories",
  prefix: string
): Promise<string | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("data:")) {
    const parts = trimmed.split(",");
    const meta = parts[0];
    const base64Data = parts[1] || "";
    const matchMime = meta.match(/data:(.*?);/);
    const mimeType = matchMime ? matchMime[1] : "image/webp";
    const buffer = Buffer.from(base64Data, "base64");
    const actualBytes = buffer.length;

    const reservation = await StorageUsageService.reserveStorageForUpload({
      sellerId,
      storeId,
      bytes: actualBytes,
      referenceType: "image_upload",
    });

    if (!reservation.allowed) {
      throw new Error(reservation.reason || "Capacidade de armazenamento excedida para o seu plano.");
    }

    const storagePath = generateMultiTenantStoragePath(storeId, entityType, `${prefix}-${Date.now()}.webp`);
    const provider = getStorageProvider();
    try {
      const uploadRes = await provider.upload(buffer, storagePath, mimeType);
      if (reservation.reservationId) {
        await StorageUsageService.confirmReservation(reservation.reservationId, uploadRes.sizeBytes || actualBytes);
      }
      return uploadRes.url;
    } catch (err: any) {
      if (reservation.reservationId) {
        await StorageUsageService.releaseReservation(reservation.reservationId);
      }
      console.error("[Storage Upload Error]:", err);
      throw new Error(`Upload de imagem do produto falhou: ${err?.message || "Erro no storage"}`);
    }
  }
  return trimmed;
}

export type CreateProductActionResult = {
  success: boolean;
  error?: string;
  product?: {
    id: string;
    title: string;
  };
};

export type UpdateProductActionResult = {
  success: boolean;
  error?: string;
};

/** Menor posição atual de cada carrossel (para colocar um produto novo antes de todos). */
async function carouselFirstPositions(conn: any, carouselIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (carouselIds.length === 0) return map;
  try {
    const rows: { carouselId: string; first: number | null }[] = await conn
      .select({ carouselId: carouselProducts.carouselId, first: min(carouselProducts.position) })
      .from(carouselProducts)
      .where(inArray(carouselProducts.carouselId, carouselIds))
      .groupBy(carouselProducts.carouselId);
    for (const r of rows || []) if (r.first !== null && r.first !== undefined) map.set(r.carouselId, Number(r.first));
  } catch (e) {
    // Sem a posição atual o produto entra na posição 0 (não impede o cadastro)
    console.warn("[carouselFirstPositions] falha ao ler posições:", (e as Error)?.message || e);
  }
  return map;
}

export async function createProductAction(formData: FormData): Promise<CreateProductActionResult> {
  let seller;
  let store;
  try {
    seller = await requireSeller();
    store = await getCurrentStore();
  } catch {
    return { success: false, error: "Sessão expirada ou não autenticada. Faça login novamente." };
  }

  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  // Enforcement: max_products
  try {
    const prodCountRes = await db
      .select({ count: count() })
      .from(products)
      .where(and(eq(products.storeId, store.id), notDeleted()));
    const currentCount = prodCountRes[0]?.count || 0;
    const limitCheck = await checkLimit(seller.id, "max_products", currentCount);
    if (!limitCheck.allowed) {
      return {
        success: false,
        error: `Limite de produtos atingido. Seu plano permite ${limitCheck.limit} produtos e você já possui ${currentCount}. Faça upgrade do seu plano para cadastrar novos produtos.`,
      };
    }
  } catch (limitErr: any) {
    console.error("[createProductAction] Erro ao verificar limite de produtos:", limitErr);
    return { success: false, error: "Erro ao consultar limites do seu plano. Tente novamente." };
  }

  const title = (formData.get("title") as string)?.trim();
  if (!title) {
    return { success: false, error: "O título do produto é obrigatório." };
  }

  const priceStr = formData.get("price") as string;
  const price = parseFloat(priceStr);
  if (isNaN(price) || price < 0) {
    return { success: false, error: "Informe um preço válido maior ou igual a zero." };
  }

  const deliveryType = (formData.get("deliveryType") as string) || "telegram";
  const deliveryValue = (formData.get("deliveryValue") as string)?.trim() || null;

  if (deliveryType !== "product_video" && !deliveryValue) {
    return {
      success: false,
      error: deliveryType === "telegram"
        ? "Informe o ID do Grupo/Canal do Telegram (Ex: -1001234567890)."
        : "Informe o Link externo para entrega após o pagamento.",
    };
  }

  const videoIdsRaw = (formData.get("videoIds") as string) || (formData.get("selectedVideoIds") as string);
  let videoIds: string[] = [];
  if (videoIdsRaw) {
    try {
      videoIds = JSON.parse(videoIdsRaw);
    } catch {}
  }

  const rawScope = formData.get("catalogScope") as string | null;
  let botId = (formData.get("botId") as string) || null;
  // Inferência automática de compatibilidade: se botId foi passado e não há rawScope, infere BOT_SPECIFIC
  // Produto de bot é "Bot geral" ou "Bot específico"; "Loja geral" é só da Loja Web
  const catalogScope: "STORE_GENERAL" | "BOT_GENERAL" | "BOT_SPECIFIC" =
    rawScope === "BOT_SPECIFIC" || (!rawScope && botId) ? "BOT_SPECIFIC" : "BOT_GENERAL";
  const sharingMode = ((formData.get("sharingMode") as string) || "EXCLUSIVE") as "EXCLUSIVE" | "ALL_EXISTING" | "CUSTOM";

  const rawTargetBotIds = formData.get("targetBotIds") as string | null;
  let targetBotIds: string[] = [];
  if (rawTargetBotIds) {
    try {
      const parsed = JSON.parse(rawTargetBotIds);
      if (Array.isArray(parsed)) targetBotIds = parsed;
    } catch {
      targetBotIds = formData.getAll("targetBotIds").map(String);
    }
  } else {
    targetBotIds = formData.getAll("targetBotIds").map(String);
  }

  // Normalizar targetBotIds sem duplicatas ou valores vazios
  targetBotIds = Array.from(
    new Set(
      targetBotIds
        .map((id) => (typeof id === "string" ? id.trim() : String(id || "").trim()))
        .filter((id) => id.length > 0)
    )
  );

  // Vários bots: liberado para todos os vendedores; cada bot é validado abaixo como sendo da loja.

  if (catalogScope === "BOT_GENERAL") {
    botId = null;
    targetBotIds = [];
  } else if (catalogScope === "BOT_SPECIFIC") {
    if (!botId) {
      return { success: false, error: "Para cadastrar no modo Bot Específico, selecione o bot proprietário." };
    }
    const botRecord = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id))
    });
    if (!botRecord) {
      return { success: false, error: "O bot selecionado não pertence a esta loja." };
    }

    if (targetBotIds.length > 0) {
      const validStoreBots = await db.query.telegramBots.findMany({
        where: and(
          eq(telegramBots.storeId, store.id),
          inArray(telegramBots.id, targetBotIds)
        ),
        columns: { id: true },
      });
      if (validStoreBots.length !== targetBotIds.length) {
        return { success: false, error: "Um ou mais bots selecionados não pertencem a esta loja." };
      }
    }
  }

  // Validate Telegram Chat & Bot Permissions on Product Creation
  if ((deliveryType === "telegram" || deliveryType === "TELEGRAM_CHAT") && deliveryValue) {
    if (!deliveryValue.startsWith("http://") && !deliveryValue.startsWith("https://")) {
      try {
        const { validateProductTelegramChat } = await import("@/lib/telegram/product-chat-validator");
        const validation = await validateProductTelegramChat(store.id, deliveryValue, botId);
        if (!validation.success) {
          return {
            success: false,
            error: validation.error || "Falha ao validar grupo/canal no Telegram.",
          };
        }
      } catch (chatValErr: any) {
        console.error("[createProductAction] Erro na validação Telegram:", chatValErr);
        return {
          success: false,
          error: chatValErr?.message || "Erro ao conectar com o Telegram para validar o grupo/canal.",
        };
      }
    }
  }

  // Pre-validate Carousel associations BEFORE inserting product to prevent orphaned duplicates
  const rawCarouselIds = (formData.get("carouselIds") as string) || null;
  const hasCarouselSelection = formData.has("carouselIds") || formData.has("carouselIds_initialized");
  let selectedCarouselIds: string[] = [];

  if (rawCarouselIds) {
    try {
      const parsed = JSON.parse(rawCarouselIds);
      if (Array.isArray(parsed)) {
        selectedCarouselIds = parsed.filter((id) => typeof id === "string" && id.trim().length > 0);
      } else if (typeof parsed === "string" && parsed.trim().length > 0) {
        selectedCarouselIds = [parsed.trim()];
      }
    } catch {
      selectedCarouselIds = formData.getAll("carouselIds").map(String).filter((id) => id.trim().length > 0);
    }
  } else if (hasCarouselSelection) {
    selectedCarouselIds = formData.getAll("carouselIds").map(String).filter((id) => id.trim().length > 0);
  }

  selectedCarouselIds = Array.from(new Set(selectedCarouselIds));

  if (selectedCarouselIds.length > 0) {
    try {
      const validCarousels = await db.query.productCarousels.findMany({
        where: and(
          eq(productCarousels.storeId, store.id),
          eq(productCarousels.isRanking, false),
          inArray(productCarousels.id, selectedCarouselIds)
        ),
        columns: { id: true, botId: true },
      });

      if (validCarousels.length !== selectedCarouselIds.length) {
        return {
          success: false,
          error: "Um ou mais carrosséis selecionados são inválidos ou não pertencem a esta loja.",
        };
      }

      // Cada bot tem os seus carrosséis: produto de um bot só entra nos carrosséis desse(s) bot(s)
      if (catalogScope === "BOT_SPECIFIC") {
        const allowedBots = new Set([botId, ...targetBotIds].filter(Boolean) as string[]);
        if (validCarousels.some((c) => c.botId && !allowedBots.has(c.botId))) {
          return {
            success: false,
            error: "Um dos carrosséis escolhidos é de outro bot. Escolha só carrosséis do bot deste produto.",
          };
        }
      }
    } catch (carErr: any) {
      console.error("[createProductAction] Erro ao validar carrosséis:", carErr);
      return { success: false, error: "Erro ao consultar carrosséis da loja." };
    }
  }

  // Generate safe, collision-resistant slug
  const baseSlug = title
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "") || "produto";
  const uniqueSuffix = `${Date.now().toString().slice(-6)}-${Math.random().toString(36).substring(2, 6)}`;
  const slug = `${baseSlug}-${uniqueSuffix}`;

  const shortDescription = (formData.get("shortDescription") as string) || null;
  const description = (formData.get("description") as string) || null;
  const discountStr = formData.get("discount") as string;
  const discount = discountStr ? parseFloat(discountStr) : 0;

  let compareAtPrice: string | null = null;
  if (discount > 0 && discount < 100) {
    const originalPrice = price / (1 - (discount / 100));
    compareAtPrice = originalPrice.toFixed(2);
  }

  const categoryId = (formData.get("categoryId") as string) || null;
  const status = (formData.get("status") as string) || "active";
  const duration = (formData.get("duration") as string) || "lifetime";
  const badge = (formData.get("badge") as string) || null;
  const rawCoverUrl = (formData.get("coverUrl") as string) || (formData.get("imageUrl") as string) || null;
  const rawBannerUrl = (formData.get("bannerUrl") as string) || null;

  let coverUrl: string | null = null;
  let bannerUrl: string | null = null;
  try {
    coverUrl = await processImageUrl(rawCoverUrl, store.id, seller.id, "products", "cover");
    bannerUrl = await processImageUrl(rawBannerUrl, store.id, seller.id, "products", "banner");
  } catch (imgErr: any) {
    console.error("[createProductAction] Erro no upload de imagem:", imgErr);
    return {
      success: false,
      error: imgErr?.message || "Falha no upload ou armazenamento da imagem do produto.",
    };
  }

  const showViews = formData.get("showViews") === "on" || formData.get("showViews") === "true" || formData.get("showViews") === "1";
  const viewsCountStr = formData.get("viewsCount") as string;
  const viewsCount = viewsCountStr ? parseInt(viewsCountStr, 10) : 0;
  const showFire = formData.get("showFire") === "on" || formData.get("showFire") === "true" || formData.get("showFire") === "1";
  const fireCountStr = formData.get("fireCount") as string;
  const fireCount = fireCountStr ? parseInt(fireCountStr, 10) : 0;

  if (typeof db.transaction !== "function") {
    console.error("[createProductAction] db.transaction não disponível para persistência atômica.");
    return {
      success: false,
      error: "O serviço de banco de dados não suporta transações atômicas no momento. Tente novamente.",
    };
  }

  let createdProduct: any;
  try {
    const { ProductVisibilityService } = await import("@/lib/products/catalog-resolver");

    createdProduct = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(products)
        .values({
          storeId: store.id,
          botId: botId || null,
          catalogScope,
          sharingMode,
          title,
          slug,
          shortDescription,
          description,
          price: price.toString(),
          compareAtPrice,
          categoryId: categoryId || null,
          status,
          duration,
          badge,
          coverUrl,
          bannerUrl,
          deliveryType,
          deliveryValue,
          showViews,
          viewsCount: isNaN(viewsCount) ? 0 : viewsCount,
          showFire,
          fireCount: isNaN(fireCount) ? 0 : fireCount,
          position: 0,
        })
        .returning();

      await ProductVisibilityService.syncProductVisibility(tx, {
        storeId: store.id,
        productId: inserted.id,
        botId,
        catalogScope,
        sharingMode,
        targetBotIds,
        deliveryType,
        deliveryValue,
      });

      if (selectedCarouselIds.length > 0) {
        // Produto novo entra no início de cada carrossel (primeiro da esquerda)
        const firstPositions = await carouselFirstPositions(tx, selectedCarouselIds);
        const recordsToInsert = selectedCarouselIds.map((cId) => ({
          carouselId: cId,
          productId: inserted.id,
          position: (firstPositions.get(cId) ?? 1) - 1,
        }));
        await tx.insert(carouselProducts).values(recordsToInsert);
      }

      return inserted;
    });
  } catch (dbErr: any) {
    console.error("[createProductAction] Erro ao gravar produto no Neon:", dbErr);
    if (dbErr?.code === "23505") {
      return { success: false, error: "Já existe um produto com identificador conflitante. Tente novamente." };
    }
    return { success: false, error: "Erro ao gravar produto no banco de dados. Tente novamente." };
  }

  if (deliveryType === "product_video" && Array.isArray(videoIds) && videoIds.length > 0) {
    try {
      await ProductVideoService.assignVideosToProduct(store.id, createdProduct.id, videoIds, seller.id);
      await saveVideoSeasonsFromForm(formData, store.id, createdProduct.id, seller, null);
    } catch (err: any) {
      console.warn("[createProductAction] Video assignment warning:", err.message);
    }
  }

  try {
    revalidatePath("/seller/products");
    revalidatePath("/seller/carousels");
    revalidatePath("/miniapp/[slug]", "layout");
  } catch (revalErr) {
    console.warn("[createProductAction] Revalidation notice:", revalErr);
  }

  return { success: true, product: { id: createdProduct.id, title: createdProduct.title } };
}

export async function updateProductAction(productId: string, formData: FormData): Promise<UpdateProductActionResult> {
  let seller;
  let store;
  try {
    seller = await requireSeller();
    store = await getCurrentStore();
  } catch {
    return { success: false, error: "Sessão expirada ou não autenticada. Faça login novamente." };
  }

  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const title = (formData.get("title") as string)?.trim();
  if (!title) {
    return { success: false, error: "O título do produto é obrigatório." };
  }

  const priceStr = formData.get("price") as string;
  const price = parseFloat(priceStr);
  if (isNaN(price) || price < 0) {
    return { success: false, error: "Informe um preço válido maior ou igual a zero." };
  }

  const deliveryType = (formData.get("deliveryType") as string) || "telegram";
  const deliveryValue = (formData.get("deliveryValue") as string)?.trim() || null;

  if (deliveryType !== "product_video" && !deliveryValue) {
    return {
      success: false,
      error: deliveryType === "telegram"
        ? "Informe o ID do Grupo/Canal do Telegram (Ex: -1001234567890)."
        : "Informe o Link externo para entrega após o pagamento.",
    };
  }

  if (deliveryType === "product_video") {
    const videoIdsRaw = (formData.get("videoIds") as string) || (formData.get("selectedVideoIds") as string);
    if (videoIdsRaw) {
      try {
        const videoIds = JSON.parse(videoIdsRaw);
        if (Array.isArray(videoIds) && videoIds.length > 0) {
          await ProductVideoService.assignVideosToProduct(store.id, productId, videoIds, seller.id);
          await saveVideoSeasonsFromForm(formData, store.id, productId, seller, videoIds);
        }
      } catch (err: any) {
        console.error("[updateProductAction] Erro ao vincular vídeos:", err);
        return { success: false, error: err?.message || "Erro ao vincular vídeos ao produto." };
      }
    }

    try {
      const assignedVideos = await ProductVideoService.listProductVideos(store.id, productId);
      if (!assignedVideos || assignedVideos.length === 0) {
        return { success: false, error: "Produtos do tipo Vídeo exigem pelo menos um vídeo com status PRONTO associado." };
      }

      for (const v of assignedVideos) {
        if (v.status !== "READY") {
          return {
            success: false,
            error: `O vídeo "${v.title}" ainda não está pronto para entrega (status: ${v.status}).`,
          };
        }
      }
    } catch (vidErr: any) {
      console.error("[updateProductAction] Erro ao listar vídeos:", vidErr);
      return { success: false, error: "Erro ao consultar vídeos vinculados ao produto." };
    }
  }

  const rawScope = formData.get("catalogScope") as string | null;
  let botId = (formData.get("botId") as string) || null;
  // Produto de bot é "Bot geral" ou "Bot específico"; "Loja geral" é só da Loja Web
  const catalogScope: "STORE_GENERAL" | "BOT_GENERAL" | "BOT_SPECIFIC" =
    rawScope === "BOT_SPECIFIC" || (!rawScope && botId) ? "BOT_SPECIFIC" : "BOT_GENERAL";
  const sharingMode = ((formData.get("sharingMode") as string) || "EXCLUSIVE") as "EXCLUSIVE" | "ALL_EXISTING" | "CUSTOM";

  const rawTargetBotIds = formData.get("targetBotIds") as string | null;
  let targetBotIds: string[] = [];
  if (rawTargetBotIds) {
    try {
      const parsed = JSON.parse(rawTargetBotIds);
      if (Array.isArray(parsed)) targetBotIds = parsed;
    } catch {
      targetBotIds = formData.getAll("targetBotIds").map(String);
    }
  } else {
    targetBotIds = formData.getAll("targetBotIds").map(String);
  }

  // Normalizar targetBotIds sem duplicatas ou valores vazios
  targetBotIds = Array.from(
    new Set(
      targetBotIds
        .map((id) => (typeof id === "string" ? id.trim() : String(id || "").trim()))
        .filter((id) => id.length > 0)
    )
  );

  // Vários bots: liberado para todos os vendedores; cada bot é validado abaixo como sendo da loja.

  if (catalogScope === "BOT_GENERAL") {
    botId = null;
    targetBotIds = [];
  } else if (catalogScope === "BOT_SPECIFIC") {
    if (!botId) {
      return { success: false, error: "Para salvar no modo Bot Específico, selecione o bot proprietário." };
    }
    const botRecord = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id))
    });
    if (!botRecord) {
      return { success: false, error: "O bot selecionado não pertence a esta loja." };
    }
  }

  // Validate Telegram Chat & Bot Permissions on Product Update
  if ((deliveryType === "telegram" || deliveryType === "TELEGRAM_CHAT") && deliveryValue) {
    if (!deliveryValue.startsWith("http://") && !deliveryValue.startsWith("https://")) {
      try {
        const { validateProductTelegramChat } = await import("@/lib/telegram/product-chat-validator");
        const validation = await validateProductTelegramChat(store.id, deliveryValue, botId);
        if (!validation.success) {
          return {
            success: false,
            error: validation.error || "Falha ao validar grupo/canal no Telegram.",
          };
        }
      } catch (chatValErr: any) {
        console.error("[updateProductAction] Erro na validação Telegram:", chatValErr);
        return {
          success: false,
          error: chatValErr?.message || "Erro ao conectar com o Telegram para validar o grupo/canal.",
        };
      }
    }
  }

  // Pre-validate Carousel associations BEFORE updating product
  const hasCarouselSelection = formData.has("carouselIds") || formData.has("carouselIds_initialized");
  let selectedCarouselIds: string[] = [];
  if (hasCarouselSelection) {
    const rawCarouselIds = (formData.get("carouselIds") as string) || null;

    if (rawCarouselIds) {
      try {
        const parsed = JSON.parse(rawCarouselIds);
        if (Array.isArray(parsed)) {
          selectedCarouselIds = parsed.filter((id) => typeof id === "string" && id.trim().length > 0);
        } else if (typeof parsed === "string" && parsed.trim().length > 0) {
          selectedCarouselIds = [parsed.trim()];
        }
      } catch {
        selectedCarouselIds = formData.getAll("carouselIds").map(String).filter((id) => id.trim().length > 0);
      }
    } else {
      selectedCarouselIds = formData.getAll("carouselIds").map(String).filter((id) => id.trim().length > 0);
    }

    selectedCarouselIds = Array.from(new Set(selectedCarouselIds));

    // Multi-tenant check: all selected carousels must belong to this store and must NOT be ranking
    if (selectedCarouselIds.length > 0) {
      try {
        const validCarousels = await db.query.productCarousels.findMany({
          where: and(
            eq(productCarousels.storeId, store.id),
            eq(productCarousels.isRanking, false),
            inArray(productCarousels.id, selectedCarouselIds)
          ),
          columns: { id: true, botId: true },
        });

        if (validCarousels.length !== selectedCarouselIds.length) {
          return {
            success: false,
            error: "Um ou mais carrosséis selecionados são inválidos ou não pertencem a esta loja.",
          };
        }

        // Cada bot tem os seus carrosséis: produto de um bot só entra nos carrosséis desse(s) bot(s)
        if (catalogScope === "BOT_SPECIFIC") {
          const allowedBots = new Set([botId, ...targetBotIds].filter(Boolean) as string[]);
          if (validCarousels.some((c) => c.botId && !allowedBots.has(c.botId))) {
            return {
              success: false,
              error: "Um dos carrosséis escolhidos é de outro bot. Escolha só carrosséis do bot deste produto.",
            };
          }
        }
      } catch (carErr: any) {
        console.error("[updateProductAction] Erro ao validar carrosséis:", carErr);
        return { success: false, error: "Erro ao consultar carrosséis da loja." };
      }
    }
  }

  const shortDescription = (formData.get("shortDescription") as string) || null;
  const description = (formData.get("description") as string) || null;
  const discountStr = formData.get("discount") as string;
  const discount = discountStr ? parseFloat(discountStr) : 0;

  let compareAtPrice: string | null = null;
  if (discount > 0 && discount < 100) {
    const originalPrice = price / (1 - (discount / 100));
    compareAtPrice = originalPrice.toFixed(2);
  }

  const categoryId = (formData.get("categoryId") as string) || null;
  const status = (formData.get("status") as string) || "active";
  const duration = (formData.get("duration") as string) || "lifetime";
  const badge = (formData.get("badge") as string) || null;
  const rawCoverUrl = (formData.get("coverUrl") as string) || (formData.get("imageUrl") as string) || null;
  const rawBannerUrl = (formData.get("bannerUrl") as string) || null;

  let coverUrl: string | null = null;
  let bannerUrl: string | null = null;
  try {
    coverUrl = await processImageUrl(rawCoverUrl, store.id, seller.id, "products", "cover");
    bannerUrl = await processImageUrl(rawBannerUrl, store.id, seller.id, "products", "banner");
  } catch (imgErr: any) {
    console.error("[updateProductAction] Erro no processamento de imagens:", imgErr);
    return {
      success: false,
      error: imgErr?.message || "Falha no upload ou armazenamento da imagem do produto.",
    };
  }

  const showViews = formData.get("showViews") === "on" || formData.get("showViews") === "true" || formData.get("showViews") === "1";
  const viewsCountStr = formData.get("viewsCount") as string;
  const viewsCount = viewsCountStr ? parseInt(viewsCountStr, 10) : 0;
  const showFire = formData.get("showFire") === "on" || formData.get("showFire") === "true" || formData.get("showFire") === "1";
  const fireCountStr = formData.get("fireCount") as string;
  const fireCount = fireCountStr ? parseInt(fireCountStr, 10) : 0;

  let existing: any = null;
  try {
    existing = await db.query.products.findFirst({
      where: and(eq(products.id, productId), eq(products.storeId, store.id)),
    });

    await db.update(products).set({
      botId: botId || null,
      catalogScope,
      sharingMode,
      title,
      shortDescription,
      description,
      price: price.toString(),
      compareAtPrice,
      categoryId: categoryId || null,
      status,
      duration,
      badge,
      coverUrl,
      bannerUrl,
      deliveryType,
      deliveryValue,
      showViews,
      viewsCount: isNaN(viewsCount) ? 0 : viewsCount,
      showFire,
      fireCount: isNaN(fireCount) ? 0 : fireCount,
      updatedAt: new Date(),
    }).where(and(eq(products.id, productId), eq(products.storeId, store.id)));

    const { ProductVisibilityService } = await import("@/lib/products/catalog-resolver");
    await ProductVisibilityService.syncProductVisibility(db, {
      storeId: store.id,
      productId,
      botId,
      catalogScope,
      sharingMode,
      targetBotIds,
      deliveryType,
      deliveryValue,
    });
  } catch (updateErr: any) {
    console.error("[updateProductAction] Erro ao atualizar produto no banco:", updateErr);
    return { success: false, error: "Erro ao atualizar produto no banco de dados. Tente novamente." };
  }

  // Media Replacement Cleanup
  if (existing) {
    try {
      if (coverUrl && existing.coverUrl && coverUrl !== existing.coverUrl) {
        await MediaLifecycleService.handleImageReplacement({
          oldUrl: existing.coverUrl,
          newUrl: coverUrl,
          storeId: store.id,
          excludeEntityId: productId,
        });
      }
      if (bannerUrl && existing.bannerUrl && bannerUrl !== existing.bannerUrl) {
        await MediaLifecycleService.handleImageReplacement({
          oldUrl: existing.bannerUrl,
          newUrl: bannerUrl,
          storeId: store.id,
          excludeEntityId: productId,
        });
      }
    } catch (mediaErr) {
      console.warn("[updateProductAction] Erro não crítico no ciclo de vida de mídia:", mediaErr);
    }
  }

  // Handle Carousel associations sync
  if (hasCarouselSelection) {
    try {
      // Retrieve all custom carousels of this store
      const storeCustomCarousels = await db.query.productCarousels.findMany({
        where: and(
          eq(productCarousels.storeId, store.id),
          eq(productCarousels.isRanking, false)
        ),
        columns: { id: true },
      });
      let customCarouselIds = storeCustomCarousels.map((c) => c.id);
      // Formulário que mostra só alguns carrosséis (ex.: aba de um bot): não mexe nos dos outros bots
      const rawScope = formData.get("carouselScopeIds");
      if (typeof rawScope === "string" && rawScope) {
        try {
          const scope = JSON.parse(rawScope);
          if (Array.isArray(scope)) {
            const scoped = new Set(scope.map(String));
            customCarouselIds = customCarouselIds.filter((id) => scoped.has(id));
          }
        } catch {}
      }

      // Posições atuais do produto (quem já estava no carrossel mantém o lugar)
      let previousRows: { carouselId: string; position: number }[] = [];
      if (customCarouselIds.length > 0) {
        try {
          previousRows = (await db.query.carouselProducts.findMany({
            where: and(eq(carouselProducts.productId, productId), inArray(carouselProducts.carouselId, customCarouselIds)),
            columns: { carouselId: true, position: true },
          })) || [];
        } catch {
          previousRows = [];
        }
      }
      const previousPosition = new Map(previousRows.map((r) => [r.carouselId, r.position]));

      // Delete existing custom carousel associations for this product (Top 15 ranking is strictly preserved!)
      if (customCarouselIds.length > 0) {
        await db.delete(carouselProducts).where(
          and(
            eq(carouselProducts.productId, productId),
            inArray(carouselProducts.carouselId, customCarouselIds)
          )
        );
      }

      // Insert new custom carousel associations
      if (selectedCarouselIds.length > 0) {
        // Carrossel em que o produto acabou de entrar: vai para o início (primeiro da esquerda)
        const firstPositions = await carouselFirstPositions(db, selectedCarouselIds);
        const recordsToInsert = selectedCarouselIds.map((cId) => ({
          carouselId: cId,
          productId,
          position: previousPosition.has(cId) ? previousPosition.get(cId)! : (firstPositions.get(cId) ?? 1) - 1,
        }));
        await db.insert(carouselProducts).values(recordsToInsert);
      }
    } catch (carouselErr: any) {
      console.error("[updateProductAction] Erro ao sincronizar carrosséis:", carouselErr);
    }
  }

  try {
    revalidatePath("/seller/products");
    revalidatePath("/seller/carousels");
    revalidatePath("/miniapp/[slug]", "layout");
  } catch (revalErr) {
    console.warn("[updateProductAction] Revalidation notice:", revalErr);
  }

  return { success: true };
}

/** Alguém comprou, tem acesso ou gerou Pix deste produto (sozinho ou dentro de um combo)? */
async function productHasSales(productId: string): Promise<boolean> {
  const { rows } = await import("@/lib/integrations/db-util");
  const [r] = await rows(sql`SELECT (
    EXISTS (SELECT 1 FROM order_items WHERE product_id = ${productId})
    OR EXISTS (SELECT 1 FROM accesses WHERE product_id = ${productId})
    OR EXISTS (SELECT 1 FROM order_items WHERE combo_snapshot IS NOT NULL AND combo_snapshot::text LIKE ${`%${productId}%`})
  ) AS sold`);
  return r?.sold === true;
}

export async function deleteProductAction(productId: string) {
  await requireSeller();
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("Store not found");
  }

  const existing = await db.query.products.findFirst({
    where: and(eq(products.id, productId), eq(products.storeId, store.id)),
  });

  // Produto que já foi vendido (ou tem Pix em aberto): não apaga a linha, porque o banco apagaria junto o acesso
  // de quem pagou. Ele some do painel, da loja, dos carrosséis e dos combos, e os compradores continuam acessando.
  if (existing && (await productHasSales(productId))) {
    await db.transaction(async (tx) => {
      await tx.update(products).set({
        status: DELETED,
        slug: `${existing.slug}-excluido-${productId.slice(0, 8)}`, // libera o endereço para um produto novo com o mesmo nome
        updatedAt: new Date(),
      }).where(and(eq(products.id, productId), eq(products.storeId, store.id)));
      await tx.delete(carouselProducts).where(eq(carouselProducts.productId, productId));
      await tx.delete(comboProducts).where(eq(comboProducts.productId, productId));
      await tx.delete(cartItems).where(eq(cartItems.productId, productId));
    });
  } else if (existing) {
    await db.delete(products).where(and(eq(products.id, productId), eq(products.storeId, store.id)));

    // Cleanup images from Bunny Storage safely
    if (existing.coverUrl) {
      await MediaLifecycleService.deleteMediaFile(existing.coverUrl, store.id, productId);
    }
    if (existing.bannerUrl) {
      await MediaLifecycleService.deleteMediaFile(existing.bannerUrl, store.id, productId);
    }
  }

  revalidatePath("/seller/products");
  revalidatePath("/seller/carousels");
  return { success: true };
}

export async function testTelegramChatAccessAction(botId: string, telegramChatId: string) {
  await requireSeller();
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("Store not found");
  }

  const { telegramBots } = await import("@/db/schema");
  const { decrypt } = await import("@/lib/encryption");
  const { TelegramDeliveryService } = await import("@/lib/delivery/telegram-delivery-service");

  let bot = null;
  if (botId) {
    bot = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id))
    });
    if (!bot) {
      return {
        success: false,
        error: "O bot selecionado não foi encontrado ou não pertence a esta loja."
      };
    }
  } else {
    bot = await db.query.telegramBots.findFirst({
      where: eq(telegramBots.storeId, store.id)
    });
  }

  if (!bot) {
    return {
      success: false,
      error: "Nenhum bot do Telegram está conectado a esta loja."
    };
  }

  const botToken = decrypt(bot.tokenEncrypted);
  const result = await TelegramDeliveryService.validateBotAndChatPermission(botToken, telegramChatId);
  return result;
}

export async function getStoreBotsAction() {
  await requireSeller();
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("Store not found");
  }

  const { telegramBots } = await import("@/db/schema");
  const bots = await db.query.telegramBots.findMany({
    where: eq(telegramBots.storeId, store.id),
    orderBy: (bots, { desc }) => [desc(bots.createdAt)],
  });

  return bots.map(b => ({
    id: b.id,
    botId: b.botId,
    username: b.username,
    displayName: b.displayName || `@${b.username}`,
    photoUrl: b.photoUrl,
  }));
}

export async function getBotChatsAction(botId?: string | null) {
  await requireSeller();
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("Store not found");
  }

  const { telegramBots } = await import("@/db/schema");
  const { getBotChats } = await import("@/lib/telegram/chat-sync");

  let targetBot = null;
  if (botId) {
    targetBot = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id))
    });
    if (!targetBot) {
      return [];
    }
  } else {
    targetBot = await db.query.telegramBots.findFirst({
      where: eq(telegramBots.storeId, store.id)
    });
  }

  if (!targetBot) {
    return [];
  }

  const chats = await getBotChats(store.id, targetBot.id);
  return chats;
}

export async function syncBotChatsAction(botId?: string | null) {
  await requireSeller();
  const store = await getCurrentStore();

  if (!store) {
    throw new Error("Store not found");
  }

  const { telegramBots } = await import("@/db/schema");
  const { syncBotChats } = await import("@/lib/telegram/chat-sync");

  let targetBot = null;
  if (botId) {
    targetBot = await db.query.telegramBots.findFirst({
      where: and(eq(telegramBots.id, botId), eq(telegramBots.storeId, store.id))
    });
    if (!targetBot) {
      throw new Error("O bot selecionado não foi encontrado ou não pertence a esta loja.");
    }
  } else {
    targetBot = await db.query.telegramBots.findFirst({
      where: eq(telegramBots.storeId, store.id)
    });
  }

  if (!targetBot) {
    throw new Error("Nenhum bot do Telegram encontrado para esta loja.");
  }

  const chats = await syncBotChats(store.id, targetBot.id);
  return chats;
}

export async function getProductVisibilitiesAction(productId: string) {
  const seller = await requireSeller();
  if (!ProductManualDeepLinkService.isAuthorized(seller?.role, seller)) {
    return { success: false, error: "Acesso restrito ao proprietário." };
  }
  const store = await getCurrentStore();
  if (!store) {
    return { success: false, error: "Loja não encontrada." };
  }

  const { productBotVisibility } = await import("@/db/schema");
  const visibilities = await db.query.productBotVisibility.findMany({
    where: and(
      eq(productBotVisibility.storeId, store.id),
      eq(productBotVisibility.productId, productId)
    ),
  });

  return {
    success: true,
    visibilities: visibilities.map((v) => ({
      botId: v.botId,
      isOwner: v.isOwner,
      canDeliver: v.canDeliver,
    })),
  };
}

/**
 * Temporadas dos episódios.
 * Na edição também grava a ordem da lista. Sem a migração 0043, só a ordem é salva.
 */
async function saveVideoSeasonsFromForm(
  formData: FormData,
  storeId: string,
  productId: string,
  seller: { id?: string; email?: string | null },
  orderedIds: string[] | null
) {
  const raw = formData.get("videoSeasons");
  if (typeof raw !== "string" || !raw) return;
  const { videoFoldersAllowed } = await import("@/lib/videos/folders-access");
  if (!videoFoldersAllowed(seller)) return;
  let map: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) map = parsed;
  } catch {
    return;
  }
  if (orderedIds?.length) {
    // A lista da tela é a lista do produto: quem foi removido sai (só o vínculo; o vídeo fica na biblioteca)
    const keep = new Set(orderedIds.map(String));
    const current = await ProductVideoService.listProductVideos(storeId, productId);
    for (const v of current) if (!keep.has(v.id)) await ProductVideoService.removeVideoAssignment(storeId, productId, v.id);
    await ProductVideoService.reorderProductVideos(storeId, productId, orderedIds.map(String));
  }
  const { saveProductSeasons } = await import("@/lib/videos/folder-service");
  await saveProductSeasons(storeId, productId, map);
}

/**
 * Copiar vários produtos para outros bots de uma vez (o mesmo que marcar o bot em "Editar" de cada um).
 * O produto continua um só: passa a aparecer também nos bots escolhidos. "Bot geral" já está em todos.
 */
export async function addProductsToBotsAction(
  productIds: string[],
  botIds: string[]
): Promise<{ success: boolean; updated?: number; skipped?: number; error?: string }> {
  const seller = await requireSeller();
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };

  const pIds = Array.from(new Set((productIds || []).map(String).filter(Boolean))).slice(0, 500);
  const bIds = Array.from(new Set((botIds || []).map(String).filter(Boolean)));
  if (!pIds.length) return { success: false, error: "Selecione pelo menos um produto." };
  if (!bIds.length) return { success: false, error: "Selecione pelo menos um bot." };

  const validBots = await db.query.telegramBots.findMany({
    where: and(eq(telegramBots.storeId, store.id), inArray(telegramBots.id, bIds)),
    columns: { id: true },
  });
  if (validBots.length !== bIds.length) return { success: false, error: "Algum bot escolhido não é desta loja." };

  const list = await db.query.products.findMany({
    where: and(eq(products.storeId, store.id), inArray(products.id, pIds)),
  });
  const current = await db.query.productBotVisibility.findMany({
    where: and(eq(productBotVisibility.storeId, store.id), inArray(productBotVisibility.productId, pIds)),
    columns: { productId: true, botId: true },
  });
  const byProduct = new Map<string, string[]>();
  for (const v of current) byProduct.set(v.productId, [...(byProduct.get(v.productId) || []), v.botId]);

  const { ProductVisibilityService } = await import("@/lib/products/catalog-resolver");
  let updated = 0;
  let skipped = 0;
  for (const p of list) {
    // "Bot geral" já aparece em todos os bots
    if (p.catalogScope === "BOT_GENERAL") {
      skipped++;
      continue;
    }
    const before = byProduct.get(p.id) || (p.botId ? [p.botId] : []);
    const targets = Array.from(new Set([...before, ...bIds]));
    if (targets.length === before.length && before.every((b) => targets.includes(b))) {
      skipped++;
      continue;
    }
    const ownerBot = p.botId && targets.includes(p.botId) ? p.botId : targets[0];
    const sharingMode = targets.length === 1 && targets[0] === ownerBot ? "EXCLUSIVE" : "CUSTOM";
    try {
      await db
        .update(products)
        .set({ botId: ownerBot, catalogScope: "BOT_SPECIFIC", sharingMode, updatedAt: new Date() })
        .where(and(eq(products.id, p.id), eq(products.storeId, store.id)));
      await ProductVisibilityService.syncProductVisibility(db, {
        storeId: store.id,
        productId: p.id,
        botId: ownerBot,
        catalogScope: "BOT_SPECIFIC",
        sharingMode,
        targetBotIds: targets,
        deliveryType: p.deliveryType ?? undefined,
        deliveryValue: p.deliveryValue ?? undefined,
      });
      updated++;
    } catch (err) {
      console.error("[addProductsToBotsAction] Falha no produto", p.id, (err as Error)?.message);
    }
  }

  revalidatePath("/seller/products");
  revalidatePath("/seller/bots", "layout");
  revalidatePath("/miniapp/[slug]", "layout");
  return { success: true, updated, skipped };
}

/** Todos os produtos da loja (dos bots) para a janela "Copiar para bots", inclusive dentro da aba de um bot. */
export async function listProductsForBotCopyAction(): Promise<{
  success: boolean;
  products?: { id: string; title: string; coverUrl: string | null; price: string; catalogScope: string | null; botId: string | null; botVisibilities: { botId: string }[] }[];
  error?: string;
}> {
  const seller = await requireSeller();
  const store = await getCurrentStore();
  if (!store) return { success: false, error: "Loja não encontrada." };
  const { notWebProduct } = await import("@/lib/webstore/scope");
  const list = await db.query.products.findMany({
    where: and(eq(products.storeId, store.id), notWebProduct()),
    columns: { id: true, title: true, coverUrl: true, price: true, catalogScope: true, botId: true },
    with: { botVisibilities: { columns: { botId: true } } },
    orderBy: (p, { desc }) => [desc(p.createdAt)],
  });
  return {
    success: true,
    products: list.map((p: any) => ({
      id: p.id,
      title: p.title,
      coverUrl: p.coverUrl ?? null,
      price: String(p.price),
      catalogScope: p.catalogScope ?? null,
      botId: p.botId ?? null,
      botVisibilities: p.botVisibilities || [],
    })),
  };
}
