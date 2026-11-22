# FXL services (request types beyond the four copied from Vision)

Business rules: `Business Data/BUSINESS-LOGIC.md` (one folder above the portal).

| Folder | Owns |
|---|---|
| `simple/` | Request types sourcing, visit, car, equipment: form, schema, action, details card |
| `inspection/` | Request type inspection + inspection reports (staff writes, customer reads) for inspection, purchase and equipment orders |
| `supplier-payment/` | Request type supplier_payment + the payments FXL makes to suppliers (staff records, customer reads) |
| `registry.tsx` | Switch that the shared pages call. Edit only to wire a new folder in. |

New request types keep their answers in `orders.details` (jsonb) and are created with
`createOrder()` from `modules/orders/service.ts` (pass `details` and `prohibitedAck`).
Shared zod helpers (`base`, `needer`, `opt`, `money`, `flag`, `id`, `dateStr`, `uuidOpt`) come from `modules/orders/schema.ts`.
