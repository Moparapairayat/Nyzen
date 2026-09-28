import React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AirplaneIcon } from 'phosphor-react-native/src/icons/Airplane';
import { AlarmIcon } from 'phosphor-react-native/src/icons/Alarm';
import { ArchiveIcon } from 'phosphor-react-native/src/icons/Archive';
import { ArrowCircleDownIcon } from 'phosphor-react-native/src/icons/ArrowCircleDown';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowDownIcon } from 'phosphor-react-native/src/icons/ArrowDown';
import { ArrowLeftIcon } from 'phosphor-react-native/src/icons/ArrowLeft';
import { ArrowRightIcon } from 'phosphor-react-native/src/icons/ArrowRight';
import { ArrowSquareOutIcon } from 'phosphor-react-native/src/icons/ArrowSquareOut';
import { ArrowUpIcon } from 'phosphor-react-native/src/icons/ArrowUp';
import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { ArrowsLeftRightIcon } from 'phosphor-react-native/src/icons/ArrowsLeftRight';
import { AtIcon } from 'phosphor-react-native/src/icons/At';
import { BackspaceIcon } from 'phosphor-react-native/src/icons/Backspace';
import { BankIcon } from 'phosphor-react-native/src/icons/Bank';
import { BedIcon } from 'phosphor-react-native/src/icons/Bed';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { BookmarkSimpleIcon } from 'phosphor-react-native/src/icons/BookmarkSimple';
import { BriefcaseIcon } from 'phosphor-react-native/src/icons/Briefcase';
import { CalculatorIcon } from 'phosphor-react-native/src/icons/Calculator';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CameraIcon } from 'phosphor-react-native/src/icons/Camera';
import { CarIcon } from 'phosphor-react-native/src/icons/Car';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretLeftIcon } from 'phosphor-react-native/src/icons/CaretLeft';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CellSignalFullIcon } from 'phosphor-react-native/src/icons/CellSignalFull';
import { ChartBarIcon } from 'phosphor-react-native/src/icons/ChartBar';
import { ChatCircleDotsIcon } from 'phosphor-react-native/src/icons/ChatCircleDots';
import { WhatsappLogoIcon } from 'phosphor-react-native/src/icons/WhatsappLogo';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { ChecksIcon } from 'phosphor-react-native/src/icons/Checks';
import { CircleIcon } from 'phosphor-react-native/src/icons/Circle';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { ClockCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ClockCounterClockwise';
import { CodeIcon } from 'phosphor-react-native/src/icons/Code';
import { CoffeeIcon } from 'phosphor-react-native/src/icons/Coffee';
import { CopyIcon } from 'phosphor-react-native/src/icons/Copy';
import { CpuIcon } from 'phosphor-react-native/src/icons/Cpu';
import { CreditCardIcon } from 'phosphor-react-native/src/icons/CreditCard';
import { DatabaseIcon } from 'phosphor-react-native/src/icons/Database';
import { DeviceMobileIcon } from 'phosphor-react-native/src/icons/DeviceMobile';
import { DotsNineIcon } from 'phosphor-react-native/src/icons/DotsNine';
import { DotsThreeIcon } from 'phosphor-react-native/src/icons/DotsThree';
import { DotsThreeCircleIcon } from 'phosphor-react-native/src/icons/DotsThreeCircle';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { DropIcon } from 'phosphor-react-native/src/icons/Drop';
import { EnvelopeIcon } from 'phosphor-react-native/src/icons/Envelope';
import { EnvelopeOpenIcon } from 'phosphor-react-native/src/icons/EnvelopeOpen';
import { EnvelopeSimpleIcon } from 'phosphor-react-native/src/icons/EnvelopeSimple';
import { EyeIcon } from 'phosphor-react-native/src/icons/Eye';
import { EyeSlashIcon } from 'phosphor-react-native/src/icons/EyeSlash';
import { FastForwardCircleIcon } from 'phosphor-react-native/src/icons/FastForwardCircle';
import { FileIcon } from 'phosphor-react-native/src/icons/File';
import { FileTextIcon } from 'phosphor-react-native/src/icons/FileText';
import { FingerprintIcon } from 'phosphor-react-native/src/icons/Fingerprint';
import { FlameIcon } from 'phosphor-react-native/src/icons/Flame';
import { ForkKnifeIcon } from 'phosphor-react-native/src/icons/ForkKnife';
import { FunnelIcon } from 'phosphor-react-native/src/icons/Funnel';
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix';
import { GiftIcon } from 'phosphor-react-native/src/icons/Gift';
import { GitBranchIcon } from 'phosphor-react-native/src/icons/GitBranch';
import { GlobeHemisphereWestIcon } from 'phosphor-react-native/src/icons/GlobeHemisphereWest';
import { GraduationCapIcon } from 'phosphor-react-native/src/icons/GraduationCap';
import { GridFourIcon } from 'phosphor-react-native/src/icons/GridFour';
import { HandCoinsIcon } from 'phosphor-react-native/src/icons/HandCoins';
import { HandHeartIcon } from 'phosphor-react-native/src/icons/HandHeart';
import { HeadsetIcon } from 'phosphor-react-native/src/icons/Headset';
import { HeartIcon } from 'phosphor-react-native/src/icons/Heart';
import { HouseIcon } from 'phosphor-react-native/src/icons/House';
import { ImageIcon } from 'phosphor-react-native/src/icons/Image';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { KeyIcon } from 'phosphor-react-native/src/icons/Key';
import { LaptopIcon } from 'phosphor-react-native/src/icons/Laptop';
import { LifebuoyIcon } from 'phosphor-react-native/src/icons/Lifebuoy';
import { LightningIcon } from 'phosphor-react-native/src/icons/Lightning';
import { ListBulletsIcon } from 'phosphor-react-native/src/icons/ListBullets';
import { LockIcon } from 'phosphor-react-native/src/icons/Lock';
import { LockOpenIcon } from 'phosphor-react-native/src/icons/LockOpen';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { MapPinIcon } from 'phosphor-react-native/src/icons/MapPin';
import { MapTrifoldIcon } from 'phosphor-react-native/src/icons/MapTrifold';
import { MinusCircleIcon } from 'phosphor-react-native/src/icons/MinusCircle';
import { MoneyIcon } from 'phosphor-react-native/src/icons/Money';
import { MoonIcon } from 'phosphor-react-native/src/icons/Moon';
import { PaletteIcon } from 'phosphor-react-native/src/icons/Palette';
import { PaperPlaneTiltIcon } from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import { PaperclipIcon } from 'phosphor-react-native/src/icons/Paperclip';
import { PauseCircleIcon } from 'phosphor-react-native/src/icons/PauseCircle';
import { PencilSimpleIcon } from 'phosphor-react-native/src/icons/PencilSimple';
import { PhoneIcon } from 'phosphor-react-native/src/icons/Phone';
import { PiggyBankIcon } from 'phosphor-react-native/src/icons/PiggyBank';
import { PlayCircleIcon } from 'phosphor-react-native/src/icons/PlayCircle';
import { PlusCircleIcon } from 'phosphor-react-native/src/icons/PlusCircle';
import { PulseIcon } from 'phosphor-react-native/src/icons/Pulse';
import { PushPinIcon } from 'phosphor-react-native/src/icons/PushPin';
import { QrCodeIcon } from 'phosphor-react-native/src/icons/QrCode';
import { QuestionIcon } from 'phosphor-react-native/src/icons/Question';
import { ReceiptIcon } from 'phosphor-react-native/src/icons/Receipt';
import { RocketLaunchIcon } from 'phosphor-react-native/src/icons/RocketLaunch';
import { ScanIcon } from 'phosphor-react-native/src/icons/Scan';
import { ShareNetworkIcon } from 'phosphor-react-native/src/icons/ShareNetwork';
import { ShieldIcon } from 'phosphor-react-native/src/icons/Shield';
import { ShieldCheckIcon } from 'phosphor-react-native/src/icons/ShieldCheck';
import { ShieldChevronIcon } from 'phosphor-react-native/src/icons/ShieldChevron';
import { SignInIcon } from 'phosphor-react-native/src/icons/SignIn';
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut';
import { SimCardIcon } from 'phosphor-react-native/src/icons/SimCard';
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import { SnowflakeIcon } from 'phosphor-react-native/src/icons/Snowflake';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { SquareIcon } from 'phosphor-react-native/src/icons/Square';
import { SquaresFourIcon } from 'phosphor-react-native/src/icons/SquaresFour';
import { StackIcon } from 'phosphor-react-native/src/icons/Stack';
import { StarIcon } from 'phosphor-react-native/src/icons/Star';
import { StopCircleIcon } from 'phosphor-react-native/src/icons/StopCircle';
import { StorefrontIcon } from 'phosphor-react-native/src/icons/Storefront';
import { SunIcon } from 'phosphor-react-native/src/icons/Sun';
import { TagIcon } from 'phosphor-react-native/src/icons/Tag';
import { TelevisionIcon } from 'phosphor-react-native/src/icons/Television';
import { TicketIcon } from 'phosphor-react-native/src/icons/Ticket';
import { TimerIcon } from 'phosphor-react-native/src/icons/Timer';
import { TrainIcon } from 'phosphor-react-native/src/icons/Train';
import { TranslateIcon } from 'phosphor-react-native/src/icons/Translate';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { TrendUpIcon } from 'phosphor-react-native/src/icons/TrendUp';
import { TrophyIcon } from 'phosphor-react-native/src/icons/Trophy';
import { UserIcon } from 'phosphor-react-native/src/icons/User';
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle';
import { UserPlusIcon } from 'phosphor-react-native/src/icons/UserPlus';
import { UsersIcon } from 'phosphor-react-native/src/icons/Users';
import { UsersThreeIcon } from 'phosphor-react-native/src/icons/UsersThree';
import { VaultIcon } from 'phosphor-react-native/src/icons/Vault';
import { WalletIcon } from 'phosphor-react-native/src/icons/Wallet';
import { WarningIcon } from 'phosphor-react-native/src/icons/Warning';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { WifiHighIcon } from 'phosphor-react-native/src/icons/WifiHigh';
import { WrenchIcon } from 'phosphor-react-native/src/icons/Wrench';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle';

/**
 * The app's single icon entry point.
 *
 * Icons are Phosphor, drawn with one stroke system so every screen reads as one
 * product. Each icon is imported on its own so only the icons used here end up
 * in the bundle. Screens refer to meaning ("send", "savings"), not to an icon
 * library's glyph names, so the set can change in one place.
 */

type IconWeight = 'regular' | 'bold' | 'fill' | 'duotone';

type PhosphorComponent = React.ComponentType<{
  size?: number;
  color?: string;
  weight?: 'thin' | 'light' | IconWeight;
  duotoneColor?: string;
  duotoneOpacity?: number;
  style?: StyleProp<ViewStyle>;
}>;

const ICONS = {
  // Money movement
  addMoney: PlusCircleIcon,
  send: PaperPlaneTiltIcon,
  request: ArrowCircleDownIcon,
  payment: CreditCardIcon,
  incoming: ArrowDownIcon,
  outgoing: ArrowUpIcon,
  transfer: ArrowsLeftRightIcon,
  wallet: WalletIcon,
  cash: MoneyIcon,
  qr: QrCodeIcon,
  scan: ScanIcon,

  // Services
  airtime: DeviceMobileIcon,
  bankAccount: BankIcon,
  card: CreditCardIcon,
  billPay: ReceiptIcon,
  education: GraduationCapIcon,
  loan: HandCoinsIcon,
  remittance: GlobeHemisphereWestIcon,
  investment: TrendUpIcon,
  microfinance: UsersThreeIcon,
  savings: PiggyBankIcon,
  mfs: SimCardIcon,
  donation: HandHeartIcon,
  giftCard: GiftIcon,
  vault: VaultIcon,
  store: StorefrontIcon,
  more: DotsThreeIcon,
  moreCircle: DotsThreeCircleIcon,

  // Benefits
  coupons: TicketIcon,
  rewards: TrophyIcon,
  tag: TagIcon,
  sparkle: SparkleIcon,
  lightning: LightningIcon,
  flame: FlameIcon,
  star: StarIcon,
  bookmark: BookmarkSimpleIcon,
  heart: HeartIcon,

  // Navigation
  home: HouseIcon,
  history: ClockCounterClockwiseIcon,
  statement: FileTextIcon,
  profile: UserIcon,
  arrowLeft: ArrowLeftIcon,
  arrowRight: ArrowRightIcon,
  chevronLeft: CaretLeftIcon,
  chevronRight: CaretRightIcon,
  chevronDown: CaretDownIcon,
  external: ArrowSquareOutIcon,
  close: XIcon,
  apps: SquaresFourIcon,
  grid: GridFourIcon,
  list: ListBulletsIcon,
  layers: StackIcon,

  // Status
  check: CheckIcon,
  checkCircle: CheckCircleIcon,
  checkDouble: ChecksIcon,
  closeCircle: XCircleIcon,
  minusCircle: MinusCircleIcon,
  alertCircle: WarningCircleIcon,
  warning: WarningIcon,
  info: InfoIcon,
  help: QuestionIcon,
  support: LifebuoyIcon,
  clock: ClockIcon,
  timer: TimerIcon,
  alarm: AlarmIcon,
  calendar: CalendarBlankIcon,
  refresh: ArrowClockwiseIcon,
  sync: ArrowsClockwiseIcon,
  pulse: PulseIcon,
  play: PlayCircleIcon,
  pause: PauseCircleIcon,
  stop: StopCircleIcon,
  fastForward: FastForwardCircleIcon,
  circle: CircleIcon,
  square: SquareIcon,

  // Security
  shield: ShieldIcon,
  shieldCheck: ShieldCheckIcon,
  shieldHalf: ShieldChevronIcon,
  lock: LockIcon,
  lockOpen: LockOpenIcon,
  key: KeyIcon,
  fingerprint: FingerprintIcon,
  eye: EyeIcon,
  eyeOff: EyeSlashIcon,
  logIn: SignInIcon,
  logOut: SignOutIcon,

  // People & contact
  users: UsersIcon,
  userPlus: UserPlusIcon,
  userCircle: UserCircleIcon,
  phone: PhoneIcon,
  mail: EnvelopeIcon,
  mailOpen: EnvelopeOpenIcon,
  mailUnread: EnvelopeSimpleIcon,
  at: AtIcon,
  chat: ChatCircleDotsIcon,
  whatsapp: WhatsappLogoIcon,
  headset: HeadsetIcon,
  bell: BellIcon,

  // Actions & tools
  edit: PencilSimpleIcon,
  copy: CopyIcon,
  share: ShareNetworkIcon,
  download: DownloadSimpleIcon,
  trash: TrashIcon,
  search: MagnifyingGlassIcon,
  filter: FunnelIcon,
  options: SlidersHorizontalIcon,
  settings: GearSixIcon,
  attach: PaperclipIcon,
  camera: CameraIcon,
  image: ImageIcon,
  backspace: BackspaceIcon,
  keypad: DotsNineIcon,
  calculator: CalculatorIcon,
  language: TranslateIcon,
  palette: PaletteIcon,
  moon: MoonIcon,
  sun: SunIcon,
  wrench: WrenchIcon,

  // Content & system
  file: FileIcon,
  archive: ArchiveIcon,
  book: BookOpenIcon,
  briefcase: BriefcaseIcon,
  chart: ChartBarIcon,
  branch: GitBranchIcon,
  code: CodeIcon,
  server: DatabaseIcon,
  chip: CpuIcon,
  rocket: RocketLaunchIcon,
  cellular: CellSignalFullIcon,
  wifi: WifiHighIcon,
  laptop: LaptopIcon,
  tv: TelevisionIcon,
  pin: PushPinIcon,
  location: MapPinIcon,
  map: MapTrifoldIcon,

  // Bill categories
  airplane: AirplaneIcon,
  bed: BedIcon,
  cafe: CoffeeIcon,
  car: CarIcon,
  restaurant: ForkKnifeIcon,
  snow: SnowflakeIcon,
  train: TrainIcon,
  water: DropIcon,
} satisfies Record<string, PhosphorComponent>;

export type AppIconName = keyof typeof ICONS;

/** Legacy Ionicons glyph names, still used by API payloads and screen configs. */
export type IoniconName = keyof typeof Ionicons.glyphMap;

// Screens and API-provided icon names both resolve to a meaning, so icons stay
// correct whatever the backend sends.
const BY_SCREEN: Record<string, AppIconName> = {
  AddMoneyScreen: 'addMoney',
  SendMoneyScreen: 'send',
  PaymentScreen: 'payment',
  RequestMoneyScreen: 'request',
  AirtimeRechargeScreen: 'airtime',
  BankAccountOpeningScreen: 'bankAccount',
  VirtualCardsScreen: 'card',
  BankTransferScreen: 'transfer',
  BillPayScreen: 'billPay',
  EducationFeeScreen: 'education',
  LoanScreen: 'loan',
  RemittanceScreen: 'remittance',
  InvestmentScreen: 'investment',
  MicroFinanceScreen: 'microfinance',
  SavingsScreen: 'savings',
  MfsScreen: 'mfs',
  DonationScreen: 'donation',
  GiftScreen: 'giftCard',
  RewardsScreen: 'rewards',
  TransactionHistoryScreen: 'history',
  StatementScreen: 'statement',
  ScanQrCodeScreen: 'qr',
  MyQrCodeScreen: 'qr',
};

const BY_IONICON: Record<string, AppIconName> = {
  'add-circle': 'addMoney',
  'add-circle-outline': 'addMoney',
  'airplane-outline': 'airplane',
  'alarm-outline': 'alarm',
  alert: 'alertCircle',
  'alert-circle': 'alertCircle',
  'alert-circle-outline': 'alertCircle',
  'apps-outline': 'apps',
  'archive-outline': 'archive',
  'arrow-back': 'arrowLeft',
  'arrow-down': 'incoming',
  'arrow-down-circle-outline': 'request',
  'arrow-down-outline': 'incoming',
  'arrow-forward': 'arrowRight',
  'arrow-forward-outline': 'arrowRight',
  'arrow-up': 'outgoing',
  'arrow-up-outline': 'outgoing',
  'at-outline': 'at',
  'attach-outline': 'attach',
  'backspace-outline': 'backspace',
  'bed-outline': 'bed',
  'book-outline': 'book',
  bookmark: 'bookmark',
  'bookmark-outline': 'bookmark',
  'briefcase-outline': 'briefcase',
  'build-outline': 'wrench',
  'business-outline': 'bankAccount',
  cafe: 'cafe',
  'cafe-outline': 'cafe',
  'calculator-outline': 'calculator',
  'calendar-outline': 'calendar',
  'call-outline': 'phone',
  'camera-outline': 'camera',
  'car-outline': 'car',
  card: 'card',
  'card-outline': 'card',
  'cash-outline': 'cash',
  cellular: 'cellular',
  'cellular-outline': 'cellular',
  'chatbox-ellipses-outline': 'chat',
  'chatbubble-ellipses-outline': 'chat',
  checkmark: 'check',
  'checkmark-circle': 'checkCircle',
  'checkmark-circle-outline': 'checkCircle',
  'checkmark-done-outline': 'checkDouble',
  'chevron-back': 'chevronLeft',
  'chevron-down': 'chevronDown',
  'chevron-forward': 'chevronRight',
  close: 'close',
  'close-circle': 'closeCircle',
  'close-circle-outline': 'closeCircle',
  code: 'code',
  'color-palette-outline': 'palette',
  'copy-outline': 'copy',
  create: 'edit',
  'create-outline': 'edit',
  'document-outline': 'file',
  'document-text-outline': 'statement',
  'download-outline': 'download',
  'ellipse-outline': 'circle',
  'ellipsis-horizontal': 'more',
  'ellipsis-horizontal-circle': 'moreCircle',
  eye: 'eye',
  'eye-outline': 'eye',
  'eye-off': 'eyeOff',
  'eye-off-outline': 'eyeOff',
  'filter-outline': 'filter',
  'finger-print': 'fingerprint',
  'finger-print-outline': 'fingerprint',
  'flame-outline': 'flame',
  'flash-outline': 'lightning',
  'gift-outline': 'giftCard',
  'git-branch-outline': 'branch',
  'globe-outline': 'remittance',
  'grid-outline': 'grid',
  'hand-right-outline': 'request',
  'hardware-chip-outline': 'chip',
  'headset-outline': 'headset',
  'heart-circle-outline': 'donation',
  'heart-outline': 'donation',
  'help-buoy-outline': 'support',
  'help-circle-outline': 'help',
  home: 'home',
  'home-outline': 'home',
  image: 'image',
  'information-circle-outline': 'info',
  'key-outline': 'key',
  'keypad-outline': 'keypad',
  'language-outline': 'language',
  'laptop-outline': 'laptop',
  'layers-outline': 'layers',
  list: 'list',
  'location-outline': 'location',
  'lock-closed': 'lock',
  'lock-closed-outline': 'lock',
  'lock-open-outline': 'lockOpen',
  'log-in-outline': 'logIn',
  'log-out-outline': 'logOut',
  'mail-open-outline': 'mailOpen',
  'mail-outline': 'mail',
  'mail-unread-outline': 'mailUnread',
  'map-outline': 'map',
  moon: 'moon',
  'moon-outline': 'moon',
  notifications: 'bell',
  'notifications-outline': 'bell',
  open: 'external',
  'open-outline': 'external',
  options: 'options',
  'options-outline': 'options',
  'paper-plane': 'send',
  'pause-circle': 'pause',
  'people-outline': 'users',
  'person-add-outline': 'userPlus',
  'person-circle-outline': 'userCircle',
  'person-outline': 'profile',
  'phone-portrait-outline': 'airtime',
  pin: 'pin',
  'pin-outline': 'pin',
  'play-circle': 'play',
  'play-forward-circle-outline': 'fastForward',
  'pricetag-outline': 'tag',
  'pricetags-outline': 'tag',
  'pulse-outline': 'pulse',
  'qr-code-outline': 'qr',
  'radio-button-off': 'circle',
  'receipt-outline': 'billPay',
  refresh: 'refresh',
  'refresh-circle': 'refresh',
  'refresh-outline': 'refresh',
  'remove-circle-outline': 'minusCircle',
  restaurant: 'restaurant',
  'rocket-outline': 'rocket',
  'save-outline': 'savings',
  'scan-outline': 'scan',
  'school-outline': 'education',
  search: 'search',
  'search-outline': 'search',
  send: 'send',
  'send-outline': 'send',
  'server-outline': 'server',
  'settings-outline': 'settings',
  'share-social-outline': 'share',
  'shield-checkmark': 'shieldCheck',
  'shield-checkmark-outline': 'shieldCheck',
  'shield-half-outline': 'shieldHalf',
  'shield-outline': 'shield',
  'snow-outline': 'snow',
  sparkles: 'sparkle',
  'sparkles-outline': 'sparkle',
  'square-outline': 'square',
  star: 'star',
  'star-outline': 'star',
  'stats-chart-outline': 'chart',
  'stop-circle-outline': 'stop',
  'storefront-outline': 'store',
  'sunny-outline': 'sun',
  'swap-horizontal-outline': 'transfer',
  sync: 'sync',
  'sync-outline': 'sync',
  time: 'clock',
  'time-outline': 'clock',
  'timer-outline': 'timer',
  'train-outline': 'train',
  'trash-outline': 'trash',
  'trending-up-outline': 'investment',
  'trophy-outline': 'rewards',
  tv: 'tv',
  'tv-outline': 'tv',
  wallet: 'wallet',
  'wallet-outline': 'wallet',
  warning: 'warning',
  'warning-outline': 'warning',
  water: 'water',
  'water-outline': 'water',
  'wifi-outline': 'wifi',
};

// Ionicons glyphs without the "-outline" suffix are solid, except these line
// glyphs (arrows, chevrons, ticks), which have no separate outline version.
const LINE_GLYPHS = new Set([
  'arrow-back',
  'arrow-down',
  'arrow-forward',
  'arrow-up',
  'checkmark',
  'chevron-back',
  'chevron-down',
  'chevron-forward',
  'close',
  'code',
  'list',
  'open',
  'refresh',
  'search',
  'sync',
]);

/**
 * Keeps the visual intent of a legacy glyph: solid stays solid, line glyphs
 * stay crisp, and outline icons get the duotone treatment once they are large
 * enough for the tint to read (below that, a plain stroke is cleaner).
 */
function weightForIonicon(ionicon: string | undefined, size: number): IconWeight {
  if (!ionicon || ionicon.endsWith('-outline')) return size >= 18 ? 'duotone' : 'regular';
  if (LINE_GLYPHS.has(ionicon)) return 'bold';
  return 'fill';
}

export function resolveIconName(options: { screen?: string; ionicon?: string }): AppIconName | undefined {
  if (options.screen && BY_SCREEN[options.screen]) return BY_SCREEN[options.screen];
  if (options.ionicon && BY_IONICON[options.ionicon]) return BY_IONICON[options.ionicon];
  return undefined;
}

type AppIconProps = {
  /** A meaning from the icon map. */
  name?: AppIconName;
  /** Resolve from a navigation target when no name is given. */
  screen?: string;
  /** Resolve from a legacy Ionicons name (e.g. from the API). */
  ionicon?: string;
  size?: number;
  color: string;
  /** Defaults to duotone for named icons; legacy names keep their solid/outline style. */
  weight?: IconWeight;
  duotoneColor?: string;
  duotoneOpacity?: number;
  style?: StyleProp<ViewStyle>;
};

export function AppIcon({
  name,
  screen,
  ionicon,
  size = 24,
  color,
  weight,
  duotoneColor,
  duotoneOpacity = 0.22,
  style,
}: AppIconProps) {
  const resolved = name ?? resolveIconName({ screen, ionicon });

  if (!resolved) {
    // Unknown icon from the backend: keep showing something sensible.
    return <Ionicons name={(ionicon || 'ellipse-outline') as IoniconName} size={size} color={color} style={style} />;
  }

  const Icon = ICONS[resolved] as PhosphorComponent;
  return (
    <Icon
      size={size}
      color={color}
      weight={weight ?? (name || screen ? 'duotone' : weightForIonicon(ionicon, size))}
      duotoneColor={duotoneColor ?? color}
      duotoneOpacity={duotoneOpacity}
      style={style}
    />
  );
}
