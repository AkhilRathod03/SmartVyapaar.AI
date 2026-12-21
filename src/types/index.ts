export type ProductCategory =
  | 'Groceries'
  | 'Dairy & Bread'
  | 'Personal Care'
  | 'Electrical & Hardware'
  | 'Snacks & Beverages'
  | 'Cleaning & Household'
  | 'Pooja Needs';

export interface Shop {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  locality: string;
  city: string;
  address: string;
  distanceKm: number;
  rating: number;
  reviewCount: number;
  openingHours: string;
  isOpen: boolean;
  isDeliveryAvailable: boolean;
  isPickupAvailable: boolean;
  deliveryMinOrder: number;
  deliveryFee: number;
  avatarUrl: string;
  isVerified: boolean;
  tags: string[];
}

export interface InventoryItem {
  id: string;
  shopId: string;
  productName: string;
  category: ProductCategory;
  price: number; // Selling price
  purchasePrice?: number; // Cost price
  quantity: number;
  unit: string; // e.g. "packet", "piece", "kg", "bottle"
  minStockLevel: number;
  status: 'in_stock' | 'low_stock' | 'out_of_stock';
  lastUpdated: string;
  description?: string;
  brand?: string;
  sku?: string;
  barcode?: string;
  supplier?: string;
  expiryDate?: string;
  imageUrl?: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  locality: string;
  khataBalance: number; // positive means customer owes shopkeeper
  totalOrders: number;
  lastVisit: string;
  qrReference?: string;
  qrCodeDataUrl?: string;
}

export interface OrderItem {
  productName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  isAvailable: boolean;
  unit?: string;
}

export type OrderStatus =
  | 'request_sent' // New order placed by customer
  | 'shop_accepted' // Accepted by shopkeeper
  | 'preparing' // Packing started (countdown timer running)
  | 'ready' // Ready for pickup
  | 'waiting_for_partner' // Waiting for delivery partner
  | 'partner_assigned' // Partner assigned & en-route to store
  | 'picked_up' // Handed over to partner
  | 'out_for_delivery' // Partner out for delivery
  | 'delivered' // Delivered to customer
  | 'completed' // Order completed & archived
  | 'rejected' // Rejected by shopkeeper
  | 'cancelled'; // Cancelled by customer/system

export interface OrderStatusHistoryItem {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface DeliveryPartner {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  vehicleNumber: string;
  status: 'available' | 'busy' | 'offline';
  rating: number;
  totalDeliveries: number;
}

export interface OrderDeliveryAssignment {
  partnerId: string;
  partnerName: string;
  partnerPhone: string;
  vehicle: string;
  vehicleNumber?: string;
  status: 'assigned' | 'arrived' | 'picked_up' | 'out_for_delivery' | 'delivered';
  assignedAt: string;
  arrivedAt?: string;
  pickedUpAt?: string;
  deliveredAt?: string;
}

export interface OrderVoiceLog {
  timestamp: string;
  speaker: 'ai' | 'shopkeeper' | 'customer' | 'bystander';
  text: string;
  speakerConfidence?: number;
  verifiedSpeaker?: boolean;
}

export interface ShopkeeperVoiceProfile {
  shopId: string;
  shopkeeperName: string;
  enrolledAt: string;
  sampleCount: number;
  pitchHz: number;
  pitchToleranceHz: number;
  spectralCentroidHz: number;
  bandProfile: number[]; // 6 normalized vocal formant energy bands (85Hz - 4000Hz)
  speechRms: number;
  ambientNoiseFloor: number;
  strictMode: boolean; // When true, non-shopkeeper voices cannot execute order actions without PIN
  securityPin: string; // Secondary verification PIN for sensitive or low-confidence actions
  voicePassphrase?: string;
  enrollmentPhrases: string[];
  isHardwareSampled: boolean;
}

export interface SpeakerVerificationResult {
  isEnrolled: boolean;
  speakerCategory: 'shopkeeper' | 'uncertain' | 'bystander_or_customer';
  confidenceScore: number; // 0 - 100
  pitchMatchScore: number; // 0 - 100
  timbreMatchScore: number; // 0 - 100
  snrDb: number;
  noiseCondition: 'clean' | 'busy_shop' | 'crowded_overlapping';
  overlappingSpeechDetected: boolean;
  framesAnalyzed: number;
  reason: string;
}

export type CustomerNotificationType =
  | 'order_accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'completed'
  | 'rejected'
  | 'general';

export interface CustomerNotification {
  id: string;
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  customerName: string;
  customerPhone: string;
  type: CustomerNotificationType;
  title: string;
  messageEn: string;
  messageTe: string;
  messageHi: string;
  voiceTextEn: string;
  voiceTextTe: string;
  voiceTextHi: string;
  timestamp: string;
  isRead: boolean;
  verifiedByVoice: boolean;
  speakerConfidence?: number;
}

export interface Order {
  id: string;
  orderNumber: string; // e.g., "IMP-101", "LS-1024"
  shopId: string;
  shopName: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress?: string;
  orderType: 'pickup' | 'delivery';
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  status: OrderStatus;
  createdAt: string;
  estimatedTime: string;
  notes?: string;
  statusNotes?: string;

