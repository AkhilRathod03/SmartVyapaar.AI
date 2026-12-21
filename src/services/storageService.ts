import {
  Shop,
  InventoryItem,
  Customer,
  Order,
  Expense,
  Transaction,
  KhataTransaction,
  OrderStatus,
  DeliveryPartner,
  CustomerNotification,
  CustomerNotificationType,
  InvoiceRecord,
  InventoryTransactionRecord,
  UnifiedDraftBill,
} from '../types';
import {
  INITIAL_SHOPS,
  INITIAL_INVENTORY,
  INITIAL_CUSTOMERS,
  INITIAL_ORDERS,
  INITIAL_EXPENSES,
  INITIAL_TRANSACTIONS,
  INITIAL_KHATA,
  INITIAL_DELIVERY_PARTNERS,
} from '../data/mockData';
import { qrService } from './qrService';
import { conversationalBilling } from './conversationalBillingService';

const STORAGE_KEYS = {
  SHOPS: 'vyaparai_shops_v1',
  INVENTORY: 'vyaparai_inventory_v1',
  CUSTOMERS: 'vyaparai_customers_v1',
  ORDERS: 'vyaparai_orders_v1',
  EXPENSES: 'vyaparai_expenses_v1',
  TRANSACTIONS: 'vyaparai_transactions_v1',
  KHATA: 'vyaparai_khata_v1',
  CURRENT_LOCATION: 'vyaparai_location_v1',
  DELIVERY_PARTNERS: 'vyaparai_delivery_partners_v1',
  CUSTOMER_NOTIFICATIONS: 'vyaparai_customer_notifications_v1',
  INVOICES: 'vyaparai_invoices_v1',
  INVENTORY_HISTORY: 'vyaparai_inventory_history_v1',
  IDEMPOTENCY_KEYS: 'vyaparai_idempotency_keys_v1',
};

