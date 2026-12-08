// The CFS website Terms & Conditions printed under the invoices (legacy: static page 6 of the old admin, copied from a sample invoice).
// The terms text; the contact email inside it is the brand's customer service address (Settings), never written in the code.
export const termsHtml = (contactEmail) => `
<p>Welcome to the CFS website! You can access our wide range of products and services at www.choicefurnituresuperstore.co.uk.</p>
<p>For in-store orders, please note that the following Terms &amp; Conditions don't apply. If you have any queries or need clarification about these terms and conditions, feel free to contact our store team directly.</p>
<p>These terms and conditions govern your use of our website. By placing an order, you agree to abide by the terms and conditions outlined here. Be sure to carefully review the TERMS AND CONDITIONS, and check back on this page regularly for any updates or assistance you may need. It's important to note that all terms and conditions mentioned here comply with Distance Selling Regulations and do not impact your statutory rights.</p>
<h2>TERMINOLOGY</h2>
<p>The terminology employed on this platform pertains to the transactional process of purchasing and vending goods.</p>
<ul>
<li>"You" designates the individual engaging in the purchase of products from this platform.</li>
<li>"Our/We" designates the retailer/company responsible for vending products on this platform.</li>
<li>"Items" denote the products available for sale or delivery via this platform.</li>
<li>"Made to order" refers to customised products or goods not currently stocked by the Seller. We are unable to accept cancellations or accept any extra cost that may incur due to wrong information provided by you at the time you placed the order for made to order items.</li>
<li>"Delivery" signifies the conveyance of ordered goods to your designated address within the stipulated timeframe. (Unless specified otherwise, products will be delivered solely to your doorstep if two-man delivery or white-glove service has not been selected and paid for.)</li>
</ul>
<h2>CONTRACT TERMS AND CONDITIONS</h2>
<ul>
<li>Placing an order on this website indicates your acceptance of our terms and conditions.</li>
<li>Orders can be returned and refunded within a 14-day period. However, made-to-order products are non-refundable and cannot be cancelled.</li>
<li>Upon delivery, it is your responsibility to inspect the product and sign the delivery note.</li>
<li>We will verify payment and card details with you.</li>
<li>Return requests will not be accepted if the item's packaging is discarded or if it poses a safety risk to our couriers during collection.</li>
<li>Our liability for damage during delivery is limited to repair, replacement, or refund of the damaged item's value, whichever is most cost-effective for us.</li>
<li>Please inspect flat-packed items before assembly, as assembly attempts void our Returns Policy.</li>
<li>Clearance items are not eligible for replacement.</li>
<li>Clearance products are priced lower than regular items due to limited availability and potential quality variations.</li>
<li>Clearance stock items are only eligible for return if they are faulty or damaged upon delivery; no replacements or exchanges are offered.</li>
<li>Customers may receive a full refund or a discount for keeping faulty or damaged clearance stock items, provided they contact us within 14 days of delivery.</li>
<li>We reserve the right to amend or update these policies without prior notice.</li>
</ul>
<h2>PRICE &amp; PAYMENT</h2>
<ul>
<li>The price listed on our website includes VAT (Value Added Tax). The prices are subject to change in accordance with market prices, sales and other factors. Products added to the cart and not purchased before the price change will also be subject to this change.</li>
<li>Standard one-man delivery to the customer's doorstep, up to the initial entry point of the property, is provided free of charge, except for specific postcodes in Ireland and Northern Ireland. If you require two-man delivery to a specific room, there is an additional fee of £19.99. Please note that the two-man delivery service is available only in England &amp; Wales.</li>
<li>Opting for our WHITE GLOVE DELIVERY service, which includes item assembly, incurs a charge of 25% of the order value. To be eligible for white glove delivery, your order must exceed £600 and include selected brands.</li>
<li>Product prices are applicable exclusively to online purchases made through this website and during seasonal sales. They do not apply to products showcased in our showroom.</li>
<li>Special sales or discounted prices offered on our web store during promotional events are valid until midnight on the expiration date of the offer.</li>
<li>Marble Tables, Ceramic Tables, and Extending Glass Tables will be delivered only to the ground floor.</li>
<li>Coupon codes are not applicable on products or sets that are already discounted under clearance pricing.</li>
</ul>
<h2>DELIVERY</h2>
<h3>Deliveries on Business Days</h3>
<p>We offer complimentary delivery services using both our vehicles and third-party couriers for all destinations within England and Wales.</p>
<p>Upon dispatch, you'll receive an email notification specifying the delivery date and estimated arrival time of your product. If you anticipate being unavailable to receive the delivery, kindly inform us via email or directly notify the delivery service in advance. This allows us to reschedule your delivery for a more suitable time.</p>
<p>Please note that the advertised delivery days on our website pertain to business days, excluding weekends and bank holidays. However, the advertised weeks may include weekends and public holidays.</p>
<p>The delivery time frame indicated on the website, typically ranging from 4 to 10 working days, means that if an order is placed on the 1st of the month and the quoted delivery time is 4-10 days, the order should be expected to arrive by the 12th of that month.</p>
<p>For more remote locations such as postcodes PH, KW, PA, and all Scottish Islands, please anticipate an additional 7 to 14 days for delivery.</p>
<p>Please note that we do not deliver to Remote Scotland, Northern Ireland, Ireland, or any Offshore Islands, including the following postcodes: BT, GY, HS, IM, IV, JE, PO (30-41), and ZE.</p>
<p>We regret to inform you that White Glove Delivery options are unavailable for the following postcodes: AB, CA, DD, DG, EH, EX, FK, G, KA, KY, LA, ML, PA, PH, PL, TA, TD, TQ, TR.</p>
<p>A failed delivery will incur a charge of £40 for re-delivery.</p>
<p>Please be aware that opting for White Glove Delivery will necessitate an additional 7-8 Business Days for delivery and assembly of the item.</p>
<p>For ready-assembled wardrobes, please note that we do not accept returns if the wardrobe does not fit into your property. Kindly ensure that you measure your property before placing an order for ready-assembled wardrobes.</p>
<h3>Fast Shipping/ Next-Day Delivery</h3>
<p>Fast shipping, also referred to as next-day delivery, is an option offered for products weighing less than 30 kilograms. Items marked for fast shipping are dispatched directly from our suppliers to your address via a third-party courier service. You can read more about our next-day delivery policy <strong><a href="https://www.choicefurnituresuperstore.co.uk">here</a></strong>.</p>
<h3>VOUCHER CODE</h3>
<p>Coupon codes cannot be used on items marked as 'SALE ITEMS' and 'Lowest Price' tagged products.</p>
<p>Please be aware that when utilising finance options such as Revolut for payment, discount vouchers cannot be applied.</p>
<p>For any available offers regarding the brands on our site, feel free to reach out to us ${contactEmail ? `via email at ${contactEmail} or ` : ""}call us at 0116 296 3800, Monday to Saturday, between 8:30 am and 5 pm.</p>
<p>All prices displayed are accurate. In very rare instances, human error may result in an incorrect price being displayed. We take every precaution to prevent such occurrences. However, if you suspect that the displayed price seems unrealistic and may be a mistake, please notify us immediately.</p>
<p>If you believe a price may be incorrect, please contact us to verify before proceeding with your online order. Please note that we cannot honour orders if they are placed at an incorrect price due to human error.</p>
<h3>DELIVERY PROTOCOLS</h3>
<p>(a)Our furniture is transported in large vans and lorries, and you need to ensure there's safe and adequate access for these vehicles. If drivers deem the access unsafe or inaccessible, they may decline delivery.</p>
<p>(b)You'll receive advance notification of your delivery date and time. If you can't be present at the delivery address, please notify us or the delivery company via email. We'll reschedule your delivery for the next available slot in your area and arrange it for that day.</p>
<p>(c) CFS shall not be held liable for any loss or damage arising from unforeseen circumstances beyond our control, including severe weather conditions, vehicle breakdowns, motorway congestion, missed or failed deliveries, or rescheduled delivery times.</p>
<p>(d)It is your responsibility to ensure that the designated room for furniture assembly is either vacant or has adequate space for product assembly. We are not accountable for dismantling or disposing of your old furniture.</p>
<p>(e)Ground floor only deliveries will be delivered to the street-level ground floor of the property only with no steps leading up to the property. Please contact us before placing an order for further information.</p>
<p>(f)Before opting for White Glove Delivery or Room of choice delivery, you must ensure that your apartment or room can be accessed by lift if it is above the ground floor. Please note that we won't be able to transport your item to your home or room of choice if it is above the ground floor and can only be accessed by stairs.</p>
<p>Kindly be aware: You are responsible for ensuring passage clearance or sufficient space for your preferred option.</p>
<p>For deliveries to the Mainland and Scotland (excluding remote postcodes), a delivery fee of £29.99 applies, regardless of your order value.</p>
<p>Please note that we do not provide delivery services to the Channel Islands, Shetland, Isles of Wight, Isles of Scilly, and Orkney Islands. Nevertheless, we can deliver to the nearest port, after which the customer must arrange onward delivery. For further details, please don't hesitate to contact us.</p>
<h2>DEPOSIT INFORMATION</h2>
<h3>OPTIONS:</h3>
<p>When shopping at CFS, you have the flexibility to pay a 50% deposit initially and settle the remaining balance once your items are in stock and ready for delivery. This option is particularly beneficial for items with longer lead times. However, paying the full amount upfront is also an available choice.</p>
<p>For purchasing furniture at CFS, you can conveniently use your credit card, debit card, or opt for a bank transfer into our account. Your payment will encompass the product cost at the time of order, along with any additional services selected during checkout.</p>
<p>We've partnered with Revolut to ensure secure transactions. Payments processed through our Payment Partner &amp; Merchant Banker are guaranteed to be 100% secure.</p>
<p>Should you decide to make a subsequent purchase or add extra items to an existing order, you'll need to follow our payment procedure once again.</p>
<h3>PROCESS:</h3>
<p>When making a payment with your credit card, debit card, or bank account, it's crucial to ensure that all the information provided during purchase, such as your Name, Billing Address, Shipping Address (if different), Telephone Numbers, and Email Address, is accurate. Additionally, you confirm that you have the rightful ownership and authority over the payment method you're using for the transaction.</p>
<p>Should further validation be necessary to authenticate the payment card, we may request additional evidence to confirm your ownership and authority over the credit/debit card used for the purchase. This measure safeguards against unauthorised card usage. Please note that this procedure does not impede your legal rights.</p>
<p>Our contractual agreement will be established only after completing the validation of your payment and card particulars.</p>
<h3>PRIVACY PROTECTION</h3>
<p>At CFS, we gather your information solely to process your orders and address your inquiries. Rest assured, we do not disclose your details to any third-party affiliates without your explicit consent. For further details, please refer to our Privacy Policy.</p>
<p>Additionally, please be aware that the product images displayed on our website are captured in a studio setting and are intended for illustrative purposes. Actual items may exhibit variations in colour or shade due to differences in screen resolutions. CFS cannot be held liable for these discrepancies.</p>
<h3>APPLICABLE LAW</h3>
<p>CFS, situated in Leicestershire, United Kingdom, conducts its online operations from offices situated in the UK. As a result, all matters concerning the website, sales, accounts, and any other content featured on our website are governed by the laws of England and Wales. By engaging with us, you consent to resolving any disputes under the jurisdiction of England and Wales.</p>
`;
