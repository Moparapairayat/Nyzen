import type { ScreenConfig } from './templates';
import { extractList } from '../../services/ui/helpers';
import { userService } from '../../services/ui/user';
import type { TransactionItem } from '../../services/ui/types';

const mapHistoryItems = (data: any, listKey: string, label: string) => {
  const rows = extractList<any>(data, listKey);
  return rows.map((row) => {
    const amountRaw = row.amount ?? row.total_amount ?? row.final_amount ?? row.payable;
    const hasAmount = amountRaw !== undefined && amountRaw !== null && amountRaw !== '';
    const amount = Number(amountRaw ?? 0);
    const sign = row.trx_type === '-' ? '-' : '+';
    const reference = String(
      row.reference ?? row.trx ?? row.transaction_id ?? row.intent_id ?? row.id ?? '',
    ).trim();
    const transaction: TransactionItem = {
      trx: row.trx ?? (reference || undefined),
      trx_type: row.trx_type ?? (amount < 0 ? '-' : '+'),
      amount: Math.abs(amount),
      charge: row.charge ?? row.fee ?? undefined,
      total_amount: row.total_amount ?? row.payable ?? undefined,
      final_amount: row.final_amount ?? undefined,
      remark: row.remark ?? label.toLowerCase().replace(/\s+/g, '_'),
      details: row.details ?? row.note ?? undefined,
      status: row.status ?? row.status_text ?? undefined,
      status_text: row.status_text ?? row.status ?? undefined,
      created_at: row.created_at ?? undefined,
      created_at_diff: row.created_at_diff ?? undefined,
      note: row.note ?? undefined,
      reference: row.reference ?? (reference || undefined),
      other_data: row.other_data ?? {
        title: label,
        subtitle: row.details ?? row.status_text ?? row.status ?? undefined,
        note: row.note ?? undefined,
      },
    };
    const canFetchRemoteDetails = Boolean(row.reference ?? row.trx ?? row.transaction_id);
    return {
      title: reference ? `${label} | ${reference}` : row.title ?? label,
      subtitle: row.created_at_diff ?? row.created_at ?? row.status_text ?? row.status ?? '',
      right: hasAmount ? `${sign}$${Math.abs(amount)}` : row.status_text ?? row.status ?? '',
      tone: row.trx_type === '-' ? ('negative' as const) : ('positive' as const),
      route: 'TransactionDetailsScreen',
      routeParams: {
        txReference: reference || undefined,
        preferRemoteDetails: canFetchRemoteDetails,
        transaction,
      },
    };
  });
};

const remarkIcon = (remark?: string) => {
  switch (remark) {
    case 'add_money':
      return 'card-outline';
    case 'send_money':
      return 'send-outline';
    case 'receive_money':
      return 'download-outline';
    case 'request_money_accept':
      return 'swap-horizontal-outline';
    case 'top_up':
      return 'cellular-outline';
    case 'make_payment':
      return 'cash-outline';
    default:
      return 'wallet-outline';
  }
};

const mapTransactions = (data: any) => {
  const rows = extractList<TransactionItem>(data, 'transactions');
  return rows.map((row) => {
    const reference = String(row.reference ?? row.trx ?? '').trim();
    return {
      title: row.other_data?.title ?? row.remark ?? 'Transaction',
      subtitle: row.created_at_diff ?? row.created_at ?? '',
      right: row.amount !== undefined ? `${row.trx_type ?? ''}$${row.amount}` : '',
      tone: row.trx_type === '-' ? ('negative' as const) : ('positive' as const),
      icon: remarkIcon(row.remark),
      route: 'TransactionDetailsScreen',
      routeParams: {
        txReference: reference || undefined,
        preferRemoteDetails: Boolean(reference),
        transaction: {
          ...row,
          reference: row.reference ?? (reference || undefined),
          trx: row.trx ?? (reference || undefined),
        },
      },
    };
  });
};

const mapNotifications = (data: any) => {
  const rows = extractList<any>(data, 'notifications');
  return rows.map((row) => ({
    title: row.title ?? 'Notification',
    subtitle: row.message ?? row.details ?? '',
    right: row.created_at_diff ?? '',
    icon: 'notifications-outline',
  }));
};

const mapOffers = (data: any) => {
  const rows = extractList<any>(data, 'offers');
  return rows.map((row) => ({
    title: row.title ?? row.heading ?? 'Offer',
    subtitle: row.merchant?.name ?? row.sub_heading ?? row.description ?? '',
    right: row.discount ? `${row.discount}%` : 'Active',
    icon: 'gift-outline',
  }));
};

