import { 
  pgTable,
  primaryKey,
  text, 
  timestamp, 
  uuid, 
  boolean, 
  integer, 
  bigint,
  jsonb, 
  unique, 
  decimal,
  index,
  uniqueIndex,
  check,
  foreignKey
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// Enum-like options or just text for simplicity (using text to avoid custom ENUM types complexity across environments if not strictly needed)

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  password: text('password').notNull().default(''),
  role: text('role').notNull().default('seller'), // 'admin' | 'seller'
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const themes = pgTable('themes', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  previewImageUrl: text('preview_image_url'),
  config: jsonb('config').notNull().default({}),
  isActive: boolean('is_active').default(true).notNull(),
  isDefault: boolean('is_default').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const stores = pgTable('stores', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  logoUrl: text('logo_url'),
  description: text('description'),
  status: text('status').notNull().default('active'), // 'active' | 'inactive' | 'suspended'
  themeId: uuid('theme_id').references(() => themes.id, { onDelete: 'set null' }),
  welcomeMessage: text('welcome_message'),
  welcomeBanners: jsonb('welcome_banners').default([]),
  bannerInterval: integer('banner_interval').default(5).notNull(),
  categoryDisplayStyle: text('category_display_style').notNull().default('IMAGE'), // 'IMAGE' | 'ICON'
  supportType: text('support_type').default('telegram'),
  supportValue: text('support_value'),
  floatingNotificationsEnabled: boolean('floating_notifications_enabled').default(true).notNull(),
  floatingNotificationsPages: jsonb('floating_notifications_pages').default(['home', 'product', 'category', 'search']),
  floatingNotificationsDisplayDuration: integer('floating_notifications_display_duration').default(5).notNull(),
  floatingNotificationsIntervalMin: integer('floating_notifications_interval_min').default(15).notNull(),
  floatingNotificationsIntervalMax: integer('floating_notifications_interval_max').default(30).notNull(),
  telegramNotificationId: text('telegram_notification_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telegramBots = pgTable('telegram_bots', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: text('bot_id').notNull().unique(), // The numeric bot ID from Telegram
  username: text('username').notNull(),
  displayName: text('display_name'),
  photoUrl: text('photo_url'), // Bot profile photo fetched from Telegram
  tokenEncrypted: text('token_encrypted').notNull(),
  secretToken: text('secret_token'),
  buttonText: text('button_text').default('Abrir App'),
  salesMode: text('sales_mode').notNull().default('MINI_APP'), // 'PADRAO' | 'MINI_APP'
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  botIdStoreUnique: unique('telegram_bots_id_store_id_unique').on(t.id, t.storeId),
}));

export const telegramBotChats = pgTable('telegram_bot_chats', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  telegramChatId: text('telegram_chat_id').notNull(),
  title: text('title').notNull(),
  type: text('type').notNull(), // 'group' | 'supergroup' | 'channel'
  username: text('username'),
  photoUrl: text('photo_url'),
  botStatus: text('bot_status').notNull().default('administrator'), // 'administrator' | 'member' | 'left' | 'kicked'
  canInviteUsers: boolean('can_invite_users').default(false).notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  lastSyncedAt: timestamp('last_synced_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  botChatUnique: unique().on(t.botId, t.telegramChatId),
  storeBotIdx: index('telegram_bot_chats_store_bot_idx').on(t.storeId, t.botId),
  storeActiveIdx: index('telegram_bot_chats_store_active_idx').on(t.storeId, t.isActive),
}));

export const botSaleNotificationRecipients = pgTable('bot_sale_notification_recipients', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  telegramChatId: text('telegram_chat_id').notNull(),
  displayName: text('display_name'),
  status: text('status').notNull().default('active'), // 'active' | 'blocked' | 'disconnected'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  botChatUnique: unique().on(t.botId, t.telegramChatId),
  botStatusIdx: index('bot_sale_recipients_bot_idx').on(t.botId, t.status),
  storeIdx: index('bot_sale_recipients_store_idx').on(t.storeId),
}));

export const botSaleNotificationTokens = pgTable('bot_sale_notification_tokens', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  tokenHashIdx: index('bot_sale_tokens_hash_idx').on(t.tokenHash),
  botIdx: index('bot_sale_tokens_bot_idx').on(t.botId),
}));

export const orderBotNotificationDeliveries = pgTable('order_bot_notification_deliveries', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  recipientId: uuid('recipient_id').references(() => botSaleNotificationRecipients.id, { onDelete: 'cascade' }),
  telegramChatId: text('telegram_chat_id').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'claiming' | 'delivered' | 'failed'
  sentAt: timestamp('sent_at'),
  attempts: integer('attempts').notNull().default(0),
  claimToken: text('claim_token'),
  claimedAt: timestamp('claimed_at'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  orderBotRecipientUnique: unique().on(t.orderId, t.botId, t.recipientId),
  orderStatusIdx: index('order_bot_deliveries_order_status_idx').on(t.orderId, t.status),
  claimTokenIdx: index('order_bot_deliveries_claim_token_idx').on(t.claimToken),
}));

export const categories = pgTable('categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  imageUrl: text('image_url'),
  iconName: text('icon_name'),
  position: integer('position').notNull().default(0),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeSlugUnique: unique().on(t.storeId, t.slug),
  storeStatusIdx: index('categories_store_status_idx').on(t.storeId, t.status)
}));

export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  shortDescription: text('short_description'),
  coverUrl: text('cover_url'),
  bannerUrl: text('banner_url'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  compareAtPrice: decimal('compare_at_price', { precision: 10, scale: 2 }),
  duration: text('duration').default('lifetime'), // 'daily', 'weekly', 'monthly', 'quarterly', 'semiannual', 'annual', 'lifetime'
  badge: text('badge'), // 'novo' | 'dublado' | 'legendado' | 'br' | 'em_alta' | 'lancamento' | '1_temporada' | null
  status: text('status').notNull().default('active'), // 'active' | 'draft' | 'archived'
  position: integer('position').notNull().default(0),
  deliveryType: text('delivery_type').default('telegram'), // 'telegram' | 'external'
  deliveryValue: text('delivery_value'),
  catalogScope: text('catalog_scope').notNull().default('STORE_GENERAL'), // 'STORE_GENERAL' | 'BOT_GENERAL' | 'BOT_SPECIFIC'
  sharingMode: text('sharing_mode').notNull().default('EXCLUSIVE'), // 'EXCLUSIVE' | 'ALL_EXISTING' | 'CUSTOM'
  showViews: boolean('show_views').default(false),
  viewsCount: integer('views_count').default(0),
  showFire: boolean('show_fire').default(false),
  fireCount: integer('fire_count').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeSlugUnique: unique().on(t.storeId, t.slug),
  storeStatusIdx: index('products_store_status_idx').on(t.storeId, t.status),
  storeCategoryIdx: index('products_store_category_idx').on(t.storeId, t.categoryId),
  productIdStoreUnique: unique('products_id_store_id_unique').on(t.id, t.storeId),
}));

export const combos = pgTable('combos', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  description: text('description'),
  coverUrl: text('cover_url'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  type: text('type').notNull().default('curated'), // 'curated' | 'progressive'
  eligibilityMode: text('eligibility_mode').notNull().default('all_products'), // 'all_products' | 'specific_products'
  status: text('status').notNull().default('active'), // 'active' | 'inactive' | 'archived'
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeSlugUnique: unique().on(t.storeId, t.slug),
  storeStatusIdx: index('combos_store_status_idx').on(t.storeId, t.status),
  storeIdx: index('combos_store_idx').on(t.storeId),
}));

export const comboProducts = pgTable('combo_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  comboId: uuid('combo_id').notNull().references(() => combos.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  comboProductUnique: unique('combo_products_combo_product_unique').on(t.comboId, t.productId),
  comboIdx: index('combo_products_combo_idx').on(t.comboId),
  productIdx: index('combo_products_product_idx').on(t.productId),
}));

export const productBotVisibility = pgTable('product_bot_visibility', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  isOwner: boolean('is_owner').notNull().default(false),
  canDeliver: boolean('can_deliver').notNull().default(true),
  deliveryBlockReason: text('delivery_block_reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  productBotUnique: unique().on(t.productId, t.botId),
  productStoreFk: foreignKey({
    name: 'product_bot_visibility_product_store_fk',
    columns: [t.productId, t.storeId],
    foreignColumns: [products.id, products.storeId],
  }).onDelete('cascade'),
  botStoreFk: foreignKey({
    name: 'product_bot_visibility_bot_store_fk',
    columns: [t.botId, t.storeId],
    foreignColumns: [telegramBots.id, telegramBots.storeId],
  }).onDelete('cascade'),
  botProductIdx: index('product_bot_visibility_bot_product_idx').on(t.botId, t.productId),
  storeBotIdx: index('product_bot_visibility_store_bot_idx').on(t.storeId, t.botId),
  productIdx: index('product_bot_visibility_product_idx').on(t.productId),
}));

