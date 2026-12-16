import React, { useState, useEffect, useRef } from 'react';
import {
  Package,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  X,
  Check,
  RefreshCw,
  Mic,
  MicOff,
  Sparkles,
  Barcode,
  DollarSign,
  Calendar,
  Truck,
  Image as ImageIcon,
} from 'lucide-react';
import { storage } from '../../services/storageService';
import { InventoryItem, ProductCategory } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

export const InventoryManagement: React.FC = () => {
  const shop = storage.getShopById('shop-1') || storage.getShops()[0];
  const { t, language } = useLanguage();

  const [inventory, setInventory] = useState<InventoryItem[]>(() => storage.getInventory(shop.id));
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);

  // Add Product State
  const [addMethod, setAddMethod] = useState<'voice' | 'manual'>('voice');
  const [voiceInput, setVoiceInput] = useState('Add rice, 50 kilograms, purchase price 40 rupees, selling price 55 rupees');
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const wantVoiceRef = useRef(false);

  // Stop voice mic cleanly when closing modal or unmounting
  useEffect(() => {
    if (!showAddModal && wantVoiceRef.current) {
      wantVoiceRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch { }
      setIsListening(false);
    }
  }, [showAddModal]);

  useEffect(() => {
    return () => {
      wantVoiceRef.current = false;
      try {
        recognitionRef.current?.abort();
      } catch { }
    };
  }, []);

  // Auto-extraction confirmation preview state
  const [extractedPreview, setExtractedPreview] = useState<{
    productName: string;
    category: ProductCategory;
    quantity: number;
    unit: string;
    purchasePrice: number;
    price: number; // selling price
    sku: string;
    minStockLevel: number;
    supplier: string;
    expiryDate?: string;
  } | null>(null);

  // Full-Field Manual Form State
  const [manualName, setManualName] = useState('');
  const [manualCategory, setManualCategory] = useState<ProductCategory>('Groceries');
  const [manualSku, setManualSku] = useState('');
  const [manualPurchasePrice, setManualPurchasePrice] = useState<number>(40);
  const [manualSellingPrice, setManualSellingPrice] = useState<number>(55);
  const [manualQuantity, setManualQuantity] = useState<number>(50);
  const [manualUnit, setManualUnit] = useState('kg');
  const [manualMinStock, setManualMinStock] = useState<number>(10);
  const [manualSupplier, setManualSupplier] = useState('Sri Lakshmi Wholesalers');
  const [manualExpiry, setManualExpiry] = useState('');
  const [manualImageUrl, setManualImageUrl] = useState('');

  useEffect(() => {
    const update = () => setInventory(storage.getInventory(shop.id));
    const unsub = storage.subscribe(update);
    return () => unsub();
  }, [shop.id]);

  const categories: (ProductCategory | 'All')[] = [
    'All',
    'Groceries',
    'Dairy & Bread',
    'Personal Care',
    'Electrical & Hardware',
    'Snacks & Beverages',
    'Cleaning & Household',
  ];

  const filteredItems = inventory.filter((item) => {
    const matchesSearch =
      item.productName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.sku && item.sku.toLowerCase().includes(searchTerm.toLowerCase())) ||
      (item.brand && item.brand.toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesCategory = selectedCategory === 'All' || item.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleStockDelta = (itemId: string, delta: number) => {
    storage.adjustStock(itemId, delta);
  };

  const handleDeleteItem = (id: string, name: string) => {
    if (window.confirm(`Delete "${name}" from store inventory?`)) {
      storage.deleteInventoryItem(id);
    }
  };

  // Permanent Continuous Speech Recognition for Voice Entry
  const startContinuousVoiceEntry = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert('Speech Recognition is not supported on this browser. Please use Chrome or Edge.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      recognition.lang = language === 'te' ? 'te-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (e: any) => {
        let finalStr = '';
        let interimStr = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) {
            finalStr += e.results[i][0].transcript + ' ';
          } else {
            interimStr += e.results[i][0].transcript;
          }
        }
        const combined = (finalStr || interimStr).trim();
        if (combined) {
          setVoiceInput(combined);
          if (finalStr.trim()) {
            parseVoiceInputToFields(finalStr.trim());
          }
        }
      };

      recognition.onerror = (e: any) => {
        if (e?.error === 'not-allowed' || e?.error === 'service-not-allowed') {
          wantVoiceRef.current = false;
          setIsListening(false);
        }
      };

      recognition.onend = () => {
        if (wantVoiceRef.current) {
          setTimeout(() => {
            if (wantVoiceRef.current) startContinuousVoiceEntry();
          }, 220);
        } else {
          setIsListening(false);
        }
      };

      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleToggleVoiceListening = () => {
    if (isListening || wantVoiceRef.current) {
      wantVoiceRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch { }
      }
      setIsListening(false);
      return;
    }

    wantVoiceRef.current = true;
    startContinuousVoiceEntry();
  };

  // Extract structured parameters from voice input
  const parseVoiceInputToFields = (text: string) => {
    const lower = text.toLowerCase();

    // 1. Quantity extraction
    let quantity = 10;
    const qtyMatch = lower.match(/(\d+)\s*(?:kilograms|kilogram|kilos|kilo|kg|packets|packet|pieces|piece|liters|liter|l|boxes|box)?/i);
    if (qtyMatch) {
      quantity = parseInt(qtyMatch[1], 10);
    }

    // 2. Unit extraction
    let unit = 'piece';
    if (lower.includes('kilogram') || lower.includes('kilo') || lower.includes('kg') || lower.includes('బియ్యం') || lower.includes('rice') || lower.includes('चावल')) {
      unit = 'kg';
    } else if (lower.includes('packet') || lower.includes('ప్యాకెట్') || lower.includes('पैकेट')) {
      unit = 'packet';
    } else if (lower.includes('liter') || lower.includes('లీటర్') || lower.includes('लीटर') || lower.includes('oil') || lower.includes('milk')) {
      unit = 'liter';
    }

    // 3. Purchase Price
    let purchasePrice = 40;
    const purchaseMatch = lower.match(/purchase(?:\s+price)?(?:\s+is)?\s*(\d+)/i) ||
      lower.match(/కొనుగోలు\s*ధర\s*(\d+)/i) ||
      lower.match(/खरीद\s*(?:मूल्य|दाम)?\s*(\d+)/i);
    if (purchaseMatch) {
      purchasePrice = parseInt(purchaseMatch[1], 10);
    }

    // 4. Selling Price
    let sellingPrice = 55;
    const sellingMatch = lower.match(/selling(?:\s+price)?(?:\s+is)?\s*(\d+)/i) ||
      lower.match(/అమ్మకం\s*ధర\s*(\d+)/i) ||
      lower.match(/बिक्री\s*(?:मूल्य|दाम)?\s*(\d+)/i) ||
      lower.match(/(?:at|rate|price)?\s*(\d+)\s*(?:rupees|rs)/i);
    if (sellingMatch) {
      sellingPrice = parseInt(sellingMatch[1], 10);
    }

    // 5. Product Name Extraction
    let cleanName = text
      .replace(/\b(?:add|stock|inventory|purchase|selling|price|rupees|rs|kilograms|kilo|kg|packets|pieces|liters)\b/gi, '')
      .replace(/\d+/g, '')
      .replace(/[,.]/g, '')
      .trim();

    if (!cleanName || cleanName.length < 2) {
      cleanName = 'Sona Masoori Rice';
    } else {
      cleanName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
    }

    // 6. Category
    let category: ProductCategory = 'Groceries';
    if (lower.includes('soap') || lower.includes('shampoo') || lower.includes('paste')) {
      category = 'Personal Care';
    } else if (lower.includes('milk') || lower.includes('bread') || lower.includes('curd')) {
      category = 'Dairy & Bread';
    } else if (lower.includes('bulb') || lower.includes('wire') || lower.includes('switch')) {
      category = 'Electrical & Hardware';
    } else if (lower.includes('biscuit') || lower.includes('chips') || lower.includes('tea')) {
      category = 'Snacks & Beverages';
    }

    const sku = `SKU-${cleanName.substring(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    setExtractedPreview({
      productName: cleanName,
      category,
      quantity,
      unit,
      purchasePrice,
      price: sellingPrice,
      sku,
      minStockLevel: 10,
      supplier: 'Local Direct Wholesale',
    });
  };

  const handleConfirmVoiceAdd = () => {
    if (!extractedPreview) return;
    storage.addInventoryItem({
      shopId: shop.id,
      productName: extractedPreview.productName,
      category: extractedPreview.category,
      sku: extractedPreview.sku,
      purchasePrice: extractedPreview.purchasePrice,
      price: extractedPreview.price,
      quantity: extractedPreview.quantity,
      unit: extractedPreview.unit,
      minStockLevel: extractedPreview.minStockLevel,
      supplier: extractedPreview.supplier,
      status: 'in_stock',
    });
    setExtractedPreview(null);
    setShowAddModal(false);
  };

  const handleManualAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualName.trim()) return;

    storage.addInventoryItem({
      shopId: shop.id,
      productName: manualName.trim(),
      category: manualCategory,
      sku: manualSku || `SKU-${manualName.substring(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
      purchasePrice: Number(manualPurchasePrice),
      price: Number(manualSellingPrice),
      quantity: Number(manualQuantity),
      unit: manualUnit,
      minStockLevel: Number(manualMinStock),
      supplier: manualSupplier,
      expiryDate: manualExpiry || undefined,
      imageUrl: manualImageUrl || undefined,
      status: Number(manualQuantity) > 0 ? 'in_stock' : 'out_of_stock',
    });

    // Reset Form
    setManualName('');
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-3xl border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900">
            {language === 'te' ? 'సరుకుల నిల్వ & నిర్వహణ' : 'Inventory & Stock Management'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time stock counts, smart voice entry with auto-extraction, and comprehensive catalog controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowBulkModal(true)}
            className="px-3.5 py-2.5 rounded-2xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-emerald-600" />
            <span>Bulk +10 Stock</span>
          </button>

          <button
            onClick={() => {
              setExtractedPreview(null);
              setShowAddModal(true);
            }}
            className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            <span>+ Add Product (Voice / Manual)</span>
          </button>
        </div>
      </div>

      {/* Search & Categories Bar */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search product by name, brand or SKU..."
              className="w-full pl-10 pr-4 py-2 text-xs font-bold rounded-xl bg-slate-50 border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none w-full sm:w-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 font-extrabold uppercase text-[10px] text-slate-400 tracking-wider">
              <tr>
                <th className="py-3 px-4">Product Details</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">SKU</th>
                <th className="py-3 px-4">Purchase Price</th>
                <th className="py-3 px-4">Selling Price</th>
                <th className="py-3 px-4">Available Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredItems.map((item) => {
                const isOut = item.quantity <= 0;
                const isLow = !isOut && item.quantity <= item.minStockLevel;

                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-slate-900">{item.productName}</div>
                      {item.supplier && (
                        <span className="text-[10px] text-slate-400 block">Vendor: {item.supplier}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-600">{item.category}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">{item.sku || 'SKU-GEN'}</td>
                    <td className="py-3.5 px-4 font-bold text-slate-600">₹{item.purchasePrice || Math.round(item.price * 0.8)}</td>
                    <td className="py-3.5 px-4 font-black text-slate-900">₹{item.price}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => handleStockDelta(item.id, -1)}
                          className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center"
                        >
                          -
                        </button>
                        <span className="font-extrabold text-slate-900 px-1">
                          {item.quantity} {item.unit}
                        </span>
                        <button
                          onClick={() => handleStockDelta(item.id, 1)}
                          className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 font-black text-slate-700 flex items-center justify-center"
                        >
                          +
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {isOut ? (
                        <span className="text-[10px] font-black text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                          ● Out of Stock
                        </span>
                      ) : isLow ? (
                        <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                          ● Low Stock ({item.quantity})
                        </span>
                      ) : (
                        <span className="text-[10px] font-black text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                          ● In Stock
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        onClick={() => handleDeleteItem(item.id, item.productName)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD PRODUCT MODAL: SMART VOICE & FULL MANUAL FORM */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-100">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="font-black text-slate-900 text-base">Add Product to Inventory</h3>
                <p className="text-xs text-slate-500">
                  Voice recognition with auto-extraction or full-field manual form.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowAddModal(false);
                  setExtractedPreview(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switch Tabs */}
            <div className="p-3 bg-slate-50 border-b border-slate-100 flex gap-2">
              <button
                type="button"
                onClick={() => setAddMethod('voice')}
                className={`flex-1 py-2.5 rounded-2xl text-xs font-black transition flex items-center justify-center gap-2 ${
                  addMethod === 'voice'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>1. Smart Voice Entry (With Auto-Extraction)</span>
              </button>

              <button
                type="button"
                onClick={() => setAddMethod('manual')}
                className={`flex-1 py-2.5 rounded-2xl text-xs font-black transition ${
                  addMethod === 'manual'
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                <span>2. Full Manual Entry Form</span>
              </button>
            </div>

            <div className="p-6">
              {/* VOICE ENTRY MODE */}
              {addMethod === 'voice' ? (
                <div className="space-y-4">
                  {/* Microphone Action Area */}
                  <div className="p-4 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-4">
                    <div>
                      <span className="text-xs font-extrabold text-emerald-950 block">
                        Tap Microphone & Speak Product Details
                      </span>
                      <p className="text-[11px] text-emerald-800 mt-0.5">
                        Example: "Add rice, 50 kilograms, purchase price 40 rupees, selling price 55 rupees"
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleVoiceListening}
                      className={`p-3.5 rounded-2xl font-black text-xs flex items-center justify-center shadow-md transition shrink-0 ${
                        isListening
                          ? 'bg-red-500 text-white animate-pulse'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      }`}
                      title={isListening ? 'Stop listening' : 'Start microphone'}
                    >
                      {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Voice Input Transcript (or edit text directly):
                    </label>
                    <textarea
                      rows={2}
                      value={voiceInput}
                      onChange={(e) => setVoiceInput(e.target.value)}
                      className="w-full p-3 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => parseVoiceInputToFields(voiceInput)}
                    className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black transition flex items-center justify-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-400" />
                    <span>Extract Parameters & Preview Confirmation</span>
                  </button>

                  {/* AUTO-EXTRACTION CONFIRMATION FORM */}
                  {extractedPreview && (
                    <div className="p-4 bg-emerald-50/70 border-2 border-emerald-300 rounded-2xl space-y-3 text-xs text-emerald-950 animate-fadeIn">
                      <div className="flex items-center justify-between pb-2 border-b border-emerald-200">
                        <span className="font-black text-xs uppercase tracking-wider text-emerald-900">
                          Auto-Extracted Parameters Confirmation
                        </span>
                        <span className="text-[10px] font-bold bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded-full">
                          Ready to Commit
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Product Name:</label>
                          <input
                            type="text"
                            value={extractedPreview.productName}
                            onChange={(e) =>
                              setExtractedPreview({ ...extractedPreview, productName: e.target.value })
                            }
                            className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Category:</label>
                          <select
                            value={extractedPreview.category}
                            onChange={(e: any) =>
                              setExtractedPreview({ ...extractedPreview, category: e.target.value })
                            }
                            className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-bold"
                          >
                            {categories.filter((c) => c !== 'All').map((c) => (
                              <option key={c} value={c}>{c}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Quantity & Unit:</label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              value={extractedPreview.quantity}
                              onChange={(e) =>
                                setExtractedPreview({ ...extractedPreview, quantity: Number(e.target.value) })
                              }
                              className="w-1/2 p-2 rounded-lg bg-white border border-emerald-300 font-black text-slate-900"
                            />
                            <input
                              type="text"
                              value={extractedPreview.unit}
                              onChange={(e) =>
                                setExtractedPreview({ ...extractedPreview, unit: e.target.value })
                              }
                              className="w-1/2 p-2 rounded-lg bg-white border border-emerald-300 font-bold"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Purchase Price (₹):</label>
                          <input
                            type="number"
                            value={extractedPreview.purchasePrice}
                            onChange={(e) =>
                              setExtractedPreview({ ...extractedPreview, purchasePrice: Number(e.target.value) })
                            }
                            className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Selling Price (₹):</label>
                          <input
                            type="number"
                            value={extractedPreview.price}
                            onChange={(e) =>
                              setExtractedPreview({ ...extractedPreview, price: Number(e.target.value) })
                            }
                            className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-black text-emerald-900"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-emerald-800 block">Generated SKU:</label>
                          <input
                            type="text"
                            value={extractedPreview.sku}
                            onChange={(e) =>
                              setExtractedPreview({ ...extractedPreview, sku: e.target.value })
                            }
                            className="w-full p-2 rounded-lg bg-white border border-emerald-300 font-mono text-[11px]"
                          />
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={handleConfirmVoiceAdd}
                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs rounded-xl flex items-center justify-center gap-1.5 transition shadow-md mt-2"
                      >
                        <Check className="w-4 h-4" />
                        <span>Confirm & Add to Stock</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* FULL MANUAL ENTRY FORM */
                <form onSubmit={handleManualAddSubmit} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block text-slate-700 font-bold mb-1">Product Name *</label>
                    <input
                      type="text"
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="e.g. Sona Masoori Rice (25kg)"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Category</label>
                      <select
                        value={manualCategory}
                        onChange={(e: any) => setManualCategory(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white font-bold"
                      >
                        {categories.filter((c) => c !== 'All').map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1">SKU / Barcode</label>
                      <input
                        type="text"
                        value={manualSku}
                        onChange={(e) => setManualSku(e.target.value)}
                        placeholder="e.g. SKU-RICE-25KG"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Purchase Price (₹) *</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={manualPurchasePrice}
                        onChange={(e) => setManualPurchasePrice(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Selling Price (₹) *</label>
                      <input
                        type="number"
                        min="1"
                        required
                        value={manualSellingPrice}
                        onChange={(e) => setManualSellingPrice(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-black text-emerald-800"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Initial Stock *</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={manualQuantity}
                        onChange={(e) => setManualQuantity(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Unit</label>
                      <input
                        type="text"
                        value={manualUnit}
                        onChange={(e) => setManualUnit(e.target.value)}
                        placeholder="kg, packet, piece"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Min Stock Alert</label>
                      <input
                        type="number"
                        min="1"
                        value={manualMinStock}
                        onChange={(e) => setManualMinStock(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Supplier / Vendor</label>
                      <input
                        type="text"
                        value={manualSupplier}
                        onChange={(e) => setManualSupplier(e.target.value)}
                        placeholder="e.g. Sri Lakshmi Wholesale"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-700 font-bold mb-1">Expiry Date (Optional)</label>
                      <input
                        type="date"
                        value={manualExpiry}
                        onChange={(e) => setManualExpiry(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300"
                      />
                    </div>
                  </div>

                  <div className="pt-3">
                    <button
                      type="submit"
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs transition shadow-md flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>Save Product to Store Inventory</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Bulk Restock Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto">
              <RefreshCw className="w-6 h-6" />
            </div>
            <h3 className="font-black text-slate-900 text-base">Bulk Shelf Restock</h3>
            <p className="text-xs text-slate-500">
              Adds +10 stock to all low stock items automatically.
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setShowBulkModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  inventory.forEach((i) => {
                    if (i.quantity <= i.minStockLevel) {
                      storage.adjustStock(i.id, 10);
                    }
                  });
                  setShowBulkModal(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
              >
                Apply (+10 to Low Stock)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