const mapTickets = (data: any) => {
  const rows = extractList<any>(data, 'tickets');
  return rows.map((row) => ({
    title: row.ticket ? `Ticket #${row.ticket}` : `Ticket #${row.id ?? ''}`,
    subtitle: row.subject ?? row.status_text ?? row.status ?? 'Open',
    right: row.last_reply ?? row.created_at_diff ?? '',
    icon: 'help-buoy-outline',
    route: 'TicketDetailsScreen',
    routeParams: {
      ticketId: row.ticket ?? row.id,
    },
  }));
};

const mapFaq = (data: any) => {
  const rows = extractList<any>(data, 'faq');
  return rows.map((row) => ({
    title: row.data_values?.question ?? row.question ?? 'Question',
    subtitle: row.data_values?.answer ?? row.answer ?? '',
    right: 'View',
  }));
};

const mapPolicies = (data: any) => {
  const rows = extractList<any>(data, 'policies');
  return rows.map((row) => ({
    title: row.data_values?.title ?? row.title ?? 'Policy',
    body: row.data_values?.details ?? row.details ?? '',
  }));
};

export const screenConfigs: Record<string, ScreenConfig> = {
  AddMoneyHistoryScreen: {
    title: 'Add Money History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['add-money-history'],
      queryFn: () => userService.getAddMoneyHistory(),
      mapItems: (data) => mapHistoryItems(data, 'histories', 'Add Money'),
    },
  },
  AddMoneyScreen: {
    title: 'Add Money',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Source', placeholder: 'Source' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Add Money',
  },
  AirtimeRechargeHistoryScreen: {
    title: 'Airtime Recharge History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['airtime-history'],
      queryFn: () => userService.getAirtimeHistory(),
      mapItems: (data) => mapHistoryItems(data, 'histories', 'Airtime'),
    },
  },
  AirtimeRechargeScreen: {
    title: 'Airtime Recharge',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Phone', placeholder: 'Phone' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Recharge',
  },
  BankTransferAddNewBankScreen: {
    title: 'Add Bank Account',
    subtitle: 'Add a bank account for future use when logging in for quick transfers from the app to your bank.',
    variant: 'form',
    fields: [
      { label: 'Account Name', placeholder: 'Enter account name' },
      { label: 'Account Number', placeholder: 'Enter account number', type: 'numeric' },
    ],
    primaryActionLabel: 'Save',
  },
  BankTransferHistoryScreen: {
      title: 'Bank Transfer History',
      subtitle: 'Your recent activity and updates.',
      variant: 'list',
      api: {
        queryKey: ['bank-transfer-history'],
        queryFn: () => userService.getBankTransferHistory(),
        mapItems: (data) => mapHistoryItems(data, 'histories', 'Bank Transfer'),
      },
    },
  BankTransferScreen: {
    title: 'Bank Transfer',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Bank', placeholder: 'Bank' },
      { label: 'Account Number', placeholder: 'Account Number' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Transfer',
  },
  BillPayHistoryScreen: {
    title: 'Bill Pay History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['bill-pay-history'],
      queryFn: () => userService.getBillPayHistory(),
      mapItems: (data) => mapHistoryItems(data, 'utility_bills', 'Bill Pay'),
    },
  },
  BillPayScreen: {
    title: 'Bill Pay',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Biller', placeholder: 'Biller' },
      { label: 'Account', placeholder: 'Account' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Pay Bill',
  },
  MaintenanceContentScreen: {
    title: 'Maintenance Content',
    subtitle: 'Latest information and settings.',
    variant: 'content',
  },
  MfsHistoryScreen: {
    title: 'MFS History',
    subtitle: 'Your recent MFS transfers.',
    variant: 'list',
    showSearch: true,
    filters: ['Today', 'This Week', 'This Month'],
    items: [
      {
        title: 'bKash - Cash In',
        subtitle: 'Today - Success',
        right: '+$120.00',
        tone: 'positive',
        icon: 'phone-portrait-outline',
      },
      {
        title: 'Nagad - Send',
        subtitle: 'Yesterday - Success',
        right: '-$75.00',
        tone: 'negative',
        icon: 'wallet-outline',
      },
      {
        title: 'Rocket - Cash Out',
        subtitle: '2 days ago - Pending',
        right: '-$40.00',
        tone: 'negative',
        icon: 'rocket-outline',
      },
    ],
    primaryActionLabel: 'New MFS Transfer',
    primaryActionRoute: 'MfsScreen',
    emptyState: {
      title: 'No MFS activity yet',
      subtitle: 'Your MFS transfers will appear here.',
    },
  },
  PageContentScreen: {
    title: 'Page Content',
    subtitle: 'Latest information and settings.',
    variant: 'content',
  },
  DashboardScreen: {
    title: 'Dashboard',
    subtitle: 'Wallet summary and quick actions.',
    variant: 'dashboard',
  },
  DrawerScreen: {
    title: 'Menu',
    subtitle: 'Quick access to your account.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'Dashboard', subtitle: 'Overview and activity', icon: 'home-outline' },
      { title: 'Profile & Settings', subtitle: 'Manage your account', icon: 'person-outline' },
      { title: 'Support', subtitle: 'Help center and tickets', icon: 'help-circle-outline' },
      { title: 'Logout', subtitle: 'Sign out securely', icon: 'log-out-outline' },
    ],
  },
  HomeScreen: {
    title: 'Home',
    subtitle: 'Wallet summary and quick actions.',
    variant: 'dashboard',
  },
  PromotionalOffersScreen: {
    title: 'Promotional Offers',
    subtitle: 'Active offers for your wallet.',
    variant: 'list',
    showSearch: false,
    api: {
      queryKey: ['offers'],
      queryFn: () => userService.getOffers(),
      mapItems: mapOffers,
    },
  },
  DonationHistoryScreen: {
    title: 'Donation History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['donation-history'],
      queryFn: () => userService.getDonationHistory(),
      mapItems: (data) => mapHistoryItems(data, 'donations', 'Donation'),
    },
  },
  DonationScreen: {
    title: 'Donation',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Organization', placeholder: 'Organization' },
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Message', placeholder: 'Message' },
    ],
    primaryActionLabel: 'Donate',
  },
  EducationFeeHistoryScreen: {
    title: 'Education Fee History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['education-fee-history'],
      queryFn: () => userService.getEducationFeeHistory(),
      mapItems: (data) => mapHistoryItems(data, 'education_fees', 'Education Fee'),
    },
  },
  EducationFeeScreen: {
    title: 'Education Fee',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Institute', placeholder: 'Institute' },
      { label: 'Student ID', placeholder: 'Student ID' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Pay Fee',
  },
  FaqScreen: {
    title: 'FAQ',
    subtitle: 'Answers to common questions.',
    variant: 'list',
    showSearch: false,
    api: {
      queryKey: ['faq'],
      queryFn: () => userService.getFaq(),
      mapItems: mapFaq,
    },
  },
  GiftHistoryScreen: {
    title: 'Gift Card History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['gift-card-history'],
      queryFn: () => userService.getGiftCardHistory(),
      mapItems: (data) => mapHistoryItems(data, 'gift_cards', 'Gift Card'),
    },
  },
  GiftScreen: {
    title: 'Gift Card',
    subtitle: 'Buy or send a gift card instantly.',
    variant: 'form',
    fields: [
      { label: 'Recipient', placeholder: 'Recipient' },
      { label: 'Card Brand', placeholder: 'Select brand' },
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Message', placeholder: 'Message' },
    ],
    primaryActionLabel: 'Buy Gift Card',
  },
  InvestmentHistoryScreen: {
    title: 'Investment History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['investment-history'],
      queryFn: () => userService.getInvestmentHistory(),
      mapItems: (data) => mapHistoryItems(data, 'investments', 'Investment'),
    },
  },
  InvestmentOverviewScreen: {
    title: 'Investment Overview',
    subtitle: 'Review the details below.',
    variant: 'details',
    details: [
      { label: 'Status', value: 'Pending' },
      { label: 'Reference', value: '#12345' },
    ],
    primaryActionLabel: 'Confirm Investment',
    secondaryActionLabel: 'Edit',
  },
  InvestmentScreen: {
    title: 'Investment',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Plan', placeholder: 'Plan' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Invest',
  },
  LanguageScreen: {
    title: 'Language',
    subtitle: 'Select your preferred language.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'English', subtitle: 'Default', right: 'Selected' },
      { title: 'French', subtitle: 'French' },
      { title: 'Arabic', subtitle: 'Arabic' },
    ],
  },
  LoanScreen: {
    title: 'Loan',
    subtitle: 'Apply for a quick loan like bKash.',
    variant: 'form',
    summary: {
      title: 'Available Limit',
      value: '$2,500.00',
      caption: 'Based on your last 90 days',
      badge: 'Pre-approved',
      stats: [
        { label: 'Interest', value: '2.5%' },
        { label: 'Tenure', value: '3-6 months' },
      ],
    },
    fields: [
      { label: 'Loan Amount', placeholder: 'Enter amount', type: 'numeric' },
      { label: 'Tenure', placeholder: 'Select months' },
      { label: 'Purpose', placeholder: 'Personal / Business' },
    ],
    chips: ['3 Months', '6 Months', '12 Months'],
    primaryActionLabel: 'Check Eligibility',
    primaryActionRoute: 'LoanEligibilityScreen',
    helperText: 'Final approval depends on your transaction history.',
  },
  MicroFinanceHistoryScreen: {
    title: 'Microfinance History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['microfinance-history'],
      queryFn: () => userService.getMicrofinanceHistory(),
      mapItems: (data) => mapHistoryItems(data, 'micro_finances', 'Microfinance'),
    },
  },
  MicroFinanceScreen: {
    title: 'Microfinance',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Provider', placeholder: 'Provider' },
      { label: 'Amount', placeholder: 'Amount' },
    ],
    primaryActionLabel: 'Apply',
  },
  NotificationScreen: {
    title: 'Notification',
    subtitle: 'Recent alerts and updates.',
    variant: 'list',
    showSearch: false,
    api: {
      queryKey: ['notifications'],
      queryFn: () => userService.getNotifications(),
      mapItems: mapNotifications,
    },
  },
  OnboardScreen: {
    title: 'Onboard',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Note', placeholder: 'Note' },
    ],
    primaryActionLabel: 'Continue',
  },
  PaymentHistoryScreen: {
    title: 'Make Payment History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['payment-history'],
      queryFn: () => userService.getPaymentHistory(),
      mapItems: (data) => mapHistoryItems(data, 'make_payments', 'Payment'),
    },
  },
  PaymentScreen: {
    title: 'Make Payment',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Merchant', placeholder: 'Merchant' },
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Reference', placeholder: 'Reference' },
    ],
    primaryActionLabel: 'Pay',
  },
  AppPreferencesScreen: {
    title: 'App Preferences',
    subtitle: 'Customize your app experience.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'Default Currency', subtitle: 'USD', right: 'Edit', icon: 'cash-outline' },
      { title: 'Language', subtitle: 'English', right: 'Edit', icon: 'language-outline' },
      { title: 'Theme', subtitle: 'Light', right: 'Edit', icon: 'color-palette-outline' },
    ],
  },
  ChangePinScreen: {
    title: 'Change Pin',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { key: 'current_pin', label: 'Old PIN', placeholder: 'Old PIN' },
      { key: 'pin', label: 'New PIN', placeholder: 'New PIN' },
    ],
    primaryActionLabel: 'Update PIN',
    api: {
      submit: (payload) => userService.changePin(payload as any),
    },
  },
  DeleteAccountScreen: {
    title: 'Delete Account',
    subtitle: 'Confirm before deleting your account.',
    variant: 'form',
    fields: [
      { label: 'Reason', placeholder: 'Tell us why you are leaving' },
      { label: 'Confirm PIN', placeholder: 'Enter PIN', secure: true, type: 'numeric' },
    ],
    primaryActionLabel: 'Delete Account',
    helperText: 'This action is permanent and cannot be undone.',
  },
  NotificationSettingsScreen: {
    title: 'Notification Settings',
    subtitle: 'Manage notification preferences.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'Login Alerts', subtitle: 'New sign-in warnings', right: 'On', icon: 'shield-checkmark-outline' },
      { title: 'Transactions', subtitle: 'Payments and transfers', right: 'On', icon: 'swap-horizontal-outline' },
      { title: 'Promotions', subtitle: 'Deals and offers', right: 'Off', icon: 'gift-outline' },
    ],
  },
  PrivacyScreen: {
    title: 'Privacy',
    subtitle: 'Latest information and settings.',
    variant: 'content',
    api: {
      queryKey: ['policies'],
      queryFn: () => userService.getPolicies(),
      mapContent: mapPolicies,
    },
  },
  ProfileAndSettingsScreen: {
    title: 'Profile And Settings',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Name', placeholder: 'Name' },
      { label: 'Email', placeholder: 'Email' },
      { label: 'Phone', placeholder: 'Phone' },
    ],
    primaryActionLabel: 'Continue',
  },
  ProfileEditScreen: {
    title: 'Profile Edit',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Name', placeholder: 'Name' },
      { label: 'Email', placeholder: 'Email' },
      { label: 'Phone', placeholder: 'Phone' },
    ],
    primaryActionLabel: 'Save',
  },
  ProfileInformationScreen: {
    title: 'Profile Information',
    subtitle: 'Review the details below.',
    variant: 'details',
    details: [
      { label: 'Status', value: 'Pending' },
      { label: 'Reference', value: '#12345' },
    ],
  },
  SecurityScreen: {
    title: 'Security',
    subtitle: 'Keep your account protected.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'Change PIN', subtitle: 'Update your PIN', right: 'Open', icon: 'key-outline', route: 'ChangePinScreen' },
      { title: 'Two-Factor Auth', subtitle: 'Add extra security', right: 'Enabled', icon: 'lock-closed-outline', route: 'TwoFactorSetupScreen' },
      { title: 'Biometric Login', subtitle: 'Use fingerprint', right: 'On', icon: 'finger-print-outline', route: 'SetupBiometricScreen' },
    ],
  },
  MyQrCodeScreen: {
    title: 'My Qr Code',
    subtitle: 'Scan or share your code.',
    variant: 'qr',
  },
  ScanQrCodeScreen: {
    title: 'Scan Qr Code',
    subtitle: 'Scan or share your code.',
    variant: 'qr',
  },
  RequestMoneyApproveScreen: {
    title: 'Request Money Approve',
    subtitle: 'Review the details below.',
    variant: 'details',
    details: [
      { label: 'Requester', value: 'John Doe' },
      { label: 'Amount', value: '$120' },
      { label: 'Status', value: 'Pending' },
    ],
    primaryActionLabel: 'Approve',
    secondaryActionLabel: 'Reject',
  },
  RequestMoneyHistoryScreen: {
    title: 'Request Money History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['request-money-history'],
      queryFn: () => userService.getRequestMoneyHistory(),
      mapItems: (data) => mapHistoryItems(data, 'request_moneys', 'Request Money'),
    },
  },
  RequestMoneyScreen: {
    title: 'Request Money',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Requester', placeholder: 'Requester' },
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Message', placeholder: 'Message' },
    ],
    primaryActionLabel: 'Request',
  },
  RemittanceScreen: {
    title: 'Remittance',
    subtitle: 'Send international money securely.',
    variant: 'form',
    summary: {
      title: 'Live Rate',
      value: '1 USD = 0.92 EUR',
      caption: 'Updated a few seconds ago',
      badge: 'Live',
      stats: [
        { label: 'Fee', value: '$1.50' },
        { label: 'ETA', value: '5 mins' },
      ],
    },
    fields: [
      { label: 'Recipient Name', placeholder: 'Enter recipient name' },
      { label: 'Destination Country', placeholder: 'Select country' },
      { label: 'Amount', placeholder: 'Enter amount', type: 'numeric' },
    ],
    chips: ['USD', 'EUR', 'GBP'],
    primaryActionLabel: 'Continue',
    helperText: 'Exchange rates are updated in real time.',
  },
  SendMoneyHistoryScreen: {
    title: 'Send Money History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['send-money-history'],
      queryFn: () => userService.getSendMoneyHistory(),
      mapItems: (data) => mapHistoryItems(data, 'send_moneys', 'Send Money'),
    },
  },
  SendMoneyScreen: {
    title: 'Send Money',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Recipient', placeholder: 'Recipient' },
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Note', placeholder: 'Note' },
    ],
    primaryActionLabel: 'Send',
  },
  StatementScreen: {
    title: 'Statement',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    items: [
      { title: 'Statement - May', subtitle: 'Ready to review', right: 'View' },
      { title: 'Statement - Apr', subtitle: 'Ready to review', right: 'View' },
    ],
  },
  NewTicketScreen: {
    title: 'New Ticket',
    subtitle: 'Contact support with your issue.',
    variant: 'form',
    fields: [
      { key: 'subject', label: 'Subject', placeholder: 'Enter subject' },
      { key: 'priority', label: 'Priority', placeholder: 'Low / Medium / High' },
      { key: 'message', label: 'Message', placeholder: 'Describe your issue' },
    ],
    primaryActionLabel: 'Submit Ticket',
    api: {
      submit: (payload) => userService.createSupportTicket(payload),
      successRoute: 'SupportTicketListScreen',
    },
  },
  SupportTicketListScreen: {
    title: 'Support Ticket List',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['support-tickets'],
      queryFn: () => userService.getSupportTickets(),
      mapItems: mapTickets,
    },
    primaryActionLabel: 'New Ticket',
    primaryActionRoute: 'NewTicketScreen',
  },
  TicketDetailsScreen: {
    title: 'Ticket Details',
    subtitle: 'Support conversation details.',
    variant: 'details',
    api: {
      queryKey: (routeParams) => ['support-ticket-details', String(routeParams?.ticketId ?? '')],
      queryFn: (routeParams) => {
        const ticketId = String(routeParams?.ticketId ?? '').trim();
        if (!ticketId) return Promise.resolve(undefined);
        return userService.getSupportTicketDetails(ticketId);
      },
      mapDetails: (data) => {
        const ticket = data?.ticket;
        if (!ticket) return [];
        return [
          { label: 'Ticket ID', value: String(ticket.ticket ?? ticket.id ?? '-') },
          { label: 'Subject', value: String(ticket.subject ?? '-') },
          { label: 'Priority', value: String(ticket.priority_text ?? ticket.priority ?? '-') },
          { label: 'Status', value: String(ticket.status_text ?? ticket.status ?? '-') },
          { label: 'Created', value: String(ticket.created_at_diff ?? ticket.created_at ?? '-') },
          { label: 'Last Update', value: String(ticket.last_reply ?? ticket.last_reply_at ?? '-') },
        ];
      },
      mapItems: (data) => {
        const rows = Array.isArray(data?.replies) ? data.replies : [];
        return rows.map((row: any) => ({
          title: row?.sender?.name ?? row?.sender?.username ?? 'Support',
          subtitle: row?.message ?? '',
          right: row?.created_at_diff ?? row?.created_at ?? '',
          icon: 'chatbubble-ellipses-outline',
        }));
      },
    },
  },
  NoInternetScreen: {
    title: 'No Internet',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Note', placeholder: 'Note' },
    ],
    primaryActionLabel: 'Continue',
  },
  SplashScreen: {
    title: 'Splash',
    subtitle: 'Enter details to continue.',
    variant: 'form',
    fields: [
      { label: 'Amount', placeholder: 'Amount' },
      { label: 'Note', placeholder: 'Note' },
    ],
    primaryActionLabel: 'Continue',
  },
  TransactionHistoryScreen: {
    title: 'Transaction History',
    subtitle: 'Your recent activity and updates.',
    variant: 'list',
    api: {
      queryKey: ['transactions'],
      queryFn: () => userService.getTransactions(),
      mapItems: mapTransactions,
    },
  },
  CreateVCCardScreen: {
    title: 'Create VCCard',
    subtitle: 'Create a new virtual card.',
    variant: 'form',
    fields: [
      { label: 'Card Name', placeholder: 'Shopping Card' },
      { label: 'Limit', placeholder: 'Daily limit', type: 'numeric' },
      { label: 'Amount', placeholder: 'Initial amount', type: 'numeric' },
    ],
    primaryActionLabel: 'Create Card',
  },
  SingleCardsScreen: {
    title: 'Single Cards',
    subtitle: 'Review the details below.',
    variant: 'details',
    details: [
      { label: 'Card Name', value: 'Shopping Card' },
      { label: 'Status', value: 'Active' },
      { label: 'Limit', value: '$500' },
    ],
    primaryActionLabel: 'Freeze Card',
    secondaryActionLabel: 'View Details',
  },
  VirtualCardsScreen: {
    title: 'Virtual Card',
    subtitle: 'Manage your virtual cards.',
    variant: 'list',
    showSearch: false,
    items: [
      { title: 'Shopping Card', subtitle: 'Limit $500', right: 'Active', icon: 'card-outline', route: 'SingleCardsScreen' },
      { title: 'Travel Card', subtitle: 'Limit $1,000', right: 'Paused', icon: 'airplane-outline', route: 'SingleCardsScreen' },
    ],
    primaryActionLabel: 'Create New Card',
    primaryActionRoute: 'CreateVCCardScreen',
  },
};