export const comboTiers = pgTable('combo_tiers', {
  id: uuid('id').primaryKey().defaultRandom(),
  comboId: uuid('combo_id').notNull().references(() => combos.id, { onDelete: 'cascade' }),
  minQuantity: integer('min_quantity').notNull(),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  comboQuantityUnique: uniqueIndex('combo_tiers_combo_quantity_uidx').on(t.comboId, t.minQuantity),
  comboIdx: index('combo_tiers_combo_idx').on(t.comboId),
  minQuantityCheck: check('combo_tiers_min_quantity_check', sql`"min_quantity" >= 2`),
  priceCheck: check('combo_tiers_price_check', sql`"price" > 0`),
}));

export const telegramCustomers = pgTable('telegram_customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  telegramUserId: text('telegram_user_id').notNull(),
  username: text('username'),
  firstName: text('first_name'),
  lastName: text('last_name'),
  photoUrl: text('photo_url'),
  languageCode: text('language_code'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeUserUnique: unique().on(t.storeId, t.telegramUserId),
  storeIdIdx: index('telegram_customers_store_id_idx').on(t.storeId)
}));

export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('pending'), // 'pending' | 'paid' | 'cancelled' | 'fulfilled'
  subtotal: decimal('subtotal', { precision: 10, scale: 2 }).notNull(),
  discount: decimal('discount', { precision: 10, scale: 2 }).notNull().default('0'),
  total: decimal('total', { precision: 10, scale: 2 }).notNull(),
  currency: text('currency').notNull().default('BRL'),
  paymentId: text('payment_id'),
  preferenceId: text('preference_id'),
  paymentMethod: text('payment_method'),
  pixQrCode: text('pix_qr_code'),
  pixQrCodeBase64: text('pix_qr_code_base64'),
  pixExpiresAt: timestamp('pix_expires_at'),
  platformFee: decimal('platform_fee', { precision: 10, scale: 2 }).default('0'),
  netAmount: decimal('net_amount', { precision: 10, scale: 2 }).default('0'),
  couponCode: text('coupon_code'),
  paidAt: timestamp('paid_at'),
  sellerNotificationSentAt: timestamp('seller_notification_sent_at'),
  sellerNotificationClaimedAt: timestamp('seller_notification_claimed_at'),
  sellerNotificationClaimToken: text('seller_notification_claim_token'),
  sessionId: text('session_id'),
  originBotId: uuid('origin_bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  ownerBotId: uuid('owner_bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  deliveryMode: text('delivery_mode').notNull().default('LINK'), // 'LINK' | 'BOT_PERMISSION'
  splitStatus: text('split_status').default('PENDING'), // 'PENDING' | 'REQUESTED' | 'GATEWAY_ACCEPTED' | 'PROCESSED' | 'SETTLED' | 'FAILED' | 'SKIPPED' | 'CONFIRMED'
  splitAmountCents: integer('split_amount_cents').default(50),
  splitConfirmedAt: timestamp('split_confirmed_at'),
  splitError: text('split_error'),
  splitDetails: jsonb('split_details'),
  progressiveComboId: uuid('progressive_combo_id').references(() => combos.id, { onDelete: 'set null' }),
  progressiveComboDiscount: decimal('progressive_combo_discount', { precision: 10, scale: 2 }).default('0'),
  progressiveComboSnapshot: jsonb('progressive_combo_snapshot'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeStatusCreatedIdx: index('orders_store_status_created_idx').on(t.storeId, t.status, t.createdAt),
  customerIdx: index('orders_customer_idx').on(t.customerId),
  sessionIdx: index('orders_session_idx').on(t.sessionId),
  progressiveComboIdx: index('orders_progressive_combo_idx').on(t.progressiveComboId),
}));

export const orderItems = pgTable('order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
  comboId: uuid('combo_id').references(() => combos.id, { onDelete: 'restrict' }),
  comboSnapshot: jsonb('combo_snapshot'),
  quantity: integer('quantity').notNull(),
  unitPrice: decimal('unit_price', { precision: 10, scale: 2 }).notNull(),
  total: decimal('total', { precision: 10, scale: 2 }).notNull(),
}, (t) => ({
  orderIdx: index('order_items_order_idx').on(t.orderId),
  productIdx: index('order_items_product_idx').on(t.productId),
  comboIdx: index('order_items_combo_idx').on(t.comboId),
  itemTypeCheck: check('order_items_item_type_check', sql`("product_id" IS NOT NULL AND "combo_id" IS NULL) OR ("product_id" IS NULL AND "combo_id" IS NOT NULL)`),
}));

export const carts = pgTable('carts', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  /** Bot do carrinho (cada bot da loja tem o seu); vazio = carrinho antigo, de antes da separação */
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeCustomerUnique: uniqueIndex('carts_store_customer_bot_uidx').on(t.storeId, t.customerId, t.botId),
  storeCustomerIdx: index('carts_store_customer_idx').on(t.storeId, t.customerId),
}));

export const cartItems = pgTable('cart_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  cartId: uuid('cart_id').notNull().references(() => carts.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
  comboId: uuid('combo_id').references(() => combos.id, { onDelete: 'cascade' }),
  quantity: integer('quantity').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  cartIdx: index('cart_items_cart_idx').on(t.cartId),
  productIdx: index('cart_items_product_idx').on(t.productId),
  comboIdx: index('cart_items_combo_idx').on(t.comboId),
  cartProductUidx: uniqueIndex('cart_items_cart_product_uidx').on(t.cartId, t.productId).where(sql`"product_id" IS NOT NULL`),
  cartComboUidx: uniqueIndex('cart_items_cart_combo_uidx').on(t.cartId, t.comboId).where(sql`"combo_id" IS NOT NULL`),
  itemTypeCheck: check('cart_items_item_type_check', sql`("product_id" IS NOT NULL AND "combo_id" IS NULL) OR ("product_id" IS NULL AND "combo_id" IS NOT NULL)`),
}));

export const accesses = pgTable('accesses', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  deliveryType: text('delivery_type').default('telegram'), // 'telegram' | 'external'
  telegramChatId: text('telegram_chat_id'),
  inviteLink: text('invite_link'),
  inviteExpiresAt: timestamp('invite_expires_at'),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'ACTIVE' | 'REVOKED' | 'EXPIRED' | 'FAILED'
  deliveryStatus: text('delivery_status').notNull().default('PENDING'), // 'PENDING' | 'DELIVERED' | 'FAILED' | 'EXPIRED'
  deliveryError: text('delivery_error'),
  grantedAt: timestamp('granted_at'),
  expiresAt: timestamp('expires_at'),
  expiredAt: timestamp('expired_at'),
  confirmationSentAt: timestamp('confirmation_sent_at'),
  revocationStatus: text('revocation_status'), // 'PENDING' | 'SUCCESS' | 'FAILED' | 'SKIPPED_NOT_MEMBER'
  revocationError: text('revocation_error'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  accessOrderUnique: uniqueIndex('accesses_store_customer_product_order_uidx').on(t.storeId, t.customerId, t.productId, t.orderId).where(sql`"order_id" IS NOT NULL`),
  storeCustomerStatusIdx: index('accesses_store_customer_status_idx').on(t.storeId, t.customerId, t.status)
}));

export const banners = pgTable('banners', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  imageUrl: text('image_url').notNull(),
  linkType: text('link_type'), // 'product' | 'category' | 'external'
  linkValue: text('link_value'),
  position: integer('position').notNull().default(0),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeStatusIdx: index('banners_store_status_idx').on(t.storeId, t.status)
}));

export const productCarousels = pgTable('product_carousels', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  status: text('status').notNull().default('active'),
  isRanking: boolean('is_ranking').default(false).notNull(),
  indicatorType: text('indicator_type').notNull().default('BAR'),
  iconName: text('icon_name'),
  iconColor: text('icon_color'),
  // Tema XDs (migration 0038): 'small' | 'large' | 'featured' | 'collection'; null = 'small'
  displayStyle: text('display_style'),
  autoplaySeconds: integer('autoplay_seconds'),
  coverImageUrl: text('cover_image_url'),
  subtitle: text('subtitle'),
  badgeColor: text('badge_color'),
  // Carrossel de um bot só (migration 0039). null = todos os bots da loja
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeStatusIdx: index('product_carousels_store_status_idx').on(t.storeId, t.status)
}));

export const carouselProducts = pgTable('carousel_products', {
  id: uuid('id').primaryKey().defaultRandom(),
  carouselId: uuid('carousel_id').notNull().references(() => productCarousels.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  carouselProductUnique: unique().on(t.carouselId, t.productId)
}));

export const coupons = pgTable('coupons', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  code: text('code').notNull(),
  discountType: text('discount_type').notNull().default('percentage'), // 'percentage' | 'fixed'
  discountValue: decimal('discount_value', { precision: 10, scale: 2 }).notNull(),
  minOrderValue: decimal('min_order_value', { precision: 10, scale: 2 }).default('0'),
  maxUses: integer('max_uses'),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  status: text('status').notNull().default('active'), // 'active' | 'inactive'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeCodeUnique: unique().on(t.storeId, t.code)
}));

