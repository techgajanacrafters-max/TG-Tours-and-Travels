export const GOLD = '#D4AF37';
export const MAROON = '#BE185D';
export const NAVY = '#1B1464';
export const CREAM = '#F8FAFF';
export const PAGE_WIDTH = 794;
export const PAGE_HEIGHT = 1123;
export const MAX_READABLE_PRICE_ROWS = 20;

let idc = 0;
export const uid = (): string => `id_${Date.now()}_${idc++}`;

export const withIds = <T extends Record<string, unknown>>(arr: T[]): (T & { id: string })[] =>
  arr.map((v) => ({ id: uid(), ...v }));

export type CoverData = {
  logo: string | null;
  bgImage?: string | null;
  headerTag?: string;
  destination: string;
  subtitle?: string;
  nights: number | string;
  days: number | string;
  tagline: string;
  seatsLabel?: string;
  img1: string | null;
  img2: string | null;
  img3: string | null;
};

export type WhyItem = {
  id: string;
  title: string;
  desc: string;
};

export type ActivityItem = {
  id: string;
  text: string;
};

export type DayItinerary = {
  id: string;
  dayNumber: number;
  title: string;
  activitiesHeading?: string;
  activities: ActivityItem[];
  highlightsHeading?: string;
  highlights?: ActivityItem[];
  showHighlights?: boolean;
  imgTop: string | null;
  imgBottom: string | null;
};

export type TextItem = {
  id: string;
  text: string;
};

export type PriceRow = {
  id: string;
  persons: string;
  rate: string;
  rooms: string;
  vehicle: string;
};

export type GalleryItem = {
  id: string;
  img: string | null;
  name?: string;
};

export type PaymentCharge = {
  id: string;
  window: string;
  charge: string;
};

export type PaymentDetails = {
  bankName: string;
  accountName: string;
  accountNo: string;
  ifsc: string;
  branch: string;
  phone: string;
  upi: string;
  qr: string | null;
  rating: number | string;
  testimonial: string;
};

export type TransportType = 'airplane' | 'bus' | 'train';

export type AirplaneDetails = {
  airlineName: string;
  airlineLogo: string | null;
  flightNumber: string;
  passengerName: string;
  pnr: string;
  fromAirport: string;
  toAirport: string;
  departureDate: string;
  departureTime: string;
  arrivalDate: string;
  arrivalTime: string;
  terminal: string;
  gate: string;
  seatNumber: string;
  cabinClass: string;
  baggageAllowance: string;
  status: string;
  additionalInfo: string;
};

export type BusDetails = {
  operatorName: string;
  operatorLogo: string | null;
  passengerName: string;
  ticketNumber: string;
  pnr: string;
  fromLocation: string;
  toLocation: string;
  boardingPoint: string;
  droppingPoint: string;
  journeyDate: string;
  boardingTime: string;
  arrivalTime: string;
  busType: string;
  seatNumber: string;
  boardingAddress: string;
  contactInfo: string;
  additionalInfo: string;
};

export type TrainLegDetails = {
  id?: string;
  routeTitle: string;
  description: string;
  trainNumber: string;
  trainName: string;
  passengerName?: string;
  pnrNumber?: string;
  fromStation?: string;
  toStation?: string;
  journeyDate?: string;
  departureStation: string;
  departureTime: string;
  arrivalTime?: string;
  coachNumber?: string;
  seatNumber?: string;
  trainClass: string;
  boardingStation?: string;
  boardingTime?: string;
  ticketStatus?: string;
  ticketInfo: string;
  boardingRoute: string;
  includedLabel: string;
  additionalInfo?: string;
};

export type TrainDetails = {
  transportType?: TransportType;
  airplane?: AirplaneDetails;
  bus?: BusDetails;
  dayRange: string;
  dayLabel: string;
  journeyTitle: string;
  journeyPoints: TextItem[];
  onward: TrainLegDetails;
  returnLeg: TrainLegDetails;
  onwardTickets?: TrainLegDetails[];
  returnTickets?: TrainLegDetails[];
};

export type AboutHighlightItem = {
  id: string;
  title: string;
  desc: string;
};

