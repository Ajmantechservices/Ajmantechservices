export interface ProductVariant {
  name: string;
  options: string[];
}

export interface ProductSpecifications {
  wattage?: string;
  voltage?: string;
  colorTemperature?: string;
  lightColor?: string;
  material?: string;
  dimensions?: string;
  installationType?: string;
  indoorOutdoor?: 'Indoor' | 'Outdoor' | 'Indoor/Outdoor';
  ipRating?: string;
  warranty?: string;
  sku?: string;
  lumens?: string;
  lifespan?: string;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  brand: string;
  category: string;
  price: number;
  discountPrice?: number;
  stock: number;
  rating: number;
  reviewCount: number;
  images: string[];
  sku?: string;
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isSpecialOffer?: boolean;
  tags: string[];
  shortDescription: string;
  description: string;
  specifications: ProductSpecifications;
  variants?: ProductVariant[];
  includedItems?: string[];
  installationAvailable?: boolean;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  iconName: string;
  productCount: number;
  isPopular?: boolean;
}

export interface CartItem {
  productId: string;
  quantity: number;
  selectedVariant?: string;
  product: Product;
}

export interface WishlistItem {
  productId: string;
  addedAt: string;
}

export interface ServiceItem {
  id: string;
  name: string;
  slug: string;
  category: string;
  shortDesc: string;
  fullDesc: string;
  image: string;
  benefits: string[];
  process: string[];
  pricingNote: string;
  popular?: boolean;
  estimatedDuration?: string;
}

export type ServiceRequestStatus = 'new' | 'contacted' | 'scheduled' | 'in_progress' | 'completed' | 'pending' | 'approved' | 'cancelled';

export type PaymentMethod = 'bank_transfer' | 'card' | 'pay_on_delivery' | 'whatsapp' | 'ussd';

export type ProductCategory = string;

export interface ServiceRequest {
  id: string;
  userId?: string | null;
  ticketNumber: string;
  serviceId: string;
  serviceName: string;
  customerName: string;
  email: string;
  phone: string;
  state: string;
  city: string;
  address: string;
  preferredDate: string;
  preferredTimeSlot: string;
  description: string;
  imageAttachments?: string[];
  status: ServiceRequestStatus;
  createdAt: string;
  internalNotes?: string;
  assignedTechnician?: string;
}

export type OrderStatus = 'placed' | 'confirmed' | 'processing' | 'dispatched' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'pending' | 'shipped';

export interface TrackingStep {
  status: OrderStatus;
  title: string;
  description: string;
  timestamp: string;
  completed: boolean;
}

export interface OrderItem {
  productId: string;
  title: string;
  price: number;
  quantity: number;
  image: string;
  variant?: string;
  productName?: string;
  productImage?: string;
}

export interface BankTransferDetails {
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  amount: number;
  amountKobo?: number;
  currency?: string;
  expiresAt: string;
  gatewayStatus: 'pending' | 'paid' | 'expired' | 'failed' | 'abandoned';
  note?: string;
  failureReason?: string;
  assignedAt?: string;
  updatedAt?: string;
}

export interface Order {
  id: string;
  userId?: string | null;
  orderNumber: string;
  receiptNumber?: string;
  items: OrderItem[];
  customer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    state: string;
    city: string;
    notes?: string;
  };
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  deliveryAddress?: {
    fullName?: string;
    phone?: string;
    address?: string;
    streetAddress?: string;
    state?: string;
    city?: string;
  };
  subtotal: number;
  deliveryFee: number;
  discountAmount: number;
  promoCode?: string;
  appliedPromoCode?: string;
  total: number;
  totalAmount?: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'pending' | 'paid' | 'verified' | 'expired' | 'failed' | 'abandoned';
  paymentReference?: string;
  paymentChannel?: string;
  paidAt?: string;
  paymentExpiresAt?: string;
  bankTransferDetails?: BankTransferDetails;
  status: OrderStatus;
  trackingHistory: TrackingStep[];
  createdAt: string;
  estimatedDelivery?: string;
  includesInstallation?: boolean;
  installationRequested?: boolean;
  installationFee?: number;
  notes?: string;
}

export interface UserAddress {
  id: string;
  userId?: string;
  title: string;
  fullName?: string;
  fullAddress: string;
  streetAddress?: string;
  state: string;
  city: string;
  phone: string;
  isDefault: boolean;
}

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'customer' | 'admin';
  addresses: UserAddress[];
  defaultAddress?: {
    streetAddress?: string;
    city?: string;
    state?: string;
  };
  createdAt: string;
}

export interface AdminCustomerOverview {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'customer' | 'admin';
  createdAt?: string;
  addresses: UserAddress[];
  wishlistProductIds: string[];
  ordersCount: number;
}

export interface ProjectPortfolio {
  id: string;
  title: string;
  category: 'Home Wiring' | 'Lighting Installation' | 'Chandelier Installation' | 'Solar Installation' | 'CCTV Installation' | 'Commercial Projects';
  location: string;
  serviceProvided: string;
  description: string;
  image: string;
  completedYear: string;
}

export interface Review {
  id: string;
  productId: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
  verifiedPurchase: boolean;
  location?: string;
}

export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  category: 'Orders & Delivery' | 'Services & Installation' | 'Payment & Returns' | 'Products & Warranty';
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  whatsappNumber: string;
  phone: string;
  altPhone: string;
  email: string;
  address: string;
  openingHours: string;
  deliveryRates: Record<string, number>;
  defaultDeliveryFee: number;
  freeDeliveryThreshold: number;
  bankDetails: {
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch?: string;
  };
  promoCodes: {
    code: string;
    discountPercent: number;
    minOrderAmount?: number;
  }[];
  socialLinks: {
    facebook: string;
    instagram: string;
    twitter: string;
    linkedin: string;
    youtube: string;
    googleBusiness?: string;
  };
}

export type ActivityActionType =
  | 'auth'
  | 'product'
  | 'order'
  | 'service'
  | 'settings'
  | 'security';

export interface ActivityLog {
  id: string;
  timestamp: string;
  actionType: ActivityActionType;
  title: string;
  details: string;
  adminName: string;
  adminEmail: string;
  ipAddress?: string;
  userAgent?: string;
  severity: 'info' | 'success' | 'warning' | 'alert';
}

export type NewActivityLog = Omit<ActivityLog, 'id' | 'timestamp' | 'adminName' | 'adminEmail'> & {
  adminName?: string;
  adminEmail?: string;
};

export interface ProductGalleryItem {
  id: string;
  productId: string;
  imageUrl: string;
  caption?: string;
  displayOrder?: number;
  createdAt?: string;
}

export interface AdminProfile {
  id: string;
  email: string;
  fullName: string;
  role: 'admin' | 'customer';
  createdAt?: string;
}

export type ViewState =
  | 'home'
  | 'shop'
  | 'product-detail'
  | 'categories'
  | 'services'
  | 'service-detail'
  | 'service-booking'
  | 'about'
  | 'portfolio'
  | 'contact'
  | 'cart'
  | 'checkout'
  | 'order-success'
  | 'account'
  | 'reset-password'
  | 'track-order'
  | 'wishlist'
  | 'services-portal'
  | 'admin'
  | 'admin-login'
  | 'admin-signup'
  | 'admin-dashboard'
  | 'admin-products';