  // Workflow & Countdown Timer Fields
  packagingTimeMinutes?: number;
  prepDurationMinutes?: number;
  prepDeadline?: number; // Unix epoch ms
  packingStartTime?: string;
  readyTime?: string;
  waitingPartnerStartTime?: number;

  // Delivery Partner
  deliveryPartner?: OrderDeliveryAssignment;
  partnerStatus?: string;

  // Payment Tracking
  paymentMethod?: 'cash' | 'upi' | 'qr' | 'online';
  paymentStatus?: 'pending' | 'payment_initiated' | 'paid' | 'completed' | 'failed' | 'refunded';
  paymentVerified?: boolean;
  paymentUtr?: string;
  paidAmount?: number;

  // Unified AI Source & Billing Audit
  orderSource?: 'IMPULX AI Voice/Text' | '24/7 AI Call Receptionist' | 'Store QR Portal' | 'Direct';
  deliveryInstructions?: string;
  discount?: number;
  tax?: number;
  invoiceNumber?: string;
  idempotencyKey?: string;

  // Timestamps & Audit
  acceptedAt?: string;
  packingStartedAt?: string;
  readyAt?: string;
  partnerAssignedAt?: string;
  deliveredAt?: string;
  completedAt?: string;
  lastUpdatedStatus?: string;
  statusHistory?: OrderStatusHistoryItem[];

  // QR Code & Retrieval
  qrReference?: string;
  qrCodeDataUrl?: string;
  remainingKhataBalance?: number;
  khataTransactionId?: string;
  khataQrReference?: string;
  khataQrDataUrl?: string;