export type AboutContactData = {
  pageTag?: string;
  headline: string;
  secondaryHeadline?: string;
  description: string;
  tagline: string;
  highlights: AboutHighlightItem[];
  phone: string;
  showPhone: boolean;
  whatsapp: string;
  showWhatsapp: boolean;
  instagram: string;
  showInstagram: boolean;
  website: string;
  showWebsite: boolean;
  email: string;
  showEmail: boolean;
  address: string;
  showAddress: boolean;
  photos: GalleryItem[];
  brandName: string;
  closingHeadline: string;
  closingTagline: string;
  closingCta?: string;
};

export type PageVisibility = Record<PageKey, boolean>;

export type BrochureData = {
  cover: CoverData;
  whyHeading?: string;
  why: WhyItem[];
  itineraryHeading?: string;
  days: DayItinerary[];
  inclusionsHeading?: string;
  inclusions: TextItem[];
  exclusions: TextItem[];
  priceHeading?: string;
  priceRows: PriceRow[];
  priceNotes: TextItem[];
  transportHeading?: string;
  train?: TrainDetails;
  galleryHeading?: string;
  gallery: GalleryItem[];
  advancePct: number | string;
  termsHeading?: string;
  terms: TextItem[];
  paymentCharges: PaymentCharge[];
  cancellation: TextItem[];
  paymentHeading?: string;
  payment: PaymentDetails;
  about?: AboutContactData;
  pageVisibility?: PageVisibility;
};

export type PageKey =
  | 'cover'
  | 'why'
  | 'days'
  | 'incl'
  | 'price'
  | 'train'
  | 'gallery'
  | 'terms'
  | 'payment'
  | 'about';

export const DEFAULT_GALLERY_IMAGES = [
  { name: 'c1.jpeg', url: '/package-builder/gallery/c1.jpeg' },
  { name: 'c2.jpeg', url: '/package-builder/gallery/c2.jpeg' },
  { name: 'c3.jpeg', url: '/package-builder/gallery/c3.jpeg' },
  { name: 'c4.jpeg', url: '/package-builder/gallery/c4.jpeg' },
  { name: 'c5.jpeg', url: '/package-builder/gallery/c5.jpeg' },
  { name: 'c6.jpeg', url: '/package-builder/gallery/c6.jpeg' },
  { name: 'c7.jpeg', url: '/package-builder/gallery/c7.jpeg' },
  { name: 'c8.jpeg', url: '/package-builder/gallery/c8.jpeg' },
];

export const buildDefaultGallery = (): GalleryItem[] =>
  DEFAULT_GALLERY_IMAGES.map((item) => ({
    id: uid(),
    img: item.url,
    name: item.name,
  }));

export const defaultAirplaneDetails = (): AirplaneDetails => ({
  airlineName: '',
  airlineLogo: null,
  flightNumber: '',
  passengerName: '',
  pnr: '',
  fromAirport: '',
  toAirport: '',
  departureDate: '',
  departureTime: '',
  arrivalDate: '',
  arrivalTime: '',
  terminal: '',
  gate: '',
  seatNumber: '',
  cabinClass: '',
  baggageAllowance: '',
  status: '',
  additionalInfo: '',
});

export const defaultBusDetails = (): BusDetails => ({
  operatorName: '',
  operatorLogo: null,
  passengerName: '',
  ticketNumber: '',
  pnr: '',
  fromLocation: '',
  toLocation: '',
  boardingPoint: '',
  droppingPoint: '',
  journeyDate: '',
  boardingTime: '',
  arrivalTime: '',
  busType: '',
  seatNumber: '',
  boardingAddress: '',
  contactInfo: '',
  additionalInfo: '',
});

export const createEmptyTrainLeg = (): TrainLegDetails => ({
  id: uid(),
  routeTitle: '',
  description: '',
  trainNumber: '',
  trainName: '',
  departureStation: '',
  departureTime: '',
  trainClass: '',
  ticketInfo: '',
  boardingRoute: '',
  includedLabel: '',
});

export const getOnwardTickets = (t: TrainDetails): TrainLegDetails[] =>
  Array.isArray(t.onwardTickets) ? t.onwardTickets : [t.onward];

export const getReturnTickets = (t: TrainDetails): TrainLegDetails[] =>
  Array.isArray(t.returnTickets) ? t.returnTickets : [t.returnLeg];

export const defaultTrainDetails = (): TrainDetails => {
  const onward = createEmptyTrainLeg();
  const returnLeg = createEmptyTrainLeg();
  return {
    transportType: 'train',
    airplane: defaultAirplaneDetails(),
    bus: defaultBusDetails(),
    dayRange: '',
    dayLabel: '',
    journeyTitle: '',
    journeyPoints: [],
    onward,
    returnLeg,
    onwardTickets: [{ ...onward, id: uid() }],
    returnTickets: [{ ...returnLeg, id: uid() }],
  };
};