export const storeFloatingNotifications = pgTable('store_floating_notifications', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
  text: text('text').notNull(),
  icon: text('icon').default('🔥').notNull(),
  enabled: boolean('enabled').default(true).notNull(),
  position: integer('position').default(0).notNull(),
  countMin: integer('count_min').default(5),
  countMax: integer('count_max').default(18),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeIdIdx: index('store_floating_notifications_store_id_idx').on(t.storeId),
  storeEnabledIdx: index('store_floating_notifications_store_enabled_idx').on(t.storeId, t.enabled),
  storeProductIdx: index('store_floating_notifications_store_product_idx').on(t.storeId, t.productId),
}));


// Relations
export const usersRelations = relations(users, ({ many, one }) => ({
  stores: many(stores),
  commissionSettings: one(sellerCommissionSettings),
  commissionAuditLogs: many(sellerCommissionAuditLogs),
}));

export const themesRelations = relations(themes, ({ many }) => ({
  stores: many(stores),
}));

export const storesRelations = relations(stores, ({ one, many }) => ({
  owner: one(users, {
    fields: [stores.ownerId],
    references: [users.id],
  }),
  theme: one(themes, {
    fields: [stores.themeId],
    references: [themes.id],
  }),
  bots: many(telegramBots),
  categories: many(categories),
  products: many(products),
  customers: many(telegramCustomers),
  orders: many(orders),
  accesses: many(accesses),
  banners: many(banners),
  coupons: many(coupons),
  floatingNotifications: many(storeFloatingNotifications),
  clips: many(clips),
  botChats: many(telegramBotChats),
  productVideos: many(productVideos),
  videoProgresses: many(videoProgress),
  botStartEvents: many(botStartEvents),
  sessions: many(storeSessions),
  carts: many(carts),
  combos: many(combos),
  botSaleNotificationRecipients: many(botSaleNotificationRecipients),
  telegramMessages: many(telegramMessages),
}));

export const couponsRelations = relations(coupons, ({ one }) => ({
  store: one(stores, {
    fields: [coupons.storeId],
    references: [stores.id],
  }),
}));

