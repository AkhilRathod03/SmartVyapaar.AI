import React, { useState, useEffect } from 'react';
import {
  Store,
  MapPin,
  PhoneCall,
  Clock,
  Truck,
  Building,
  ShieldCheck,
  Check,
  QrCode,
  Download,
  Printer,
  Share2,
  Copy,
  ExternalLink,
  AudioWaveform,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { qrService } from '../../services/qrService';
import { voiceBiometrics } from '../../services/voiceBiometricsService';
import { Shop, ShopkeeperVoiceProfile } from '../../types';
import { VoiceEnrollmentModal } from '../../components/shopkeeper/VoiceEnrollmentModal';

export const ShopProfilePage: React.FC = () => {
  const [shop, setShop] = useState<Shop>(
    () => storage.getShopById('shop-1') || storage.getShops()[0]
  );
  const [isSaved, setIsSaved] = useState(false);
  const [shopQRDataUrl, setShopQRDataUrl] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [voiceProfile, setVoiceProfile] = useState<ShopkeeperVoiceProfile | null>(() =>
    voiceBiometrics.getProfile(shop.id)
  );

  useEffect(() => {
    qrService.generateShopQR(shop.id, shop.name).then((res) => {
      setShopQRDataUrl(res.dataUrl);
    });
  }, [shop.id, shop.name]);

  // Form states
  const [name, setName] = useState(shop.name);
  const [ownerName, setOwnerName] = useState(shop.ownerName);
  const [phone, setPhone] = useState(shop.phone);
  const [address, setAddress] = useState(shop.address);
  const [locality, setLocality] = useState(shop.locality);
  const [openingHours, setOpeningHours] = useState(shop.openingHours);
  const [isDeliveryAvailable, setIsDeliveryAvailable] = useState(shop.isDeliveryAvailable);
  const [isPickupAvailable, setIsPickupAvailable] = useState(shop.isPickupAvailable);
  const [deliveryFee, setDeliveryFee] = useState(shop.deliveryFee);
  const [deliveryMinOrder, setDeliveryMinOrder] = useState(shop.deliveryMinOrder);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated: Shop = {
      ...shop,
      name,
      ownerName,
      phone,
      address,
      locality,
      openingHours,
      isDeliveryAvailable,
      isPickupAvailable,
      deliveryFee: Number(deliveryFee),
      deliveryMinOrder: Number(deliveryMinOrder),
    };

    storage.updateShop(updated);
    setShop(updated);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 3000);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">
          Store Profile & Settings
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure how your shop appears to nearby customers and delivery rules.
        </p>
      </div>

      {isSaved && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs font-bold flex items-center gap-2 animate-fadeIn">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>Shop settings successfully saved and updated across local discovery!</span>
        </div>
      )}

      {/* OFFICIAL STORE QR STANDEE CARD */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm p-6 space-y-4">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center font-black">
              <QrCode className="w-6 h-6 text-emerald-600" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">
                Official Store QR Standee & Smart Catalog
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Print or share this QR code for your counter. Customers can scan to order directly by voice or browse stock.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full">
              Permanent QR
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-6 pt-3 border-t border-slate-100">
          <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 shrink-0">
            {shopQRDataUrl ? (
              <img
                src={shopQRDataUrl}
                alt="Store QR Code"
                className="w-40 h-40 rounded-xl shadow-sm"
              />
            ) : (
              <div className="w-40 h-40 flex items-center justify-center text-slate-400 text-xs font-bold">
                Generating QR...
              </div>
            )}
          </div>

          <div className="space-y-3 flex-1 text-xs">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Direct Store URL:</span>
              <a
                href={qrService.getShopURL(shop.id)}
                target="_blank"
                rel="noreferrer"
                className="font-extrabold text-emerald-700 hover:underline flex items-center gap-1 mt-0.5 break-all"
              >
                <span>{qrService.getShopURL(shop.id)}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (shopQRDataUrl) {
                    const link = document.createElement('a');
                    link.href = shopQRDataUrl;
                    link.download = `${shop.name.replace(/\s+/g, '_')}_QR.png`;
                    link.click();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download QR (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  window.print();
                }}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold transition flex items-center gap-1.5 shadow-sm"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print QR Standee</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(qrService.getShopURL(shop.id));
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold transition flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedLink ? 'Copied!' : 'Copy Link'}</span>
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Order fresh groceries and essentials directly from ${shop.name} online: ${qrService.getShopURL(shop.id)}`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="px-3.5 py-2 rounded-xl bg-green-50 hover:bg-green-100 text-green-700 border border-green-200 font-bold transition flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* REGISTERED SHOPKEEPER VOICE IDENTIFICATION CARD */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white rounded-3xl border border-emerald-500/30 shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0 text-emerald-400">
            {voiceProfile ? <ShieldCheck className="w-6 h-6" /> : <AudioWaveform className="w-6 h-6" />}
          </div>
          <div>
            <h3 className="font-black text-base text-white">
              Registered Shopkeeper Voice Identification
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
              {voiceProfile
                ? `Enrolled for ${voiceProfile.shopkeeperName} (${voiceProfile.pitchHz} Hz ±${voiceProfile.pitchToleranceHz} Hz). Crowded-shop customer voices are filtered automatically.`
                : 'Enroll your voice so IMPULX AI distinguishes your commands from nearby customers and background chatter.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsVoiceModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition shrink-0 shadow-md"
        >
          {voiceProfile ? 'Manage Voiceprint & PIN' : 'Enroll Shopkeeper Voice'}
        </button>
      </div>

      <VoiceEnrollmentModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        shopId={shop.id}
        shopkeeperName={ownerName}
        onProfileUpdated={(updated) => setVoiceProfile(updated)}
      />

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 text-xs">
        <h3 className="font-bold text-slate-900 text-sm pb-2 border-b border-slate-100">
          Basic Store Information
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-slate-600 font-semibold mb-1">Store Trade Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-semibold mb-1">Owner / Operator Name</label>
            <input
              type="text"
              required
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-slate-600 font-semibold mb-1">Store Contact Phone</label>
            <input
              type="text"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-semibold mb-1">Operating Hours</label>
            <input
              type="text"
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-slate-600 font-semibold mb-1">Locality / Neighborhood</label>
            <input
              type="text"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <div>
            <label className="block text-slate-600 font-semibold mb-1">Complete Street Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
            />
          </div>
        </div>

        <h3 className="font-bold text-slate-900 text-sm pt-4 pb-2 border-b border-slate-100">
          Customer Fulfillment & Delivery Capabilities
        </h3>

        <div className="space-y-3">
          <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <input
              type="checkbox"
              checked={isPickupAvailable}
              onChange={(e) => setIsPickupAvailable(e.target.checked)}
              className="w-4 h-4 text-emerald-600 rounded"
            />
            <div>
              <span className="font-bold text-slate-900 block">Allow In-Store Customer Pickup</span>
              <span className="text-slate-400 text-[11px]">
                Customers can order on AI app and pick up ready parcels at your store counter.
              </span>
            </div>
          </label>

          <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <input
              type="checkbox"
              checked={isDeliveryAvailable}
              onChange={(e) => setIsDeliveryAvailable(e.target.checked)}
              className="w-4 h-4 text-emerald-600 rounded"
            />
            <div>
              <span className="font-bold text-slate-900 block">Enable Local Home Delivery</span>
              <span className="text-slate-400 text-[11px]">
                Your shop boys deliver parcels to nearby neighborhood homes.
              </span>
            </div>
          </label>
        </div>

        {isDeliveryAvailable && (
          <div className="grid grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block text-slate-600 font-semibold mb-1">Delivery Charge (₹)</label>
              <input
                type="number"
                min="0"
                value={deliveryFee}
                onChange={(e) => setDeliveryFee(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <div>
              <label className="block text-slate-600 font-semibold mb-1">Minimum Order for Delivery (₹)</label>
              <input
                type="number"
                min="0"
                value={deliveryMinOrder}
                onChange={(e) => setDeliveryMinOrder(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm transition shadow-sm"
          >
            Save Store Settings
          </button>
        </div>
      </form>
    </div>
  );
};