class StorageService {
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.init();
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (event) => {
        if (!event.key || event.key.startsWith('vyaparai_') || event.key.startsWith('impulx_')) {
          this.notify();
        }
      });
    }
  }

  private init() {
    if (!localStorage.getItem(STORAGE_KEYS.SHOPS)) {
      localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify(INITIAL_SHOPS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.INVENTORY)) {
      localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(INITIAL_INVENTORY));
    }
    if (!localStorage.getItem(STORAGE_KEYS.CUSTOMERS)) {
      localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(INITIAL_CUSTOMERS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.ORDERS)) {
      localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_ORDERS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.EXPENSES)) {
      localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(INITIAL_EXPENSES));
    }
    if (!localStorage.getItem(STORAGE_KEYS.TRANSACTIONS)) {
      localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.KHATA)) {
      localStorage.setItem(STORAGE_KEYS.KHATA, JSON.stringify(INITIAL_KHATA));
    }
    if (!localStorage.getItem(STORAGE_KEYS.DELIVERY_PARTNERS)) {
      localStorage.setItem(STORAGE_KEYS.DELIVERY_PARTNERS, JSON.stringify(INITIAL_DELIVERY_PARTNERS));
    }
    if (!localStorage.getItem(STORAGE_KEYS.CURRENT_LOCATION)) {
      localStorage.setItem(STORAGE_KEYS.CURRENT_LOCATION, JSON.stringify({
        city: 'Hyderabad',
        locality: 'Tara Nagar, Lingampally',
        landmark: 'Near Rythu Bazaar, Lingampally',
      }));
    }

    // Auto-migrate orders to include IMP-101, 102, 103, 104 with proper statuses if using legacy LS-1024
    try {
      const ordersData = localStorage.getItem(STORAGE_KEYS.ORDERS);
      if (ordersData && ordersData.includes('LS-1024')) {
        localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_ORDERS));
      }
    } catch { }

    // Auto-migrate from old Vijayawada data to Hyderabad Lingampally & BHEL
    try {
      const loc = localStorage.getItem(STORAGE_KEYS.CURRENT_LOCATION);
      if (loc && loc.includes('Vijayawada')) {
        localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify(INITIAL_SHOPS));
        localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(INITIAL_CUSTOMERS));
        localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_ORDERS));
        localStorage.setItem(STORAGE_KEYS.CURRENT_LOCATION, JSON.stringify({
          city: 'Hyderabad',
          locality: 'Tara Nagar, Lingampally',
          landmark: 'Near Rythu Bazaar, Lingampally',
        }));
      }
    } catch { }

    // Ensure any newly seeded shops & inventory items (e.g., Sri Vasavi Kirana) are merged cleanly
    try {
      const existingShops: Shop[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHOPS) || '[]');
      const existingShopIds = new Set(existingShops.map((s) => s.id));
      const missingShops = INITIAL_SHOPS.filter((s) => !existingShopIds.has(s.id));
      if (missingShops.length > 0) {
        localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify([...existingShops, ...missingShops]));
      }

      const existingInv: InventoryItem[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.INVENTORY) || '[]');
      const existingInvIds = new Set(existingInv.map((i) => i.id));
      const missingInv = INITIAL_INVENTORY.filter((i) => !existingInvIds.has(i.id));
      if (missingInv.length > 0) {
        localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify([...existingInv, ...missingInv]));
      }
    } catch { }
  }

  public subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify() {
    this.listeners.forEach((listener) => listener());
  }

  // Current Location
  public getLocation(): { city: string; locality: string; landmark: string } {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CURRENT_LOCATION);
      return data ? JSON.parse(data) : { city: 'Hyderabad', locality: 'Tara Nagar, Lingampally', landmark: 'Near Rythu Bazaar, Lingampally' };
    } catch {
      return { city: 'Hyderabad', locality: 'Tara Nagar, Lingampally', landmark: 'Near Rythu Bazaar, Lingampally' };
    }
  }

  public setLocation(loc: { city: string; locality: string; landmark: string }) {
    localStorage.setItem(STORAGE_KEYS.CURRENT_LOCATION, JSON.stringify(loc));
    this.notify();
  }

  // SHOPS
  public getShops(): Shop[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SHOPS);
      return data ? JSON.parse(data) : INITIAL_SHOPS;
    } catch {
      return INITIAL_SHOPS;
    }
  }

  public getShopById(id: string): Shop | undefined {
    return this.getShops().find((s) => s.id === id);
  }

  public updateShop(updated: Shop) {
    const shops = this.getShops().map((s) => (s.id === updated.id ? updated : s));
    localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify(shops));
    this.notify();
  }

  // INVENTORY
  public getInventory(shopId?: string): InventoryItem[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.INVENTORY);
      const all: InventoryItem[] = data ? JSON.parse(data) : INITIAL_INVENTORY;
      return shopId ? all.filter((item) => item.shopId === shopId) : all;
    } catch {
      return INITIAL_INVENTORY;
    }
  }

  public addInventoryItem(item: Omit<InventoryItem, 'id' | 'lastUpdated'>): InventoryItem {
    const all = this.getInventory();
    const newItem: InventoryItem = {
      ...item,
      id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      lastUpdated: 'Just now',
    };
    all.unshift(newItem);
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(all));
    this.notify();
    return newItem;
  }

  public updateInventoryItem(updated: InventoryItem) {
    const all = this.getInventory().map((item) =>
      item.id === updated.id ? { ...updated, lastUpdated: 'Just now' } : item
    );
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(all));
    this.notify();
  }

  public adjustStock(itemId: string, delta: number) {
    const all = this.getInventory().map((item) => {
      if (item.id === itemId) {
        const newQty = Math.max(0, item.quantity + delta);
        let status: 'in_stock' | 'low_stock' | 'out_of_stock' = 'in_stock';
        if (newQty === 0) status = 'out_of_stock';
        else if (newQty <= item.minStockLevel) status = 'low_stock';
        return {
          ...item,
          quantity: newQty,
          status,
          lastUpdated: 'Just now',
        };
      }
      return item;
    });
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(all));
    this.notify();
  }

  public deleteInventoryItem(id: string) {
    const all = this.getInventory().filter((item) => item.id !== id);
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(all));
    this.notify();
  }

  // CUSTOMERS
  public getCustomers(): Customer[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CUSTOMERS);
      return data ? JSON.parse(data) : INITIAL_CUSTOMERS;
    } catch {
      return INITIAL_CUSTOMERS;
    }
  }

  public getCustomerById(id: string): Customer | undefined {
    return this.getCustomers().find((c) => c.id === id);
  }

  public addCustomer(customer: Omit<Customer, 'id' | 'khataBalance' | 'totalOrders' | 'lastVisit'>): Customer {
    const all = this.getCustomers();
    const newCust: Customer = {
      ...customer,
      id: `cust-${Date.now()}`,
      khataBalance: 0,
      totalOrders: 0,
      lastVisit: 'Today',
    };
    all.push(newCust);
    localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(all));
    this.notify();
    return newCust;
  }

  public updateCustomerKhataBalance(customerId: string, newBalance: number) {
    const all = this.getCustomers().map((c) =>
      c.id === customerId ? { ...c, khataBalance: newBalance, lastVisit: 'Today' } : c
    );
    localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(all));
    this.notify();
  }

  // DELIVERY PARTNERS
  public getDeliveryPartners(): DeliveryPartner[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.DELIVERY_PARTNERS);
      return data ? JSON.parse(data) : INITIAL_DELIVERY_PARTNERS;
    } catch {
      return INITIAL_DELIVERY_PARTNERS;
    }
  }

  public getDeliveryPartnerById(id: string): DeliveryPartner | undefined {
    return this.getDeliveryPartners().find((p) => p.id === id);
  }

  public updatePartnerStatus(partnerId: string, status: 'available' | 'busy' | 'offline') {
    const partners = this.getDeliveryPartners().map((p) =>
      p.id === partnerId ? { ...p, status } : p
    );
    localStorage.setItem(STORAGE_KEYS.DELIVERY_PARTNERS, JSON.stringify(partners));
    this.notify();
  }

  // ORDERS
  public getOrders(shopId?: string): Order[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.ORDERS);
      const all: Order[] = data ? JSON.parse(data) : INITIAL_ORDERS;
      return shopId ? all.filter((o) => o.shopId === shopId) : all;
    } catch {
      return INITIAL_ORDERS;
    }
  }

  public getNewOrders(shopId?: string): Order[] {
    return this.getOrders(shopId).filter((o) => o.status === 'request_sent');
  }

  public getActiveOrders(shopId?: string): Order[] {
    const activeStatuses: OrderStatus[] = [
      'shop_accepted',
      'preparing',
      'ready',
      'waiting_for_partner',
      'partner_assigned',
      'picked_up',
      'out_for_delivery',
    ];
    return this.getOrders(shopId).filter((o) => activeStatuses.includes(o.status));
  }

  public getCompletedOrders(shopId?: string): Order[] {
    return this.getOrders(shopId).filter((o) => o.status === 'completed');
  }

  public getOrderById(id: string): Order | undefined {
    return this.getOrders().find((o) => o.id === id || o.orderNumber === id);
  }

  public addOrder(orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt'>): Order {
    const all = this.getOrders();
    const orderNumber = `IMP-${Math.floor(100 + Math.random() * 900)}`;
    const newOrder: Order = {
      ...orderData,
      id: `ord-${Date.now()}`,
      orderNumber,
      createdAt: 'Just now',
      statusHistory: [
        {
          status: orderData.status || 'request_sent',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          note: 'Customer order placed',
        },
      ],
    };
    all.unshift(newOrder);
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));

    // Deduct stock for the ordered items if present in inventory
    const inventory = this.getInventory();
    orderData.items.forEach((item) => {
      const found = inventory.find(
        (inv) =>
          inv.shopId === orderData.shopId &&
          inv.productName.toLowerCase().includes(item.productName.toLowerCase())
      );
      if (found) {
        this.adjustStock(found.id, -item.quantity);
      }
    });

    this.notify();
    return newOrder;
  }

  public acceptOrder(
    orderId: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'shop_accepted', timestamp: nowTime, note: 'Order accepted by shopkeeper' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        updated = {
          ...order,
          status: 'shop_accepted',
          acceptedAt: nowTime,
          estimatedTime: 'Order Confirmed: Items available',
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'shop_accepted', voiceMeta);
    }
    this.notify();
    return updated;
  }

  public startPackingOrder(
    orderId: string,
    durationMinutes: number = 5,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const deadline = Date.now() + durationMinutes * 60 * 1000;
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'preparing', timestamp: nowTime, note: `Packing started (${durationMinutes} mins timer)` });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        updated = {
          ...order,
          status: 'preparing',
          prepDurationMinutes: durationMinutes,
          prepDeadline: deadline,
          packingStartTime: new Date().toISOString(),
          packingStartedAt: nowTime,
          estimatedTime: `Packing in progress (${durationMinutes} mins)`,
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'preparing', {
        ...voiceMeta,
        customMins: durationMinutes,
      });
    }
    this.notify();
    return updated;
  }

  public markOrderReady(
    orderId: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'ready', timestamp: nowTime, note: 'Order packed and ready for delivery partner' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        updated = {
          ...order,
          status: 'ready',
          readyAt: nowTime,
          waitingPartnerStartTime: Date.now(),
          estimatedTime: 'Packed & ready. Waiting for delivery partner',
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'ready', voiceMeta);
    }
    this.notify();
    return updated;
  }

  public markWaitingForPartner(
    orderId: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'waiting_for_partner', timestamp: nowTime, note: 'Order packed and waiting for delivery partner' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        updated = {
          ...order,
          status: 'waiting_for_partner',
          readyAt: order.readyAt || nowTime,
          waitingPartnerStartTime: order.waitingPartnerStartTime || Date.now(),
          estimatedTime: 'Packed & waiting for delivery partner',
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'waiting_for_partner', voiceMeta);
    }
    this.notify();
    return updated;
  }

  public assignDeliveryPartner(orderId: string, partnerId: string): Order | undefined {
    const partner = this.getDeliveryPartnerById(partnerId);
    if (!partner) return undefined;
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({
          status: 'partner_assigned',
          timestamp: nowTime,
          note: `Delivery partner ${partner.name} assigned`,
        });
        updated = {
          ...order,
          status: 'partner_assigned',
          deliveryPartner: {
            partnerId: partner.id,
            partnerName: partner.name,
            partnerPhone: partner.phone,
            vehicle: partner.vehicle,
            vehicleNumber: partner.vehicleNumber,
            status: 'assigned',
            assignedAt: nowTime,
          },
          partnerAssignedAt: nowTime,
          estimatedTime: `Partner ${partner.name} arriving at store`,
          statusHistory: history,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });

    this.updatePartnerStatus(partnerId, 'busy');
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    this.notify();
    return updated;
  }

  public markPartnerArrived(orderId: string): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const partner = order.deliveryPartner
          ? { ...order.deliveryPartner, status: 'arrived' as const, arrivedAt: nowTime }
          : undefined;
        updated = {
          ...order,
          deliveryPartner: partner,
          estimatedTime: `Delivery partner arrived at store`,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    this.notify();
    return updated;
  }

  public getCustomerNotifications(): CustomerNotification[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CUSTOMER_NOTIFICATIONS);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  public markCustomerNotificationRead(id: string) {
    const all = this.getCustomerNotifications().map((n) =>
      n.id === id ? { ...n, isRead: true } : n
    );
    localStorage.setItem(STORAGE_KEYS.CUSTOMER_NOTIFICATIONS, JSON.stringify(all));
    this.notify();
  }

  public markAllCustomerNotificationsRead() {
    const all = this.getCustomerNotifications().map((n) => ({ ...n, isRead: true }));
    localStorage.setItem(STORAGE_KEYS.CUSTOMER_NOTIFICATIONS, JSON.stringify(all));
    this.notify();
  }

  private emitCustomerNotificationForOrder(
    order: Order,
    status: OrderStatus,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; customMins?: number }
  ) {
    let type: CustomerNotificationType = 'general';
    let title = `Order #${order.orderNumber} Update`;
    let messageEn = `Your order #${order.orderNumber} from ${order.shopName} has been updated.`;
    let messageTe = `${order.shopName} నుండి మీ ఆర్డర్ #${order.orderNumber} అప్‌డేట్ అయ్యింది.`;
    let messageHi = `${order.shopName} से आपका ऑर्डर #${order.orderNumber} अपडेट हुआ है।`;

    const mins = voiceMeta?.customMins || order.prepDurationMinutes || 5;

    if (status === 'shop_accepted') {
      type = 'order_accepted';
      title = `Order #${order.orderNumber} Accepted`;
      messageEn = `Your order #${order.orderNumber} has been accepted by ${order.shopName}. All items are in stock.`;
      messageTe = `మీ ఆర్డర్ #${order.orderNumber} ని ${order.shopName} అంగీకరించారు. సరుకులు అన్నీ సిద్ధంగా ఉన్నాయి.`;
      messageHi = `आपका ऑर्डर #${order.orderNumber} ${order.shopName} ने स्वीकार कर लिया है। सभी सामान उपलब्ध हैं।`;
    } else if (status === 'preparing') {
      type = 'preparing';
      title = `Packing Started (#${order.orderNumber})`;
      messageEn = `${order.shopName} started preparing your order #${order.orderNumber}. Ready in ~${mins} mins.`;
      messageTe = `${order.shopName} మీ ఆర్డర్ #${order.orderNumber} ప్యాకింగ్ మొదలుపెట్టారు. సుమారు ${mins} నిమిషాల్లో సిద్ధమవుతుంది.`;
      messageHi = `${order.shopName} ने आपका ऑर्डर #${order.orderNumber} पैक करना शुरू कर दिया है। लगभग ${mins} मिनट में तैयार होगा।`;
    } else if (status === 'ready') {
      type = 'ready';
      title = `Ready for Handover (#${order.orderNumber})`;
      messageEn = `Your order #${order.orderNumber} is packed and ready for handover/pickup at ${order.shopName}.`;
      messageTe = `మీ ఆర్డర్ #${order.orderNumber} ప్యాక్ అయ్యి హ్యాండోవర్ / డెలివరీ కోసం సిద్ధంగా ఉంది.`;
      messageHi = `आपका ऑर्डर #${order.orderNumber} पैक हो गया है और हैंडओवर के लिए तैयार है।`;
    } else if (status === 'waiting_for_partner') {
      type = 'ready';
      title = `Waiting for Delivery Partner (#${order.orderNumber})`;
      messageEn = `Your order #${order.orderNumber} from ${order.shopName} is packed and waiting for a delivery partner.`;
      messageTe = `${order.shopName} లో మీ ఆర్డర్ #${order.orderNumber} ప్యాక్ అయ్యింది — డెలివరీ పార్టనర్ కోసం చూస్తున్నాము.`;
      messageHi = `${order.shopName} में आपका ऑर्डर #${order.orderNumber} पैक हो गया है और डिलीवरी पार्टनर का इंतजार कर रहा है।`;
    } else if (status === 'delivered') {
      type = 'completed';
      title = `Handed Over to Customer (#${order.orderNumber})`;
      messageEn = `Your order #${order.orderNumber} has been handed over to customer by ${order.shopName}. Thank you for shopping!`;
      messageTe = `మీ ఆర్డర్ #${order.orderNumber} కస్టమర్‌కు అందజేయబడింది. ${order.shopName} లో కొనుగోలు చేసినందుకు ధన్యవాదాలు!`;
      messageHi = `आपका ऑर्डर #${order.orderNumber} ग्राहक को सौंप दिया गया है। ${order.shopName} से खरीदारी के लिए धन्यवाद!`;
    } else if (status === 'out_for_delivery') {
      type = 'out_for_delivery';
      title = `Out for Delivery (#${order.orderNumber})`;
      messageEn = `Order #${order.orderNumber} has been handed over to delivery partner and is on the way!`;
      messageTe = `మీ ఆర్డర్ #${order.orderNumber} డెలివరీ పార్టనర్‌కు ఇవ్వబడింది, త్వరలోనే చేరుతుంది!`;
      messageHi = `आपका ऑर्डर #${order.orderNumber} डिलीवरी पार्टनर को दे दिया गया है और रास्ते में है!`;
    } else if (status === 'completed') {
      type = 'completed';
      title = `Order Delivered (#${order.orderNumber})`;
      messageEn = `Order #${order.orderNumber} is completed. Thank you for shopping with ${order.shopName}!`;
      messageTe = `మీ ఆర్డర్ #${order.orderNumber} పూర్తయింది. ${order.shopName} లో కొనుగోలు చేసినందుకు ధన్యవాదాలు!`;
      messageHi = `आपका ऑर्डर #${order.orderNumber} पूरा हो गया है। ${order.shopName} से खरीदारी के लिए धन्यवाद!`;
    } else if (status === 'rejected') {
      type = 'rejected';
      title = `Order Cancelled (#${order.orderNumber})`;
      messageEn = `Order #${order.orderNumber} was cancelled by ${order.shopName}.`;
      messageTe = `${order.shopName} ద్వారా ఆర్డర్ #${order.orderNumber} రద్దు చేయబడింది.`;
      messageHi = `${order.shopName} द्वारा ऑर्डर #${order.orderNumber} रद्द कर दिया गया है।`;
    }

    const notif: CustomerNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId: order.id,
      orderNumber: order.orderNumber,
      shopId: order.shopId,
      shopName: order.shopName,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      type,
      title,
      messageEn,
      messageTe,
      messageHi,
      voiceTextEn: messageEn,
      voiceTextTe: messageTe,
      voiceTextHi: messageHi,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isRead: false,
      verifiedByVoice: Boolean(voiceMeta?.verifiedByVoice),
      speakerConfidence: voiceMeta?.speakerConfidence,
    };

    const existing = this.getCustomerNotifications();
    const nextList = [notif, ...existing].slice(0, 35);
    localStorage.setItem(STORAGE_KEYS.CUSTOMER_NOTIFICATIONS, JSON.stringify(nextList));
  }

  public handOverOrder(
    orderId: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'out_for_delivery', timestamp: nowTime, note: 'Order handed over to delivery partner' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        const partner = order.deliveryPartner
          ? { ...order.deliveryPartner, status: 'out_for_delivery' as const, pickedUpAt: nowTime }
          : undefined;
        updated = {
          ...order,
          status: 'out_for_delivery',
          deliveryPartner: partner,
          estimatedTime: 'Out for delivery! On the way 🛵',
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'out_for_delivery', voiceMeta);
    }
    this.notify();
    return updated;
  }

  public handOverToCustomer(
    orderId: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'delivered', timestamp: nowTime, note: 'Order handed over to customer (voice verified)' });
        history.push({ status: 'completed', timestamp: nowTime, note: 'Order completed after handover to customer' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        if (order.deliveryPartner?.partnerId) {
          this.updatePartnerStatus(order.deliveryPartner.partnerId, 'available');
        }
        updated = {
          ...order,
          status: 'completed',
          paymentStatus: 'completed',
          paymentVerified: true,
          paidAmount: order.paidAmount ?? order.total,
          deliveredAt: nowTime,
          completedAt: `Today, ${nowTime}`,
          estimatedTime: 'Handed over to customer ✅',
          qrReference: order.qrReference || `IMPULX-${order.orderNumber}-VERIFIED`,
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));

    if (updated) {
      const existingTxns = this.getTransactions(updated.shopId);
      if (!existingTxns.some((t) => t.orderId === updated!.id)) {
        this.addTransaction({
          shopId: updated.shopId,
          orderId: updated.id,
          date: 'Today',
          type: updated.paymentMethod === 'cash' ? 'cash' : 'upi',
          itemsSummary: `Handover #${updated.orderNumber}: ${updated.items
            .map((i) => `${i.quantity}x ${i.productName}`)
            .join(', ')}`,
          amount: updated.paidAmount ?? updated.total,
          totalBill: updated.total,
          paidAmount: updated.paidAmount ?? updated.total,
          customerName: updated.customerName,
          source: 'live_voice_billing',
        });
      }
      this.emitCustomerNotificationForOrder(updated, 'delivered', voiceMeta);
    }

    this.notify();
    return updated;
  }

  public completeOrder(
    orderId: string,
    paymentMethod: 'cash' | 'upi' | 'qr' = 'cash',
    qrDataUrl?: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'completed', timestamp: nowTime, note: 'Order delivered and payment verified' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }

        if (order.deliveryPartner?.partnerId) {
          this.updatePartnerStatus(order.deliveryPartner.partnerId, 'available');
        }

        updated = {
          ...order,
          status: 'completed',
          paymentMethod,
          paymentStatus: 'completed',
          paymentVerified: true,
          paidAmount: order.total,
          completedAt: `Today, ${nowTime}`,
          deliveredAt: nowTime,
          estimatedTime: 'Order Delivered / Received ✅',
          qrReference: order.qrReference || `IMPULX-${order.orderNumber}-VERIFIED`,
          qrCodeDataUrl: qrDataUrl || order.qrCodeDataUrl,
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        return updated;
      }
      return order;
    });

    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));

    // Record sales transaction
    if (updated) {
      this.addTransaction({
        shopId: updated.shopId,
        date: 'Today',
        type: paymentMethod === 'cash' ? 'cash' : 'upi',
        customerName: updated.customerName,
        amount: updated.total,
        itemsSummary: updated.items.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
      });
      this.emitCustomerNotificationForOrder(updated, 'completed', voiceMeta);
    }

    this.notify();
    return updated;
  }

  public rejectOrder(
    orderId: string,
    reason?: string,
    voiceMeta?: { verifiedByVoice?: boolean; speakerConfidence?: number; spokenText?: string }
  ): Order | undefined {
    let updated: Order | undefined;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        const history = order.statusHistory ? [...order.statusHistory] : [];
        history.push({ status: 'rejected', timestamp: nowTime, note: reason || 'Order rejected by shopkeeper' });
        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceMeta?.spokenText) {
          voiceLog.push({
            timestamp: nowTime,
            speaker: 'shopkeeper',
            text: voiceMeta.spokenText,
            speakerConfidence: voiceMeta.speakerConfidence,
            verifiedSpeaker: voiceMeta.verifiedByVoice,
          });
        }
        updated = {
          ...order,
          status: 'rejected',
          statusNotes: reason || 'Item out of stock / Store busy',
          estimatedTime: 'Cancelled by store',
          statusHistory: history,
          voiceLog,
          lastUpdatedStatus: nowTime,
        };
        // Restore stock
        order.items.forEach((item) => {
          const found = this.getInventory(order.shopId).find(
            (inv) => inv.productName.toLowerCase().includes(item.productName.toLowerCase())
          );
          if (found) {
            this.adjustStock(found.id, item.quantity);
          }
        });
        return updated;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updated) {
      this.emitCustomerNotificationForOrder(updated, 'rejected', voiceMeta);
    }
    this.notify();
    return updated;
  }

  public updateOrderStatus(
    orderId: string,
    status: OrderStatus,
    customEstimatedTime?: string,
    statusNotes?: string,
    voiceLogEntry?: {
      speaker: 'ai' | 'shopkeeper' | 'customer' | 'bystander';
      text: string;
      speakerConfidence?: number;
      verifiedSpeaker?: boolean;
    }
  ) {
    let updatedOrder: Order | undefined;
    const all = this.getOrders().map((order) => {
      if (order.id === orderId || order.orderNumber === orderId) {
        let estimatedTime = customEstimatedTime || order.estimatedTime;
        if (!customEstimatedTime) {
          if (status === 'shop_accepted') estimatedTime = 'Confirmed: Items available';
          else if (status === 'preparing') estimatedTime = 'Items being packed (5-10 mins)';
          else if (status === 'ready') estimatedTime = 'Packed & ready, waiting for delivery partner';
          else if (status === 'out_for_delivery') estimatedTime = 'On the way for delivery! 🛵';
          else if (status === 'completed') estimatedTime = 'Order Delivered / Received ✅';
          else if (status === 'rejected') estimatedTime = 'Cancelled by store';
        }

        const voiceLog = order.voiceLog ? [...order.voiceLog] : [];
        if (voiceLogEntry) {
          voiceLog.push({
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            speaker: voiceLogEntry.speaker,
            text: voiceLogEntry.text,
            speakerConfidence: voiceLogEntry.speakerConfidence,
            verifiedSpeaker: voiceLogEntry.verifiedSpeaker,
          });
        }

        updatedOrder = {
          ...order,
          status,
          estimatedTime,
          statusNotes: statusNotes !== undefined ? statusNotes : order.statusNotes,
          lastUpdatedStatus: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          voiceLog,
        };
        return updatedOrder;
      }
      return order;
    });
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));
    if (updatedOrder) {
      this.emitCustomerNotificationForOrder(updatedOrder, status, {
        verifiedByVoice: voiceLogEntry?.verifiedSpeaker,
        speakerConfidence: voiceLogEntry?.speakerConfidence,
      });
    }
    this.notify();
  }

  public simulateIncomingCustomerOrder(shopId: string = 'shop-1'): Order {
    const shop = this.getShopById(shopId) || this.getShops()[0];
    const customerSamples = [
      { name: 'Kavitha Reddy', phone: '9848011223', address: 'Plot 42, HMT Colony, Lingampally' },
      { name: 'Ramesh Kumar', phone: '9440123456', address: 'Flat 302, Sai Balaji Residency, Tara Nagar' },
      { name: 'Suresh Varma', phone: '9849203948', address: 'House 12-4, Near BHEL Gate, Lingampally' },
      { name: 'Ananya Sharma', phone: '9703554411', address: 'Block C-14, MIG Phase 1, BHEL' },
    ];
    const chosenCust = customerSamples[Math.floor(Math.random() * customerSamples.length)];

    const itemBaskets = [
      [
        { productName: 'Freedom Sunflower Oil (1L)', quantity: 2, unitPrice: 135, totalPrice: 270, isAvailable: true, unit: 'packet' },
        { productName: 'Lifebuoy Soap (125g)', quantity: 4, unitPrice: 32, totalPrice: 128, isAvailable: true, unit: 'piece' },
        { productName: 'Heritage Toned Milk (500ml)', quantity: 2, unitPrice: 28, totalPrice: 56, isAvailable: true, unit: 'packet' },
      ],
      [
        { productName: 'Tata Salt (1kg)', quantity: 1, unitPrice: 24, totalPrice: 24, isAvailable: true, unit: 'packet' },
        { productName: 'Red Label Tea (250g)', quantity: 1, unitPrice: 140, totalPrice: 140, isAvailable: true, unit: 'packet' },
        { productName: 'Britannia Marie Gold', quantity: 2, unitPrice: 30, totalPrice: 60, isAvailable: true, unit: 'packet' },
      ],
      [
        { productName: 'Philips LED Bulb 9W', quantity: 2, unitPrice: 95, totalPrice: 190, isAvailable: true, unit: 'piece' },
        { productName: 'Surf Excel Quick Wash (1kg)', quantity: 1, unitPrice: 145, totalPrice: 145, isAvailable: true, unit: 'packet' },
      ],
    ];
    const chosenItems = itemBaskets[Math.floor(Math.random() * itemBaskets.length)];
    const subtotal = chosenItems.reduce((acc, it) => acc + it.totalPrice, 0);
    const deliveryFee = 25;

    return this.addOrder({
      shopId: shop.id,
      shopName: shop.name,
      customerName: chosenCust.name,
      customerPhone: chosenCust.phone,
      deliveryAddress: chosenCust.address,
      orderType: 'delivery',
      items: chosenItems,
      subtotal,
      deliveryFee,
      total: subtotal + deliveryFee,
      status: 'request_sent',
      estimatedTime: 'Waiting for store confirmation',
      notes: 'New incoming voice-managed order',
    });
  }

  // KHATA
  public getKhata(shopId?: string, customerId?: string): KhataTransaction[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.KHATA);
      let all: KhataTransaction[] = data ? JSON.parse(data) : INITIAL_KHATA;
      if (shopId) all = all.filter((k) => k.shopId === shopId);
      if (customerId) all = all.filter((k) => k.customerId === customerId);
      return all;
    } catch {
      return INITIAL_KHATA;
    }
  }

  public getCustomerPaidTransactions(shopId?: string, customerId?: string): KhataTransaction[] {
    return this.getKhata(shopId, customerId).filter(
      (tx) => tx.credit > 0 || tx.paymentStatus === 'paid'
    );
  }

  public getCustomerDueTransactions(shopId?: string, customerId?: string): KhataTransaction[] {
    return this.getKhata(shopId, customerId).filter(
      (tx) => tx.debit > 0 && tx.paymentStatus !== 'paid'
    );
  }

  public recordKhataPayment(
    shopId: string,
    customerId: string,
    amount: number,
    paymentMethod: 'cash' | 'upi' | 'qr' | 'bank_transfer' = 'upi',
    notes?: string
  ): KhataTransaction {
    const customer = this.getCustomerById(customerId);
    const customerName = customer ? customer.name : 'Valued Customer';
    const previousBalance = customer ? customer.khataBalance : 0;
    const remainingBalance = Math.max(0, previousBalance - amount);
    const receiptNumber = `REC-${Date.now().toString().slice(-6)}`;

    const newTx = this.addKhataTransaction({
      shopId,
      customerId,
      customerName,
      date: 'Today',
      itemDescription: `Payment Received (${paymentMethod.toUpperCase()}) - ${receiptNumber}`,
      debit: 0,
      credit: amount,
      previousBalance,
      remainingBalance,
      paymentMethod,
      paymentStatus: 'paid',
      receiptNumber,
      notes: notes || `Direct settlement received via ${paymentMethod.toUpperCase()}`,
    });

    void conversationalBilling.syncQrVerificationAndKhata({
      shopId,
      customerId,
      customerName,
      paymentReference: receiptNumber,
      paymentMethod: paymentMethod === 'bank_transfer' ? 'online' : paymentMethod,
      totalBill: amount,
      paidAmount: amount,
      remainingKhata: remainingBalance,
      verified: true,
      khataTxn: newTx,
      khataQrReference: receiptNumber,
    });

    return newTx;
  }

  public addKhataTransaction(entry: Omit<KhataTransaction, 'id'>): KhataTransaction {
    const all = this.getKhata();
    const newEntry: KhataTransaction = {
      ...entry,
      id: `kht-${Date.now()}`,
    };
    all.unshift(newEntry);
    localStorage.setItem(STORAGE_KEYS.KHATA, JSON.stringify(all));

    // Update customer's total balance
    this.updateCustomerKhataBalance(entry.customerId, entry.remainingBalance);

    // Also add to transactions log
    this.addTransaction({
      shopId: entry.shopId,
      date: 'Today',
      type: entry.credit > 0 ? 'khata_settlement' : 'khata_credit',
      customerName: entry.customerName,
      amount: entry.credit > 0 ? entry.credit : entry.debit,
      itemsSummary: entry.itemDescription,
    });

    this.notify();
    return newEntry;
  }

  // EXPENSES
  public getExpenses(shopId?: string): Expense[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.EXPENSES);
      const all: Expense[] = data ? JSON.parse(data) : INITIAL_EXPENSES;
      return shopId ? all.filter((e) => e.shopId === shopId) : all;
    } catch {
      return INITIAL_EXPENSES;
    }
  }

  public addExpense(expense: Omit<Expense, 'id'>): Expense {
    const all = this.getExpenses();
    const newExpense: Expense = {
      ...expense,
      id: `exp-${Date.now()}`,
    };
    all.unshift(newExpense);
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(all));
    this.notify();
    return newExpense;
  }

  // TRANSACTIONS
  public getTransactions(shopId?: string): Transaction[] {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TRANSACTIONS);
      const all: Transaction[] = data ? JSON.parse(data) : INITIAL_TRANSACTIONS;
      return shopId ? all.filter((t) => t.shopId === shopId) : all;
    } catch {
      return INITIAL_TRANSACTIONS;
    }
  }

  public addTransaction(tx: Omit<Transaction, 'id'>): Transaction {
    const all = this.getTransactions();
    const newTx: Transaction = {
      ...tx,
      id: `tx-${Date.now()}`,
    };
    all.unshift(newTx);
    localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(all));
    this.notify();
    return newTx;
  }

  /**
   * Execute Structured Action (Inventory Restock, Khata Credit, Expense)
   */
  public executeStructuredAction(structuredData: any, shopId: string = 'shop-1'): boolean {
    if (!structuredData || !structuredData.type || !structuredData.payload) return false;
    const { type, payload } = structuredData;

    try {
      if (type === 'inventory_add' && Array.isArray(payload.items)) {
        const existing = this.getInventory(shopId);
        payload.items.forEach((newItem: any) => {
          const found = existing.find(
            (inv) =>
              inv.productName.toLowerCase().includes(newItem.productName.toLowerCase()) ||
              newItem.productName.toLowerCase().includes(inv.productName.toLowerCase())
          );
          if (found) {
            this.adjustStock(found.id, newItem.quantity);
          } else {
            this.addInventoryItem({
              shopId,
              productName: newItem.productName,
              category: 'Groceries',
              price: newItem.price || 35,
              quantity: newItem.quantity,
              unit: newItem.unit || 'piece',
              minStockLevel: 5,
              status: 'in_stock',
            });
          }
        });
        return true;
      }

      if (type === 'credit_sale') {
        this.addKhataTransaction({
          shopId: payload.shopId || shopId,
          customerId: payload.customerId,
          customerName: payload.customerName,
          date: 'Today',
          itemDescription: payload.itemDescription,
          debit: payload.debit,
          credit: 0,
          previousBalance: payload.previousBalance,
          remainingBalance: payload.remainingBalance,
          notes: payload.notes || 'Recorded via Mana-AI Copilot',
        });
        return true;
      }

      if (type === 'expense') {
        this.addExpense({
          shopId: payload.shopId || shopId,
          date: payload.date || 'Today',
          category: payload.category || 'Miscellaneous',
          amount: payload.amount,
          notes: payload.notes || 'Recorded via Mana-AI Copilot',
        });
        return true;
      }

      if (type === 'remove_inventory' && payload.productName && payload.quantity) {
        const existing = this.getInventory(shopId);
        const found = existing.find(
          (inv) =>
            inv.productName.toLowerCase().includes(payload.productName.toLowerCase()) ||
            payload.productName.toLowerCase().includes(inv.productName.toLowerCase())
        );
        if (found) {
          const newQty = Math.max(0, found.quantity - payload.quantity);
          this.updateInventoryItem({
            ...found,
            quantity: newQty,
            status: newQty === 0 ? 'out_of_stock' : newQty <= found.minStockLevel ? 'low_stock' : 'in_stock',
          });
          return true;
        }
      }

      if (type === 'update_stock' && payload.productName && payload.quantity !== undefined) {
        const existing = this.getInventory(shopId);
        const found = existing.find(
          (inv) =>
            inv.productName.toLowerCase().includes(payload.productName.toLowerCase()) ||
            payload.productName.toLowerCase().includes(inv.productName.toLowerCase())
        );
        if (found) {
          this.updateInventoryItem({
            ...found,
            quantity: payload.quantity,
            status: payload.quantity === 0 ? 'out_of_stock' : payload.quantity <= found.minStockLevel ? 'low_stock' : 'in_stock',
          });
          return true;
        }
      }

      if (type === 'set_price' && payload.productName && payload.price) {
        const existing = this.getInventory(shopId);
        const found = existing.find(
          (inv) =>
            inv.productName.toLowerCase().includes(payload.productName.toLowerCase()) ||
            payload.productName.toLowerCase().includes(inv.productName.toLowerCase())
        );
        if (found) {
          this.updateInventoryItem({
            ...found,
            price: payload.price,
          });
          return true;
        }
      }

      if (type === 'return_item' && payload.productName && payload.quantity) {
        const existing = this.getInventory(shopId);
        const found = existing.find(
          (inv) =>
            inv.productName.toLowerCase().includes(payload.productName.toLowerCase()) ||
            payload.productName.toLowerCase().includes(inv.productName.toLowerCase())
        );
        if (found) {
          this.adjustStock(found.id, payload.quantity);
          return true;
        }
      }
    } catch (e) {
      console.error('Error executing structured action:', e);
    }
    return false;
  }

  // UNIFIED LIVE VOICE BILLING, HOME ORDERING, INVOICES & INVENTORY AUDIT
  public getInvoices(shopId?: string): InvoiceRecord[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INVOICES);
      const list: InvoiceRecord[] = raw ? JSON.parse(raw) : [];
      return shopId ? list.filter((inv) => inv.shopId === shopId) : list;
    } catch {
      return [];
    }
  }

  public getInventoryHistory(shopId?: string): InventoryTransactionRecord[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.INVENTORY_HISTORY);
      const list: InventoryTransactionRecord[] = raw ? JSON.parse(raw) : [];
      return shopId ? list.filter((rec) => rec.shopId === shopId) : list;
    } catch {
      return [];
    }
  }

  private isIdempotencyKeyProcessed(key?: string): boolean {
    if (!key) return false;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.IDEMPOTENCY_KEYS);
      const keys: string[] = raw ? JSON.parse(raw) : [];
      return keys.includes(key);
    } catch {
      return false;
    }
  }

  private recordIdempotencyKey(key?: string): void {
    if (!key) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.IDEMPOTENCY_KEYS);
      const keys: string[] = raw ? JSON.parse(raw) : [];
      if (!keys.includes(key)) {
        const next = [key, ...keys].slice(0, 120);
        localStorage.setItem(STORAGE_KEYS.IDEMPOTENCY_KEYS, JSON.stringify(next));
      }
    } catch { }

    // Ensure any newly seeded shops & inventory items (e.g., Sri Vasavi Kirana) are merged cleanly
    try {
      const existingShops: Shop[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHOPS) || '[]');
      const existingShopIds = new Set(existingShops.map((s) => s.id));
      const missingShops = INITIAL_SHOPS.filter((s) => !existingShopIds.has(s.id));
      if (missingShops.length > 0) {
        localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify([...existingShops, ...missingShops]));
      }

      const existingInv: InventoryItem[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.INVENTORY) || '[]');
      const existingInvIds = new Set(existingInv.map((i) => i.id));
      const missingInv = INITIAL_INVENTORY.filter((i) => !existingInvIds.has(i.id));
      if (missingInv.length > 0) {
        localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify([...existingInv, ...missingInv]));
      }
    } catch { }
  }

  private appendInventoryHistory(records: InventoryTransactionRecord[]) {
    if (!records.length) return;
    try {
      const existing = this.getInventoryHistory();
      localStorage.setItem(
        STORAGE_KEYS.INVENTORY_HISTORY,
        JSON.stringify([...records, ...existing].slice(0, 200))
      );
    } catch { }

    // Ensure any newly seeded shops & inventory items (e.g., Sri Vasavi Kirana) are merged cleanly
    try {
      const existingShops: Shop[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.SHOPS) || '[]');
      const existingShopIds = new Set(existingShops.map((s) => s.id));
      const missingShops = INITIAL_SHOPS.filter((s) => !existingShopIds.has(s.id));
      if (missingShops.length > 0) {
        localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify([...existingShops, ...missingShops]));
      }

      const existingInv: InventoryItem[] = JSON.parse(localStorage.getItem(STORAGE_KEYS.INVENTORY) || '[]');
      const existingInvIds = new Set(existingInv.map((i) => i.id));
      const missingInv = INITIAL_INVENTORY.filter((i) => !existingInvIds.has(i.id));
      if (missingInv.length > 0) {
        localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify([...existingInv, ...missingInv]));
      }
    } catch { }
  }

  private deductShopInventoryAtomic(
    shopId: string,
    items: Array<{ productName: string; quantity: number }>,
    referenceOrderId: string,
    reason: InventoryTransactionRecord['reason']
  ) {
    const allInv = this.getInventory();
    const auditLogs: InventoryTransactionRecord[] = [];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const updatedAll = allInv.map((inv) => {
      if (inv.shopId !== shopId) return inv;
      const ordered = items.find(
        (it) =>
          inv.productName.toLowerCase() === it.productName.toLowerCase() ||
          inv.productName.toLowerCase().includes(it.productName.toLowerCase())
      );
      if (!ordered) return inv;

      const prevQty = inv.quantity;
      const nextQty = Math.max(0, prevQty - ordered.quantity);
      const status: InventoryItem['status'] =
        nextQty === 0 ? 'out_of_stock' : nextQty <= inv.minStockLevel ? 'low_stock' : 'in_stock';

      auditLogs.push({
        id: `invlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shopId,
        productId: inv.id,
        productName: inv.productName,
        delta: nextQty - prevQty,
        previousQty: prevQty,
        newQty: nextQty,
        reason,
        referenceOrderId,
        timestamp: nowTime,
      });

      return { ...inv, quantity: nextQty, status };
    });

    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(updatedAll));
    this.appendInventoryHistory(auditLogs);
  }

  /**
   * MODE B: Creates a Home Order Request strictly inside the selected shop.
   * Keeps Order Lifecycle and Completed Sale Lifecycle separate until accepted/fulfilled.
   */
  public createHomeVoiceOrder(
    draft: UnifiedDraftBill,
    idempotencyKey?: string
  ): Order {
    if (idempotencyKey && this.isIdempotencyKeyProcessed(idempotencyKey)) {
      const existing = this.getOrders().find((o) => o.idempotencyKey === idempotencyKey);
      if (existing) return existing;
    }

    const shop = this.getShopById(draft.shopId) || this.getShops()[0];
    const orderType: 'delivery' | 'pickup' =
      draft.orderType === 'delivery' && shop.isDeliveryAvailable ? 'delivery' : 'pickup';

    const deliveryFee =
      orderType === 'delivery' && draft.subtotal > 0
        ? shop.deliveryMinOrder && draft.subtotal >= shop.deliveryMinOrder
          ? 0
          : shop.deliveryFee
        : 0;

    const total = Math.max(0, draft.subtotal - (draft.discount || 0) + (draft.tax || 0) + deliveryFee);
    const orderNumber = `IMP-${Math.floor(100 + Math.random() * 900)}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const newOrder: Order = {
      id: `ord-${Date.now()}`,
      orderNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: draft.customerName || 'Akhil Kumar',
      customerPhone: draft.customerPhone || '+91 98765 43210',
      deliveryAddress: orderType === 'delivery' ? draft.deliveryAddress : shop.address,
      orderType,
      items: draft.items.map((it) => ({
        productName: it.productName,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        totalPrice: it.totalPrice,
        isAvailable: true,
        unit: it.unit,
      })),
      subtotal: draft.subtotal,
      deliveryFee,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      total,
      status: 'request_sent',
      createdAt: nowTime,
      estimatedTime: orderType === 'delivery' ? '15-25 mins (pending shop acceptance)' : 'Ready for pickup after shop confirms',
      notes: 'Ordered via IMPULX AI Unified Voice/Text Assistant',
      orderSource: 'IMPULX AI Voice/Text',
      deliveryInstructions: draft.deliveryInstructions || '',
      paymentMethod: draft.paymentMethod || 'cash',
      paymentStatus: draft.paymentMethod === 'cash' ? 'pending' : 'payment_initiated',
      idempotencyKey,
      statusHistory: [
        {
          status: 'request_sent',
          timestamp: nowTime,
          note: `Home ${orderType} order submitted via IMPULX AI`,
        },
      ],
    };

    const all = this.getOrders();
    all.unshift(newOrder);
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(all));

    // Reserve/deduct inventory once per order & log audit trail
    this.deductShopInventoryAtomic(shop.id, draft.items, newOrder.id, 'order_reservation');
    this.recordIdempotencyKey(idempotencyKey);

    // Notify Customer (text + voice payload)
    const notif: CustomerNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: newOrder.customerName,
      customerPhone: newOrder.customerPhone,
      type: 'general',
      title: `Order Request Sent (#${newOrder.orderNumber})`,
      messageEn: `Your order has been sent to ${shop.name}. Total: ₹${newOrder.total}.`,
      messageTe: `మీ ఆర్డర్ ${shop.name} కు పంపబడింది. మొత్తం ₹${newOrder.total}.`,
      messageHi: `आपका ऑर्डर ${shop.name} को भेज दिया गया है। कुल राशि ₹${newOrder.total}।`,
      voiceTextEn: `Your order has been sent to ${shop.name}.`,
      voiceTextTe: `మీ ఆర్డర్ ${shop.name} కు పంపబడింది.`,
      voiceTextHi: `आपका ऑर्डर ${shop.name} को भेज दिया गया है।`,
      timestamp: nowTime,
      isRead: false,
      verifiedByVoice: true,
    };
    const existingNotifs = this.getCustomerNotifications();
    localStorage.setItem(
      STORAGE_KEYS.CUSTOMER_NOTIFICATIONS,
      JSON.stringify([notif, ...existingNotifs].slice(0, 35))
    );

    this.notify();
    return newOrder;
  }

  /**
   * MODE A: Finalizes an approved In-Shop Conversation-to-Billing Sale.
   * Atomically creates Invoice + Sales Transaction + Completed Archive Order + Inventory Deduction.
   */
  public finalizeInShopLiveSale(
    draft: UnifiedDraftBill,
    paymentMethod: 'cash' | 'upi' | 'qr' | 'online',
    paymentVerified: boolean,
    idempotencyKey?: string
  ): { order: Order; invoice: InvoiceRecord } {
    if (idempotencyKey && this.isIdempotencyKeyProcessed(idempotencyKey)) {
      const existingOrder = this.getOrders().find((o) => o.idempotencyKey === idempotencyKey);
      const existingInvoice = this.getInvoices().find(
        (inv) => existingOrder && inv.orderId === existingOrder.id
      );
      if (existingOrder && existingInvoice) {
        return { order: existingOrder, invoice: existingInvoice };
      }
    }

    const shop = this.getShopById(draft.shopId) || this.getShops()[0];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const orderNumber = `IMP-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber = `INV-IMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const orderId = `ord-${Date.now()}`;

    const total = Math.max(0, draft.subtotal - (draft.discount || 0) + (draft.tax || 0));
    const finalPaymentStatus: InvoiceRecord['paymentStatus'] =
      paymentMethod === 'cash' || paymentVerified ? 'paid' : 'payment_initiated';

    const orderItems = draft.items.map((it) => ({
      productName: it.productName,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
      isAvailable: true,
      unit: it.unit,
    }));

    const completedOrder: Order = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: draft.customerName || 'Walk-In Customer',
      customerPhone: draft.customerPhone || 'In-Shop Counter',
      deliveryAddress: 'In-Shop Counter Billing',
      orderType: 'pickup',
      items: orderItems,
      subtotal: draft.subtotal,
      deliveryFee: 0,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      total,
      status: 'completed',
      createdAt: nowTime,
      completedAt: nowTime,
      deliveredAt: nowTime,
      estimatedTime: 'In-Shop Counter Sale Completed ✅',
      notes: 'Generated via IMPULX AI Live Conversation-to-Billing',
      orderSource: 'IMPULX AI Voice/Text',
      paymentMethod,
      paymentStatus: finalPaymentStatus === 'paid' ? 'completed' : 'payment_initiated',
      paymentVerified: paymentMethod === 'cash' || paymentVerified,
      paidAmount: finalPaymentStatus === 'paid' ? total : 0,
      qrReference: `IMPULX-${invoiceNumber}-VERIFIED`,
      idempotencyKey,
      statusHistory: [
        {
          status: 'completed',
          timestamp: nowTime,
          note: `In-shop live conversation approved (${invoiceNumber})`,
        },
      ],
    };

    const invoice: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      orderId,
      shopId: shop.id,
      shopName: shop.name,
      customerName: completedOrder.customerName,
      customerPhone: completedOrder.customerPhone,
      items: orderItems,
      subtotal: draft.subtotal,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      deliveryFee: 0,
      total,
      paymentMethod,
      paymentStatus: finalPaymentStatus,
      issuedAt: new Date().toLocaleString(),
      mode: 'mode_a_in_shop',
    };

    // 1. Save completed order
    const allOrders = this.getOrders();
    allOrders.unshift(completedOrder);
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(allOrders));

    // 2. Save invoice
    const allInvoices = this.getInvoices();
    allInvoices.unshift(invoice);
    localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(allInvoices));

    // 3. Save transaction directly into Shopkeeper's existing Sales section
    this.addTransaction({
      shopId: shop.id,
      date: 'Today',
      type: paymentMethod === 'cash' ? 'cash' : 'upi',
      customerName: completedOrder.customerName,
      amount: total,
      itemsSummary: orderItems.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
      invoiceNumber,
      orderId,
      source: 'live_voice_billing',
      idempotencyKey,
    });

    // 4. Atomically deduct shop inventory once + record inventory history
    this.deductShopInventoryAtomic(shop.id, draft.items, orderId, 'sale_deduction');
    this.recordIdempotencyKey(idempotencyKey);

    this.notify();

    return { order: completedOrder, invoice };
  }

  /**
   * Customer Accepted Bill -> Spot QR Billing with Optional Partial Payment & Unique Khata QR
   * - Generates verified Order Payment QR & Scannable Bill QR (/order-status/:orderId)
   * - Saves Completed Bill to Shopkeeper Sales & Sales PDF (showing Total Bill & Amount Paid)
   * - If paidNow < total, puts remaining balance into Customer Khata with a UNIQUE Khata QR Code
   */
  public async finalizeSpotBillWithPartialAndKhata(params: {
    draft: UnifiedDraftBill;
    paidNowAmount: number;
    cashTendered?: number;
    existingOrderId?: string;
    paymentMethod: 'cash' | 'upi' | 'qr' | 'online';
    idempotencyKey?: string;
    paymentVerified?: boolean;
    utrNumber?: string;
    paymentReference?: string;
  }): Promise<{
    order: Order;
    invoice: InvoiceRecord;
    orderQrDataUrl: string;
    spotPayQrDataUrl: string;
    khataTxn?: KhataTransaction;
    khataQrDataUrl?: string;
    khataQrReference?: string;
    paidAmount: number;
    cashChange: number;
    remainingKhataBalance: number;
  }> {
    const {
      draft,
      paidNowAmount,
      cashTendered,
      existingOrderId,
      paymentMethod,
      idempotencyKey,
      paymentVerified,
      utrNumber,
      paymentReference: incomingPaymentRef,
    } = params;

    if (idempotencyKey && this.isIdempotencyKeyProcessed(idempotencyKey)) {
      const existingOrder = this.getOrders().find((o) => o.idempotencyKey === idempotencyKey);
      const existingInvoice = this.getInvoices().find(
        (inv) => existingOrder && inv.orderId === existingOrder.id
      );
      if (existingOrder && existingInvoice) {
        return {
          order: existingOrder,
          invoice: existingInvoice,
          orderQrDataUrl: existingOrder.qrCodeDataUrl || '',
          spotPayQrDataUrl: existingOrder.qrCodeDataUrl || '',
          khataQrDataUrl: existingOrder.khataQrDataUrl,
          khataQrReference: existingOrder.khataQrReference,
          paidAmount: existingOrder.paidAmount ?? existingOrder.total,
          cashChange: 0,
          remainingKhataBalance: existingOrder.remainingKhataBalance || 0,
        };
      }
    }

    const shop = this.getShopById(draft.shopId) || this.getShops()[0];
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existingBookedOrder = existingOrderId
      ? this.getOrders().find((o) => o.id === existingOrderId)
      : undefined;
    const orderNumber = existingBookedOrder?.orderNumber || `IMP-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber =
      existingBookedOrder?.invoiceNumber || `INV-IMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const orderId = existingBookedOrder?.id || `ord-${Date.now()}`;

    const total = Math.max(0, draft.total);
    const rawTendered = cashTendered !== undefined ? Math.max(0, Math.round(cashTendered)) : Math.max(0, Math.round(paidNowAmount));
    const paidAmount = Math.min(total, Math.max(0, Math.round(paidNowAmount)));
    const cashChange = paymentMethod === 'cash' && rawTendered > total ? rawTendered - total : 0;
    const remainingKhataBalance = Math.max(0, total - paidAmount);

    // Generate Scannable Order Bill QR (scans open /order-status/:orderId with full payment & khata breakdown)
    const { dataUrl: orderQrDataUrl } = await qrService.generateOrderQR(orderId);
    // Generate Spot UPI Pay QR for the paid amount (or total if full) with verifiable reference
    const { dataUrl: spotPayQrDataUrl, paymentReference: generatedPayRef } =
      await qrService.generateVerifiedBillQR({
        shopName: shop.name,
        phone: shop.phone,
        amount: paidAmount > 0 ? paidAmount : total,
        billNumber: invoiceNumber,
      });
    const effectivePaymentRef = incomingPaymentRef || generatedPayRef;

    let khataTxn: KhataTransaction | undefined;
    let khataQrDataUrl: string | undefined;
    let khataQrReference: string | undefined;

    // Move remaining unpaid balance to THAT particular Customer's Khata with a unique QR code
    if (remainingKhataBalance > 0) {
      const customers = this.getCustomers();
      const draftName = (draft.customerName || '').trim().toLowerCase();
      const draftDigits = (draft.customerPhone || '').replace(/\D/g, '').slice(-8);

      let targetCustomer =
        (draft.customerId ? customers.find((c) => c.id === draft.customerId) : undefined) ||
        (draftName.length >= 2
          ? customers.find((c) => c.name.toLowerCase().includes(draftName))
          : undefined) ||
        (draftDigits.length >= 6
          ? customers.find((c) => c.phone.replace(/\D/g, '').endsWith(draftDigits))
          : undefined);

      if (!targetCustomer && draft.customerName && draft.customerName.trim().length >= 2) {
        targetCustomer = this.addCustomer({
          name: draft.customerName.trim(),
          phone: draft.customerPhone || '+91 98000 00000',
          locality: shop.locality || 'Local Area',
        });
      }

      if (!targetCustomer) {
        targetCustomer = customers[0];
      }

      const prevBal = targetCustomer ? targetCustomer.khataBalance : 0;
      const newBal = prevBal + remainingKhataBalance;
      const khataId = `kht-${Date.now()}`;

      if (targetCustomer) {
        this.updateCustomerKhataBalance(targetCustomer.id, newBal);
      }

      const uniqueQr = await qrService.generateUniqueKhataTxnQR({
        customerId: targetCustomer?.id || 'cust-1',
        khataTxnId: khataId,
        balanceDue: remainingKhataBalance,
        billNumber: invoiceNumber,
      });

      khataQrDataUrl = uniqueQr.dataUrl;
      khataQrReference = uniqueQr.qrReference;

      khataTxn = {
        id: khataId,
        shopId: shop.id,
        customerId: targetCustomer?.id || 'cust-1',
        customerName: targetCustomer?.name || draft.customerName || 'Customer',
        date: 'Today',
        itemDescription: `Remaining Due from ${invoiceNumber} (${draft.items
          .map((i) => `${i.quantity}x ${i.productName.split('(')[0].trim()}`)
          .join(', ')})`,
        items: draft.items.map((i) => ({
          name: i.productName,
          quantity: i.quantity,
          price: i.totalPrice,
        })),
        debit: remainingKhataBalance,
        credit: 0,
        previousBalance: prevBal,
        remainingBalance: newBal,
        paymentMethod: paymentMethod === 'online' ? 'bank_transfer' : paymentMethod,
        paymentStatus: paidAmount > 0 ? 'partial' : 'due',
        billNumber: invoiceNumber,
        notes: `Total Bill ₹${total} | Paid on Spot ₹${paidAmount} | Remaining Khata ₹${remainingKhataBalance} | QR Ref: ${khataQrReference}`,
      };

      const existingKhata = this.getKhata();
      localStorage.setItem(STORAGE_KEYS.KHATA, JSON.stringify([khataTxn, ...existingKhata]));
    }

    const orderItems = draft.items.map((it) => ({
      productName: it.productName,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
      isAvailable: true,
      unit: it.unit,
    }));

    const completedOrder: Order = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: draft.customerName || 'Akhil Kumar',
      customerPhone: draft.customerPhone || '+91 98765 43210',
      deliveryAddress:
        draft.orderType === 'delivery' ? draft.deliveryAddress : `Spot Pickup • ${shop.name}`,
      orderType: draft.orderType,
      items: orderItems,
      subtotal: draft.subtotal,
      deliveryFee: draft.deliveryFee || 0,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      total,
      status: 'completed',
      createdAt: nowTime,
      completedAt: nowTime,
      deliveredAt: nowTime,
      estimatedTime:
        remainingKhataBalance > 0
          ? `Paid ₹${paidAmount} • ₹${remainingKhataBalance} added to Khata`
          : cashChange > 0
            ? `Paid Full ₹${paidAmount} Cash (Change Returned: ₹${cashChange}) ✅`
            : `Paid Full ₹${paidAmount} on Spot ✅`,
      notes: 'Spot QR Bill Confirmed via IMPULX AI',
      orderSource: 'IMPULX AI Voice/Text',
      paymentMethod,
      paymentStatus: remainingKhataBalance === 0 ? 'completed' : 'pending',
      paymentVerified: paymentVerified ?? remainingKhataBalance === 0,
      paymentUtr: utrNumber || undefined,
      paidAmount,
      remainingKhataBalance,
      khataTransactionId: khataTxn?.id,
      khataQrReference,
      khataQrDataUrl,
      qrReference: effectivePaymentRef,
      qrCodeDataUrl: orderQrDataUrl,
      idempotencyKey,
      statusHistory: [
        {
          status: 'completed',
          timestamp: nowTime,
          note:
            remainingKhataBalance > 0
              ? `Bill ${invoiceNumber} finalized: Paid ₹${paidAmount} on spot, ₹${remainingKhataBalance} to Khata`
              : `Bill ${invoiceNumber} paid in full (₹${paidAmount}) on spot`,
        },
      ],
    };

    const invoice: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      orderId,
      shopId: shop.id,
      shopName: shop.name,
      customerName: completedOrder.customerName,
      customerPhone: completedOrder.customerPhone,
      items: orderItems,
      subtotal: draft.subtotal,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      deliveryFee: draft.deliveryFee || 0,
      total,
      paidAmount,
      remainingKhataBalance,
      orderQrDataUrl,
      khataQrDataUrl,
      paymentMethod,
      paymentStatus: remainingKhataBalance === 0 ? 'paid' : 'pending',
      issuedAt: new Date().toLocaleString(),
      mode: draft.mode === 'mode_a' ? 'mode_a_in_shop' : 'mode_b_home_order',
    };

    // 1. Save or Update Completed Order
    const allOrders = this.getOrders();
    const updatedOrders = existingBookedOrder
      ? allOrders.map((o) => (o.id === existingBookedOrder.id ? completedOrder : o))
      : [completedOrder, ...allOrders];
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(updatedOrders));

    // 2. Save or Update Invoice
    const allInvoices = this.getInvoices();
    const updatedInvoices = existingBookedOrder
      ? allInvoices.map((inv) => (inv.orderId === existingBookedOrder.id ? invoice : inv))
      : [invoice, ...allInvoices];
    localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(updatedInvoices));

    // 3. Save Completed Bill Transaction directly to Shopkeeper Sales Ledger & Sales PDF
    this.addTransaction({
      shopId: shop.id,
      date: 'Today',
      type: paidAmount === 0 ? 'khata_credit' : paymentMethod === 'cash' ? 'cash' : 'upi',
      customerName: completedOrder.customerName,
      amount: paidAmount,
      totalBill: total,
      paidAmount,
      khataDueAmount: remainingKhataBalance,
      itemsSummary: orderItems.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
      invoiceNumber,
      orderId,
      source: 'live_voice_billing',
      orderQrDataUrl,
      khataQrDataUrl,
      idempotencyKey,
    });

    // 4. Deduct shop inventory atomically once (skip if already reserved by direct booking)
    if (!existingBookedOrder) {
      this.deductShopInventoryAtomic(shop.id, draft.items, orderId, 'sale_deduction');
    }
    this.recordIdempotencyKey(idempotencyKey);

    // 5. Notify Customer (Text + Voice)
    const notif: CustomerNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId,
      orderNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: completedOrder.customerName,
      customerPhone: completedOrder.customerPhone,
      type: 'completed',
      title: `Bill #${invoiceNumber} Finalized`,
      messageEn:
        remainingKhataBalance > 0
          ? `Paid ₹${paidAmount} of ₹${total} at ${shop.name}. Remaining ₹${remainingKhataBalance} added to Khata with QR.`
          : `Paid ₹${paidAmount} in full at ${shop.name}. Bill #${invoiceNumber} recorded.`,
      messageTe:
        remainingKhataBalance > 0
          ? `${shop.name} లో మొత్తం ₹${total} బిల్లుకు ₹${paidAmount} చెల్లించబడింది. మిగిలిన ₹${remainingKhataBalance} ఖాతాలోకి QR తో చేర్చబడింది.`
          : `${shop.name} లో ₹${paidAmount} పూర్తిగా చెల్లించబడింది.`,
      messageHi:
        remainingKhataBalance > 0
          ? `${shop.name} में ₹${total} बिल में से ₹${paidAmount} का भुगतान हुआ। शेष ₹${remainingKhataBalance} खाता QR में जोड़ा गया।`
          : `${shop.name} में ₹${paidAmount} का पूरा भुगतान हो गया।`,
      voiceTextEn:
        remainingKhataBalance > 0
          ? `Paid ${paidAmount} rupees. Remaining ${remainingKhataBalance} rupees added to your Khata.`
          : `Paid ${paidAmount} rupees in full. Your bill is saved.`,
      voiceTextTe:
        remainingKhataBalance > 0
          ? `₹${paidAmount} చెల్లించబడింది. మిగిలిన ₹${remainingKhataBalance} ఖాతాలోకి చేర్చబడింది.`
          : `₹${paidAmount} పూర్తిగా చెల్లించబడింది.`,
      voiceTextHi:
        remainingKhataBalance > 0
          ? `₹${paidAmount} जमा हो गए। बाकी ₹${remainingKhataBalance} खाते में जुड़ गए।`
          : `₹${paidAmount} का पूरा भुगतान हो गया।`,
      timestamp: nowTime,
      isRead: false,
      verifiedByVoice: true,
    };
    const existingNotifs = this.getCustomerNotifications();
    localStorage.setItem(
      STORAGE_KEYS.CUSTOMER_NOTIFICATIONS,
      JSON.stringify([notif, ...existingNotifs].slice(0, 35))
    );

    this.notify();

    void conversationalBilling.syncQrVerificationAndKhata({
      shopId: shop.id,
      orderId,
      orderNumber,
      customerId: khataTxn?.customerId || draft.customerId,
      customerName: completedOrder.customerName,
      paymentReference: effectivePaymentRef,
      utrNumber,
      paymentMethod,
      totalBill: total,
      paidAmount,
      cashChange,
      remainingKhata: remainingKhataBalance,
      verified: paymentVerified ?? remainingKhataBalance === 0,
      khataTxn,
      khataQrReference,
    });

    return {
      order: completedOrder,
      invoice,
      orderQrDataUrl,
      spotPayQrDataUrl,
      khataTxn,
      khataQrDataUrl,
      khataQrReference,
      paidAmount,
      cashChange,
      remainingKhataBalance,
    };
  }

  /**
   * Direct IMPULX Hold & Speak Booking:
   * Books the requested items directly at the ordered shop (status: request_sent)
   * AND immediately generates the scannable Verified Order QR Bill + Payment QR + Invoice.
   */
  public async createDirectVoiceBookingWithQR(
    draft: UnifiedDraftBill,
    idempotencyKey?: string
  ): Promise<{
    order: Order;
    invoice: InvoiceRecord;
    orderQrDataUrl: string;
    spotPayQrDataUrl: string;
  }> {
    if (idempotencyKey && this.isIdempotencyKeyProcessed(idempotencyKey)) {
      const existingOrder = this.getOrders().find((o) => o.idempotencyKey === idempotencyKey);
      const existingInvoice = this.getInvoices().find(
        (inv) => existingOrder && inv.orderId === existingOrder.id
      );
      if (existingOrder && existingInvoice) {
        return {
          order: existingOrder,
          invoice: existingInvoice,
          orderQrDataUrl: existingOrder.qrCodeDataUrl || '',
          spotPayQrDataUrl: existingOrder.qrCodeDataUrl || '',
        };
      }
    }

    const shop = this.getShopById(draft.shopId) || this.getShops()[0];
    const orderType: 'delivery' | 'pickup' =
      draft.orderType === 'delivery' && shop.isDeliveryAvailable ? 'delivery' : 'pickup';

    const deliveryFee =
      orderType === 'delivery' && draft.subtotal > 0
        ? shop.deliveryMinOrder && draft.subtotal >= shop.deliveryMinOrder
          ? 0
          : shop.deliveryFee
        : 0;

    const total = Math.max(0, draft.subtotal - (draft.discount || 0) + (draft.tax || 0) + deliveryFee);
    const orderNumber = `IMP-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber = `INV-IMP-${Math.floor(1000 + Math.random() * 9000)}`;
    const orderId = `ord-${Date.now()}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const { dataUrl: orderQrDataUrl } = await qrService.generateOrderQR(orderId);
    const { dataUrl: spotPayQrDataUrl } = await qrService.generateBillPaymentQR({
      shopName: shop.name,
      phone: shop.phone,
      amount: total,
      billNumber: invoiceNumber,
    });

    const orderItems = draft.items.map((it) => ({
      productName: it.productName,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      totalPrice: it.totalPrice,
      isAvailable: true,
      unit: it.unit,
    }));

    const newOrder: Order = {
      id: orderId,
      orderNumber,
      invoiceNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: draft.customerName || 'Akhil Kumar',
      customerPhone: draft.customerPhone || '+91 98765 43210',
      deliveryAddress: orderType === 'delivery' ? draft.deliveryAddress : shop.address,
      orderType,
      items: orderItems,
      subtotal: draft.subtotal,
      deliveryFee,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      total,
      status: 'request_sent',
      createdAt: `Today, ${nowTime}`,
      estimatedTime:
        orderType === 'delivery'
          ? '15-25 mins (Booked via IMPULX)'
          : 'Ready for pickup after store confirmation',
      notes: 'Booked directly via IMPULX Hold & Speak button',
      orderSource: 'IMPULX AI Voice/Text',
      deliveryInstructions: draft.deliveryInstructions || '',
      paymentMethod: draft.paymentMethod || 'upi',
      paymentStatus: 'payment_initiated',
      qrReference: `IMPULX-${invoiceNumber}`,
      qrCodeDataUrl: orderQrDataUrl,
      idempotencyKey,
      statusHistory: [
        {
          status: 'request_sent',
          timestamp: nowTime,
          note: `Booked directly via IMPULX button (${invoiceNumber})`,
        },
      ],
    };

    const invoice: InvoiceRecord = {
      id: `inv-${Date.now()}`,
      invoiceNumber,
      orderId,
      shopId: shop.id,
      shopName: shop.name,
      customerName: newOrder.customerName,
      customerPhone: newOrder.customerPhone,
      items: orderItems,
      subtotal: draft.subtotal,
      discount: draft.discount || 0,
      tax: draft.tax || 0,
      deliveryFee,
      total,
      paidAmount: 0,
      remainingKhataBalance: 0,
      orderQrDataUrl,
      paymentMethod: draft.paymentMethod || 'upi',
      paymentStatus: 'payment_initiated',
      issuedAt: new Date().toLocaleString(),
      mode: 'mode_b_home_order',
    };

    const allOrders = this.getOrders();
    allOrders.unshift(newOrder);
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(allOrders));

    const allInvoices = this.getInvoices();
    allInvoices.unshift(invoice);
    localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(allInvoices));

    this.deductShopInventoryAtomic(shop.id, draft.items, orderId, 'order_reservation');
    if (idempotencyKey) {
      this.recordIdempotencyKey(idempotencyKey);
    }

    const notif: CustomerNotification = {
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderId,
      orderNumber,
      shopId: shop.id,
      shopName: shop.name,
      customerName: newOrder.customerName,
      customerPhone: newOrder.customerPhone,
      type: 'general',
      title: `Booked Order #${orderNumber} (${invoiceNumber})`,
      messageEn: `Your items are booked from ${shop.name}. Total QR Bill: ₹${total}.`,
      messageTe: `${shop.name} నుండి మీ సరుకులు బుక్ చేయబడ్డాయి. మొత్తం QR బిల్లు: ₹${total}.`,
      messageHi: `${shop.name} से आपका सामान बुक हो गया है। कुल QR बिल: ₹${total}।`,
      voiceTextEn: `Your items are booked from ${shop.name}. Total bill is ${total} rupees.`,
      voiceTextTe: `${shop.name} నుండి మీ సరుకులు బుక్ చేయబడ్డాయి.`,
      voiceTextHi: `${shop.name} से आपका सामान बुक हो गया है।`,
      timestamp: nowTime,
      isRead: false,
      verifiedByVoice: true,
    };
    const existingNotifs = this.getCustomerNotifications();
    localStorage.setItem(
      STORAGE_KEYS.CUSTOMER_NOTIFICATIONS,
      JSON.stringify([notif, ...existingNotifs].slice(0, 35))
    );

    this.notify();

    return { order: newOrder, invoice, orderQrDataUrl, spotPayQrDataUrl };
  }

  // SHARED LIVE SHOP BASKET SYNC (ShopDetailPage <-> 24/7 IMPULX AI)
  public getShopBasket(shopId: string): Record<string, number> {
    try {
      const raw = localStorage.getItem('impulx_live_baskets_v1');
      if (!raw) return {};
      const all = JSON.parse(raw) as Record<string, Record<string, number>>;
      return all[shopId] || {};
    } catch {
      return {};
    }
  }

  public setShopBasket(
    shopId: string,
    basket: Record<string, number>,
    source: 'shop_page' | 'ai_widget' = 'shop_page'
  ) {
    try {
      const raw = localStorage.getItem('impulx_live_baskets_v1');
      const all: Record<string, Record<string, number>> = raw ? JSON.parse(raw) : {};
      all[shopId] = basket;
      localStorage.setItem('impulx_live_baskets_v1', JSON.stringify(all));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('impulx:basket-sync', { detail: { shopId, basket, source } })
        );
      }
    } catch { }
  }

  // CLOUD REALTIME SYNC HELPERS (Supabase Postgres -> Local Dashboard State)
  public syncCloudOrders(cloudOrders: Order[]): number {
    if (!cloudOrders || cloudOrders.length === 0) return 0;
    const localAll = this.getOrders();
    const byId = new Map(localAll.map((o) => [o.id, o]));
    let addedCount = 0;

    for (const cloud of cloudOrders) {
      const existing = byId.get(cloud.id);
      if (!existing) {
        byId.set(cloud.id, cloud);
        addedCount += 1;
      } else {
        byId.set(cloud.id, {
          ...existing,
          ...cloud,
          qrCodeDataUrl: existing.qrCodeDataUrl || cloud.qrCodeDataUrl,
          qrReference: existing.qrReference || cloud.qrReference,
        });
      }
    }

    const merged = Array.from(byId.values());
    // Keep newly inserted cloud orders at top
    const cloudIds = new Set(cloudOrders.map((c) => c.id));
    merged.sort((a, b) => {
      const aCloud = cloudIds.has(a.id) ? 1 : 0;
      const bCloud = cloudIds.has(b.id) ? 1 : 0;
      if (aCloud !== bCloud) return bCloud - aCloud;
      return 0;
    });

    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(merged));
    this.notify();
    return addedCount;
  }

  public syncCloudInventory(
    shopId: string,
    cloudItems: Array<{ id: string; quantity: number; status: 'in_stock' | 'low_stock' | 'out_of_stock' }>
  ) {
    if (!cloudItems || cloudItems.length === 0) return;
    const map = new Map(cloudItems.map((c) => [c.id, c]));
    const updated = this.getInventory().map((item) => {
      if (item.shopId !== shopId) return item;
      const match = map.get(item.id);
      if (!match) return item;
      return {
        ...item,
        quantity: match.quantity,
        status: match.status,
        lastUpdated: 'Synced just now',
      };
    });
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(updated));
    this.notify();
  }

  // RESET
  public resetToDemoData() {
    localStorage.setItem(STORAGE_KEYS.SHOPS, JSON.stringify(INITIAL_SHOPS));
    localStorage.setItem(STORAGE_KEYS.INVENTORY, JSON.stringify(INITIAL_INVENTORY));
    localStorage.setItem(STORAGE_KEYS.CUSTOMERS, JSON.stringify(INITIAL_CUSTOMERS));
    localStorage.setItem(STORAGE_KEYS.ORDERS, JSON.stringify(INITIAL_ORDERS));
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify(INITIAL_EXPENSES));
    localStorage.setItem(STORAGE_KEYS.TRANSACTIONS, JSON.stringify(INITIAL_TRANSACTIONS));
    localStorage.setItem(STORAGE_KEYS.KHATA, JSON.stringify(INITIAL_KHATA));
    localStorage.setItem(STORAGE_KEYS.DELIVERY_PARTNERS, JSON.stringify(INITIAL_DELIVERY_PARTNERS));
    this.notify();
  }
}

export const storage = new StorageService();