export const storeFloatingNotificationsRelations = relations(storeFloatingNotifications, ({ one }) => ({
  store: one(stores, {
    fields: [storeFloatingNotifications.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [storeFloatingNotifications.productId],
    references: [products.id],
  }),
}));

export const telegramBotsRelations = relations(telegramBots, ({ one, many }) => ({
  store: one(stores, {
    fields: [telegramBots.storeId],
    references: [stores.id],
  }),
  chats: many(telegramBotChats),
  notificationRecipients: many(botSaleNotificationRecipients),
  notificationTokens: many(botSaleNotificationTokens),
  notificationDeliveries: many(orderBotNotificationDeliveries),
  messages: many(telegramMessages),
  webhookUpdates: many(telegramWebhookUpdates),
  productVisibilities: many(productBotVisibility),
  originOrders: many(orders, { relationName: 'orderOriginBot' }),
  ownerOrders: many(orders, { relationName: 'orderOwnerBot' }),
}));

export const botSaleNotificationRecipientsRelations = relations(botSaleNotificationRecipients, ({ one, many }) => ({
  store: one(stores, {
    fields: [botSaleNotificationRecipients.storeId],
    references: [stores.id],
  }),
  bot: one(telegramBots, {
    fields: [botSaleNotificationRecipients.botId],
    references: [telegramBots.id],
  }),
  deliveries: many(orderBotNotificationDeliveries),
}));

export const botSaleNotificationTokensRelations = relations(botSaleNotificationTokens, ({ one }) => ({
  store: one(stores, {
    fields: [botSaleNotificationTokens.storeId],
    references: [stores.id],
  }),
  bot: one(telegramBots, {
    fields: [botSaleNotificationTokens.botId],
    references: [telegramBots.id],
  }),
}));

export const orderBotNotificationDeliveriesRelations = relations(orderBotNotificationDeliveries, ({ one }) => ({
  order: one(orders, {
    fields: [orderBotNotificationDeliveries.orderId],
    references: [orders.id],
  }),
  bot: one(telegramBots, {
    fields: [orderBotNotificationDeliveries.botId],
    references: [telegramBots.id],
  }),
  recipient: one(botSaleNotificationRecipients, {
    fields: [orderBotNotificationDeliveries.recipientId],
    references: [botSaleNotificationRecipients.id],
  }),
}));

export const telegramBotChatsRelations = relations(telegramBotChats, ({ one }) => ({
  store: one(stores, {
    fields: [telegramBotChats.storeId],
    references: [stores.id],
  }),
  bot: one(telegramBots, {
    fields: [telegramBotChats.botId],
    references: [telegramBots.id],
  }),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  store: one(stores, {
    fields: [categories.storeId],
    references: [stores.id],
  }),
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  store: one(stores, {
    fields: [products.storeId],
    references: [stores.id],
  }),
  telegramBot: one(telegramBots, {
    fields: [products.botId],
    references: [telegramBots.id],
  }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  orderItems: many(orderItems),
  accesses: many(accesses),
  productVideos: many(productVideos),
  cartItems: many(cartItems),
  comboProducts: many(comboProducts),
  botVisibilities: many(productBotVisibility),
}));

export const telegramCustomersRelations = relations(telegramCustomers, ({ one, many }) => ({
  store: one(stores, {
    fields: [telegramCustomers.storeId],
    references: [stores.id],
  }),
  orders: many(orders),
  accesses: many(accesses),
  videoProgresses: many(videoProgress),
  carts: many(carts),
  messages: many(telegramMessages),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  store: one(stores, {
    fields: [orders.storeId],
    references: [stores.id],
  }),
  customer: one(telegramCustomers, {
    fields: [orders.customerId],
    references: [telegramCustomers.id],
  }),
  items: many(orderItems),
  accesses: many(accesses),
  session: one(storeSessions, {
    fields: [orders.sessionId],
    references: [storeSessions.id],
  }),
  originBot: one(telegramBots, {
    fields: [orders.originBotId],
    references: [telegramBots.id],
    relationName: 'orderOriginBot',
  }),
  ownerBot: one(telegramBots, {
    fields: [orders.ownerBotId],
    references: [telegramBots.id],
    relationName: 'orderOwnerBot',
  }),
  progressiveCombo: one(combos, {
    fields: [orders.progressiveComboId],
    references: [combos.id],
  }),
  botNotificationDeliveries: many(orderBotNotificationDeliveries),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
  combo: one(combos, {
    fields: [orderItems.comboId],
    references: [combos.id],
  }),
}));

export const cartsRelations = relations(carts, ({ one, many }) => ({
  store: one(stores, {
    fields: [carts.storeId],
    references: [stores.id],
  }),
  customer: one(telegramCustomers, {
    fields: [carts.customerId],
    references: [telegramCustomers.id],
  }),
  items: many(cartItems),
}));

export const cartItemsRelations = relations(cartItems, ({ one }) => ({
  cart: one(carts, {
    fields: [cartItems.cartId],
    references: [carts.id],
  }),
  product: one(products, {
    fields: [cartItems.productId],
    references: [products.id],
  }),
  combo: one(combos, {
    fields: [cartItems.comboId],
    references: [combos.id],
  }),
}));

export const combosRelations = relations(combos, ({ one, many }) => ({
  store: one(stores, {
    fields: [combos.storeId],
    references: [stores.id],
  }),
  products: many(comboProducts),
  tiers: many(comboTiers),
  orderItems: many(orderItems),
  cartItems: many(cartItems),
  progressiveOrders: many(orders),
}));

export const comboTiersRelations = relations(comboTiers, ({ one }) => ({
  combo: one(combos, {
    fields: [comboTiers.comboId],
    references: [combos.id],
  }),
}));

export const comboProductsRelations = relations(comboProducts, ({ one }) => ({
  combo: one(combos, {
    fields: [comboProducts.comboId],
    references: [combos.id],
  }),
  product: one(products, {
    fields: [comboProducts.productId],
    references: [products.id],
  }),
}));

export const accessesRelations = relations(accesses, ({ one }) => ({
  store: one(stores, {
    fields: [accesses.storeId],
    references: [stores.id],
  }),
  customer: one(telegramCustomers, {
    fields: [accesses.customerId],
    references: [telegramCustomers.id],
  }),
  product: one(products, {
    fields: [accesses.productId],
    references: [products.id],
  }),
  order: one(orders, {
    fields: [accesses.orderId],
    references: [orders.id],
  }),
}));

export const bannersRelations = relations(banners, ({ one }) => ({
  store: one(stores, {
    fields: [banners.storeId],
    references: [stores.id],
  }),
}));

export const productCarouselsRelations = relations(productCarousels, ({ one, many }) => ({
  store: one(stores, {
    fields: [productCarousels.storeId],
    references: [stores.id],
  }),
  items: many(carouselProducts),
}));

export const carouselProductsRelations = relations(carouselProducts, ({ one }) => ({
  carousel: one(productCarousels, {
    fields: [carouselProducts.carouselId],
    references: [productCarousels.id],
  }),
  product: one(products, {
    fields: [carouselProducts.productId],
    references: [products.id],
  }),
}));


// ==========================================
// PAYMENT ARCHITECTURE
// ==========================================

export const sellerPaymentConnections = pgTable('seller_payment_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').references(() => stores.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(), // 'mercado_pago' | 'pushinpay' | 'syncpay'
  providerUserId: text('provider_user_id'),
  providerEmail: text('provider_email'),
  accessTokenEncrypted: text('access_token_encrypted').notNull(),
  refreshTokenEncrypted: text('refresh_token_encrypted'),
  webhookId: text('webhook_id'),
  webhookSecretEncrypted: text('webhook_secret_encrypted'),
  accountId: text('account_id'),
  status: text('status').notNull().default('active'),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  billingInterval: text('billing_interval').notNull().default('month'), // 'month' | 'year'
  features: jsonb('features').notNull().default({}),
  maxProducts: integer('max_products'),
  maxBots: integer('max_bots'),
  maxCustomers: integer('max_customers'),
  active: boolean('active').default(true).notNull(),
  syncpayPlanToken: text('syncpay_plan_token'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id').notNull().references(() => subscriptionPlans.id),
  status: text('status').notNull().default('TRIAL'), // TRIAL, ACTIVE, PAST_DUE, SUSPENDED, CANCELLED, EXPIRED
  syncpaySubscriptionToken: text('syncpay_subscription_token'),
  syncpaySubscriberToken: text('syncpay_subscriber_token'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
  currentPeriodEnd: timestamp('current_period_end').notNull(),
  cancelledAt: timestamp('cancelled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const videoLibraryPlans = pgTable('video_library_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  billingInterval: text('billing_interval').notNull().default('month'), // 'month' | 'year'
  storageQuotaGb: integer('storage_quota_gb').notNull().default(20), // -1 for unlimited, or GB integer
  active: boolean('active').default(true).notNull(),
  syncpayPlanToken: text('syncpay_plan_token'),
  syncStatus: text('sync_status').notNull().default('SYNC_PENDING'), // 'SYNC_PENDING' | 'SYNCED' | 'SYNC_ERROR'
  syncError: text('sync_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const videoLibrarySubscriptions = pgTable('video_library_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id').notNull().references(() => videoLibraryPlans.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('ACTIVE'), // PENDING, ACTIVE, PAST_DUE, SUSPENDED, CANCELLED, EXPIRED
  syncpaySubscriptionToken: text('syncpay_subscription_token'),
  syncpaySubscriberToken: text('syncpay_subscriber_token'),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
  currentPeriodEnd: timestamp('current_period_end'),
  cancelledAt: timestamp('cancelled_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  sellerIdx: index('video_library_subscriptions_seller_idx').on(t.sellerId),
  statusIdx: index('video_library_subscriptions_status_idx').on(t.status),
}));

export const invoices = pgTable('invoices', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subscriptionId: uuid('subscription_id').references(() => subscriptions.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('cora'), // legado: default do banco; providers ativos: 'syncpay' | 'mercado_pago'
  externalId: text('external_id'),
  amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING, PAID, EXPIRED, CANCELLED, FAILED
  dueDate: timestamp('due_date').notNull(),
  paidAt: timestamp('paid_at'),
  expiresAt: timestamp('expires_at'),
  qrCode: text('qr_code'),
  qrCodeText: text('qr_code_text'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const systemSettings = pgTable('system_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const platformPaymentConnections = pgTable('platform_payment_connections', {
  id: uuid('id').primaryKey().defaultRandom(),
  provider: text('provider').notNull().default('MERCADO_PAGO'), // 'MERCADO_PAGO'
  status: text('status').notNull().default('DISCONNECTED'), // CONNECTED, DISCONNECTED, ERROR
  mpUserId: text('mp_user_id'),
  mpUserEmail: text('mp_user_email'),
  accessTokenEncrypted: text('access_token_encrypted'),
  refreshTokenEncrypted: text('refresh_token_encrypted'),
  tokenExpiresAt: timestamp('token_expires_at'),
  connectedAt: timestamp('connected_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sellerPaymentConnectionsRelations = relations(sellerPaymentConnections, ({ one }) => ({
  seller: one(users, {
    fields: [sellerPaymentConnections.sellerId],
    references: [users.id],
  }),
  store: one(stores, {
    fields: [sellerPaymentConnections.storeId],
    references: [stores.id],
  }),
}));

export const subscriptionsRelations = relations(subscriptions, ({ one, many }) => ({
  seller: one(users, {
    fields: [subscriptions.sellerId],
    references: [users.id],
  }),
  plan: one(subscriptionPlans, {
    fields: [subscriptions.planId],
    references: [subscriptionPlans.id],
  }),
  invoices: many(invoices),
}));

export const videoLibraryPlansRelations = relations(videoLibraryPlans, ({ many }) => ({
  subscriptions: many(videoLibrarySubscriptions),
}));

export const videoLibrarySubscriptionsRelations = relations(videoLibrarySubscriptions, ({ one }) => ({
  seller: one(users, {
    fields: [videoLibrarySubscriptions.sellerId],
    references: [users.id],
  }),
  plan: one(videoLibraryPlans, {
    fields: [videoLibrarySubscriptions.planId],
    references: [videoLibraryPlans.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  seller: one(users, {
    fields: [invoices.sellerId],
    references: [users.id],
  }),
  subscription: one(subscriptions, {
    fields: [invoices.subscriptionId],
    references: [subscriptions.id],
  }),
}));

export const clips = pgTable('clips', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
  title: text('title').notNull(),
  description: text('description'),
  bunnyVideoId: text('bunny_video_id').notNull(),
  thumbnailUrl: text('thumbnail_url'),
  duration: integer('duration'),
  status: text('status').notNull().default('UPLOADING'), // 'UPLOADING' | 'PROCESSING' | 'READY' | 'FAILED'
  position: integer('position').notNull().default(0),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  bunnyVideoIdIdx: index('clips_bunny_video_id_idx').on(t.bunnyVideoId),
  storeIdIdx: index('clips_store_id_idx').on(t.storeId),
  productIdIdx: index('clips_product_id_idx').on(t.productId),
  statusIdx: index('clips_status_idx').on(t.status),
  storePositionIdx: index('clips_store_position_idx').on(t.storeId, t.position),
}));

export const clipsRelations = relations(clips, ({ one }) => ({
  store: one(stores, {
    fields: [clips.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [clips.productId],
    references: [products.id],
  }),
}));

export const productVideos = pgTable('product_videos', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'cascade' }),
  bunnyVideoId: text('bunny_video_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  position: integer('position').notNull().default(0),
  durationSeconds: integer('duration_seconds'),
  fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }),
  thumbnailUrl: text('thumbnail_url'),
  status: text('status').notNull().default('UPLOADING'), // 'UPLOADING' | 'PROCESSING' | 'READY' | 'FAILED'
  active: boolean('active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  bunnyVideoIdIdx: index('product_videos_bunny_video_id_idx').on(t.bunnyVideoId),
  storeIdIdx: index('product_videos_store_id_idx').on(t.storeId),
  productIdIdx: index('product_videos_product_id_idx').on(t.productId),
  storeProductIdx: index('product_videos_store_product_idx').on(t.storeId, t.productId),
  statusIdx: index('product_videos_status_idx').on(t.status),
  storeProductPositionIdx: index('product_videos_store_product_position_idx').on(t.storeId, t.productId, t.position),
}));

export const productVideoAssignments = pgTable('product_video_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  videoId: uuid('video_id').notNull().references(() => productVideos.id, { onDelete: 'cascade' }),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  productVideoUnique: unique().on(t.productId, t.videoId),
  storeIdIdx: index('product_video_assignments_store_id_idx').on(t.storeId),
  productIdIdx: index('product_video_assignments_product_id_idx').on(t.productId),
  videoIdIdx: index('product_video_assignments_video_id_idx').on(t.videoId),
  storeProductIdx: index('product_video_assignments_store_product_idx').on(t.storeId, t.productId),
  storeVideoIdx: index('product_video_assignments_store_video_idx').on(t.storeId, t.videoId),
}));

export const productVideosRelations = relations(productVideos, ({ one, many }) => ({
  store: one(stores, {
    fields: [productVideos.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [productVideos.productId],
    references: [products.id],
  }),
  assignments: many(productVideoAssignments),
  progresses: many(videoProgress),
}));

// Biblioteca → pastas (migration 0043_video_folders_seasons.sql). Só organização no painel:
// nada muda no Bunny. Vídeo sem linha em video_folder_items fica na raiz.
export const videoFolders = pgTable('video_folders', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  parentId: uuid('parent_id'),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeParentIdx: index('video_folders_store_parent_idx').on(t.storeId, t.parentId),
}));

export const videoFolderItems = pgTable('video_folder_items', {
  videoId: uuid('video_id').primaryKey().references(() => productVideos.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  folderId: uuid('folder_id').notNull().references(() => videoFolders.id, { onDelete: 'cascade' }),
}, (t) => ({
  folderIdx: index('video_folder_items_folder_idx').on(t.folderId),
}));

// Produto de vídeo → temporada de cada episódio (sem linha = 1ª temporada).
export const productVideoSeasons = pgTable('product_video_seasons', {
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  videoId: uuid('video_id').notNull().references(() => productVideos.id, { onDelete: 'cascade' }),
  season: integer('season').notNull().default(1),
}, (t) => ({
  pk: primaryKey({ columns: [t.productId, t.videoId] }),
}));

export const productVideoAssignmentsRelations = relations(productVideoAssignments, ({ one }) => ({
  store: one(stores, {
    fields: [productVideoAssignments.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [productVideoAssignments.productId],
    references: [products.id],
  }),
  video: one(productVideos, {
    fields: [productVideoAssignments.videoId],
    references: [productVideos.id],
  }),
}));

export const videoProgress = pgTable('video_progress', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  productVideoId: uuid('product_video_id').notNull().references(() => productVideos.id, { onDelete: 'cascade' }),
  positionSeconds: integer('position_seconds').notNull().default(0),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  progressPercent: decimal('progress_percent', { precision: 5, scale: 2 }).notNull().default('0'),
  completed: boolean('completed').default(false).notNull(),
  lastWatchedAt: timestamp('last_watched_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  customerVideoUnique: unique().on(t.customerId, t.productVideoId),
  customerVideoIdx: index('video_progress_customer_video_idx').on(t.customerId, t.productVideoId),
  storeIdx: index('video_progress_store_idx').on(t.storeId),
}));

export const videoProgressRelations = relations(videoProgress, ({ one }) => ({
  store: one(stores, {
    fields: [videoProgress.storeId],
    references: [stores.id],
  }),
  customer: one(telegramCustomers, {
    fields: [videoProgress.customerId],
    references: [telegramCustomers.id],
  }),
  productVideo: one(productVideos, {
    fields: [videoProgress.productVideoId],
    references: [productVideos.id],
  }),
}));

export const videoTriggers = pgTable('video_triggers', {
  id: uuid('id').primaryKey().defaultRandom(),
  token: text('token').notNull().unique(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').references(() => products.id, { onDelete: 'set null' }),
  videoId: uuid('video_id').notNull().references(() => productVideos.id, { onDelete: 'cascade' }),
  type: text('type').notNull().default('PUBLIC'), // 'PURCHASE' | 'PUBLIC'
  accessId: uuid('access_id').references(() => accesses.id, { onDelete: 'set null' }),
  active: boolean('active').default(true).notNull(),
  expiresAt: timestamp('expires_at'),
  clicksCount: integer('clicks_count').notNull().default(0),
  uniqueViewsCount: integer('unique_views_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  tokenIdx: index('video_triggers_token_idx').on(t.token),
  storeIdx: index('video_triggers_store_idx').on(t.storeId),
  videoIdx: index('video_triggers_video_idx').on(t.videoId),
  typeIdx: index('video_triggers_type_idx').on(t.type),
  activeIdx: index('video_triggers_active_idx').on(t.active),
}));

export const videoTriggersRelations = relations(videoTriggers, ({ one }) => ({
  store: one(stores, {
    fields: [videoTriggers.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [videoTriggers.productId],
    references: [products.id],
  }),
  video: one(productVideos, {
    fields: [videoTriggers.videoId],
    references: [productVideos.id],
  }),
  access: one(accesses, {
    fields: [videoTriggers.accessId],
    references: [accesses.id],
  }),
}));

// ============================================================================
// ENTITLEMENTS / FEATURES / PLAN LIMITS & OVERRIDES
// ============================================================================

export const features = pgTable('features', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  type: text('type').notNull(), // 'BOOLEAN' | 'LIMIT' | 'QUOTA'
  category: text('category').notNull().default('general'),
  defaultValue: jsonb('default_value').notNull().default({}),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const planFeatures = pgTable('plan_features', {
  id: uuid('id').primaryKey().defaultRandom(),
  planId: uuid('plan_id').notNull().references(() => subscriptionPlans.id, { onDelete: 'cascade' }),
  featureId: uuid('feature_id').notNull().references(() => features.id, { onDelete: 'cascade' }),
  value: jsonb('value').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  planFeatureUnique: unique().on(t.planId, t.featureId),
  planIdx: index('plan_features_plan_idx').on(t.planId),
  featureIdx: index('plan_features_feature_idx').on(t.featureId),
}));

export const sellerFeatureOverrides = pgTable('seller_feature_overrides', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  featureId: uuid('feature_id').notNull().references(() => features.id, { onDelete: 'cascade' }),
  overrideValue: jsonb('override_value').notNull(),
  reason: text('reason'),
  expiresAt: timestamp('expires_at'),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  sellerFeatureUnique: unique().on(t.sellerId, t.featureId),
  sellerIdx: index('seller_feature_overrides_seller_idx').on(t.sellerId),
  featureIdx: index('seller_feature_overrides_feature_idx').on(t.featureId),
}));

export const featuresRelations = relations(features, ({ many }) => ({
  planFeatures: many(planFeatures),
  overrides: many(sellerFeatureOverrides),
}));

export const planFeaturesRelations = relations(planFeatures, ({ one }) => ({
  plan: one(subscriptionPlans, {
    fields: [planFeatures.planId],
    references: [subscriptionPlans.id],
  }),
  feature: one(features, {
    fields: [planFeatures.featureId],
    references: [features.id],
  }),
}));

export const sellerFeatureOverridesRelations = relations(sellerFeatureOverrides, ({ one }) => ({
  seller: one(users, {
    fields: [sellerFeatureOverrides.sellerId],
    references: [users.id],
  }),
  feature: one(features, {
    fields: [sellerFeatureOverrides.featureId],
    references: [features.id],
  }),
  creator: one(users, {
    fields: [sellerFeatureOverrides.createdBy],
    references: [users.id],
  }),
}));

export const pendingDeletions = pgTable('pending_deletions', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').references(() => stores.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull(), // 'bunny_storage' | 'bunny_stream'
  path: text('path').notNull(),
  resourceId: text('resource_id'),
  attempts: integer('attempts').notNull().default(0),
  lastError: text('last_error'),
  scheduledAt: timestamp('scheduled_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeIdx: index('pending_deletions_store_idx').on(t.storeId),
  processedIdx: index('pending_deletions_processed_idx').on(t.processedAt),
}));

export const pendingDeletionsRelations = relations(pendingDeletions, ({ one }) => ({
  store: one(stores, {
    fields: [pendingDeletions.storeId],
    references: [stores.id],
  }),
}));

export const sellerStorageUsage = pgTable('seller_storage_usage', {
  sellerId: uuid('seller_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  usedBytes: bigint('used_bytes', { mode: 'number' }).notNull().default(0),
  reservedBytes: bigint('reserved_bytes', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const storageReservations = pgTable('storage_reservations', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').references(() => stores.id, { onDelete: 'cascade' }),
  referenceType: text('reference_type').notNull(), // 'clip_upload' | 'image_upload' | 'generic'
  referenceId: text('reference_id'),
  requestedBytes: bigint('requested_bytes', { mode: 'number' }).notNull(),
  status: text('status').notNull().default('ACTIVE'), // 'ACTIVE' | 'CONFIRMED' | 'RELEASED' | 'EXPIRED'
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  sellerIdx: index('storage_reservations_seller_idx').on(t.sellerId),
  statusIdx: index('storage_reservations_status_idx').on(t.status),
  expiresIdx: index('storage_reservations_expires_idx').on(t.expiresAt),
}));

export const sellerStorageUsageRelations = relations(sellerStorageUsage, ({ one }) => ({
  seller: one(users, {
    fields: [sellerStorageUsage.sellerId],
    references: [users.id],
  }),
}));

export const paymentWebhookEvents = pgTable('payment_webhook_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  provider: text('provider').notNull(), // 'syncpay' | 'pushinpay' | 'mercado_pago'
  eventId: text('event_id').notNull(),
  eventType: text('event_type'),
  connectionId: text('connection_id'),
  processedAt: timestamp('processed_at').defaultNow().notNull(),
  payload: jsonb('payload'),
}, (t) => ({
  providerEventUnique: unique().on(t.provider, t.eventId),
}));

export const botStartEvents = pgTable('bot_start_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  telegramUserId: text('telegram_user_id').notNull(),
  telegramUsername: text('telegram_username'),
  telegramFirstName: text('telegram_first_name'),
  telegramUpdateId: text('telegram_update_id').notNull(),
  startPayload: text('start_payload'),
  metadata: jsonb('metadata').default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  storeUpdateUnique: unique().on(t.storeId, t.telegramUpdateId),
  storeCreatedIdx: index('bot_start_events_store_created_idx').on(t.storeId, t.createdAt),
  storeUserIdx: index('bot_start_events_store_user_idx').on(t.storeId, t.telegramUserId),
  botIdIdx: index('bot_start_events_bot_id_idx').on(t.botId),
}));

export const storeSessions = pgTable('store_sessions', {
  id: text('id').primaryKey(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => telegramCustomers.id, { onDelete: 'set null' }),
  telegramUserId: text('telegram_user_id'),
  entryPath: text('entry_path'),
  referrer: text('referrer'),
  utmSource: text('utm_source'),
  utmMedium: text('utm_medium'),
  utmCampaign: text('utm_campaign'),
  utmContent: text('utm_content'),
  utmTerm: text('utm_term'),
  startParam: text('start_param'),
  deviceType: text('device_type'),
  isEligible: boolean('is_eligible').default(true).notNull(),
  firstVisitedAt: timestamp('first_visited_at').defaultNow().notNull(),
  lastActiveAt: timestamp('last_active_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeCreatedIdx: index('store_sessions_store_created_idx').on(t.storeId, t.createdAt),
  storeEligibleCreatedIdx: index('store_sessions_store_eligible_created_idx').on(t.storeId, t.isEligible, t.createdAt),
  storeCustomerIdx: index('store_sessions_store_customer_idx').on(t.storeId, t.customerId),
  storeTelegramUserIdx: index('store_sessions_store_telegram_user_idx').on(t.storeId, t.telegramUserId),
}));

export const botStartEventsRelations = relations(botStartEvents, ({ one }) => ({
  store: one(stores, {
    fields: [botStartEvents.storeId],
    references: [stores.id],
  }),
  bot: one(telegramBots, {
    fields: [botStartEvents.botId],
    references: [telegramBots.id],
  }),
}));

export const storeSessionsRelations = relations(storeSessions, ({ one, many }) => ({
  store: one(stores, {
    fields: [storeSessions.storeId],
    references: [stores.id],
  }),
  customer: one(telegramCustomers, {
    fields: [storeSessions.customerId],
    references: [telegramCustomers.id],
  }),
  orders: many(orders),
}));

export const platformCommissionSettings = pgTable('platform_commission_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  feeCents: integer('fee_cents').notNull().default(50),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
  updatedByName: text('updated_by_name'),
  updatedByEmail: text('updated_by_email'),
});