export const defaultAboutContactData = (): AboutContactData => ({
  pageTag: 'About Us & Contact',
  headline: "Going the Extra Mile So You Don't Have To...",
  secondaryHeadline: 'Crafted Journeys With Care',
  description:
    'Your journey matters to us. We bring together trusted travel services, thoughtful planning and memorable experiences.',
  tagline: 'Your Journey Our Responsibilities…',
  highlights: withIds([
    { title: 'Trusted Travel Services', desc: 'Transparent planning and reliable on-ground execution.' },
    { title: 'Personalised Planning', desc: 'Itineraries tailored around your group and travel pace.' },
    { title: '24/7 Customer Support', desc: 'Dedicated assistance before, during, and after your trip.' },
    { title: 'Memorable Experiences', desc: 'Curated stays, scenic routes, and seamless transfers.' },
  ]),
  phone: '+91 80985 94364',
  showPhone: true,
  whatsapp: '+91 80985 94364',
  showWhatsapp: true,
  instagram: 'https://www.instagram.com/tgtoursandtravels',
  showInstagram: true,
  website: 'www.tgtoursandtravels.com',
  showWebsite: true,
  email: 'info@tgtoursandtravels.com',
  showEmail: true,
  address: 'Inside Techgajana Campus, Thiruvalluvar Street, Near MGR Statue, Villianur, Puducherry - 605110',
  showAddress: true,
  photos: [],
  brandName: 'TG Tours and Travels',
  closingHeadline: 'Ready for Your Next Adventure?',
  closingTagline: 'Let us plan a seamless, unforgettable trip for you and your group.',
  closingCta: 'Reach out today to reserve your seats',
});

export const defaultPageVisibility = (): PageVisibility => ({
  cover: true,
  why: true,
  days: true,
  incl: true,
  price: true,
  train: true,
  gallery: true,
  terms: true,
  payment: true,
  about: true,
});

export const isPageVisible = (
  data: Pick<BrochureData, 'pageVisibility'>,
  key: PageKey,
): boolean => data.pageVisibility?.[key] !== false;

