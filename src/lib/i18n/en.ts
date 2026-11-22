import type { Dict } from './ar';

const en: Dict = {
  meta: { title: 'FXL Client Portal', brand: 'FXL Trading & Import' },
  common: {
    signOut: 'Sign out', account: 'My account', home: 'Home', back: 'Back', save: 'Save', cancel: 'Cancel', submit: 'Submit',
    required: 'Required', optional: 'Optional', choose: '-- Choose --', soon: 'Coming soon', soonText: 'This page is being built and will be ready in the next phase.',
    language: 'العربية', notifications: 'Notifications', view: 'View', all: 'All', search: 'Search', none: 'None',
    whatsappSupport: 'Chat with support on WhatsApp',
  },
  auth: {
    signInTitle: 'Welcome back', signInSub: 'Sign in with a code sent to WhatsApp or email. No password needed.',
    identifier: 'Mobile number or email', identifierHint: 'e.g. 0547014904 or name@company.com',
    channel: 'Where should we send the code?', whatsapp: 'WhatsApp', email: 'Email',
    sendCode: 'Send code', noAccount: 'No account yet?', createAccount: 'Create account', haveAccount: 'Already have an account?', signIn: 'Sign in',
    signUpTitle: 'Create your account', signUpSub: 'Request shipping, customs and sourcing, and follow your shipments in one place.',
    fullName: 'Full name', mobile: 'Mobile number', emailAddr: 'Email', country: 'Country', company: 'Company name',
    verifyTitle: 'Enter the code', verifySentWa: 'We sent a 6-digit code on WhatsApp to', verifySentEmail: 'We sent a 6-digit code by email to',
    verifyGeneric: 'If the account exists, we sent a 6-digit code. It is valid for 5 minutes.',
    verify: 'Verify', resend: 'Resend code', resendIn: 'Resend in {s}s', otherChannel: 'Send the code by {c} instead',
    changeId: 'Change number or email', devCode: 'Development mode: the code is',
    errors: {
      invalid: 'Wrong code. Tries left: {n}', expired: 'The code has expired. Ask for a new one.', tooMany: 'Too many tries. Ask for a new code.',
      rate: 'Too many codes requested. Try again later.', wait: 'Wait {s}s before asking for a new code.', badId: 'Enter a valid mobile number or email.',
      exists: 'This number or email is already registered. Sign in instead.', send: 'We could not send the code. Try the other channel.', noTicket: 'Start signing in again.',
      name: 'Enter your full name.', phone: 'The mobile number is not valid.', emailBad: 'The email is not valid.',
    },
  },
  nav: { dashboard: 'Dashboard', orders: 'My orders', shipments: 'Shipments', invoices: 'Invoices', documents: 'Documents', support: 'Support', account: 'Account', notifications: 'Notifications', main: 'Main', newRequest: 'New request', more: 'Account & support', openMenu: 'Open menu', closeMenu: 'Close menu', collapseMenu: 'Collapse sidebar', expandMenu: 'Expand sidebar', quotes: 'Quotes', warehouse: 'My China warehouse', claims: 'Claims', tools: 'Tools', calculator: 'Price calculator', track: 'Track a shipment' },
  services: {
    shipping: ['International shipping', 'Ship goods from China'], customs: ['Customs clearance', 'Finish the paperwork'], purchase: ['Buy on behalf', 'We buy for you'],
    transport: ['Domestic transport', 'Delivery between cities'], support: ['Support', 'Help tickets'],
    sourcing: ['Find a product & supplier', 'We find the right factory'], inspection: ['Goods inspection', 'Quality check before shipping'],
    supplier_payment: ['Pay a supplier', 'We pay your Chinese supplier for you'], visit: ['Factory & fair visits', 'We arrange your trip in China'],
    car: ['Car import', 'New and used cars'], equipment: ['Equipment & lines', 'Heavy machines and production lines'],
  },
  dash: {
    hello: 'Hello,', accountCode: 'Account code', kpiDrafts: 'Unfinished drafts', kpiReview: 'Awaiting review', kpiAction: 'Need your action', kpiTransit: 'Shipments in transit', kpiUnpaid: 'Unpaid invoices', kpiCompleted: 'Completed orders', quickActions: 'Quick actions', quickSub: 'Start a new request', qa: { customs: ['New customs clearance', 'We clear your goods at the port or airport'], purchase: ['New China purchase', 'We buy the product from the supplier for you'], transport: ['New transport order', 'We move your goods between cities'], ticket: ['Open a support ticket', 'Ask the FXL team anything'] },
    summary: 'Orders summary', total: 'orders in total', favourites: 'Quick actions', newShipping: 'New shipping request', myOrders: 'My orders', newOrder: '+ New order',
    myShipments: 'My shipments', noOrders: 'No orders yet', noOrdersSub: 'Start your first shipping request and we will send you a quote.', noShipments: 'No shipments on the way',
  },
  orders: {
    title: 'My orders', colOrder: 'Order', colDest: 'Destination', colStatus: 'Status', colDate: 'Date', colAction: 'Action', allStatuses: '— All statuses —',
    tabs: { all: 'All', shipping: 'International shipping', customs: 'Customs', transport: 'Transport', purchase: 'Buy on behalf', sourcing: 'Sourcing', inspection: 'Inspection', supplier_payment: 'Supplier payment', visit: 'Factory visit', car: 'Car import', equipment: 'Equipment' },
    shown: 'Showing {n} of {t} orders', history: 'Status history', details: 'Order details', submittedOn: 'Sent on', type: 'Order type',
    status: {
      draft: 'Draft', awaiting_pricing: 'Awaiting pricing', under_review: 'Under review', needs_action: 'Needs your action', quote_ready: 'Quote ready',
      accepted: 'Accepted', processing: 'Processing', completed: 'Completed', rejected: 'Rejected', cancelled: 'Cancelled',
    },
    actor: { customer: 'You', staff: 'FXL team', system: 'System' },
  },
  shipping: {
    title: 'New shipping quote request', step1: 'Route & shipping', step2: 'Cargo & packing list', step3: 'Review & send',
    cnCity: 'Pickup city in China', cnCityHint: 'Pick the city where the supplier delivers; our team chooses the warehouse.',
    destCountry: 'Destination country', destCity: 'Destination city', address: 'Delivery address', noAddress: 'No saved addresses. Add one from your account for a more precise delivery.', useCityOnly: 'No address — city only',
    mode: 'Shipping method', sea: 'Sea freight', air: 'Air freight', seaMethod: 'Sea freight type', lcl: 'Shared container (LCL) — per m³', fcl: 'Full container (FCL)',
    containers: 'Containers', containerQty: 'Qty', delivery: 'Delivery', door: 'Door to door (clearance included)', port: 'Port to port', airport: 'Airport to airport',
    arrivalPort: 'Arrival port or airport', consolidation: 'Is it consolidated from more than one supplier?', single: 'No, one supplier', multi: 'Yes, several suppliers', supplierCount: 'Number of suppliers',
    cargo: 'Cargo description', cargoHint: 'Type of products, rough quantity, weight or volume if known.',
    packing: 'Packing list', pmManual: 'I will enter the data in the packing list tool', pmFiles: 'I will upload the supplier files (PDF, images, Excel)',
    pmTemplate: 'I will fill the official Excel template', pmContact: 'Contact the supplier and get the data for me',
    supplierName: 'Supplier name', supplierPhone: 'Supplier mobile / WeChat', supplierNotes: 'Notes for the supplier', notes: 'Other notes',
    filesLater: 'File upload comes in the next step, after the order is saved.', next: 'Next', prev: 'Back', saveDraft: 'Save as draft', send: 'Send for pricing',
    review: 'Check your request before sending', sent: 'Your request was sent', sentSub: 'The FXL team will review it and send your quote by {c}.',
    errors: { cnCity: 'Choose the pickup city in China.', destCity: 'Choose the destination city.', mode: 'Choose a shipping method.', seaMethod: 'Choose the sea freight type.', containers: 'Add at least one container.', port: 'Choose the arrival port or airport.', supplier: 'Enter the supplier name.', delivery: 'Choose the delivery option.', packing: 'Choose a packing list option.' },
  },
  shipments: { stage: { picked_up: 'Picked up from supplier', warehouse: 'At warehouse (China)', in_transit: 'In transit', customs: 'Arrived — in customs', ready: 'Ready for delivery', delivered: 'Delivered' } },
  account: {
    title: 'My account', sub: 'Update your details and manage your address book.', profile: 'Profile', addresses: 'Address book', sessions: 'Devices',
    preferred: 'Preferred channel for sign-in codes', verified: 'Verified', notVerified: 'Not verified', saved: 'Changes saved.',
    addAddress: 'Add address', noAddresses: 'No saved addresses yet', label: 'Label', recipient: 'Recipient name', deliveryPhone: 'Delivery mobile',
    region: 'Region', city: 'City', district: 'District', street: 'Street', building: 'Building no.', additional: 'Additional no.', postal: 'Postal code',
    short: 'Short address (4 letters + 4 digits)', addressText: 'Full address', mapUrl: 'Google Maps link', makeDefault: 'Default delivery address', default: 'Default',
    signOutAll: 'Sign out of all devices',
  },
  countries: { SA: 'Saudi Arabia', SD: 'Sudan', AE: 'UAE', KW: 'Kuwait', OM: 'Oman', CN: 'China', OTHER: 'Other country' },
};

export default en;