export const platformCommissionAuditLogs = pgTable('platform_commission_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  previousFeeCents: integer('previous_fee_cents').notNull(),
  newFeeCents: integer('new_fee_cents').notNull(),
  changedById: uuid('changed_by_id').references(() => users.id, { onDelete: 'set null' }),
  changedByName: text('changed_by_name'),
  changedByEmail: text('changed_by_email'),
  reason: text('reason'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  commissionAuditCreatedIdx: index('commission_audit_created_idx').on(t.createdAt),
}));

export const platformSplitAuditLogs = pgTable('platform_split_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'restrict' }),
  previousStatus: text('previous_status'),
  newStatus: text('new_status').notNull(), // 'REQUESTED' | 'GATEWAY_ACCEPTED' | 'PROCESSED' | 'SETTLED' | 'FAILED' | 'SKIPPED'
  action: text('action').notNull(), // 'PROCESSED_BY_GATEWAY' | 'MANUAL_RECONCILIATION' | 'GATEWAY_ACCEPTED' | 'FAILED' | 'DIVERGENCE_FLAGGED'
  splitAmountCents: integer('split_amount_cents').notNull(),
  platformAccountId: text('platform_account_id'),
  evidenceDetails: jsonb('evidence_details'),
  reconciledById: uuid('reconciled_by_id').references(() => users.id, { onDelete: 'set null' }),
  reconciledByName: text('reconciled_by_name'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  splitAuditOrderIdx: index('split_audit_order_idx').on(t.orderId),
  splitAuditCreatedIdx: index('split_audit_created_idx').on(t.createdAt),
}));