export const defaultData = (): BrochureData => ({
  cover: {
    logo: null,
    bgImage: null,
    headerTag: 'Special Batch',
    destination: 'VAGAMON',
    subtitle: 'GROUP TRIP',
    nights: 2,
    days: 3,
    tagline: 'Your Journey Our Responsibilities…',
    seatsLabel: 'Limited Seats Available!',
    img1: null,
    img2: null,
    img3: null,
  },
  whyHeading: 'Why Travel With Us?',
  why: withIds([
    { title: '2+ Years Experience', desc: 'Trusted operational team that plans and executes trips end-to-end.' },
    { title: 'We Listen First', desc: 'Custom itineraries built around what you want — not a fixed package.' },
    { title: 'Local Expert Guides', desc: 'Trained tour guides with deep, on-ground destination knowledge.' },
    { title: '24/7 Support', desc: 'Round-the-clock assistance before, during, and after your trip.' },
    { title: 'Safe & Worry-Free', desc: 'Every detail managed so you can relax and enjoy the journey.' },
    { title: 'Trusted by Hundreds', desc: 'Repeat customers and referrals are the backbone of our business.' },
  ]),
  itineraryHeading: 'Day-wise Itinerary',
  days: [
    {
      id: uid(),
      dayNumber: 1,
      title: 'Day 1 - Arrival & Sightseeing',
      activitiesHeading: 'Activities / Places',
      activities: withIds([
        { text: 'Arrival & Check-in' },
        { text: 'Uluppuni Tunnel' },
        { text: 'Suicide Point' },
        { text: 'Pine Forest Walk' },
      ]),
      highlightsHeading: 'Day 1 Highlights',
      highlights: withIds([
        { text: 'Scenic misty hill arrival & resort check-in' },
        { text: 'Guided sunset exploration at Pine Forest' },
      ]),
      imgTop: null,
      imgBottom: null,
    },
    {
      id: uid(),
      dayNumber: 2,
      title: 'Day 2 - Sightseeing',
      activitiesHeading: 'Activities / Places',
      activities: withIds([
        { text: 'Sunrise Viewpoint' },
        { text: 'Kurisumala Trek' },
        { text: 'Meadows & Tea Gardens' },
        { text: 'Bonfire Evening' },
      ]),
      highlightsHeading: 'Day 2 Highlights',
      highlights: withIds([
        { text: 'Early morning panoramic sunrise trek' },
        { text: 'Evening bonfire & group activities' },
      ]),
      imgTop: null,
      imgBottom: null,
    },
  ],
  inclusionsHeading: 'Inclusions & Exclusions',
  inclusions: withIds([
    { text: 'Deluxe Room Accommodation' },
    { text: 'Pick-up & Drop location' },
    { text: 'Private Cab for Entire Trip' },
    { text: 'Sightseeing as per Itinerary' },
    { text: 'Breakfast & Dinner' },
    { text: 'Driver Allowance' },
    { text: 'Fuel Charges' },
    { text: 'Toll & Parking Charges' },
    { text: 'Jeep Safari' },
    { text: 'All Applicable Taxes' },
  ]),
  exclusions: withIds([
    { text: 'Entry Tickets to Tourist Attractions' },
    { text: 'Adventure Activity Charges' },
    { text: 'Personal Expenses' },
    { text: 'Any Services Not Mentioned in Inclusions' },
  ]),
  priceHeading: '',
  priceRows: withIds([
    { persons: '2', rate: '8500', rooms: '1', vehicle: 'Sedan' },
    { persons: '4', rate: '7000', rooms: '2', vehicle: 'Innova' },
    { persons: '6', rate: '6000', rooms: '3', vehicle: '12 seater' },
    { persons: '10', rate: '5200', rooms: '5', vehicle: '21 seater' },
  ]),
  priceNotes: withIds([
    { text: 'Price may vary depending on group size and travel season.' },
    { text: 'Package can be customized to fit your needs.' },
    { text: "Everything under 'Inclusions' is provided; items under 'Exclusions' are payable separately." },
    { text: 'Price may vary depending on your location.' },
  ]),
  transportHeading: 'Transport Information',
  train: defaultTrainDetails(),
  galleryHeading: 'Our Happy Travellers',
  gallery: buildDefaultGallery(),
  advancePct: 40,
  termsHeading: 'Terms & Policies',
  terms: withIds([
    { text: 'Itinerary is subject to change due to weather conditions or unforeseen delays.' },
    { text: 'An advance payment of 40% is required to confirm the booking.' },
    { text: 'Full payment must be completed before the departure date.' },
    { text: 'Any damage caused to property or vehicle will be the liability of the guest.' },
    { text: 'TG Tours and Travels is not responsible for loss of personal belongings.' },
    { text: 'Valid ID documents must be submitted at the time of booking.' },
  ]),
  paymentCharges: withIds([
    { window: '15+ days before departure', charge: '40%' },
    { window: 'Before 24 hours', charge: '60%' },
  ]),
  cancellation: withIds([
    { text: '75% deduction for cancellations made before 7 days of departure.' },
    { text: '100% deduction for cancellations made before 3 days of departure.' },
    { text: 'No refund will be provided for no-shows.' },
    { text: 'Refund processing takes 7-10 working days.' },
  ]),
  paymentHeading: 'Payment Details',
  payment: {
    bankName: 'State Bank of India (SBI)',
    accountName: 'V. Adhithyan',
    accountNo: '42839524598',
    ifsc: 'SBIN0011733',
    branch: 'Velachery',
    phone: '+91 80985 94364',
    upi: 'tgtoursandtravels@upi',
    qr: null,
    rating: 4.9,
    testimonial: 'Best trip we ever had! Everything was perfectly organized and the guides were amazing.',
  },
  about: defaultAboutContactData(),
  pageVisibility: defaultPageVisibility(),
});

export const PAGES: { key: PageKey; label: string }[] = [
  { key: 'cover', label: 'Cover' },
  { key: 'why', label: 'Why Travel With Us' },
  { key: 'days', label: 'Itinerary' },
  { key: 'incl', label: 'Inclusions & Exclusions' },
  { key: 'price', label: 'Price Chart' },
  { key: 'train', label: 'Transport Information' },
  { key: 'gallery', label: 'Customer Gallery' },
  { key: 'terms', label: 'Terms & Policies' },
  { key: 'payment', label: 'Payment Details' },
  { key: 'about', label: 'About Us & Contact' },
];
