import QRCode from 'qrcode';

export interface QRMetadata {
  type: 'shop' | 'order' | 'khata' | 'bill';
  referenceId: string;
  url: string;
  title: string;
  createdAt: string;
}

class QRService {
  /**
   * Generates a high-resolution base64 PNG data URL from any input string/URL
   */
  public async generateDataURL(data: string, options?: QRCode.QRCodeToDataURLOptions): Promise<string> {
    try {
      return await QRCode.toDataURL(data, {
        width: 400,
        margin: 2,
        color: {
          dark: '#0f172a', // Slate 900
          light: '#ffffff',
        },
        errorCorrectionLevel: 'H',
        ...options,
      });
    } catch (err) {
      console.error('Failed to generate QR Code:', err);
      // Fallback reliable QR generator URL
      return `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(data)}`;
    }
  }

  /**
   * Public Shop QR Code URL
   * When scanned by customer camera, directly opens the shop's public shopping portal
   */
  public getShopURL(shopId: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${origin}/shop/${shopId}`;
  }

  public async generateShopQR(shopId: string, shopName?: string): Promise<{ dataUrl: string; url: string }> {
    const url = this.getShopURL(shopId);
    const dataUrl = await this.generateDataURL(url);
    return { dataUrl, url };
  }

  /**
   * Completed Order QR Code URL
   * When scanned, directly opens the verified digital bill & order invoice
   */
  public getOrderURL(orderId: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${origin}/order-status/${orderId}`;
  }

  public async generateOrderQR(orderId: string): Promise<{ dataUrl: string; url: string }> {
    const url = this.getOrderURL(orderId);
    const dataUrl = await this.generateDataURL(url);
    return { dataUrl, url };
  }

  /**
   * Individual Customer Khata QR Code URL
   * When scanned, directly opens the verified Khata statement and ledger profile
   */
  public getKhataURL(customerId: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    return `${origin}/my-khata?customer=${customerId}`;
  }

  public async generateCustomerKhataQR(customerId: string): Promise<{ dataUrl: string; url: string }> {
    const url = this.getKhataURL(customerId);
    const dataUrl = await this.generateDataURL(url);
    return { dataUrl, url };
  }

  /**
   * Instant Payment Bill QR Code URL (UPI or Web Invoice)
   */
  public async generateBillPaymentQR(params: {
    shopName: string;
    phone: string;
    amount: number;
    billNumber: string;
  }): Promise<{ dataUrl: string; upiUrl: string }> {
    const cleanPhone = params.phone.replace(/[^0-9]/g, '');
    const upiUrl = `upi://pay?pa=${cleanPhone}@upi&pn=${encodeURIComponent(
      params.shopName
    )}&am=${params.amount}&cu=INR&tn=Bill%20${encodeURIComponent(params.billNumber)}`;

    const dataUrl = await this.generateDataURL(upiUrl);
    return { dataUrl, upiUrl };
  }

  /**
   * Verifiable Smart Bill QR Code with unique traceable payment reference
   */
  public async generateVerifiedBillQR(params: {
    shopName: string;
    phone: string;
    amount: number;
    billNumber: string;
  }): Promise<{ dataUrl: string; upiUrl: string; paymentReference: string }> {
    const paymentReference = `IMPX-${params.billNumber}-${Date.now().toString().slice(-4)}`;
    const cleanPhone = params.phone.replace(/[^0-9]/g, '');
    const upiUrl = `upi://pay?pa=${cleanPhone}@upi&pn=${encodeURIComponent(
      params.shopName
    )}&am=${params.amount}&cu=INR&tr=${encodeURIComponent(paymentReference)}&tn=Bill%20${encodeURIComponent(
      params.billNumber
    )}`;
    const dataUrl = await this.generateDataURL(upiUrl);
    return { dataUrl, upiUrl, paymentReference };
  }

  /**
   * Unique Remaining Khata Balance QR Code URL
   * Generated whenever a customer makes a partial payment and remaining due moves to Khata
   */
  public async generateUniqueKhataTxnQR(params: {
    customerId: string;
    khataTxnId: string;
    balanceDue: number;
    billNumber: string;
  }): Promise<{ dataUrl: string; url: string; qrReference: string }> {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
    const qrReference = `KHATA-${params.billNumber}-${params.khataTxnId.slice(-6).toUpperCase()}`;
    const url = `${origin}/my-khata?customer=${encodeURIComponent(
      params.customerId
    )}&txn=${encodeURIComponent(params.khataTxnId)}&due=${params.balanceDue}&ref=${encodeURIComponent(
      qrReference
    )}`;
    const dataUrl = await this.generateDataURL(url);
    return { dataUrl, url, qrReference };
  }
}

export const qrService = new QRService();