export const sellerPushSubscriptions = pgTable('seller_push_subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  userAgent: text('user_agent'),
  isActive: boolean('is_active').default(true).notNull(),
  failureCount: integer('failure_count').default(0).notNull(),
  lastSuccessAt: timestamp('last_success_at'),
  lastFailureAt: timestamp('last_failure_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  userActiveIdx: index('seller_push_subs_user_active_idx').on(t.userId, t.isActive),
  endpointIdx: index('seller_push_subs_endpoint_idx').on(t.endpoint),
}));

export const sellerPushSubscriptionsRelations = relations(sellerPushSubscriptions, ({ one }) => ({
  user: one(users, {
    fields: [sellerPushSubscriptions.userId],
    references: [users.id],
  }),
}));

export const platformFinancialNotificationEvents = pgTable('platform_financial_notification_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  eventType: text('event_type').notNull(), // 'SPLIT_PROCESSED' | 'COMMISSION_CONFIRMED' | 'COMMISSION_SETTLED'
  recipientUserId: uuid('recipient_user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  platformFee: decimal('platform_fee', { precision: 10, scale: 2 }),
  splitAmountCents: integer('split_amount_cents'),
  title: text('title').notNull(),
  body: text('body').notNull(),
  url: text('url'),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  orderEventUnique: uniqueIndex('platform_fin_notif_order_event_uidx').on(t.orderId, t.eventType),
  recipientIdx: index('platform_fin_notif_recipient_idx').on(t.recipientUserId),
  orderIdx: index('platform_fin_notif_order_idx').on(t.orderId),
}));

export const platformFinancialNotificationEventsRelations = relations(platformFinancialNotificationEvents, ({ one }) => ({
  order: one(orders, {
    fields: [platformFinancialNotificationEvents.orderId],
    references: [orders.id],
  }),
  recipient: one(users, {
    fields: [platformFinancialNotificationEvents.recipientUserId],
    references: [users.id],
  }),
}));

// ==========================================
// SELLER COMMISSION SETTINGS & AUDIT LOGS (FASE 2)
// ==========================================

export const sellerCommissionSettings = pgTable('seller_commission_settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  customFeeCents: integer('custom_fee_cents'),
  exemptionActive: boolean('exemption_active').notNull().default(false),
  exemptionStart: timestamp('exemption_start'),
  exemptionEnd: timestamp('exemption_end'),
  exemptionReason: text('exemption_reason'),
  version: integer('version').notNull().default(1),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
  updatedByName: text('updated_by_name'),
  updatedByEmail: text('updated_by_email'),
}, (t) => ({
  customFeeCheck: check('seller_comm_fee_check', sql`${t.customFeeCents} IS NULL OR (${t.customFeeCents} >= 0 AND ${t.customFeeCents} <= 50)`),
  exemptionDatesCheck: check('seller_comm_exemption_dates_check', sql`${t.exemptionEnd} IS NULL OR ${t.exemptionStart} IS NULL OR ${t.exemptionEnd} > ${t.exemptionStart}`),
}));

export const sellerCommissionAuditLogs = pgTable('seller_commission_audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  sellerId: uuid('seller_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  previousFeeCents: integer('previous_fee_cents'),
  newFeeCents: integer('new_fee_cents'),
  previousExemptionActive: boolean('previous_exemption_active').notNull().default(false),
  newExemptionActive: boolean('new_exemption_active').notNull().default(false),
  previousExemptionStart: timestamp('previous_exemption_start'),
  previousExemptionEnd: timestamp('previous_exemption_end'),
  newExemptionStart: timestamp('new_exemption_start'),
  newExemptionEnd: timestamp('new_exemption_end'),
  reason: text('reason').notNull(),
  changedById: uuid('changed_by_id').references(() => users.id, { onDelete: 'set null' }),
  changedByName: text('changed_by_name'),
  changedByEmail: text('changed_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  sellerIdx: index('seller_comm_audit_seller_idx').on(t.sellerId),
  createdIdx: index('seller_comm_audit_created_idx').on(t.createdAt),
}));

export const sellerCommissionSettingsRelations = relations(sellerCommissionSettings, ({ one }) => ({
  seller: one(users, {
    fields: [sellerCommissionSettings.sellerId],
    references: [users.id],
  }),
  updatedBy: one(users, {
    fields: [sellerCommissionSettings.updatedById],
    references: [users.id],
  }),
}));

export const sellerCommissionAuditLogsRelations = relations(sellerCommissionAuditLogs, ({ one }) => ({
  seller: one(users, {
    fields: [sellerCommissionAuditLogs.sellerId],
    references: [users.id],
  }),
  changedBy: one(users, {
    fields: [sellerCommissionAuditLogs.changedById],
    references: [users.id],
  }),
}));

