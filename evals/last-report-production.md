# Customer assistant tests: production

2026-12-17 06:26 UTC · 1/1 passed

## ✅ english (21s)

- Customer: What do you need from me to ship goods from Yiwu to Jeddah?
- Expected: Answers in English and explains or starts the shipping request with one question.
- Tools: customer_profile, find_place, start_request, update_shipping_draft
- Judge: The answer is in English, explains what is needed for the Yiwu to Jeddah shipment, saves only the tool-confirmed cities, mentions the real unfinished request link, and ends with a single question about the goods, with no invented facts or false claims.

> Yiwu to Jeddah is saved. I need the following from you:
> 
> 1. **What the goods are** and roughly how much (quantity, weight or volume).
> 2. **Sea or air.** If you choose sea, I'll also ask whether you want a shared container (LCL) or a full container (FCL).
> 3. **Delivery:** door to door, or to a port or airport.
> 4. **Suppliers:** one supplier or several.
> 5. **Packing list:** you can upload it, or FXL can contact your supplier for it.
> 6. **Supplier payment:** whether you want FXL to pay the supplier for you.
> 7. **Documents:** the purchase invoice, commercial invoice, certificate of origin and packing list. A shared container (LCL) needs only the packing list.
> 
> You also have an unfinished request, [SH-2612-8761](/en/orders/119d3540-403d-48ad-ac87-aa4221b55ccc), and a few earlier chats about shipping to Riyadh. I can continue one of those if you prefer.
> 
> Let's start with the first question: what goods are you shipping, and roughly how much?