  voiceLog?: OrderVoiceLog[];
}

export type ExpenseCategory =
  | 'Stock Purchase'
  | 'Shop Rent'
  | 'Electricity & Utilities'
  | 'Transport & Fuel'
  | 'Tea & Refreshments'
  | 'Helper Wages'
  | 'Repairs & Maintenance'
  | 'Miscellaneous';

export interface Expense {
  id: string;
  shopId: string;
  date: string;
  category: ExpenseCategory;
  amount: number;
  notes: string;
}

export interface Transaction {
  id: string;
  shopId: string;
  date: string;
  type: 'cash' | 'upi' | 'khata_credit' | 'khata_settlement';
  customerName?: string;
  amount: number;
  itemsSummary: string;
  invoiceNumber?: string;
  orderId?: string;
  source?: 'live_voice_billing' | 'home_order' | 'pos' | 'khata';
  idempotencyKey?: string;
  totalBill?: number;
  paidAmount?: number;
  khataDueAmount?: number;
  orderQrDataUrl?: string;
  khataQrDataUrl?: string;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  orderId: string;
  shopId: string;
  shopName: string;
  customerName: string;
  customerPhone: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  tax: number;
  deliveryFee: number;
  total: number;
  paidAmount?: number;
  remainingKhataBalance?: number;
  orderQrDataUrl?: string;
  khataQrDataUrl?: string;
  paymentMethod: 'cash' | 'upi' | 'qr' | 'online';
  paymentStatus: 'pending' | 'payment_initiated' | 'paid' | 'completed' | 'failed' | 'refunded';
  issuedAt: string;
  mode: 'mode_a_in_shop' | 'mode_b_home_order';
}

export interface InventoryTransactionRecord {
  id: string;
  shopId: string;
  productId: string;
  productName: string;
  delta: number;
  previousQty: number;
  newQty: number;
  reason: 'sale_deduction' | 'order_reservation' | 'order_cancelled_release' | 'manual_restock';
  referenceOrderId?: string;
  timestamp: string;
}

export type UnifiedOrderingMode = 'mode_a' | 'mode_b';

export type LiveSessionStatus =
  | 'ready'
  | 'listening'
  | 'processing'
  | 'draft_ready'
  | 'waiting_confirmation'
  | 'order_confirmed'
  | 'bill_generated'
  | 'saved'
  | 'connection_lost';

export interface ConversationSegment {
  id: string;
  speaker: 'Shopkeeper' | 'Customer' | 'Other';
  speakerConfidence?: number;
  text: string;
  timestamp: string;
  extractedHint?: string;
}

export interface UnifiedDraftItem {
  productId?: string;
  productName: string;
  brand?: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  totalPrice: number;
  availableStock: number;
  isAvailable: boolean;
  notes?: string;
}

export interface UnifiedDraftBill {
  draftId: string;
  shopId: string;
  shopName: string;
  mode: UnifiedOrderingMode;
  items: UnifiedDraftItem[];
  missingItems: string[];
  subtotal: number;
  discount: number;
  tax: number;
  deliveryFee: number;
  total: number;
  orderType: 'delivery' | 'pickup';
  customerId?: string;
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryInstructions?: string;
  paymentMethod: 'cash' | 'upi' | 'qr' | 'online';
  status: 'draft' | 'awaiting_customer_confirmation' | 'confirmed' | 'cancelled';
}

export interface KhataTransaction {
  id: string;
  shopId: string;
  customerId: string;
  customerName: string;
  date: string;
  itemDescription: string;
  items?: { name: string; quantity: number; price: number }[];
  debit: number; // Credit given (customer owes this)
  credit: number; // Payment received (reduces balance)
  previousBalance: number;
  remainingBalance: number;
  paymentMethod?: 'cash' | 'upi' | 'qr' | 'bank_transfer';
  paymentStatus?: 'paid' | 'due' | 'partial';
  billNumber?: string;
  receiptNumber?: string;
  notes?: string;
}

export interface ParsedProductRequest {
  rawQuery: string;
  name: string;
  canonicalName: string;
  quantity: number;
  unit: string;
}

export interface MatchedItem {
  product: InventoryItem;
  requestedQuantity: number;
  unitPrice: number;
  itemTotal: number;
  availableQuantity: number;
  isSufficient: boolean;
}

export interface ShopSearchResult {
  shop: Shop;
  availableItems: MatchedItem[];
  missingItems: ParsedProductRequest[];
  isCompleteMatch: boolean;
  totalBasketPrice: number;
  distanceKm: number;
  pickupAvailable: boolean;
  deliveryAvailable: boolean;
  matchScore: number;
}

export interface SplitOrderOption {
  shopA: Shop;
  shopAItems: MatchedItem[];
  shopATotal: number;
  shopB: Shop;
  shopBItems: MatchedItem[];
  shopBTotal: number;
  combinedTotal: number;
  missingItemsCount: number;
}

export interface AIMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  structuredConfirmation?: {
    type: 'inventory_add' | 'credit_sale' | 'cash_sale' | 'expense' | 'clarification_needed';
    title: string;
    fields: { label: string; value: string | number }[];
    payload: any;
    status: 'pending' | 'confirmed' | 'cancelled';
  };
  suggestedPrompts?: string[];
}