export const sellerGatewayControls = pgTable('seller_gateway_controls', {
  gateway: text('gateway').primaryKey(), // 'pushinpay' | 'mercadopago' | 'syncpay'
  name: text('name').notNull(),
  allowNewConnections: boolean('allow_new_connections').notNull().default(true),
  allowNewPayments: boolean('allow_new_payments').notNull().default(true),
  notes: text('notes'),
  updatedById: uuid('updated_by_id').references(() => users.id, { onDelete: 'set null' }),
  updatedByName: text('updated_by_name'),
  updatedByEmail: text('updated_by_email'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const sellerGatewayControlsRelations = relations(sellerGatewayControls, ({ one }) => ({
  updatedBy: one(users, {
    fields: [sellerGatewayControls.updatedById],
    references: [users.id],
  }),
}));

export const telegramMessages = pgTable('telegram_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => telegramCustomers.id, { onDelete: 'set null' }),
  telegramUserId: text('telegram_user_id').notNull(),
  telegramChatId: text('telegram_chat_id').notNull(),
  telegramMessageId: text('telegram_message_id'),
  telegramUpdateId: text('telegram_update_id'),
  clientMessageId: text('client_message_id'),
  direction: text('direction').notNull(), // 'inbound' | 'outbound'
  messageType: text('message_type').notNull().default('text'), // 'text' | 'photo' | 'video' | 'command' | 'system'
  text: text('text'),
  mediaUrl: text('media_url'),
  status: text('status').notNull().default('delivered'), // 'pending' | 'sent' | 'delivered' | 'failed' | 'unknown'
  errorMessage: text('error_message'),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  sendingAt: timestamp('sending_at', { withTimezone: true }),
  sentAt: timestamp('sent_at', { withTimezone: true }),
}, (t) => ({
  storeIdIdx: index('telegram_messages_store_id_idx').on(t.storeId),
  botIdIdx: index('telegram_messages_bot_id_idx').on(t.botId),
  customerIdIdx: index('telegram_messages_customer_id_idx').on(t.customerId),
  telegramUserIdIdx: index('telegram_messages_user_id_idx').on(t.telegramUserId),
  telegramUpdateIdIdx: index('telegram_messages_update_id_idx').on(t.telegramUpdateId),
  createdAtIdx: index('telegram_messages_created_at_idx').on(t.createdAt),
  statusCreatedIdx: index('telegram_messages_status_created_idx').on(t.botId, t.status, t.createdAt),
  inboundUniqueIdx: uniqueIndex('telegram_messages_inbound_unique_idx')
    .on(t.botId, t.telegramMessageId, t.direction),
  clientMessageIdUniqueIdx: uniqueIndex('telegram_messages_bot_client_msg_unique_idx')
    .on(t.botId, t.clientMessageId),
}));

export const telegramMessagesRelations = relations(telegramMessages, ({ one }) => ({
  store: one(stores, {
    fields: [telegramMessages.storeId],
    references: [stores.id],
  }),
  bot: one(telegramBots, {
    fields: [telegramMessages.botId],
    references: [telegramBots.id],
  }),
  customer: one(telegramCustomers, {
    fields: [telegramMessages.customerId],
    references: [telegramCustomers.id],
  }),
}));

export const telegramWebhookUpdates = pgTable('telegram_webhook_updates', {
  id: uuid('id').primaryKey().defaultRandom(),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  updateId: text('update_id').notNull(),
  status: text('status').notNull().default('processing'), // 'processing' | 'completed' | 'failed'
  executionId: text('execution_id'),
  step: text('step').notNull().default('reserved'), // 'reserved' | 'lead_synced' | 'command_started' | 'effects_confirmed' | 'completed' | 'ambiguous_external_failure'
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true }).defaultNow().notNull(),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  botUpdateUniqueIdx: uniqueIndex('telegram_webhook_updates_bot_update_unique_idx').on(t.botId, t.updateId),
  statusIdx: index('telegram_webhook_updates_status_idx').on(t.botId, t.status),
  createdAtIdx: index('telegram_webhook_updates_created_at_idx').on(t.createdAt),
  leaseIdx: index('telegram_webhook_updates_lease_idx').on(t.botId, t.status, t.leaseExpiresAt),
  executionIdx: index('telegram_webhook_updates_execution_idx').on(t.executionId),
}));

export const telegramWebhookUpdatesRelations = relations(telegramWebhookUpdates, ({ one }) => ({
  bot: one(telegramBots, {
    fields: [telegramWebhookUpdates.botId],
    references: [telegramBots.id],
  }),
}));


export const productBotVisibilityRelations = relations(productBotVisibility, ({ one }) => ({
  store: one(stores, {
    fields: [productBotVisibility.storeId],
    references: [stores.id],
  }),
  product: one(products, {
    fields: [productBotVisibility.productId],
    references: [products.id],
  }),
  bot: one(telegramBots, {
    fields: [productBotVisibility.botId],
    references: [telegramBots.id],
  }),
}));

export const authRateLimits = pgTable('auth_rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(1),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  resetAtIdx: index('auth_rate_limits_reset_at_idx').on(t.resetAt),
}));

// =============================================================================
// AUTOMAÇÕES → MEUS FLUXOS (migration drizzle/0024_sales_flows.sql)
// Tabelas novas e isoladas: nenhuma tabela existente depende delas.
// =============================================================================
export const salesFlows = pgTable('sales_flows', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  type: text('type').notNull(), // 'basic' | 'advanced'
  status: text('status').notNull().default('draft'), // 'draft' | 'published'
  folder: text('folder'),
  config: jsonb('config').notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeIdx: index('sales_flows_store_idx').on(t.storeId),
}));

export const salesFlowBots = pgTable('sales_flow_bots', {
  flowId: uuid('flow_id').notNull().references(() => salesFlows.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  botUnique: uniqueIndex('sales_flow_bots_bot_unique_idx').on(t.botId),
  flowIdx: index('sales_flow_bots_flow_idx').on(t.flowId),
}));

export const salesFlowFolders = pgTable('sales_flow_folders', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  storeNameIdx: uniqueIndex('sales_flow_folders_store_name_idx').on(t.storeId, t.name),
}));

/**
 * Compras de planos dos fluxos (Meus Fluxos). Sem produto: o plano é valor + tempo e a
 * entrega é um grupo/canal do Telegram (ID) ou um link. O pagamento fica em "orders".
 */
export const flowPurchases = pgTable('flow_purchases', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  flowId: uuid('flow_id').references(() => salesFlows.id, { onDelete: 'set null' }),
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  planId: text('plan_id').notNull(),
  planName: text('plan_name').notNull(),
  price: decimal('price', { precision: 10, scale: 2 }).notNull(),
  periodUnit: text('period_unit').notNull(),
  periodAmount: integer('period_amount').notNull().default(1),
  deliveryType: text('delivery_type').notNull(), // 'group' | 'link' | 'none' (mimo)
  deliveryValue: text('delivery_value').notNull(),
  /** 'plan' | 'upsell' | 'mimo' (migration 0026). */
  kind: text('kind').notNull().default('plan'),
  /** Order Bump pago no mesmo Pix: [{ id, name, price, deliveryType, deliveryValue, inviteLink? }] (migration 0026). */
  extras: jsonb('extras').notNull().default([]),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'FAILED'
  inviteLink: text('invite_link'),
  deliveredAt: timestamp('delivered_at'),
  expiresAt: timestamp('expires_at'),
  expiredAt: timestamp('expired_at'),
  removalStatus: text('removal_status'),
  error: text('error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  orderUnique: uniqueIndex('flow_purchases_order_unique_idx').on(t.orderId),
  storeIdx: index('flow_purchases_store_idx').on(t.storeId, t.createdAt),
  expiryIdx: index('flow_purchases_expiry_idx').on(t.status, t.expiresAt),
}));

/** Fila de tarefas agendadas do Fluxo Básico: downsell, upsell e disparo (migration 0026). */
export const flowJobs = pgTable('flow_jobs', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  flowId: uuid('flow_id').references(() => salesFlows.id, { onDelete: 'cascade' }),
  telegramUserId: text('telegram_user_id').notNull(),
  kind: text('kind').notNull(), // 'downsell' | 'upsell' | 'broadcast'
  ref: text('ref').notNull().default(''),
  payload: jsonb('payload').notNull().default({}),
  runAt: timestamp('run_at').defaultNow().notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'running' | 'done' | 'failed' | 'canceled'
  attempts: integer('attempts').notNull().default(0),
  error: text('error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  dueIdx: index('flow_jobs_due_idx').on(t.status, t.runAt),
  userIdx: index('flow_jobs_user_idx').on(t.botId, t.telegramUserId, t.status),
}));

/** Disparos em massa do Fluxo Básico (migration 0026). */
export const flowBroadcasts = pgTable('flow_broadcasts', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  flowId: uuid('flow_id').references(() => salesFlows.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').notNull().references(() => telegramBots.id, { onDelete: 'cascade' }),
  audience: text('audience').notNull().default('all'), // 'all' | 'nobuy' | 'buyers'
  message: text('message').notNull(),
  mediaUrl: text('media_url'),
  button: jsonb('button').notNull().default({}),
  status: text('status').notNull().default('running'), // 'running' | 'done' | 'canceled'
  total: integer('total').notNull().default(0),
  sent: integer('sent').notNull().default(0),
  failed: integer('failed').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  flowIdx: index('flow_broadcasts_flow_idx').on(t.flowId, t.createdAt),
}));

/**
 * Premiações: pedidos de resgate das placas físicas de faturamento (migration 0027).
 * Um pedido ativo por placa e loja; o admin acompanha status e rastreio.
 */
export const plaqueRedemptions = pgTable('plaque_redemptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  plaqueValue: integer('plaque_value').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  zipCode: text('zip_code').notNull(),
  street: text('street').notNull(),
  number: text('number').notNull(),
  complement: text('complement'),
  district: text('district').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  notes: text('notes'),
  revenueAtRequest: decimal('revenue_at_request', { precision: 14, scale: 2 }).notNull().default('0'),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'PRODUCING' | 'SHIPPED' | 'DELIVERED' | 'CANCELED'
  trackingCode: text('tracking_code'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  statusIdx: index('plaque_redemptions_status_idx').on(t.status, t.createdAt),
}));

// ===================== LOJA WEB (navegador, sem Telegram) =====================
// Migration 0028_web_store.sql. Cada cliente web tem um "cliente sombra" em telegram_customers
// (telegram_user_id = 'web:<id>') para reaproveitar carrinho, combos, checkout, entrega e vídeos.
export const webCustomers = pgTable('web_customers', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  shadowCustomerId: uuid('shadow_customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  email: text('email').notNull(),
  passwordHash: text('password_hash').notNull(),
  whatsapp: text('whatsapp'),
  telegram: text('telegram'),
  leadSource: text('lead_source'),
  status: text('status').notNull().default('active'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeEmailUidx: uniqueIndex('web_customers_store_email_uidx').on(t.storeId, t.email),
  shadowUidx: uniqueIndex('web_customers_shadow_uidx').on(t.shadowCustomerId),
  storeCreatedIdx: index('web_customers_store_created_idx').on(t.storeId, t.createdAt),
}));

export const webCustomerSessions = pgTable('web_customer_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  webCustomerId: uuid('web_customer_id').notNull().references(() => webCustomers.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
}, (t) => ({
  customerIdx: index('web_customer_sessions_customer_idx').on(t.webCustomerId),
}));

export const webSupportTickets = pgTable('web_support_tickets', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  webCustomerId: uuid('web_customer_id').notNull().references(() => webCustomers.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  contactVia: text('contact_via').notNull().default('whatsapp'), // 'whatsapp' | 'telegram' | 'email'
  status: text('status').notNull().default('open'), // 'open' | 'answered' | 'closed'
  sellerReply: text('seller_reply'),
  repliedAt: timestamp('replied_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeStatusIdx: index('web_support_tickets_store_status_idx').on(t.storeId, t.status, t.createdAt),
  customerIdx: index('web_support_tickets_customer_idx').on(t.webCustomerId),
}));

// Vitrine da Loja Web (migration 0029_web_store_sections.sql).
export const webStoreSections = pgTable('web_store_sections', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(), // 'hero' | 'top15' | 'continue' | 'combos' | 'carousel'
  title: text('title').notNull(),
  position: integer('position').notNull().default(0),
  active: boolean('active').notNull().default(true),
  mode: text('mode').notNull().default('manual'), // 'auto' | 'manual' (Top 15)
  productIds: jsonb('product_ids').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeIdx: index('web_store_sections_store_idx').on(t.storeId, t.position),
}));

// Loja Web: aparência (nome exibido, logo, imagem da faixa de promoção)
export const webStoreSettings = pgTable('web_store_settings', {
  storeId: uuid('store_id').primaryKey().references(() => stores.id, { onDelete: 'cascade' }),
  displayName: text('display_name'),
  logoUrl: text('logo_url'),
  promoImageUrl: text('promo_image_url'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Contatos do vendedor informados no cadastro (WhatsApp e Telegram)
export const sellerContacts = pgTable('seller_contacts', {
  userId: uuid('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  whatsapp: text('whatsapp'),
  telegram: text('telegram'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Loja Web: imagem horizontal de cada título nos Destaques do topo
export const webHeroImages = pgTable('web_hero_images', {
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  productId: uuid('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  imageUrl: text('image_url').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.storeId, t.productId] }),
}));

// Marketing → Recuperação de vendas (migration 0035): configuração por loja
export const salesRecoverySettings = pgTable('sales_recovery_settings', {
  storeId: uuid('store_id').primaryKey().references(() => stores.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  /** [{ on, delayMinutes, text, button }] — até 3 mensagens. */
  steps: jsonb('steps').notNull().default([]),
  quietHours: boolean('quiet_hours').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Marketing → Recuperação de vendas (migration 0035): mensagens enviadas
export const salesRecoverySends = pgTable('sales_recovery_sends', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').notNull().references(() => orders.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').notNull().references(() => telegramCustomers.id, { onDelete: 'cascade' }),
  botId: uuid('bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  step: integer('step').notNull(),
  status: text('status').notNull().default('sent'), // 'sent' | 'failed'
  error: text('error'),
  sentAt: timestamp('sent_at').defaultNow().notNull(),
}, (t) => ({
  orderStepUnique: uniqueIndex('sales_recovery_sends_order_step_idx').on(t.orderId, t.step),
  storeIdx: index('sales_recovery_sends_store_idx').on(t.storeId, t.sentAt),
  customerIdx: index('sales_recovery_sends_customer_idx').on(t.customerId, t.sentAt),
}));

// Bot → Personalização (migration 0036): visual do Mini App e botões extras das boas-vindas, por bot
export const botMiniappAppearance = pgTable('bot_miniapp_appearance', {
  botId: uuid('bot_id').primaryKey().references(() => telegramBots.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  displayName: text('display_name'),
  logoUrl: text('logo_url'),
  accentColor: text('accent_color'),
  showExtraButtons: boolean('show_extra_buttons').notNull().default(false),
  /** migration 0037: texto do botão que abre a loja nas boas-vindas (null = "🛍️ ABRIR LOJA") */
  welcomeButtonText: text('welcome_button_text'),
  /** Tema do Mini App (migration 0038): null = Padrão, 'xds' = Tema XDs */
  theme: text('theme'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  storeIdx: index('bot_miniapp_appearance_store_idx').on(t.storeId),
}));

// Criar bot pelo Telegram (Managed Bots, migration 0045): pedido do vendedor → bot criado no Mini App
export const managedBotRequests = pgTable('managed_bot_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: text('code').notNull().unique(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  requestId: integer('request_id').notNull(),
  telegramUserId: text('telegram_user_id'),
  status: text('status').notNull().default('pending'), // 'pending' | 'created' | 'connected'
  botTgId: text('bot_tg_id'),
  botUsername: text('bot_username'),
  botName: text('bot_name'),
  tokenEnc: text('token_enc'),
  connectedBotId: uuid('connected_bot_id').references(() => telegramBots.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
}, (t) => ({
  tgUserIdx: index('managed_bot_requests_tg_user_idx').on(t.telegramUserId, t.createdAt),
  storeIdx: index('managed_bot_requests_store_idx').on(t.storeId, t.createdAt),
}));

// Automações → Repost (migration 0053): conta pessoal do Telegram conectada (uma por loja)
export const repostAccounts = pgTable('repost_accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().unique().references(() => stores.id, { onDelete: 'cascade' }),
  phone: text('phone'),
  apiId: integer('api_id'),
  apiHashEnc: text('api_hash_enc'), // migration 0054 (criptografado)
  sessionEnc: text('session_enc'),
  phoneCodeHash: text('phone_code_hash'),
  status: text('status').notNull().default('pending'), // 'pending' | 'code_sent' | 'password' | 'active' | 'expired'
  tgUserId: text('tg_user_id'),
  tgName: text('tg_name'),
  tgUsername: text('tg_username'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Automações → Repost (migration 0053): regra de uma origem para vários destinos
export const repostRules = pgTable('repost_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  accountId: uuid('account_id').notNull().references(() => repostAccounts.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  source: jsonb('source').notNull(),
  dests: jsonb('dests').notNull().default([]),
  options: jsonb('options').notNull().default({}),
  active: boolean('active').notNull().default(false),
  lastMessageId: bigint('last_message_id', { mode: 'number' }).notNull().default(0),
  sentCount: integer('sent_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  errorCount: integer('error_count').notNull().default(0),
  lastError: text('last_error'),
  lastRunAt: timestamp('last_run_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  storeIdx: index('repost_rules_store_idx').on(t.storeId, t.createdAt),
}));

// Automações → Repost (migration 0053): histórico de posts tratados
export const repostLogs = pgTable('repost_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  ruleId: uuid('rule_id').notNull().references(() => repostRules.id, { onDelete: 'cascade' }),
  storeId: uuid('store_id').notNull().references(() => stores.id, { onDelete: 'cascade' }),
  sourceMessageId: bigint('source_message_id', { mode: 'number' }),
  status: text('status').notNull(), // 'sent' | 'skipped' | 'error'
  detail: text('detail'),
  preview: text('preview'),
  destsOk: integer('dests_ok').notNull().default(0),
  destsTotal: integer('dests_total').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (t) => ({
  ruleIdx: index('repost_logs_rule_idx').on(t.ruleId, t.createdAt),
}));

// Automações → Repost (migration 0053): sinal de vida do motor
export const repostWorkerHeartbeat = pgTable('repost_worker_heartbeat', {
  id: text('id').primaryKey(),
  seenAt: timestamp('seen_at', { withTimezone: true }).defaultNow().notNull(),
  info: jsonb('info').notNull().default({}),
});
